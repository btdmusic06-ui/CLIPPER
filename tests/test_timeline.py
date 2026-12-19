import unittest
from clipper.editor import Timeline,timeline_spec
from fastapi import HTTPException
class TestTimeline(unittest.TestCase):
 def test_reorder(self):
  original={'start':0,'end':10,'words':[{'start':1,'end':2,'text':'first'},{'start':7,'end':8,'text':'last'}]}
  s=timeline_spec(original,Timeline(segments=[{'start':6,'end':9},{'start':0,'end':3}]))
  self.assertEqual(s['duration'],6);self.assertEqual([p['words'][0]['text'] for p in s['parts']],['last','first'])
 def test_invalid(self):
  with self.assertRaises(HTTPException): timeline_spec({'start':0,'end':10,'words':[]},Timeline(segments=[{'start':9,'end':11}]))
