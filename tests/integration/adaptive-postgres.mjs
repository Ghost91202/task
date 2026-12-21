// Run against disposable PostgreSQL WASM only. Set PGLITE_MODULE to an installed ESM entry if needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [admin,member,other,target]=[1,2,3,4].map(uuid);
const run=sql=>db.exec(sql);
const login=id=>run("set role authenticated; set app.actor='"+id+"'");
try {
await run(`create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('app.actor',true)::uuid$$;
grant usage on schema auth to authenticated;
create table profiles(id uuid primary key);
insert into profiles values ('${admin}'),('${member}'),('${other}');
create table focus_rooms(id uuid primary key,created_by uuid,is_active boolean,ends_at timestamptz,visibility text,max_participants int);
create table groups(id uuid primary key,owner_id uuid,is_private boolean);
create table focus_room_members(room_id uuid,user_id uuid,role text default 'participant',primary key(room_id,user_id));
create table group_members(group_id uuid,user_id uuid,role text default 'member',primary key(group_id,user_id));
create table user_blocks(blocker_id uuid,blocked_id uuid);
create function is_blocked_either(a uuid,b uuid) returns boolean language sql as $$select exists(select from public.user_blocks where (blocker_id,blocked_id) in ((a,b),(b,a)))$$;
insert into groups values ('${target}','${admin}',false);
insert into focus_rooms values ('${target}','${admin}',true,null,'public',4);
insert into focus_room_members values ('${target}','${admin}','host');`);
for(const file of ['20261221000100_project_adaptive_schema','20261221000200_project_adaptive_v2_roles','20261221000300_domain_access_control','20261221000400_adaptive_membership','20261221000500_adaptive_work_links'])
 await run(readFileSync('supabase/migrations/'+file+'.sql','utf8'));
await login(member);
await run(`insert into adaptive_projects(id,user_id,name) values ('work','${member}','Existing project');
insert into adaptive_work_tasks(id,user_id,project_id,title) values ('first','${member}','work','Review');
insert into adaptive_time_entries(id,user_id,project_id,work_task_id,task_title,started_at,ended_at,duration_minutes,source_session_id)
values ('log','${member}','work','first','Review',now()-interval '25 minutes',now(),25,'focus')`);
await login(other);
assert.equal((await db.query('select * from adaptive_work_tasks')).rows.length,0);
await assert.rejects(run(`insert into adaptive_work_tasks(id,user_id,project_id,title) values ('second','${other}','work','Different account')`),/Project unavailable/);
await login(member);
assert.equal((await db.query('select duration_minutes from adaptive_time_entries')).rows[0].duration_minutes,25);
console.log('work ownership checks passed');
for(const kind of ['room','group']){
 const table=kind==='room'?'focus_room_members':'group_members';
 await run(`reset role; insert into community_domain_policies(id,target_type,target_id,required_domain) values ('${kind}','${kind}','${target}','software_tech')`);
 const direct=`insert into ${table}(${kind}_id,user_id) values ('${target}','${member}')`;
 await assert.rejects(run(direct),/Approval required/);
 await login(member);
 const request=async()=> (await db.query(`select request_adaptive_access('${kind}','${target}') id`)).rows[0].id;
 const id=await request();
 assert.equal(await request(),id);
 const review=d=>run(`select review_adaptive_access('${id}','${d}')`);
 await assert.rejects(review('approved'),/Administrator/);
 await login(other);
 assert.equal((await db.query('select * from domain_join_requests')).rows.length,0);
 await assert.rejects(review('approved'),/Administrator/);
 await login(admin);
 await review('rejected');
 await login(member); assert.equal(await request(),id);
 await run(`reset role; insert into user_blocks values ('${admin}','${member}')`);
 await login(admin);await assert.rejects(review('approved'),/n available|navailable/);
 await run('reset role; delete from user_blocks');await login(admin);
 await review('approved');
 await assert.rejects(review('approved'),/Invalid review/);
 const count=async()=>{await run('reset role');return (await db.query(`select * from ${table} where user_id='${member}'`)).rows.length};
 assert.equal(await count(),1);
 await login(admin);await review('revoked');assert.equal(await count(),0);
 await assert.rejects(run(direct),/Approval required/);
 await run(`update community_domain_policies set required_domain='school_k12' where id='${kind}'`);
 await login(member);await request();await login(admin);await assert.rejects(review('approved'),/Verified eligibility/);
 assert.equal(await count(),0);
 console.log(kind,'authorization checks passed');
}
assert.equal((await db.query("select * from focus_room_members where role='host'")).rows.length,1);
} finally {await db.close()}
