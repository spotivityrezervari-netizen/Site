// Real PostgreSQL (PGlite), disposable state only. No hosted Auth or mail.
// 055: open match chat. Only the organizer and joined players read and write;
// writing only while the match exists; rate limits; delete, report and
// superadmin review; throttled, delayed and stale-safe chat emails; revert.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const hashOf="md5(btrim(replace(p.prosrc,E'\\r\\n',E'\\n'),E' \\t\\r\\n'))";

test('open match chat (055)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=54).sort())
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
  const signatures=`select p.oid::regprocedure::text||${hashOf} s from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','spotivity_private') and p.proname not like '%open_match_chat%' and p.proname not like '%open_match_message%'
    and p.proname not in ('open_match_notification_payload','open_match_notification_payload_v54','my_open_match_chats','send_open_match_message','mark_open_match_chat_read','delete_open_match_message','report_open_match_message','admin_list_open_match_message_reports','admin_resolve_open_match_message_report')`;
  const fingerprint=async()=>(await root(`select md5(string_agg(s,',' order by s)) h from (${signatures}) x`)).rows[0].h;
  const payload054=(await root(`select ${hashOf} h from pg_proc p where p.oid=to_regprocedure('spotivity_private.open_match_notification_payload(uuid)')`)).rows[0].h;
  const before=await fingerprint();

  await root('select 1');await pg.exec(readFileSync(join(directory,'055_open_match_chat.sql'),'utf8'));
  await t.test('applies once after 054 and leaves every other function unchanged',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,55);
   assert.equal(await fingerprint(),before);
   await root('select 1');await assert.rejects(pg.exec(readFileSync(join(directory,'055_open_match_chat.sql'),'utf8')),/already applied/);
   await pg.exec('rollback');
  });

  const courts=Object.fromEntries((await root('select nume,id::text id from public.terenuri')).rows.map(r=>[r.nume,r.id]));
  const today=(await root("select ((now() at time zone 'Europe/Bucharest')::date)::text d")).rows[0].d;
  let seq=55000,slot=0;
  const book=async(owner=1)=>{
   const id=uid(seq++),n=slot++,days=1+n%5,h=12+2*Math.floor(n/5);
   const day=(await root('select ($1::date+$2::integer)::text d',[today,days])).rows[0].d;
   await root('select spotivity_private.create_booking_group_internal($1,$2,$3::date,$4::text[],false,$5::uuid,$6,$7,$8)',
    [id,courts['Court A'],day,[`${String(h).padStart(2,'0')}:00`,`${String(h+1).padStart(2,'0')}:00`],uid(owner),'Test Client',`owner${owner}@example.test`,'+40711111111']);
   return id;
  };
  const open=async()=>{
   await root("update public.rezervari set stare='anulata' where stare='activa' and booking_group_id is not null");
   // Each scenario starts outside the previous one's 30-second rate-limit window.
   await root("update spotivity_private.open_match_messages set created_at=created_at-interval '1 minute'");
   const m=await v(1,'select public.create_open_match($1,7,10,$2,null) v',[await book(),'any']);
   await v(5,'select public.join_open_match($1) v',[m.id]);
   await v(6,'select public.join_open_match($1) v',[m.id]);
   return m;
  };
  const chat=(person,id)=>v(person,'select public.open_match_chat($1) v',[id]);
  const send=(person,id,text)=>v(person,'select public.send_open_match_message($1,$2) v',[id,text]);
  const unread=async(person,id)=>((await v(person,'select public.my_open_match_chats() v')).find(item=>item.match_id===id)||{}).unread;
  const chatJobs=id=>root(`select e.recipient_id,o.status,o.available_at>now() delayed from spotivity_private.open_match_events e
   join spotivity_private.notification_outbox o on o.event_key=e.id::text where e.match_id=$1 and e.event='chat_message' order by e.recipient_id`,[id]).then(r=>r.rows);
  const age=(id,interval)=>root(`update spotivity_private.open_match_messages set created_at=created_at-$2::interval where match_id=$1`,[id,interval]);

  await t.test('only the organizer and joined players read and write; others and visitors cannot',async()=>{
   const m=await open();
   const sent=await send(5,m.id,'  Salut \u0007 tuturor,   vin cu mingea  ');
   assert.equal(sent.body,'Salut tuturor, vin cu mingea');assert.equal(sent.is_me,true);assert.equal(sent.author_name,'Ion I.');
   await send(1,m.id,'Perfect, ne vedem la 12');
   const seen=await chat(6,m.id);
   assert.equal(seen.can_write,true);
   assert.deepEqual(seen.messages.map(x=>[x.author_name,x.is_organizer,x.is_me]),[['Ion I.',false,false],['Alice P.',true,false]]);
   assert.deepEqual(seen.members,['Alice P.','Ion I.','Maria P.']);
   assert.equal(JSON.stringify(seen).includes('@example.test'),false,'No email or phone in the chat');
   await code(chat(7,m.id),/open_match_chat_forbidden/);
   await code(send(7,m.id,'Pot veni?'),/open_match_chat_forbidden/);
   await code(chat(9,m.id),/open_match_sign_in/);
   await code(anon('select public.open_match_chat($1)',[m.id]),/permission denied/);
   await code(as(5,'select * from spotivity_private.open_match_messages'),/permission denied/);
   await code(send(5,m.id,'   '),/open_match_chat_text/);
   await code(send(5,m.id,'x'.repeat(501)),/open_match_chat_text/);
   // A player who leaves loses the chat at once; joining again gives it back.
   await v(6,'select public.leave_open_match($1) v',[m.id]);
   await code(chat(6,m.id),/open_match_chat_forbidden/);
   await v(6,'select public.join_open_match($1) v',[m.id]);
   assert.equal((await chat(6,m.id)).messages.length,2);
   // A removed player loses it too.
   await v(1,'select public.remove_open_match_player($1,$2) v',[m.id,uid(6)]);
   await code(send(6,m.id,'Mai sunt?'),/open_match_chat_forbidden/);
  });

  await t.test('writing stops when the match is cancelled or over; reading lasts 48 hours after',async()=>{
   const m=await open();
   await send(5,m.id,'Ne vedem');
   await v(1,'select public.cancel_open_match($1) v',[m.id]);
   const after=await chat(5,m.id);
   assert.equal(after.can_write,false);assert.equal(after.messages.length,1);
   await code(send(5,m.id,'Mai e?'),/open_match_chat_closed/);
   await root("update spotivity_private.open_matches set cancelled_at=now()-interval '49 hours' where id=$1",[m.id]);
   await code(chat(5,m.id),/open_match_chat_closed/);

   const n=await open();
   await root("update spotivity_private.open_matches set starts_at=now()-interval '30 minutes',ends_at=now()+interval '30 minutes' where id=$1",[n.id]);
   assert.equal((await send(5,n.id,'Am ajuns la teren')).body,'Am ajuns la teren','Started matches still chat');
   await root("update spotivity_private.open_matches set starts_at=now()-interval '3 hours',ends_at=now()-interval '1 hour' where id=$1",[n.id]);
   assert.equal((await chat(6,n.id)).can_write,false);
   await code(send(1,n.id,'Mersi!'),/open_match_chat_closed/);
   await root("update spotivity_private.open_matches set starts_at=now()-interval '52 hours',ends_at=now()-interval '50 hours' where id=$1",[n.id]);
   await code(chat(1,n.id),/open_match_chat_closed/);
   // Cancelling the booking (any hour) closes the chat for writing as well.
   const b=await open();
   await root("update public.rezervari set stare='anulata' where booking_group_id=(select booking_id from spotivity_private.open_matches where id=$1)",[b.id]);
   await code(send(5,b.id,'Hei'),/open_match_chat_closed/);
  });

  await t.test('rate limit: 6 messages in 30 seconds',async()=>{
   const m=await open();
   for(let i=0;i<6;i++)await send(5,m.id,`Mesaj ${i}`);
   await code(send(5,m.id,'Al șaptelea'),/open_match_chat_rate_limited/);
   await age(m.id,'31 seconds');
   assert.equal((await send(5,m.id,'Din nou')).body,'Din nou');
  });

  await t.test('authors delete their messages, the organizer deletes any; members report the others',async()=>{
   const m=await open();
   const a=await send(5,m.id,'Mesaj de la Ion');
   const b=await send(6,m.id,'Mesaj nepotrivit');
   await code(v(6,'select public.delete_open_match_message($1) v',[a.id]),/open_match_chat_forbidden/);
   const own=await v(5,'select public.delete_open_match_message($1) v',[a.id]);
   assert.equal(own.deleted,true);assert.equal(own.body,'');
   assert.equal((await root('select body from spotivity_private.open_match_messages where id=$1',[a.id])).rows[0].body,null,'The text is erased, not hidden');
   await code(v(6,'select public.report_open_match_message($1) v',[b.id]),/open_match_chat_forbidden/);
   await code(v(7,'select public.report_open_match_message($1) v',[b.id]),/open_match_chat_forbidden/);
   const reported=await v(5,"select public.report_open_match_message($1,'Limbaj urât') v",[b.id]);
   assert.equal(reported.can_report,false);
   await v(5,"select public.report_open_match_message($1,'din nou') v",[b.id]);
   await code(v(5,'select public.admin_list_open_match_message_reports() v'),/Only a superadmin/);
   const reports=await v(4,'select public.admin_list_open_match_message_reports() v');
   assert.equal(reports.length,1);assert.equal(reports[0].reports,1);assert.deepEqual(reports[0].reasons,['Limbaj urât']);
   assert.equal(reports[0].body,'Mesaj nepotrivit');
   await code(v(5,'select public.admin_resolve_open_match_message_report($1,true) v',[b.id]),/Only a superadmin/);
   assert.equal((await v(4,'select public.admin_resolve_open_match_message_report($1,true) v',[b.id])).removed,true);
   assert.equal((await chat(1,m.id)).messages.find(x=>x.id===b.id).deleted,true);
   assert.equal((await v(4,'select public.admin_list_open_match_message_reports() v')).length,0);
   const c=await send(6,m.id,'Alt mesaj');
   const organizer=await v(1,'select public.delete_open_match_message($1) v',[c.id]);
   assert.equal(organizer.deleted,true);
  });

  await t.test('unread counts; chat emails are delayed, throttled and skipped once read',async()=>{
   const m=await open();
   await send(5,m.id,'Primul');
   await send(5,m.id,'Al doilea');
   assert.equal(await unread(1,m.id),2);assert.equal(await unread(6,m.id),2);assert.equal(await unread(5,m.id),0,'Own messages are read');
   let jobs=await chatJobs(m.id);
   assert.deepEqual(jobs.map(j=>[j.recipient_id,j.status,j.delayed]),[[uid(1),'queued',true],[uid(6),'queued',true]],'One delayed email per recipient, not per message');
   // Not claimable before the delay (earlier 054 emails are leased here and ignored).
   const early=(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v);
   assert.equal(early.filter(j=>j.open_match.event==='chat_message').length,0);
   await v(6,'select public.mark_open_match_chat_read($1) v',[m.id]);
   assert.equal(await unread(6,m.id),0);
   await root("update spotivity_private.notification_outbox set available_at=now()-interval '1 second' where kind='open_match' and status='queued'");
   const claimed=(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v).filter(j=>j.open_match.event==='chat_message');
   assert.equal(claimed.length,1,'The reader gets no email');
   assert.equal(claimed[0].recipient.email,'alice@example.test');
   assert.deepEqual([claimed[0].open_match.event,claimed[0].open_match.playerName,claimed[0].open_match.unreadCount,claimed[0].open_match.messagePreview],['chat_message','Ion I.',2,'Primul']);
   assert.equal((await chatJobs(m.id)).find(j=>j.recipient_id===uid(6)).status,'skipped');
   // Throttle: another message within 30 minutes queues nothing new for the same people.
   await age(m.id,'1 minute');
   await send(5,m.id,'Al treilea');
   assert.equal((await chatJobs(m.id)).length,2);
   await root("update spotivity_private.open_match_events set created_at=created_at-interval '31 minutes' where match_id=$1",[m.id]);
   await age(m.id,'1 minute');
   await send(5,m.id,'Al patrulea');
   assert.equal((await chatJobs(m.id)).length,4);
   // A deleted trigger message or a cancelled match sends nothing.
   await v(1,'select public.cancel_open_match($1) v',[m.id]);
   await root("update spotivity_private.notification_outbox set available_at=now()-interval '1 second' where kind='open_match' and status='queued'");
   const later=(await service("select public.claim_booking_notifications(20,60,null,array['open_match']) v")).rows.map(r=>r.v).filter(j=>j.open_match.event==='chat_message');
   assert.equal(later.length,0);
   // 054 events still render through the wrapped payload (the cancellation emails to the players).
   assert.ok((await root("select count(*)::integer n from spotivity_private.open_match_events e join spotivity_private.notification_outbox o on o.event_key=e.id::text where e.match_id=$1 and e.event='match_cancelled' and o.status='leased'",[m.id])).rows[0].n>=1);
  });

  await t.test('maintenance deletes chats 30 days after the match',async()=>{
   const m=await open();
   await send(5,m.id,'Vechi');
   await root("update spotivity_private.open_matches set starts_at=now()-interval '32 days',ends_at=now()-interval '31 days' where id=$1",[m.id]);
   await root('select spotivity_private.open_match_chat_maintenance()');
   assert.equal((await root('select count(*)::integer n from spotivity_private.open_match_messages where match_id=$1',[m.id])).rows[0].n,0);
  });

  await t.test('the revert script restores 054 exactly',async()=>{
   await root('select 1');await pg.exec(readFileSync(join(directory,'rollback','055_revert.sql'),'utf8'));
   assert.equal((await root(`select ${hashOf} h from pg_proc p where p.oid=to_regprocedure('spotivity_private.open_match_notification_payload(uuid)')`)).rows[0].h,payload054);
   assert.equal((await root("select to_regclass('spotivity_private.open_match_messages') r")).rows[0].r,null);
   assert.equal((await root("select count(*)::integer n from pg_proc where proname like '%open_match_chat%' or proname like '%open_match_message%'")).rows[0].n,0);
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,54);
   assert.equal(await fingerprint(),before,'All other functions are untouched');
   await root('select 1');await pg.exec(readFileSync(join(directory,'055_open_match_chat.sql'),'utf8'));
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,55,'055 can be applied again after a revert');
  });
 } finally { await pg.close(); }
});
