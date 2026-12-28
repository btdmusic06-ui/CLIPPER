"""Exercise the same owner-scoped revision route as the modern Tracking tab, with original synthetic media."""
import hashlib
import json
import subprocess
import uuid
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from clipper import accounts, api, auth, media_env, vision


def key(t, x, x2=None):
    item = {'t': t, 'face_detected': True, 'center_x': x, 'center_y': .5,
            'box': {'x':x-.04, 'y':.42, 'w':.08, 'h':.16}}
    if x2 is not None:
        item['secondary_box'] = {**item['box'], 'x':x2-.04}
    return item


def test_window_and_split_geometry():
    k = [key(0,.1,.3), key(1,.75,.22), key(1.5,.3,.85), key(2,.05,.80)]
    tracking = {'keyframes':k, 'samples':[{'time':pt['t']} for pt in k]}
    trim = vision.tracking_window(tracking, 1, 2)
    assert [p['t'] for p in trim['keyframes']] == [0,.5]
    assert [p['time'] for p in trim['samples']] == [0,.5]
    assert k[1]['t'] == 1
    assert [p[0] for p in vision.distinct_pair(k[1])] == pytest.approx([.22,.75])
    assert not vision.distinct_pair(key(1,.22,.22))
    assert not vision.distinct_pair(key(1,.22))
    filt, split = vision.build_reframe_filter(960,320,720,1280,{'mode':'split'},trim)
    assert split and 'vstack' in filt and 'if(lt(t' in filt and '0.750' in filt
    assert '0.050' not in filt


def test_live_local_tracking_on_two_original_animated_faces(tmp_path, monkeypatch):
    """No detector mocks or third-party photos: draw two actors and alternate jaw motion."""
    cv2 = pytest.importorskip('cv2')
    np = pytest.importorskip('numpy')
    from pathlib import Path
    from clipper.analysis import faces
    ff = media_env.find_binary('ffmpeg')
    if not ff:
        pytest.skip('local FFmpeg required')
    monkeypatch.setattr(faces, '_APP', None)
    monkeypatch.setattr(faces, '_APP_ERROR', None)
    monkeypatch.setattr(Path, 'home', classmethod(lambda cls: tmp_path))  # deliberately no optional cached model
    def actor(opens):
        a = np.full((220,230),90,np.uint8)
        cv2.ellipse(a,(113,112),(63,79),0,0,360,196,-1)
        cv2.ellipse(a,(113,110),(63,79),0,210,315,38,7)
        for x in (88,138):
            cv2.ellipse(a,(x,94),(11,6),0,0,360,236,-1)
            cv2.circle(a,(x,94),4,30,-1)
            cv2.ellipse(a,(x,96),(13,8),0,185,355,29,2)
            cv2.ellipse(a,(x,87),(12,4),0,195,345,48,3)
        cv2.line(a,(111,99),(106,127),130,2)
        cv2.ellipse(a,(113,126),(7,3),0,10,170,72,2)
        cv2.ellipse(a,(113,147),(27 if opens else 16,15 if opens else 2),0,0,360,40,-1)
        return a
    frames=[]
    for i in range(32):
        half = i // 4
        frames.append(np.hstack((actor(half < 4 and half % 2), actor(half >= 4 and half % 2))).tobytes())
    movie=tmp_path/'two-actors.mp4'
    subprocess.run([ff,'-v','error','-y','-f','rawvideo','-pix_fmt','gray','-s','460x220','-r','8',
                    '-i','pipe:0','-c:v','libx264','-pix_fmt','yuv420p',str(movie)],
                   input=b''.join(frames),check=True,timeout=35)
    result=vision.analyze_video_tracking(movie,0,4)
    seen=result['keyframes']
    assert result['detector']=='opencv-haar-mouth-activity'
    assert sum(bool(vision.distinct_pair(k)) for k in seen) >= 5
    assert any(k['center_x']<.4 and k['active_score']>.03 for k in seen if .5 <= k['t'] <= 1.5)
    assert any(k['center_x']>.6 and k['active_score']>.03 for k in seen if 2.5 <= k['t'] <= 3.5)


def test_owner_portrait_revision_and_no_face(tmp_path, monkeypatch):
    ff = media_env.find_binary('ffmpeg')
    if not ff or not media_env.find_binary('ffprobe'):
        pytest.skip('real FFmpeg and ffprobe needed')
    pytest.importorskip('cv2')
    monkeypatch.setattr(api, 'ROOT', tmp_path)
    monkeypatch.setenv('CLIPPER_ENFORCE_ENTITLEMENTS','0')
    monkeypatch.setenv('CLIPPER_ALLOW_PUBLIC_SIGNUP','1')
    # No unrelated provider/capability discovery. Actual face analysis & FFmpeg remain enabled.
    monkeypatch.setattr(media_env,'capabilities',lambda *a, **k: {'opencv':{'available':True}})
    auth.auth_rate_limiter.reset()
    def login(email):
        c = TestClient(api.app)
        body = {'email':email, 'password':'SyntheticTest000!'}
        assert c.post('/auth/register',json=body).status_code == 201
        assert c.post('/auth/login',json=body).status_code == 200
        with closing(accounts.connect(tmp_path/'jobs.db')) as db:
            return c, db.execute('SELECT id FROM accounts WHERE email=?',(email,)).fetchone()['id']
    client, owner = login('fixture-owner@example.com')
    other, _ = login('fixture-other@example.com')
    pid = uuid.uuid4().hex; p = tmp_path / pid; p.mkdir()
    with closing(api.db()) as db, db:
        db.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,?,?)',(pid,'complete',None,owner))
    src = p/'source.mp4'
    subprocess.run([ff,'-v','error','-y','-f','lavfi','-i','color=black:s=960x320:r=24:d=2',
                    '-vf','drawbox=x=110:y=50:w=180:h=220:c=red:t=fill,drawbox=x=625:y=50:w=180:h=220:c=blue:t=fill',
                    '-c:v','libx264','-pix_fmt','yuv420p',str(src)],check=True,timeout=45)
    source_hash = hashlib.sha256(src.read_bytes()).digest()
    kfs = [key(0,.05,.25),key(.5,.75,.22),key(1,.22,.75)]
    track = {'keyframes':kfs,'samples':[{'time':k['t'],'center_x':k['center_x']*960,'center_y':160,'face_detected':True} for k in kfs],
             'source_width':960,'source_height':320}
    original = {'start':0,'end':2,'words':[],'tracking':track,'source_has_captions':False}
    manifest = p/'manifest.json'
    manifest.write_text(json.dumps([original]))
    body = {'start':.5,'end':1.5,'ratio':'9:16','resolution':'1080p','caption_mode':'source','encoder':'libx264',
            'reframe':{'mode':'split','require_detected':True}}
    path=f'/projects/{pid}/clips/1/edits'
    assert other.post(path,json=body).status_code == 404
    response=client.post(path,json=body)
    assert response.status_code == 200, response.text
    result=response.json(); saved=p/f"edit-{result['revision']}.mp4"
    assert client.get(result['download']).content == saved.read_bytes()
    assert other.get(result['download']).status_code == 404
    assert TestClient(api.app).get(result['download']).status_code == 401
    probe=media_env.probe_media(saved)
    assert (probe['width'],probe['height']) == (1080,1920)
    assert float(probe['duration']) == pytest.approx(1,abs=.08)
    def sample(x,y,file=saved,t=.3):
        return subprocess.check_output([ff,'-v','error','-ss',str(t),'-i',str(file),'-vf',
              f'crop=16:16:{x-8}:{y-8},scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],timeout=30)[:3]
    assert sample(540,480)[0] > 170
    assert sample(540,1440)[2] > 170
    solo=client.post(path,json={**body,'reframe':{'mode':'auto','require_detected':True}})
    assert solo.status_code == 200, solo.text
    single=p/f"edit-{solo.json()['revision']}.mp4"
    assert sample(540,960,single,t=.04)[2] > 170
    assert sample(540,960,single,t=.40)[2] > 170  # hold current speaker until the switch
    assert sample(540,960,single,t=.60)[0] > 170  # hard cut, not a drift through blank center
    # No invented face or revision when the real local detector sees only colored rectangles.
    manifest.write_text(json.dumps([{**original,'tracking':None}]))
    for mode in ('auto','split'):
        r=client.post(path,json={**body,'reframe':{'mode':mode,'require_detected':True}})
        assert r.status_code == 422, r.text
        assert 'face' in r.json()['detail'].lower()
    assert len(list(p.glob('edit-*.mp4'))) == 2
    assert hashlib.sha256(src.read_bytes()).digest() == source_hash
