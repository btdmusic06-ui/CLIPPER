import json, math, uuid, subprocess
from pathlib import Path
from fastapi import HTTPException
from pydantic import BaseModel, Field
from advanced import captions
from branding import Brand, branded_captions
class Edit(BaseModel):
    start: float
    end: float
    brand: Brand = Field(default_factory=Brand)
    ratio: str='9:16'
    words: list[str]=Field(default_factory=list,max_length=10000)
RATIOS={'9:16':(1080,1920),'1:1':(1080,1080),'16:9':(1920,1080),'4:5':(1080,1350)}
def prepare(original,e):
    if not (math.isfinite(e.start) and math.isfinite(e.end) and original['start']<=e.start<e.end<=original['end'] and e.end-e.start>=.5) or e.ratio not in RATIOS: raise HTTPException(422,'Invalid trim or ratio')
    if e.words and len(e.words)!=len(original['words']): raise HTTPException(422,'Caption count must match original')
    ws=[]
    for i,w in enumerate(original['words']):
        if w['end']<=e.start or w['start']>=e.end: continue
        text=e.words[i] if e.words else w['text']
        if len(text)>500: raise HTTPException(422,'Caption too long')
        ws.append(dict(start=max(e.start,w['start']),end=min(e.end,w['end']),text=text))
    return dict(start=e.start,end=e.end,words=ws,ratio=e.ratio,brand=e.brand.model_dump())
def export(source,clip,out):
    w,h=RATIOS[clip['ratio']]; ass=out.with_suffix('.ass'); ass.write_text(branded_captions(clip,Brand(**clip.get("brand",{}))).replace('PlayResX: 1080',f'PlayResX: {w}').replace('PlayResY: 1920',f'PlayResY: {h}'),encoding='utf8')
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(clip['start']),'-i',str(source),'-t',str(clip['end']-clip['start']),'-vf',f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,ass={ass.name}','-c:v','libx264','-preset','ultrafast','-threads','2','-c:a','aac','-pix_fmt','yuv420p',out.name],cwd=out.parent,check=True,timeout=180)

class Segment(BaseModel):
    start: float
    end: float
class Timeline(BaseModel):
    segments: list[Segment]=Field(min_length=1,max_length=20)
    brand: Brand = Field(default_factory=Brand)
    ratio: str='9:16'
    words: list[str]=Field(default_factory=list,max_length=10000)
def timeline_spec(original,t):
    parts=[prepare(original,Edit(start=s.start,end=s.end,ratio=t.ratio,words=t.words,brand=t.brand)) for s in t.segments]
    duration=sum(p['end']-p['start'] for p in parts)
    if duration>120: raise HTTPException(422,'Timeline exceeds 120 seconds')
    return {'parts':parts,'ratio':t.ratio,'duration':duration}
def export_timeline(source,spec,out):
    import tempfile
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        folder=Path(tmp); names=[]
        for i,p in enumerate(spec['parts']):
            name=f'part-{i}.mp4'; export(source,p,folder/name); names.append(name)
        (folder/'concat.txt').write_text(''.join(f"file '{n}'\n" for n in names))
        subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','1','-i','concat.txt','-c','copy',str(out)],cwd=folder,check=True,timeout=180)
