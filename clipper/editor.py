import json, math, subprocess, tempfile
from pathlib import Path
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, Field

from clipper.caption_policy import CaptionMode, inspect_source, policy_fields
from clipper.branding import Brand, branded_captions, ffmpeg_export_args, logo_overlay_geom, resolve_logo_asset, remap_text_overlays, words_to_segments
from clipper.caption_cues import CaptionCue, MAX_CAPTION_CUES, validated_cues, map_caption_cues, clip_caption_cues, normalize_caption_text
from clipper.vision import ReframeOptions, build_reframe_filter, analyze_video_tracking, distinct_pair, tracking_window
from clipper.audio_ops import AudioOptions, detect_silence_intervals, compute_keep_segments, build_audio_filter, apply_source_audio
from clipper import media_env, watermark, editor_media

RATIOS = {'9:16': (1080, 1920), '1:1': (1080, 1080), '16:9': (1920, 1080), '4:5': (1080, 1350)}
RESOLUTION_SCALES = {'720p': 720 / 1080, '1080p': 1.0, '1440p': 1440 / 1080, '4k': 2.0}


def resolve_dimensions(ratio: str, resolution: str | None = None) -> tuple[int, int]:
    bw, bh = RATIOS[ratio]
    if not resolution or resolution == '1080p':
        return bw, bh
    scale = RESOLUTION_SCALES.get(resolution, 1.0)
    w = max(2, int(round(bw * scale)) // 2 * 2)
    h = max(2, int(round(bh * scale)) // 2 * 2)
    return w, h


class BrollRange(BaseModel):
    asset_id: str = Field(min_length=1, max_length=64)
    start: float = Field(ge=0.0)
    end: float = Field(gt=0.0)


class Edit(BaseModel):
    caption_mode: CaptionMode | None = None
    start: float
    end: float
    brand: Brand = Field(default_factory=Brand)
    ratio: str = '9:16'
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None
    fps: Literal[24, 30, 60] | None = None
    encoder: Literal['auto', 'h264_nvenc', 'libx264'] | None = None
    reframe: ReframeOptions | None = None
    audio: AudioOptions | None = None
    words: list[str] = Field(default_factory=list, max_length=10000)
    caption_cues: list[CaptionCue] | None = Field(default=None, max_length=MAX_CAPTION_CUES)
    transition: Literal['cut', 'fade', 'zoom'] = 'cut'
    broll_asset: str = Field(default='', max_length=80)
    broll_start: float = 0.0
    broll_end: float = 0.0
    broll_ranges: list[BrollRange] = Field(default_factory=list, max_length=20)
    use_intro: bool = False
    use_outro: bool = False


def _prefer_gpu_for_clip(clip) -> bool | None:
    req = clip.get('requested_encoder')
    if req == 'libx264':
        return False
    if req == 'h264_nvenc':
        return True
    return None


def prepare(original, e):
    if not (
        math.isfinite(e.start)
        and math.isfinite(e.end)
        and original['start'] <= e.start < e.end <= original['end']
        and e.end - e.start >= 0.5
    ) or e.ratio not in RATIOS:
        raise HTTPException(422, 'Invalid trim or ratio')
    if e.reframe and e.reframe.require_detected and e.end - e.start > 120:
        raise HTTPException(422, 'Select a source segment no longer than two minutes for tracked framing.')
    if e.reframe and e.reframe.mode == 'gaming_split':
        if e.ratio != '9:16' or e.end - e.start > 120:
            raise HTTPException(422, 'Gaming Split needs a 9:16 source segment from half a second to two minutes.')
        if e.audio is not None or e.broll_asset or e.broll_ranges or e.use_intro or e.use_outro or e.transition != 'cut':
            raise HTTPException(422, 'Save the original-audio Gaming Split before editing audio, transitions or extra media.')
    if e.words and len(e.words) != len(original['words']):
        raise HTTPException(422, 'Caption count must match original')
    # A revision keeps the full source-clock draft, including words outside the
    # current picture trim. Validate every edited word before storing it.
    if any(len(text) > 500 for text in e.words):
        raise HTTPException(422, 'Caption too long')
    if any(layer.start < original['start'] - 0.0001 or layer.end > original['end'] + 0.0001 for layer in e.brand.text_overlays):
        raise HTTPException(422, 'Text overlay must be within the original clip')
    ws = []
    for i, w in enumerate(original['words']):
        if w['end'] <= e.start or w['start'] >= e.end:
            continue
        text = e.words[i] if e.words else w['text']
        if len(text) > 500:
            raise HTTPException(422, 'Caption too long')
        ws.append(dict(start=max(e.start, w['start']), end=min(e.end, w['end']), text=text))
    spec = dict(start=e.start, end=e.end, words=ws, ratio=e.ratio, brand=e.brand.model_dump())
    spec.update(policy_fields(original, e.caption_mode))
    if e.caption_cues is not None:
        try:
            # Keep source-clock cues, including those outside the current trim,
            # so reopening a saved revision does not lose a user's caption draft.
            spec['caption_cues'] = validated_cues(e.caption_cues, float(original['start']), float(original['end']))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    if e.resolution:
        spec['resolution'] = e.resolution
    if e.fps:
        spec['fps'] = e.fps
    if e.encoder:
        spec['requested_encoder'] = e.encoder
    if e.reframe is not None:
        spec['reframe'] = e.reframe.model_dump(exclude=set() if e.reframe.require_detected else {'require_detected'}, exclude_none=True)
    if e.audio is not None:
        audio = e.audio.model_dump()
        window_start = audio['source_start'] if audio['source_start'] is not None else original['start']
        window_end = audio['source_end'] if audio['source_end'] is not None else original['end']
        if not original['start'] - 1e-6 <= window_start < window_end <= original['end'] + 1e-6:
            raise HTTPException(422, 'Original audio window must lie within the source clip')
        regions = audio['source_regions']
        if regions is not None and any(
            region['start'] < original['start'] or region['end'] > original['end']
            for region in regions
        ):
            raise HTTPException(422, 'Original audio regions must lie within the source clip')
        source_edit = regions is not None or audio['source_start'] is not None or audio['source_gain_db'] != 0 or audio['source_fade_in_s'] or audio['source_fade_out_s']
        if source_edit and (audio['remove_silence'] or audio['remove_fillers']):
            raise HTTPException(422, 'Render silence/filler removal separately from original audio regions, window, gain and fades')
        if regions is None:
            if audio['source_fade_in_s'] + audio['source_fade_out_s'] > window_end - window_start + 1e-6:
                raise HTTPException(422, 'Original audio fades exceed the selected window')
            if audio['source_fade_in_s'] or audio['source_fade_out_s']:
                # Use original bounds, not individual split-part bounds.
                audio['source_start'], audio['source_end'] = window_start, window_end
        spec['audio'] = audio
    if original.get('tracking'):
        spec['tracking'] = tracking_window(original['tracking'], e.start - original['start'], e.end - original['start'])
    spec['transition'] = e.transition
    spec['broll_asset'] = e.broll_asset
    spec['broll_start'] = e.broll_start
    spec['broll_end'] = e.broll_end
    spec['broll_ranges'] = [r.model_dump() for r in e.broll_ranges]
    spec['use_intro'] = e.use_intro
    spec['use_outro'] = e.use_outro
    return spec


def _resolve_reframe(source, clip, w, h):
    ref_raw = clip.get('reframe')
    if not ref_raw:
        return None, None
    opts = ReframeOptions(**ref_raw)
    if opts.mode == 'gaming_split':
        # Manual rectangles are checked before any face or OpenCV probing.
        frag, _ = build_reframe_filter(0, 0, w, h, opts)
        return None, frag
    tracking = clip.get('tracking')
    probe = media_env.probe_media(source)
    sw = int(probe.get('width') or (tracking.get('source_width') if tracking else 0) or 0)
    sh = int(probe.get('height') or (tracking.get('source_height') if tracking else 0) or 0)
    needs_new_pair = opts.require_detected and opts.mode == 'split' and not any(distinct_pair(k) for k in (tracking or {}).get('keyframes', ()))
    if opts.mode in ('auto', 'split') and (not tracking or not tracking.get('samples') or needs_new_pair) and sw and sh and media_env.capabilities()['opencv']['available']:
        try:
            tracking = analyze_video_tracking(source, clip['start'], clip['end'], target_ratio=clip['ratio'])
        except Exception:
            tracking = None
    if opts.require_detected:
        kfs = (tracking or {}).get('keyframes', ())
        if opts.mode == 'split' and not any(distinct_pair(k) for k in kfs):
            raise HTTPException(422, 'Two distinct faces were not found together. Use a single-face take or manual framing.')
        if opts.mode == 'auto' and not (any(k.get('face_detected') for k in kfs) and (tracking or {}).get('samples') and sw and sh):
            raise HTTPException(422, 'No face was found in this source segment. Use manual framing instead.')
    frag, is_split = build_reframe_filter(sw, sh, w, h, opts, tracking)
    return (None, frag) if is_split else (frag, None)


def output_caption_segments(clip):
    """Output-relative subtitle text for the rendered clip/revision."""
    if clip.get('caption_cues') is not None:
        return clip_caption_cues(clip)
    duration = float(clip['end'] - clip['start'])
    result = []
    for seg in words_to_segments(clip.get('words') or [], base_start=float(clip['start'])):
        lo, hi = max(0.0, float(seg['start'])), min(duration, float(seg['end']))
        text = normalize_caption_text(seg['text'])
        if hi > lo and text:
            result.append({'start': lo, 'end': hi, 'text': text})
    return result


def _export_with_cuts(source, clip, out, w, h, keep_segments, remapped_words, audio_opts, reframe_vf, reframe_split_fc, marked=False):
    """Render dead-air/filler-removed clip with cumulative remapped ASS captions and GPU/CPU fallback."""
    out = Path(out).resolve()
    brand = Brand(**clip.get('brand', {}))
    trimmed_dur = sum(e - s for s, e in keep_segments)
    brand = brand.model_copy(update={'text_overlays': remap_text_overlays(brand.text_overlays, float(clip['start']), keep_segments)})
    remapped_clip = {
        **policy_fields(clip),
        'start': 0.0,
        'end': trimmed_dur,
        'words': remapped_words,
        'brand': clip.get('brand', {}),
    }
    if clip.get('caption_cues') is not None:
        remapped_clip['caption_cues'] = map_caption_cues(clip['caption_cues'], float(clip['start']), keep_segments)
    clip['caption_output'] = output_caption_segments(remapped_clip)
    bw, bh = RATIOS.get(clip.get('ratio') or '9:16', (1080, 1920))
    ass = out.with_suffix('.ass')
    ass.write_text(
        branded_captions(remapped_clip, brand)
        .replace('PlayResX: 1080', f'PlayResX: {bw}')
        .replace('PlayResY: 1920', f'PlayResY: {bh}'),
        encoding='utf8',
    )

    ff = media_env.ffmpeg_bin()
    has_audio = media_env.has_audio_stream(source)
    af = build_audio_filter(audio_opts) if has_audio else None
    fps = clip.get('fps')
    # Seek the input to the clip start (and stop after the last kept segment) so FFmpeg
    # decodes only the clip, not everything from 0:00. Without -copyts the seeked input's
    # timestamps start at 0, so the trims below use clip-relative times.
    seek_start = round(float(clip['start']), 4)
    decode_dur = round(max(ke for _, ke in keep_segments), 4)

    mark = f',{watermark.chain(w, h, brand)}' if marked else ''
    fc_lines: list[str] = []
    concat_inputs: list[str] = []
    for idx, (ks, ke) in enumerate(keep_segments):
        rel_s = round(ks, 4)
        rel_e = round(ke, 4)
        fc_lines.append(f'[0:v]trim=start={rel_s}:end={rel_e},setpts=PTS-STARTPTS[v{idx}]')
        if has_audio:
            fc_lines.append(f'[0:a]atrim=start={rel_s}:end={rel_e},asetpts=PTS-STARTPTS[a{idx}]')
            concat_inputs.append(f'[v{idx}][a{idx}]')
        else:
            concat_inputs.append(f'[v{idx}]')

    n = len(keep_segments)
    if has_audio:
        fc_lines.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=1[vcat][acat]")
    else:
        fc_lines.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=0[vcat]")

    if reframe_split_fc:
        fc_lines.append(reframe_split_fc.replace('[in_v]', '[vcat]'))
        fc_lines.append(f'[reframed]ass={ass.name}{mark}[vsub]')
    else:
        base_ref = reframe_vf or f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1'
        fc_lines.append(f'[vcat]{base_ref},ass={ass.name}{mark}[vsub]')

    extra_inputs: list[str] = []
    v_out = '[vsub]'
    logo = resolve_logo_asset(clip, marked=marked)
    if logo:
        wm_w, ox, oy = logo_overlay_geom(brand, w, h)
        extra_inputs = ['-i', str(logo)]
        fc_lines.append(f'[1:v]scale={wm_w}:-1,format=rgba,colorchannelmixer=aa=0.78[wm]')
        fc_lines.append(f'[vsub][wm]overlay={ox}:{oy}[vout]')
        v_out = '[vout]'

    a_out = None
    if has_audio:
        if af:
            fc_lines.append(f'[acat]{af}[aout]')
            a_out = '[aout]'
        else:
            a_out = '[acat]'

    fc = ';'.join(fc_lines)

    def build_cmd(use_gpu: bool) -> list[str]:
        cmd = [
            ff, '-v', 'error', '-y',
            '-ss', str(seek_start), '-t', str(decode_dur),
            '-i', str(Path(source).resolve()),
        ] + extra_inputs
        cmd += ['-filter_complex', fc, '-map', v_out]
        if a_out:
            cmd += ['-map', a_out]
        if fps:
            cmd += ['-r', str(int(fps))]
        cmd += media_env.video_encoder_args(use_gpu)
        if a_out:
            cmd += ['-c:a', 'aac', '-b:a', '192k']
        else:
            cmd += ['-an']
        cmd.append(out.name)
        return cmd

    encoder = media_env.run_ffmpeg_encode(build_cmd, cwd=out.parent, timeout=240, prefer_gpu=_prefer_gpu_for_clip(clip))
    clip['encoder'] = encoder
    return encoder


def export(source, clip, out, *, marked: bool | None = None):
    """Render an edited clip. `marked` adds the CLIPEX mark; by default it is left to the B-roll pass if one follows."""
    if marked is None:
        marked = watermark.enabled() and not watermark.broll_follows(clip)
    out = Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    inspect_source(source, clip)  # Legacy projects have no saved detection result.
    w, h = resolve_dimensions(clip['ratio'], clip.get('resolution'))
    reframe_vf, reframe_split_fc = _resolve_reframe(source, clip, w, h)

    audio_raw = clip.get('audio')
    audio_opts = AudioOptions(**audio_raw) if audio_raw else None

    if audio_opts and (audio_opts.remove_silence or audio_opts.remove_fillers):
        silences = (
            detect_silence_intervals(source, clip['start'], clip['end'], min_duration=audio_opts.min_silence_s)
            if audio_opts.remove_silence
            else []
        )
        keep, remapped_words, stats = compute_keep_segments(clip, audio_opts, detected_silences=silences)
        clip['audio_stats'] = stats
        if len(keep) > 1 or stats['removed_seconds'] > 0.05:
            return _export_with_cuts(
                source, clip, out, w, h, keep, remapped_words, audio_opts, reframe_vf, reframe_split_fc, marked
            )

    clip['caption_output'] = output_caption_segments(clip)
    bw, bh = RATIOS.get(clip.get('ratio') or '9:16', (1080, 1920))
    ass = out.with_suffix('.ass')
    ass.write_text(
        branded_captions(clip, Brand(**clip.get('brand', {})))
        .replace('PlayResX: 1080', f'PlayResX: {bw}')
        .replace('PlayResY: 1920', f'PlayResY: {bh}'),
        encoding='utf8',
    )
    has_audio = (bool(media_env.probe_media(source, local_only=True).get('has_audio'))
                 if (clip.get('reframe') or {}).get('mode') == 'gaming_split'
                 else media_env.has_audio_stream(source))
    af = build_audio_filter(audio_opts) if (audio_opts and has_audio) else None
    fps = clip.get('fps')

    def build_cmd(use_gpu: bool) -> list[str]:
        return ffmpeg_export_args(
            source, clip, out, ass.name, w, h,
            gpu=use_gpu,
            reframe_vf=reframe_vf,
            reframe_split_fc=reframe_split_fc,
            audio_filter=af,
            fps=fps,
            has_audio=has_audio,
            marked=marked,
        )

    encoder = media_env.run_ffmpeg_encode(build_cmd, cwd=out.parent, timeout=240, prefer_gpu=_prefer_gpu_for_clip(clip))
    if audio_opts and has_audio:
        apply_source_audio(out, audio_opts, clip_start=float(clip['start']), duration=float(clip['end'] - clip['start']))
    clip['encoder'] = encoder
    return encoder


class Segment(BaseModel):
    start: float = Field(ge=0, allow_inf_nan=False, strict=True)
    end: float = Field(gt=0, allow_inf_nan=False, strict=True)
    asset_id: str | None = Field(default=None, pattern=r'^[a-f0-9]{32}$')
    speed: float = Field(default=1.0, ge=.5, le=2, allow_inf_nan=False, strict=True)
    audio_gain_db: float = Field(default=0.0, ge=-24, le=12, allow_inf_nan=False, strict=True)
    audio_muted: bool = False


class Timeline(BaseModel):
    caption_mode: CaptionMode | None = None
    segments: list[Segment] = Field(min_length=1, max_length=20)
    audio_tracks: list[editor_media.SequenceAudioTrack] = Field(default_factory=list, max_length=8)
    brand: Brand = Field(default_factory=Brand)
    ratio: str = '9:16'
    resolution: Literal['720p', '1080p', '1440p', '4k'] | None = None
    fps: Literal[24, 30, 60] | None = None
    encoder: Literal['auto', 'h264_nvenc', 'libx264'] | None = None
    reframe: ReframeOptions | None = None
    audio: AudioOptions | None = None
    words: list[str] = Field(default_factory=list, max_length=10000)
    caption_cues: list[CaptionCue] | None = Field(default=None, max_length=MAX_CAPTION_CUES)
    transition: Literal['cut', 'fade', 'zoom'] = 'cut'
    broll_asset: str = Field(default='', max_length=80)
    broll_start: float = 0.0
    broll_end: float = 0.0
    broll_ranges: list[BrollRange] = Field(default_factory=list, max_length=20)
    use_intro: bool = False
    use_outro: bool = False


def timeline_spec(original, t, *, assets=None):
    if editor_media.requested(t):
        return editor_media.prepare_sequence(original, t, assets or {})
    parts = [
        prepare(
            original,
            Edit(
                start=s.start,
                end=s.end,
                ratio=t.ratio,
                resolution=t.resolution,
                caption_mode=t.caption_mode,
                fps=t.fps,
                encoder=t.encoder,
                reframe=t.reframe,
                audio=t.audio,
                words=t.words,
                caption_cues=t.caption_cues,
                brand=t.brand,
                transition=t.transition,
                broll_asset=t.broll_asset,
                broll_start=t.broll_start,
                broll_end=t.broll_end,
                use_intro=t.use_intro,
                use_outro=t.use_outro,
            ),
        )
        for s in t.segments
    ]
    duration = sum(p['end'] - p['start'] for p in parts)
    if duration > 120:
        raise HTTPException(422, 'Timeline exceeds 120 seconds')
    spec = {'parts': parts, 'ratio': t.ratio, 'duration': duration, **policy_fields(original, t.caption_mode)}
    if t.caption_cues is not None:
        spec['caption_cues'] = validated_cues(t.caption_cues, float(original['start']), float(original['end']))
    if t.resolution:
        spec['resolution'] = t.resolution
    if t.fps:
        spec['fps'] = t.fps
    if t.encoder:
        spec['requested_encoder'] = t.encoder
    if t.reframe is not None:
        spec['reframe'] = t.reframe.model_dump()
    if t.audio is not None:
        spec['audio'] = parts[0]['audio']
    spec['transition'] = t.transition
    spec['broll_asset'] = t.broll_asset
    spec['broll_start'] = t.broll_start
    spec['broll_end'] = t.broll_end
    spec['broll_ranges'] = [r.model_dump() for r in t.broll_ranges]
    spec['use_intro'] = t.use_intro
    spec['use_outro'] = t.use_outro
    spec['brand'] = t.brand.model_dump()
    return spec


def export_timeline(source, spec, out, *, assets=None):
    if spec.get('timeline_media'):
        return editor_media.render_sequence(Path(source), spec, Path(out), assets or {})
    out = Path(out).resolve()
    ff = media_env.ffmpeg_bin()
    marked = watermark.enabled() and not watermark.broll_follows(spec)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        folder = Path(tmp)
        names = []
        for i, p in enumerate(spec['parts']):
            name = f'part-{i}.mp4'
            export(source, p, folder / name, marked=marked)
            names.append(name)
        transition = spec.get('transition') or 'cut'
        # Match the actual rendered part durations/transition offsets rather than
        # guessing from untrimmed source times (audio cleanup can remove footage).
        offset = 0.0
        subtitles = []
        for i, (part, name) in enumerate(zip(spec['parts'], names)):
            measured = media_env.probe_media(folder / name).get('duration')
            duration = float(measured or (part.get('audio_stats') or {}).get('trimmed_duration') or part['end'] - part['start'])
            for cue in part.get('caption_output', []):
                lo, hi = max(0.0, cue['start']), min(duration, cue['end'])
                if hi > lo:
                    subtitles.append({'start': offset + lo, 'end': offset + hi, 'text': cue['text']})
            offset += max(0.05, duration - 0.25) if transition in ('fade', 'zoom') and i < len(names) - 1 else duration
        spec['caption_output'] = sorted(subtitles, key=lambda cue: (cue['start'], cue['end']))
        if transition in ('fade', 'zoom') and len(names) > 1:
            _concat_with_transition(ff, folder, names, out, transition)
        else:
            (folder / 'concat.txt').write_text(''.join(f"file '{n}'\n" for n in names))
            subprocess.run(
                [ff, '-v', 'error', '-y', '-f', 'concat', '-safe', '1', '-i', 'concat.txt', '-c', 'copy', str(out)],
                cwd=folder, check=True, timeout=180,
            )


def _concat_with_transition(ff, folder: Path, names: list[str], out: Path, transition: str) -> None:
    """Join rendered parts with a real xfade/acrossfade, or a short zoom punch-in."""
    inputs: list[str] = []
    for name in names:
        inputs += ['-i', name]
    filters: list[str] = []
    last_v = '[0:v]'
    last_a = '[0:a]'
    offset = 0.0
    fade = 0.25
    for i, name in enumerate(names):
        probe = media_env.probe_media(folder / name)
        dur = float(probe.get('duration') or 1.0)
        if i == 0:
            offset = max(0.05, dur - fade)
            continue
        v_out = f'[v{i}]'
        a_out = f'[a{i}]'
        if transition == 'zoom':
            filters.append(f'{last_v}[{i}:v]xfade=transition=zoomin:duration={fade}:offset={offset:.3f}{v_out}')
        else:
            filters.append(f'{last_v}[{i}:v]xfade=transition=fade:duration={fade}:offset={offset:.3f}{v_out}')
        filters.append(f'{last_a}[{i}:a]acrossfade=d={fade}{a_out}')
        last_v, last_a = v_out, a_out
        offset += max(0.05, dur - fade)
    cmd = [ff, '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(filters), '-map', last_v, '-map', last_a,
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', str(out)]
    subprocess.run(cmd, cwd=folder, check=True, timeout=240)
