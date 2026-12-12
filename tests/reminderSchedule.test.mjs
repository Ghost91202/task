import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { getNextReminderOccurrence, adjustForQuietHours } =
  await import("../utils/reminderSchedule.ts");

test("reminder recurrence advances daily, weekly and weekday schedules", () => {
  const friday = new Date("2026-12-11T09:00:00");
  assert.equal(getNextReminderOccurrence(friday, "DAILY").getDate(), 12);
  assert.equal(getNextReminderOccurrence(friday, "WEEKLY").getDate(), 18);
  assert.equal(getNextReminderOccurrence(friday, "WEEKDAYS").getDay(), 1);
  assert.equal(getNextReminderOccurrence(friday, "ONCE"), null);
});

test("quiet hours move overnight reminder time to the configured end", () => {
  const fridayNight = new Date("2026-12-11T23:30:00");
  const adjusted = adjustForQuietHours(fridayNight, true, "22:00", "07:00");
  assert.equal(adjusted.getHours(), 7);
  assert.equal(adjusted.getDate(), 12);
});
