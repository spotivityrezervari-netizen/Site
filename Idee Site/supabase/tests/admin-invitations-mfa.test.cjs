// Real PostgreSQL (PGlite), disposable state only. No hosted Auth or mail.
// 053: administrator invitations (token + confirmed email), MFA (aal2)
// enforcement in the role helpers, superadmin-only management and audit log.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const migration=readFileSync(join(directory,'053_admin_invitations_mfa.sql'),'utf8');
const newToken=()=>{const token=randomBytes(32).toString('base64url');return{token,hash:createHash('sha256').update(token,'utf8').digest('hex')};};

test('administrator invitations, MFA and audit (053)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();
   insert into auth.users(id,email,email_confirmed_at) values
    ('00000000-0000-0000-0000-000000000005','carol@example.test',now()),
    ('00000000-0000-0000-0000-000000000006','pending@example.test',null);`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=52).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  // person: numeric id; aal: 'aal1' | 'aal2'
  const as=async(person,aal,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated',aal})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const anon=async(sql,args=[])=>{await root('select 1');await pg.exec('set role anon');return pg.query(sql,args);};
  const value=async(...args)=>(await as(...args)).rows[0].v;
  const courts=Object.fromEntries((await root('select nume,id::text id from public.terenuri')).rows.map(row=>[row.nume,row.id]));
  const verifyFactor=person=>root("insert into auth.mfa_factors(user_id,status) values($1,'verified')",[uid(person)]);

  // The guard compares production hashes (read on 30.11.2026) with the
  // definitions these migrations create: it passes only when they are equal.
  await pg.exec(migration);
  await assert.rejects(()=>pg.exec(migration),/already applied/);
  await pg.exec('rollback');

  await t.test('existing administrators keep working until they enroll MFA',async()=>{
   assert.deepEqual((await root('select mfa_required v from public.users_admin order by email')).rows.map(r=>r.v),[false,false]);
   assert.equal(await value(3,'aal1',"select spotivity_private.manages_court('Court A') v"),true);
   assert.equal(await value(4,'aal1','select spotivity_private.is_super_admin() v'),true);
   const access=await value(3,'aal1','select public.get_admin_access() v');
   assert.equal(access.can_manage,true);
   assert.deepEqual(access.mfa,{ok:true,level:'aal1',enrolled:false,required:false});
   assert.equal((await value(1,'aal1','select public.get_admin_access() v')).mfa,null,'Clients get no MFA state');
  });

  await t.test('an enrolled administrator needs an aal2 session everywhere',async()=>{
   await verifyFactor(3);
   assert.equal(await value(3,'aal1',"select spotivity_private.manages_court('Court A') v"),false);
   const blocked=await value(3,'aal1','select public.get_admin_access() v');
   assert.equal(blocked.can_manage,false);
   assert.deepEqual(blocked.courts,[]);
   assert.deepEqual(blocked.mfa,{ok:false,level:'aal1',enrolled:true,required:true});
   assert.equal((await as(3,'aal1',"select count(*)::int n from public.rezervari where teren='Court A'")).rows[0].n,0,'RLS hides bookings');
   assert.equal(await value(3,'aal2',"select spotivity_private.manages_court('Court A') v"),true);
   assert.equal((await value(3,'aal2','select public.get_admin_access() v')).can_manage,true);
  });

  await t.test('administrator management needs a superadmin with aal2, even before enrolling',async()=>{
   const {hash}=newToken();
   await assert.rejects(()=>as(4,'aal1','select public.admin_create_invitation($1,$2,$3,$4)',['x@example.test','X Y',[courts['Court A']],hash]),/mfa_required/);
   await assert.rejects(()=>as(4,'aal1','select public.admin_list_admins()'),/mfa_required/);
   for(const person of [1,3])
    await assert.rejects(()=>as(person,'aal2','select public.admin_list_admins()'),/Superadmin only/);
   await assert.rejects(()=>anon('select public.admin_list_invitations()'),/permission denied/);
  });

  await t.test('invitation input is validated',async()=>{
   const {hash}=newToken();
   const create=(email,name,ids,h=hash)=>as(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',[email,name,ids,h]);
   await assert.rejects(()=>create('not-an-email','Nume',[courts['Court A']]),/invalid_email/);
   await assert.rejects(()=>create('a@example.test','X',[courts['Court A']]),/invalid_name/);
   await assert.rejects(()=>create('a@example.test','Nume Bun',[]),/invalid_courts/);
   await assert.rejects(()=>create('a@example.test','Nume Bun',['999999']),/invalid_courts/);
   await assert.rejects(()=>create('a@example.test','Nume Bun',[courts['Court A']],'abc'),/invalid_token/);
   await assert.rejects(()=>create('SUPER@example.test','Nume Bun',[courts['Court A']]),/already_superadmin/);
  });

  let aliceToken;
  await t.test('invite, then only the invited confirmed email can accept, once',async()=>{
   const first=newToken(),second=newToken();
   const made=await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',[' Alice@Example.test ','Alice Admin',[courts['Court A'],courts['Court B']],first.hash]);
   assert.equal(made.email,'alice@example.test');
   assert.deepEqual(made.courts,['Court A','Court B']);
   // A second invitation to the same address replaces the first link.
   await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',['alice@example.test','Alice Admin',[courts['Court A']],second.hash]);
   assert.equal((await anon('select public.preview_admin_invitation($1) v',[first.token])).rows[0].v.status,'invalid');
   const preview=(await anon('select public.preview_admin_invitation($1) v',[second.token])).rows[0].v;
   assert.equal(preview.status,'pending');
   assert.equal(preview.email_hint,'a****@example.test');
   assert.deepEqual(preview.courts,['Court A']);
   assert.equal((await anon("select public.preview_admin_invitation('short') v")).rows[0].v.status,'invalid');

   await assert.rejects(()=>as(1,'aal1','select public.accept_admin_invitation($1)',[first.token]),/invitation_invalid/);
   await assert.rejects(()=>as(1,'aal1','select public.accept_admin_invitation($1)',[newToken().token]),/invitation_invalid/);
   await assert.rejects(()=>as(2,'aal1','select public.accept_admin_invitation($1)',[second.token]),
    error=>/email_mismatch/.test(error.message)&&error.detail==='a****@example.test');
   await assert.rejects(()=>anon('select public.accept_admin_invitation($1)',[second.token]),/permission denied/);
   const accepted=await value(1,'aal1','select public.accept_admin_invitation($1) v',[second.token]);
   assert.deepEqual(accepted,{accepted:true,courts:['Court A']});
   const row=(await root('select terenuri,is_super,mfa_required,nume_admin from public.users_admin where user_id=$1',[uid(1)])).rows[0];
   assert.deepEqual(row,{terenuri:'Court A',is_super:false,mfa_required:true,nume_admin:'Alice Admin'});
   await assert.rejects(()=>as(1,'aal1','select public.accept_admin_invitation($1)',[second.token]),/invitation_invalid/,'Single use');
   aliceToken=second.token;
  });

  await t.test('a new administrator has no rights until MFA (aal2)',async()=>{
   assert.equal(await value(1,'aal1',"select spotivity_private.manages_court('Court A') v"),false);
   const access=await value(1,'aal1','select public.get_admin_access() v');
   assert.equal(access.can_manage,false);
   assert.deepEqual(access.mfa,{ok:false,level:'aal1',enrolled:false,required:true});
   assert.equal(await value(1,'aal2',"select spotivity_private.manages_court('Court A') v"),true);
   assert.equal(await value(1,'aal2',"select spotivity_private.manages_court('Court B') v"),false);
  });

  await t.test('an existing administrator accepting a new invitation gains the extra courts',async()=>{
   const extra=newToken();
   await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',['alice@example.test','Alice Admin',[courts['Court B']],extra.hash]);
   await value(1,'aal1','select public.accept_admin_invitation($1) v',[extra.token]);
   assert.equal((await root('select terenuri from public.users_admin where user_id=$1',[uid(1)])).rows[0].terenuri,'Court A,Court B');
  });

  await t.test('expired, revoked and unconfirmed cases are refused',async()=>{
   const late=newToken(),revoked=newToken(),pending=newToken();
   await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',['carol@example.test','Carol C',[courts['Court A']],late.hash]);
   await root("update spotivity_private.admin_invitations set created_at=now()-interval '4 days',expires_at=now()-interval '1 day' where token_hash=$1",[late.hash]);
   assert.equal((await anon('select public.preview_admin_invitation($1) v',[late.token])).rows[0].v.status,'expired');
   await assert.rejects(()=>as(5,'aal1','select public.accept_admin_invitation($1)',[late.token]),/invitation_expired/);

   const made=await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',['carol@example.test','Carol C',[courts['Court A']],revoked.hash]);
   await assert.rejects(()=>as(3,'aal2','select public.admin_revoke_invitation($1)',[made.id]),/Superadmin only/);
   assert.equal((await value(4,'aal2','select public.admin_revoke_invitation($1) v',[made.id])).revoked,true);
   await assert.rejects(()=>value(4,'aal2','select public.admin_revoke_invitation($1) v',[made.id]),/invitation_not_pending/);
   await assert.rejects(()=>as(5,'aal1','select public.accept_admin_invitation($1)',[revoked.token]),/invitation_invalid/);

   await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',['pending@example.test','Pending P',[courts['Court A']],pending.hash]);
   await assert.rejects(()=>as(6,'aal1','select public.accept_admin_invitation($1)',[pending.token]),/email_unconfirmed/);
   assert.equal((await root('select count(*)::int n from public.users_admin where user_id in ($1,$2)',[uid(5),uid(6)])).rows[0].n,0);

   const list=await value(4,'aal2','select public.admin_list_invitations() v');
   const statuses=Object.groupBy(list,item=>item.email);
   // The expired link was replaced (revoked) by the next invitation to carol.
   assert.deepEqual(statuses['carol@example.test'].map(i=>i.status),['revoked','revoked']);
   assert.equal(statuses['pending@example.test'][0].status,'pending');
   assert.equal(statuses['pending@example.test'][0].created_by,'super@example.test');
   assert.equal(JSON.stringify(list).includes('token'),false,'No token or hash leaves the database');
  });

  await t.test('the browser cannot create superadmins or lower the MFA requirement',async()=>{
   await assert.rejects(()=>as(4,'aal2',"insert into public.users_admin(nume_admin,email,is_super,terenuri) values('C','carol@example.test',true,'ALL')"),/only from SQL/);
   await assert.rejects(()=>as(4,'aal2','update public.users_admin set is_super=true where user_id=$1',[uid(3)]),/only from SQL/);
   await assert.rejects(()=>as(4,'aal2','update public.users_admin set mfa_required=false where user_id=$1',[uid(1)]),/only from SQL/);
   await as(4,'aal2',"insert into public.users_admin(nume_admin,email,is_super,terenuri,mfa_required) values('Carol','carol@example.test',false,'Court B',false)");
   assert.equal((await root('select mfa_required from public.users_admin where user_id=$1',[uid(5)])).rows[0].mfa_required,true);
   // The owner, from SQL (no Auth user), still can.
   await root('update public.users_admin set mfa_required=false where user_id=$1',[uid(5)]);
   assert.equal((await root('select mfa_required from public.users_admin where user_id=$1',[uid(5)])).rows[0].mfa_required,false);
  });

  await t.test('listing, MFA reset and revoking administrators',async()=>{
   const admins=await value(4,'aal2','select public.admin_list_admins() v');
   const byEmail=Object.fromEntries(admins.map(a=>[a.email,a]));
   assert.equal(byEmail['super@example.test'].is_me,true);
   assert.equal(byEmail['admin@example.test'].mfa_enrolled,true);
   assert.deepEqual(byEmail['alice@example.test'].courts,['Court A','Court B']);

   await assert.rejects(()=>as(4,'aal2','select public.admin_reset_mfa($1,$2)',[uid(4),'super@example.test']),/own_account/);
   await assert.rejects(()=>as(4,'aal2','select public.admin_reset_mfa($1,$2)',[uid(3),'wrong@example.test']),/confirmation/);
   assert.deepEqual(await value(4,'aal2','select public.admin_reset_mfa($1,$2) v',[uid(3),'admin@example.test']),{reset:true,factors_removed:1});
   assert.equal((await root('select mfa_required from public.users_admin where user_id=$1',[uid(3)])).rows[0].mfa_required,true);
   assert.equal(await value(3,'aal1',"select spotivity_private.manages_court('Court A') v"),false,'Must enroll again');

   await assert.rejects(()=>as(4,'aal2','select public.admin_revoke_admin($1,$2)',[uid(4),'super@example.test']),/own_account/);
   await assert.rejects(()=>as(4,'aal2','select public.admin_revoke_admin($1,$2)',[uid(1),'bob@example.test']),/confirmation/);
   assert.deepEqual(await value(4,'aal2','select public.admin_revoke_admin($1,$2) v',[uid(1),'ALICE@example.test']),{revoked:true,email:'alice@example.test'});
   assert.equal((await root('select count(*)::int n from public.users_admin where user_id=$1',[uid(1)])).rows[0].n,0);
   assert.equal((await value(1,'aal2','select public.get_admin_access() v')).can_manage,false);
   await assert.rejects(()=>as(1,'aal1','select public.accept_admin_invitation($1)',[aliceToken]),/invitation_invalid/);
  });

  await t.test('every change is in the audit log, readable only by the superadmin',async()=>{
   const log=await value(4,'aal2','select public.admin_list_audit(200) v');
   const actions=new Set(log.map(item=>item.action));
   for(const action of ['admin_added','admin_updated','admin_removed','invitation_created','invitation_revoked','invitation_accepted','mfa_reset'])
    assert.ok(actions.has(action),action);
   assert.ok(log.some(item=>item.action==='admin_updated'&&item.actor==='SQL / sistem'));
   assert.ok(log.some(item=>item.action==='invitation_accepted'&&item.actor==='alice@example.test'));
   await assert.rejects(()=>as(3,'aal2','select public.admin_list_audit(10)'),/Superadmin only/);
  });

  await t.test('older RPCs that read the superadmin flag directly also need MFA',async()=>{
   const rows=(await root(`select p.oid::regprocedure::text sig,p.prosrc src,p.prosecdef d,p.proconfig c,
     has_function_privilege('authenticated',p.oid,'execute') g,has_function_privilege('anon',p.oid,'execute') a
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosrc ~* 'into\\s+super'`)).rows;
   assert.equal(rows.length,7);
   for(const row of rows){
    assert.ok(row.src.includes('is_super is true and spotivity_private.admin_mfa_ok() into super'),row.sig);
    assert.deepEqual([row.d,row.c,row.g,row.a],[true,['search_path=""'],true,false],row.sig);
   }
   // Superadmin enrolled, aal1: treated as an ordinary administrator without courts.
   await verifyFactor(4);
   assert.deepEqual(await value(4,'aal1','select public.list_customer_booking_restrictions() v'),
    await value(3,'aal1','select public.list_customer_booking_restrictions() v'));
   await assert.rejects(()=>as(4,'aal1',"select public.set_customer_booking_restriction(gen_random_uuid(),7,false,true,'')"),/Only a superadministrator/);
   assert.equal((await value(4,'aal1','select public.list_late_cancellations(30) v')).scope,'assigned_courts');
   assert.equal((await value(4,'aal2','select public.list_late_cancellations(30) v')).scope,'all');
   await root('delete from auth.mfa_factors where user_id=$1',[uid(4)]);
   // Court requests need MFA for an enrolled administrator.
   await verifyFactor(3);
   await assert.rejects(()=>as(3,'aal1',"select public.request_new_sport_court(gen_random_uuid(),'Teren X','Volei',100,null,null,null)"),/mfa_required/);
   await assert.rejects(()=>as(3,'aal2',"select public.request_new_sport_court(gen_random_uuid(),'Teren X','Volei',100,null,null,null)"),error=>!/mfa_required/.test(error.message));
   await root('delete from auth.mfa_factors where user_id=$1',[uid(3)]);
  });

  await t.test('rate limit and privileges',async()=>{
   for(let i=0;i<30;i++){
    const count=(await root("select count(*)::int n from spotivity_private.admin_invitations where created_by=$1 and created_at>now()-interval '24 hours'",[uid(4)])).rows[0].n;
    if(count>=30)break;
    await value(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4) v',[`bulk${i}@example.test`,'Bulk User',[courts['Court A']],newToken().hash]);
   }
   await assert.rejects(()=>as(4,'aal2','select public.admin_create_invitation($1,$2,$3,$4)',['one-more@example.test','One More',[courts['Court A']],newToken().hash]),/rate_limited/);
   for(const role of ['anon','authenticated','service_role'])
    for(const table of ['spotivity_private.admin_invitations','spotivity_private.admin_audit_log'])
     assert.equal((await root("select has_table_privilege($1,$2,'select') v",[role,table])).rows[0].v,false,`${role} ${table}`);
   for(const fn of ['spotivity_private.admin_mfa_ok()','spotivity_private.has_verified_mfa(uuid)','spotivity_private.admin_audit(text,text,uuid,jsonb)'])
    assert.equal((await root("select has_function_privilege('authenticated',$1,'execute') v",[fn])).rows[0].v,false,fn);
   assert.equal((await root("select has_function_privilege('anon','public.preview_admin_invitation(text)','execute') v")).rows[0].v,true);
   assert.equal((await root("select has_function_privilege('anon','public.accept_admin_invitation(text)','execute') v")).rows[0].v,false);
   assert.equal((await root("select has_function_privilege('authenticated','spotivity_private.is_super_admin()','execute') v")).rows[0].v,true,'Existing grants kept');
  });
 }finally{await pg.close();}
});
