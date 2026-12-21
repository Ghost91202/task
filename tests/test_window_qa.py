import unittest
from pathlib import Path
from test_shield_release import SERVICE, PERMISSIONS
from checkWindowApk import check_window_manifest, check_config

WINDOW = '''      E: service (line=22)
        A: android:name="expo.modules.digitalwellbeing.WindowShieldService"
        A: android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE"
        E: intent-filter
          A: android:name="android.accessibilityservice.AccessibilityService"
'''
MANIFEST = 'package="com.anonymous.APP" android.intent.category.LAUNCHER\n' + SERVICE + WINDOW
XML = 'invalid.no.shield.targets\nandroid:canRetrieveWindowContent=(type 0x12)0xffffffff'

class WindowQA(unittest.TestCase):
    def test_services(self):
        check_window_manifest(MANIFEST,PERMISSIONS)
        for invalid in (MANIFEST+WINDOW, MANIFEST.replace(WINDOW,''),MANIFEST.replace('android:permission','wrong'),
                        MANIFEST+'QUERY_ALL_PACKAGES', MANIFEST+'FocusRestrictionAccessibilityService'):
            with self.assertRaises(SystemExit):
                check_window_manifest(invalid,PERMISSIONS)

    def test_capabilities(self):
        check_config(XML)
        for name in ['canPerformGestures','canTakeScreenshot','canRequestFilterKeyEvents','isAccessibilityTool']:
            with self.assertRaises(SystemExit):
                check_config(XML+'\nandroid:'+name+'=(type 0x12)0xffffffff')

    def test_resize_uses_live_window_metadata(self):
        source = next((Path(__file__).resolve().parents[1]/'modules/digital-wellbeing/android/src/windows').rglob('WindowShieldService.kt')).read_text()
        self.assertIn('setCacheEnabled(false)',source)
        self.assertIn('previous.host.relayout(next.pane.width, next.pane.height)',source)
        self.assertIn('previous.target = next',source)

    def test_window_data_minimization(self):
        source = next((Path(__file__).resolve().parents[1]/'modules/digital-wellbeing/android/src/windows').rglob('WindowShieldService.kt')).read_text()
        for token in ('event.text','event.source','event.contentDescription','getRoot(','.root','getRootInActiveWindow',
                      'dispatchGesture(', 'performGlobalAction(', 'takeScreenshot(', 'getTitle(', 'getText('):
            self.assertNotIn(token, source)
        self.assertIn('attachAccessibilityOverlayToWindow(p.id',source)
        self.assertIn('name !in SmartShieldService.verified',source)

if __name__ == '__main__':
    unittest.main()
