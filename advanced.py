import json, math, re, subprocess, os
from pathlib import Path

def rank(clips, query):
    terms=set(re.findall(r'\w+',query.lower()))
    for c in clips:
        tokens=set(re.findall(r'\w+',' '.join(w['text'] for w in c['words']).lower()))
        c['relevance']=len(terms & tokens)/max(1,len(terms))
        c['rank']=.6*c['score']+40*c['relevance'] if terms else c['score']
    return sorted(clips,key=lambda c:-c['rank'])

def crop_path(samples, width, height, alpha=.25):
    crop=min(width, int(height*9/16)//2*2); x=(width-crop)/2; out=[]
    for s in sorted(samples,key=lambda s:s['time']):
        target=max(0,min(width-crop,s['center_x']-crop/2)); x+=(target-x)*alpha
        out.append({'time':s['time'],'x':round(x),'width':crop})
    return out

def ass_time(t):
    cs=max(0,round(t*100)); return f'{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}'

def captions(clip):
    header='''[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,DejaVu Sans,68,&H0000FFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,5,0,2,70,70,280,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'''
    lines=[]; words=clip['words']; base=clip['start']
    for i in range(0,len(words),4):
        group=words[i:i+4]
        for j,w in enumerate(group):
            end=group[j+1]['start'] if j+1<len(group) else w['end']
            if end<=w['start']: continue
            parts=[]
            for k,v in enumerate(group):
                safe=v['text'].strip().replace('\\','').replace('{','').replace('}','').replace('\n',' ')
                parts.append((r'{\c&H00FFFF&}' if k==j else r'{\c&HFFFFFF&}')+safe)
            lines.append(f"Dialogue: 0,{ass_time(w['start']-base)},{ass_time(end-base)},Default,,0,0,0,,{' '.join(parts)}")
    return header+'\n'.join(lines)+'\n'

def render(video,clip,out,gpu=False):
    out=Path(out).resolve(); out.parent.mkdir(parents=True,exist_ok=True); ass=out.with_suffix('.ass'); ass.write_text(captions(clip),encoding='utf8')
    crop='(in_w-out_w)/2'
    if os.environ.get('CHASERCLIP_FACE_CROP')=='1':
        from intelligence import face_samples,crop_expression
        samples,w,h=face_samples(video,clip['start'],clip['end'])
        if w and h and w/h>=1080/1920:
            crop=crop_expression(crop_path(samples,w,h),w,w*1920/h)
    cmd=['ffmpeg' ,'-hide_banner','-loglevel','error','-y','-ss',str(clip['start']),'-i',str(Path(video).resolve()),'-t',str(clip['end']-clip['start']),'-vf',f"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:x='{crop}',setsar=1,ass={ass.name}",'-c:v','h264_nvenc' if gpu else 'libx264','-c:a','aac','-pix_fmt','yuv420p','-threads','2',out.name]
    subprocess.run(cmd,cwd=out.parent,check=True,timeout=300)
