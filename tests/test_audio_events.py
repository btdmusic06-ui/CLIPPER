from __future__ import annotations

import os
from pathlib import Path
import time

import numpy as np
import pytest

from clipper.analysis import audio_events as events


def _pcm(seconds=2.0):
    # Constant diagnostic input for fake runtime unit tests, not music or speech.
    return np.full(round(seconds * 16000), 0.05, dtype=np.float32)


class FakeSession:
    def __init__(self, *, label=13, score=0.9, corrupt=None):
        self.label = label
        self.score = score
        self.corrupt = corrupt
        self.calls = 0

    def run(self, names, feed):
        assert names == ["output_0"]
        assert feed["waveform"].shape == (15600,)
        assert feed["waveform"].dtype == np.float32
        self.calls += 1
        if self.corrupt is not None:
            return [self.corrupt]
        scores = np.zeros((1, 521), dtype=np.float32)
        scores[0, self.label] = self.score
        return [scores]


@pytest.fixture(autouse=True)
def no_ambient_config(monkeypatch):
    monkeypatch.delenv("CLIPEX_LOCAL_AUDIO_EVENTS", raising=False)
    monkeypatch.delenv("CLIPEX_LOCAL_YAMNET_DIR", raising=False)


def test_default_off_never_touches_path_runtime_or_pcm(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("disabled classifier accessed runtime/model")
    monkeypatch.setattr(events, "_local_directory", forbidden)
    monkeypatch.setattr(events, "_load_session", forbidden)
    monkeypatch.setattr(events, "_checked_pcm", forbidden)
    assert events.probe_audio_events() == {
        "available": False, "reason": "Local audio-event model is disabled.", "engine": None,
    }
    with pytest.raises(events.AudioEventUnavailable, match="disabled"):
        events.analyze_pcm(None, 16000)


def test_opt_in_missing_or_relative_and_hash_mismatch(monkeypatch, tmp_path):
    monkeypatch.setenv("CLIPEX_LOCAL_AUDIO_EVENTS", "1")
    for folder in ("", "models", str(tmp_path / "not-installed")):
        monkeypatch.setenv("CLIPEX_LOCAL_YAMNET_DIR", folder)
        status = events.probe_audio_events()
        assert status["available"] is False
        assert status["engine"] is None
        if folder:
            assert folder not in status["reason"]
        with pytest.raises(events.AudioEventUnavailable):
            events.analyze_pcm(_pcm(), 16000)
    monkeypatch.setenv("CLIPEX_LOCAL_YAMNET_DIR", str(tmp_path))
    (tmp_path / "yamnet.onnx").write_bytes(b"not a model")
    assert events.probe_audio_events()["available"] is False
    # Same size, incorrect bytes: digest must be checked before decoding.
    (tmp_path / events._MAP[0]).write_bytes(b"x" * events._MAP[1])
    with pytest.raises(events.AudioEventUnavailable, match="digest"):
        events._read_pinned(tmp_path, events._MAP)


@pytest.mark.parametrize("pcm,rate,offset", [
    (_pcm().astype(np.float64), 16000, 0), (_pcm().reshape(2, -1), 16000, 0),
    (_pcm(), 44100, 0), (_pcm(), "16000", 0), (_pcm(), 16000, float("nan")),
    (_pcm(), 16000, -1), (_pcm(), 16000, 86401), (_pcm(), 16000, True),
    (np.zeros(60 * 16000 + 1, dtype=np.float32), 16000, 0),
    (np.array([], dtype=np.float32), 16000, 0),
    (np.array([np.nan], dtype=np.float32), 16000, 0),
    (np.array([np.inf], dtype=np.float32), 16000, 0),
    (np.array([1.001], dtype=np.float32), 16000, 0),
])
def test_bad_input_rejected_before_path_or_runtime(monkeypatch, pcm, rate, offset):
    monkeypatch.setenv("CLIPEX_LOCAL_AUDIO_EVENTS", "1")
    monkeypatch.setattr(events, "_local_directory", lambda *args: pytest.fail("bad PCM accessed path"))
    with pytest.raises(ValueError):
        events.analyze_pcm(pcm, rate, offset)


def test_bounded_allowlist_order_timing_and_silence():
    session = FakeSession()
    assert events._events(session, np.zeros(32000, dtype=np.float32), 50) == []
    assert events._events(session, _pcm(0.9), 50) == []
    assert session.calls == 0
    assert events._events(session, _pcm(2), 50) == [
        {"label": "Laughter", "start": 50.0, "end": 51.935,
         "score": 0.9, "source": "yamnet-local"},
    ]
    assert session.calls == 3
    # Unallowlisted highly-scored class and allowlisted low score are excluded.
    assert events._events(FakeSession(label=0, score=1), _pcm(), 0) == []
    assert events._events(FakeSession(label=13, score=0.5), _pcm(), 0) == []
    full = events._events(FakeSession(), _pcm(60), 100)
    assert 0 < len(full) <= 32
    assert all(100 <= e["start"] < e["end"] <= 160 and e["end"] - e["start"] <= 5.000001 for e in full)


@pytest.mark.parametrize("bad", [
    np.zeros((2, 521), dtype=np.float32), np.zeros((1, 520), dtype=np.float32),
    np.zeros((1, 521), dtype=np.float64), np.full((1, 521), np.nan, dtype=np.float32),
    np.full((1, 521), 1.1, dtype=np.float32),
])
def test_invalid_scores_fail_closed(bad):
    with pytest.raises(events.AudioEventUnavailable, match="invalid result"):
        events._events(FakeSession(corrupt=bad), _pcm(), 0)


def test_busy_and_failed_job_release_lane(monkeypatch, tmp_path):
    monkeypatch.setenv("CLIPEX_LOCAL_AUDIO_EVENTS", "1")
    monkeypatch.setenv("CLIPEX_LOCAL_YAMNET_DIR", str(tmp_path))
    assert events._LANE.acquire(blocking=False)
    try:
        assert events.probe_audio_events()["available"] is False
        with pytest.raises(events.AudioEventUnavailable, match="busy"):
            events.analyze_pcm(_pcm(), 16000)
    finally:
        events._LANE.release()
    # Missing model failure should not consume the admission slot.
    with pytest.raises(events.AudioEventUnavailable):
        events.analyze_pcm(_pcm(), 16000)
    assert events._LANE.acquire(blocking=False)
    events._LANE.release()


def test_deadline_reports_unavailable_not_partial(monkeypatch):
    monkeypatch.setattr(events, "_WINDOW_BUDGET_SECONDS", 0)
    with pytest.raises(events.AudioEventUnavailable, match="budget"):
        events._events(FakeSession(), _pcm(), 0)


def test_real_reviewed_cpu_model_only_with_explicit_qa_asset_path(monkeypatch):
    # Optional integration QA uses the exact user-provided, independently hashed
    # local binary; CI must not download this asset. Directory is test operator
    # configured and the same exact pin is verified at the production entrypoint.
    folder = os.environ.get("CLIPEX_YAMNET_TEST_DIR")
    if not folder:
        pytest.skip("No explicitly provided reviewed local model assets")
    monkeypatch.setenv("CLIPEX_LOCAL_AUDIO_EVENTS", "1")
    monkeypatch.setenv("CLIPEX_LOCAL_YAMNET_DIR", folder)
    assert events.probe_audio_events() == {"available": True, "reason": None, "engine": "yamnet-local"}
    session = events._load_session(events._local_directory(folder))
    assert session.get_providers() == ["CPUExecutionProvider"]
    t = np.arange(15600, dtype=np.float32) / 16000
    fixtures = {
        "silence": (np.zeros(15600, dtype=np.float32), {"Silence"}),
        "noise": (np.random.default_rng(42).normal(0, 0.07, 15600).astype(np.float32), {"White noise", "Static"}),
        "tone": ((0.07 * np.sin(2 * np.pi * 440 * t)).astype(np.float32), {"Dial tone", "Telephone", "Busy signal"}),
    }
    import csv
    with (Path(folder) / "yamnet_class_map.csv").open("r", encoding="utf-8", newline="") as stream:
        labels = [r["display_name"] for r in csv.DictReader(stream)]
    for name, (pcm, expected) in fixtures.items():
        score = session.run(["output_0"], {"waveform": pcm})[0]
        assert score.shape == (1, 521) and np.isfinite(score).all()
        top = {labels[i] for i in np.argsort(score[0])[-5:]}
        assert top & expected, f"{name}: no expected diagnostic audio class in top five"
        result = events.analyze_pcm(pcm, 16000)
        assert all(event["label"] in events._LABELS.values() for event in result)
    assert events.analyze_pcm(np.zeros(32000, dtype=np.float32), 16000, 5) == []
    # Exercise exact upper bound. This is diagnostic seeded noise, not media/music.
    started = time.monotonic()
    result = events.analyze_pcm(
        np.random.default_rng(99).normal(0, 0.03, 60 * 16000).astype(np.float32), 16000, 10.0,
    )
    assert len(result) <= 32 and all(10 <= e["start"] < e["end"] <= 70 for e in result)
    assert time.monotonic() - started < 15.0



def test_reviewed_graph_audit_when_local_onnx_is_available():
    folder = os.environ.get("CLIPEX_YAMNET_TEST_DIR")
    if not folder:
        pytest.skip("No explicitly provided reviewed local model assets")
    onnx = pytest.importorskip("onnx")
    model = onnx.load_model_from_string(events._read_pinned(Path(folder), events._MODEL))
    onnx.checker.check_model(model)
    assert model.ir_version == 8
    assert {op.domain: op.version for op in model.opset_import} == {"": 15, "ai.onnx.ml": 2}
    assert not model.functions and not model.training_info
    assert not model.graph.sparse_initializer
    allowed_ops = {
        "Conv", "Relu", "Cast", "Concat", "Reshape", "Add", "Unsqueeze",
        "Mul", "Sub", "Max", "Div", "Gather", "Shape", "Slice", "Squeeze",
        "Transpose", "MatMul", "Pad", "Split", "Range", "Pow", "Ceil",
        "Sqrt", "Log", "GlobalAveragePool", "Sigmoid",
    }
    assert {node.op_type for node in model.graph.node} == allowed_ops
    for node in model.graph.node:
        assert node.domain == ""
        assert not any(attr.type in (
            onnx.AttributeProto.GRAPH, onnx.AttributeProto.GRAPHS,
            onnx.AttributeProto.TENSOR, onnx.AttributeProto.TENSORS,
            onnx.AttributeProto.SPARSE_TENSOR, onnx.AttributeProto.SPARSE_TENSORS,
        ) for attr in node.attribute)
    for tensor in model.graph.initializer:
        assert tensor.data_location != onnx.TensorProto.EXTERNAL and not tensor.external_data
