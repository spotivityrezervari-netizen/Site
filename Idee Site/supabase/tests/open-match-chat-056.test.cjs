// Real PostgreSQL (PGlite), disposable state only. No hosted Auth or mail.
// 056: a chat email skipped because the recipient had read the chat no longer
// blocks the emails for the messages written after it (30-minute limit).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const hashOf="md5(btrim(replace(p.prosrc,E'\\r\\n',E'\\n'),E' \\t\\r\\n'))";
// Hash of public.send_open_match_message(uuid,text) as applied in production by 055 (read 02.12.2026).
const PRODUCTION_055='3677600a131c9026a0c52c7b0a0047e7';

test('open match chat emails after a skipped one (056)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=55).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  await pg.exec(`insert into auth.users(id,email,email_confirmed_at) values
   ('${uid(5)}','p5@example.test',now()),('${uid(6)}','p6@example.test',now());
   delete from public.clienti where user_id in ('${uid(1)}','${uid(5)}','${uid(6)}') or email='alice@example.test';
   insert into public.clienti(nume,email,telefon,user_id) values('Alice Popescu','alice@example.test','111','${uid(1)}'),
    ('Ion Ionescu','p5@example.test','555','${uid(5)}'),('Maria Pop','p6@example.test','666','${uid(6)}');`);
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated',aal:'aal2'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const service=async(sql,args=[])=>{await root('select 1');await pg.exec('set role service_role');return pg.query(sql,args);};
  const v=async(person,sql,args=[])=>(await as(person,sql,args)).rows[0].v;
  const sendHash=async()=>(await root(`select ${hashOf} h from pg_proc p where p.oid=to_regprocedure('public.send_open_match_message(uuid,text)')`)).rows[0].h;
  const grants=async()=>(await root("select coalesce(array_to_string(proacl,','),'') a from pg_proc where oid=to_regprocedure('public.send_open_match_message(uuid,text)')")).rows[0].a;

  assert.equal(await sendHash(),PRODUCTION_055,'The local 055 matches production, so the guard in 056 passes there too');
  const grants055=await grants();
  await root('select 1');await pg.exec(readFileSync(join(directory,'056_open_match_chat_email_after_read.sql'),'utf8'));
  const hash056=await sendHash();

  await t.test('applies once after 055 and keeps the grants',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,56);
   assert.equal(await grants(),grants055);
   const revert=readFileSync(join(directory,'rollback','056_revert.sql'),'utf8');
   assert.ok(revert.includes(`'${hash056}'`),`rollback/056_revert.sql must check the 056 hash ${hash056}`);
   await root('select 1');await assert.rejects(pg.exec(readFileSync(join(directory,'056_open_match_chat_email_after_read.sql'),'utf8')),/already applied/);
   await pg.exec('rollback');
  });

  const court=(await root("select id::text id from public.terenuri where nume='Court A'")).rows[0].id;
  const day=(await root("select (((now() at time zone 'Europe/Bucharest')::date)+2)::text d")).rows[0].d;
  const send=(person,id,text)=>v(person,'select public.send_open_match_message($1,$2) v',[id,text]);
  const jobs=id=>root(`select e.recipient_id,o.status from spotivity_private.open_match_events e
   join spotivity_private.notification_outbox o on o.event_key=e.id::text where e.match_id=$1 and e.event='chat_message' order by e.created_at,e.recipient_id`,[id]).then(r=>r.rows.map(x=>[x.recipient_id,x.status]));
  const due=()=>root("update spotivity_private.notification_outbox set available_at=now()-interval '1 second' where kind='open_match' and status='queued'");
  const claim=async()=>(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v).filter(j=>j.open_match.event==='chat_message');
  const older=(id,interval)=>root('update spotivity_private.open_match_messages set created_at=created_at-$2::interval where match_id=$1',[id,interval]);

  await t.test('a reader whose email was skipped is emailed about the next messages; a pending or sent email still throttles',async()=>{
   const booking=uid(56000);
   await root('select spotivity_private.create_booking_group_internal($1,$2,$3::date,$4::text[],false,$5::uuid,$6,$7,$8)',
    [booking,court,day,['14:00','15:00'],uid(1),'Test Client','owner1@example.test','+40711111111']);
   const m=await v(1,'select public.create_open_match($1,7,10,$2,null) v',[booking,'any']);
   await v(5,'select public.join_open_match($1) v',[m.id]);
   await v(6,'select public.join_open_match($1) v',[m.id]);

   await send(5,m.id,'Salut');
   await v(6,'select public.mark_open_match_chat_read($1) v',[m.id]);
   await due();
   const first=await claim();
   assert.deepEqual(first.map(j=>j.recipient.email),['alice@example.test'],'Only the organizer, who has not read, is emailed');
   assert.deepEqual(await jobs(m.id),[[uid(1),'leased'],[uid(6),'skipped']]);

   // 4 minutes later the organizer writes; the player read before, so the skip must not hide this.
   await older(m.id,'4 minutes');
   await send(1,m.id,'Ne mutăm la ora 18:00');
   assert.deepEqual(await jobs(m.id),[[uid(1),'leased'],[uid(6),'skipped'],[uid(5),'queued'],[uid(6),'queued']]);
   await due();
   const second=await claim();
   assert.deepEqual(second.map(j=>[j.recipient.email,j.open_match.messagePreview,j.open_match.unreadCount]).sort((a,b)=>a[0].localeCompare(b[0])),[['p5@example.test','Ne mutăm la ora 18:00',1],['p6@example.test','Ne mutăm la ora 18:00',1]]);

   // Ion (5) and Alice (1) now have an email sent within 30 minutes: another message adds nothing for them.
   await older(m.id,'1 minute');
   await send(6,m.id,'Ok, vin');
   assert.equal((await jobs(m.id)).length,4,'No new email to people emailed in the last 30 minutes');

   // Someone who keeps the chat open still gets nothing: each new job is skipped once read.
   await root("update spotivity_private.open_match_events set created_at=created_at-interval '31 minutes' where match_id=$1",[m.id]);
   await older(m.id,'1 minute');
   await send(5,m.id,'Aduc două mingi');
   await v(1,'select public.mark_open_match_chat_read($1) v',[m.id]);
   await v(6,'select public.mark_open_match_chat_read($1) v',[m.id]);
   await due();
   assert.equal((await claim()).length,0,'Readers are not emailed');
  });

  await t.test('the revert script restores the 055 function exactly',async()=>{
   await root('select 1');await pg.exec(readFileSync(join(directory,'rollback','056_revert.sql'),'utf8'));
   assert.equal(await sendHash(),PRODUCTION_055);
   assert.equal(await grants(),grants055);
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,55);
   await root('select 1');await pg.exec(readFileSync(join(directory,'056_open_match_chat_email_after_read.sql'),'utf8'));
   assert.equal(await sendHash(),hash056,'056 can be applied again after a revert');
  });
 } finally { await pg.close(); }
});
