const fs = require("node:fs");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require("@expo/config-plugins");

const SERVICE_NAME =
  "expo.modules.digitalwellbeing.FocusRestrictionAccessibilityService";

function withDigitalWellbeing(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    const application =
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const permissions = manifest.manifest["uses-permission"] ?? [];

    if (
      !permissions.some(
        (permission) =>
          permission.$["android:name"] ===
          "android.permission.PACKAGE_USAGE_STATS",
      )
    ) {
      manifest.manifest["uses-permission"] = [
        ...permissions,
        { $: { "android:name": "android.permission.PACKAGE_USAGE_STATS" } },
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
            "android:label": "@string/app_name",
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
          '    android:notificationTimeout="250"\n' +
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
          '    <string name="digital_wellbeing_accessibility_description">Redirects away from apps you selected while your focus restrictions are active. It reads only the foreground app package name and does not retrieve screen content.</string>\n' +
          "</resources>\n",
      );

      return mod;
    },
  ]);
}

module.exports = withDigitalWellbeing;
