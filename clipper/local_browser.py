"""Optional loopback-only browser Studio; never enables the Electron bridge."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path
from fastapi import Depends, File, HTTPException, UploadFile
from starlette.responses import FileResponse, JSONResponse
from starlette.staticfiles import StaticFiles
from starlette.datastructures import MutableHeaders

_P = r'/projects/[a-f0-9]{32}'
_C = _P + r'/clips/[1-9][0-9]*'
_R = _P + r'/edits/[a-f0-9]{32}'
_A = _P + r'/editor-assets/[a-f0-9]{32}'
_GET = tuple(re.compile(p) for p in (
    r'/health', r'/auth/(?:session|me)', r'/api/capabilities', r'/projects', _P,
    _P+r'/(?:clips|revisions|editor-assets|transcript)',
    _C+r'/(?:download|caption-preview|tracking|captions[.](?:srt|vtt)|dubs|gaming-frame)',
    _R+r'/(?:download|captions[.](?:srt|vtt))', _A+r'/media',
    _P+r'/dubs/[a-f0-9]{32}/download',
))
_POST = tuple(re.compile(p) for p in (
    r'/auth/(?:login|register|logout)', r'/local-studio/upload',
    _P+r'/editor-assets', _C+r'/(?:caption-preview|edits|timeline)',
))
_LOCAL_FEATURES = {
    'timeline_media', 'source_audio_regions', 'manual_caption_cues', 'animated_captions',
    'libass_captions', 'source_framing_revision_v1', 'gaming_split_v1', 'face_reframe', 'active_speaker_reframe',
    'reframe_modes', 'aspect_ratios', 'resolutions', 'fps_options',
}
_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; "
        "connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; "
        "object-src 'none'; base-uri 'none'; form-action 'self'")


def local_browser_capabilities():
    from clipper import media_env, ingestion, provider_routes
    # Do not call the general capability probe here: unrelated AI runtimes,
    # drivers, and optional model workers do not belong on the browser's
    # initial editor path. Probe only installed local editing tools, no GPU.
    ff=media_env.find_binary('ffmpeg'); fp=media_env.find_binary('ffprobe')
    filters=''; ready=False
    try:
        if ff and fp:
            filters=subprocess.run([ff,'-hide_banner','-filters'],capture_output=True,text=True,timeout=5,check=True).stdout
            subprocess.run([fp,'-version'],capture_output=True,text=True,timeout=5,check=True)
            ready=True
    except (OSError,subprocess.SubprocessError):
        pass
    libass=ready and (' ass ' in filters or 'Render ASS subtitles' in filters)
    cv=bool(ready and media_env._probe_opencv().get('available'))
    timeline=bool(libass and media_env._timeline_media_ready())
    features={'timeline_media':timeline,'source_audio_regions':libass,'manual_caption_cues':libass,
              'animated_captions':libass,'libass_captions':libass,'source_framing_revision_v1':cv and libass,
              'gaming_split_v1':bool(libass and provider_routes.native_enabled()),
              'face_reframe':cv,'active_speaker_reframe':cv,
              'reframe_modes':['auto','manual','split'] if cv else ['manual','split'],
              'aspect_ratios':['9:16','1:1','4:5','16:9'],'resolutions':['720p','1080p','1440p','4k'],
              'fps_options':[24,30,60]}
    assert features.keys()<=_LOCAL_FEATURES
    features.update(url_import=False,caption_translation=False,source_import_max_bytes=ingestion.max_upload_bytes())
    return {'features':features, 'wave_b':{'ai_video_dubbing':'unavailable'}}


def install_browser_routes(app):
    from clipper import api

    @app.get('/local-studio/capabilities')
    def capabilities(_account:dict=Depends(api.current_account)):
        return local_browser_capabilities()

    @app.post('/local-studio/upload', status_code=202)
    def local_upload(video:UploadFile=File(...), account:dict=Depends(api.current_account)):
        # Strictly local manual import. Neither arbitrary URLs, transcripts nor
        # model/provider instructions from the form are passed to the worker.
        return api._stage_local_video(video, account=account, words=None, query='Local browser footage',
                                      caption_mode='source', manual_import_only=True)


class LoopbackBrowserStudio:
    """One local engine; browser receives only the explicitly scoped editor API."""
    def __init__(self, backend, renderer_root:Path, port:int):
        self.backend=backend
        self.root=renderer_root.resolve(strict=True)
        self.index=self.root/'local-browser.html'
        if not self.index.is_file() or self.index.is_symlink() or self.root.is_symlink():
            raise ValueError('Local browser Studio assets are missing')
        self.host=f'127.0.0.1:{port}'
        self.origin=f'http://{self.host}'
        self.static=StaticFiles(directory=str(self.root),follow_symlink=False)
        install_browser_routes(backend)

    async def __call__(self, scope, receive, send):
        if scope['type']=='lifespan':
            return await self.backend(scope,receive,send)
        if scope['type']!='http':
            if scope['type']=='websocket':
                await send({'type':'websocket.close','code':1008})
            return
        path, method=scope['path'],scope['method'].upper()
        headers=scope.get('headers',[])
        def values(name): return [v.decode('latin1') for k,v in headers if k.lower()==name]
        def one(name): return values(name)[0] if len(values(name))==1 else ''
        async def reject(status,detail):
            await JSONResponse({'detail':detail},status_code=status,headers={
                'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
                'X-Frame-Options':'DENY',
            })(scope,receive,send)
        if not scope.get('client') or scope['client'][0]!='127.0.0.1' or values(b'host')!=[self.host]:
            return await reject(403,'Local Studio requires the exact loopback address.')
        origins=values(b'origin')
        if len(origins)>1:
            return await reject(403,'Invalid Origin.')
        origin=one(b'origin')
        # Native Electron proxy already sets this origin for genuine native
        # requests; a website cannot set the Origin header to app://.
        # Browser mode must not impersonate the native proxy.
        if origin=='app://clipper':
            if path.startswith('/local-studio/'):
                return await reject(404,'Browser-only route.')
            return await self.backend(scope,receive,send)
        if origin and origin!=self.origin:
            return await reject(403,'Cross-origin Local Studio request rejected.')
        if one(b'sec-fetch-site') in ('cross-site','same-site') or any(len(values(k))>1 for k in (b'sec-fetch-site',b'cookie')):
            return await reject(403,'Cross-origin Local Studio request rejected.')
        if method not in ('GET','HEAD') and origin!=self.origin:
            return await reject(403,'Local Studio edits require the same-origin browser.')
        if any(values(k) for k in (b'authorization',b'x-clipper-upload-token',b'x-forwarded-for',b'x-forwarded-host',
                                  b'x-forwarded-proto',b'forwarded',b'x-clipper-signature')):
            return await reject(403,'Only a Local Studio account session is supported in the browser.')

        async def safe_send(message):
            if message['type']=='http.response.start':
                h=MutableHeaders(scope=message)
                for key in list(h):
                    if key.lower().startswith('access-control-'):
                        del h[key]
                h['Cache-Control']='private, no-store'
                h['X-Content-Type-Options']='nosniff'
                h['X-Frame-Options']='DENY'
                h['Content-Security-Policy']=_CSP
                h['Referrer-Policy']='no-referrer'
                # Strict on browser login/logout; never expose tokens in JS.
                cookies=h.getlist('set-cookie')
                if cookies:
                    del h['set-cookie']
                    for cookie in cookies:
                        h.append('set-cookie',re.sub(r'SameSite=Lax','SameSite=Strict',cookie,flags=re.I))
            await send(message)

        if method in ('GET','HEAD') and path in ('/local-studio','/local-studio/','/local-studio/local-browser.html'):
            return await FileResponse(self.index)(scope,receive,safe_send)
        # JS/CSS relative assets and original bundled static editor resources.
        static_path=path.removeprefix('/local-studio') if path.startswith('/local-studio/') else path
        if method in ('GET','HEAD') and re.fullmatch(r'/(?:assets|brand|fonts|media)/[A-Za-z0-9_./ -]+',static_path):
            if any(part.startswith('.') for part in static_path.split('/') if part):
                return await reject(404,'Static file not found.')
            return await self.static({**scope,'path':static_path,'root_path':''},receive,safe_send)
        allowed=_GET if method in ('GET','HEAD') else _POST if method=='POST' else ()
        if not any(pattern.fullmatch(path) for pattern in allowed):
            return await reject(404,'This action is unavailable in the local browser editor.')
        if path=='/health':
            return await JSONResponse({'status':'ok'})(scope,receive,safe_send)
        if path=='/api/capabilities':
            scope={**scope,'path':'/local-studio/capabilities','raw_path':b'/local-studio/capabilities'}
        return await self.backend(scope,receive,safe_send)
