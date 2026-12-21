import unittest,tempfile,sqlite3
from pathlib import Path
from clipper.accounts import register,verify,charge,overview
class Accounts(unittest.TestCase):
 def test_registry(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'a.db'; i=register(p,'A@example.com','long-password-123')
   self.assertEqual(verify(p,'a@example.com','long-password-123'),i)
   self.assertIsNone(verify(p,'a@example.com','wrong'))
   with self.assertRaises(sqlite3.IntegrityError): register(p,'a@example.com','another-password')
   self.assertNotIn('password',overview(p)[0])
 def test_quota(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'a.db'; i=register(p,'a@example.com','long-password-123')
   self.assertTrue(charge(p,i,120)); self.assertFalse(charge(p,i,1)); self.assertEqual(overview(p)[0]['used'],120)
   with self.assertRaises(ValueError): charge(p,i,-1)
