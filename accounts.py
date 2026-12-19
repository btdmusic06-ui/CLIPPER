"""Local account registry; no billing or workspace authorization implied."""
import sqlite3, hashlib, secrets, hmac, re, uuid
from contextlib import closing
PLANS={'free':30,'creator':150,'pro':500,'agency':1500}
def connect(path):
    c=sqlite3.connect(path); c.row_factory=sqlite3.Row
    c.execute('CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,plan TEXT,used INTEGER DEFAULT 0)'); return c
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
def overview(path):
    with closing(connect(path)) as c: return [dict(r) for r in c.execute('SELECT id,email,plan,used FROM accounts ORDER BY email')]
