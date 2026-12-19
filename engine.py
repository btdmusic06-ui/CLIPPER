import argparse,json,re,subprocess
from pathlib import Path

def candidates(words, limit=5, query="", embed=None):
    groups=[]; start=0
    for i,w in enumerate(words):
        if re.search(r'[.!?]$',w['text'].strip()) or i==len(words)-1:
            groups.append(words[start:i+1]); start=i+1
    pool=[]
    for i in range(len(groups)):
        for j in range(i,min(len(groups),i+120)):
            ws=sum(groups[i:j+1],[]); a,b=ws[0]['start'],ws[-1]['end']; d=b-a
            if d>60: break
            if d<15: continue
            t=' '.join(w['text'].strip() for w in ws); hook=bool(re.search(r'\b(why|how|never|secret|mistake|because|imagine)\b',t[:100],re.I)); score=round(40+20*hook+20*min(len(ws)/max(d,1)/2.5,1)+20*(1-abs(d-20)/60),2)
            pool.append(dict(start=a,end=b,score=score,words=ws))
    out=[]
    terms=set(re.findall(r'\w+',query.lower()))
    def priority(c):
        tokens=set(re.findall(r'\w+', ' '.join(w['text'] for w in c['words']).lower()))
        return .6*c['score']+40*len(terms & tokens)/len(terms) if terms else c['score']
    if embed and query and pool:
        from intelligence import semantic_scores
        shortlist=sorted(pool,key=lambda x:-priority(x))[:80]
        scores=semantic_scores([' '.join(w['text'] for w in c['words']) for c in shortlist],query,embed)
        for c,sim in zip(shortlist,scores): c['semantic_relevance']=sim
        pool=sorted(shortlist,key=lambda c:-(.5*priority(c)+50*c['semantic_relevance']))
    else: pool=sorted(pool,key=lambda x:-priority(x))
    for c in pool:
        if all(min(c['end'],p['end'])<=max(c['start'],p['start']) for p in out): out.append(c)
        if len(out)==limit: break
    return out

def stamp(t):
    ms=max(0,round(t*1000)); return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'

def render(video,c,out):
    out=out.resolve(); out.parent.mkdir(parents=True,exist_ok=True); srt=out.with_suffix('.srt'); words=c['words']; lines=[]
    for i in range(0,len(words),5):
        g=words[i:i+5]; lines.extend([str(i//5+1),f"{stamp(g[0]['start']-c['start'])} --> {stamp(g[-1]['end']-c['start'])}",' '.join(w['text'].strip() for w in g),''])
    srt.write_text('\n'.join(lines),encoding='utf8')
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(c['start']),'-i',str(Path(video).resolve()),'-t',str(c['end']-c['start']),'-vf',f"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,subtitles={srt.name}",'-c:v','libx264','-preset','ultrafast','-threads','2','-c:a','aac',out.name],cwd=out.parent,check=True)

def main():
    p=argparse.ArgumentParser(); p.add_argument('video'); p.add_argument('--words'); p.add_argument('--out',default='output'); p.add_argument('--device',default='cpu'); a=p.parse_args()
    if a.words: words=json.loads(Path(a.words).read_text())
    else:
        from faster_whisper import WhisperModel
        model=WhisperModel('small',device=a.device,compute_type='float16' if a.device=='cuda' else 'int8'); segments,_=model.transcribe(a.video,word_timestamps=True); words=[dict(start=w.start,end=w.end,text=w.word) for s in segments for w in s.words or []]
    out=Path(a.out); out.mkdir(parents=True,exist_ok=True); clips=candidates(words); (out/'manifest.json').write_text(json.dumps(clips,indent=2));
    for i,c in enumerate(clips): render(a.video,c,out/f'clip-{i+1}.mp4')
if __name__=='__main__': main()
