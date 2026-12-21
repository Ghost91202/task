import unittest
from pathlib import Path
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import window_phone_probe as probe

class FrameParserTest(unittest.TestCase):
    def test_initial_split_defect(self):
        lines = """14: name=Embedded{}, inputConfig=TRUSTED_OVERLAY, frame=[0,1211][978,2288], globalScale=0
15: name=4ef50e7 com.google.android.youtube/main, frame=[0,1211][1080,2400], globalScale=1
20: name=6fbf828 com.sec.android.app.popupcalculator/main, frame=[0,0][1080,1190], globalScale=1"""
        with patch.object(probe,"shell",side_effect=[lines,'0']):
            result=probe.measure('com.google.android.youtube')
        self.assertEqual(result['target'],[[0,1211,1080,2400]])
        self.assertEqual(result['allowed'],[[0,0,1080,1190]])
        self.assertNotEqual(result['target'],result['covers'])

    def test_task_ids_change(self):
        with patch.object(probe,"shell",return_value=' * Task{46cf686 #648 type=standard A=10252:com.google.android.youtube U=0 visible=true visibleRequested=true mode=freeform translucent=false sz=1}'):
            self.assertEqual(probe.task('com.google.android.youtube','freeform'),'648')
            with self.assertRaises(RuntimeError):
                probe.task('com.google.android.youtube','fullscreen')
