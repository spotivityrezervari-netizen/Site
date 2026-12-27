// Real PostgreSQL (PGlite), disposable state only.
// 062: base administrators receive every court of their base, including later ones.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const newToken=()=>{const token=randomBytes(32).toString('base64url');return{token,hash:createHash('sha256').update(token,'utf8').digest('hex')};};

test('base administrators (062) and rollback',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();
   insert into auth.users(id,email,email_confirmed_at) values('${uid(5)}','carol@example.test',now());`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=61).sort()){
   if(file.startsWith('060_'))await pg.exec(readFileSync(join(__dirname,'prod-legacy-storage-policies.sql'),'utf8'));
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  }
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated',aal:'aal2'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const value=async(...args)=>(await as(...args)).rows[0].v;
  const courtsOf=async()=>(await root('select terenuri v from public.users_admin where user_id=$1',[uid(5)])).rows[0]?.v;
  const migration=readFileSync(join(directory,'062_base_administrators.sql'),'utf8');
  await pg.exec(migration);
  await assert.rejects(()=>pg.exec(migration),/already applied/);
  await pg.exec('rollback');

  const base=async name=>(await root("insert into public.baze_sportive(nume,oras) values($1,'Reghin') returning id v",[name])).rows[0].v;
  const one=await base('Baza Unu'),two=await base('Baza Doi'),empty=await base('Baza Goala');
  await root("update public.terenuri set baza_sportiva_id=$1 where nume='Court A'",[one]);
  const invite=async(email,baseId)=>{const link=newToken();
   const created=await value(4,'select public.admin_create_base_invitation($1,$2,$3,$4) v',[email,'Carol',baseId,link.hash]);
   return{...link,created};};

  await t.test('only the superadmin invites, and only for a base with courts',async()=>{
   await assert.rejects(()=>as(3,'select public.admin_create_base_invitation($1,$2,$3,$4)',['carol@example.test','Carol',one,newToken().hash]),/Superadmin only/);
   await assert.rejects(()=>invite('carol@example.test',empty),/base_without_courts/);
  });

  await t.test('accepting gives every court of the base',async()=>{
   const link=await invite('carol@example.test',one);
   assert.equal(link.created.base_name,'Baza Unu');
   assert.equal((await value(5,'select public.preview_admin_invitation($1) v',[link.token])).base_name,'Baza Unu');
   assert.equal((await value(5,'select public.accept_admin_invitation($1) v',[link.token])).accepted,true);
   assert.equal(await courtsOf(),'Court A');
   assert.equal((await root('select toate_terenurile v from public.baze_sportive_admini where user_id=$1',[uid(5)])).rows[0].v,true);
   const listed=(await value(4,'select public.admin_list_admins() v')).find(row=>row.email==='carol@example.test');
   assert.deepEqual(listed.full_bases,['Baza Unu']);
  });

  await t.test('courts added to or removed from the base follow',async()=>{
   await root("insert into public.terenuri(nume,pret,baza_sportiva_id) values('Court Nou',50,$1)",[one]);
   assert.equal(await courtsOf(),'Court A,Court Nou');
   await root("update public.terenuri set baza_sportiva_id=$1 where nume='Court Nou'",[two]);
   assert.equal(await courtsOf(),'Court A');
  });

  await t.test('a browser cannot grant itself a base',async()=>{
   await assert.rejects(()=>as(5,'insert into public.baze_sportive_admini(baza_id,user_id,toate_terenurile) values($1,$2,true)',[two,uid(5)]));
  });

  await t.test('revoking removes the grant',async()=>{
   await value(4,'select public.admin_revoke_admin($1,$2) v',[uid(5),'carol@example.test']);
   assert.equal(await courtsOf(),undefined);
   await root("insert into public.terenuri(nume,pret,baza_sportiva_id) values('Court Dupa',50,$1)",[one]);
   assert.equal((await root('select count(*)::int v from public.baze_sportive_admini where user_id=$1',[uid(5)])).rows[0].v,0);
  });

  await t.test('rollback restores the earlier functions',async()=>{
   await root('select 1');
   await pg.exec(readFileSync(join(directory,'rollback','062_revert.sql'),'utf8'));
   assert.equal((await root("select to_regprocedure('public.admin_create_base_invitation(text,text,uuid,text)') v")).rows[0].v,null);
   assert.ok(Array.isArray(await value(4,'select public.admin_list_admins() v')));
   await pg.exec('reset role');
   await pg.exec(migration);
  });
 }finally{await pg.close();}
});
