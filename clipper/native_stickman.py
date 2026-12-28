"""Native Studio-only adapter around the unchanged local rig visual provider.

The legacy complete generator always adds music and its offline speech fallback
is not narration.  This independent orchestration only invokes the existing
CPU rig's visual methods and verified offline narration, never legacy pipeline,
batch scheduler, cloud providers or generated music.
"""
from __future__ import annotations

import contextlib
import functools
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import subprocess
import sys
import threading
import time
import uuid

from clipper import media_env
from clipper.offline_worker_runtime import local_path, trusted_python, worker_env, PYTHON_FLAGS

LANES = ("comedy", "lessons", "games")
EMOTIONS = ("shock", "joy", "worry", "determined")
BEATS = ("hook", "setup", "escalation", "payoff")
WIDTH, HEIGHT, FPS, FRAMES = 1080, 1920, 30, 151
DURATION = 4 * FRAMES / FPS
MAX_MEDIA = 64 * 1024**2
MAX_IMAGE = 8 * 1024**2
MAX_OWNER_JOBS, MAX_JOBS = 12, 48
MIN_FREE = 512 * 1024**2
MAX_RUNTIME = 210
JOB_LANE = threading.BoundedSemaphore(1)
RUN_ID = uuid.uuid4().hex
ID = re.compile(r"[a-f0-9]{32}\Z")
_WORKER = Path(__file__).with_name("native_stickman_worker.py")


class Unavailable(RuntimeError):
    pass


class Busy(RuntimeError):
    pass


class Invalid(ValueError):
    pass


def _safe_key(value):
    return isinstance(value, str) and ID.fullmatch(value) is not None


def _check_path(path: Path, *, directory: bool):
    try:
        info = path.lstat()
        if (stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400
                or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode))):
            return False
        return path.resolve(strict=True) == path
    except (OSError, RuntimeError, ValueError):
        return False


def _root(data_root: Path, *, create=False):
    base = local_path(str(data_root), directory=True)
    if base is None:
        raise Unavailable("The local video storage folder is unavailable.")
    dest = base / "native-stickman"
    if create:
        dest.mkdir(exist_ok=True)
    if not _check_path(dest, directory=True):
        raise Unavailable("The local Stickman storage folder is unavailable.")
    return dest


def _job_dir(data_root, owner, job, *, create=False):
    if not _safe_key(owner) or not _safe_key(job):
        raise Invalid("Invalid local job.")
    base = _root(data_root, create=create)
    user = base / owner
    if create:
        user.mkdir(exist_ok=True)
    if not _check_path(user, directory=True):
        raise Unavailable("The local Stickman owner folder is unavailable.")
    directory = user / job
    if create:
        directory.mkdir(exist_ok=False)
    if not _check_path(directory, directory=True):
        raise Unavailable("The local Stickman job folder is unavailable.")
    return directory


def _cleanup(data_root, owner, job):
    # Only an exact verified directory below the engine-owned namespace.
    if not _safe_key(owner) or not _safe_key(job):
        raise Invalid("Invalid local job.")
    base_path = local_path(str(data_root), directory=True)
    if base_path is None:
        raise Unavailable("The local video storage folder is unavailable.")
    candidate = base_path / "native-stickman" / owner / job
    try:
        candidate.lstat()
    except FileNotFoundError:
        return
    directory = _job_dir(data_root, owner, job)
    base = _root(data_root)
    if directory.parent.parent != base or directory.name != job:
        return
    # Refuse unexpected links anywhere, including Windows reparse points.
    for current, dirs, files in os.walk(directory, followlinks=False):
        for name in dirs + files:
            p = Path(current) / name
            if not _check_path(p, directory=name in dirs):
                raise Unavailable("The local job folder contains an unsupported link. Nothing was removed.")
    shutil.rmtree(directory, ignore_errors=False)


def _text(value, maximum, max_words=None):
    if (not isinstance(value, str) or not 1 <= len(value) <= maximum
            or re.search(r"[\x00-\x1f\x7f{}\\<>]", value)
            or re.search(r"(?i)(https?://|www\.)", value)):
        raise Invalid("Enter plain, short text, not markup, links or paths.")
    value = " ".join(value.split())
    if not value or (max_words is not None and not 1 <= len(value.split()) <= max_words):
        raise Invalid("Each narration line must have 1–13 words.")
    return value


def validate(payload):
    keys = {"mode", "title", "lane", "characters", "voice", "beats", "captions_enabled", "acknowledged_presets"}
    if not isinstance(payload, dict) or set(payload) != keys:
        raise Invalid("Choose the four local storyboard scenes and an offline voice.")
    if (payload["mode"] != "story" or payload["acknowledged_presets"] is not True
            or not isinstance(payload["lane"], str) or payload["lane"] not in LANES
            or type(payload["characters"]) is not int or payload["characters"] not in (1, 2)
            or type(payload["captions_enabled"]) is not bool):
        raise Invalid("Confirm the preset-based, music-free local storyboard.")
    voice = payload["voice"]
    # Only the actual verified Kokoro voice, not untested alternatives or the
    # legacy Windows/SAPI path which failed repeated real native-route QA.
    if voice != "local:kokoro:am_michael":
        raise Invalid("Choose the verified installed local Kokoro Michael voice.")
    beats = payload["beats"]
    if not isinstance(beats, list) or len(beats) != 4:
        raise Invalid("Write exactly four narration lines for the four scenes.")
    scenes = []
    for beat in beats:
        if (not isinstance(beat, dict) or set(beat) != {"text", "emotion"}
                or not isinstance(beat["emotion"], str) or beat["emotion"] not in EMOTIONS):
            raise Invalid("Choose a preset emotion for each of the four scenes.")
        scenes.append({"text": _text(beat["text"], 100, 13), "emotion": beat["emotion"]})
    return {"mode": "story", "title": _text(payload["title"], 80), "lane": payload["lane"],
            "characters": payload["characters"], "voice": voice, "beats": scenes,
            "captions_enabled": payload["captions_enabled"], "acknowledged_presets": True}


def _env(scratch):
    env = worker_env(scratch=scratch, cpu_voice=True)
    env.update(OMP_NUM_THREADS="1", MKL_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1",
               CUDA_VISIBLE_DEVICES="", CLIPPER_NO_REMOTE_AI="1")
    ffmpeg = local_path(media_env.find_binary("ffmpeg") or "")
    ffprobe = local_path(media_env.find_binary("ffprobe") or "")
    if not ffmpeg or not ffprobe or ffmpeg.parent != ffprobe.parent:
        raise Unavailable("A local FFmpeg and FFprobe installation is required.")
    env["CLIPPER_BIN"] = str(ffmpeg.parent)
    # Pass only local operator-validated Kokoro paths; no credentials/config
    # copies from the ambient process.
    from clipper import faceless_kokoro
    cfg = faceless_kokoro.config()
    if cfg:
        env.update(CLIPPER_KOKORO_MODEL=cfg["model"], CLIPPER_KOKORO_VOICES=cfg["voice_pack"],
                   CLIPPER_KOKORO_PYTHON=cfg["python"])
        if cfg["extra"]:
            env["CLIPPER_KOKORO_EXTRA_SITE_PACKAGES"] = cfg["extra"]
        if cfg["whisper"]:
            env["CLIPPER_KOKORO_WHISPER_MODEL"] = cfg["whisper"]
    return env


def _terminate_tree(proc):
    # Existing psutil is a bundled runtime dependency; kill descendants before
    # their worker on timeout (including FFmpeg, PowerShell and Kokoro).
    try:
        import psutil
        process = psutil.Process(proc.pid)
        for child in process.children(recursive=True)[::-1]:
            with contextlib.suppress(psutil.Error):
                child.kill()
    except Exception:
        pass
    with contextlib.suppress(OSError):
        proc.kill()
    with contextlib.suppress(subprocess.SubprocessError, OSError):
        proc.wait(timeout=5)


def _command(scratch, payload, timeout):
    python = trusted_python(sys.executable)
    if not python or not _WORKER.is_file():
        raise Unavailable("The local Stickman runtime is unavailable.")
    result_file = scratch / "result.json"
    if result_file.exists():
        result_file.unlink()
    env = _env(scratch)
    proc = None
    try:
        proc = subprocess.Popen([str(python), *PYTHON_FLAGS, str(_WORKER)],
                                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, cwd=scratch, env=env,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            proc.communicate(json.dumps(payload, ensure_ascii=True).encode("ascii"), timeout=timeout)
        except subprocess.TimeoutExpired:
            _terminate_tree(proc)
            raise Unavailable("The local Stickman render reached its time limit. Try shorter lines.") from None
        if not _check_path(result_file, directory=False) or result_file.stat().st_size > 32768:
            raise Unavailable("The local Stickman worker returned no verified result.")
        answer = json.loads(result_file.read_text(encoding="utf-8"))
        if not isinstance(answer, dict):
            raise ValueError()
        if proc.returncode and answer.get("ok") is not False:
            raise ValueError()
        return answer
    except Unavailable:
        raise
    except (OSError, ValueError, subprocess.SubprocessError):
        raise Unavailable("The local Stickman runtime could not finish.") from None
    finally:
        if proc is not None and proc.poll() is None:
            _terminate_tree(proc)
        if _check_path(result_file, directory=False):
            result_file.unlink(missing_ok=True)


@functools.lru_cache(maxsize=8)
def _probe_cached(data_root: str, interval: int, config_signature: tuple):
    dest = _root(Path(data_root), create=True) / ".probe"
    dest.mkdir(exist_ok=True)
    if not _check_path(dest, directory=True):
        raise Unavailable("The local Stickman probe folder is unavailable.")
    return _command(dest, {"action": "probe"}, 35)


def status(data_root):
    ready, reason, voices = False, "Local Stickman Creator is unavailable.", []
    if not JOB_LANE.acquire(blocking=False):
        reason = "The local Stickman engine is rendering a Short. Try again when it finishes."
    else:
        try:
            from clipper import faceless_kokoro
            config = faceless_kokoro.config()
            result = (_probe_cached(str(data_root), int(time.monotonic() // 60), tuple(sorted(config.items())))
                      if config else {"ok": True, "voices": []})
            if result.get("ok") and isinstance(result.get("voices"), list):
                voices = [v for v in result["voices"] if (isinstance(v, dict)
                          and set(v) == {"id", "label", "locale", "gender"}
                          and all(isinstance(s, str) and len(s) <= 120 for s in v.values()))][:24]
                ready = bool(voices)
                reason = None if ready else "Configure the existing local Kokoro model, voice pack and runtime. No online or placeholder speech is used."
            else:
                reason = "The local CPU animator, FFmpeg or offline narration is not ready."
        except (Unavailable, OSError):
            reason = "The local CPU animator, FFmpeg or offline narration is not ready."
        finally:
            JOB_LANE.release()
    return {"available": ready, "reason": reason, "engine": "local_rig" if ready else None,
            "story_available": ready, "story_reason": reason, "voices": voices,
            "mode": "preset_storyboard", "music": False, "width": WIDTH, "height": HEIGHT,
            "fps": FPS, "duration_s": round(DURATION, 2), "lanes": list(LANES),
            "emotions": list(EMOTIONS)}


def _connect(db):
    connection = sqlite3.connect(db, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("""CREATE TABLE IF NOT EXISTS native_stickman_jobs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, launch TEXT NOT NULL,
      status TEXT NOT NULL, options TEXT NOT NULL, created_at REAL NOT NULL,
      error TEXT, result TEXT)""")
    connection.commit()
    return connection


def recover(db, data_root):
    # The native engine has one worker process. Interrupted jobs are not resumed
    # and are never shown as ready; no incomplete media is exposed.
    with contextlib.closing(_connect(db)) as c, c:
        rows = list(c.execute("SELECT id,owner FROM native_stickman_jobs WHERE status='running' AND launch<>?", (RUN_ID,)))
        c.execute("UPDATE native_stickman_jobs SET status='failed',error=? WHERE status='running' AND launch<>?",
                  ("The desktop engine restarted before the Short finished. Create it again.", RUN_ID))
    for row in rows:
        try:
            _cleanup(data_root, row["owner"], row["id"])
        except (OSError, Unavailable):
            pass


def _snapshot(row, data_root=None):
    opt = json.loads(row["options"])
    result = json.loads(row["result"]) if row["result"] else None
    ready = row["status"] == "ready" and result is not None
    base = f"/api/native/stickman/jobs/{row['id']}"
    progress = {"stage": row["status"], "shot_index": 4 if ready else 0}
    if row["status"] == "running" and data_root is not None:
        try:
            path = _artifact(_job_dir(data_root, row["owner"], row["id"]), "progress.json", 256)
            if path:
                p = json.loads(path.read_text(encoding="utf-8"))
                if (p.get("stage") in ("narrating", "rendering", "compositing", "verifying")
                        and type(p.get("shot_index")) is int and 1 <= p["shot_index"] <= 4):
                    progress = p
        except (Unavailable, Invalid, OSError, ValueError, TypeError):
            pass
    return {"id": row["id"], "status": row["status"], "mode": "story", **progress,
            "title": opt["title"], "lane": opt["lane"], "created_at": row["created_at"],
            "error": row["error"], "media_url": f"{base}/media" if ready else None,
            "keyframes": [{"index": n, "url": f"{base}/keyframes/{n}", "qa_ok": True} for n in range(1, 5)] if ready else [],
            "duration_s": round(DURATION, 2), "width": WIDTH, "height": HEIGHT, "fps": FPS,
            "voice": opt["voice"], "captions_enabled": opt["captions_enabled"],
            "audio": "offline_narration_only", "music": False,
            "caption_timing": result.get("caption_timing") if ready else None}


def _row(db, owner, job):
    if not _safe_key(owner) or not _safe_key(job):
        return None
    with contextlib.closing(_connect(db)) as c:
        return c.execute("SELECT * FROM native_stickman_jobs WHERE id=? AND owner=?", (job, owner)).fetchone()


def read(db, owner, job, data_root=None):
    row = _row(db, owner, job)
    return _snapshot(row, data_root) if row else None


def list_jobs(db, owner, data_root=None):
    if not _safe_key(owner):
        return []
    with contextlib.closing(_connect(db)) as c:
        rows = c.execute("SELECT * FROM native_stickman_jobs WHERE owner=? ORDER BY created_at DESC LIMIT ?",
                         (owner, MAX_OWNER_JOBS)).fetchall()
    return [_snapshot(row, data_root) for row in rows]


def _artifact(directory, name, maximum):
    path = directory / name
    if (not _check_path(path, directory=False) or path.stat().st_nlink != 1
            or not 1 <= path.stat().st_size <= maximum):
        return None
    return path


def _digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def file(db, data_root, owner, job, index=None):
    row = _row(db, owner, job)
    if not row or row["status"] != "ready" or not row["result"]:
        return None
    if index is not None and (type(index) is not int or not 1 <= index <= 4):
        return None
    try:
        dest = _job_dir(data_root, owner, job)
        name = "story.mp4" if index is None else f"keyframe_{index}.png"
        target = _artifact(dest, name, MAX_MEDIA if index is None else MAX_IMAGE)
        manifest = json.loads(row["result"]).get("sha256", {})
        if not target or not isinstance(manifest, dict) or manifest.get(name) != _digest(target):
            return None
        return target
    except (Unavailable, OSError, Invalid, ValueError, TypeError):
        return None


def delete(db, data_root, owner, job):
    row = _row(db, owner, job)
    if not row:
        return False
    if row["status"] == "running":
        raise Busy("Wait for the local render to finish before removing it.")
    # No path from job storage/JSON is trusted. Only exact generated filenames.
    try:
        _cleanup(data_root, owner, job)
    except OSError:
        raise Unavailable("The local job files could not be removed safely.") from None
    with contextlib.closing(_connect(db)) as c, c:
        c.execute("DELETE FROM native_stickman_jobs WHERE id=? AND owner=? AND status<>'running'", (job, owner))
    return True


def _finish(db, data_root, job, owner, options, dest):
    error = "Local Stickman rendering could not finish. Check the installed offline voice and retry."
    try:
        result = _command(dest, {"action": "render", "options": options}, MAX_RUNTIME)
        if result.get("ok") is not True:
            code = result.get("error")
            if code in [f"beat_{n}_too_long" for n in range(1, 5)]:
                error = f"Scene {code[5]} narration is too long. Shorten its line and retry."
            elif code == "voice_unavailable":
                error = "The selected offline voice is no longer available. Choose an installed offline voice."
            elif code in [f"voice_beat_{n}" for n in range(1, 5)]:
                error = f"The selected offline voice could not make speech for scene {code[-1]}. Choose another offline voice."
            elif code == "visual_invalid":
                error = "The local rig could not verify the selected visual preset."
            elif code == "space":
                error = "The local video drive is too full. Free space and retry."
            raise Unavailable(error)
        if not _artifact(dest, "story.mp4", MAX_MEDIA) or any(
                not _artifact(dest, f"keyframe_{n}.png", MAX_IMAGE) for n in range(1, 5)):
            raise Unavailable("The local render did not produce all verified artifacts.")
        if result.get("frames") != FRAMES * 4 or result.get("caption_timing") != (
                "phrase-estimated" if options["captions_enabled"] else "off"):
            raise Unavailable("The finished local video did not pass its media checks.")
        # The isolated worker has decoded exactly 604 H.264 frames and checked
        # the genuine AAC narration stream, dimensions and duration.
        (dest / "progress.json").unlink(missing_ok=True)
        files = ["story.mp4"] + [f"keyframe_{n}.png" for n in range(1, 5)]
        clean = {"caption_timing": "phrase-estimated" if options["captions_enabled"] else "off",
                 "sha256": {name: _digest(dest / name) for name in files}}
        with contextlib.closing(_connect(db)) as c, c:
            c.execute("UPDATE native_stickman_jobs SET status='ready',error=NULL,result=? WHERE id=? AND owner=? AND status='running'",
                      (json.dumps(clean), job, owner))
        return
    except Unavailable as exc:
        error = str(exc)
    except Exception:
        pass
    finally:
        # Keep terminal success media only. On failure remove all partial work.
        try:
            row = _row(db, owner, job)
            if row and row["status"] == "running":
                with contextlib.closing(_connect(db)) as c, c:
                    c.execute("UPDATE native_stickman_jobs SET status='failed',error=?,result=NULL WHERE id=? AND owner=? AND status='running'",
                              (error, job, owner))
                _cleanup(data_root, owner, job)
        except (sqlite3.Error, OSError, Unavailable):
            pass
        JOB_LANE.release()


@contextlib.contextmanager
def account_deletion(db, data_root, owner, *, enabled):
    if not enabled:
        yield
        return
    # Hold the single admission lane during deletion so a concurrent stale
    # authenticated request cannot start a render for the erased account.
    if not JOB_LANE.acquire(blocking=False):
        raise Busy("Wait for the local Stickman render to finish before deleting the account.")
    try:
        for row in list_jobs(db, owner):
            if row["status"] == "running":
                raise Busy("Wait for your local Stickman render to finish before deleting the account.")
        for row in list_jobs(db, owner):
            delete(db, data_root, owner, row["id"])
        yield
    finally:
        JOB_LANE.release()


def start(db, data_root, owner, payload):
    if not _safe_key(owner):
        raise Invalid("Invalid local owner.")
    options = validate(payload)
    readiness = status(data_root)
    if not readiness["story_available"]:
        raise Unavailable(readiness["story_reason"])
    if options["voice"] not in {v["id"] for v in readiness["voices"]}:
        raise Invalid("Choose one of the currently installed offline voices.")
    if not JOB_LANE.acquire(blocking=False):
        raise Busy("The local engine is rendering another Short. Wait for it to finish.")
    job = uuid.uuid4().hex
    dest = None
    try:
        root = _root(data_root, create=True)
        if shutil.disk_usage(root).free < MIN_FREE:
            raise Unavailable("The local video drive is too full. Free space and retry.")
        with contextlib.closing(_connect(db)) as c:
            c.execute("BEGIN IMMEDIATE")
            if not c.execute("SELECT id FROM accounts WHERE id=?", (owner,)).fetchone():
                raise Invalid("Your local account no longer exists.")
            if (c.execute("SELECT COUNT(*) FROM native_stickman_jobs WHERE status='running'").fetchone()[0]
                    or c.execute("SELECT COUNT(*) FROM native_stickman_jobs WHERE owner=?", (owner,)).fetchone()[0] >= MAX_OWNER_JOBS
                    or c.execute("SELECT COUNT(*) FROM native_stickman_jobs").fetchone()[0] >= MAX_JOBS):
                raise Busy("Local Stickman job limit reached. Wait for rendering or remove old Shorts.")
            dest = _job_dir(data_root, owner, job, create=True)
            c.execute("INSERT INTO native_stickman_jobs VALUES (?,?,?,?,?,?,NULL,NULL)",
                      (job, owner, RUN_ID, "running", json.dumps(options), time.time()))
            c.commit()
        thread = threading.Thread(target=_finish, args=(db, data_root, job, owner, options, dest),
                                  name="native-stickman-render", daemon=True)
        thread.start()
    except Exception:
        if dest:
            with contextlib.suppress(Exception):
                _cleanup(data_root, owner, job)
            with contextlib.suppress(sqlite3.Error):
                with contextlib.closing(_connect(db)) as c, c:
                    c.execute("DELETE FROM native_stickman_jobs WHERE id=? AND owner=? AND status='running'", (job, owner))
        JOB_LANE.release()
        raise
    return read(db, owner, job, data_root)
