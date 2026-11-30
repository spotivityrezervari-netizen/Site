// rollback/053_revert.sql restores the exact pre-053 database objects.
// PGlite only; never run against the hosted project.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const directory=join(__dirname,'..');

test('053 revert restores every function, grant, table, column and trigger',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec('alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false');
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=52).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  const snapshot=async()=>{
   const q=async sql=>(await pg.query(sql)).rows;
   return {
    functions:await q(`select p.oid::regprocedure::text sig,md5(p.prosrc) body,p.prosecdef,p.proconfig,p.proacl::text acl,p.provolatile,
      obj_description(p.oid,'pg_proc') note from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in('public','spotivity_private') order by 1`),
    tables:await q(`select c.oid::regclass::text t,c.relacl::text acl from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in('public','spotivity_private') and c.relkind in('r','v') order by 1`),
    columns:await q(`select table_schema,table_name,column_name,column_default,is_nullable from information_schema.columns
      where table_schema in('public','spotivity_private') order by 1,2,3`),
    triggers:await q(`select tgrelid::regclass::text t,tgname,tgenabled from pg_trigger where not tgisinternal order by 1,2`),
    versions:await q('select version from spotivity_private.migrations order by 1')
   };
  };
  const before=await snapshot();
  await pg.exec(readFileSync(join(directory,'053_admin_invitations_mfa.sql'),'utf8'));
  assert.notDeepEqual(await snapshot(),before);
  await pg.exec(readFileSync(join(directory,'rollback','053_revert.sql'),'utf8'));
  const after=await snapshot();
  assert.deepEqual(after.functions,before.functions);
  assert.deepEqual(after.tables,before.tables);
  assert.deepEqual(after.columns,before.columns);
  assert.deepEqual(after.triggers,before.triggers);
  assert.deepEqual(after.versions,before.versions);
  // And 053 can be applied again afterwards.
  await pg.exec(readFileSync(join(directory,'053_admin_invitations_mfa.sql'),'utf8'));
 }finally{await pg.close();}
});
