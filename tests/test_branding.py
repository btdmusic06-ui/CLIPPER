import unittest
from pathlib import Path
from clipper.branding import (
 BRAND_ASSETS,
 DEFAULT_WATERMARK_TEXT,
 WATERMARK_PRESETS,
 Brand,
 brand_watermark_asset,
 branded_captions,
 ffmpeg_export_args,
 suggest_broll,
)
class BrandingTests(unittest.TestCase):
 def test_brand(self):
  c={'start':0,'end':2,'words':[{'start':0,'end':1,'text':'business'}]}
  a=branded_captions(c,Brand(accent='#FF0000',watermark='My brand'))
  self.assertIn(r'\c&H0000FF&',a);self.assertIn('My brand',a)
  self.assertEqual(suggest_broll(c,[{'id':'a','tags':'business office'},{'id':'b','tags':'football'}]),[{'asset_id':'a','match':1}])
 def test_invalid(self):
  with self.assertRaises(ValueError): Brand(accent='invalid')
 def test_weight_position_and_default_accent(self):
  c={'start':0,'end':2,'words':[{'start':0,'end':1,'text':'business'}]}
  base=branded_captions(c,Brand())
  self.assertIn(r'\c&HF755A8&',base);self.assertIn(',-1,0,0,0,',base);self.assertIn(',2,70,70,280,1',base)
  reg=branded_captions(c,Brand(weight='regular',position='middle'))
  self.assertIn(',0,0,0,0,',reg);self.assertIn(',5,70,70,0,1',reg)
  top=branded_captions(c,Brand(position='top'))
  self.assertIn(',8,70,70,70,1',top)
  with self.assertRaises(Exception): Brand(weight='heavy')
  with self.assertRaises(Exception): Brand(position='left')
 def test_official_brand_assets_and_watermark_logo_overlay(self):
  self.assertEqual(DEFAULT_WATERMARK_TEXT,'Clipper')
  self.assertIn('Clipper',WATERMARK_PRESETS)
  for key,path in BRAND_ASSETS.items():
   self.assertTrue(path.is_file(),f'Missing asset {key}: {path}')
   self.assertGreater(path.stat().st_size,100,key)
  logo=brand_watermark_asset()
  self.assertEqual(logo,BRAND_ASSETS['lockup'])
  self.assertEqual(logo.read_bytes()[:8],b'\x89PNG\r\n\x1a\n')
  self.assertEqual(BRAND_ASSETS['mark'].read_bytes()[:8],b'\x89PNG\r\n\x1a\n')
  self.assertEqual(BRAND_ASSETS['stacked'].read_bytes()[:8],b'\x89PNG\r\n\x1a\n')
  clip_plain={'start':0,'end':4,'brand':Brand().model_dump()}
  cmd_plain=ffmpeg_export_args(Path('src.mp4'),clip_plain,Path('out.mp4'),'out.ass',1080,1920)
  self.assertIn('-vf',cmd_plain);self.assertNotIn('-filter_complex',cmd_plain)
  self.assertIn('-t',cmd_plain)
  self.assertGreater(cmd_plain.index('-t'),max(i for i,a in enumerate(cmd_plain) if a=='-i'))
  clip_logo={'start':0,'end':4,'brand':Brand(watermark_logo=True).model_dump()}
  cmd_logo=ffmpeg_export_args(Path('src.mp4'),clip_logo,Path('out.mp4'),'out.ass',1080,1920)
  self.assertIn('-filter_complex',cmd_logo);self.assertIn(str(logo),cmd_logo)
  self.assertIn('-t',cmd_logo)
  self.assertGreater(cmd_logo.index('-t'),max(i for i,a in enumerate(cmd_logo) if a=='-i'))
  fc=cmd_logo[cmd_logo.index('-filter_complex')+1]
  self.assertIn('overlay=',fc);self.assertIn('ass=out.ass',fc)

 def test_all_caption_presets_render_ass(self):
  from clipper.branding import CAPTION_PRESETS
  from clipper.brandkit import BrandKit
  c={'start':0,'end':4,'words':[{'text':'wait','start':0,'end':1},{'text':'for','start':1,'end':2},{'text':'this','start':2,'end':3},{'text':'part','start':3,'end':4}]}
  self.assertEqual(len(CAPTION_PRESETS), 14)
  expected_markers = {
   'neon-glow': r'\blur6\bord4',
   'cinema': ',1,2,4,2,',
   'viral-punch': r'\fscx132\fscy132',
   'glass-pill': '&H6618181B,&H6618181B,',
   'editorial-serif': 'Georgia,',
   'retro-vhs': 'Consolas,',
   'brutalist': r'\c&H09090B&',
   'underline-accent': r'\u1\c&H',
  }
  for preset in CAPTION_PRESETS:
   ass = branded_captions(c, Brand(style=preset, accent='#FF5E1A', highlight='#22C55E'))
   self.assertIn('[Script Info]', ass, preset)
   self.assertIn('[V4+ Styles]', ass, preset)
   self.assertIn('[Events]', ass, preset)
   self.assertIn('Dialogue: 0,', ass, preset)
   if preset in expected_markers:
    self.assertIn(expected_markers[preset], ass, preset)
   kit = BrandKit(caption_style=preset)
   self.assertEqual(kit.caption_style, preset)
