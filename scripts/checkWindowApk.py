"""Check the explicit Window Shield QA variant without weakening the standard gate."""
import argparse
import hashlib
import os
import re
import subprocess
from pathlib import Path
from zipfile import ZipFile
from checkStandardApk import check_shield, require

def check_window_manifest(manifest, permissions):
    check_shield(permissions, manifest)
    require('package="com.anonymous.APP"' in manifest, 'Wrong application ID')
    require('android.intent.category.LAUNCHER' in manifest, 'No launcher')
    require(not re.search(r'android:debuggable[^=]*=\(type 0x12\)0xffffffff', manifest), 'Debuggable build')
    for name in ('QUERY_ALL_PACKAGES','FocusRestrictionAccessibilityService','FocusBootReceiver',
                 'READ_EXTERNAL_STORAGE','WRITE_EXTERNAL_STORAGE'):
        require(name not in manifest + permissions, 'Unexpected declaration ' + name)
    services = re.findall(r'^      E: service\b.*?(?=^      E:|\Z)',manifest,re.M | re.S)
    access = [s for s in services if 'android.permission.BIND_ACCESSIBILITY_SERVICE' in s
              or 'android.accessibilityservice.AccessibilityService' in s]
    require(len(access)==1,'Expected exactly one Accessibility service')
    for token in ('expo.modules.digitalwellbeing.WindowShieldService','android.permission.BIND_ACCESSIBILITY_SERVICE',
                  'android.accessibilityservice.AccessibilityService','android.accessibilityservice'):
        require(token in access[0], 'Missing ' + token)
    require(re.search(r'android:permission[^=]*="android.permission.BIND_ACCESSIBILITY_SERVICE"',access[0]),
            'Missing service permission')

def check_config(xml):
    require('invalid.no.shield.targets' in xml, 'Missing initial package filter')
    for attr in ('canPerformGestures','canTakeScreenshot','canRequestFilterKeyEvents','isAccessibilityTool'):
        require(not re.search(r'android:'+attr+r'[^=]*=\(type 0x12\)0xffffffff',xml), 'Unexpected '+attr)
    require(re.search(r'android:canRetrieveWindowContent[^=]*=\(type 0x12\)0xffffffff',xml),
            'Missing interactive window access')

def check(apk,tools):
    def dump(*args):
        return subprocess.check_output([tools/'aapt','dump',*args],text=True)
    manifest=dump('xmltree',apk,'AndroidManifest.xml')
    check_window_manifest(manifest,dump('permissions',apk))
    # Resolve the manifest's resource ID. Release shrinking renames XML paths.
    service=manifest.split('expo.modules.digitalwellbeing.WindowShieldService"',1)[1].split('      E: service',1)[0]
    ids=re.findall(r'android:resource[^=]*=@(0x[0-9a-f]+)',service)
    require(len(ids)==1,'Expected one service config reference')
    resources=subprocess.check_output([tools/'aapt','dump','--values','resources',apk],text=True)
    files=re.findall(r'^ +resource '+ids[0]+r' [^ ]+:xml/window_shield:[^\n]*\n +\(string[0-9]+\) "(res/[^"]+\.xml)"',resources,re.M)
    require(len(files)==1,'Expected one window config')
    with ZipFile(apk) as archive:
        require(files[0] in archive.namelist(),'Missing compiled config')
    check_config(dump('xmltree',apk,files[0]))
    certs=subprocess.check_output([tools/'apksigner','verify','--print-certs',apk],text=True)
    hashes=set(re.findall(r'certificate SHA-256 digest: ([0-9a-f]{64})',certs))
    require(hashes=={'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c'},'Wrong QA certificate')
    print('Window Shield QA only. Signature verified. APK SHA256',hashlib.sha256(apk.read_bytes()).hexdigest())

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('apk',type=Path)
    args=parser.parse_args()
    check(args.apk,Path(os.environ['ANDROID_HOME'])/'build-tools/37.0.0')
