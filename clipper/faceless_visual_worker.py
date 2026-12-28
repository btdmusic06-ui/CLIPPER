r"""Isolated CUDA worker for CLIPPER Faceless Video scene generation.

Supports two visual modes inside the ChaserClip-VideoGen CUDA venv:
  - ai_scenes : Local SDXL-Turbo (fp16, 4 steps) generating crisp per-scene PNGs (~1-1.5s/scene on RTX 5070)
  - ai_motion : Local LTX-Video 2B v0.9.5 (bfloat16, subprocess CPU T5 + model CPU offload) generating animated per-scene MP4 clips

Invoked as a subprocess by clipper.faceless:
    G:\AI\ChaserClip-VideoGen\.venv\Scripts\python.exe -u clipper/faceless_visual_worker.py --config job_config.json

Emits one JSON event per line on stdout:
    {"type": "progress", "stage": "...", "progress": 0..100, "scene": i, "total_scenes": n, "message": "..."}
    {"type": "done", "files": [...], "engine": "...", "elapsed_s": ...}
    {"type": "error", "message": "..."}
"""
from __future__ import annotations

import argparse
import gc
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from pathlib import Path
from typing import Any

from PIL import Image


SDXL_DIMS: dict[str, tuple[int, int]] = {
    '9:16': (576, 1024),
    '16:9': (1024, 576),
    '1:1': (768, 768),
}

LTX_DIMS: dict[str, tuple[int, int]] = {
    '9:16': (480, 832),
    '16:9': (832, 480),
    '1:1': (640, 640),
}

DEFAULT_NEGATIVE_PROMPT = (
    'text, watermark, logo, signature, blurry, low quality, worst quality, distorted face, '
    'extra limbs, deformed, ugly, jpeg artifacts, frame border, UI overlay, subtitles, captions'
)


def emit(payload: dict[str, Any]) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def encode_frames_to_mp4(
    ffmpeg_bin: str,
    frames: list[Image.Image],
    fps: int,
    out_mp4: Path,
    work_dir: Path,
) -> None:
    seq_dir = work_dir / f'frames_{out_mp4.stem}'
    seq_dir.mkdir(parents=True, exist_ok=True)
    for idx, frame in enumerate(frames):
        frame.convert('RGB').save(seq_dir / f'frame_{idx:05d}.png', format='PNG')
    cmd = [
        ffmpeg_bin,
        '-v', 'error',
        '-y',
        '-framerate', str(fps),
        '-i', str(seq_dir / 'frame_%05d.png'),
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '19',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, timeout=90)


def run_ai_scenes(cfg: dict[str, Any]) -> None:
    import torch
    from diffusers import AutoPipelineForText2Image

    if not torch.cuda.is_available():
        raise RuntimeError('CUDA GPU is not available inside the video-gen environment.')

    t0 = time.perf_counter()
    model_id = str(cfg.get('model_id') or 'stabilityai/sdxl-turbo')
    aspect_ratio = str(cfg.get('aspect_ratio') or '9:16')
    width, height = SDXL_DIMS.get(aspect_ratio, (576, 1024))
    scenes = list(cfg.get('scenes') or [])
    out_dir = Path(cfg['out_dir'])
    out_dir.mkdir(parents=True, exist_ok=True)
    steps = int(cfg.get('steps') or 4)
    total = max(1, len(scenes))

    emit({
        'type': 'progress',
        'stage': 'loading_visual_model',
        'progress': 36,
        'scene': 0,
        'total_scenes': total,
        'message': f'Loading {model_id.split("/")[-1]} on CUDA GPU\u2026',
    })

    # Prefer local cache first for fast startup; auto-download once if not cached yet.
    try:
        pipe = AutoPipelineForText2Image.from_pretrained(
            model_id,
            torch_dtype=torch.float16,
            variant='fp16',
            local_files_only=True,
        )
    except Exception:
        emit({
            'type': 'progress',
            'stage': 'downloading_visual_model',
            'progress': 38,
            'scene': 0,
            'total_scenes': total,
            'message': f'Downloading {model_id} (one-time local cache)\u2026',
        })
        pipe = AutoPipelineForText2Image.from_pretrained(
            model_id,
            torch_dtype=torch.float16,
            variant='fp16',
            local_files_only=False,
        )

    pipe.to('cuda')
    pipe.set_progress_bar_config(disable=True)
    if hasattr(pipe, 'vae') and hasattr(pipe.vae, 'enable_slicing'):
        pipe.vae.enable_slicing()

    files: list[str] = []
    for idx, sc in enumerate(scenes):
        prompt = str(sc.get('prompt') or 'cinematic atmospheric scene, ultra detailed, dramatic lighting')
        seed = int(sc.get('seed') or (1000 + idx * 97))
        gen = torch.Generator(device='cuda').manual_seed(seed)

        pct = 40 + int(42 * (idx / total))
        emit({
            'type': 'progress',
            'stage': 'generating_visuals',
            'progress': min(82, pct),
            'scene': idx + 1,
            'total_scenes': total,
            'message': f'Rendering AI scene {idx + 1}/{total}\u2026',
        })

        with torch.inference_mode():
            img = pipe(
                prompt=prompt,
                width=width,
                height=height,
                num_inference_steps=steps,
                guidance_scale=0.0,
                generator=gen,
            ).images[0]

        out_png = out_dir / f'scene_{idx:03d}.png'
        img.convert('RGB').save(out_png, format='PNG')
        files.append(str(out_png))

    del pipe
    gc.collect()
    torch.cuda.empty_cache()

    emit({
        'type': 'done',
        'files': files,
        'engine': 'sdxl-turbo',
        'width': width,
        'height': height,
        'elapsed_s': round(time.perf_counter() - t0, 2),
    })


def run_encode_prompts(cfg: dict[str, Any]) -> None:
    """Encode all scene prompts and negative prompt with T5 in an isolated process.

    T5-XXL (~9.5 GB in bfloat16) does not reliably return freed heap pages to the OS on
    Windows after del/gc.collect(). Running it in a short-lived child process that writes
    the resulting embeddings to disk and exits guarantees the RAM is reclaimed before
    LTXConditionPipeline loads.
    """
    import torch
    from transformers import T5EncoderModel, T5Tokenizer

    model_id = str(cfg.get('model_id') or 'Lightricks/LTX-Video-0.9.5')
    local_only = bool(cfg.get('local_files_only', True))
    scenes = list(cfg.get('scenes') or [])
    negative_prompt = str(cfg.get('negative_prompt') or DEFAULT_NEGATIVE_PROMPT)
    embeds_path = Path(cfg['embeds_path'])
    embeds_path.parent.mkdir(parents=True, exist_ok=True)

    tokenizer = T5Tokenizer.from_pretrained(model_id, subfolder='tokenizer', local_files_only=local_only)
    text_encoder = T5EncoderModel.from_pretrained(
        model_id,
        subfolder='text_encoder',
        torch_dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        local_files_only=local_only,
    )
    text_encoder.eval()

    def encode_cpu(text: str) -> tuple[torch.Tensor, torch.Tensor]:
        ti = tokenizer(
            [text],
            padding='max_length',
            max_length=256,
            truncation=True,
            add_special_tokens=True,
            return_tensors='pt',
        )
        mask = ti.attention_mask.bool()
        with torch.no_grad():
            emb = text_encoder(ti.input_ids, attention_mask=mask)[0]
        return emb.to(dtype=torch.bfloat16, device='cpu').contiguous(), mask.to(device='cpu').contiguous()

    scene_embeds = [
        encode_cpu(str(sc.get('prompt') or 'cinematic atmospheric motion scene'))
        for sc in scenes
    ]
    neg_tuple = encode_cpu(negative_prompt)
    torch.save({'scenes': scene_embeds, 'neg': neg_tuple}, embeds_path)


def _encode_prompts_subprocess(
    cfg: dict[str, Any],
    embeds_path: Path,
    work_dir: Path,
) -> None:
    """Invoke this worker in --encode-prompts mode so T5 RAM is reclaimed on process exit."""
    enc_cfg = {
        'mode': 'encode_prompts',
        'model_id': str(cfg.get('model_id') or 'Lightricks/LTX-Video-0.9.5'),
        'local_files_only': bool(cfg.get('local_files_only', True)),
        'scenes': list(cfg.get('scenes') or []),
        'negative_prompt': str(cfg.get('negative_prompt') or DEFAULT_NEGATIVE_PROMPT),
        'embeds_path': str(embeds_path),
    }
    enc_cfg_path = work_dir / 'encode_prompts_config.json'
    enc_cfg_path.write_text(json.dumps(enc_cfg, ensure_ascii=False), encoding='utf-8')

    env = dict(os.environ)
    env['PYTHONUTF8'] = '1'
    env['PYTHONIOENCODING'] = 'utf-8'

    cmd = [
        sys.executable,
        '-u',
        str(Path(__file__).resolve()),
        '--encode-prompts',
        '--config',
        str(enc_cfg_path),
    ]
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        env=env,
        check=False,
    )
    if proc.returncode != 0 or not embeds_path.is_file():
        detail = (proc.stderr or proc.stdout or '').strip()[-800:]
        raise RuntimeError(
            f'T5 prompt-encoding subprocess failed (exit {proc.returncode}): {detail or "no embeddings written"}'
        )


def run_ai_motion(cfg: dict[str, Any]) -> None:
    import torch
    from diffusers import LTXConditionPipeline

    if not torch.cuda.is_available():
        raise RuntimeError('CUDA GPU is not available inside the video-gen environment.')

    t0 = time.perf_counter()
    model_id = str(cfg.get('model_id') or 'Lightricks/LTX-Video-0.9.5')
    aspect_ratio = str(cfg.get('aspect_ratio') or '9:16')
    width, height = LTX_DIMS.get(aspect_ratio, (480, 832))
    scenes = list(cfg.get('scenes') or [])
    out_dir = Path(cfg['out_dir'])
    out_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = str(cfg.get('ffmpeg_bin') or 'ffmpeg')
    steps = int(cfg.get('steps') or 24)
    guidance_scale = float(cfg.get('guidance_scale') or 3.5)
    fps = int(cfg.get('fps') or 24)
    local_only = bool(cfg.get('local_files_only', True))
    total = max(1, len(scenes))

    work_dir = Path(tempfile.mkdtemp(prefix='clipper_faceless_ltx_'))
    pipe = None
    neg_embeds_cuda = None
    neg_mask_cuda = None
    files: list[str] = []
    try:
        emit({
            'type': 'progress',
            'stage': 'encoding_prompts',
            'progress': 36,
            'scene': 0,
            'total_scenes': total,
            'message': f'Encoding {total} scene prompt(s) in isolated CPU process for LTX-Video 2B\u2026',
        })

        embeds_path = work_dir / 'prompt_embeds.pt'
        _encode_prompts_subprocess(cfg, embeds_path, work_dir)
        embed_data = torch.load(embeds_path, map_location='cpu')
        scene_embeds: list[tuple[torch.Tensor, torch.Tensor]] = list(embed_data['scenes'])
        neg_embeds, neg_mask = embed_data['neg']
        try:
            embeds_path.unlink(missing_ok=True)
        except OSError:
            pass

        emit({
            'type': 'progress',
            'stage': 'loading_visual_model',
            'progress': 42,
            'scene': 0,
            'total_scenes': total,
            'message': 'Loading LTX-Video 2B transformer & VAE with CPU offload\u2026',
        })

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
        pipe.set_progress_bar_config(disable=True)

        torch.cuda.empty_cache()
        neg_embeds_cuda = neg_embeds.to('cuda')
        neg_mask_cuda = neg_mask.to('cuda')

        for idx, sc in enumerate(scenes):
            dur_s = float(sc.get('duration_s') or 4.0)
            num_frames = int(sc.get('num_frames') or (49 if dur_s < 3.2 else 73))
            seed = int(sc.get('seed') or (2000 + idx * 131))
            gen = torch.Generator(device='cuda').manual_seed(seed)

            pct = 44 + int(38 * (idx / total))
            emit({
                'type': 'progress',
                'stage': 'generating_visuals',
                'progress': min(82, pct),
                'scene': idx + 1,
                'total_scenes': total,
                'message': f'Generating LTX-Video motion clip {idx + 1}/{total} ({num_frames} frames)\u2026',
            })

            emb_cuda = scene_embeds[idx][0].to('cuda')
            mask_cuda = scene_embeds[idx][1].to('cuda')

            result = pipe(
                conditions=None,
                prompt=None,
                negative_prompt=None,
                prompt_embeds=emb_cuda,
                prompt_attention_mask=mask_cuda,
                negative_prompt_embeds=neg_embeds_cuda,
                negative_prompt_attention_mask=neg_mask_cuda,
                width=width,
                height=height,
                num_frames=num_frames,
                num_inference_steps=steps,
                guidance_scale=guidance_scale,
                frame_rate=fps,
                decode_timestep=0.05,
                decode_noise_scale=0.025,
                generator=gen,
            )
            frames = list(result.frames[0])
            out_mp4 = out_dir / f'scene_{idx:03d}.mp4'
            encode_frames_to_mp4(ffmpeg_bin, frames, fps, out_mp4, work_dir)
            files.append(str(out_mp4))

            del emb_cuda, mask_cuda, result, frames
            torch.cuda.empty_cache()
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
        if pipe is not None:
            del pipe
        if neg_embeds_cuda is not None:
            del neg_embeds_cuda
        if neg_mask_cuda is not None:
            del neg_mask_cuda
        gc.collect()
        torch.cuda.empty_cache()

    emit({
        'type': 'done',
        'files': files,
        'engine': 'ltx-video-0.9.5',
        'width': width,
        'height': height,
        'elapsed_s': round(time.perf_counter() - t0, 2),
    })


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            try:
                stream.reconfigure(encoding='utf-8', errors='replace')
            except Exception:
                pass

    parser = argparse.ArgumentParser(description='CLIPPER Faceless CUDA visual worker')
    parser.add_argument('--config', required=True, help='Path to JSON job config')
    parser.add_argument(
        '--encode-prompts',
        action='store_true',
        help='Run isolated T5 text encoding only and exit so OS memory is reclaimed',
    )
    args = parser.parse_args()

    try:
        cfg = json.loads(Path(args.config).read_text(encoding='utf-8'))
        mode = str(cfg.get('mode') or 'ai_scenes')
        if args.encode_prompts or mode == 'encode_prompts':
            run_encode_prompts(cfg)
        elif mode == 'ai_motion':
            run_ai_motion(cfg)
        else:
            run_ai_scenes(cfg)
        return 0
    except Exception as exc:
        emit({
            'type': 'error',
            'message': f'{type(exc).__name__}: {exc}',
            'traceback': traceback.format_exc()[-1500:],
        })
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
