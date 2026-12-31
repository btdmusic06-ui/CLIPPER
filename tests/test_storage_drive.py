"""The F: storage drive is used only when it can hold CLIPPER's models, or already holds its data."""
import os
from collections import namedtuple
from pathlib import Path

import pytest

from clipper import media_env

pytestmark = pytest.mark.skipif(os.name != 'nt', reason='The storage drive is a Windows default')
Usage = namedtuple('Usage', 'total used free')
GIB = 1024 ** 3


@pytest.fixture
def drive(tmp_path, monkeypatch):
    for name in ('CLIPPER_HOME', 'CLIPPER_DATA', 'CLIPPER_MODELS'):
        monkeypatch.delenv(name, raising=False)
    root, home, cwd = tmp_path / 'f', tmp_path / 'home', tmp_path / 'cwd'
    for folder in (root, home, cwd):
        folder.mkdir()
    monkeypatch.chdir(cwd)
    monkeypatch.setattr(media_env, 'STORAGE_DRIVE', root)
    monkeypatch.setattr(Path, 'home', lambda: home)

    def size(total, free=0):
        monkeypatch.setattr(media_env.shutil, 'disk_usage', lambda path: Usage(total, total - free, free))
    return root, home, cwd, size


def test_small_drive_is_ignored(drive):
    root, _, cwd, size = drive
    size(100 * 1024 ** 2)
    assert media_env.clipper_home() == cwd
    assert media_env.default_data_dir() == (cwd / 'data').resolve()
    assert media_env.models_dir() == (cwd / 'data' / 'models').resolve()
    assert not (root / 'CLIPPER').exists()


def test_roomy_drive_is_still_the_default_even_when_full(drive):
    root, _, _, size = drive
    size(500 * GIB, free=0)
    assert media_env.default_data_dir() == (root / 'CLIPPER' / 'data').resolve()
    assert media_env.models_dir() == (root / 'CLIPPER' / 'models').resolve()


def test_existing_projects_on_a_small_drive_stay_put_but_models_move(drive):
    root, home, _, size = drive
    (root / 'CLIPPER' / 'data').mkdir(parents=True)
    (root / 'CLIPPER' / 'data' / 'jobs.db').write_bytes(b'db')
    size(100 * 1024 ** 2)
    assert media_env.default_data_dir() == (root / 'CLIPPER' / 'data').resolve()
    assert media_env.models_dir() == (home / '.clipper' / 'models').resolve()


def test_missing_drive_and_explicit_settings(drive, monkeypatch, tmp_path):
    _, _, cwd, _ = drive

    def missing(path):
        raise FileNotFoundError(path)
    monkeypatch.setattr(media_env.shutil, 'disk_usage', missing)
    assert media_env.default_data_dir() == (cwd / 'data').resolve()
    monkeypatch.setenv('CLIPPER_MODELS', str(tmp_path / 'chosen'))
    assert media_env.models_dir() == (tmp_path / 'chosen').resolve()
