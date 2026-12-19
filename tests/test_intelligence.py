import unittest
from clipper.intelligence import semantic_scores,crop_expression
from clipper.engine import candidates
class Intelligence(unittest.TestCase):
    def test_cosine(self):
        self.assertEqual(semantic_scores(['a','b'],'q',lambda _: [[1,0],[1,0],[0,1]]),[1,0])
    def test_crop(self):
        self.assertIn('if(lt(t,1.000)',crop_expression([{'time':0,'x':0},{'time':1,'x':100}],1920,1920))
    def test_semantic_selection(self):
        words=[{'start':i*20,'end':i*20+20,'text':t} for i,t in enumerate(['Cats.','Finance.'])]
        result=candidates(words,limit=1,query='money',embed=lambda texts:[[1,0]]+[[1,0] if 'Finance' in t else [0,1] for t in texts[1:]])
        self.assertEqual(result[0]['words'][-1]['text'],'Finance.')
if __name__=='__main__': unittest.main()
