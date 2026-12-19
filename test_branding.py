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
