"""Check the packaged standard Android build. Requires Android SDK build-tools and JDK."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check(apk, tools):
    def dump(*args):
        return subprocess.check_output([tools / "aapt", "dump", *args], text=True)

    permissions = dump("permissions", apk)
    manifest = dump("xmltree", apk, "AndroidManifest.xml")
    for forbidden in (
        "SYSTEM_ALERT_WINDOW", "QUERY_ALL_PACKAGES", "BIND_ACCESSIBILITY_SERVICE",
        "FocusRestrictionAccessibilityService", "FocusBootReceiver",
        "android.accessibilityservice.AccessibilityService", "READ_EXTERNAL_STORAGE",
        "WRITE_EXTERNAL_STORAGE",
    ):
        require(forbidden not in permissions + manifest, f"Unexpected declaration: {forbidden}")
    require("PACKAGE_USAGE_STATS" in permissions, "Missing optional usage stats declaration")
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
    subprocess.run([tools / "apksigner", "verify", "--verbose", apk], check=True)
    print(f"Standard build checks passed for {apk} ({apk.stat().st_size} bytes)")
    print("SHA256", hashlib.sha256(apk.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", type=Path, nargs="?",
                        default=Path("android/app/build/outputs/apk/release/app-release.apk"))
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    parser.add_argument("--tools", type=Path, default=Path(sdk) / "build-tools/37.0.0" if sdk else None)
    args = parser.parse_args()
    require(args.tools, "Set ANDROID_HOME or pass --tools path/to/build-tools/37.0.0")
    check(args.apk, args.tools)
