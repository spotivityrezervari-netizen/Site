// Real PostgreSQL (PGlite), disposable state only. No hosted Auth or mail.
// 059: waiting list for booked hours. Joining under locks and limits, one email per waiting
// person when the hour is freed (merged, computed when sent, skipped when stale), entries
// closed by a booking, and the outbox/claim contract kept for every older email kind.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const MIGRATION=join(directory,'059_booking_waitlist.sql');

test('booking waiting list (059)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=58).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  const people=[5,6,7,8].map(n=>`('${uid(n)}','p${n}@example.test',now())`).join(',');
  const crowd=Array.from({length:16},(_,i)=>`('${uid(100+i)}','c${i}@example.test',now())`).join(',');
  await pg.exec(`insert into auth.users(id,email,email_confirmed_at) values ${people},${crowd},('${uid(9)}','unconfirmed@example.test',null);
   delete from public.clienti where user_id in ('${uid(1)}','${uid(2)}','${uid(5)}','${uid(6)}','${uid(7)}') or email in ('alice@example.test','bob@example.test');
   insert into public.clienti(nume,email,telefon,user_id) values('Alice Popescu','alice@example.test','111','${uid(1)}'),('Bob','bob@example.test','222','${uid(2)}'),
    ('Ion Ionescu','p5@example.test','555','${uid(5)}'),('Maria Pop','p6@example.test','666','${uid(6)}'),('Dan','p7@example.test','777','${uid(7)}');`);
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated',aal:'aal1'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const anon=async(sql,args=[])=>{await root('select 1');await pg.exec('set role anon');return pg.query(sql,args);};
  const service=async(sql,args=[])=>{await root('select 1');await pg.exec('set role service_role');return pg.query(sql,args);};
  const v=async(person,sql,args=[])=>(await as(person,sql,args)).rows[0].v;
  const code=async(promise,expected)=>{await assert.rejects(promise,error=>{assert.match(error.message,expected);return true;});};
  const hash=`select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','spotivity_private') and p.proname not in ('notification_payload','claim_booking_notifications')`;
  const before=(await root(hash)).rows[0].h;
  await root('select 1');await pg.exec(readFileSync(MIGRATION,'utf8'));

  await t.test('applies once, keeps every other function and cannot be re-run',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,59);
   const after=(await root(hash+" and p.proname not like '%waitlist%' and p.proname<>'notification_payload_v58'")).rows[0].h;
   assert.equal(after,before);
   await root('select 1');await assert.rejects(pg.exec(readFileSync(MIGRATION,'utf8')),/already applied/);
   await pg.exec('rollback');
  });

  const courts=Object.fromEntries((await root('select nume,id::text id from public.terenuri')).rows.map(r=>[r.nume,r.id]));
  const today=(await root("select ((now() at time zone 'Europe/Bucharest')::date)::text d")).rows[0].d;
  const dayPlus=async n=>(await root('select ($1::date+$2::integer)::text d',[today,n])).rows[0].d;
  let seq=59000;
  const book=async({owner=1,court='Court A',day,hours})=>{
   const id=uid(seq++);
   await root('select spotivity_private.create_booking_group_internal($1,$2,$3::date,$4::text[],false,$5::uuid,$6,$7,$8)',
    [id,courts[court],day,hours,uid(owner),'Test Client',`owner${owner}@example.test`,'+40711111111']);
   return id;
  };
  const cancel=booking=>root("update public.rezervari set stare='anulata' where booking_group_id=$1",[booking]);
  const joinList=(person,court,day,hour)=>v(person,'select public.join_booking_waitlist($1,$2::date,$3) v',[courts[court],day,hour]);
  const mine=person=>v(person,'select public.my_booking_waitlist() v');
  const jobs=()=>root("select o.*,a.user_id alert_user from spotivity_private.notification_outbox o join spotivity_private.booking_waitlist_alerts a on a.id::text=o.event_key where o.kind='booking_waitlist' order by o.created_at,o.id").then(r=>r.rows);
  const claim=async()=>(await service("select public.claim_booking_notifications(20,120,null,array['booking_waitlist']) v")).rows.map(r=>r.v);
  const finish=async job=>service('select public.finish_booking_notification($1,$2,$3,null,60) v',[job.notification_id,job.lease_token,'submitted']);
  const reset=async()=>{await root('select 1');await pg.exec("update public.rezervari set stare='anulata' where stare='activa' and booking_group_id is not null;delete from spotivity_private.notification_outbox where kind='booking_waitlist';delete from spotivity_private.booking_waitlist_alerts;delete from spotivity_private.booking_waitlist");};

  await t.test('only signed-in, confirmed accounts join; nothing is readable directly',async()=>{
   const day=await dayPlus(1);
   await book({owner:1,day,hours:['18:00']});
   await code(anon('select public.join_booking_waitlist($1,$2::date,$3)',[courts['Court A'],day,'18:00']),/permission denied/);
   await code(joinList(9,'Court A',day,'18:00'),/waitlist_sign_in/);
   await code(as(5,'select * from spotivity_private.booking_waitlist'),/permission denied/);
   await code(anon('select public.my_booking_waitlist()'),/permission denied/);
   await reset();
  });

  await t.test('a booked hour of someone else can be joined once; free, own, past and invalid hours cannot',async()=>{
   const day=await dayPlus(2);
   await book({owner:1,day,hours:['18:00','19:00']});
   await code(joinList(5,'Court A',day,'20:00'),/waitlist_slot_free/);
   await code(joinList(1,'Court A',day,'18:00'),/waitlist_own_booking/);
   await code(joinList(5,'Court A',day,'18:30'),/waitlist_invalid/);
   await code(joinList(5,'Court A',await dayPlus(7),'18:00'),/waitlist_slot_unavailable/);
   await code(joinList(5,'Court A',await dayPlus(-1),'18:00'),/waitlist_slot_unavailable/);
   await code(joinList(5,'Hidden Court',day,'18:00'),/waitlist_slot_unavailable/);
   const entry=await joinList(5,'Court A',day,'18:00');
   assert.equal(entry.status,'waiting');assert.equal(entry.hour,'18:00');assert.equal(entry.day,day);
   assert.equal(entry.available,false);assert.equal(entry.waiting,1);assert.equal(entry.court_name,'Court A');
   assert.equal((await joinList(5,'Court A',day,'18:00')).id,entry.id,'joining again returns the same entry');
   assert.equal((await joinList(6,'Court A',day,'18:00')).waiting,2);
   const list=await mine(5);
   assert.equal(list.length,1);assert.equal(list[0].id,entry.id);
   assert.deepEqual(await mine(7),[]);
   await reset();
  });

  await t.test('a person who already has a booking for that sport and day, or is restricted, cannot join',async()=>{
   const day=await dayPlus(3);
   await book({owner:1,day,hours:['18:00']});
   await book({owner:5,day,hours:['14:00']});
   await code(joinList(5,'Court A',day,'18:00'),/waitlist_has_booking/);
   await root(`insert into spotivity_private.booking_restrictions(customer_user_id,customer_email,court_id,source_booking_id,incident_count,created_by,updated_by)
    values($1,'p6@example.test',$2,$3,3,$4,$4)`,[uid(6),courts['Court A'],uid(59999),uid(4)]);
   await code(joinList(6,'Court A',day,'18:00'),/waitlist_restricted/);
   await root('delete from spotivity_private.booking_restrictions');
   await reset();
  });

  await t.test('limits: 10 waiting hours per person, 15 people per hour',async()=>{
   const days=[await dayPlus(1),await dayPlus(2),await dayPlus(3),await dayPlus(4),await dayPlus(5)];
   let owner=100;
   for(const day of days) await book({owner:owner++,day,hours:['12:00','13:00','14:00']});
   let joined=0;
   for(const day of days) for(const hour of ['12:00','13:00','14:00']){
    if(joined<10){await joinList(7,'Court A',day,hour);joined++;}
    else await code(joinList(7,'Court A',day,hour),/waitlist_limit/);
   }
   // 15 per hour: people 101..115 already booked elsewhere? Use the hour booked by 100 on day 1.
   const day=days[0];
   for(let i=101;i<=114;i++) await joinList(i,'Court A',day,'13:00');
   assert.equal((await mine(7)).find(e=>e.day===day&&e.hour==='13:00').waiting,15);
   await code(joinList(115,'Court A',day,'13:00'),/waitlist_full/);
   await reset();
  });

  await t.test('a cancelled hour emails each waiting person once, with only the hours still free',async()=>{
   const day=await dayPlus(4);
   const booking=await book({owner:1,day,hours:['18:00','19:00','20:00']});
   await joinList(5,'Court A',day,'18:00');await joinList(5,'Court A',day,'19:00');
   await joinList(6,'Court A',day,'20:00');
   await cancel(booking);
   const queued=await jobs();
   assert.deepEqual(queued.map(j=>j.alert_user).sort(),[uid(5),uid(6)],'one email per person, not per hour');
   assert.ok(queued.every(j=>j.booking_id===null&&j.recipient_user_id===j.alert_user&&j.status==='queued'));
   // Someone books 19:00 before the email leaves: the email lists only 18:00.
   await book({owner:2,day,hours:['19:00']});
   const claimed=await claim();
   assert.equal(claimed.length,2);
   const five=claimed.find(j=>j.recipient.email==='p5@example.test');
   assert.equal(five.kind,'booking_waitlist');assert.equal(five.booking_id,null);
   assert.equal(five.recipient.name,'Ion Ionescu');
   assert.deepEqual(five.waitlist.hours,['18:00']);
   assert.equal(five.waitlist.courtId,courts['Court A']);assert.equal(five.waitlist.dayISO,day);
   assert.equal(Number(five.waitlist.pricePerHour),100);assert.equal(five.waitlist.sport,'Fotbal');
   assert.ok(!JSON.stringify(five).includes('owner1@example.test'),'never the booker’s contact');
   const entry=(await mine(5)).find(e=>e.hour==='18:00');
   assert.equal(entry.available,true);assert.equal(five.waitlist.entryId,entry.id);
   for(const job of claimed) await finish(job);
   assert.equal((await root("select notified_count n from spotivity_private.booking_waitlist where user_id=$1 and hour='18:00'",[uid(5)])).rows[0].n,1);
   await reset();
  });

  await t.test('an email whose hour was booked again before sending is skipped, never sent late',async()=>{
   const day=await dayPlus(5);
   const booking=await book({owner:1,day,hours:['18:00']});
   await joinList(5,'Court A',day,'18:00');
   await cancel(booking);
   await book({owner:2,day,hours:['18:00']});
   assert.deepEqual(await claim(),[]);
   assert.equal((await jobs())[0].status,'skipped');
   await reset();
  });

  await t.test('a second freed hour while the first email waits is merged; after sending, a new email follows',async()=>{
   const day=await dayPlus(1);
   const a=await book({owner:1,day,hours:['18:00']});
   const b=await book({owner:2,day,hours:['19:00']});
   await joinList(5,'Court A',day,'18:00');await joinList(5,'Court A',day,'19:00');
   await cancel(a);await cancel(b);
   assert.equal((await jobs()).length,1);
   const [job]=await claim();
   assert.deepEqual(job.waitlist.hours,['18:00','19:00']);
   await finish(job);
   const c=await book({owner:6,day,hours:['18:00']});
   await cancel(c);
   assert.equal((await jobs()).length,2,'after the first email was sent, a new freeing sends again');
   await reset();
  });

  await t.test('the person who cancels is not emailed',async()=>{
   const day=await dayPlus(2);
   const booking=await book({owner:1,day,hours:['18:00']});
   await joinList(5,'Court A',day,'18:00');
   await root("update spotivity_private.booking_waitlist set user_id=$1 where user_id=$2",[uid(1),uid(5)]);
   await cancel(booking);
   assert.equal((await jobs()).length,0);
   await reset();
  });

  await t.test('deleting or moving an active booking frees the hour too',async()=>{
   const day=await dayPlus(3);
   const gone=await book({owner:1,day,hours:['18:00']});
   const moved=await book({owner:2,day,hours:['20:00']});
   await joinList(5,'Court A',day,'18:00');await joinList(6,'Court A',day,'20:00');
   await root('delete from public.rezervari where booking_group_id=$1',[gone]);
   assert.equal((await root('select count(*)::int n from public.rezervari where booking_group_id=$1',[gone])).rows[0].n,0);
   await root("update public.rezervari set ora='21:00',data_str=data_str where booking_group_id=$1",[moved]);
   assert.deepEqual((await jobs()).map(j=>j.alert_user).sort(),[uid(5),uid(6)]);
   await reset();
  });

  await t.test('booking the hour closes the entry; any booking that sport and day closes the others',async()=>{
   const day=await dayPlus(4);
   const booking=await book({owner:1,day,hours:['18:00']});
   const other=await book({owner:2,day,hours:['20:00']});
   await joinList(5,'Court A',day,'18:00');await joinList(5,'Court A',day,'20:00');
   await cancel(booking);
   await book({owner:5,day,hours:['18:00']});
   const rows=(await root('select hour,status from spotivity_private.booking_waitlist where user_id=$1 order by hour',[uid(5)])).rows;
   assert.deepEqual(rows,[{hour:'18:00',status:'booked'},{hour:'20:00',status:'closed'}]);
   assert.deepEqual(await mine(5),[]);
   // The pending email is now skipped: the person has a booking that sport and day.
   assert.deepEqual(await claim(),[]);
   void other;
   await reset();
  });

  await t.test('a broken waiting-list side effect never blocks a cancellation',async()=>{
   const day=await dayPlus(1);
   const booking=await book({owner:1,day,hours:['18:00']});
   await joinList(5,'Court A',day,'18:00');
   await root('select 1');await pg.exec('alter table spotivity_private.booking_waitlist_alerts rename to booking_waitlist_alerts_off');
   try{ await cancel(booking); }
   finally{ await root('select 1');await pg.exec('alter table spotivity_private.booking_waitlist_alerts_off rename to booking_waitlist_alerts'); }
   assert.equal((await root("select count(*)::int n from public.rezervari where booking_group_id=$1 and stare='activa'",[booking])).rows[0].n,0);
   await reset();
  });

  await t.test('leaving is only for the owner of the entry',async()=>{
   const day=await dayPlus(5);
   await book({owner:1,day,hours:['18:00']});
   const entry=await joinList(5,'Court A',day,'18:00');
   await code(v(6,'select public.leave_booking_waitlist($1) v',[entry.id]),/waitlist_not_found/);
   assert.equal((await v(5,'select public.leave_booking_waitlist($1) v',[entry.id])).status,'left');
   await code(v(5,'select public.leave_booking_waitlist($1) v',[entry.id]),/waitlist_not_found/);
   assert.deepEqual(await mine(5),[]);
   await reset();
  });

  await t.test('every older email kind is still claimed and validated as before',async()=>{
   await code(service("select public.claim_booking_notifications(5,120,null,array['nope'])"),/Invalid notification lease/);
   await service("select public.claim_booking_notifications(5,120,null,array['booking_created_client','open_match','account_welcome','booking_waitlist'])");
   await code(root("insert into spotivity_private.notification_outbox(kind,event_key,recipient_key) values('booking_waitlist','x','user:x')"),/notification_outbox_check/);
   await code(root(`insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,recipient_user_id,booking_id) values('booking_waitlist','x','user:x','${uid(5)}','${uid(1)}')`),/notification_outbox_check/);
   await code(root("insert into spotivity_private.notification_outbox(kind,event_key,recipient_key) values('booking_created_client','x','user:x')"),/notification_outbox_check/);
   await code(as(5,"select public.claim_booking_notifications(5,120,null,null)"),/permission denied/);
  });

  await t.test('the revert restores every function and constraint exactly as after 058',async()=>{
   const constraints=`select string_agg(conname||':'||pg_get_constraintdef(oid),'|' order by conname) d from pg_constraint where conrelid='spotivity_private.notification_outbox'::regclass`;
   const full=`select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by p.oid::regprocedure::text)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private')`;
   const fresh=new PGlite();
   try{
    await fresh.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
    await fresh.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
     add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
     alter table public.users_admin add column created_at timestamptz not null default now();`);
    for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=58).sort())
     await fresh.exec(readFileSync(join(directory,file),'utf8'));
    const expected=[(await fresh.query(full)).rows[0].h,(await fresh.query(constraints)).rows[0].d];
    await fresh.exec(readFileSync(MIGRATION,'utf8'));
    await fresh.exec(readFileSync(join(directory,'rollback','059_revert.sql'),'utf8'));
    assert.deepEqual([(await fresh.query(full)).rows[0].h,(await fresh.query(constraints)).rows[0].d],expected);
    assert.equal((await fresh.query("select to_regclass('spotivity_private.booking_waitlist') t")).rows[0].t,null);
    assert.equal((await fresh.query('select max(version) v from spotivity_private.migrations')).rows[0].v,58);
    await fresh.exec(readFileSync(MIGRATION,'utf8'));
    assert.equal((await fresh.query('select max(version) v from spotivity_private.migrations')).rows[0].v,59,'can be applied again after a revert');
   } finally { await fresh.close(); }
  });

  await t.test('maintenance deletes only old entries',async()=>{
   const day=await dayPlus(1);
   await book({owner:1,day,hours:['18:00']});
   await joinList(5,'Court A',day,'18:00');
   await root(`insert into spotivity_private.booking_waitlist(user_id,court_id,court_name,sport,booking_day,hour,starts_at,status)
    values($1,$2,'Court A','Fotbal',current_date-40,'18:00',now()-interval '40 days','waiting')`,[uid(6),courts['Court A']]);
   await root('select spotivity_private.booking_waitlist_maintenance()');
   assert.equal((await root('select count(*)::int n from spotivity_private.booking_waitlist')).rows[0].n,1);
   await code(as(5,'select spotivity_private.booking_waitlist_maintenance()'),/permission denied/);
   await reset();
  });
 } finally { await pg.close(); }
});
