"""Separate the visible subtitle layer from editable, exportable transcript data."""
from collections import OrderedDict
import hashlib
import json
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Literal

from clipper.source_captions import detect_source_captions

CaptionMode = Literal['auto', 'source', 'generate']

# Legacy projects have no stored detection result. Cache evidence without mutating
# their manifests or triggering an OCR subprocess when Studio lists/opens clips.
# The cache stores only source fingerprints and booleans, never transcript text.
_EVIDENCE_MAX = 256
_EVIDENCE_TTL = 1800.0
_EVIDENCE = OrderedDict()
_EVIDENCE_LOCK = Lock()


def policy_fields(clip, mode=None):
    """Client overrides are explicit. Omitted fields inherit the saved clip choice."""
    result = {'caption_mode': mode or clip.get('caption_mode', 'auto')}
    if isinstance(clip.get('source_has_captions'), bool):
        result['source_has_captions'] = clip['source_has_captions']
    return result


def _evidence_key(source, clip):
    try:
        path = Path(source).resolve()
        stat = path.stat()
        if not path.is_file():
            return None
        # The OCR comparison depends on both timing and recognized words.
        words = [(w.get('start'), w.get('end'), w.get('text') or w.get('word') or '')
                 for w in clip.get('words') or []]
        digest = hashlib.sha256(json.dumps(words, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()
        return (str(path), stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns,
                float(clip['start']), float(clip['end']), digest)
    except (OSError, RuntimeError, TypeError, ValueError, KeyError, AttributeError):
        return None


def _cached(key):
    if key is None:
        return None
    with _EVIDENCE_LOCK:
        item = _EVIDENCE.get(key)
        if item is None:
            return None
        until, result = item
        if until <= monotonic():
            _EVIDENCE.pop(key, None)
            return None
        _EVIDENCE.move_to_end(key)
        return result


def cached_source(source, clip):
    """Expose any known result. Unknown remains absent; this never performs OCR."""
    if isinstance(clip.get('source_has_captions'), bool):
        return
    result = _cached(_evidence_key(source, clip))
    if result is not None:
        clip['source_has_captions'] = result


def inspect_source(source, clip):
    """Check untouched original pixels; reuse bounded evidence on subsequent renders."""
    clip.setdefault('caption_mode', 'auto')
    if isinstance(clip.get('source_has_captions'), bool):
        return
    key = _evidence_key(source, clip)
    result = _cached(key)
    if result is None:
        result = detect_source_captions(source, clip['start'], clip['end'], clip.get('words') or [])
        # Never cache evidence against a source that changed during detection.
        if key is not None and _evidence_key(source, clip) == key:
            with _EVIDENCE_LOCK:
                _EVIDENCE[key] = (monotonic() + _EVIDENCE_TTL, bool(result))
                _EVIDENCE.move_to_end(key)
                while len(_EVIDENCE) > _EVIDENCE_MAX:
                    _EVIDENCE.popitem(last=False)
    clip['source_has_captions'] = bool(result)


def preserve_source(clip):
    mode = clip.get('caption_mode', 'auto')
    return mode == 'source' or (mode == 'auto' and clip.get('source_has_captions') is True)
