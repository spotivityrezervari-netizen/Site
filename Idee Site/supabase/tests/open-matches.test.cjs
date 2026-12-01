// Real PostgreSQL (PGlite), disposable state only. No hosted Auth or mail.
// 054: open matches, joins under a row lock, booking cascade, separate
// no-show bans (14 days, then permanent), contests, pardons and emails.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');

test('open matches (054)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=53).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  await pg.exec(`insert into auth.users(id,email,email_confirmed_at) values
   ('${uid(5)}','p5@example.test',now()),('${uid(6)}','p6@example.test',now()),('${uid(7)}','p7@example.test',now()),
   ('${uid(8)}','p8@example.test',now()),('${uid(9)}','unconfirmed@example.test',null);
   delete from public.clienti where user_id in ('${uid(1)}','${uid(2)}','${uid(5)}','${uid(6)}') or email in ('alice@example.test','bob@example.test');
   insert into public.clienti(nume,email,telefon,user_id) values('Alice Popescu','alice@example.test','111','${uid(1)}'),('Bob','bob@example.test','222','${uid(2)}'),
    ('Ion Ionescu','p5@example.test','555','${uid(5)}'),('Maria  Pop','p6@example.test','666','${uid(6)}');`);
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated',aal:'aal2'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const anon=async(sql,args=[])=>{await root('select 1');await pg.exec('set role anon');return pg.query(sql,args);};
  const service=async(sql,args=[])=>{await root('select 1');await pg.exec('set role service_role');return pg.query(sql,args);};
  const v=async(person,sql,args=[])=>(await as(person,sql,args)).rows[0].v;
  const code=async(promise,expected)=>{await assert.rejects(promise,error=>{assert.match(error.message,expected);return true;});};

  const before=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname not in ('notification_payload','claim_booking_notifications')")).rows[0].h;
  await root('select 1');await pg.exec(readFileSync(join(directory,'054_open_matches.sql'),'utf8'));
  await t.test('applies once, keeps other functions and cannot be re-run',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,54);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname not in ('notification_payload','claim_booking_notifications') and p.proname not like '%open_match%' and p.proname<>'notification_payload_v53'")).rows[0].h;
   assert.equal(after,before);
   await root('select 1');await assert.rejects(pg.exec(readFileSync(join(directory,'054_open_matches.sql'),'utf8')),/already applied/);
   await pg.exec('rollback');
  });

  const courts=Object.fromEntries((await root('select nume,id::text id from public.terenuri')).rows.map(r=>[r.nume,r.id]));
  const today=(await root("select ((now() at time zone 'Europe/Bucharest')::date)::text d")).rows[0].d;
  // Unique (day, hours) slots inside the 6-day booking window (12:00-22:00): days 1-5; day 6 is for the overlap test.
  let seq=54000,slot=0;
  const book=async({owner=1,court='Court A',hours,days}={})=>{
   const id=uid(seq++);
   if(days===undefined){const n=slot++;days=1+n%5;const h=12+2*Math.floor(n/5);if(h>20)throw new Error('Out of test slots');hours??=[`${String(h).padStart(2,'0')}:00`,`${String(h+1).padStart(2,'0')}:00`];}
   const day=(await root('select ($1::date+$2::integer)::text d',[today,days])).rows[0].d;
   await root('select spotivity_private.create_booking_group_internal($1,$2,$3::date,$4::text[],false,$5::uuid,$6,$7,$8)',
    [id,courts[court],day,hours,uid(owner),'Test Client',`owner${owner}@example.test`,'+40711111111']);
   return id;
  };
  const create=(person,booking,present=7,total=10,level='any',note=null)=>v(person,'select public.create_open_match($1,$2,$3,$4,$5) v',[booking,present,total,level,note]);
  const joinMatch=(person,id)=>v(person,'select public.join_open_match($1) v',[id]);
  const leave=(person,id)=>v(person,'select public.leave_open_match($1) v',[id]);
  const shift=(id,startOffset,hours=2)=>root(`update spotivity_private.open_matches set starts_at=now()+$2::interval,ends_at=now()+$2::interval+make_interval(hours=>$3) where id=$1`,[id,startOffset,hours]);
  const events=(id,kind)=>root('select e.*,o.status outbox_status from spotivity_private.open_match_events e join spotivity_private.notification_outbox o on o.event_key=e.id::text where e.match_id=$1 and e.event=$2 order by e.created_at',[id,kind]).then(r=>r.rows);
  const standing=person=>v(person,'select public.my_open_match_standing() v');
  // Bookings allow one active booking per sport and day per client: free them between scenarios.
  const cleanup=()=>root("update public.rezervari set stare='anulata' where stare='activa' and booking_group_id is not null");

  await t.test('only the owner of a future, active booking opens a match; anonymous visitors only read',async()=>{
   const booking=await book();
   await code(anon('select public.create_open_match($1,1,2)',[booking]),/permission denied/);
   await code(create(2,booking),/open_match_booking_unavailable/);
   await code(create(9,booking),/open_match_sign_in/);
   await code(create(1,booking,10,10),/open_match_invalid/);
   await code(create(1,booking,0,10),/open_match_invalid/);
   await code(create(1,booking,1,31),/open_match_invalid/);
   await code(create(1,booking,1,5,'expert'),/open_match_invalid/);
   const m=await create(1,booking,7,10,'intermediate','  Aduceți \u0007 tricou   alb  ');
   assert.equal(m.status,'open');assert.equal(m.spots_left,3);assert.equal(m.note,'Aduceți tricou alb');
   assert.equal(m.start_time,'12:00');assert.equal(m.end_time,'14:00');assert.equal(m.organizer_name,'Alice P.');
   assert.equal(Number(m.price_per_player),Number(m.total_price)/10);
   await code(create(1,booking),/open_match_exists/);
   const listed=(await anon('select public.list_open_matches() v')).rows[0].v;
   assert.equal(listed.length,1);assert.equal(listed[0].id,m.id);assert.equal(listed[0].is_organizer,false);
   assert.equal(JSON.stringify(listed).includes('alice@example.test'),false,'No email in the public list');
   assert.equal((await anon("select public.list_open_matches('Nicaieri') v")).rows[0].v.length,0);
   await code(anon('select public.join_open_match($1)',[m.id]),/permission denied/);
   await code(as(1,'select * from spotivity_private.open_matches'),/permission denied/);
   await root('update spotivity_private.open_matches set status=$2,cancelled_reason=$3,cancelled_at=now() where id=$1',[m.id,'cancelled','organizer']);
  });

  await t.test('organizers have at most 3 active matches',async()=>{
   await cleanup();
   const ids=[];for(let i=0;i<3;i++)ids.push((await create(1,await book())).id);
   await code(create(1,await book()),/open_match_limit/);
   for(const id of ids)await v(1,'select public.cancel_open_match($1) v',[id]);
  });

  await t.test('joining takes one place; the last place cannot be taken twice; full notifies the organizer once',async()=>{
   await cleanup();
   const m=await create(1,await book(),8,10);
   await code(joinMatch(1,m.id),/open_match_own/);
   await code(joinMatch(9,m.id),/open_match_sign_in/);
   assert.equal((await joinMatch(5,m.id)).spots_left,1);
   assert.equal((await joinMatch(5,m.id)).my_status,'joined','Repeated join is idempotent');
   const last=await joinMatch(6,m.id);assert.equal(last.spots_left,0);assert.equal(last.status,'full');
   await code(joinMatch(7,m.id),/open_match_full/);
   assert.equal((await events(m.id,'match_full')).length,1);
   assert.equal((await anon('select public.list_open_matches() v')).rows[0].v.some(x=>x.id===m.id),false,'Full matches leave the list');
   await code(v(1,'select public.update_open_match($1,9,10,$2,null) v',[m.id,'any']),/open_match_total_too_small/);
   assert.equal((await v(1,'select public.update_open_match($1,8,12,$2,$3) v',[m.id,'beginner','Nou'])).spots_left,2);
   const mine=await v(1,'select public.my_open_matches() v');
   assert.deepEqual(mine.organized.find(x=>x.id===m.id).players.map(p=>p.name),['Ion I.','Maria P.']);
   assert.equal((await v(5,'select public.my_open_matches() v')).joined[0].id,m.id);
   // Removal: no penalty, no re-join.
   await code(v(5,'select public.remove_open_match_player($1,$2) v',[m.id,uid(6)]),/open_match_not_found/);
   await v(1,'select public.remove_open_match_player($1,$2) v',[m.id,uid(6)]);
   assert.equal((await events(m.id,'player_removed')).length,1);
   await code(joinMatch(6,m.id),/open_match_removed/);
   assert.equal((await standing(6)).strikes,0);
   await v(1,'select public.cancel_open_match($1) v',[m.id]);
   assert.equal((await events(m.id,'match_cancelled')).length,1,'Only the joined player is told');
  });

  await t.test('a player cannot join two overlapping matches',async()=>{
   await cleanup();
   const day=6;
   const a=await create(1,await book({owner:1,court:'Court A',days:day,hours:['16:00','17:00']}),1,4);
   const b=await create(2,await book({owner:2,court:'Court B',days:day,hours:['17:00']}),1,4);
   await joinMatch(7,a.id);
   await code(joinMatch(7,b.id),/open_match_overlap/);
   await v(1,'select public.cancel_open_match($1) v',[a.id]);await v(2,'select public.cancel_open_match($1) v',[b.id]);
  });

  await t.test('leaving early is free; leaving under 2 hours before the start is a no-show',async()=>{
   await cleanup();
   const m=await create(1,await book(),1,6);
   await joinMatch(5,m.id);await joinMatch(7,m.id);
   const early=await leave(5,m.id);assert.equal(early.late_leave,false);
   assert.equal((await events(m.id,'player_left')).length,1);
   await joinMatch(5,m.id);
   await shift(m.id,'90 minutes');
   assert.equal((await v(7,'select public.get_open_match($1) v',[m.id])).leave_is_late,true);
   const late=await leave(7,m.id);assert.equal(late.late_leave,true);
   const s=await standing(7);assert.equal(s.strikes,1);assert.equal(s.no_shows[0].kind,'late_leave');
   assert.equal((await events(m.id,'no_show')).length,1);
   await code(joinMatch(7,m.id),/open_match_left_late/);
   await shift(m.id,'-10 minutes');
   await code(leave(5,m.id),/open_match_closed/);
   await code(joinMatch(6,m.id),/open_match_closed/);
   await root('delete from spotivity_private.open_match_no_shows where user_id=$1',[uid(7)]);
  });

  await t.test('cancelling any hour of the booking cancels the match and tells joined players',async()=>{
   await cleanup();
   const booking=await book();
   const m=await create(1,booking,1,4);
   await joinMatch(5,m.id);
   await root("update public.rezervari set stare='anulata' where id=(select id from public.rezervari where booking_group_id=$1 order by starts_at desc limit 1)",[booking]);
   const after=await v(5,'select public.get_open_match($1) v',[m.id]);
   assert.equal(after.status,'cancelled');
   assert.equal((await root('select cancelled_reason r from spotivity_private.open_matches where id=$1',[m.id])).rows[0].r,'booking_cancelled');
   assert.equal((await events(m.id,'match_cancelled')).length,1);
   const late=await leave(5,m.id);assert.equal(late.late_leave,false,'Leaving a cancelled match is never penalized');
  });

  await t.test('organizer marks no-shows only from the end until 48 hours later, and can retract',async()=>{
   await cleanup();
   const m=await create(1,await book(),1,5);
   await joinMatch(5,m.id);await joinMatch(6,m.id);
   const mark=(user,absent,person=1)=>v(person,'select public.set_open_match_no_show($1,$2,$3) v',[m.id,uid(user),absent]);
   await code(mark(5,true),/open_match_marking_closed/);
   await shift(m.id,'-3 hours',2);
   await code(mark(5,true,6),/open_match_not_found/);
   await code(mark(8,true),/open_match_not_joined/);
   await mark(5,true);await mark(5,true);
   assert.equal((await standing(5)).strikes,1);
   assert.equal((await events(m.id,'no_show')).length,1);
   const organized=(await v(1,'select public.my_open_matches() v')).organized.find(x=>x.id===m.id);
   assert.equal(organized.can_mark,true);assert.equal(organized.players.find(p=>p.name==='Ion I.').absent,true);
   await mark(5,false);
   assert.equal((await standing(5)).strikes,0);
   const claim=(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v);
   assert.equal(claim.some(job=>job.open_match.event==='no_show'&&job.recipient.email==='p5@example.test'),false,'A retracted mark is not emailed');
   await shift(m.id,'-60 hours',2);
   await code(mark(6,true),/open_match_marking_closed/);
  });

  await t.test('two players record an absent organizer',async()=>{
   await cleanup();
   const m=await create(2,await book({owner:2}),1,5);
   await joinMatch(5,m.id);await joinMatch(6,m.id);await shift(m.id,'-3 hours',2);
   const first=await v(5,'select public.report_open_match_organizer($1) v',[m.id]);
   assert.equal(first.recorded,false);assert.equal(first.needed,2);
   await code(v(7,'select public.report_open_match_organizer($1) v',[m.id]),/open_match_not_joined/);
   assert.equal((await v(6,'select public.report_open_match_organizer($1) v',[m.id])).recorded,true);
   const s=await standing(2);assert.equal(s.strikes,1);assert.equal(s.no_shows[0].kind,'organizer_no_show');
   await root('delete from spotivity_private.open_match_no_shows where user_id=$1',[uid(2)]);
  });

  await t.test('3 no-shows in 180 days: 14 days out; 3 more: permanent; bookings untouched; pardon resets',async()=>{
   await cleanup();
   const add=(user,ago)=>root(`insert into spotivity_private.open_match_no_shows(user_id,kind,marked_by,court_name,sport,starts_at,created_at)
    values($1,'no_show',$2,'Court A','Fotbal',now()-$3::interval,now()-$3::interval)`,[uid(user),uid(1),ago]);
   await add(8,'200 days');await add(8,'190 days');await add(8,'1 day');
   let s=await standing(8);assert.equal(s.strikes,1,'Older than 6 months no longer counts');assert.equal(s.can_join,true);
   await add(8,'12 hours');await add(8,'1 hour');
   s=await standing(8);assert.equal(s.tier,1);assert.equal(s.can_join,false);assert.ok(s.banned_until);
   const m=await create(1,await book(),1,4);
   await code(joinMatch(8,m.id),/open_match_banned/);
   await code(create(8,await book({owner:8})),/open_match_banned/);
   const ownBooking=await book({owner:8});
   assert.equal((await root('select count(*)::integer n from public.rezervari where booking_group_id=$1',[ownBooking])).rows[0].n,2,'Bookings still work');
   await root("update spotivity_private.open_match_no_shows set created_at=created_at-interval '15 days' where user_id=$1",[uid(8)]);
   s=await standing(8);assert.equal(s.can_join,true);assert.equal(s.tier,1);assert.equal(s.strikes,0);
   assert.equal((await joinMatch(8,m.id)).my_status,'joined');
   await add(8,'3 hours');await add(8,'2 hours');
   s=await standing(8);assert.equal(s.strikes,2);assert.equal(s.can_join,true);
   await add(8,'1 minute');
   s=await standing(8);assert.equal(s.tier,2);assert.equal(s.permanent,true);assert.equal(s.can_join,false);assert.equal(s.banned_until,null);
   await code(v(1,'select public.admin_pardon_open_match_ban($1,null) v',[uid(8)]),/Only a superadmin/);
   const bans=await v(4,'select public.admin_list_open_match_bans() v');
   assert.equal(bans.find(b=>b.user_id===uid(8)).standing.permanent,true);
   await v(4,"select public.admin_pardon_open_match_ban($1,'Verificat telefonic') v",[uid(8)]);
   s=await standing(8);assert.equal(s.tier,0);assert.equal(s.strikes,0);assert.equal(s.can_join,true);
   await v(1,'select public.cancel_open_match($1) v',[m.id]);
  });

  await t.test('a contest accepted by the superadmin removes the no-show; a rejected one cannot be reopened',async()=>{
   await cleanup();
   const m=await create(1,await book(),1,5);
   await joinMatch(6,m.id);await shift(m.id,'-3 hours',2);
   await v(1,'select public.set_open_match_no_show($1,$2,true) v',[m.id,uid(6)]);
   const item=(await standing(6)).no_shows[0];assert.equal(item.can_contest,true);
   await code(v(6,'select public.contest_open_match_no_show($1,$2) v',[item.id,'scurt']),/open_match_contest_text/);
   await code(v(5,'select public.contest_open_match_no_show($1,$2) v',[item.id,'Am fost acolo, am poze.']),/open_match_contest_unavailable/);
   await v(6,'select public.contest_open_match_no_show($1,$2) v',[item.id,'Am fost acolo, am poze.']);
   assert.equal((await standing(6)).strikes,1,'A contested no-show still counts until resolved');
   await code(v(6,"select public.admin_list_open_match_no_shows('contested') v"),/Only a superadmin/);
   const list=await v(4,"select public.admin_list_open_match_no_shows('contested') v");
   assert.equal(list[0].email,'p6@example.test');assert.equal(list[0].marked_by,'Alice P.');
   await v(4,"select public.admin_resolve_open_match_contest($1,true,'Confirmat') v",[item.id]);
   assert.equal((await standing(6)).strikes,0);
   await v(1,'select public.set_open_match_no_show($1,$2,false) v',[m.id,uid(6)]).catch(()=>{});
   // Rejected contest: stays counted and cannot be contested again.
   const m2=await create(1,await book(),1,5);await joinMatch(7,m2.id);await shift(m2.id,'-3 hours',2);
   await v(1,'select public.set_open_match_no_show($1,$2,true) v',[m2.id,uid(7)]);
   const second=(await standing(7)).no_shows[0];
   await v(7,'select public.contest_open_match_no_show($1,$2) v',[second.id,'Nu am fost anunțat de schimbare.']);
   await v(4,'select public.admin_resolve_open_match_contest($1,false,null) v',[second.id]);
   const after=await standing(7);assert.equal(after.strikes,1);assert.equal(after.no_shows[0].can_contest,false);
  });

  await t.test('emails: one open_match kind, safe payload, only for the worker',async()=>{
   await code(as(1,"select public.claim_booking_notifications(5,60,null,array['open_match'])"),/permission denied/);
   const jobs=(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v);
   assert.ok(jobs.length>0);
   for(const job of jobs){
    assert.equal(job.kind,'open_match');assert.match(job.recipient.email,/@example\.test$/);
    assert.ok(['match_full','player_left','match_cancelled','player_removed','no_show'].includes(job.open_match.event));
    assert.match(job.open_match.dayISO,/^\d{4}-\d{2}-\d{2}$/);assert.match(job.open_match.startTime,/^\d{2}:\d{2}$/);
    if(job.open_match.event==='no_show')assert.equal(typeof job.open_match.standing.strikes,'number');
    assert.equal(JSON.stringify(job).includes('+4071'),false,'No phone numbers');
   }
   const skipped=(await root("select count(*)::integer n from spotivity_private.notification_outbox where kind='open_match' and status='skipped'")).rows[0].n;
   assert.ok(skipped>0,'Stale events (finished/cancelled/retracted) are skipped, not sent late');
   await code(root("insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,booking_id) values('open_match','x','y',$1)",[uid(54000)]),/open_match_check/);
  });
  await t.test('the revert script restores the exact pre-054 functions and removes every 054 object',async()=>{
   await root('select 1');await pg.exec(readFileSync(join(directory,'rollback','054_revert.sql'),'utf8'));
   const hashes=(await root(`select p.oid::regprocedure::text sig,md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n')) h from pg_proc p
    where p.oid in (to_regprocedure('public.claim_booking_notifications(integer,integer,uuid,text[])'),to_regprocedure('spotivity_private.notification_payload(uuid)'))`)).rows;
   assert.deepEqual(Object.fromEntries(hashes.map(r=>[r.sig,r.h])),{'claim_booking_notifications(integer,integer,uuid,text[])':'e980f57d80734ac4a2c2cd2b49712688','spotivity_private.notification_payload(uuid)':'3a1810205af5ae4f297307b1aec196b8'});
   assert.equal((await root("select count(*)::integer n from pg_proc where proname like '%open_match%'")).rows[0].n,0);
   assert.equal((await root("select to_regclass('spotivity_private.open_matches') r")).rows[0].r,null);
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,53);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname not in ('notification_payload','claim_booking_notifications')")).rows[0].h;
   assert.equal(after,before,'All other functions are untouched');
   await root('select 1');await pg.exec(readFileSync(join(directory,'054_open_matches.sql'),'utf8'));
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,54,'054 can be applied again after a revert');
  });
 } finally { await pg.close(); }
});
