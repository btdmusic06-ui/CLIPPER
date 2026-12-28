"""Internal fixed-action worker; launched only by the native Stickman adapter."""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import wave

# The isolated interpreter ignores ambient PYTHONPATH. Load only the same
# trusted installed/reviewed source directory as this file.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from clipper import media_env, faceless_desk, faceless_kokoro
from clipper import native_stickman as adapter
from clipper.generator.planner import load_preset
from clipper.generator.providers.local_rig import LocalRigProvider
from clipper.generator.timing import BEAT_WINDOWS
from PIL import Image
import numpy as np


class RenderFailure(RuntimeError):
    pass


def _cpu_limit():
    # Windows child processes inherit the worker's bounded affinity. Existing
    # native local generator is left unchanged.
    try:
        import psutil
        p = psutil.Process()
        allowed = p.cpu_affinity()
        if len(allowed) > 4:
            p.cpu_affinity(allowed[:4])
    except (AttributeError, OSError, ImportError):
        pass


def _run(args, timeout=60, *, capture=False):
    return subprocess.run(args, cwd=Path.cwd(), check=True, timeout=timeout,
                          stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout


def _voices():
    # Only the exact validated local Kokoro voice is exposed. Windows SAPI
    # succeeded in a standalone sample but failed repeated native-route QA;
    # neither that path nor other voice presets are advertised/substituted.
    # Faceless narration may include additional descriptive metadata (e.g.
    # style). Keep the native Stickman IPC contract a fixed public projection.
    keys = ("id", "label", "locale", "gender")
    return [{key: v[key] for key in keys}
            for v in faceless_kokoro.status()["choices"]
            if isinstance(v, dict) and v.get("id") == "local:kokoro:am_michael"
            and all(isinstance(v.get(key), str) and len(v[key]) <= 120 for key in keys)]


def _progress(stage, shot_index):
    Path("progress.tmp").write_text(json.dumps({"stage": stage, "shot_index": shot_index}), encoding="utf-8")
    os.replace("progress.tmp", "progress.json")


def _reserve(directory):
    if shutil.disk_usage(directory).free < adapter.MIN_FREE:
        raise RenderFailure("space")


def _probe():
    ffmpeg = media_env.find_binary("ffmpeg")
    ffprobe = media_env.find_binary("ffprobe")
    if not ffmpeg or not ffprobe:
        return {"ok": False}
    encoders = _run([ffmpeg, "-hide_banner", "-encoders"], timeout=8, capture=True)
    filters = _run([ffmpeg, "-hide_banner", "-filters"], timeout=8, capture=True)
    _run([ffprobe, "-version"], timeout=8)
    preset = load_preset("ricks_clips_stickman")
    if (b"libx264" not in encoders or b" aac " not in encoders
            or b" ass " not in filters or len(preset["characters"]) < 2):
        return {"ok": False}
    voices = _voices()
    # Readiness is an actual short offline model inference, not only file or
    # package presence. The probe creates no user media and keeps no audio.
    if voices:
        sample = Path.cwd() / "voice-probe.wav"
        try:
            _, duration, _ = faceless_kokoro.synthesize("Local voice is ready.", sample, voices[0]["id"])
            if not _wav_ok(sample, duration):
                voices = []
        except Exception:
            voices = []
        finally:
            sample.unlink(missing_ok=True)
    return {"ok": True, "voices": voices}


def _wav_ok(file, duration):
    if not file.is_file() or file.stat().st_size > 8 * 1024**2:
        return False
    try:
        with wave.open(str(file), "rb") as wav:
            samples = wav.getnframes()
            actual = samples / wav.getframerate()
            if (not .1 <= actual <= 10 or abs(actual - duration) > .1
                    or wav.getnchannels() not in (1, 2) or wav.getsampwidth() != 2):
                return False
            pcm = np.frombuffer(wav.readframes(samples), dtype="<i2").astype(np.float32) / 32768
            return bool(pcm.size and np.max(np.abs(pcm)) > .01
                        and np.sqrt(np.mean(pcm * pcm)) > .0005)
    except (wave.Error, OSError, ValueError):
        return False


def _verify_keyframe(path, characters):
    # The rig itself writes anatomy/safe-zone metadata and the frame is actually
    # decoded. Verify those plus dimensions, contrast; no claim of external VLM QA.
    try:
        with Image.open(path) as im:
            info = im.text
            gray = np.asarray(im.convert("L"))
            return (im.size == (adapter.WIDTH, adapter.HEIGHT) and gray.std() >= 8
                    and int(info["clipex_arms"]) == 2 and int(info["clipex_legs"]) == 2
                    and int(info["clipex_characters"]) == characters
                    and 15 <= float(info["clipex_subject_top_pct"])
                    and float(info["clipex_subject_bottom_pct"]) <= 78
                    and 22.5 <= float(info["clipex_subject_cx_pct"]) <= 77.5)
    except (OSError, KeyError, ValueError, TypeError):
        return False


def _media(path):
    info = media_env.probe_media(path, local_only=True)
    return bool(info.get("valid") and info.get("width") == adapter.WIDTH
                and info.get("height") == adapter.HEIGHT and info.get("video_codec") == "h264"
                and abs((info.get("duration") or 0) - adapter.FRAMES / adapter.FPS) <= .045
                and abs((info.get("fps") or 0) - adapter.FPS) < .02 and not info.get("has_audio"))


def _render(options):
    options = adapter.validate(options)
    ffmpeg = media_env.ffmpeg_bin()
    ffprobe = media_env.ffprobe_bin()
    home = Path.cwd()
    _reserve(home)
    if options["voice"] not in {v["id"] for v in _voices()}:
        raise RenderFailure("voice_unavailable")
    rig = LocalRigProvider()
    cast = load_preset("ricks_clips_stickman")["characters"][:options["characters"]]
    words = []
    # Preflight real narration first so overlong lines fail before CPU rendering.
    for i, (beat, scene, window) in enumerate(zip(adapter.BEATS, options["beats"], BEAT_WINDOWS), 1):
        _reserve(home)
        _progress("narrating", i)
        wav = home / f"voice_{i}.wav"
        try:
            _, duration, _ = faceless_kokoro.synthesize(scene["text"], wav, options["voice"])
        except Exception:
            raise RenderFailure(f"voice_beat_{i}") from None
        if not math.isfinite(duration) or duration > window[1] - window[0] - .02:
            raise RenderFailure(f"beat_{i}_too_long")
        if not _wav_ok(wav, duration):
            raise RenderFailure(f"voice_beat_{i}")
        words.append({"text": scene["text"], "start": window[0], "end": window[0] + duration})
    for i, (beat, scene) in enumerate(zip(adapter.BEATS, options["beats"]), 1):
        _reserve(home)
        _progress("rendering", i)
        key = home / f"keyframe_{i}.png"
        shot = home / f"shot_{i}.mp4"
        metadata = {"lane": options["lane"], "beat": beat, "emotion": scene["emotion"], "characters": cast}
        # Actual untouched local rig methods. The text is NOT a visual prompt.
        rig.generate_keyframe("", key, metadata=metadata)
        if not _verify_keyframe(key, options["characters"]) or key.stat().st_size > adapter.MAX_IMAGE:
            raise RenderFailure("visual_invalid")
        rig.animate(key, shot, duration_s=adapter.FRAMES / adapter.FPS, metadata=metadata)
        if not _media(shot) or shot.stat().st_size > adapter.MAX_MEDIA:
            raise RenderFailure("visual_invalid")
    _reserve(home)
    _progress("compositing", 4)
    Path("shots.txt").write_text("".join(f"file 'shot_{i}.mp4'\n" for i in range(1, 5)), encoding="ascii")
    # All inputs are fixed filenames under the isolated local job. No network
    # protocol, user-selected path, user-provided filter expression or track.
    argv = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-protocol_whitelist", "file,pipe", "-f", "concat", "-safe", "1", "-i", "shots.txt"]
    for i in range(1, 5):
        argv.extend(["-protocol_whitelist", "file,pipe", "-i", f"voice_{i}.wav"])
    parts = [f"[{i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,"
             f"adelay={round(BEAT_WINDOWS[i-1][0]*1000)}:all=1[a{i}]" for i in range(1, 5)]
    parts.append("".join(f"[a{i}]" for i in range(1,5)) +
                 f"amix=inputs=4:normalize=0:duration=longest,apad,atrim=duration={adapter.DURATION:.8f}[voice]")
    argv.extend(["-filter_complex", ";".join(parts), "-map", "0:v:0", "-map", "[voice]"])
    if options["captions_enabled"]:
        # Existing local phrase captions, source text has already rejected ASS
        # braces/backslashes/control characters. Timing is estimated from speech.
        Path("captions.ass").write_text(faceless_desk.documentary_captions(
            words, adapter.DURATION, adapter.WIDTH, adapter.HEIGHT), encoding="utf-8")
        argv.extend(["-vf", "ass=captions.ass", "-c:v", "libx264", "-threads", "2",
                     "-preset", "ultrafast", "-crf", "21", "-pix_fmt", "yuv420p"])
    else:
        argv.extend(["-c:v", "copy"])
    argv.extend(["-c:a", "aac", "-b:a", "128k", "-ar", "48000",
                 "-frames:v", str(adapter.FRAMES * 4), "-t", f"{adapter.DURATION:.8f}",
                 "-movflags", "+faststart", "story.mp4"])
    _run(argv, timeout=75)
    _progress("verifying", 4)
    probe = json.loads(_run([ffprobe, "-v", "error", "-protocol_whitelist", "file,pipe",
                            "-count_frames", "-show_streams", "-show_format",
                            "-print_format", "json", "story.mp4"], timeout=35, capture=True))
    streams = probe.get("streams", [])
    video = [s for s in streams if s.get("codec_type") == "video"]
    audio = [s for s in streams if s.get("codec_type") == "audio"]
    if (len(video) != 1 or len(audio) != 1 or len(streams) != 2
            or video[0].get("codec_name") != "h264" or video[0].get("width") != adapter.WIDTH
            or video[0].get("height") != adapter.HEIGHT or int(video[0].get("nb_read_frames", 0)) != adapter.FRAMES*4
            or audio[0].get("codec_name") != "aac"
            or abs(float(probe["format"]["duration"]) - adapter.DURATION) > .08
            or abs(float(audio[0].get("duration", 0)) - adapter.DURATION) > .10
            or Path("story.mp4").stat().st_size > adapter.MAX_MEDIA):
        raise RenderFailure("visual_invalid")
    # Remove intermediate shots and speech samples: final narrated MP4 and four
    # verified original rig keyframes are the only deliverables.
    for name in ["shots.txt", "captions.ass"] + [f"{kind}_{i}.{ext}" for kind,ext in
                    (("voice","wav"),("shot","mp4")) for i in range(1,5)]:
        Path(name).unlink(missing_ok=True)
    return {"ok": True, "frames": adapter.FRAMES*4, "caption_timing": "phrase-estimated" if options["captions_enabled"] else "off"}


def main():
    _cpu_limit()
    try:
        payload = json.loads(sys.stdin.buffer.read(8193))
        if not isinstance(payload, dict) or payload.get("action") not in ("probe", "render"):
            raise ValueError()
        result = _probe() if payload["action"] == "probe" else _render(payload["options"])
    except RenderFailure as exc:
        result = {"ok": False, "error": str(exc)}
    except Exception:
        result = {"ok": False, "error": "runtime"}
    Path("result.json").write_text(json.dumps(result, ensure_ascii=True), encoding="utf-8")
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
