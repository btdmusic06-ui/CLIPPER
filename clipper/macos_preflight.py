"""Native macOS local-engine setup gate; never downloads a model or opens user data.

Usage from the packaged resource root with its native Python:
    python -m clipper.macos_preflight
Exit zero only after a supported ARM64 Mac and the required real CPU/FFmpeg
runtime checks pass. --portable is a diagnostic for non-Mac CI; it may verify
portable primitives, but it never certifies a native Mac runtime.
"""
from __future__ import annotations

import argparse
import importlib
import json
import sqlite3
import sys
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from clipper import media_env, platform_runtime


_REQUIRED_IMPORTS = (
    'fastapi', 'uvicorn', 'pydantic', 'multipart', 'httpx', 'cv2', 'PIL',
    'numpy', 'stripe', 'cryptography', 'psutil', 'faster_whisper',
    'ctranslate2', 'av', 'onnxruntime', 'edge_tts', 'dotenv',
)


def check_runtime(*, portable: bool = False) -> dict[str, Any]:
    support = platform_runtime.mac_local_support()
    result: dict[str, Any] = {
        'native_supported': support.supported, 'architecture': support.architecture,
        'macos_version': support.macos_version, 'device': 'cpu', 'checks': {},
        'native_inference_verified': False, 'model_downloaded_by_preflight': False,
        'ready': False, 'reason': support.reason,
    }
    if not support.supported and not portable:
        return result
    checks = result['checks']
    checks['python_3_12'] = sys.version_info[:2] == (3, 12)
    import_failures: list[str] = []
    for name in _REQUIRED_IMPORTS:
        try:
            importlib.import_module(name)
        except Exception:
            import_failures.append(name)
    checks['core_imports'] = not import_failures
    result['missing_or_unusable_modules'] = import_failures
    try:
        import ctranslate2
        checks['whisper_cpu_int8'] = 'int8' in ctranslate2.get_supported_compute_types('cpu')
    except Exception:
        checks['whisper_cpu_int8'] = False
    try:
        import onnxruntime
        checks['onnx_cpu'] = 'CPUExecutionProvider' in onnxruntime.get_available_providers()
    except Exception:
        checks['onnx_cpu'] = False
    try:
        from cryptography.fernet import Fernet
        box = Fernet(Fernet.generate_key())
        checks['authenticated_encryption'] = box.decrypt(box.encrypt(b'local startup smoke')) == b'local startup smoke'
    except Exception:
        checks['authenticated_encryption'] = False
    try:
        with sqlite3.connect(':memory:') as db:
            db.execute('CREATE VIRTUAL TABLE test_fts USING fts5(text)')
            db.execute('INSERT INTO test_fts VALUES (?)', ('clipex',))
            checks['sqlite_fts5'] = bool(db.execute("SELECT 1 FROM test_fts WHERE test_fts MATCH 'clipex'").fetchone())
    except Exception:
        checks['sqlite_fts5'] = False

    ff = media_env.find_binary('ffmpeg')
    fp = media_env.find_binary('ffprobe')
    checks['ffmpeg_ffprobe_cpu_h264_ass'] = False
    if ff and fp:
        # Test the features we genuinely need, not a binary filename or an
        # encoder advertisement. The only render is a tiny synthetic frame.
        try:
            with tempfile.TemporaryDirectory(prefix='clipex-native-preflight-') as td:
                root = Path(td)
                (root / 'probe.ass').write_text(
                    '[Script Info]\nScriptType: v4.00+\nPlayResX: 192\nPlayResY: 108\n'
                    '[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, '
                    'OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, '
                    'Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, '
                    'MarginV, Encoding\nStyle: Default,Arial,14,&H00FFFFFF,&H000000FF,&H00000000,'
                    '&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,5,5,5,1\n'
                    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, '
                    'Effect, Text\nDialogue: 0,0:00:00.00,0:00:00.40,Default,,0,0,0,,CLIPEX\n',
                    encoding='utf-8',
                )
                subprocess.run([ff, '-hide_banner', '-nostdin', '-v', 'error', '-y',
                    '-f', 'lavfi', '-i', 'color=c=black:s=192x108:r=10:d=0.4',
                    '-vf', 'ass=probe.ass', '-c:v', 'libx264', '-threads', '1',
                    '-pix_fmt', 'yuv420p', '-frames:v', '4', 'probe.mp4'], cwd=root,
                    capture_output=True, timeout=30, check=True)
                media = media_env.probe_media(root / 'probe.mp4', local_only=True)
                checks['ffmpeg_ffprobe_cpu_h264_ass'] = bool(media.get('valid') and
                    media.get('video_codec') == 'h264' and media.get('width') == 192 and
                    media.get('height') == 108)
        except Exception:
            pass
    passed = all(checks.values())
    result['portable_checks_passed'] = passed
    result['ready'] = support.supported and passed
    if support.supported:
        result['reason'] = None if passed else 'Local setup check failed. Install the supported dependency set and FFmpeg with libx264/libass, or open CLIPEX online.'
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--portable', action='store_true', help='Run portable checks only; never certifies a Mac on non-Mac CI.')
    args = parser.parse_args()
    result = check_runtime(portable=args.portable)
    print(json.dumps(result, sort_keys=True), flush=True)
    raise SystemExit(0 if result['ready'] or (args.portable and result.get('portable_checks_passed')) else 1)


if __name__ == '__main__':
    main()
