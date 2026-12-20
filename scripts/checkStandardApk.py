"""Check the packaged standard Android build. Requires Android SDK build-tools and JDK."""
import argparse
import hashlib
import os
import re
from pathlib import Path
import subprocess
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_shield(permissions, manifest):
    for permission in ("SYSTEM_ALERT_WINDOW", "PACKAGE_USAGE_STATS", "POST_NOTIFICATIONS",
                       "FOREGROUND_SERVICE", "FOREGROUND_SERVICE_SPECIAL_USE"):
        require(re.search(r"android\.permission\." + permission + r"\b", permissions),
                f"Missing Smart Shield permission: {permission}")
    services = re.findall(r"^      E: service\b.*?(?=^      E:|\Z)", manifest, re.M | re.S)
    matches = [s for s in services if '="expo.modules.digitalwellbeing.SmartShieldService"' in s]
    require(len(matches) == 1, "Expected one Smart Shield service")
    service = matches[0]
    require(re.search(r"android:exported[^=]*=\(type 0x12\)0x0\b", service), "Service must be private")
    require(re.search(r"android:foregroundServiceType[^=]*=\(type 0x11\)0x40000000\b", service),
            "Expected specialUse foreground service")
    require("android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" in service, "Missing special-use subtype")


def check_signer(certificates, expected):
    if expected is None:
        print("QA check only. Production signer has not been verified.")
        return
    digest = expected.replace(":", "").strip().lower()
    require(re.fullmatch("[0-9a-f]{64}", digest), "Invalid expected signing certificate SHA-256")
    require("android debug" not in certificates.lower(), "Debug signer rejected")
    signers = re.findall(r"^(?:Signer #\d+|V\d+(?:\.\d+)? Signer(?: #\d+)?:) certificate SHA-256 digest: ([a-fA-F0-9]{64})$", certificates, re.M)
    require({value.lower() for value in signers} == {digest}, "Unexpected APK signer")


def check(apk, tools, expected=None):
    def dump(*args):
        return subprocess.check_output([tools / "aapt", "dump", *args], text=True)

    permissions = dump("permissions", apk)
    manifest = dump("xmltree", apk, "AndroidManifest.xml")
    for forbidden in (
        "QUERY_ALL_PACKAGES", "BIND_ACCESSIBILITY_SERVICE",
        "FocusRestrictionAccessibilityService", "FocusBootReceiver",
        "android.accessibilityservice.AccessibilityService", "READ_EXTERNAL_STORAGE",
        "WRITE_EXTERNAL_STORAGE",
    ):
        require(forbidden not in permissions + manifest, f"Unexpected declaration: {forbidden}")
    check_shield(permissions, manifest)
    require('package="com.anonymous.APP"' in manifest, "Incorrect application ID")
    require(not re.search(r"android:debuggable[^=]*=\(type 0x12\)0xffffffff", manifest),
            "Debuggable APK rejected")
    require("android.intent.category.LAUNCHER" in manifest, "Missing launcher")
    for widget in ("QuickFocus", "TodaysPlan", "FocusProgress", "ExamCountdown",
                   "AvatarCompanion", "DigitalWellbeing"):
        component = widget + "WidgetProvider"
        require(component in manifest, f"Missing widget: {widget}")
        receiver = manifest.split(component, 1)[1].split("E: receiver", 1)[0]
        require("android.appwidget.provider" in receiver and "android:resource" in receiver,
                f"Missing AppWidgetManager provider metadata: {widget}")
    with ZipFile(apk) as archive:
        for name in archive.namelist():
            require("shield_service" not in name, "Advanced service resource included")
            if name.endswith(".dex"):
                data = archive.read(name)
                for cls in ("FocusRestrictionAccessibilityService", "FocusBootReceiver"):
                    descriptor = f"Lexpo/modules/digitalwellbeing/{cls};".encode()
                    require(descriptor not in data, f"Advanced class in {name}: {cls}")
    certificates = subprocess.check_output([tools / "apksigner", "verify", "--print-certs", apk], text=True)
    check_signer(certificates, expected)
    print(f"Standard build checks passed for {apk} ({apk.stat().st_size} bytes)")
    print("SHA256", hashlib.sha256(apk.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", type=Path, nargs="?",
                        default=Path("android/app/build/outputs/apk/release/app-release.apk"))
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    parser.add_argument("--tools", type=Path, default=Path(sdk) / "build-tools/37.0.0" if sdk else None)
    parser.add_argument("--production-sha256", help="Pin the expected release signing certificate")
    args = parser.parse_args()
    require(args.tools, "Set ANDROID_HOME or pass --tools path/to/build-tools/37.0.0")
    check(args.apk, args.tools, args.production_sha256)
