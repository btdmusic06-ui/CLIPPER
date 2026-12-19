"""Local publishing planner. Never sends content to external services."""
import sqlite3, uuid, re
from contextlib import closing
from datetime import datetime, timezone
from pydantic import BaseModel, Field
from typing import Literal
class Plan(BaseModel):
    platform: Literal['tiktok','instagram','youtube','facebook','linkedin','x']
    caption: str = Field(max_length=2200)
    scheduled_at: datetime

def copy_suggestion(words):
    text=' '.join(w['text'].strip() for w in words).strip()
    tags=list(dict.fromkeys(x.lower() for x in re.findall(r'\b[A-Za-z]{5,}\b',text)))[:5]
    return {'caption':text[:500], 'hashtags':['#'+x for x in tags]}

def connect(path):
    c=sqlite3.connect(path); c.row_factory=sqlite3.Row
    c.execute('CREATE TABLE IF NOT EXISTS publishing(id TEXT PRIMARY KEY, project TEXT, clip INTEGER, platform TEXT, caption TEXT, scheduled_at TEXT, status TEXT, owner TEXT)')
    if 'owner' not in {r[1] for r in c.execute('PRAGMA table_info(publishing)')}:
        c.execute('ALTER TABLE publishing ADD COLUMN owner TEXT'); c.commit()
    return c

def create(path,project,index,plan,owner=None):
    if plan.scheduled_at.tzinfo is None or plan.scheduled_at <= datetime.now(timezone.utc): raise ValueError('Future timezone-aware date required')
    id=uuid.uuid4().hex
    with closing(connect(path)) as c, c:
        c.execute('INSERT INTO publishing VALUES(?,?,?,?,?,?,?,?)',(id,project,index,plan.platform,plan.caption,plan.scheduled_at.astimezone(timezone.utc).isoformat(),'planned',owner))
    return id

def list_plans(path,owner=None):
    with closing(connect(path)) as c:
        if owner is None: rows=[dict(r) for r in c.execute('SELECT * FROM publishing ORDER BY scheduled_at')]
        else: rows=[dict(r) for r in c.execute('SELECT * FROM publishing WHERE owner=? ORDER BY scheduled_at',(owner,))]
    for r in rows:
        if r['status']=='planned' and datetime.fromisoformat(r['scheduled_at'])<=datetime.now(timezone.utc): r['status']='ready_manual'
    return rows

def cancel(path,id,owner=None):
    with closing(connect(path)) as c, c:
        if owner is None: return c.execute("UPDATE publishing SET status='cancelled' WHERE id=? AND status='planned'",(id,)).rowcount==1
        return c.execute("UPDATE publishing SET status='cancelled' WHERE id=? AND owner=? AND status='planned'",(id,owner)).rowcount==1
