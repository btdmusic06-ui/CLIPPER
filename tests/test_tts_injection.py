"""User text must never reach espeak as a command-line option.

Text such as "-f/proc/self/environ" used to be passed as espeak's last argument, where espeak read
it as "speak this file", so a dub could read a server file (for example the process environment,
with its secrets) aloud into a video the user downloads. The same went for the language code.
"""
from __future__ import annotations

import shutil
import subprocess
import wave
from pathlib import Path

import pytest

from clipper import dubbing, faceless


def _fake_run(calls: list[list[str]]):
    """Stand-in for subprocess.run: records argv and writes a tiny WAV where espeak would."""
    def run(cmd, *args, **kwargs):
        calls.append(list(cmd))
        out = Path(cmd[cmd.index('-w') + 1])
        with wave.open(str(out), 'wb') as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(22050)
            wf.writeframes(b'\x10\x00' * 22050)
        text_file = Path(cmd[cmd.index('-f') + 1])
        calls.append(['<text file>', text_file.read_text(encoding='utf-8')])
        return subprocess.CompletedProcess(cmd, 0, '', '')
    return run


ATTACK = '-f/proc/self/environ'


def test_dub_text_is_passed_in_a_file_not_as_an_argument(tmp_path, monkeypatch):
    calls: list[list[str]] = []
    monkeypatch.setattr(dubbing, 'detect_tts_engine', lambda: {'available': True, 'engine': 'espeak-ng'})
    monkeypatch.setattr(dubbing.subprocess, 'run', _fake_run(calls))
    monkeypatch.setattr(dubbing.audio_ops, 'measure_audio_stats', lambda p: {'mean_volume_db': -20.0})

    dubbing.synthesize_speech(ATTACK, tmp_path / 'out.wav', language='-f.env')

    argv, (_, spoken) = calls[0], calls[1]
    assert ATTACK not in argv and not any(a.startswith('-f/') for a in argv)
    assert spoken == ATTACK  # the text is spoken as text
    assert argv[argv.index('-v') + 1] == 'en'  # a language that looks like an option is not used


@pytest.mark.parametrize('lang, voice', [
    ('en', 'en'), ('pt-BR', 'pt-br'), ('en_gb', 'en-gb'), ('en-gb-x-rp', 'en-gb-x-rp'), ('cmn', 'cmn'),
    ('-f.env', 'en'), ('--stdin', 'en'), ('', 'en'), (None, 'en'), ('Spanish', 'en'), ('en -f x', 'en'),
])
def test_espeak_voice_only_accepts_language_codes(lang, voice):
    assert dubbing.espeak_voice(lang) == voice


def test_faceless_espeak_fallback_passes_the_script_in_a_file(tmp_path, monkeypatch):
    calls: list[list[str]] = []
    monkeypatch.setattr(faceless.shutil, 'which', lambda name: 'espeak-ng' if name == 'espeak-ng' else None)
    monkeypatch.setattr(faceless.subprocess, 'run', _fake_run(calls))
    monkeypatch.setattr(faceless.media_env, 'probe_media', lambda p: {'duration': 1.0})

    words, duration = faceless._synthesize_espeak(ATTACK, tmp_path / 'narration.wav')

    argv, (_, spoken) = calls[0], calls[1]
    assert ATTACK not in argv and spoken == ATTACK
    assert not list(tmp_path.glob('*.tts.txt'))  # the text file is cleaned up
    assert words and duration >= 0.8


@pytest.mark.skipif(not (shutil.which('espeak-ng') or shutil.which('espeak')), reason='espeak is not installed')
def test_real_espeak_speaks_the_text_instead_of_reading_the_file(tmp_path, monkeypatch):
    """With a real espeak: if "-f<file>" were still an option, the long file would be read aloud."""
    secret = tmp_path / 'secret.txt'
    secret.write_text('confidential value ' * 300, encoding='utf-8')  # about a minute of speech
    engine = 'espeak-ng' if shutil.which('espeak-ng') else 'espeak'
    monkeypatch.setattr(dubbing, 'detect_tts_engine', lambda: {'available': True, 'engine': engine})
    monkeypatch.setattr(dubbing.audio_ops, 'measure_audio_stats', lambda p: {'mean_volume_db': -20.0})

    out = tmp_path / 'out.wav'
    dubbing.synthesize_speech(f'-f{secret}', out, language='en')

    with wave.open(str(out), 'rb') as wf:
        seconds = wf.getnframes() / float(wf.getframerate())
    assert 0 < seconds < 15, f'{seconds:.1f}s of audio: espeak read the file instead of the text'
