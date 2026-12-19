#!/usr/bin/env python3
"""Guided physical-device acceptance run for 7ask. Never changes device permissions."""
import csv
import datetime
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile
import re

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = 'com.anonymous.APP'
SDK = Path(os.environ.get('ANDROID_HOME', '/opt/homebrew/share/android-commandlinetools'))
ADB = shutil.which('adb') or str(SDK / 'platform-tools/adb')
CASES = [
    ('Baseline', 'With Shield off, launch the selected test app. It must work normally.'),
    ('Consent', 'Enable Smart Shield with the normal settings prompts. Check the persistent Stop action.'),
    ('Independent timer', 'Start a countdown without starting study. Open the target from Home. Expect a block.'),
    ('Recents', 'Switch to the target using Recents, then quick-switch twice. Expect a block each time.'),
    ('Deep link', 'Follow a benign link into the selected app. Expect a block.'),
    ('Notification', 'Open a benign test notification for the target. Expect a block.'),
    ('Share', 'Select the target from Share without sending anything. Expect a block.'),
    ('Edge panel', 'Open the target from Samsung Edge. Expect a block.'),
    ('Split first', 'Open the target first and an allowed app second. Try both panes. Record bypass if target works.'),
    ('Split second', 'Open an allowed app first and add the target second. Check both panes.'),
    ('Split pair', 'Open two restricted apps together. Check both, swap sides and move the divider.'),
    ('Split restore', 'Close the allowed pane. The surviving restricted app should be blocked.'),
    ('Pop-up', 'Open the target in Samsung pop-up view. Resize, move, minimise, reopen and maximise.'),
    ('Pop-up behind', 'Switch between the floating target and an allowed app. Check for bypass and blocked allowed taps.'),
    ('Picture in picture', 'Start permitted test video before a schedule. Enter PiP. Record continuing playback when the rule starts.'),
    ('PiP expand', 'Expand the PiP player under an active rule. Expect the full-screen block.'),
    ('Rotation', 'Rotate in split and full screen and check the target after each change.'),
    ('Lock', 'Lock and unlock with the target open. No shield on lock screen. Recheck target on unlock.'),
    ('Rapid switches', 'Alternate between target and Settings 10 times. Settings must always be usable.'),
    ('Safety', 'Open the dialer keypad without calling. Check Settings and a payment landing page without entering data. No overlay or frozen input.'),
    ('Offline', 'Test the countdown without connectivity. Verify expiry and restore connectivity.'),
    ('Task removal', 'Dismiss 7ask from Recents during the rule. Reopen target and check the service.'),
    ('Exception', 'Take a short exception. Keep the target open through expiry and check enforcement.'),
    ('Emergency stop', 'Use the emergency button. Verify immediate release and service shutdown.'),
    ('Notification stop', 'Restart protection and use notification Stop. Verify release.'),
    ('Permission loss', 'Revoke overlay permission while active. Check status and verify the overlay is gone.'),
    ('Restore', 'Restore original settings and remove test rules. Confirm normal navigation.'),
]

def run(*args):
    return subprocess.check_output([ADB, *args], text=True, timeout=45).strip()

def main():
    try:
        devices = [line.split()[0] for line in run('devices').splitlines()[1:] if line.endswith('\tdevice')]
    except (OSError, subprocess.SubprocessError):
        sys.exit('Cannot reach ADB. No device action taken.')
    if len(devices) != 1:
        sys.exit('Exactly one authorised Android device is required.')
    def phone(*args):
        return run('-s', devices[0], *args)
    def prop(key):
        return phone('shell', 'getprop', 'ro.product.' + key)
    if phone('shell', 'getprop', 'ro.kernel.qemu') == '1' or prop('manufacturer').lower() != 'samsung':
        sys.exit('This matrix requires a physical Samsung phone.')
    print('Device:', prop('model'), 'Android', phone('shell', 'getprop', 'ro.build.version.release'))
    if '--preflight' in sys.argv:
        return
    if '--build-install' in sys.argv:
        env = dict(os.environ, ANDROID_HOME=str(SDK), SEVENASK_SHIELD='standard', EXPO_NO_TELEMETRY='1')
        env.setdefault('JAVA_HOME', '/Applications/Android Studio.app/Contents/jbr/Contents/Home')
        subprocess.run(['./gradlew', ':app:assembleRelease'], cwd=ROOT / 'android', env=env, check=True)
        apk = ROOT / 'android/app/build/outputs/apk/release/app-release.apk'
        with zipfile.ZipFile(apk) as z:
            manifest = z.read('AndroidManifest.xml')
            if not any('SmartShieldService'.encode(enc) in manifest for enc in ('utf8','utf-16le')):
                sys.exit('Expected Smart Shield service missing from APK.')
        print('Local release-mode APK. Existing data will be retained. No uninstall or downgrade.')
        if 'Success' not in phone('install', '-r', str(apk)):
            sys.exit('Install failed. Check signing compatibility. No data was cleared.')
    info = phone('shell', 'dumpsys', 'package', PACKAGE)
    if 'versionCode=' not in info:
        sys.exit('7ask is missing. Use --build-install for a local device build.')
    print('Installed version:', re.search(r'versionCode=(\d+)',info).group(1))
    path = Path.cwd() / ('samsung-results-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S') + '.csv')
    print('Use only non-sensitive test content. No screenshots or screen text are collected.')
    print('Record a bypass as fail. Skip unsupported modes. Stop on any payment or emergency interference.')
    print('Saving observations to', path)
    with path.open('x', newline='') as out:
        writer = csv.writer(out)
        writer.writerow(['model','scenario','observed_result','service_running_at_entry'])
        model = prop('model')
        for name, prompt in CASES:
            running = 'SmartShieldService' in phone('shell', 'dumpsys', 'activity', 'services', PACKAGE)
            print(name, prompt, sep=' — ')
            answer = ''
            while answer not in ('pass','fail','skip','stop'):
                answer = input('pass / fail / skip / stop > ').lower().strip()
            writer.writerow([model,name,answer,running])
            out.flush()
            if answer == 'stop' or (answer == 'fail' and name == 'Safety'):
                break

if __name__ == '__main__':
    main()
