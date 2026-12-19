import os, secrets, base64
from fastapi import Request
from fastapi.responses import Response
from api import app
password=os.environ.get('CHASERCLIP_PASSWORD','')
if len(password)<16: raise RuntimeError('Set CHASERCLIP_PASSWORD to at least 16 characters')
@app.middleware('http')
async def authenticate(request:Request, call_next):
    expected='Basic '+base64.b64encode(('chaserclip:'+password).encode()).decode()
    if not secrets.compare_digest(request.headers.get('authorization','').encode(),expected.encode()):
        return Response(status_code=401,headers={'WWW-Authenticate':'Basic realm="CHASERCLIP"'})
    if request.method not in ('GET','HEAD','OPTIONS'):
        origin=request.headers.get('origin')
        if origin and origin!=os.environ.get('CHASERCLIP_ORIGIN','http://127.0.0.1:8000'):
            return Response(status_code=403)
    return await call_next(request)
