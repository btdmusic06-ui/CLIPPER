"""Isolated CUDA worker for local AI video generation using LTX-Video 2B v0.9.5.

Invoked as a subprocess by clipper.video_gen via:
    G:\\AI\\ChaserClip-VideoGen\\.venv\\Scripts\\python.exe -u clipper/video_gen_worker.py --config job_config.json

Emits one JSON event per line on stdout:
    {"type": "progress", "stage": "...", "progress": 0..100, "step": i, "total_steps": n, "message": "..."}
    {"type": "done", "output": "...", "ai_segment": "...", "poster": "...", "width": w, "height": h, ...}
    {"type": "error", "code": "...", "message": "..."}
"""
from __future__ import annotations

import argparse
import gc
import json
import shutil
import subprocess
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps


class CancelledError(RuntimeError):
    pass


def emit(payload: dict[str, Any]) -> None:
    print(json.dumps(payload), flush=True)


def check_cancelled(cancel_flag: Path | None) -> None:
    if cancel_flag is not None and cancel_flag.exists():
        raise CancelledError('Cancelled by user')


def fit_cover(img: Image.Image, width: int, height: int) -> Image.Image:
    im = ImageOps.exif_transpose(img).convert('RGB')
    sw, sh = im.size
    if sw <= 0 or sh <= 0:
        return im.resize((width, height), Image.Resampling.LANCZOS)
    target_ratio = width / height
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        new_w = max(1, int(round(sh * target_ratio)))
        left = (sw - new_w) // 2
        im = im.crop((left, 0, left + new_w, sh))
    elif src_ratio < target_ratio:
        new_h = max(1, int(round(sw / target_ratio)))
        top = (sh - new_h) // 2
        im = im.crop((0, top, sw, top + new_h))
    return im.resize((width, height), Image.Resampling.LANCZOS)


def probe_video(ffprobe_bin: str, video_path: Path) -> dict[str, Any]:
    proc = subprocess.run(
        [
            ffprobe_bin,
            '-v',
            'error',
            '-print_format',
            'json',
            '-show_format',
            '-show_streams',
            str(video_path),
        ],
        capture_output=True,
        text=True,
        timeout=20,
        check=True,
    )
    data = json.loads(proc.stdout or '{}')
    streams = data.get('streams') or []
    fmt = data.get('format') or {}
    vstream = next((s for s in streams if s.get('codec_type') == 'video'), None)
    duration = None
    for raw in (fmt.get('duration'), vstream.get('duration') if vstream else None):
        if raw is not None:
            try:
                val = float(raw)
                if val > 0 and val == val:
                    duration = val
                    break
            except (TypeError, ValueError):
                pass
    return {
        'duration': duration or 0.0,
        'width': int(vstream['width']) if vstream and vstream.get('width') else None,
        'height': int(vstream['height']) if vstream and vstream.get('height') else None,
    }


def extract_frame(ffmpeg_bin: str, video_path: Path, timestamp_s: float, out_png: Path) -> Path:
    cmd = [
        ffmpeg_bin,
        '-v',
        'error',
        '-y',
        '-ss',
        f'{max(0.0, timestamp_s):.3f}',
        '-i',
        str(video_path),
        '-frames:v',
        '1',
        str(out_png),
    ]
    subprocess.run(cmd, check=True, timeout=30)
    if not out_png.is_file():
        # Retry from frame 0 if seek overshot EOF
        subprocess.run(
            [ffmpeg_bin, '-v', 'error', '-y', '-i', str(video_path), '-frames:v', '1', str(out_png)],
            check=True,
            timeout=30,
        )
    return out_png


def trim_normalized_segment(
    ffmpeg_bin: str,
    src_video: Path,
    start_s: float,
    dur_s: float,
    width: int,
    height: int,
    fps: int,
    out_mp4: Path,
) -> Path:
    vf = (
        f'scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,'
        f'crop={width}:{height},fps={fps},setsar=1,format=yuv420p'
    )
    cmd = [
        ffmpeg_bin,
        '-v',
        'error',
        '-y',
        '-ss',
        f'{max(0.0, start_s):.3f}',
        '-i',
        str(src_video),
        '-t',
        f'{max(0.25, dur_s):.3f}',
        '-an',
        '-vf',
        vf,
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, timeout=60)
    return out_mp4


def extract_leading_frames(
    ffmpeg_bin: str,
    src_video: Path,
    count: int,
    width: int,
    height: int,
    fps: int,
    work_dir: Path,
) -> list[Image.Image]:
    frames_dir = work_dir / 'v2v_in'
    frames_dir.mkdir(parents=True, exist_ok=True)
    vf = (
        f'scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,'
        f'crop={width}:{height},fps={fps}'
    )
    cmd = [
        ffmpeg_bin,
        '-v',
        'error',
        '-y',
        '-i',
        str(src_video),
        '-vf',
        vf,
        '-frames:v',
        str(count),
        str(frames_dir / 'f_%04d.png'),
    ]
    subprocess.run(cmd, check=True, timeout=60)
    paths = sorted(frames_dir.glob('f_*.png'))
    images = [fit_cover(Image.open(p), width, height) for p in paths]
    if not images:
        raise RuntimeError('Could not extract frames from source video.')
    # Pad/trim to (8k + 1) frames so LTX temporal compression aligns cleanly
    if len(images) > 9:
        images = images[:9]
    elif len(images) < 9:
        while len(images) < 9 and len(images) > 1:
            images.append(images[-1].copy())
    return images


def encode_frames_to_mp4(
    ffmpeg_bin: str,
    frames: list[Image.Image],
    fps: int,
    out_mp4: Path,
    work_dir: Path,
) -> None:
    seq_dir = work_dir / 'gen_frames'
    seq_dir.mkdir(parents=True, exist_ok=True)
    for idx, frame in enumerate(frames):
        frame.convert('RGB').save(seq_dir / f'frame_{idx:05d}.png', format='PNG')
    cmd = [
        ffmpeg_bin,
        '-v',
        'error',
        '-y',
        '-framerate',
        str(fps),
        '-i',
        str(seq_dir / 'frame_%05d.png'),
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, timeout=90)


def run_worker(cfg: dict[str, Any]) -> None:
    cancel_flag = Path(cfg['cancel_flag']) if cfg.get('cancel_flag') else None
    job_dir = Path(cfg['job_dir'])
    work_dir = Path(tempfile.mkdtemp(prefix='clipper_vg_'))
    try:
        check_cancelled(cancel_flag)
        ffmpeg_bin = str(cfg.get('ffmpeg_bin') or 'ffmpeg')
        ffprobe_bin = str(cfg.get('ffprobe_bin') or 'ffprobe')
        model_id = str(cfg['model_id'])
        local_only = bool(cfg.get('local_files_only', True))
        mode = str(cfg['mode'])
        prompt = str(cfg['prompt'])
        negative_prompt = str(cfg.get('negative_prompt') or '')
        width = int(cfg['width'])
        height = int(cfg['height'])
        num_frames = int(cfg['num_frames'])
        fps = int(cfg.get('fps') or 24)
        steps = int(cfg.get('steps') or 40)
        guidance_scale = float(cfg.get('guidance_scale') or 4.0)
        image_cond_noise_scale = float(cfg.get('image_cond_noise_scale', 0.025))
        strength = float(cfg.get('strength') or 1.0)
        ref_strength = float(cfg.get('ref_strength') or 0.85)
        seed = int(cfg.get('seed') or 42)
        input_video = Path(cfg['input_video']) if cfg.get('input_video') else None
        input_image = Path(cfg['input_image']) if cfg.get('input_image') else None
        reference_image = Path(cfg['reference_image']) if cfg.get('reference_image') else None
        output_path = Path(cfg['output_path'])
        ai_segment_path = Path(cfg['ai_segment_path'])
        poster_path = Path(cfg['poster_path'])

        emit({
            'type': 'progress',
            'stage': 'preparing_inputs',
            'progress': 6,
            'step': 0,
            'total_steps': steps,
            'message': 'Preparing conditioning frames…',
        })

        import torch
        from diffusers import LTXConditionPipeline
        from diffusers.pipelines.ltx.pipeline_ltx_condition import LTXVideoCondition
        from transformers import T5EncoderModel, T5Tokenizer

        if not torch.cuda.is_available():
            raise RuntimeError('CUDA GPU is not available inside the video-gen environment.')

        check_cancelled(cancel_flag)

        conditions: list[LTXVideoCondition] = []
        intro_mp4: Path | None = None
        outro_mp4: Path | None = None

        ref_pil: Image.Image | None = None
        if reference_image and reference_image.is_file():
            ref_pil = fit_cover(Image.open(reference_image), width, height)

        if mode == 'text_to_video':
            if ref_pil is not None:
                conditions.append(
                    LTXVideoCondition(image=ref_pil, frame_index=0, strength=ref_strength)
                )
        elif mode == 'image_to_video':
            if input_image and input_image.is_file():
                start_pil = fit_cover(Image.open(input_image), width, height)
            elif input_video and input_video.is_file():
                fp = extract_frame(ffmpeg_bin, input_video, 0.0, work_dir / 'start.png')
                start_pil = fit_cover(Image.open(fp), width, height)
            else:
                raise RuntimeError('Image-to-Video requires an input image or video.')
            conditions.append(
                LTXVideoCondition(image=start_pil, frame_index=0, strength=strength)
            )
            if ref_pil is not None:
                conditions.append(
                    LTXVideoCondition(image=ref_pil, frame_index=num_frames - 1, strength=ref_strength)
                )
        elif mode == 'video_to_video':
            if not input_video or not input_video.is_file():
                raise RuntimeError('Video-to-Video requires an input video.')
            lead_frames = extract_leading_frames(
                ffmpeg_bin, input_video, 9, width, height, fps, work_dir
            )
            conditions.append(
                LTXVideoCondition(video=lead_frames, frame_index=0, strength=strength)
            )
            if ref_pil is not None:
                conditions.append(
                    LTXVideoCondition(image=ref_pil, frame_index=num_frames - 1, strength=ref_strength)
                )
        elif mode == 'live_transition':
            if not input_video or not input_video.is_file():
                raise RuntimeError('Live Transition mode requires an input video.')
            meta = probe_video(ffprobe_bin, input_video)
            src_dur = float(meta['duration'])
            if src_dur < 0.8:
                raise RuntimeError('Source video must be at least 0.8s long for Live Transition mode.')
            intro_s = min(1.2, max(0.5, src_dur * 0.25))
            outro_s = min(1.2, max(0.5, src_dur * 0.25))
            outro_start = max(0.0, src_dur - outro_s)

            intro_mp4 = work_dir / 'intro.mp4'
            outro_mp4 = work_dir / 'outro.mp4'
            trim_normalized_segment(ffmpeg_bin, input_video, 0.0, intro_s, width, height, fps, intro_mp4)
            trim_normalized_segment(ffmpeg_bin, input_video, outro_start, outro_s, width, height, fps, outro_mp4)

            # Avoid pinning identical photorealistic live frames on both ends of a 2B clip,
            # which traps the scene in the source room and smears faces. When a stylized
            # reference image is supplied, anchor it at frame 0; otherwise generate a pure
            # stylized animated world beat and blend smoothly with fadeblack portal transitions.
            if ref_pil is not None:
                conditions.append(
                    LTXVideoCondition(image=ref_pil, frame_index=0, strength=min(1.0, strength))
                )
        else:
            raise RuntimeError(f'Unsupported generation mode: {mode}')

        check_cancelled(cancel_flag)

        # Stage 2: CPU T5 prompt encoding (0 MB GPU VRAM, freed immediately afterwards)
        emit({
            'type': 'progress',
            'stage': 'loading_encoder',
            'progress': 16,
            'step': 0,
            'total_steps': steps,
            'message': 'Encoding scene prompt on CPU (saves GPU VRAM)…',
        })

        tokenizer = T5Tokenizer.from_pretrained(
            model_id,
            subfolder='tokenizer',
            local_files_only=local_only,
        )
        text_encoder = T5EncoderModel.from_pretrained(
            model_id,
            subfolder='text_encoder',
            torch_dtype=torch.bfloat16,
            low_cpu_mem_usage=True,
            local_files_only=local_only,
        )
        text_encoder.eval()

        def encode_one_cpu(text: str) -> tuple[torch.Tensor, torch.Tensor]:
            text_inputs = tokenizer(
                [text],
                padding='max_length',
                max_length=256,
                truncation=True,
                add_special_tokens=True,
                return_tensors='pt',
            )
            attn_mask = text_inputs.attention_mask.bool()
            with torch.no_grad():
                embeds = text_encoder(text_inputs.input_ids, attention_mask=attn_mask)[0]
            return embeds.to(dtype=torch.bfloat16, device='cpu').contiguous(), attn_mask.to(device='cpu').contiguous()

        prompt_embeds, prompt_attention_mask = encode_one_cpu(prompt)
        check_cancelled(cancel_flag)
        neg_prompt_embeds, neg_prompt_attention_mask = encode_one_cpu(negative_prompt)

        del text_encoder
        del tokenizer
        gc.collect()

        emit({
            'type': 'progress',
            'stage': 'loading_model',
            'progress': 28,
            'step': 0,
            'total_steps': steps,
            'message': 'Loading LTX-Video 2B transformer & VAE with CPU offload…',
        })
        check_cancelled(cancel_flag)

        # Stage 3: GPU denoising & tiled VAE decode
        pipe = LTXConditionPipeline.from_pretrained(
            model_id,
            text_encoder=None,
            tokenizer=None,
            torch_dtype=torch.bfloat16,
            low_cpu_mem_usage=True,
            local_files_only=local_only,
        )
        pipe.vae.enable_tiling()
        pipe.enable_model_cpu_offload()

        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats()

        prompt_embeds_cuda = prompt_embeds.to('cuda')
        prompt_mask_cuda = prompt_attention_mask.to('cuda')
        neg_embeds_cuda = neg_prompt_embeds.to('cuda')
        neg_mask_cuda = neg_prompt_attention_mask.to('cuda')
        generator = torch.Generator(device='cuda').manual_seed(seed)

        emit({
            'type': 'progress',
            'stage': 'denoising',
            'progress': 32,
            'step': 0,
            'total_steps': steps,
            'message': f'Starting denoising ({steps} steps, {width}x{height}, {num_frames} frames)…',
        })

        def on_step_end(
            _pipeline: Any,
            step_index: int,
            _timestep: Any,
            callback_kwargs: dict[str, Any],
        ) -> dict[str, Any]:
            check_cancelled(cancel_flag)
            done_steps = step_index + 1
            pct = 32 + int(56 * done_steps / max(1, steps))
            emit({
                'type': 'progress',
                'stage': 'denoising',
                'progress': min(88, pct),
                'step': done_steps,
                'total_steps': steps,
                'message': f'Denoising step {done_steps}/{steps}…',
            })
            return callback_kwargs

        result = pipe(
            conditions=conditions if conditions else None,
            prompt=None,
            negative_prompt=None,
            prompt_embeds=prompt_embeds_cuda,
            prompt_attention_mask=prompt_mask_cuda,
            negative_prompt_embeds=neg_embeds_cuda,
            negative_prompt_attention_mask=neg_mask_cuda,
            width=width,
            height=height,
            num_frames=num_frames,
            frame_rate=fps,
            num_inference_steps=steps,
            guidance_scale=guidance_scale,
            image_cond_noise_scale=image_cond_noise_scale,
            decode_timestep=0.05,
            decode_noise_scale=0.025,
            generator=generator,
            output_type='pil',
            callback_on_step_end=on_step_end,
            callback_on_step_end_tensor_inputs=['latents'],
        )
        peak_vram_mb = round(torch.cuda.max_memory_allocated() / (1024 * 1024), 1)
        frames = result.frames[0]

        del pipe, prompt_embeds_cuda, prompt_mask_cuda, neg_embeds_cuda, neg_mask_cuda
        gc.collect()
        torch.cuda.empty_cache()

        check_cancelled(cancel_flag)

        # Encode generated AI segment
        emit({
            'type': 'progress',
            'stage': 'encoding',
            'progress': 90,
            'step': steps,
            'total_steps': steps,
            'message': 'Encoding generated frames to MP4…',
        })
        encode_frames_to_mp4(ffmpeg_bin, frames, fps, ai_segment_path, work_dir)

        # Stage 4: Compositing & poster extraction
        emit({
            'type': 'progress',
            'stage': 'compositing',
            'progress': 95,
            'step': steps,
            'total_steps': steps,
            'message': 'Compositing final clip…',
        })
        if mode == 'live_transition' and intro_mp4 and intro_mp4.is_file() and outro_mp4 and outro_mp4.is_file():
            d_intro = probe_video(ffprobe_bin, intro_mp4)['duration']
            d_ai = probe_video(ffprobe_bin, ai_segment_path)['duration']
            d_outro = probe_video(ffprobe_bin, outro_mp4)['duration']
            xf = round(min(0.35, d_intro * 0.4, d_ai * 0.25, d_outro * 0.4), 3)
            off1 = round(max(0.05, d_intro - xf), 3)
            off2 = round(max(0.1, d_intro + d_ai - 2.0 * xf), 3)
            fc = (
                f'[0:v][1:v]xfade=transition=fadeblack:duration={xf}:offset={off1}[v01];'
                f'[v01][2:v]xfade=transition=fadeblack:duration={xf}:offset={off2},format=yuv420p[vout]'
            )
            subprocess.run(
                [
                    ffmpeg_bin,
                    '-v',
                    'error',
                    '-y',
                    '-i',
                    str(intro_mp4),
                    '-i',
                    str(ai_segment_path),
                    '-i',
                    str(outro_mp4),
                    '-filter_complex',
                    fc,
                    '-map',
                    '[vout]',
                    '-c:v',
                    'libx264',
                    '-preset',
                    'medium',
                    '-crf',
                    '19',
                    '-pix_fmt',
                    'yuv420p',
                    '-movflags',
                    '+faststart',
                    str(output_path),
                ],
                check=True,
                timeout=90,
            )
        else:
            shutil.copy2(ai_segment_path, output_path)

        ai_dur = probe_video(ffprobe_bin, ai_segment_path)['duration']
        mid_ts = max(0.0, ai_dur * 0.5)
        subprocess.run(
            [
                ffmpeg_bin,
                '-v',
                'error',
                '-y',
                '-ss',
                f'{mid_ts:.3f}',
                '-i',
                str(ai_segment_path),
                '-frames:v',
                '1',
                '-q:v',
                '3',
                str(poster_path),
            ],
            check=True,
            timeout=30,
        )

        final_meta = probe_video(ffprobe_bin, output_path)
        emit({
            'type': 'done',
            'output': str(output_path),
            'ai_segment': str(ai_segment_path),
            'poster': str(poster_path),
            'width': final_meta.get('width') or width,
            'height': final_meta.get('height') or height,
            'duration': round(float(final_meta.get('duration') or 0.0), 3),
            'fps': fps,
            'seed': seed,
            'peak_vram_mb': peak_vram_mb,
            'job_dir': str(job_dir),
        })
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def main() -> int:
    parser = argparse.ArgumentParser(description='CLIPPER LTX-Video local GPU worker')
    parser.add_argument('--config', required=True, help='Path to job_config.json')
    args = parser.parse_args()
    try:
        cfg = json.loads(Path(args.config).read_text(encoding='utf-8'))
        run_worker(cfg)
        return 0
    except CancelledError:
        emit({'type': 'error', 'code': 'cancelled', 'message': 'Cancelled by user'})
        return 2
    except Exception as exc:
        traceback.print_exc(file=sys.stderr)
        emit({'type': 'error', 'code': 'worker_error', 'message': str(exc)[:400]})
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
