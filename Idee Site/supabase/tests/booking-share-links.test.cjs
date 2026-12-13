// Real PostgreSQL (PGlite), disposable state only. No hosted project is touched.
// 057: share links for a booking. Only digests are stored; the public reader returns
// the court, time and price, and the booker's name and phone only from the "with
// contact" link while the booking is still to come.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const sha=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');

test('booking share links (057)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=56).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  await pg.exec(`delete from public.clienti where user_id='${uid(1)}' or email='alice@example.test';
   insert into public.clienti(nume,email,telefon,user_id) values('Alice Popescu','alice@example.test','0711000111','${uid(1)}');`);
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const anon=async(sql,args=[])=>{await root('select 1');await pg.exec('set role anon');return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const service=async(sql,args=[])=>{await root('select 1');await pg.exec('set role service_role');return pg.query(sql,args);};
  const migration=readFileSync(join(directory,'057_booking_share_links.sql'),'utf8');

  const functionsBefore=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private')")).rows[0].h;
  await root('select 1');await pg.exec(migration);

  await t.test('applies once after 056, changes no existing function and cannot be re-run',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,57);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname not in ('attach_booking_share_links','get_booking_share')")).rows[0].h;
   assert.equal(after,functionsBefore);
   await root('select 1');await assert.rejects(pg.exec(migration),/already applied/);
   await pg.exec('rollback');
  });

  await t.test('browser roles cannot attach links or read the table; anyone can read a share',async()=>{
   for(const role of ['anon','authenticated']){
    assert.equal((await root("select has_function_privilege($1,'public.attach_booking_share_links(uuid,text,text)','execute') v",[role])).rows[0].v,false,role);
    assert.equal((await root("select has_function_privilege($1,'public.get_booking_share(text)','execute') v",[role])).rows[0].v,true,role);
    assert.equal((await root("select has_table_privilege($1,'spotivity_private.booking_share_links','select') v",[role])).rows[0].v,false,role);
   }
   assert.equal((await root("select has_function_privilege('service_role','public.attach_booking_share_links(uuid,text,text)','execute') v")).rows[0].v,true);
   await assert.rejects(anon('select * from spotivity_private.booking_share_links'),/permission denied/);
  });

  const courts=Object.fromEntries((await root('select nume,id::text id from public.terenuri')).rows.map(r=>[r.nume,r.id]));
  const today=(await root("select ((now() at time zone 'Europe/Bucharest')::date)::text d")).rows[0].d;
  let seq=57000;
  const book=async({owner=null,court='Court A',hours=['18:00','19:00'],days=2,name='Ion Guest',phone='+40 722 000 333'}={})=>{
   const id=uid(seq++);
   const day=(await root('select ($1::date+$2::integer)::text d',[today,days])).rows[0].d;
   await root('select spotivity_private.create_booking_group_internal($1,$2,$3::date,$4::text[],false,$5::uuid,$6,$7,$8)',
    [id,courts[court],day,hours,owner?uid(owner):null,name,owner?'alice@example.test':`guest${seq}@example.test`,phone]);
   return {id,day};
  };
  const attach=async(id,plain,contact)=>(await service('select public.attach_booking_share_links($1,$2,$3) v',[id,sha(plain),sha(contact)])).rows[0].v;
  const read=async value=>(await anon('select public.get_booking_share($1) v',[value])).rows[0].v;
  const cleanup=()=>root("update public.rezervari set stare='anulata' where stare='activa' and booking_group_id is not null");

  await t.test('the plain link shows court, time and price, never contact or private booking data',async()=>{
   await root("update public.terenuri set locatie='https://maps.app.goo.gl/abc',poza='https://example.supabase.co/storage/v1/object/public/poze_terenuri/x',oras='Reghin' where nume='Court A'");
   const {id,day}=await book();
   const plain=token(),contact=token();
   assert.equal(await attach(id,plain,contact),true);
   const share=await read(plain);
   assert.equal(share.status,'activa');assert.equal(share.court_name,'Court A');assert.equal(share.day,day);
   assert.deepEqual(share.hours,['18:00','19:00']);assert.equal(Number(share.total)>0,true);
   assert.equal(share.location,'https://maps.app.goo.gl/abc');assert.equal(share.city,'Reghin');
   assert.match(share.photo,/^https:\/\//);assert.equal(share.court_id,courts['Court A']);
   const text=JSON.stringify(share);
   for(const secret of [id,'Ion Guest','+40 722 000 333','@example.test',sha(plain),plain])assert.ok(!text.includes(secret),secret);
   assert.equal(share.contact_name,undefined);assert.equal(share.contact_phone,undefined);
   const withContact=await read(contact);
   assert.equal(withContact.contact_name,'Ion Guest');assert.equal(withContact.contact_phone,'+40 722 000 333');
   await cleanup();
  });

  await t.test('an account booking shows the current profile name and falls back to the profile phone',async()=>{
   const {id}=await book({owner:1,phone:null,name:'old name'});
   const plain=token(),contact=token();
   assert.equal(await attach(id,plain,contact),true);
   const share=await read(contact);
   assert.equal(share.contact_name,'Alice Popescu');assert.equal(share.contact_phone,'0711000111');
   await cleanup();
  });

  await t.test('unknown, malformed and missing tokens look the same: null',async()=>{
   for(const value of [token(),'abc','A'.repeat(64),'',null,"' or 1=1 --"])assert.equal(await read(value),null,String(value));
  });

  await t.test('attaching is idempotent, refuses reuse or a changed meaning, and stops at 10 links',async()=>{
   const first=await book({days:3});const second=await book({days:4,court:'Court B'});
   const plain=token(),contact=token();
   assert.equal(await attach(first.id,plain,contact),true);
   assert.equal(await attach(first.id,plain,contact),true,'a retried request with the same digests');
   await assert.rejects(attach(second.id,plain,token()),/already used/);
   await assert.rejects(attach(first.id,contact,plain),/already used/,'the contact digest cannot become a plain one');
   await assert.rejects(service('select public.attach_booking_share_links($1,$2,$2)',[first.id,sha(plain)]),/Invalid share link digest/);
   await assert.rejects(service('select public.attach_booking_share_links($1,$2,$3)',[uid(99999),sha(token()),sha(token())]),/Unknown booking/);
   for(let i=0;i<4;i++)assert.equal(await attach(first.id,token(),token()),true);
   assert.equal(await attach(first.id,token(),token()),false,'the 11th and 12th links are refused');
   assert.equal((await root('select count(*)::int n from spotivity_private.booking_share_links where booking_id=$1',[first.id])).rows[0].n,10);
   await cleanup();
  });

  await t.test('partial and full cancellation: remaining hours and price, then no contact and no price',async()=>{
   const {id}=await book({hours:['15:00','16:00','17:00'],days:5});
   const plain=token(),contact=token();await attach(id,plain,contact);
   const before=await read(plain);
   await root("update public.rezervari set stare='anulata' where booking_group_id=$1 and ora='17:00'",[id]);
   const partial=await read(contact);
   assert.deepEqual(partial.hours,['15:00','16:00']);assert.equal(partial.status,'activa');
   assert.equal(Number(partial.total),Number(before.total)*2/3);
   assert.equal(partial.contact_name,'Ion Guest');
   await root("update public.rezervari set stare='anulata' where booking_group_id=$1",[id]);
   const cancelled=await read(contact);
   assert.equal(cancelled.status,'anulata');assert.equal(cancelled.total,undefined);
   assert.equal(cancelled.contact_name,undefined);assert.equal(cancelled.contact_phone,undefined);
   assert.equal(cancelled.court_name,'Court A');
  });

  await t.test('after the booking ends the contact disappears; 30 days later only "expirata" remains',async()=>{
   const {id}=await book({days:1});
   const plain=token(),contact=token();await attach(id,plain,contact);
   // Time travel: the guard trigger would recompute starts_at from data_str/ora.
   await root('alter table public.rezervari disable trigger user');
   await root("update public.rezervari set starts_at=starts_at-interval '5 days' where booking_group_id=$1",[id]);
   await root('alter table public.rezervari enable trigger user');
   const ended=await read(contact);
   assert.equal(ended.status,'incheiata');assert.equal(ended.contact_name,undefined);assert.equal(ended.contact_phone,undefined);
   await root("update spotivity_private.booking_groups set booking_day=(now() at time zone 'Europe/Bucharest')::date-31 where id=$1",[id]);
   assert.deepEqual(await read(contact),{status:'expirata'});
   await cleanup();
  });

  await t.test('unsafe location or photo values are never returned',async()=>{
   await root("update public.terenuri set locatie='javascript:alert(1)',poza='http://insecure.example/p.jpg' where nume='Court A'");
   const {id}=await book({days:6});
   const plain=token();await attach(id,plain,token());
   const share=await read(plain);
   assert.equal(share.location,undefined);assert.equal(share.photo,undefined);
   await cleanup();
  });

  await t.test('deleting a booking deletes its links',async()=>{
   const {id}=await book({days:2,court:'Court B'});
   await attach(id,token(),token());
   await root('update public.rezervari set booking_group_id=null where booking_group_id=$1',[id]);
   await root('delete from spotivity_private.booking_groups where id=$1',[id]).catch(()=>null);
   const left=(await root('select count(*)::int n from spotivity_private.booking_share_links where booking_id=$1',[id])).rows[0].n;
   const exists=(await root('select count(*)::int n from spotivity_private.booking_groups where id=$1',[id])).rows[0].n;
   assert.equal(left,exists?2:0);
   await cleanup();
  });

  await t.test('rollback/057_revert.sql removes everything 057 added',async()=>{
   await root('select 1');await pg.exec(readFileSync(join(directory,'rollback','057_revert.sql'),'utf8'));
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,56);
   assert.equal((await root("select to_regclass('spotivity_private.booking_share_links') v")).rows[0].v,null);
   assert.equal((await root("select to_regprocedure('public.get_booking_share(text)') v")).rows[0].v,null);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private')")).rows[0].h;
   assert.equal(after,functionsBefore);
  });
 }finally{await pg.close();}
});
