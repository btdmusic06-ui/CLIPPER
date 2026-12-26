import unittest,tempfile
from pathlib import Path
from datetime import datetime,timezone,timedelta
from clipper.publishing import *
class PublishingTests(unittest.TestCase):
 def test_plan_cancel(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'db'; i=create(p,'project',1,Plan(platform='youtube',caption='hello',made_for_kids=False,scheduled_at=datetime.now(timezone.utc)+timedelta(hours=1)))
   self.assertEqual(list_plans(p)[0]['id'],i); self.assertTrue(cancel(p,i)); self.assertEqual(list_plans(p)[0]['status'],'cancelled');self.assertFalse(cancel(p,i))
 def test_past(self):
  with self.assertRaises(ValueError): create(':memory:','p',1,Plan(platform='tiktok',caption='',scheduled_at=datetime.now(timezone.utc)-timedelta(days=1)))
 def test_copy(self): self.assertEqual(copy_suggestion([{'text':'business business'}])['hashtags'],['#business'])

def test_legacy_youtube_planner_requires_audience_and_pauses_old_work(tmp_path):
 from clipper import publishing
 from contextlib import closing
 import pytest
 p=tmp_path/'jobs.db'
 future=datetime.now(timezone.utc)+timedelta(hours=1)
 for invalid in (None,):
  with pytest.raises(ValueError,match='made for kids'):
   publishing.create(p,'p',1,publishing.Plan(platform='youtube',caption='',scheduled_at=future,made_for_kids=invalid),owner='a')
 with pytest.raises(Exception):
  publishing.Plan(platform='youtube',caption='',scheduled_at=future,made_for_kids='false')
 plan_id=publishing.create(p,'p',1,publishing.Plan(platform='youtube',caption='',scheduled_at=future,made_for_kids=False),owner='a')
 assert publishing.get_plan(p,plan_id,'a')['made_for_kids'] is False
 with closing(publishing.connect(p)) as c,c:
  c.execute("UPDATE publishing SET made_for_kids=NULL,scheduled_at=? WHERE id=?",((datetime.now(timezone.utc)-timedelta(seconds=5)).isoformat(),plan_id))
 assert publishing.get_plan(p,plan_id,'a')['status']=='needs_audience'
 assert publishing.sweep_due_plans(p)==[]
 with pytest.raises(ValueError,match='made for kids'):
  publishing.dispatch_now(p,plan_id,'a')
 assert publishing.cancel(p,plan_id,'a')
