'''Real enhanced Studio cut sequence: local assets, retimed parts and mixed audio.

Source-picture timings are absolute within the original clip; imported media use
their own source clocks. Audio overlays are positioned on the rendered output clock.
Legacy export stays in editor.py.
'''
from __future__ import annotations

import json
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from clipper import editor_assets, media_env, watermark
from clipper.caption_cues import validated_cues
from clipper.caption_policy import policy_fields


class SequenceAudioTrack(BaseModel):
    model_config = ConfigDict(extra='forbid')
    asset_id: str = Field(pattern=r'^[a-f0-9]{32}$')
    start: float = Field(ge=0, allow_inf_nan=False, strict=True)
    end: float = Field(gt=0, allow_inf_nan=False, strict=True)
    timeline_start: float = Field(ge=0, le=120, allow_inf_nan=False, strict=True)
    speed: float = Field(default=1, ge=.5, le=2, allow_inf_nan=False, strict=True)
    gain_db: float = Field(default=0, ge=-24, le=12, allow_inf_nan=False, strict=True)
    muted: bool = False
    fade_in_s: float = Field(default=0, ge=0, le=5, allow_inf_nan=False, strict=True)
    fade_out_s: float = Field(default=0, ge=0, le=5, allow_inf_nan=False, strict=True)

    @model_validator(mode='after')
    def validate_track(self):
        if self.end-self.start < .1-1e-6:
            raise ValueError('Imported audio trim must be at least 0.1 seconds')
        if self.fade_in_s+self.fade_out_s > (self.end-self.start)/self.speed+1e-6:
            raise ValueError('Audio fades must fit within the trimmed output audio')
        return self


def requested(t) -> bool:
    return bool(t.audio_tracks or any(
        p.asset_id or p.speed != 1 or p.audio_gain_db != 0 or p.audio_muted
        for p in t.segments
    ))


def _asset(assets: dict, aid: str, kind: str) -> dict:
    item = assets.get(aid)
    if not item:
        raise HTTPException(404, 'Timeline media asset not found in this project')
    if item.get('kind') != kind:
        raise HTTPException(422, 'Timeline media asset type does not match the track')
    return item


def _validate_bounds(start: float, end: float, duration: float, minimum: float) -> None:
    if not (math.isfinite(start) and math.isfinite(end) and 0 <= start < end <= duration+1e-6
            and end-start >= minimum-1e-6):
        raise HTTPException(422, 'Timeline media trim must fit its own source duration')


def prepare_sequence(original, t, assets: dict):
    from clipper import editor
    if not editor_assets.ready():
        raise HTTPException(503, 'Studio media timeline is not available on this engine')
    audio = t.audio
    if (t.transition != 'cut' or t.broll_asset or t.broll_ranges or t.use_intro or t.use_outro
            or (audio and (audio.music or audio.remove_silence or audio.remove_fillers))):
        raise HTTPException(422, 'Use Cut for the media timeline; render transitions, B-roll, intros, outros, brand music and silence/filler removal separately')
    if t.ratio not in editor.RATIOS:
        raise HTTPException(422, 'Invalid output ratio')
    # Preserve the original caption draft and validate source-clock layers even
    # when all original-picture segments have been removed from the sequence.
    if t.words and len(t.words) != len(original['words']):
        raise HTTPException(422, 'Caption count must match original')
    if any(len(text)>500 for text in t.words):
        raise HTTPException(422, 'Caption too long')
    source_cues = None
    if t.caption_cues is not None:
        try:
            source_cues = validated_cues(t.caption_cues, float(original['start']), float(original['end']))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    parts = []
    duration = 0.0
    fps = t.fps or 30
    for segment in t.segments:
        if segment.asset_id:
            item = _asset(assets, segment.asset_id, 'video')
            _validate_bounds(segment.start, segment.end, float(item['duration']), .5)
            part = {
                'start': segment.start, 'end': min(segment.end, float(item['duration'])),
                'ratio': t.ratio, 'resolution': t.resolution,
                'brand': {}, 'words': [], 'caption_mode': 'source',
            }
        else:
            part = editor.prepare(original, editor.Edit(
                start=segment.start, end=segment.end, ratio=t.ratio,
                resolution=t.resolution, fps=fps, encoder=t.encoder,
                reframe=t.reframe, audio=t.audio, words=t.words,
                caption_cues=t.caption_cues, caption_mode=t.caption_mode,
                brand=t.brand, transition='cut',
            ))
        part.update({
            'asset_id': segment.asset_id, 'speed': segment.speed,
            'audio_gain_db': segment.audio_gain_db, 'audio_muted': segment.audio_muted,
            'fps': fps,
        })
        duration += (part['end']-part['start'])/segment.speed
        parts.append(part)
    if duration > 120+1e-6:
        raise HTTPException(422, 'Media timeline exceeds 120 seconds of output')
    tracks = []
    for track in t.audio_tracks:
        item = _asset(assets, track.asset_id, 'audio')
        _validate_bounds(track.start, track.end, item['duration'], .1)
        if track.timeline_start + (track.end-track.start)/track.speed > duration+1e-6:
            raise HTTPException(422, 'Imported audio track extends beyond the picture timeline')
        tracks.append(track.model_dump())
    spec = {
        'timeline_media': True, 'parts': parts, 'audio_tracks': tracks,
        'duration': duration, 'nominal_duration': duration, 'ratio': t.ratio, 'fps': fps,
        'transition': 'cut', 'brand': t.brand.model_dump(),
        **policy_fields(original, t.caption_mode),
    }
    if t.resolution:
        spec['resolution'] = t.resolution
    if t.encoder:
        spec['requested_encoder'] = t.encoder
    if audio is not None:
        spec['audio'] = audio.model_dump()
    if source_cues is not None:
        spec['caption_cues'] = source_cues
    return spec


def _num(value: float) -> str:
    return f'{float(value):.8f}'


def _source_input(source: Path, start: float, raw_duration: float | None = None) -> list[str]:
    args = ['-threads','2','-protocol_whitelist','file,pipe']
    if start:
        args += ['-ss', _num(start)]
    if raw_duration is not None:
        args += ['-t', _num(raw_duration)]
    return [*args, '-i', str(source)]


def _probe_picture_duration(path: Path) -> float:
    p = subprocess.run([media_env.find_binary('ffprobe'), '-v','error',
                        '-protocol_whitelist','file,pipe','-select_streams','v:0',
                        '-show_entries','stream=duration,nb_frames,avg_frame_rate',
                        '-of','json',str(path)], capture_output=True, timeout=20, check=True, text=True)
    stream = json.loads(p.stdout)['streams'][0]
    value = float(stream['duration'])
    if not math.isfinite(value) or value <= 0:
        raise ValueError('Rendered picture duration missing')
    return value


def _normalized_part(source: Path, dest: Path, part: dict, *, imported: bool,
                     frames: int, fps: int, w: int, h: int, has_audio: bool) -> None:
    speed = float(part['speed'])
    target = frames/fps
    start = float(part['start']) if imported else 0
    raw = float(part['end'] - part['start']) if imported else None
    args = _source_input(source, start, raw)
    audio_index = 0 if has_audio else 1
    if not has_audio:
        args += ['-f','lavfi','-i','anullsrc=r=48000:cl=stereo']
    v = ''
    if imported:
        v = (f'scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,'
             f'pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,')
    v += (f'setsar=1,setpts=(PTS-STARTPTS)/{_num(speed)},fps={fps},'
          f'tpad=stop_mode=clone:stop_duration=0.15,trim=end_frame={frames},setpts=PTS-STARTPTS')
    if imported and watermark.enabled():
        v += ',' + watermark.chain(w, h)
    gain = '0' if part['audio_muted'] else _num(part['audio_gain_db'])+'dB'
    a = (f'aresample=48000,asetpts=PTS-STARTPTS,atempo={_num(speed)},volume={gain},'
         f'apad,atrim=duration={_num(target)},asetpts=N/SR/TB')
    editor_assets._run([*args,'-map','0:v:0','-map',f'{audio_index}:a:0',
                        '-vf',v,'-af',a,'-r',str(fps),'-c:v','libx264','-preset','veryfast','-crf','21',
                        '-pix_fmt','yuv420p','-threads','2','-c:a','aac','-b:a','192k','-ac','2','-ar','48000',
                        '-t',_num(target),'-movflags','+faststart',str(dest)], dest.parent, timeout=240)
    measured = _probe_picture_duration(dest)
    if abs(measured-target)>1/fps+.003:
        raise RuntimeError('The rendered media part did not match its output timebase')


def _join_parts(parts: list[Path], durations: list[float], dest: Path, fps: int) -> None:
    if len(parts)==1:
        shutil.copyfile(parts[0], dest)
        return
    args: list[str] = []
    filters = []
    labels = []
    for i, (part, duration) in enumerate(zip(parts, durations)):
        args += _source_input(part, 0)
        filters += [
            f'[{i}:v]setpts=PTS-STARTPTS,setsar=1[v{i}]',
            f'[{i}:a]aresample=48000,apad,atrim=duration={_num(duration)},asetpts=N/SR/TB[a{i}]',
        ]
        labels += [f'[v{i}]',f'[a{i}]']
    filters.append(''.join(labels)+f'concat=n={len(parts)}:v=1:a=1[v][a]')
    target = sum(durations)
    editor_assets._run([*args,'-filter_complex',';'.join(filters),'-map','[v]','-map','[a]',
                        '-r',str(fps),'-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p',
                        '-threads','2','-c:a','aac','-b:a','192k','-ac','2','-ar','48000',
                        '-t',_num(target),'-movflags','+faststart',str(dest)], dest.parent, timeout=300)


def _mix_audio(video: Path, tracks: list[dict], assets: dict, duration: float, dest: Path) -> None:
    active = [track for track in tracks if not track['muted']]
    if not active:
        shutil.copyfile(video, dest)
        return
    args = _source_input(video, 0)
    filters = [f'[0:a]aresample=48000,apad,atrim=duration={_num(duration)},asetpts=N/SR/TB[base]']
    labels = ['[base]']
    for i, tr in enumerate(active,1):
        item = _asset(assets, tr['asset_id'], 'audio')
        span = float(tr['end']-tr['start'])
        target = span/float(tr['speed'])
        args += _source_input(Path(item['source_path']), float(tr['start']), span)
        a = (f'[{i}:a:0]aresample=48000,asetpts=PTS-STARTPTS,atempo={_num(tr["speed"])},'
             f'volume={_num(tr["gain_db"])}dB,apad,atrim=duration={_num(target)}')
        if tr['fade_in_s']:
            a += f',afade=t=in:st=0:d={_num(tr["fade_in_s"])}'
        if tr['fade_out_s']:
            a += f',afade=t=out:st={_num(target-tr["fade_out_s"])}:d={_num(tr["fade_out_s"])}'
        # Delay in samples, not rounded milliseconds: final 48 kHz sample clock.
        delay = round(float(tr['timeline_start'])*48000)
        a += f',adelay={delay}S:all=1,asetpts=N/SR/TB,apad,atrim=duration={_num(duration)}[track{i}]'
        filters.append(a)
        labels.append(f'[track{i}]')
    filters.append(''.join(labels)+f'amix=inputs={len(labels)}:duration=first:dropout_transition=0:normalize=0,'
                   'alimiter=limit=0.95:level=0:latency=1[a]')
    editor_assets._run([*args,'-filter_complex',';'.join(filters),'-map','0:v:0','-map','[a]',
                        '-c:v','copy','-c:a','aac','-b:a','192k','-ac','2','-ar','48000',
                        '-t',_num(duration),'-movflags','+faststart',str(dest)], dest.parent, timeout=240)


def render_sequence(source: Path, spec: dict, out: Path, assets: dict) -> None:
    from clipper import editor
    fps = int(spec['fps'])
    w,h = editor.resolve_dimensions(spec['ratio'], spec.get('resolution'))
    if not spec.get('parts'):
        raise HTTPException(422, 'Media timeline is empty')
    out = Path(out).resolve()
    with editor_assets.media_slot(), tempfile.TemporaryDirectory(dir=out.parent, prefix='.media-render-') as tmp:
        tmp = Path(tmp)
        names, durations, captions = [], [], []
        cumulative = 0.0
        previous_frames = 0
        offset = 0.0
        for i, part in enumerate(spec['parts']):
            imported = bool(part.get('asset_id'))
            candidate = tmp / f'part-{i}.mp4'
            raw = float(part['end']-part['start'])
            speed = float(part['speed'])
            cumulative += raw/speed
            total_frames = round(cumulative*fps)
            frames = max(1, total_frames-previous_frames)
            previous_frames += frames
            duration = frames/fps
            if imported:
                item = _asset(assets, part['asset_id'], 'video')
                _normalized_part(Path(item['source_path']), candidate, part, imported=True,
                                 frames=frames,fps=fps,w=w,h=h,has_audio=bool(item['has_audio']))
            else:
                base = tmp / f'source-{i}.mp4'
                # The existing original renderer handles captions/brand and source audio windows
                # with the original absolute source clock; then speed is applied to those pixels/audio.
                editor.export(source, part, base, marked=watermark.enabled())
                _normalized_part(base, candidate, part, imported=False, frames=frames,fps=fps,w=w,h=h,
                                 has_audio=media_env.has_audio_stream(base))
                for cue in part.get('caption_output', []):
                    lo,hi = max(0.0,float(cue['start'])/speed), min(duration,float(cue['end'])/speed)
                    if hi>lo:
                        captions.append({'start': offset+lo,'end':offset+hi,'text':cue['text']})
            part['output_start'] = offset
            part['output_duration'] = duration
            part['encoder'] = 'libx264'
            offset += duration
            names.append(candidate)
            durations.append(duration)
        joined = tmp/'joined.mp4'
        _join_parts(names,durations,joined,fps)
        output = tmp/'final.mp4'
        _mix_audio(joined,spec['audio_tracks'],assets,offset,output)
        actual = _probe_picture_duration(output)
        if abs(actual-offset)>1/fps+.005:
            raise RuntimeError('Final rendered media duration disagrees with timeline')
        spec['duration'] = actual
        spec['caption_output'] = [dict(cue,end=min(float(cue['end']),actual)) for cue in captions
                                  if cue['start']<actual and min(cue['end'],actual)>cue['start']]
        spec['encoder']='libx264'
        output.replace(out)
