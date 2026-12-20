import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from checkStandardApk import check_shield, check_signer
from samsung_shield_check import CASES, RULES, matrix

PERMISSIONS = ' '.join('android.permission.' + p for p in (
    'SYSTEM_ALERT_WINDOW', 'PACKAGE_USAGE_STATS', 'POST_NOTIFICATIONS',
    'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE'))
SERVICE = '''      E: service (line=1)
        A: android:name(0x01010003)="expo.modules.digitalwellbeing.SmartShieldService"
        A: android:exported(0x01010010)=(type 0x12)0x0
        A: android:foregroundServiceType(0x01010599)=(type 0x11)0x40000000
        E: property (line=2)
          A: android:name(0x01010003)="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
'''


class ReleaseChecks(unittest.TestCase):
    def test_private_service(self):
        check_shield(PERMISSIONS, SERVICE)
        for invalid in (SERVICE.replace('0x0\n', '0xffffffff\n'),
                        SERVICE.replace('0x40000000', '0x2'),
                        SERVICE.replace('PROPERTY_SPECIAL_USE_FGS_SUBTYPE', 'OTHER'),
                        SERVICE + SERVICE):
            with self.assertRaises(SystemExit):
                check_shield(PERMISSIONS, invalid)

    def test_required_permissions(self):
        for permission in PERMISSIONS.split():
            with self.assertRaises(SystemExit):
                check_shield(' '.join(set(PERMISSIONS.split()) - {permission}), SERVICE)

    def test_release_identity(self):
        digest = 'a' * 64
        cert = 'Signer #1 certificate SHA-256 digest: ' + digest
        check_signer(cert, digest)
        sdk37 = 'V2 Signer: certificate SHA-256 digest: ' + digest
        check_signer(sdk37, digest)
        check_signer(sdk37 + '\n' + sdk37.replace('V2', 'V3'), digest)
        for invalid in (sdk37 + '\n' + cert.replace(digest, 'b' * 64),
                        'V2 Signer: certificate DN: CN=Android Debug\n' + sdk37,
                        '', cert.replace(digest, 'b' * 64), 'CN=Android Debug\n' + cert):
            with self.assertRaises(SystemExit):
                check_signer(invalid, digest)

    def test_unique_cases(self):
        self.assertEqual(len(set(dict(CASES))), 27)
        names = [name for name, _ in matrix(RULES)]
        self.assertEqual(len(names), 768)
        self.assertEqual(len(set(names)), len(names))


if __name__ == '__main__':
    unittest.main()
