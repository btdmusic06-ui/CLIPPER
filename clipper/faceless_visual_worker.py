r"""Isolated CUDA worker for CLIPPER Faceless Video scene generation.

Supports two visual modes inside the ChaserClip-VideoGen CUDA venv:
  - ai_scenes : Local SDXL-Turbo (fp16, 4 steps) generating crisp per-scene PNGs (~1-1.5s/scene on RTX 5070)
  - ai_motion : Local LTX-Video 2B v0.9.5 (bfloat16, CPU T5 + model CPU offload) generating animated per-scene MP4 clips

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
import subprocess
import socket
import sys
import tempfile
import time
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
    model_id = str(cfg.get('model_id') or '')
    if model_id.startswith(('\\\\', '//')) or not Path(model_id).is_absolute() or not Path(model_id).is_dir():
        raise RuntimeError('Select a local SDXL snapshot.')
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
        'message': 'Loading local SDXL-Turbo on CUDA GPU.',
    })

    # Desktop rendering never downloads weights or sends prompts to a hosted model.
    pipe = AutoPipelineForText2Image.from_pretrained(
        model_id, torch_dtype=torch.float16, variant='fp16', local_files_only=True, use_safetensors=True,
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
            'message': f'Rendering AI scene {idx + 1}/{total}…',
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


def run_ai_motion(cfg: dict[str, Any]) -> None:
    import torch
    from diffusers import LTXConditionPipeline
    from transformers import T5EncoderModel, T5Tokenizer

    if not torch.cuda.is_available():
        raise RuntimeError('CUDA GPU is not available inside the video-gen environment.')

    t0 = time.perf_counter()
    model_id = str(cfg.get('model_id') or '')
    if model_id.startswith(('\\\\', '//')) or not Path(model_id).is_absolute() or not Path(model_id).is_dir():
        raise RuntimeError('Select a local LTX snapshot.')
    aspect_ratio = str(cfg.get('aspect_ratio') or '9:16')
    width, height = LTX_DIMS.get(aspect_ratio, (480, 832))
    scenes = list(cfg.get('scenes') or [])
    out_dir = Path(cfg['out_dir'])
    out_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = str(cfg.get('ffmpeg_bin') or 'ffmpeg')
    negative_prompt = str(cfg.get('negative_prompt') or DEFAULT_NEGATIVE_PROMPT)
    steps = int(cfg.get('steps') or 24)
    guidance_scale = float(cfg.get('guidance_scale') or 3.5)
    fps = int(cfg.get('fps') or 24)
    local_only = True
    total = max(1, len(scenes))

    emit({
        'type': 'progress',
        'stage': 'encoding_prompts',
        'progress': 36,
        'scene': 0,
        'total_scenes': total,
        'message': f'Encoding {total} scene prompt(s) on CPU for LTX-Video 2B…',
    })

    tokenizer = T5Tokenizer.from_pretrained(model_id, subfolder='tokenizer', local_files_only=local_only, trust_remote_code=False)
    text_encoder = T5EncoderModel.from_pretrained(
        model_id,
        subfolder='text_encoder',
        torch_dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        local_files_only=local_only,
        use_safetensors=True,
        trust_remote_code=False,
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

    scene_embeds: list[tuple[torch.Tensor, torch.Tensor]] = []
    for sc in scenes:
        scene_embeds.append(encode_cpu(str(sc.get('prompt') or 'cinematic atmospheric motion scene')))
    neg_embeds, neg_mask = encode_cpu(negative_prompt)

    del text_encoder
    del tokenizer
    gc.collect()

    emit({
        'type': 'progress',
        'stage': 'loading_visual_model',
        'progress': 42,
        'scene': 0,
        'total_scenes': total,
        'message': 'Loading LTX-Video 2B transformer & VAE with CPU offload…',
    })

    pipe = LTXConditionPipeline.from_pretrained(
        model_id,
        text_encoder=None,
        tokenizer=None,
        torch_dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
        local_files_only=local_only,
        use_safetensors=True,
    )
    pipe.vae.enable_tiling()
    pipe.enable_model_cpu_offload()
    pipe.set_progress_bar_config(disable=True)

    torch.cuda.empty_cache()
    neg_embeds_cuda = neg_embeds.to('cuda')
    neg_mask_cuda = neg_mask.to('cuda')

    files: list[str] = []
    work_dir = Path(tempfile.mkdtemp(prefix='clipper_faceless_ltx_'))
    try:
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
                'message': f'Generating LTX-Video motion clip {idx + 1}/{total} ({num_frames} frames)…',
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
        import shutil
        shutil.rmtree(work_dir, ignore_errors=True)
        del pipe, neg_embeds_cuda, neg_mask_cuda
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
    parser = argparse.ArgumentParser(description='CLIPPER Faceless CUDA visual worker')
    parser.add_argument('--config', required=True, help='Path to JSON job config')
    args = parser.parse_args()

    try:
        cfg = json.loads(Path(args.config).read_text(encoding='utf-8'))
        cfg['local_files_only'] = True
        if cfg['local_files_only']:
            os.environ['HF_HUB_OFFLINE'] = '1'
            os.environ['TRANSFORMERS_OFFLINE'] = '1'
            os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
            def blocked(*_a, **_kw):
                raise RuntimeError('Network is unavailable in this offline visual worker.')
            socket.socket.connect = blocked
            socket.socket.connect_ex = blocked
            socket.create_connection = blocked
        mode = str(cfg.get('mode') or 'ai_scenes')
        if mode == 'ai_motion':
            run_ai_motion(cfg)
        else:
            run_ai_scenes(cfg)
        return 0
    except Exception:
        emit({
            'type': 'error',
            'message': 'Local visual worker failed. Check the trusted runtime and model.',
        })
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
