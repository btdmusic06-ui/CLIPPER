"""InsightFace + ONNX Runtime face detection with OpenCV fallback signaling."""
from __future__ import annotations

from pathlib import Path
from typing import Any

_APP = None
_APP_ERROR: str | None = None


def insightface_available() -> bool:
    try:
        import insightface  # noqa: F401
        import onnxruntime  # noqa: F401
        return True
    except Exception:
        return False


def _load_app():
    global _APP, _APP_ERROR
    if _APP is not None:
        return _APP
    if _APP_ERROR:
        return None
    try:
        # FaceAnalysis auto-downloads a model pack when the directory does not
        # exist. The desktop editor must never do that on a tracking request.
        model_root = Path.home() / '.insightface'
        if not (model_root / 'models' / 'buffalo_l' / 'det_10g.onnx').is_file():
            _APP_ERROR = 'Local InsightFace detector is not installed'
            return None
        import insightface
        # Only boxes are used. The other models in the pack (landmarks, age,
        # recognition) made each frame several times slower.
        app = insightface.app.FaceAnalysis(
            name='buffalo_l', root=str(model_root), providers=['CPUExecutionProvider'], allowed_modules=['detection'],
        )
        app.prepare(ctx_id=-1, det_size=(640, 640))
        _APP = app
        return _APP
    except Exception as exc:
        _APP_ERROR = str(exc)[:220]
        return None


def detect_faces_insightface(frame) -> list[dict[str, Any]] | None:
    """Detect faces in a BGR frame. Returns None when InsightFace cannot run."""
    app = _load_app()
    if app is None:
        return None
    try:
        faces = app.get(frame)
    except Exception:
        return None
    out: list[dict[str, Any]] = []
    for face in faces or []:
        try:
            x1, y1, x2, y2 = [float(v) for v in face.bbox]
        except Exception:
            continue
        w = max(0.0, x2 - x1)
        h = max(0.0, y2 - y1)
        if w < 8 or h < 8:
            continue
        out.append({
            'x': int(round(x1)),
            'y': int(round(y1)),
            'w': int(round(w)),
            'h': int(round(h)),
            'score': float(getattr(face, 'det_score', 1.0) or 0.0),
        })
    out.sort(key=lambda b: b['w'] * b['h'], reverse=True)
    return out


def insightface_error() -> str | None:
    return _APP_ERROR
