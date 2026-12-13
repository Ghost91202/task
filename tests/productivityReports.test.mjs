import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProductivityReport,
  getLevelProgress,
  getReportStart,
} from "../utils/productivityReports.ts";
import { calculateElapsedSeconds } from "../utils/timeUtils.ts";
import { buildReminderSchedule } from "../utils/reminderSchedule.ts";
import {
  getUsageLimitStatus,
  isRestrictionActiveAt,
} from "../utils/digitalWellbeing.ts";

const now = new Date("2025-01-08T12:00:00.000Z");

function session(id, start, status, seconds, subject = null, type = "focus") {
  return {
    id,
    start_time: start,
    status,
    duration_seconds: seconds,
    subject_id: subject,
    session_type: type,
  };
}

test("report start includes the current date and spans the selected number of calendar days", () => {
  const start = getReportStart(7, now);
  assert.deepEqual(
    [
      start.getUTCFullYear(),
      start.getUTCMonth(),
      start.getUTCDate(),
      start.getUTCHours(),
    ],
    [2025, 0, 2, 0],
  );
  assert.equal(getReportStart("all", now), null);
});

test("report aggregates only in-range completed focus sessions and excludes breaks", () => {
  const sessions = [
    session("recent", "2025-01-08T10:00:00.000Z", "completed", 900, "math"),
    session("edge", "2025-01-02T01:00:00.000Z", "completed", 1800, "math"),
    session("old", "2025-01-01T10:00:00.000Z", "completed", 3600),
    session("cancelled", "2025-01-07T10:00:00.000Z", "cancelled", 300),
    session(
      "break",
      "2025-01-07T11:00:00.000Z",
      "completed",
      600,
      null,
      "break",
    ),
    session("active", "2025-01-07T12:00:00.000Z", "active", 1200),
  ];
  const dailyStats = [
    { stat_date: "2025-01-03", total_seconds: 900, goal_achieved: true },
    { stat_date: "2025-01-04", total_seconds: 0, goal_achieved: false },
  ];
  const subjects = [{ id: "math", name: "Math" }];

  const report = buildProductivityReport(
    sessions,
    dailyStats,
    subjects,
    2,
    7,
    now,
  );

  assert.equal(report.focusSeconds, 2700);
  assert.equal(report.completedSessions, 2);
  assert.equal(report.terminalSessions, 3);
  assert.equal(report.completionRate, 67);
  assert.equal(report.activeDays, 2);
  assert.equal(report.consistencyPercent, 29);
  assert.equal(report.goalDays, 2);
  assert.equal(report.achievedGoalDays, 1);
  assert.equal(report.goalCompletionRate, 50);
  assert.equal(report.interruptionCount, 2);
  assert.deepEqual(report.subjectSeconds, [
    { id: "math", name: "Math", seconds: 2700, sessions: 2 },
  ]);
  assert.deepEqual(
    report.durationBuckets.map(({ count }) => count),
    [0, 1, 1, 0],
  );
});

test("all-time report returns an empty, non-misleading baseline without records", () => {
  const report = buildProductivityReport([], [], [], -3, "all", now);

  assert.equal(report.rangeDays, null);
  assert.equal(report.consistencyPercent, 0);
  assert.equal(report.completionRate, null);
  assert.equal(report.goalCompletionRate, null);
  assert.equal(report.interruptionCount, 0);
});

test("level progression handles boundaries and negative XP safely", () => {
  assert.deepEqual(getLevelProgress(0), {
    level: 1,
    currentLevelXp: 0,
    xpToNextLevel: 500,
    progress: 0,
  });
  assert.deepEqual(getLevelProgress(500), {
    level: 2,
    currentLevelXp: 0,
    xpToNextLevel: 500,
    progress: 0,
  });
  assert.deepEqual(getLevelProgress(725), {
    level: 2,
    currentLevelXp: 225,
    xpToNextLevel: 275,
    progress: 0.45,
  });
  assert.equal(getLevelProgress(-1).level, 1);
});

test("timer duration math handles pause/resume accumulation and clock rollback", () => {
  const firstRun = calculateElapsedSeconds(10_000, 42_500);
  const secondRun = calculateElapsedSeconds(60_000, 85_250);

  assert.equal(firstRun + secondRun, 57);
  assert.equal(calculateElapsedSeconds(90_000, 89_000), 0);
});

test("planner reminders schedule the due alert and a pre-deadline warning without duplicates", () => {
  const dueAt = new Date(Date.now() + 48 * 60 * 60 * 1000 + 60 * 60 * 1000);
  const schedule = buildReminderSchedule(dueAt);

  assert.equal(schedule.length, 2);
  assert.deepEqual(
    schedule.map((item) => item.label),
    ["1-day reminder", "due date"],
  );
  assert.equal(
    schedule[0].date.getTime(),
    dueAt.getTime() - 24 * 60 * 60 * 1000,
  );
  assert.equal(schedule[1].date.getTime(), dueAt.getTime());
});

test("restriction schedules activate only during configured windows and usage limits warn appropriately", () => {
  const schedule = {
    id: "study-block",
    user_id: "user-1",
    name: "Study window",
    start_time: "09:00",
    end_time: "12:00",
    days: [1, 2, 3, 4, 5],
    package_names: ["com.instagram.android"],
    enabled: true,
    timezone: "UTC",
    created_at: "2025-01-01T00:00:00.000Z",
    updated_at: "2025-01-01T00:00:00.000Z",
  };

  assert.equal(
    isRestrictionActiveAt(schedule, new Date("2025-01-06T10:00:00.000Z")),
    true,
  );
  assert.equal(
    isRestrictionActiveAt(schedule, new Date("2025-01-06T12:30:00.000Z")),
    false,
  );
  assert.equal(
    isRestrictionActiveAt(
      schedule,
      new Date("2025-01-06T10:00:00.000Z"),
      "com.youtube.android",
    ),
    false,
  );

  assert.deepEqual(getUsageLimitStatus(180, 120), {
    remainingMinutes: 60,
    percentUsed: 67,
    warning: true,
    reached: false,
  });
  assert.deepEqual(getUsageLimitStatus(90, 90), {
    remainingMinutes: 0,
    percentUsed: 100,
    warning: true,
    reached: true,
  });
});

test("overnight restriction schedules roll across midnight and disabled rules stay inactive", () => {
  const overnight = {
    id: "overnight-block",
    user_id: "user-1",
    name: "Overnight Focus",
    start_time: "22:00",
    end_time: "02:00",
    days: [0, 1],
    package_names: ["com.instagram.android"],
    enabled: true,
    timezone: "UTC",
    created_at: "2025-01-01T00:00:00.000Z",
    updated_at: "2025-01-01T00:00:00.000Z",
  };

  assert.equal(
    isRestrictionActiveAt(overnight, new Date("2025-01-05T23:30:00.000Z")),
    true,
  );
  assert.equal(
    isRestrictionActiveAt(overnight, new Date("2025-01-06T01:30:00.000Z")),
    true,
  );
  assert.equal(
    isRestrictionActiveAt(overnight, new Date("2025-01-06T10:30:00.000Z")),
    false,
  );
  assert.equal(
    isRestrictionActiveAt(
      { ...overnight, enabled: false },
      new Date("2025-01-05T23:30:00.000Z"),
    ),
    false,
  );
});
