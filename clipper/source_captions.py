"""Conservative, offline check for subtitles baked into source pixels.

Only suppress an additional caption layer when *changing* OCR lines agree with
the timed source transcript on separate frames. False includes inconclusive
or unavailable OCR; the editor's manual choice remains authoritative.
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
import unicodedata
from collections import Counter
from pathlib import Path

from .media_env import ffmpeg_bin

# No file names or other user data are interpolated into this fixed program.
_WIN_OCR = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and
  $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-Result($operation, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  return $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { exit 2 }
$rows = @()
foreach ($path in ([Console]::In.ReadToEnd() | ConvertFrom-Json)) {
  $file = Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
  $stream = Wait-Result ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
      $result = Wait-Result ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
      $rows += @{lines = @($result.Lines | ForEach-Object {$_.Text})}
    } finally { $bitmap.Dispose() }
  } finally { $stream.Dispose() }
}
[Console]::Write((ConvertTo-Json -InputObject @($rows) -Depth 4 -Compress))
"""

_BUDGET = 15.0
_SAMPLES = 6


def _tokens(text):
    text = unicodedata.normalize("NFKC", str(text)).casefold()
    return re.findall(r"[^\W_]+", text, flags=re.UNICODE)


def _sample_times(start, end):
    return [start + (end - start) * (i + 0.5) / _SAMPLES for i in range(_SAMPLES)]


def _timed_words(words, start, end):
    result = []
    for w in words:
        try:
            a, b = float(w["start"]), float(w["end"])
            if math.isfinite(a) and math.isfinite(b) and start - 1.5 <= b and a <= end + 1.5 and a <= b:
                result.extend((a, b, t) for t in _tokens(w.get("text") or w.get("word") or ""))
        except (TypeError, KeyError, ValueError):
            continue
    return sorted(result, key=lambda x: x[0])


def _match_frames(times, lines_by_frame, words):
    # Discard text that stays on screen throughout the clip (logo, heading).
    lines = [{tuple(_tokens(line)) for line in frame if line} for frame in lines_by_frame]
    counts = Counter(line for frame in lines for line in frame)
    votes = []
    for t, frame in zip(times, lines):
        nearby = [token for a, b, token in words if a <= t + 1.5 and b >= t - 1.5]
        pairs = set(zip(nearby, nearby[1:]))
        matches = set()
        for line in frame:
            if len(line) < 2 or counts[line] > max(2, len(lines) // 2):
                continue
            candidates = {pair for pair in zip(line, line[1:]) if max(map(len, pair)) >= 3}
            matches.update(candidates & pairs)
        if matches:
            votes.append((t, matches))
    return any(t2 - t1 >= 0.7 and pairs1.isdisjoint(pairs2)
               for i, (t1, pairs1) in enumerate(votes) for t2, pairs2 in votes[i+1:])


def _run(args, deadline, *, input_data=None):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError
    return subprocess.run(args, input=input_data, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, check=True, timeout=remaining,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout


def _read_frames(paths, deadline, windows_ps, tesseract):
    if windows_ps:
        out = _run([windows_ps, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", _WIN_OCR],
                   deadline, input_data=json.dumps([str(p) for p in paths]).encode("ascii"))
        return [r["lines"] for r in json.loads(out.decode("utf-8-sig"))]
    return [_run([tesseract, str(p), "stdout", "--psm", "11"], deadline)
            .decode("utf-8", errors="replace").splitlines() for p in paths]


def detect_source_captions(source, start, end, words) -> bool:
    """Return True only for timed speech found in changing onscreen text."""
    try:
        start, end = float(start), float(end)
        if not (math.isfinite(start) and math.isfinite(end) and 0 <= start < end and end - start >= 2.0):
            return False
        timed = _timed_words(words, start, end)
        source = Path(source)
        if len(timed) < 4 or not source.is_file():
            return False
        ps = shutil.which("powershell.exe") if os.name == "nt" else None
        tess = shutil.which("tesseract") if not ps else None
        if not (ps or tess):
            return False
        deadline = time.monotonic() + _BUDGET
        ffmpeg = ffmpeg_bin()
        times = _sample_times(start, end)
        with tempfile.TemporaryDirectory(prefix="clipex-caption-check-") as tmp:
            paths = [Path(tmp).resolve() / f"frame{i}.png" for i in range(len(times))]
            for t, p in zip(times, paths):
                # Only image pixels, excluding the top title area; no audio,
                # text tracks, network input, logs, or transcript persistence.
                _run([ffmpeg, "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
                      "-ss", f"{t:.3f}", "-threads", "1", "-i", str(source.resolve()),
                      "-map", "0:v:0", "-frames:v", "1", "-an", "-sn", "-dn",
                      "-vf", "crop=iw:ih*0.72:0:ih*0.28,scale=720:720:force_original_aspect_ratio=decrease",
                      "-threads", "1", str(p)], deadline)
                if not p.is_file():
                    return False
            frames = _read_frames(paths, deadline, ps, tess)
            return len(frames) == len(times) and _match_frames(times, frames, timed)
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        return False
