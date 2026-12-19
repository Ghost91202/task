package expo.modules.digitalwellbeing

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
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

  private fun isDarkMode(context: Context): Boolean {
    val nightFlags = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    return nightFlags == Configuration.UI_MODE_NIGHT_YES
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
      ExamCountdownWidgetProvider::class.java,
      AvatarCompanionWidgetProvider::class.java,
      DigitalWellbeingWidgetProvider::class.java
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

    val dark = isDarkMode(context)
    val bgColor = if (dark) Color.parseColor("#14252D") else Color.parseColor("#FFFFFF")
    val accentColor = if (dark) Color.parseColor("#65D6B0") else Color.parseColor("#176B58")
    val textColor = if (dark) Color.parseColor("#EDF5F3") else Color.parseColor("#172B35")
    val subColor = if (dark) Color.parseColor("#A3B8B4") else Color.parseColor("#526660")

    val views = RemoteViews(context.packageName, layoutId)
    if (rootId != 0) {
      views.setInt(rootId, "setBackgroundColor", bgColor)
      views.setOnClickPendingIntent(rootId, launchIntent(context, deepLink, requestCode))
    }
    if (titleId != 0) {
      val glyph = when (requestCode) {
        101 -> android.R.drawable.ic_media_play
        102 -> android.R.drawable.ic_menu_agenda
        103 -> android.R.drawable.ic_menu_recent_history
        104 -> android.R.drawable.ic_menu_my_calendar
        105 -> android.R.drawable.btn_star_big_on
        else -> android.R.drawable.ic_lock_idle_lock
      }
      views.setTextViewCompoundDrawables(titleId, glyph, 0, 0, 0)
      views.setTextViewText(titleId, "  " + title)
      views.setTextColor(titleId, accentColor)
    }
    if (primaryId != 0) {
      views.setTextViewText(primaryId, primary)
      views.setTextColor(primaryId, textColor)
    }
    if (secondaryId != 0) {
      views.setTextViewText(secondaryId, secondary)
      views.setTextColor(secondaryId, subColor)
    }
    return views
  }
}

class QuickFocusWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val mins = snap.optInt("defaultFocusMinutes", 25).coerceAtLeast(1)
    val status = snap.optString("focusStatus", "idle")
    val primary = when (status) {
      "focusing" -> "Session active"
      "paused" -> "Session paused"
      "break" -> "On a break"
      else -> "$mins min session"
    }
    val secondary = when (status) {
      "focusing" -> "Tap to return to your timer"
      "paused" -> "Tap to resume your focus block"
      "break" -> "Tap to check remaining rest time"
      else -> "Tap to start distraction-free study"
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "QUICK FOCUS",
        primary,
        secondary,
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
    val openCount = snap.optInt("openTasksCount", 0).coerceAtLeast(0)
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
    val todayMins = snap.optInt("todayMinutes", 0).coerceAtLeast(0)
    val goalMins = snap.optInt("dailyGoalMinutes", 120).coerceAtLeast(1)
    val streak = snap.optInt("streakDays", 0).coerceAtLeast(0)
    val weeklyMins = snap.optInt("weeklyMinutes", 0).coerceAtLeast(0)
    val pct = ((todayMins * 100) / goalMins).coerceIn(0, 100)
    val secondary = buildString {
      append("$pct% of daily goal")
      if (streak > 0) append(" · ${streak}d streak")
      if (weeklyMins > 0) append(" · ${weeklyMins}m wk")
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "FOCUS PROGRESS",
        "$todayMins / $goalMins min",
        secondary,
        "focus://",
        103
      )
      val bar = context.resources.getIdentifier("widget_progress", "id", context.packageName)
      if (bar != 0) {
        views.setViewVisibility(bar, android.view.View.VISIBLE)
        views.setProgressBar(bar, 100, pct, false)
      }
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

class AvatarCompanionWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val avatarName = snap.optString("avatarName", "Zen").ifBlank { "Zen" }
    val avatarState = snap.optString("avatarState", "idle")
    val glyph = when (snap.optString("avatarId", "zen")) {
      "nova" -> "✦"
      "mochi" -> "◕"
      "atlas" -> "◈"
      "bloom" -> "✿"
      "pixel" -> "▪"
      else -> "🌿"
    }
    val message = snap.optString("avatarMessage", "").ifBlank {
      when (avatarState) {
        "focusing" -> "Quietly focusing with you."
        "break_time" -> "Take a calm break."
        "celebrating" -> "Nice work finishing that block!"
        "sleeping" -> "Resting for the night."
        else -> "Ready when you are."
      }
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "COMPANION · ${avatarName.uppercase()}",
        "$glyph $avatarName",
        message,
        "focus://timer",
        105
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}

class DigitalWellbeingWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    val snap = WidgetSnapshotStore.read(context)
    val screenMins = snap.optInt("screenTimeMinutes", -1)
    val shield = snap.optString("shieldStatus", "Standard focus").ifBlank { "Standard focus" }
    val primary = if (screenMins >= 0) "$screenMins min today" else shield
    val secondary = if (screenMins >= 0) {
      "$shield · Tap to manage wellbeing"
    } else {
      "Offline focus ready · Tap to open Wellbeing"
    }
    for (id in appWidgetIds) {
      val views = WidgetSnapshotStore.buildCardRemoteViews(
        context,
        "DIGITAL WELLBEING",
        primary,
        secondary,
        "focus://timer?view=wellbeing",
        106
      )
      appWidgetManager.updateAppWidget(id, views)
    }
  }
}
