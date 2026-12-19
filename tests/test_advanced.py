import unittest
from clipper.advanced import rank,crop_path,captions
class Tests(unittest.TestCase):
 def test_rank(self):
  a=[dict(score=80,words=[dict(text='football')]),dict(score=80,words=[dict(text='business')])]; self.assertEqual(rank(a,'business')[0]['relevance'],1)
 def test_crop(self):
  p=crop_path([dict(time=0,center_x=0),dict(time=1,center_x=1920)],1920,1080); self.assertTrue(all(0<=v['x']<=1920-v['width'] for v in p)); self.assertGreater(p[1]['x'],p[0]['x'])
 def test_caption(self):
  s=captions(dict(start=10,words=[dict(start=10,end=11,text='hello'),dict(start=11,end=12,text='world')])); self.assertIn('0:00:00.00,0:00:01.00',s); self.assertEqual(s.count('Dialogue:'),2)
if __name__=='__main__': unittest.main()
