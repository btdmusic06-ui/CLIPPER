"""Every video CLIPEX makes carries one CLIPEX mark. These render real files and look at the picture."""
import io
import shutil
import subprocess
import uuid

import pytest
from PIL import Image

from clipper import advanced, audio_ops, auth, auto_edit, brandkit, compose, editor, engine, media_env, video_gen, watermark
from clipper.branding import Brand


def _make(path, *, size='640x360', seconds=3, color='0x464646'):
    subprocess.run([
        media_env.ffmpeg_bin(), '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color={color}:s={size}:r=15:d={seconds}',
        '-f', 'lavfi', '-i', f'sine=d={seconds}', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(path),
    ], check=True)
    return path


def _marks(path, at=0.5):
    """Corners ('left'/'right') of the top edge that show the mark's white lettering."""
    raw = subprocess.run([
        media_env.ffmpeg_bin(), '-v', 'error', '-ss', str(at), '-i', str(path), '-frames:v', '1',
        '-f', 'image2pipe', '-c:v', 'png', '-',
    ], check=True, capture_output=True).stdout
    im = Image.open(io.BytesIO(raw)).convert('L')
    w, h = im.size
    short = min(w, h)
    band = im.crop((0, 0, w, round(short * 0.14)))
    found = []
    for name, box in {'left': (0, 0, w // 2, band.height), 'right': (w // 2, 0, w, band.height)}.items():
        part = band.crop(box)
        bright = sum(part.histogram()[190:])
        if bright > short * short * 0.0008:
            found.append(name)
    return found


@pytest.fixture(scope='module')
def source(tmp_path_factory):
    return _make(tmp_path_factory.mktemp('wm') / 'source.mp4')


@pytest.fixture(autouse=True)
def on(monkeypatch):
    monkeypatch.delenv('CLIPPER_WATERMARK', raising=False)


def _clip(**extra):
    return {'start': 0.0, 'end': 2.0, 'words': [{'start': 1.5, 'end': 1.9, 'text': 'hi'}],
            'ratio': '9:16', 'resolution': '720p', 'brand': Brand().model_dump(), **extra}


def test_first_clips_are_marked(source, tmp_path):
    advanced.render(source, _clip(), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left']
    engine.render(source, _clip(), tmp_path / 'b.mp4')
    assert _marks(tmp_path / 'b.mp4') == ['left']


@pytest.mark.parametrize('ratio', ['9:16', '1:1', '16:9', '4:5'])
def test_edits_are_marked_in_every_shape(source, tmp_path, ratio):
    editor.export(source, _clip(ratio=ratio), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left']


def test_edits_with_cuts_are_marked(source, tmp_path):
    clip = _clip(audio={'remove_fillers': True}, words=[
        {'start': 0.2, 'end': 0.6, 'text': 'hello'}, {'start': 0.7, 'end': 1.2, 'text': 'um'}, {'start': 1.3, 'end': 1.8, 'text': 'there'}])
    editor.export(source, clip, tmp_path / 'a.mp4')
    assert clip['audio_stats']['removed_seconds'] > 0.05
    assert _marks(tmp_path / 'a.mp4') == ['left']


def test_timelines_are_marked(source, tmp_path):
    parts = [_clip(end=1.0), _clip(start=1.0)]
    editor.export_timeline(source, {'parts': parts, 'transition': 'cut'}, tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left'] == _marks(tmp_path / 'a.mp4', at=1.5)


def test_the_optional_logo_does_not_add_a_second_mark(source, tmp_path):
    editor.export(source, _clip(brand=Brand(watermark_logo=True).model_dump()), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left']


def test_the_mark_moves_away_from_the_users_own_logo(source, tmp_path):
    logo = tmp_path / 'logo.png'
    Image.new('RGBA', (100, 40), (90, 0, 0, 255)).save(logo)
    brand = Brand(custom_logo=True, logo_x=0.03, logo_y=0.03).model_dump()
    editor.export(source, _clip(brand=brand, logo_path=str(logo)), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['right']


@pytest.mark.parametrize('kind', ['library', 'single', 'both'])
def test_broll_does_not_cover_the_mark(source, tmp_path, monkeypatch, kind):
    broll = _make(tmp_path / 'broll.mp4', color='0x202020')
    monkeypatch.setattr(brandkit, 'get_broll_asset_path', lambda *a: broll)
    monkeypatch.setattr(brandkit, 'asset_file', lambda *a: broll)
    spec = _clip()
    if kind != 'single':
        spec['broll_ranges'] = [{'asset_id': uuid.uuid4().hex, 'start': 0.0, 'end': 1.0}]
    if kind != 'library':
        spec.update(broll_asset='broll', broll_start=0.0, broll_end=1.0)
    out = tmp_path / 'a.mp4'
    editor.export(source, spec, out)
    assert _marks(out) == [], 'the mark is left to the B-roll pass'
    compose.apply_finishing(out, spec, tmp_path, 'me')
    assert _marks(out, at=0.5) == ['left'] == _marks(out, at=1.4)


def test_auto_edit_is_marked(source, tmp_path):
    clip = _clip()
    plan = auto_edit.compile_auto_edit_plan('clean captions', clip=clip, source_duration=3.0, brand_kit=None,
                                            available_broll=[], broll_asset_ids=None, music_available=False,
                                            aspect_ratio='9:16', resolution='720p')
    auto_edit.render_auto_edit(source, clip, plan, tmp_path / 'a.mp4', root=tmp_path, account_id='me')
    assert _marks(tmp_path / 'a.mp4') == ['left']


def test_speech_cleanup_is_marked_and_keeps_its_sound(source, tmp_path):
    audio_ops.enhance_clip_speech(source, 0, 2, tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left']
    assert media_env.has_audio_stream(tmp_path / 'a.mp4')


def test_ai_videos_are_marked_and_keep_a_clean_copy_for_the_editor(source, tmp_path, monkeypatch):
    monkeypatch.setattr(video_gen, '_job_dir', lambda root, job_id: tmp_path)
    out, seg = tmp_path / 'output.mp4', tmp_path / 'ai_segment.mp4'
    shutil.copy2(source, out)
    shutil.copy2(source, seg)
    video_gen._mark_outputs(tmp_path, 'x', {'output': str(out), 'ai_segment': str(seg)})
    assert _marks(out) == ['left'] == _marks(seg)
    assert _marks(tmp_path / video_gen.CLEAN_OUTPUT) == []


def test_it_works_from_a_folder_with_awkward_characters(source, tmp_path, monkeypatch):
    folder = tmp_path / "it's, a [test]; ok"
    folder.mkdir()
    monkeypatch.setattr(watermark, 'ASSET', shutil.copy2(watermark.ASSET, folder / 'mark.png'))
    advanced.render(source, _clip(), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == ['left']


def test_the_switch_turns_it_off_and_the_account_page_agrees(source, tmp_path, monkeypatch):
    assert auth.entitlements_for_plan('pro')['watermark_free'] is False
    monkeypatch.setenv('CLIPPER_WATERMARK', '0')
    assert auth.entitlements_for_plan('pro')['watermark_free'] is True
    editor.export(source, _clip(), tmp_path / 'a.mp4')
    assert _marks(tmp_path / 'a.mp4') == []
