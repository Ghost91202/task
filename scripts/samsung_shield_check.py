#!/usr/bin/env python3
"""Guided physical-device acceptance run for 7ask. Never changes device permissions."""
import csv
import datetime
import os
from pathlib import Path
import shutil
import subprocess
import sys
import argparse
import hashlib
import tempfile
from checkStandardApk import check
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

RULES = {
    "manual": "manual block",
    "timer": "independent timer without study",
    "study": "strict study",
    "schedule": "active schedule",
    "daily": "exhausted per-app daily limit",
    "shared": "exhausted shared daily budget",
    "hourly": "exhausted shared hourly budget",
    "opens": "exceeded opening limit",
}
ROUTES = {
    "Home": "home icon",
    "Recents": "Recents quick switch",
    "Edge": "Samsung Edge panel",
    "Search": "Finder result",
    "Link": "benign app link",
    "Notification": "test notification",
    "Share": "share chooser without sending",
    "Shortcut": "launcher long-press shortcut",
}
WINDOWS = {
    "Full": "full screen",
    "Split first": "target first, then allowed pane",
    "Split second": "allowed pane first, then target",
    "Both blocked": "two restricted panes, then swap sides",
    "Exception": "a restricted pane beside a temporarily exempt pane",
    "Pair": "saved split pair restored from Recents",
    "Float front": "floating target above allowed app",
    "Float behind": "allowed floating window above target",
    "Bubble": "minimized pop-up reopened from its bubble",
    "PiP": "PiP started before the rule, then expanded",
    "Rotate": "split view rotated and resized",
    "Return": "close allowed pane while leaving target open",
}


def matrix(rules):
    for key in rules:
        for route, launch in ROUTES.items():
            for mode, layout in WINDOWS.items():
                yield (f"{key}/{route}/{mode}",
                       f"Use only {RULES[key]}. Test {launch} with {layout}. "
                       "Fail if restricted content is usable or keeps playing, or allowed input is blocked. "
                       "Skip unavailable combinations.")


def run(*args):
    return subprocess.check_output([ADB, *args], text=True, timeout=45).strip()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--window-qa", type=Path, help="Compare installed optional-window QA build with this local APK")
    parser.add_argument("--preflight", action="store_true")
    parser.add_argument("--build-install", action="store_true")
    parser.add_argument("--production-sha256", help="Expected production signing certificate digest")
    parser.add_argument("--matrix", choices=["all", *RULES])
    parser.add_argument("--list", action="store_true")
    args = parser.parse_args()
    if args.window_qa and (args.production_sha256 or args.build_install):
        parser.error("Window QA is separate from production signing and standard build installation.")
    cases = list(matrix(RULES if args.matrix == "all" else [args.matrix])) if args.matrix else CASES
    if args.list:
        for name, prompt in cases:
            print(name, prompt, sep=" — ")
        return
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
    if args.preflight:
        return
    tools = SDK / "build-tools/37.0.0"
    expected = None
    if args.window_qa:
        from checkWindowApk import check as check_window
        check_window(args.window_qa,tools)
        expected=hashlib.sha256(args.window_qa.read_bytes()).hexdigest()
        if int(phone("shell","getprop","ro.build.version.sdk")) < 34:
            sys.exit("Window QA needs Android 14 or later.")
    if args.build_install:
        env = dict(os.environ, ANDROID_HOME=str(SDK), SEVENASK_SHIELD='standard', EXPO_NO_TELEMETRY='1')
        env.setdefault('JAVA_HOME', '/Applications/Android Studio.app/Contents/jbr/Contents/Home')
        subprocess.run(['./gradlew', ':app:assembleRelease'], cwd=ROOT / 'android', env=env, check=True)
        apk = ROOT / 'android/app/build/outputs/apk/release/app-release.apk'
        check(apk, tools, args.production_sha256)
        expected = hashlib.sha256(apk.read_bytes()).hexdigest()
        print('Local release-mode APK. Existing data will be retained. No uninstall or downgrade.')
        if 'Success' not in phone('install', '-r', str(apk)):
            sys.exit('Install failed. Check signing compatibility. No data was cleared.')
    info = phone('shell', 'dumpsys', 'package', PACKAGE)
    if 'versionCode=' not in info:
        sys.exit('7ask is missing. Use --build-install for a local device build.')
    print('Installed version:', re.search(r'versionCode=(\d+)',info).group(1))
    paths = phone("shell", "pm", "path", PACKAGE).splitlines()
    if len(paths) != 1 or not paths[0].startswith("package:"):
        sys.exit("This runner requires a single APK. Split installs need separate validation.")
    with tempfile.TemporaryDirectory() as tmp:
        installed = Path(tmp) / "installed.apk"
        phone("pull", paths[0][8:], str(installed))
        if args.window_qa:
            check_window(installed,tools)
        else:
            check(installed, tools, args.production_sha256)
        digest = hashlib.sha256(installed.read_bytes()).hexdigest()
        if expected and digest != expected:
            sys.exit("Installed APK differs from the local build.")
    path = Path.cwd() / ('samsung-results-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S') + '.csv')
    print('Use only non-sensitive test content. No screenshots or screen text are collected.')
    print('Record a bypass as fail. Skip unsupported modes. Stop on any payment or emergency interference.')
    print('Saving observations to', path)
    with path.open('x', newline='') as out:
        writer = csv.writer(out)
        writer.writerow(['model','scenario','observed_result','service_running_at_entry','apk_sha256','signer_pinned'])
        model = prop('model')
        for name, prompt in cases:
            running = 'SmartShieldService' in phone('shell', 'dumpsys', 'activity', 'services', PACKAGE)
            print(name, prompt, sep=' — ')
            answer = ''
            while answer not in ('pass','fail','skip','stop'):
                answer = input('pass / fail / skip / stop > ').lower().strip()
            writer.writerow([model,name,answer,running,digest,bool(args.production_sha256)])
            out.flush()
            if answer == 'stop' or (answer == 'fail' and name in ('Safety', 'Emergency stop', 'Notification stop', 'Permission loss')):
                sys.exit('Run stopped. Review the recorded safety result before continuing.')
    with path.open() as saved:
        results = list(csv.DictReader(saved))
    passed = sum(row["observed_result"] == "pass" for row in results)
    print(f"{passed}/{len(cases)} passed. Restore test settings and remove temporary rules.")
    if passed != len(cases):
        sys.exit("Incomplete or failed physical run.")

if __name__ == '__main__':
    main()
