import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { PGlite } = await import(
  process.env.PGLITE_MODULE || '@electric-sql/pglite'
);
const db = new PGlite();
const a = '00000000-0000-4000-8000-000000000001',
  b = '00000000-0000-4000-8000-000000000002';
const run = (s) => db.exec(s);
try {
  await run(`create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('app.actor',true)::uuid$$;
grant usage on schema auth to authenticated;
create table profiles(id uuid primary key);
insert into profiles values ('${a}'),('${b}');
create table long_term_goals(id uuid primary key,user_id uuid,category text,parent_goal_id uuid);
create table study_plan_tasks(id uuid primary key,user_id uuid,goal_id uuid,recurrence_rule text,updated_at timestamptz);
insert into study_plan_tasks values ('${a}','${a}',null,'legacy',now());
grant select,update,insert on long_term_goals,study_plan_tasks to authenticated;`);
  for (let i = 0; i < 2; i++)
    for (const file of [
      '20261221000600_project_horizon_schema',
      '20261221000700_horizon_links',
    ])
      await run(readFileSync('supabase/migrations/' + file + '.sql', 'utf8'));
  assert.equal(
    (await db.query('select recurrence_rule from study_plan_tasks')).rows[0]
      .recurrence_rule,
    'legacy',
  );
  await run(`set role authenticated;set app.actor='${a}';
insert into horizon_tasks(id,user_id,title,start_date,end_date) values ('task','${a}','Test','2028-01-01','2028-12-31');
insert into long_term_goals values ('${a}','${a}','study',null);
update study_plan_tasks set recurrence_rule='hz1:{}',goal_id='${a}';`);
  await assert.rejects(
    run("update study_plan_tasks set recurrence_rule='legacy'"),
    /Schedule changed/,
  );
  await run(`set app.actor='${b}'`);
  assert.equal((await db.query('select * from horizon_tasks')).rows.length, 0);
  await assert.rejects(
    run(
      `insert into horizon_focus_blocks(id,user_id,task_id,title,block_date,duration_minutes) values ('x','${b}','task','test','2028-01-01',30)`,
    ),
    /Plan link unavailable/,
  );
  await assert.rejects(
    run(`insert into long_term_goals values ('${b}','${b}','study','${a}')`),
    /Plan link unavailable/,
  );
  console.log(
    'PASS migrations repeated, legacy preservation, owner RLS, cross-owner links, stale schedules',
  );
} finally {
  await db.close();
}
