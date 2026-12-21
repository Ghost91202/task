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
const BOOT_RECEIVER_NAME = "expo.modules.digitalwellbeing.FocusBootReceiver";
const WIDGET_PROVIDERS = [
  {
    name: "expo.modules.digitalwellbeing.QuickFocusWidgetProvider",
    label: "@string/widget_quick_focus_label",
    resource: "@xml/widget_quick_focus_info",
  },
  {
    name: "expo.modules.digitalwellbeing.TodaysPlanWidgetProvider",
    label: "@string/widget_todays_plan_label",
    resource: "@xml/widget_todays_plan_info",
  },
  {
    name: "expo.modules.digitalwellbeing.FocusProgressWidgetProvider",
    label: "@string/widget_focus_progress_label",
    resource: "@xml/widget_focus_progress_info",
  },
  {
    name: "expo.modules.digitalwellbeing.ExamCountdownWidgetProvider",
    label: "@string/widget_exam_countdown_label",
    resource: "@xml/widget_exam_countdown_info",
  },
  {
    name: "expo.modules.digitalwellbeing.AvatarCompanionWidgetProvider",
    label: "@string/widget_avatar_companion_label",
    resource: "@xml/widget_avatar_companion_info",
  },
  {
    name: "expo.modules.digitalwellbeing.DigitalWellbeingWidgetProvider",
    label: "@string/widget_digital_wellbeing_label",
    resource: "@xml/widget_digital_wellbeing_info",
  },
];

function withDigitalWellbeing(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    const application =
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    application.$["android:allowBackup"] = "false";
    const queries = manifest.manifest.queries ?? [];
    const hasCategoryQuery = (categoryName) =>
      queries.some((query) =>
        (query.intent ?? []).some(
          (intent) =>
            (intent.action ?? []).some(
              (action) =>
                action.$["android:name"] === "android.intent.action.MAIN",
            ) &&
            (intent.category ?? []).some(
              (category) => category.$["android:name"] === categoryName,
            ),
        ),
      );

    const neededIntents = [];
    if (!hasCategoryQuery("android.intent.category.LAUNCHER")) {
      neededIntents.push({
        action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
        category: [
          { $: { "android:name": "android.intent.category.LAUNCHER" } },
        ],
      });
    }
    if (!hasCategoryQuery("android.intent.category.HOME")) {
      neededIntents.push({
        action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
        category: [{ $: { "android:name": "android.intent.category.HOME" } }],
      });
    }

    if (neededIntents.length > 0) {
      if (queries.length > 0) {
        queries[0].intent = [...(queries[0].intent ?? []), ...neededIntents];
        manifest.manifest.queries = queries;
      } else {
        manifest.manifest.queries = [{ intent: neededIntents }];
      }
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

    // Remove registrations left by older prebuilds. Only the advanced
    // library source set may contribute these components.
    application.receiver = (application.receiver ?? []).filter(
      (row) => row.$["android:name"] !== BOOT_RECEIVER_NAME,
    );
    application.service = (application.service ?? []).filter(
      (row) => row.$["android:name"] !== SERVICE_NAME,
    );

    for (const widget of WIDGET_PROVIDERS) {
      const currentReceivers = application.receiver ?? [];
      const existing = currentReceivers.find((r) => r.$["android:name"] === widget.name);
      if (existing) {
        // Repair earlier prebuilds without removing other receiver metadata.
        existing["meta-data"] = [
          ...(existing["meta-data"] ?? []).filter(
            (row) => !["android.appwidget", "android.appwidget.provider"].includes(row.$["android:name"]),
          ),
          { $: { "android:name": "android.appwidget.provider", "android:resource": widget.resource } },
        ];
      } else {
        application.receiver = [
          ...currentReceivers,
          {
            $: {
              "android:name": widget.name,
              "android:label": widget.label,
              "android:exported": "false",
            },
            "intent-filter": [
              {
                action: [
                  {
                    $: {
                      "android:name":
                        "android.appwidget.action.APPWIDGET_UPDATE",
                    },
                  },
                ],
              },
            ],
            "meta-data": [
              {
                $: {
                  "android:name": "android.appwidget.provider",
                  "android:resource": widget.resource,
                },
              },
            ],
          },
        ];
      }
    }

    const activities = application.activity ?? [];
    const mainActivity = activities.find((act) =>
      (act["intent-filter"] ?? []).some((filter) =>
        (filter.action ?? []).some(
          (a) => a.$["android:name"] === "android.intent.action.MAIN",
        ),
      ),
    );
    if (mainActivity) {
      const meta = mainActivity["meta-data"] ?? [];
      if (!meta.some((m) => m.$["android:name"] === "android.app.shortcuts")) {
        mainActivity["meta-data"] = [
          ...meta,
          {
            $: {
              "android:name": "android.app.shortcuts",
              "android:resource": "@xml/shortcuts",
            },
          },
        ];
      }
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
      const layoutDirectory = path.join(resourcesDirectory, "layout");
      fs.mkdirSync(xmlDirectory, { recursive: true });
      fs.mkdirSync(valuesDirectory, { recursive: true });
      fs.mkdirSync(layoutDirectory, { recursive: true });

      fs.rmSync(path.join(xmlDirectory, "digital_wellbeing_accessibility_service.xml"), { force: true });

      const stringsPath = path.join(
        valuesDirectory,
        "digital_wellbeing_strings.xml",
      );
      fs.writeFileSync(
        stringsPath,
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          "<resources>\n" +
          '    <string name="shortcut_start_focus">Start Focus</string>\n' +
          '    <string name="shortcut_quick_capture">Quick Capture</string>\n' +
          '    <string name="shortcut_add_task">Add Task</string>\n' +
          '    <string name="shortcut_open_planner">Open Planner</string>\n' +
          '    <string name="widget_quick_focus_label">7ask Quick Focus</string>\n' +
          '    <string name="widget_todays_plan_label">7ask Today’s Plan</string>\n' +
          '    <string name="widget_focus_progress_label">7ask Focus Progress</string>\n' +
          '    <string name="widget_exam_countdown_label">7ask Exam Countdown</string>\n' +
          '    <string name="widget_avatar_companion_label">7ask Companion</string>\n' +
          '    <string name="widget_digital_wellbeing_label">7ask Digital Wellbeing</string>\n' +
          "</resources>\n",
      );

      fs.writeFileSync(
        path.join(layoutDirectory, "sevenask_widget_card.xml"),
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"\n' +
          '    android:id="@+id/widget_root"\n' +
          '    android:layout_width="match_parent"\n' +
          '    android:layout_height="match_parent"\n' +
          '    android:orientation="vertical"\n' +
          '    android:gravity="center_vertical"\n' +
          '    android:padding="14dp"\n' +
          '    android:background="#14252D">\n' +
          "    <TextView\n" +
          '        android:id="@+id/widget_title"\n' +
          '        android:layout_width="wrap_content"\n' +
          '        android:layout_height="wrap_content"\n' +
          '        android:textColor="#65D6B0"\n' +
          '        android:textSize="11sp"\n' +
          '        android:textStyle="bold"\n' +
          '        android:letterSpacing="0.08" />\n' +
          "    <TextView\n" +
          '        android:id="@+id/widget_primary"\n' +
          '        android:layout_width="wrap_content"\n' +
          '        android:layout_height="wrap_content"\n' +
          '        android:layout_marginTop="4dp"\n' +
          '        android:textColor="#EDF5F3"\n' +
          '        android:textSize="17sp"\n' +
          '        android:textStyle="bold"\n' +
          '        android:maxLines="1"\n' +
          '        android:ellipsize="end" />\n' +
          "    <TextView\n" +
          '        android:id="@+id/widget_secondary"\n' +
          '        android:layout_width="wrap_content"\n' +
          '        android:layout_height="wrap_content"\n' +
          '        android:layout_marginTop="2dp"\n' +
          '        android:textColor="#A3B8B4"\n' +
          '        android:textSize="12sp"\n' +
          '        android:maxLines="2"\n' +
          '        android:ellipsize="end" />\n' +
          '    <ProgressBar android:id="@+id/widget_progress" style="?android:attr/progressBarStyleHorizontal" android:layout_width="match_parent" android:layout_height="8dp" android:visibility="gone" android:progressTint="#59B997" />\n' +
          "</LinearLayout>\n",
      );

      for (const infoName of [
        "widget_quick_focus_info.xml",
        "widget_todays_plan_info.xml",
        "widget_focus_progress_info.xml",
        "widget_exam_countdown_info.xml",
        "widget_avatar_companion_info.xml",
        "widget_digital_wellbeing_info.xml",
      ]) {
        fs.writeFileSync(
          path.join(xmlDirectory, infoName),
          '<?xml version="1.0" encoding="utf-8"?>\n' +
            '<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"\n' +
            '    android:minWidth="180dp"\n' +
            '    android:minHeight="60dp"\n' +
            '    android:updatePeriodMillis="1800000"\n' +
            '    android:initialLayout="@layout/sevenask_widget_card"\n' +
            '    android:resizeMode="horizontal|vertical"\n' +
            '    android:widgetCategory="home_screen" />\n',
        );
      }

      fs.writeFileSync(
        path.join(xmlDirectory, "shortcuts.xml"),
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">\n' +
          '  <shortcut android:shortcutId="start_focus" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/shortcut_start_focus">\n' +
          '    <intent android:action="android.intent.action.VIEW" android:data="focus://timer" />\n' +
          "  </shortcut>\n" +
          '  <shortcut android:shortcutId="quick_capture" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/shortcut_quick_capture">\n' +
          '    <intent android:action="android.intent.action.VIEW" android:data="focus://?capture=1" />\n' +
          "  </shortcut>\n" +
          '  <shortcut android:shortcutId="add_task" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/shortcut_add_task">\n' +
          '    <intent android:action="android.intent.action.VIEW" android:data="focus://planner/task-editor" />\n' +
          "  </shortcut>\n" +
          '  <shortcut android:shortcutId="open_planner" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/shortcut_open_planner">\n' +
          '    <intent android:action="android.intent.action.VIEW" android:data="focus://planner" />\n' +
          "  </shortcut>\n" +
          "</shortcuts>\n",
      );

      return mod;
    },
  ]);
}

module.exports = withDigitalWellbeing;
