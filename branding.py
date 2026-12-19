from typing import Literal
import re
from pydantic import BaseModel, Field
from advanced import captions
class Brand(BaseModel):
    style: str = 'karaoke'
    accent: str = Field(default='#A855F7',pattern=r'^#[0-9a-fA-F]{6}$')
    watermark: str = Field(default='',max_length=60)
    font_size: int = Field(default=68,ge=24,le=120)
    weight: Literal['regular','bold'] = 'bold'
    position: Literal['bottom','middle','top'] = 'bottom'

def branded_captions(clip, brand):
    if brand.style not in ('karaoke','clean','bold'): raise ValueError('Unknown style')
    color=brand.accent[5:7]+brand.accent[3:5]+brand.accent[1:3]
    ass=captions(clip).replace('DejaVu Sans,68,','DejaVu Sans,'+str(brand.font_size)+',')
    ass=ass.replace(r'\c&H00FFFF&',r'\c&H'+color+'&')
    if brand.style=='clean': ass=ass.replace(r'\c&H'+color+'&',r'\c&HFFFFFF&')
    if brand.style=='bold': ass=ass.replace(',1,5,0,2,',',1,9,2,2,')
    if brand.weight=='regular': ass=ass.replace(',-1,0,0,0,',',0,0,0,0,')
    if brand.position=='middle': ass=ass.replace(',2,70,70,280,1\n',',5,70,70,0,1\n')
    elif brand.position=='top': ass=ass.replace(',2,70,70,280,1\n',',8,70,70,70,1\n')
    if brand.watermark:
        safe=re.sub(r'[\\{}\r\n\x00-\x1f]',' ',brand.watermark)
        from advanced import ass_time
        ass+=f'Dialogue: 1,0:00:00.00,{ass_time(clip["end"]-clip["start"])},Default,,0,0,0,,{{\\an8\\fs36\\c&HFFFFFF&}}{safe}\n'
    return ass

def suggest_broll(clip, assets):
    """Lexical suggestions for user-owned assets; no automatic insertion."""
    tokens=lambda s:set(re.findall(r'\w+',s.lower()))
    query=tokens(' '.join(w['text'] for w in clip['words']))
    ranked=[(len(query & tokens(a['tags'])),a['id']) for a in assets]
    return [dict(asset_id=i,match=s) for s,i in sorted(ranked,reverse=True) if s][:5]
