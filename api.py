import json, os, re, sqlite3, shutil, uuid, math
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from engine import candidates
from advanced import rank, render
ROOT=Path(os.environ.get('CHASERCLIP_DATA','data')).resolve(); ROOT.mkdir(parents=True,exist_ok=True)
app=FastAPI(title='CHASERCLIP local API'); pool=ThreadPoolExecutor(max_workers=1)
def db():
    c=sqlite3.connect(ROOT/'jobs.db'); c.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,status TEXT,error TEXT)'); return c
def state(id,status,error=None):
    with db() as c: c.execute('UPDATE jobs SET status=?,error=? WHERE id=?',(status,error,id))
def job(id):
    with db() as c: row=c.execute('SELECT status,error FROM jobs WHERE id=?',(id,)).fetchone()
    if not row: raise HTTPException(404,'Project not found')
    return dict(id=id,status=row[0],error=row[1])
def process(id,words,query):
    p=ROOT/id; state(id,'processing')
    try:
        if words is None:
            from faster_whisper import WhisperModel
            model=WhisperModel('small',device='cpu',compute_type='int8'); seg,_=model.transcribe(str(p/'source.mp4'),word_timestamps=True); words=[dict(start=w.start,end=w.end,text=w.word) for s in seg for w in s.words or []]
        from intelligence import ollama_embed
        semantic=os.environ.get("CHASERCLIP_SEMANTIC")=="1" and bool(query)
        clips=candidates(words,query=query,embed=ollama_embed if semantic else None)
        if not semantic: clips=rank(clips,query)
        if not clips: raise ValueError('No eligible clips')
        for i,c in enumerate(clips,1): render(p/'source.mp4',c,p/f'clip-{i}.mp4',gpu=os.environ.get('CHASERCLIP_NVENC')=='1')
        (p/'manifest.json').write_text(json.dumps(clips)); state(id,'complete')
    except Exception: state(id,'failed','Processing failed; inspect local dependencies and input')
@app.get('/health')
def health(): return {'status':'ok'}
@app.post('/projects',status_code=202)
def create(video:UploadFile=File(...), transcript:str=Form(''), query:str=Form('')):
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
    id=uuid.uuid4().hex; p=ROOT/id; p.mkdir()
    try:
        with (p/'source.mp4').open('wb') as f:
            size=0
            while chunk:=video.file.read(1024*1024):
                size+=len(chunk)
                if size>500*1024*1024: raise HTTPException(413,'Upload exceeds 500 MiB')
                f.write(chunk)
        if not size: raise HTTPException(422,'Empty upload')
    except Exception: shutil.rmtree(p); raise
    (p/'request.json').write_text(json.dumps({'words':words,'query':query}))
    with db() as c: c.execute('INSERT INTO jobs VALUES(?,?,NULL)',(id,'queued'))
    pool.submit(process,id,words,query); return {'id':id,'status':'queued'}
@app.get('/projects/{id}')
def status(id:str): return job(id)
@app.get('/projects/{id}/clips')
def clips(id:str):
    if job(id)['status']!='complete': raise HTTPException(409,'Not complete')
    return json.loads((ROOT/id/'manifest.json').read_text())
@app.get('/projects/{id}/clips/{index}/download')
def download(id:str,index:int):
    if job(id)['status']!='complete': raise HTTPException(409,'Not complete')
    p=ROOT/id/f'clip-{index}.mp4'
    if not p.is_file(): raise HTTPException(404,'Clip not found')
    return FileResponse(p,media_type='video/mp4',filename=p.name)

@app.get('/projects')
def list_projects():
    with db() as c:
        return [dict(id=r[0],status=r[1],error=r[2]) for r in c.execute('SELECT id,status,error FROM jobs ORDER BY rowid DESC')]

from fastapi.staticfiles import StaticFiles
@app.get('/')
def dashboard(): return FileResponse(Path(__file__).parent/'web'/'index.html')
app.mount('/assets',StaticFiles(directory=Path(__file__).parent/'web'),name='assets')

from editor import Edit, prepare, export
@app.post('/projects/{id}/clips/{index}/edits')
def edit_clip(id:str,index:int,edit:Edit):
    original=clips(id)
    if not 1<=index<=len(original): raise HTTPException(404,'Clip not found')
    spec=prepare(original[index-1],edit); rev=uuid.uuid4().hex; p=ROOT/id; out=p/f'edit-{rev}.mp4'
    try: export(p/'source.mp4',spec,out)
    except Exception:
        out.unlink(missing_ok=True); raise HTTPException(500,'Render failed')
    (p/f'edit-{rev}.json').write_text(json.dumps(spec))
    return {'revision':rev,'download':f'/projects/{id}/edits/{rev}/download'}
@app.get('/projects/{id}/edits/{rev}/download')
def edit_download(id:str,rev:str):
    job(id)
    if not re.fullmatch('[a-f0-9]{32}',rev): raise HTTPException(404,'Revision not found')
    p=ROOT/id/f'edit-{rev}.mp4'
    if not p.is_file(): raise HTTPException(404,'Revision not found')
    return FileResponse(p,media_type='video/mp4',filename=p.name)

@app.on_event('startup')
def recover_interrupted():
    with db() as c:
        ids=[r[0] for r in c.execute("SELECT id FROM jobs WHERE status IN ('queued','processing')")]
    for id in ids:
        try:
            req=json.loads((ROOT/id/'request.json').read_text()); pool.submit(process,id,req['words'],req['query'])
        except Exception: state(id,'failed','Recovery metadata unavailable')

from editor import Timeline,timeline_spec,export_timeline
@app.post('/projects/{id}/clips/{index}/timeline')
def timeline_edit(id:str,index:int,timeline:Timeline):
    originals=clips(id)
    if not 1<=index<=len(originals): raise HTTPException(404,'Clip not found')
    spec=timeline_spec(originals[index-1],timeline); rev=uuid.uuid4().hex; p=ROOT/id; out=p/f'edit-{rev}.mp4'
    try: export_timeline(p/'source.mp4',spec,out)
    except Exception:
        out.unlink(missing_ok=True); raise HTTPException(500,'Render failed')
    (p/f'edit-{rev}.json').write_text(json.dumps(dict(spec,index=index)))
    return {'revision':rev,'download':f'/projects/{id}/edits/{rev}/download'}
@app.get('/projects/{id}/revisions')
def revisions(id:str):
    job(id); result=[]
    for p in sorted((ROOT/id).glob('edit-*.json'),key=lambda p:p.stat().st_mtime,reverse=True):
        rev=p.stem[5:]
        if p.with_suffix('.mp4').is_file(): result.append({'revision':rev,'spec':json.loads(p.read_text()),'download':f'/projects/{id}/edits/{rev}/download'})
    return result

from publishing import Plan,copy_suggestion,create as plan_create,list_plans,cancel
@app.get('/projects/{id}/clips/{index}/social-copy')
def social_copy(id:str,index:int):
    items=clips(id)
    if not 1<=index<=len(items): raise HTTPException(404,'Clip not found')
    return copy_suggestion(items[index-1]['words'])
@app.post('/projects/{id}/clips/{index}/publishing',status_code=201)
def plan_post(id:str,index:int,plan:Plan):
    if not 1<=index<=len(clips(id)): raise HTTPException(404,'Clip not found')
    try: return {'id':plan_create(ROOT/'jobs.db',id,index,plan),'status':'planned'}
    except ValueError as e: raise HTTPException(422,str(e))
@app.get('/publishing')
def publishing_list(): return list_plans(ROOT/'jobs.db')
@app.delete('/publishing/{id}')
def publishing_cancel(id:str):
    if not cancel(ROOT/'jobs.db',id): raise HTTPException(404,'No cancellable plan')
    return {'status':'cancelled'}
