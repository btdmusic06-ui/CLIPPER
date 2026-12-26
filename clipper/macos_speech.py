"""Optional native macOS offline speech synthesis using existing system voices.

This never downloads voices or executes user text as command arguments. It is
used only when the Apple system executable and a matching listed voice exist.
The ordinary Edge neural Voice Studio is separate and requires internet access.
"""
from __future__ import annotations

import os
import re
import subprocess
import tempfile
from pathlib import Path

from clipper import media_env, platform_runtime

_VOICE_LINE = re.compile(r'^(.+?)\s+([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8}){1,3})\s+#')


def executable() -> str | None:
    path = Path('/usr/bin/say')
    if platform_runtime.is_macos() and path.is_file() and os.access(path, os.X_OK):
        return str(path)
    return None


def parse_voices(text: str) -> list[tuple[str, str]]:
    result = []
    for line in text.splitlines():
        m = _VOICE_LINE.match(line.strip())
        if m:
            name, locale = m.groups()
            if name and not name.startswith('-') and '\x00' not in name:
                value = (name.strip(), locale.lower().replace('_', '-'))
                if value not in result:
                    result.append(value)
    return result


def installed_voices() -> list[tuple[str, str]]:
    exe = executable()
    if not exe:
        return []
    try:
        result = subprocess.run([exe, '-v', '?'], capture_output=True, text=True, timeout=8, check=True)
        return parse_voices(result.stdout or '')
    except (OSError, subprocess.SubprocessError):
        return []


def choose_voice(voices: list[tuple[str, str]], language: str, preferred: str = '') -> str:
    lang = (language or 'en').strip().lower().replace('_', '-')
    if lang == 'english':
        lang = 'en'
    if not re.fullmatch(r'[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}', lang):
        raise ValueError('Choose an installed speech language.')
    exact = [name for name, locale in voices if locale == lang]
    base = [name for name, locale in voices if locale.split('-')[0] == lang.split('-')[0]]
    matches = exact + [name for name in base if name not in exact]
    if preferred in matches:
        return preferred
    if matches:
        return matches[0]
    raise RuntimeError(f'No installed macOS voice for {lang}; choose another language or install a voice in System Settings.')


def synthesize(text: str, output: Path, *, language: str, voice: str = '') -> str:
    exe = executable()
    ff = media_env.find_binary('ffmpeg')
    if not exe or not ff:
        raise RuntimeError('macOS speech synthesis or FFmpeg is unavailable on this computer.')
    selected = choose_voice(installed_voices(), language, voice)
    output = Path(output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    # Text can begin with an option or contain paths; the OS command reads only
    # our temporary UTF-8 file. No shell, no interpolation, no voice downloads.
    with tempfile.TemporaryDirectory(prefix='clipex-say-') as td:
        folder = Path(td)
        text_file = folder / 'speech.txt'
        aiff = folder / 'speech.aiff'
        text_file.write_text(text, encoding='utf-8')
        try:
            subprocess.run([exe, '-v', selected, '-f', str(text_file), '-o', str(aiff)],
                           capture_output=True, timeout=90, check=True)
            if not aiff.is_file() or aiff.stat().st_size == 0:
                raise RuntimeError('macOS voice did not generate audio.')
            subprocess.run([ff, '-hide_banner', '-nostdin', '-v', 'error', '-y',
                '-i', str(aiff), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', str(output)],
                capture_output=True, timeout=60, check=True)
        except (OSError, subprocess.SubprocessError) as exc:
            raise RuntimeError('macOS voice synthesis failed. Check whether the selected voice is installed.') from exc
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError('macOS voice did not generate a playable WAV.')
    return selected
