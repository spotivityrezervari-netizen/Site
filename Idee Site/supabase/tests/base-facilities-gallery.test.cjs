// Real PostgreSQL (PGlite), disposable state only. No hosted project is touched.
// 058: facilities and a photo gallery on the public sports-base profile.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const bucket='poze_baze_sportive';

test('base facilities and gallery (058)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  const migration=readFileSync(join(directory,'058_base_facilities_gallery.sql'),'utf8');
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[])=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [uid(person),JSON.stringify({sub:uid(person),role:'authenticated'})]);
   await pg.exec('set role authenticated');
   return pg.query(sql,args);
  };
  const anon=async(sql,args=[])=>{await root('select 1');await pg.exec('set role anon');return pg.query(sql,args);};

  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))<=56).sort())
   await pg.exec(readFileSync(join(directory,file),'utf8'));

  await t.test('refuses to run before 057',async()=>{
   await assert.rejects(pg.exec(migration),/Apply 057 before 058/);await pg.exec('rollback');
  });
  await pg.exec(readFileSync(join(directory,'057_booking_share_links.sql'),'utf8'));

  const guardBefore=(await root("select md5(prosrc) h,proconfig::text c,prosecdef d from pg_proc where oid='spotivity_private.guard_base()'::regprocedure")).rows[0];
  const commentBefore=(await root("select obj_description('public.baze_sportive_admini'::regclass) v")).rows[0].v;
  const functionsBefore=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname<>'guard_base'")).rows[0].h;
  const basesBefore=(await root("select jsonb_agg(to_jsonb(b) order by b.id) v from public.baze_sportive b")).rows[0].v;
  await root('select 1');await pg.exec(migration);

  await t.test('applies once, adds two empty fields and changes no other function',async()=>{
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,58);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname not in ('guard_base','base_facilities_valid','base_gallery_valid')")).rows[0].h;
   assert.equal(after,functionsBefore);
   const rows=(await root("select jsonb_agg(to_jsonb(b)-'facilitati'-'galerie' order by b.id) v,bool_and(facilitati='{}' and galerie='{}') empty from public.baze_sportive b")).rows[0];
   assert.deepEqual(rows.v,basesBefore);assert.equal(rows.empty??true,true);
   await root('select 1');await assert.rejects(pg.exec(migration),/already applied/);await pg.exec('rollback');
   assert.equal((await root("select has_function_privilege('anon','spotivity_private.base_gallery_valid(uuid,text[])','execute') v")).rows[0].v,false);
   assert.equal((await root("select has_function_privilege('anon','spotivity_private.guard_base()','execute') v")).rows[0].v,false);
  });

  // One base managed by the court manager (uid 3), one other base.
  const [own,other]=(await root(`insert into public.baze_sportive(nume,oras) values('Baza A','Suceava'),('Baza B','Cluj-Napoca') returning id`)).rows.map(r=>r.id);
  await root('insert into public.baze_sportive_admini(baza_id,user_id) values($1,$2)',[own,uid(3)]);
  const photo=(base,n)=>`${base}/${uid(n).replace(/^0{8}/,'aaaaaaaa')}.webp`;
  const upload=path=>root('insert into storage.objects(bucket_id,name) values($1,$2)',[bucket,path]);
  const set=(person,field,value,base=own)=>as(person,`update public.baze_sportive set ${field}=$1 where id=$2 returning ${field}`,[value,base]);

  await t.test('a base admin sets known facilities; unknown or repeated keys are refused',async()=>{
   assert.deepEqual((await set(3,'facilitati',['vestiare','dusuri','parcare','nocturna'])).rows[0].facilitati,['vestiare','dusuri','parcare','nocturna']);
   await assert.rejects(set(3,'facilitati',['vestiare','piscina']),/spotivity_base_facilities_valid/);
   await assert.rejects(set(3,'facilitati',['bar','bar']),/spotivity_base_facilities_valid/);
   await assert.rejects(set(3,'facilitati',null),/null value|not-null/);
   assert.deepEqual((await set(3,'facilitati',[])).rows[0].facilitati,[]);
  });

  await t.test('gallery photos must be uploaded, belong to the same base, and number at most 8',async()=>{
   const first=photo(own,1),second=photo(own,2);
   await assert.rejects(set(3,'galerie',[first]),/Upload each sports-base gallery photo/);
   await upload(first);await upload(second);
   assert.deepEqual((await set(3,'galerie',[first,second])).rows[0].galerie,[first,second]);
   const foreign=photo(other,3);await upload(foreign);
   await assert.rejects(set(3,'galerie',[first,foreign]),/own base UUID/);
   await assert.rejects(set(3,'galerie',[first,first]),/spotivity_base_gallery_valid/);
   await assert.rejects(set(3,'galerie',[`${own}/../x.webp`]),/own base UUID/);
   await assert.rejects(set(3,'galerie',[`${own}/${uid(9)}.svg`]),/own base UUID/);
   const nine=Array.from({length:9},(_,i)=>photo(own,10+i));for(const item of nine)await upload(item);
   await assert.rejects(set(3,'galerie',nine),/spotivity_base_gallery_valid/);
   assert.equal((await set(3,'galerie',nine.slice(0,8))).rows[0].galerie.length,8);
   // Removing photos needs no further checks.
   assert.deepEqual((await set(3,'galerie',[nine[0]])).rows[0].galerie,[nine[0]]);
  });

  await t.test('other people cannot edit facilities or gallery; other fields stay protected',async()=>{
   assert.equal((await set(3,'facilitati',['wifi'],other)).rows.length,0,'Base admin of another base edits nothing (RLS hides it or guard refuses)');
   assert.deepEqual((await root('select facilitati from public.baze_sportive where id=$1',[other])).rows[0].facilitati,[]);
   await assert.rejects(as(3,'update public.baze_sportive set nume=$1,facilitati=$2 where id=$3 returning id',['Alt nume',['wifi'],own]),/may edit only a sports-base description, photos and facilities/);
   await assert.rejects(as(1,'update public.baze_sportive set facilitati=$1 where id=$2 returning id',[['wifi'],own]).then(r=>{if(!r.rows.length)throw new Error('not updated');}),/not updated|permission denied|may edit only/);
   await assert.rejects(anon('update public.baze_sportive set facilitati=$1 where id=$2',[['wifi'],own]),/permission denied/);
   assert.deepEqual((await as(4,'update public.baze_sportive set facilitati=$1 where id=$2 returning facilitati',[['wifi','card'],other])).rows[0].facilitati,['wifi','card'],'Superadmin edits any base');
  });

  await t.test('everyone can read the public facilities and gallery of an active base',async()=>{
   for(const column of ['facilitati','galerie'])
    assert.equal((await root("select has_column_privilege('anon','public.baze_sportive',$1,'select') v",[column])).rows[0].v,true,column);
   // A base is public once it has an active court (006); then anyone reads its profile.
   const court=(await root('select id from public.terenuri limit 1')).rows[0].id;
   await root('update public.terenuri set baza_sportiva_id=$1 where id=$2',[other,court]);
   assert.deepEqual((await anon('select facilitati from public.baze_sportive where id=$1',[other])).rows[0].facilitati,['wifi','card']);
  });

  await t.test('rollback/058_revert.sql restores the 017 guard and removes only the two fields',async()=>{
   await root('select 1');await pg.exec(readFileSync(join(directory,'rollback','058_revert.sql'),'utf8'));
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,57);
   assert.deepEqual((await root("select md5(prosrc) h,proconfig::text c,prosecdef d from pg_proc where oid='spotivity_private.guard_base()'::regprocedure")).rows[0],guardBefore);
   assert.equal((await root("select obj_description('public.baze_sportive_admini'::regclass) v")).rows[0].v,commentBefore);
   assert.equal((await root("select count(*)::int n from information_schema.columns where table_schema='public' and table_name='baze_sportive' and column_name in ('facilitati','galerie')")).rows[0].n,0);
   const after=(await root("select md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc),',' order by 1)) h from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','spotivity_private') and p.proname<>'guard_base'")).rows[0].h;
   assert.equal(after,functionsBefore);
   // The base admin can still edit the description afterwards, and 058 can be applied again.
   assert.equal((await as(3,'update public.baze_sportive set descriere=$1 where id=$2 returning id',['Din nou',own])).rows.length,1);
   await root('select 1');await pg.exec(migration);
   assert.equal((await root('select max(version) v from spotivity_private.migrations')).rows[0].v,58);
  });
 }finally{await pg.close();}
});
