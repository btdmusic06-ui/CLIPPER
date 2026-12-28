"""Import-only faceless soundtrack validation. No network, URLs or bundled music."""
from __future__ import annotations

import asyncio
import math
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import wave
import json
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartParser, MultiPartException

from clipper import media_env
from clipper.offline_worker_runtime import local_path, worker_env

MiB = 1024 * 1024
MAX_AUDIO_BYTES = 32 * MiB
MAX_PHOTO_BYTES = 6 * MiB
MAX_SECONDS = 600
MAX_TOTAL_BYTES = MAX_AUDIO_BYTES + 6 * MAX_PHOTO_BYTES + 128 * 1024
_MAX_PCM = (MAX_SECONDS + 1) * 48000 * 2 * 2 + 4096
MAX_HEADER_BYTES = 20000
UPLOAD_LANE = threading.BoundedSemaphore(1)
JOB_LOCK = threading.RLock()
_FORMATS = {'.mp3': 'mp3', '.wav': 'wav', '.m4a': 'mov', '.aac': 'aac',
            '.flac': 'flac', '.ogg': 'ogg', '.opus': 'ogg'}
_MIME = {'audio/mpeg','audio/mp3','audio/wav','audio/wave','audio/x-wav','audio/x-pn-wav',
         'audio/mp4','audio/x-m4a','audio/aac','audio/x-aac','audio/flac','audio/x-flac',
         'audio/ogg','audio/opus','application/ogg','application/octet-stream',''}
_JOB_ID = re.compile(r'[a-f0-9]{32}\Z')


class ImportRejected(ValueError):
    pass


class UploadTooLarge(ImportRejected):
    pass


class Busy(ImportRejected):
    pass


@dataclass(frozen=True)
class Imported:
    path: Path
    duration: float


def _stage_root(root: Path) -> Path:
    base = local_path(str(root.resolve()), directory=True)
    if base is None:
        raise ImportRejected('Local media storage is unavailable.')
    stage = base / 'faceless-soundtrack-stage'
    stage.mkdir(exist_ok=True)
    if stage.is_symlink() or stage.resolve().parent != base:
        raise ImportRejected('Local soundtrack scratch is unavailable.')
    return stage


def _job_folder(root: Path, job_id: str) -> Path:
    if not _JOB_ID.fullmatch(job_id):
        raise ImportRejected('Invalid faceless video job.')
    base = root.resolve() / 'faceless'
    if base.exists() and (base.is_symlink() or base.resolve().parent != root.resolve()):
        raise ImportRejected('Local faceless storage is unavailable.')
    folder = base / job_id
    if folder.exists() and (folder.is_symlink() or folder.resolve().parent != base.resolve()):
        raise ImportRejected('Local faceless storage is unavailable.')
    return folder


def _headroom(folder: Path, required: int):
    if shutil.disk_usage(folder).free < required + 256 * MiB:
        raise ImportRejected('Not enough free local disk space to import this soundtrack.')


@contextmanager
def scratch(root: Path):
    stage = _stage_root(root)
    _headroom(stage, MAX_AUDIO_BYTES + _MAX_PCM)
    with tempfile.TemporaryDirectory(prefix='request-', dir=stage) as name:
        yield Path(name)


async def read_form(request):
    """Bound raw bytes even without Content-Length. Keep the one bounded request
    in memory rather than spooling uploads to the OS temp drive."""
    header = request.headers.get('content-type','')
    if not header.lower().startswith('multipart/form-data;'):
        raise ImportRejected('Choose a local audio file.')
    length = request.headers.get('content-length')
    if length is not None:
        if not length.isascii() or not length.isdecimal():
            raise ImportRejected('Invalid upload length.')
        if int(length) > MAX_TOTAL_BYTES:
            raise UploadTooLarge('Soundtrack and pictures exceed the local upload limit.')
    async def stream():
        seen = 0
        async for part in request.stream():
            seen += len(part)
            if seen > MAX_TOTAL_BYTES:
                raise MultiPartException('Local upload size exceeded.')
            yield part
        if length is not None and seen != int(length):
            raise MultiPartException('Incomplete upload.')
    parser = MultiPartParser(request.headers, stream(), max_files=7,
                             max_fields=1, max_part_size=MAX_HEADER_BYTES)
    parser.spool_max_size = MAX_TOTAL_BYTES + 1
    try:
        form = await asyncio.wait_for(parser.parse(), timeout=60)
    except MultiPartException as exc:
        if exc.message == 'Local upload size exceeded.':
            raise UploadTooLarge('Soundtrack and pictures exceed the local upload limit.') from None
        raise ImportRejected('Invalid soundtrack upload.') from None
    except asyncio.TimeoutError:
        raise ImportRejected('Soundtrack upload timed out. Try again.') from None
    except Exception:
        raise ImportRejected('Invalid soundtrack upload.') from None
    finally:
        # Handles stream cancellation/timeout as well as parser-native errors.
        if 'form' not in locals():
            for file in getattr(parser, '_files_to_close_on_error', ()):
                file.close()
    return form


def _source_type(upload: UploadFile) -> tuple[str,str]:
    # Only suffix is inspected. User filename is never used as a path or exposed.
    if not upload.filename or len(upload.filename) > 240:
        raise ImportRejected('Choose a WAV, MP3, M4A, AAC, FLAC, OGG or Opus audio file.')
    ext = Path(upload.filename).suffix.lower()
    mime = (upload.content_type or '').split(';')[0].strip().lower()
    if ext not in _FORMATS or mime not in _MIME:
        raise ImportRejected('Choose a WAV, MP3, M4A, AAC, FLAC, OGG or Opus audio file.')
    return ext,_FORMATS[ext]


def normalize(upload: UploadFile, folder: Path) -> Imported:
    """Force an allowlisted demuxer. One audio stream only, finite duration,
    bounded actual decoding, no remote protocol, no user filename in commands."""
    ext, fmt = _source_type(upload)
    if upload.size is not None and not 0 < upload.size <= MAX_AUDIO_BYTES:
        raise ImportRejected('Audio must be a non-empty file of at most 32 MiB.')
    src = folder / ('source' + ext)
    out = folder / 'normalized.wav'
    size = 0
    try:
        with src.open('xb') as target:
            upload.file.seek(0)
            while chunk := upload.file.read(MiB):
                size += len(chunk)
                if size > MAX_AUDIO_BYTES:
                    raise ImportRejected('Audio must be at most 32 MiB.')
                target.write(chunk)
        if not size or (upload.size is not None and size != upload.size):
            raise ImportRejected('Audio upload was incomplete.')
        ff = media_env.find_binary('ffmpeg')
        probe = media_env.find_binary('ffprobe')
        if not ff or not probe:
            raise ImportRejected('Local FFmpeg and ffprobe are required for soundtrack import.')
        args = ['-v','error','-protocol_whitelist','file,pipe',
                '-probesize',str(MiB),'-analyzeduration','3000000','-f',fmt]
        if fmt == 'mov':
            args += ['-enable_drefs','0','-use_absolute_path','0']
        env = worker_env(scratch=folder,cpu_voice=True)
        try:
            result = subprocess.run([probe,*args,'-show_entries',
                'format=duration:stream=codec_type,codec_name,duration,sample_rate,channels',
                '-of','json',str(src)],capture_output=True,timeout=20,check=True,
                env=env,cwd=folder,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if len(result.stdout)>16384:
                raise ValueError()
            info=json.loads(result.stdout)
            streams=info.get('streams',[])
            if len(streams)!=1 or streams[0].get('codec_type')!='audio':
                raise ImportRejected('Soundtrack must contain exactly one audio stream and no video or artwork.')
            stream=streams[0]
            rates=int(stream['sample_rate']);channels=int(stream['channels'])
            length=float(info.get('format',{}).get('duration') or stream.get('duration'))
            if not 8000<=rates<=96000 or channels not in (1,2) or not math.isfinite(length) or not .1<=length<=MAX_SECONDS:
                raise ImportRejected('Choose mono or stereo audio between 0.1 seconds and 10 minutes.')
            # Decode entire clip into capped PCM so lying headers/expanding input
            # cannot bypass the duration or size bound. Strip metadata.
            subprocess.run([ff,'-nostdin','-xerror','-threads','1',*args,
                '-i',str(src),'-map','0:a:0','-vn','-sn','-dn','-map_metadata','-1',
                '-t',str(MAX_SECONDS+1),'-fs',str(_MAX_PCM),
                '-ac','2','-ar','48000','-c:a','pcm_s16le','-y',str(out)],
                capture_output=True,timeout=90,check=True,env=env,cwd=folder,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if not out.is_file() or out.stat().st_size>_MAX_PCM:
                raise ValueError()
            with wave.open(str(out),'rb') as wav:
                if wav.getnchannels()!=2 or wav.getframerate()!=48000 or wav.getsampwidth()!=2:
                    raise ValueError()
                seconds=wav.getnframes()/48000
                if not .1<=seconds<=MAX_SECONDS or abs(seconds-length)>max(.6,length*.05):
                    raise ImportRejected('Audio duration could not be verified. Choose a valid audio file under 10 minutes.')
            return Imported(out,seconds)
        except ImportRejected:
            raise
        except (OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError,wave.Error):
            raise ImportRejected('This audio could not be decoded safely. Try exporting it as a standard WAV or MP3.') from None
    finally:
        src.unlink(missing_ok=True)


def copy_into(root: Path, job_id: str, item: Imported) -> Path:
    stage = _stage_root(root)
    src = item.path
    if (src.name != 'normalized.wav' or src.is_symlink() or
            src.resolve().parent.parent != stage.resolve() or not src.is_file()
            or src.stat().st_size > _MAX_PCM or not .1 <= item.duration <= MAX_SECONDS):
        raise ImportRejected('The local import is missing. Choose your soundtrack again.')
    _headroom(stage,src.stat().st_size)
    folder=_job_folder(root,job_id)
    folder.mkdir(parents=True,exist_ok=True)
    target=folder/'soundtrack.wav'
    with target.open('xb') as dest,src.open('rb') as source:
        shutil.copyfileobj(source,dest,MiB)
    return target


def source_path(root: Path, job_id: str) -> Path:
    folder=_job_folder(root,job_id)
    target=folder/'soundtrack.wav'
    if (target.is_symlink() or not target.is_file() or target.resolve().parent != folder.resolve()
            or target.stat().st_size > _MAX_PCM):
        raise ImportRejected('The selected soundtrack is unavailable. Reimport it before rendering.')
    return target


def remove_source(root: Path, job_id: str):
    # No recursive delete of a computed or linked path.
    target=_job_folder(root,job_id)/'soundtrack.wav'
    if not target.is_symlink() and (not target.exists() or target.resolve().parent==target.parent.resolve()):
        target.unlink(missing_ok=True)


def cleanup_stale_uploads(root: Path):
    stage=_stage_root(root)
    now=time.time()
    for folder in stage.iterdir():
        if (folder.name.startswith('request-') and folder.is_dir() and not folder.is_symlink()
                and folder.resolve().parent==stage.resolve() and now-folder.stat().st_mtime>3600):
            shutil.rmtree(folder)
