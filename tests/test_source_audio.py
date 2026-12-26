"""Original-audio trim is non-destructive and follows original source time."""
import array
import math
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from clipper import media_env, compose
from clipper.audio_ops import AudioOptions
from clipper.editor import Edit, Timeline, prepare, export, timeline_spec, export_timeline


class SourceAudioValidation(unittest.TestCase):
    def test_pair_and_order(self):
        for kwargs in ({'source_start': 1}, {'source_start': 2, 'source_end': 1}, {'source_gain_db': float('nan')}):
            with self.assertRaises(ValidationError):
                AudioOptions(**kwargs)

    def test_source_bounds_and_fades(self):
        clip = {'start': 1.0, 'end': 5.0, 'words': []}
        for options in (AudioOptions(source_start=0, source_end=2),
                        AudioOptions(source_start=2, source_end=3, source_fade_in_s=1, source_fade_out_s=1)):
            with self.assertRaises(HTTPException) as result:
                prepare(clip, Edit(start=1, end=5, audio=options))
            self.assertEqual(result.exception.status_code, 422)
        spec = timeline_spec(clip, Timeline(segments=[{'start': 3, 'end': 5}, {'start': 1, 'end': 2}],
                                           audio=AudioOptions(source_fade_in_s=0.25)))
        self.assertEqual(spec['audio']['source_start'], 1.0)
        self.assertEqual(spec['audio']['source_end'], 5.0)
        for part in spec['parts']:
            self.assertEqual(part['audio'], spec['audio'])


class SourceAudioRender(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.folder.cleanup)
        cls.root = Path(cls.folder.name)
        cls.source = cls.root / 'calibration.mp4'
        cls.ff = media_env.ffmpeg_bin()
        # Generated solid color and a single, steady calibration tone; no music.
        try:
            subprocess.run([cls.ff, '-v', 'error', '-y',
                            '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=24:d=6',
                            '-f', 'lavfi', '-i', 'sine=frequency=997:sample_rate=48000:duration=6',
                            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', str(cls.source)],
                           check=True, timeout=30, capture_output=True)
        except FileNotFoundError:
            raise unittest.SkipTest('FFmpeg not installed')

    @staticmethod
    def original(words=None):
        return {'start': 1.0, 'end': 5.0, 'words': words or []}

    @staticmethod
    def settings():
        return dict(ratio='16:9', resolution='720p', fps=24, encoder='libx264')

    def rms(self, path, start, end):
        pcm = subprocess.check_output([self.ff, '-v', 'error', '-i', str(path),
                                       '-map', '0:a:0', '-f', 's16le',
                                       '-ac', '1', '-ar', '48000', '-'], timeout=30)
        samples = array.array('h', pcm)[round(start * 48000):round(end * 48000)]
        if sys.byteorder == 'big':
            samples.byteswap()
        self.assertTrue(samples, 'audio should not be shortened or removed')
        return math.sqrt(sum(x * x for x in samples) / len(samples))

    def assert_duration(self, path, duration):
        info = media_env.probe_media(path)
        self.assertAlmostEqual(float(info['duration']), duration, delta=0.12)

    def test_single_window_gain_and_fades(self):
        spec = prepare(self.original(), Edit(start=1, end=5, **self.settings(),
                       audio=AudioOptions(source_start=2, source_end=4, source_gain_db=-6,
                                          source_fade_in_s=0.5, source_fade_out_s=0.5)))
        out = self.root / 'single.mp4'
        export(self.source, spec, out, marked=False)
        self.assert_duration(out, 4)
        baseline = self.rms(self.source, 2.6, 3.2)
        mid = self.rms(out, 1.6, 2.2)
        self.assertLess(self.rms(out, 0.2, 0.7), baseline * 0.01)
        self.assertLess(self.rms(out, 3.3, 3.8), baseline * 0.01)
        self.assertAlmostEqual(mid / baseline, 10 ** (-6 / 20), delta=0.06)
        self.assertLess(self.rms(out, 1.04, 1.16), mid * 0.4)
        self.assertLess(self.rms(out, 2.84, 2.96), mid * 0.4)

    def test_reordered_timeline_keeps_sync(self):
        spec = timeline_spec(self.original(), Timeline(segments=[
            {'start': 3, 'end': 5}, {'start': 1, 'end': 2.7}],
            **self.settings(), audio=AudioOptions(source_start=2, source_end=4)))
        out = self.root / 'reordered.mp4'
        with patch('clipper.editor.watermark.enabled', return_value=False):
            export_timeline(self.source, spec, out)
        self.assert_duration(out, 3.7)
        baseline = self.rms(self.source, 2.6, 3.2)
        self.assertGreater(self.rms(out, 0.2, 0.7), baseline * 0.8)
        self.assertLess(self.rms(out, 1.2, 1.7), baseline * 0.02)
        self.assertLess(self.rms(out, 2.2, 2.7), baseline * 0.02)
        self.assertGreater(self.rms(out, 3.25, 3.5), baseline * 0.8)

    def test_gain_only_stereo_and_mute(self):
        spec = prepare(self.original(), Edit(start=1, end=3, **self.settings(),
                       audio=AudioOptions(source_gain_db=-6, mute=True)))
        out = self.root / 'gain-only.mp4'
        export(self.source, spec, out, marked=False)
        self.assert_duration(out, 2)
        baseline = self.rms(self.source, 1.2, 1.7)
        self.assertAlmostEqual(self.rms(out, 0.2, 0.7) / baseline, 10 ** (-6 / 20), delta=0.07)
        stream = json.loads(subprocess.check_output([media_env.ffprobe_bin(), '-v', 'error',
                            '-select_streams', 'a:0', '-show_streams', '-of', 'json', str(out)],
                            timeout=20))['streams'][0]
        self.assertEqual(stream['channels'], 2)
        compose.apply_finishing(out, spec, self.root, 'isolated-test-account')
        self.assertFalse(media_env.has_audio_stream(out))
        self.assert_duration(out, 2)

    def test_video_without_original_audio(self):
        silent = self.root / 'video-only.mp4'
        subprocess.run([self.ff, '-v', 'error', '-y', '-i', str(self.source),
                        '-map', '0:v:0', '-c:v', 'copy', '-an', str(silent)], check=True, timeout=30)
        spec = prepare(self.original(), Edit(start=1, end=3, **self.settings(),
                       audio=AudioOptions(source_gain_db=-6, source_start=1.5, source_end=2.5)))
        out = self.root / 'no-audio.mp4'
        export(silent, spec, out, marked=False)
        self.assert_duration(out, 2)
        self.assertFalse(media_env.has_audio_stream(out))

    def test_cleanup_conflict_rejected(self):
        for cleanup in ('remove_fillers', 'remove_silence'):
            with self.assertRaises(HTTPException) as result:
                prepare(self.original(), Edit(start=1, end=5, **self.settings(),
                        audio=AudioOptions(source_start=2.7, source_end=4, **{cleanup: True})))
            self.assertEqual(result.exception.status_code, 422)
