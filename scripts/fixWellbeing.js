const fs = require('fs');
let p = 'repositories/wellbeingRepository.ts';
let code = fs.readFileSync(p, 'utf8');

code = code.replace(
  'app.daily_limit_minutes,\n\t\t\t\tapp.temporary_until,',
  '(app.daily_limit_minutes ?? null),\n\t\t\t\t(app.temporary_until ?? null),'
);

code = code.replace(
  'schedule.timezone,\n\t\t\t\tschedule.created_at,',
  '(schedule.timezone ?? "UTC"),\n\t\t\t\tschedule.created_at,'
);

fs.writeFileSync(p, code, 'utf8');
console.log('Fixed wellbeingRepository.ts SQLite values');
