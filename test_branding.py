import unittest
from branding import Brand,branded_captions,suggest_broll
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
