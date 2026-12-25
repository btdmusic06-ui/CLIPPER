"""Post-render finishing: mute, music mix, B-roll overlay, intro/outro concat."""
from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path
from typing import Any

from clipper import brandkit, media_env, watermark
from clipper.branding import Brand


def _run(cmd: list[str], timeout: int = 240) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or 'ffmpeg finishing failed').strip()
        raise RuntimeError(err[:400])


def apply_finishing(rendered: Path, spec: dict[str, Any], root: Path, account_id: str) -> dict[str, Any]:
    """Apply real finishing ops onto an already-rendered MP4. Returns status notes."""
    rendered = Path(rendered)
    notes: dict[str, Any] = {}
    audio = spec.get('audio') or {}
    ff = media_env.ffmpeg_bin()

    if audio.get('mute'):
        tmp = rendered.with_suffix('.mute.mp4')
        _run([ff, '-v', 'error', '-y', '-i', str(rendered), '-c:v', 'copy', '-an', str(tmp)])
        tmp.replace(rendered)
        notes['muted'] = True

    if audio.get('music'):
        music = brandkit.asset_file(root, account_id, 'music')
        if music is None:
            raise ValueError('Background music has not been uploaded to the brand kit')
        volume = float(audio.get('music_volume', 0.22))
        tmp = rendered.with_suffix('.music.mp4')
        has_audio = media_env.has_audio_stream(rendered)
        if has_audio and audio.get('music_duck', True):
            filt = (
                f'[1:a]volume={volume:.3f}[m];'
                f'[0:a][m]sidechaincompress=threshold=0.05:ratio=6:attack=20:release=250[a]'
            )
        elif has_audio:
            filt = f'[1:a]volume={volume:.3f}[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]'
        else:
            filt = f'[1:a]volume={volume:.3f}[a]'
        cmd = [
            ff, '-v', 'error', '-y', '-i', str(rendered), '-stream_loop', '-1', '-i', str(music),
            '-filter_complex', filt, '-map', '0:v', '-map', '[a]',
            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', str(tmp),
        ]
        try:
            _run(cmd)
        except RuntimeError:
            # sidechaincompress is missing on some FFmpeg builds; fall back to a plain mix
            filt = (
                f'[1:a]volume={volume:.3f}[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]'
                if has_audio else f'[1:a]volume={volume:.3f}[a]'
            )
            cmd[cmd.index('-filter_complex') + 1] = filt
            _run(cmd)
        tmp.replace(rendered)
        notes['music'] = music.name

    broll_ranges = spec.get('broll_ranges') or []
    broll_name = spec.get('broll_asset') or ''
    brand = Brand(**(spec.get('brand') or {}))
    if broll_ranges:
        probe = media_env.probe_media(rendered)
        w = int(probe.get('width') or 1080)
        h = int(probe.get('height') or 1920)
        dur = float(probe.get('duration') or 10.0)
        cmd: list[str] = [ff, '-v', 'error', '-y', '-i', str(rendered)]
        fc_parts: list[str] = []
        prev_label = '[0:v]'
        applied_ids: list[str] = []
        for idx, br in enumerate(broll_ranges):
            asset_id = str(br.get('asset_id') or '').strip()
            asset_path = brandkit.get_broll_asset_path(root, account_id, asset_id)
            if asset_path is None:
                raise ValueError(f'B-roll asset not found: {asset_id}')
            s = max(0.0, float(br.get('start') or 0.0))
            e = float(br.get('end') or 0.0)
            if e <= s:
                e = min(dur, s + 2.0)
            if asset_path.suffix.lower() in brandkit.BROLL_ALLOWED_IMAGE:
                cmd.extend(['-loop', '1', '-i', str(asset_path)])
            else:
                cmd.extend(['-stream_loop', '-1', '-i', str(asset_path)])
            in_idx = idx + 1
            out_label = f'[vb{idx}]'
            fc_parts.append(
                f'[{in_idx}:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1[br{idx}]'
            )
            fc_parts.append(
                f"{prev_label}[br{idx}]overlay=0:0:enable='between(t,{s:.3f},{e:.3f})':shortest=1{out_label}"
            )
            prev_label = out_label
            applied_ids.append(asset_id)
        if watermark.enabled() and not broll_name:
            fc_parts.append(f'{prev_label}{watermark.chain(w, h, brand)}[vmark]')
            prev_label = '[vmark]'
        tmp = rendered.with_suffix('.broll-multi.mp4')
        cmd.extend([
            '-filter_complex', ';'.join(fc_parts),
            '-map', prev_label, '-map', '0:a?',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k',
            '-shortest', str(tmp),
        ])
        _run(cmd)
        tmp.replace(rendered)
        notes['broll_ranges'] = applied_ids

    if broll_name:
        broll = brandkit.asset_file(root, account_id, 'broll')
        if broll is None:
            raise ValueError('No B-roll asset uploaded yet')
        start = float(spec.get('broll_start') or 0.0)
        end = float(spec.get('broll_end') or 0.0)
        if end <= start:
            probe = media_env.probe_media(rendered)
            end = float(probe.get('duration') or start + 2.0)
        tmp = rendered.with_suffix('.broll.mp4')
        probe = media_env.probe_media(rendered)
        w = int(probe.get('width') or 1080)
        h = int(probe.get('height') or 1920)
        mark = f',{watermark.chain(w, h, brand)}' if watermark.enabled() else ''
        filt = (
            f'[1:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1[br];'
            f"[0:v][br]overlay=0:0:enable='between(t,{start:.3f},{end:.3f})'{mark}[v]"
        )
        _run([
            ff, '-v', 'error', '-y', '-i', str(rendered), '-i', str(broll),
            '-filter_complex', filt, '-map', '[v]', '-map', '0:a?',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', str(tmp),
        ])
        tmp.replace(rendered)
        notes['broll'] = broll.name

    pieces: list[Path] = []
    if spec.get('use_intro'):
        intro = brandkit.asset_file(root, account_id, 'intro')
        if intro is None:
            raise ValueError('Intro clip has not been uploaded to the brand kit')
        pieces.append(intro)
    pieces.append(rendered)
    if spec.get('use_outro'):
        outro = brandkit.asset_file(root, account_id, 'outro')
        if outro is None:
            raise ValueError('Outro clip has not been uploaded to the brand kit')
        pieces.append(outro)
    if len(pieces) > 1:
        probe = media_env.probe_media(rendered)
        w = int(probe.get('width') or 1080)
        h = int(probe.get('height') or 1920)
        with tempfile.TemporaryDirectory(dir=rendered.parent) as tmpdir:
            folder = Path(tmpdir)
            names = []
            for i, piece in enumerate(pieces):
                name = f'piece-{i}.mp4'
                dest = folder / name
                _run([
                    ff, '-v', 'error', '-y', '-i', str(piece),
                    '-vf', f'scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30',
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
                    str(dest),
                ])
                names.append(name)
            if spec.get('use_intro'):
                intro_duration = media_env.probe_media(folder / names[0]).get('duration')
                if intro_duration:
                    notes['intro_duration'] = float(intro_duration)
            (folder / 'concat.txt').write_text(''.join(f"file '{n}'\n" for n in names))
            out = folder / 'joined.mp4'
            _run([ff, '-v', 'error', '-y', '-f', 'concat', '-safe', '1', '-i', 'concat.txt', '-c', 'copy', str(out)], timeout=180)
            rendered.write_bytes(out.read_bytes())
        notes['intro'] = bool(spec.get('use_intro'))
        notes['outro'] = bool(spec.get('use_outro'))

    return notes
