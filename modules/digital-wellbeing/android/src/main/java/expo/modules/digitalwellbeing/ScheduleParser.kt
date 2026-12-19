package expo.modules.digitalwellbeing

import org.json.JSONArray

internal object ScheduleParser {
  fun parseSchedules(raw: String?): List<ParsedSchedule> {
    val array = try {
      JSONArray(raw ?: "[]")
    } catch (_: Exception) {
      return emptyList()
    }
    return (0 until array.length()).mapNotNull { idx ->
      val obj = array.optJSONObject(idx) ?: return@mapNotNull null
      val startMinutes = parseMinutes(obj.optString("start_time")) ?: return@mapNotNull null
      val endMinutes = parseMinutes(obj.optString("end_time")) ?: return@mapNotNull null
      val daysArr = obj.optJSONArray("days") ?: return@mapNotNull null
      val activeDays = (0 until daysArr.length()).mapNotNull { dIdx ->
        val day = daysArr.optInt(dIdx, -1)
        if (day in 0..6) (day + 6) % 7 else null
      }.toSet()
      val packagesArr = obj.optJSONArray("package_names")
      val packages = if (packagesArr != null) {
        (0 until packagesArr.length()).mapNotNull { pIdx ->
          packagesArr.optString(pIdx).takeIf { it.isNotBlank() }
        }.toSet()
      } else {
        emptySet()
      }
      ParsedSchedule(
        name = obj.optString("name", "Focus Schedule").ifBlank { "Focus Schedule" },
        enabled = obj.optBoolean("enabled", false),
        startMinutes = startMinutes,
        endMinutes = endMinutes,
        activeDays = activeDays,
        packages = packages,
        timezone = obj.optString("timezone", "")
      )
    }
  }

  private fun parseMinutes(value: String): Int? {
    val parts = value.split(":")
    if (parts.size != 2) return null
    val hours = parts[0].toIntOrNull() ?: return null
    val minutes = parts[1].toIntOrNull() ?: return null
    if (hours !in 0..23 || minutes !in 0..59) return null
    return hours * 60 + minutes
  }

}
