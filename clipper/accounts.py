"""Local account registry, sessions and atomic minute allowances."""
import sqlite3, hashlib, secrets, hmac, re, time, uuid
from contextlib import closing
PLANS={'free':30,'creator':150,'pro':500,'agency':1500}
SESSION_TTL=7*24*3600
def connect(path):
    c=sqlite3.connect(path); c.row_factory=sqlite3.Row
    c.execute('CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,plan TEXT,used INTEGER DEFAULT 0)')
    c.execute('CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL,expires INTEGER NOT NULL)')
    return c
def digest(password,salt):
    return hashlib.scrypt(password.encode(),salt=bytes.fromhex(salt),n=16384,r=8,p=1).hex()
def register(path,email,password):
    email=email.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email) or len(email)>254 or not 12<=len(password)<=128: raise ValueError('Invalid email or password length')
    salt=secrets.token_hex(16); id=uuid.uuid4().hex
    with closing(connect(path)) as c, c:
        c.execute('INSERT INTO accounts VALUES(?,?,?,?,0)',(id,email,salt+':'+digest(password,salt),'free'))
    return id
def verify(path,email,password):
    if len(password)>128: return None
    with closing(connect(path)) as c: r=c.execute('SELECT * FROM accounts WHERE email=?',(email.strip().lower(),)).fetchone()
    if not r: return None
    salt,stored=r['password'].split(':')
    return r['id'] if hmac.compare_digest(stored,digest(password,salt)) else None
def charge(path,id,minutes):
    if type(minutes)!=int or minutes<=0: raise ValueError('Positive integer minutes required')
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE'); r=c.execute('SELECT plan,used FROM accounts WHERE id=?',(id,)).fetchone()
        if not r or r['used']+minutes>PLANS[r['plan']]: return False
        c.execute('UPDATE accounts SET used=used+? WHERE id=?',(minutes,id)); return True
def refund(path,id,minutes):
    if type(minutes)!=int or minutes<=0: raise ValueError('Positive integer minutes required')
    with closing(connect(path)) as c, c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('UPDATE accounts SET used=MAX(0,used-?) WHERE id=?',(minutes,id))
        return c.total_changes>0
def overview(path):
    with closing(connect(path)) as c: return [dict(r) for r in c.execute('SELECT id,email,plan,used FROM accounts ORDER BY email')]
def account(path,id):
    with closing(connect(path)) as c: r=c.execute('SELECT id,email,plan,used FROM accounts WHERE id=?',(id,)).fetchone()
    if not r: return None
    allowance=PLANS[r['plan']]
    return dict(id=r['id'],email=r['email'],plan=r['plan'],used=r['used'],allowance=allowance,remaining=allowance-r['used'])
def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()
def create_session(path,id,ttl=SESSION_TTL):
    token=secrets.token_urlsafe(32); now=int(time.time())
    with closing(connect(path)) as c, c:
        c.execute('DELETE FROM sessions WHERE expires<=?',(now,))
        c.execute('INSERT INTO sessions VALUES(?,?,?)',(_token_hash(token),id,now+ttl))
    return token
def session_account(path,token):
    if not token or not isinstance(token,str) or len(token)>512: return None
    now=int(time.time())
    with closing(connect(path)) as c:
        r=c.execute('SELECT a.id,a.email,a.plan,a.used,s.expires FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token_hash=?',(_token_hash(token),)).fetchone()
        if not r or r['expires']<=now:
            if r: c.execute('DELETE FROM sessions WHERE token_hash=?',(_token_hash(token),)); c.commit()
            return None
    allowance=PLANS[r['plan']]
    return dict(id=r['id'],email=r['email'],plan=r['plan'],used=r['used'],allowance=allowance,remaining=allowance-r['used'])
def revoke_session(path,token):
    if not token or not isinstance(token,str) or len(token)>512: return False
    with closing(connect(path)) as c, c:
        return c.execute('DELETE FROM sessions WHERE token_hash=?',(_token_hash(token),)).rowcount==1
