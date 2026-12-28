import unittest,tempfile
from pathlib import Path
from datetime import datetime,timezone,timedelta
from clipper.publishing import *
class PublishingTests(unittest.TestCase):
 def test_plan_cancel(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'db'; i=create(p,'project',1,Plan(platform='youtube',caption='hello',scheduled_at=datetime.now(timezone.utc)+timedelta(hours=1),made_for_kids=False))
   self.assertEqual(list_plans(p)[0]['id'],i); self.assertTrue(cancel(p,i)); self.assertEqual(list_plans(p)[0]['status'],'cancelled');self.assertFalse(cancel(p,i))
 def test_past(self):
  with self.assertRaises(ValueError): create(':memory:','p',1,Plan(platform='tiktok',caption='',scheduled_at=datetime.now(timezone.utc)-timedelta(days=1)))
 def test_copy(self): self.assertEqual(copy_suggestion([{'text':'business business'}])['hashtags'],['#business'])
