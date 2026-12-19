import json, os, re, sqlite3, shutil, uuid, math, subprocess, tempfile
from contextlib import closing
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Response, Depends
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from engine import candidates
from advanced import rank, render
import accounts
ROOT=Path(os.environ.get('CLIPPER_DATA','data')).resolve(); ROOT.mkdir(parents=True,exist_ok=True)
app=FastAPI(title='CLIPPER local API'); pool=ThreadPoolExecutor(max_workers=1)
COOKIE='clipper_session'
def db_path(): return ROOT/'jobs.db'
def db():
    c=sqlite3.connect(db_path()); c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)')
    if 'owner' not in {r[1] for r in c.execute('PRAGMA table_info(jobs)')}:
        c.execute('ALTER TABLE jobs ADD COLUMN owner TEXT'); c.commit()
    return c
def state(id,status,error=None):
    with closing(db()) as c, c: c.execute('UPDATE jobs SET status=?,error=? WHERE id=?',(status,error,id))

@app.middleware('http')
async def same_origin(request:Request,call_next):
    if request.method not in ('GET','HEAD','OPTIONS'):
        origin=request.headers.get('origin')
        if origin:
            host=request.headers.get('host','')
            allowed={os.environ.get('CLIPPER_ORIGIN','http://127.0.0.1:8000'),'http://'+host,'https://'+host}
            if origin not in allowed: return JSONResponse(status_code=403,content={'detail':'Cross-origin request rejected'})
    return await call_next(request)

class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)

def current_account(request:Request):
    token=request.cookies.get(COOKIE)
    info=accounts.session_account(db_path(),token) if token else None
    if not info: raise HTTPException(401,'Authentication required')
    return info

def public_account(info):
    return {k:info[k] for k in ('email','plan','used','allowance','remaining')}

@app.post('/auth/register',status_code=201)
def auth_register(body:Credentials):
    try: id=accounts.register(db_path(),body.email,body.password)
    except ValueError as e: raise HTTPException(422,str(e))
    except sqlite3.IntegrityError: raise HTTPException(409,'Email already registered')
    return public_account(accounts.account(db_path(),id))

@app.post('/auth/login')
def auth_login(body:Credentials,response:Response):
    id=accounts.verify(db_path(),body.email,body.password)
    if not id: raise HTTPException(401,'Invalid email or password')
    token=accounts.create_session(db_path(),id)
    response.set_cookie(COOKIE,token,max_age=accounts.SESSION_TTL,httponly=True,samesite='strict',path='/',secure=os.environ.get('CLIPPER_COOKIE_SECURE')=='1')
    return public_account(accounts.account(db_path(),id))

@app.post('/auth/logout')
def auth_logout(request:Request,response:Response,account:dict=Depends(current_account)):
    accounts.revoke_session(db_path(),request.cookies.get(COOKIE))
    response.delete_cookie(COOKIE,path='/',httponly=True,samesite='strict',secure=os.environ.get('CLIPPER_COOKIE_SECURE')=='1')
    return {'status':'signed out'}

@app.get('/auth/me')
def auth_me(account:dict=Depends(current_account)):
    return public_account(account)

def job(id,owner):
    if not re.fullmatch('[a-f0-9]{32}',id or ''): raise HTTPException(404,'Project not found')
    with closing(db()) as c: row=c.execute('SELECT status,error FROM jobs WHERE id=? AND owner=?',(id,owner)).fetchone()
    if not row: raise HTTPException(404,'Project not found')
    return dict(id=id,status=row[0],error=row[1])
def clip_list(id,owner):
    if job(id,owner)['status']!='complete': raise HTTPException(409,'Not complete')
    return json.loads((ROOT/id/'manifest.json').read_text())
def probe_duration(path):
    exe=shutil.which('ffprobe')
    if not exe: return None
    try:
        out=subprocess.run([exe,'-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(path)],capture_output=True,text=True,timeout=20,check=True).stdout.strip()
        value=float(out)
        return value if math.isfinite(value) and value>0 else None
    except Exception: return None
def billable_minutes(duration):
    if not isinstance(duration,(int,float)) or not math.isfinite(duration) or duration<=0: raise HTTPException(422,'Unable to determine video duration')
    return max(1,math.ceil(duration/60))
def process(id,words,query):
    p=ROOT/id; state(id,'processing')
    try:
        if words is None:
            from faster_whisper import WhisperModel
            model=WhisperModel('small',device='cpu',compute_type='int8'); seg,_=model.transcribe(str(p/'source.mp4'),word_timestamps=True); words=[dict(start=w.start,end=w.end,text=w.word) for s in seg for w in s.words or []]
        from intelligence import ollama_embed
        semantic=os.environ.get("CLIPPER_SEMANTIC")=="1" and bool(query)
        clips=candidates(words,query=query,embed=ollama_embed if semantic else None)
        if not semantic: clips=rank(clips,query)
        if not clips: raise ValueError('No eligible clips')
        for i,c in enumerate(clips,1): render(p/'source.mp4',c,p/f'clip-{i}.mp4',gpu=os.environ.get('CLIPPER_NVENC')=='1')
        (p/'manifest.json').write_text(json.dumps(clips)); state(id,'complete')
    except Exception: state(id,'failed','Processing failed; inspect local dependencies and input')
@app.get('/health')
def health(): return {'status':'ok'}
@app.post('/projects',status_code=202)
def create(video:UploadFile=File(...), transcript:str=Form(''), query:str=Form(''), account:dict=Depends(current_account)):
    try:
        words=json.loads(transcript) if transcript else None
        if words is not None:
            if not isinstance(words,list) or not 0<len(words)<=100000: raise ValueError()
            last=0
            for w in words:
                if not isinstance(w['text'],str) or len(w['text'])>500 or not all(type(w[k]) in (int,float) and math.isfinite(w[k]) for k in ('start','end')) or not last<=w['start']<w['end']<=86400: raise ValueError()
                last=w['start']
    except Exception: raise HTTPException(422,'Invalid transcript')
    if len(query)>1000: raise HTTPException(422,'Query too long')
    with tempfile.TemporaryDirectory() as tmp:
        upload=Path(tmp)/'upload'
        try:
            with upload.open('wb') as f:
                size=0
                while chunk:=video.file.read(1024*1024):
                    size+=len(chunk)
                    if size>500*1024*1024: raise HTTPException(413,'Upload exceeds 500 MiB')
                    f.write(chunk)
            if not size: raise HTTPException(422,'Empty upload')
        except HTTPException: raise
        except Exception: raise HTTPException(400,'Invalid upload')
        duration=probe_duration(upload)
        if duration is None and words: duration=max(w['end'] for w in words)
        minutes=billable_minutes(duration)
        path=db_path()
        if not accounts.charge(path,account['id'],minutes):
            info=accounts.account(path,account['id']) or account
            raise HTTPException(402,f"Monthly allowance exceeded: plan '{info['plan']}' allows {info['allowance']} minutes, {info['remaining']} remaining, {minutes} required")
        id=uuid.uuid4().hex; p=ROOT/id
        try:
            p.mkdir()
            shutil.move(str(upload),str(p/'source.mp4'))
            (p/'request.json').write_text(json.dumps({'words':words,'query':query}))
            with closing(db()) as c, c: c.execute('INSERT INTO jobs(id,status,error,owner) VALUES(?,?,NULL,?)',(id,'queued',account['id']))
        except Exception:
            shutil.rmtree(p,ignore_errors=True)
            try: accounts.refund(path,account['id'],minutes)
            except Exception: pass
            raise HTTPException(500,'Could not create project')
        pool.submit(process,id,words,query)
    return {'id':id,'status':'queued','billed_minutes':minutes}
@app.get('/projects/{id}')
def status(id:str,account:dict=Depends(current_account)): return job(id,account['id'])
@app.get('/projects/{id}/clips')
def clips(id:str,account:dict=Depends(current_account)): return clip_list(id,account['id'])
@app.get('/projects/{id}/clips/{index}/download')
def download(id:str,index:int,account:dict=Depends(current_account)):
    if job(id,account['id'])['status']!='complete': raise HTTPException(409,'Not complete')
    p=ROOT/id/f'clip-{index}.mp4'
    if not p.is_file(): raise HTTPException(404,'Clip not found')
    return FileResponse(p,media_type='video/mp4',filename=p.name)

@app.get('/projects')
def list_projects(account:dict=Depends(current_account)):
    with closing(db()) as c:
        return [dict(id=r[0],status=r[1],error=r[2]) for r in c.execute('SELECT id,status,error FROM jobs WHERE owner=? ORDER BY rowid DESC',(account['id'],))]

from fastapi.staticfiles import StaticFiles
@app.get('/')
def landing(): return FileResponse(Path(__file__).parent/'web'/'index.html')
@app.get('/studio')
def studio(): return FileResponse(Path(__file__).parent/'web'/'studio.html')
@app.get('/favicon.ico')
def favicon(): return FileResponse(Path(__file__).parent/'web'/'brand'/'favicon.ico',media_type='image/x-icon')
app.mount('/assets',StaticFiles(directory=Path(__file__).parent/'web'),name='assets')

from editor import Edit, prepare, export
@app.post('/projects/{id}/clips/{index}/edits')
def edit_clip(id:str,index:int,edit:Edit,account:dict=Depends(current_account)):
    original=clip_list(id,account['id'])
    if not 1<=index<=len(original): raise HTTPException(404,'Clip not found')
    spec=prepare(original[index-1],edit); rev=uuid.uuid4().hex; p=ROOT/id; out=p/f'edit-{rev}.mp4'
    try: export(p/'source.mp4',spec,out)
    except Exception:
        out.unlink(missing_ok=True); raise HTTPException(500,'Render failed')
    (p/f'edit-{rev}.json').write_text(json.dumps(dict(spec,index=index)))
    return {'revision':rev,'download':f'/projects/{id}/edits/{rev}/download'}
@app.get('/projects/{id}/edits/{rev}/download')
def edit_download(id:str,rev:str,account:dict=Depends(current_account)):
    job(id,account['id'])
    if not re.fullmatch('[a-f0-9]{32}',rev): raise HTTPException(404,'Revision not found')
    p=ROOT/id/f'edit-{rev}.mp4'
    if not p.is_file(): raise HTTPException(404,'Revision not found')
    return FileResponse(p,media_type='video/mp4',filename=p.name)

@app.on_event('startup')
def recover_interrupted():
    with closing(db()) as c:
        ids=[r[0] for r in c.execute("SELECT id FROM jobs WHERE status IN ('queued','processing')")]
    for id in ids:
        try:
            req=json.loads((ROOT/id/'request.json').read_text()); pool.submit(process,id,req['words'],req['query'])
        except Exception: state(id,'failed','Recovery metadata unavailable')

from editor import Timeline,timeline_spec,export_timeline
@app.post('/projects/{id}/clips/{index}/timeline')
def timeline_edit(id:str,index:int,timeline:Timeline,account:dict=Depends(current_account)):
    originals=clip_list(id,account['id'])
    if not 1<=index<=len(originals): raise HTTPException(404,'Clip not found')
    spec=timeline_spec(originals[index-1],timeline); rev=uuid.uuid4().hex; p=ROOT/id; out=p/f'edit-{rev}.mp4'
    try: export_timeline(p/'source.mp4',spec,out)
    except Exception:
        out.unlink(missing_ok=True); raise HTTPException(500,'Render failed')
    (p/f'edit-{rev}.json').write_text(json.dumps(dict(spec,index=index)))
    return {'revision':rev,'download':f'/projects/{id}/edits/{rev}/download'}
@app.get('/projects/{id}/revisions')
def revisions(id:str,account:dict=Depends(current_account)):
    job(id,account['id']); result=[]
    for p in sorted((ROOT/id).glob('edit-*.json'),key=lambda p:p.stat().st_mtime,reverse=True):
        rev=p.stem[5:]
        if p.with_suffix('.mp4').is_file(): result.append({'revision':rev,'spec':json.loads(p.read_text()),'download':f'/projects/{id}/edits/{rev}/download'})
    return result

from publishing import Plan,copy_suggestion,create as plan_create,list_plans,cancel
@app.get('/projects/{id}/clips/{index}/social-copy')
def social_copy(id:str,index:int,account:dict=Depends(current_account)):
    items=clip_list(id,account['id'])
    if not 1<=index<=len(items): raise HTTPException(404,'Clip not found')
    return copy_suggestion(items[index-1]['words'])
@app.post('/projects/{id}/clips/{index}/publishing',status_code=201)
def plan_post(id:str,index:int,plan:Plan,account:dict=Depends(current_account)):
    if not 1<=index<=len(clip_list(id,account['id'])): raise HTTPException(404,'Clip not found')
    try: return {'id':plan_create(db_path(),id,index,plan,owner=account['id']),'status':'planned'}
    except ValueError as e: raise HTTPException(422,str(e))
@app.get('/publishing')
def publishing_list(account:dict=Depends(current_account)): return list_plans(db_path(),owner=account['id'])
@app.delete('/publishing/{id}')
def publishing_cancel(id:str,account:dict=Depends(current_account)):
    if not cancel(db_path(),id,owner=account['id']): raise HTTPException(404,'No cancellable plan')
    return {'status':'cancelled'}
