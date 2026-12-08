const fs = require("node:fs");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidManifest,
  withGradleProperties,
  withDangerousMod,
} = require("@expo/config-plugins");

const SERVICE_NAME =
  "expo.modules.digitalwellbeing.FocusRestrictionAccessibilityService";
const BOOT_RECEIVER_NAME =
  "expo.modules.digitalwellbeing.FocusBootReceiver";

function withDigitalWellbeing(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    const application =
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const queries = manifest.manifest.queries ?? [];
    const permissions = manifest.manifest["uses-permission"] ?? [];

    const hasLauncherQuery = queries.some((query) =>
      (query.intent ?? []).some(
        (intent) =>
          (intent.action ?? []).some(
            (action) =>
              action.$["android:name"] === "android.intent.action.MAIN",
          ) &&
          (intent.category ?? []).some(
            (category) =>
              category.$["android:name"] === "android.intent.category.LAUNCHER",
          ),
      ),
    );

    if (!hasLauncherQuery) {
      manifest.manifest.queries = [
        ...queries,
        {
          intent: [
            {
              action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
              category: [
                { $: { "android:name": "android.intent.category.LAUNCHER" } },
              ],
            },
          ],
        },
      ];
    }

    for (const permName of [
      "android.permission.PACKAGE_USAGE_STATS",
      "android.permission.RECEIVE_BOOT_COMPLETED",
    ]) {
      const currentPerms = manifest.manifest["uses-permission"] ?? [];
      if (!currentPerms.some((p) => p.$["android:name"] === permName)) {
        manifest.manifest["uses-permission"] = [
          ...currentPerms,
          { $: { "android:name": permName } },
        ];
      }
    }

    const receivers = application.receiver ?? [];
    if (!receivers.some((r) => r.$["android:name"] === BOOT_RECEIVER_NAME)) {
      application.receiver = [
        ...receivers,
        {
          $: {
            "android:name": BOOT_RECEIVER_NAME,
            "android:exported": "false",
          },
          "intent-filter": [
            {
              action: [
                { $: { "android:name": "android.intent.action.BOOT_COMPLETED" } },
                { $: { "android:name": "android.intent.action.MY_PACKAGE_REPLACED" } },
                { $: { "android:name": "android.intent.action.TIMEZONE_CHANGED" } },
                { $: { "android:name": "android.intent.action.TIME_SET" } },
              ],
            },
          ],
        },
      ];
    }

    const services = application.service ?? [];
    if (
      !services.some((service) => service.$["android:name"] === SERVICE_NAME)
    ) {
      application.service = [
        ...services,
        {
          $: {
            "android:name": SERVICE_NAME,
            "android:label": "@string/digital_wellbeing_accessibility_label",
            "android:permission":
              "android.permission.BIND_ACCESSIBILITY_SERVICE",
            "android:exported": "true",
          },
          "intent-filter": [
            {
              action: [
                {
                  $: {
                    "android:name":
                      "android.accessibilityservice.AccessibilityService",
                  },
                },
              ],
            },
          ],
          "meta-data": [
            {
              $: {
                "android:name": "android.accessibilityservice",
                "android:resource":
                  "@xml/digital_wellbeing_accessibility_service",
              },
            },
          ],
        },
      ];
    }

    return mod;
  });

  config = withGradleProperties(config, (mod) => {
    const setProp = (key, value) => {
      const existing = mod.modResults.find(
        (item) => item.type === "property" && item.key === key,
      );
      if (existing) {
        existing.value = value;
      } else {
        mod.modResults.push({ type: "property", key, value });
      }
    };

    setProp("android.enableShrinkResourcesInReleaseBuilds", "true");
    setProp("expo.useLegacyPackaging", "true");
    setProp("expo.gif.enabled", "false");
    setProp("expo.webp.enabled", "false");

    const architectures = process.env.EXPO_ANDROID_ARCHS?.split(",")
      .map((architecture) => architecture.trim())
      .filter(Boolean);
    if (architectures?.length) {
      setProp("reactNativeArchitectures", architectures.join(","));
    }
    return mod;
  });

  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const resourcesDirectory = path.join(
        mod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
      );
      const xmlDirectory = path.join(resourcesDirectory, "xml");
      const valuesDirectory = path.join(resourcesDirectory, "values");
      fs.mkdirSync(xmlDirectory, { recursive: true });
      fs.mkdirSync(valuesDirectory, { recursive: true });

      fs.writeFileSync(
        path.join(xmlDirectory, "digital_wellbeing_accessibility_service.xml"),
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"\n' +
          '    android:accessibilityEventTypes="typeWindowStateChanged"\n' +
          '    android:accessibilityFeedbackType="feedbackGeneric"\n' +
          '    android:notificationTimeout="100"\n' +
          '    android:canRetrieveWindowContent="false"\n' +
          '    android:description="@string/digital_wellbeing_accessibility_description" />\n',
      );

      const stringsPath = path.join(
        valuesDirectory,
        "digital_wellbeing_strings.xml",
      );
      fs.writeFileSync(
        stringsPath,
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          "<resources>\n" +
          '    <string name="digital_wellbeing_accessibility_label">Focus app restrictions</string>\n' +
          '    <string name="digital_wellbeing_accessibility_description">Redirects away from apps you selected while your focus restrictions are active. It reads only the foreground app package name and does not retrieve screen content.</string>\n' +
          "</resources>\n",
      );

      return mod;
    },
  ]);
}

module.exports = withDigitalWellbeing;
