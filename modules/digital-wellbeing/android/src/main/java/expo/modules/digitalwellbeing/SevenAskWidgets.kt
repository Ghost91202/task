package expo.modules.digitalwellbeing

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject

internal object WidgetSnapshotStore {
  fun read(context: Context): JSONObject {
    val prefs = context.getSharedPreferences("${context.packageName}.digital_wellbeing", Context.MODE_PRIVATE)
    val raw = prefs.getString("widget_snapshot_json", "{}") ?: "{}"
    return try {
      JSONObject(raw)
    } catch (_: Exception) {
      JSONObject()
    }
  }

  fun launchIntent(context: Context, uri: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun updateAllWidgets(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val providers = listOf(
      QuickFocusWidgetProvider::class.java,
      TodaysPlanWidgetProvider::class.java,
      FocusProgressWidgetProvider::class.java,
      ExamCountdownWidgetProvider::class.java
    )
    for (cls in providers) {
      val ids = manager.getAppWidgetIds(ComponentName(context, cls))
      if (ids.isNotEmpty()) {
        val intent = Intent(context, cls).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }
  }

  fun buildCardRemoteViews(
    context: Context,
    title: String,
    primary: String,
    secondary: String,
    deepLink: String,
    requestCode: Int
  ): RemoteViews {
    val layoutId = context.resources.getIdentifier("sevenask_widget_card", "layout", context.packageName)
    val titleId = context.resources.getIdentifier("widget_title", "id", context.packageName)
    val primaryId = context.resources.getIdentifier("widget_primary", "id", context.packageName)
    val secondaryId = context.resources.getIdentifier("widget_secondary", "id", context.packageName)
    val rootId = context.resources.getIdentifier("widget_root", "id", context.packageName)

    val views = RemoteViews(context.packageName, layoutId)
    if (titleId != 0) views.setTextViewText(titleId, title)
    if (primaryId != 0) views.setTextViewText(primaryId, primary)
    if (secondaryId != 0) views.setTextViewText(secondaryId, secondary)
    if (rootId != 0) views.setOnClickPendingIntent(rootId, launchIntent(context, deepLink, requestCode))
    return views
  }
}

class QuickFocusWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val mins = snap.optInt("defaultFocusMinutes", 25)
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "QUICK FOCUS",
        "$mins min session",
        "Tap to start distraction-free study",
        "focus://timer",
        101
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}

class TodaysPlanWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val hideDetails = snap.optBoolean("hidePrivateDetails", false)
    val openCount = snap.optInt("openTasksCount", 0)
    val topTask = if (hideDetails) {
      if (openCount > 0) "Open 7ask to view tasks" else "All clear"
    } else {
      snap.optString("nextTaskTitle", "").ifBlank { "No tasks scheduled" }
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "TODAY'S PLAN",
        "$openCount open ${if (openCount == 1) "task" else "tasks"}",
        topTask,
        "focus://planner",
        102
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}

class FocusProgressWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val todayMins = snap.optInt("todayMinutes", 0)
    val goalMins = snap.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val pct = ((todayMins * 100) / goalMins).coerceIn(0, 100)
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "FOCUS PROGRESS",
        "$todayMins / $goalMins min",
        "$pct% of daily target complete",
        "focus://",
        103
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}

class ExamCountdownWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val hideDetails = snap.optBoolean("hidePrivateDetails", false)
    val examTitle = snap.optString("nextExamTitle", "")
    val daysLeft = snap.optInt("nextExamDaysLeft", -1)
    val primary = if (examTitle.isBlank() || daysLeft < 0) {
      "No upcoming exams"
    } else if (daysLeft == 0) {
      "Exam today"
    } else {
      "In $daysLeft ${if (daysLeft == 1) "day" else "days"}"
    }
    val secondary = if (examTitle.isBlank()) {
      "Schedule an exam in Learn"
    } else if (hideDetails) {
      "Upcoming exam scheduled"
    } else {
      examTitle
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "EXAM COUNTDOWN",
        primary,
        secondary,
        "focus://learn/exams",
        104
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}
