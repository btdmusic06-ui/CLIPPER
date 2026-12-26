"""Render and inspect the new Creative Studio motion presets over synthetic images."""
import io
import subprocess

import pytest
from PIL import Image, ImageChops

from clipper import creative_video, media_env
from test_creative_video import env, register, await_job, frame, BASE


def red_page():
    im = Image.new('RGB', (480, 480), (236, 56, 32))
    buf = io.BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def _bounds_by_x(im, x):
    ys = [y for y in range(im.height) if im.getpixel((x, y))[0] > 180]
    return (min(ys),max(ys)) if ys else (None,None)


@pytest.mark.parametrize('motion,ratio,dimensions', [
    ('slide_reveal','9:16',(1080,1920)),
    ('floating_card','1:1',(1080,1080)),
    ('perspective_reveal','16:9',(1920,1080)),
])
def test_real_motion_preset(env, motion, ratio, dimensions):
    alice, _ = register('motion-a@example.com')
    bob, _ = register('motion-b@example.com')
    status = alice.get('/api/creative/video/status').json()
    assert motion in status['motions'], status
    preset = next(p for p in status['motion_presets'] if p['id']==motion)
    assert preset['available'] and preset['kind'] in ('2D', '2.5D look')
    assert status['motion_preview']=='rendered_video'
    created = alice.post(BASE, files={'files':('source.png',red_page(),'image/png')},
                         data={'aspect_ratio':ratio,'motion':motion,'transition':'cut',
                               'fit':'cover','seconds_per_photo':'2'})
    assert created.status_code==202,created.text
    jid=created.json()['id']
    result=await_job(alice,jid,timeout=120)
    assert result['motion']==motion and result['progress_pct']==100
    assert (result['width'],result['height'])==dimensions
    assert bob.get(f'{BASE}/{jid}').status_code==404
    assert bob.get(result['output_url']).status_code==404
    assert bob.post(f'{BASE}/{jid}/open-in-editor').status_code==404
    output=env/'creative-video'/jid/'output.mp4'
    probe=media_env.probe_media(output)
    assert probe['video_codec']=='h264' and not probe['has_audio']
    assert probe['fps']==30 and abs(probe['duration']-2)<.07
    assert (probe['width'],probe['height'])==dimensions
    subprocess.run([media_env.ffmpeg_bin(),'-v','error','-threads','1','-i',str(output),'-f','null',
                    'NUL' if __import__('os').name=='nt' else '/dev/null'],check=True,timeout=50)
    start=frame(output,.07)
    early=frame(output,.33)
    hold=frame(output,1.25)
    assert ImageChops.difference(start,hold).getbbox() is not None
    if motion=='slide_reveal':
        # Bright source page enters the screen from the right, and eventually fills it.
        assert start.getpixel((30,80))[0] < 180
        assert early.getpixel((200,80))[0] > 180
        assert hold.getpixel((30,80))[0] > 200
    elif motion=='floating_card':
        # Card is a sharp selected-color foreground on a soft darker backdrop.
        assert hold.getpixel((120,80))[0] > 200
        assert hold.getpixel((8,8))[0] < 180
        # The foreground boundary must actually drift/rotate over time.
        assert _bounds_by_x(start,75) != _bounds_by_x(hold,75)
    else:
        # Projective reveal has a genuinely skewed top edge before it settles
        # into a flat rectangular page: distinguish it from flat motion alone.
        a,b = _bounds_by_x(start,65)[0],_bounds_by_x(start,175)[0]
        c,d = _bounds_by_x(hold,65)[0],_bounds_by_x(hold,175)[0]
        assert None not in (a,b,c,d),(a,b,c,d)
        assert abs(a-b)>=4,(a,b,c,d)
        assert abs(c-d)<=2,(a,b,c,d)
    assert not list((env/'creative-video'/jid).glob('motion-*.png'))
    assert alice.post(f'{BASE}/{jid}/open-in-editor').status_code==200


def test_new_motion_capability_fallback(env,monkeypatch):
    alice,_ = register('motion-fallback@example.com')
    monkeypatch.setattr(creative_video,'_motion_filter_names',lambda _:frozenset({'zoompan','xfade'}))
    status=alice.get('/api/creative/video/status').json()
    assert status['available'] and tuple(status['motions'])==creative_video.BASIC_MOTIONS
    assert all(not x['available'] for x in status['motion_presets'] if x['id'] in creative_video.LAYERED_MOTIONS)
    r=alice.post(BASE,files={'files':('page.png',red_page(),'image/png')},
                 data={'motion':'perspective_reveal','seconds_per_photo':'1'})
    assert r.status_code==503 and 'not supported' in r.json()['detail']
    assert alice.get(BASE).json()=={'projects':[]}
    accepted=alice.post(BASE,files={'files':('page.png',red_page(),'image/png')},
                        data={'motion':'none','seconds_per_photo':'1','aspect_ratio':'1:1'})
    assert accepted.status_code==202,accepted.text
    assert await_job(alice,accepted.json()['id'])['motion']=='none'

def test_layered_multi_page_crossfade(env):
    alice,_ = register('motion-crossfade@example.com')
    a=red_page()
    buf=io.BytesIO()
    Image.new('RGB',(480,480),(35,52,235)).save(buf,format='PNG')
    r=alice.post(BASE,files=[('files',('red.png',a,'image/png')),
                             ('files',('blue.png',buf.getvalue(),'image/png'))],
                 data={'aspect_ratio':'9:16','motion':'perspective_reveal',
                       'transition':'crossfade','fit':'contain','seconds_per_photo':'1.5'})
    assert r.status_code==202,r.text
    result=await_job(alice,r.json()['id'],timeout=120)
    assert abs(result['duration_s']-2.7)<.07
    assert (result['width'],result['height'])==(1080,1920)
    out=env/'creative-video'/result['id']/'output.mp4'
    p=media_env.probe_media(out)
    assert p['fps']==30 and p['video_codec']=='h264' and not p['has_audio']
    a=frame(out,.9).getpixel((120,80))
    b=frame(out,2.4).getpixel((120,80))
    assert a[0]>a[2]+70 and b[2]>b[0]+70,(a,b)
    # The existing crossfade join must blend the actual layered scene exports.
    middle=frame(out,1.35).getpixel((120,80))
    assert middle[0]>45 and middle[2]>45,middle
