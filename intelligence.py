"""Optional local semantic ranking and face-aware reframing."""
import json, math, os, urllib.request

def semantic_scores(texts, query, embed):
    vectors=embed([query]+texts)
    if len(vectors)!=len(texts)+1: raise ValueError('Embedding count mismatch')
    def cosine(a,b):
        if len(a)!=len(b) or not a: raise ValueError('Embedding dimension mismatch')
        den=math.sqrt(sum(x*x for x in a)*sum(x*x for x in b))
        return max(0,min(1,sum(x*y for x,y in zip(a,b))/den)) if den else 0
    return [cosine(vectors[0],v) for v in vectors[1:]]

def ollama_embed(texts):
    model=os.environ.get('CHASERCLIP_EMBED_MODEL','nomic-embed-text')
    req=urllib.request.Request('http://127.0.0.1:11434/api/embed',data=json.dumps({'model':model,'input':texts}).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=60) as response: return json.load(response)['embeddings']

def face_samples(video,start,end):
    import cv2
    cap=cv2.VideoCapture(str(video)); width=cap.get(cv2.CAP_PROP_FRAME_WIDTH); height=cap.get(cv2.CAP_PROP_FRAME_HEIGHT)
    detector=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml'); samples=[]; previous=width/2
    try:
        t=start
        while t<end:
            cap.set(cv2.CAP_PROP_POS_MSEC,t*1000); ok,frame=cap.read()
            if not ok: break
            gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY); faces=detector.detectMultiScale(gray,1.1,5,minSize=(30,30))
            if len(faces):
                x,y,w,h=max(faces,key=lambda f:f[2]*f[3]/(1+abs(f[0]+f[2]/2-previous)/max(width,1)))
                previous=float(x+w/2)
            samples.append({'time':t-start,'center_x':previous})
            t+=.5
    finally: cap.release()
    return samples,width,height

def crop_expression(path, source_width, scaled_width, output_width=1080):
    if not path or source_width<=0: return '(in_w-out_w)/2'
    points=[(float(p['time']),max(0,min(scaled_width-output_width,float(p['x'])*scaled_width/source_width))) for p in path]
    expr=f'{points[-1][1]:.3f}'
    for (a,x),(b,y) in reversed(list(zip(points,points[1:]))):
        if b>a: expr=f'if(lt(t,{b:.3f}),{x:.3f}+({y-x:.3f})*clip((t-{a:.3f})/{b-a:.3f},0,1),{expr})'
    return expr
