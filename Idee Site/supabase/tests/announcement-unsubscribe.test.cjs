// Real PostgreSQL (PGlite), disposable state only. No hosted Auth, Make or mail.
// 061: unsubscribing from client announcements. Signed personal links, the client audience without
// unsubscribed accounts, the footer and List-Unsubscribe values in the claim (clients only), the
// account switch, private secret, and a clean revert to 029/030.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const directory=join(__dirname,'..');
const MIGRATION=readFileSync(join(directory,'061_announcement_unsubscribe.sql'),'utf8');
const REVERT=readFileSync(join(directory,'rollback','061_revert.sql'),'utf8');
const clientKey='clients-fixture-'+'c'.repeat(64),adminKey='admins-fixture-'+'a'.repeat(64);
const fingerprint='f'.repeat(64);

test('announcement unsubscribe (061)',async t=>{
 const pg=new PGlite();
 try{
  await pg.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
  await pg.exec(`alter table auth.users add column created_at timestamptz not null default now(),add column last_sign_in_at timestamptz,
   add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean not null default false;
   alter table public.users_admin add column created_at timestamptz not null default now();`);
  for(const file of readdirSync(directory).filter(name=>/^\d{3}_.*\.sql$/.test(name)&&Number(name.slice(0,3))>=1&&Number(name.slice(0,3))<=60).sort()){
   if(file.startsWith('060_'))await pg.exec(readFileSync(join(__dirname,'prod-legacy-storage-policies.sql'),'utf8'));
   await pg.exec(readFileSync(join(directory,file),'utf8'));
  }
  await pg.exec(`insert into auth.users(id,email,email_confirmed_at) values('${uid(5)}','carol@example.test',now());
   delete from public.clienti where user_id in ('${uid(1)}','${uid(2)}','${uid(5)}') or email in ('alice@example.test','bob@example.test');
   insert into public.clienti(nume,email,telefon,user_id) values('Alice','alice@example.test','111','${uid(1)}'),('Bob','bob@example.test','222','${uid(2)}'),
    ('Carol','carol@example.test','555','${uid(5)}');`);
  const root=async(sql,args=[])=>{await pg.exec("reset role;select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false),set_config('request.headers','{}',false)");return pg.query(sql,args);};
  const as=async(person,sql,args=[],key=null)=>{
   await root('select 1');
   await pg.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false),set_config('request.headers',$3,false)",
    [person?uid(person):'',person?JSON.stringify({sub:uid(person),role:'authenticated',aal:'aal1'}):'',JSON.stringify(key?{'x-spotivity-announcement-key':key}:{})]);
   await pg.exec(`set role ${person?'authenticated':'anon'}`);
   return pg.query(sql,args);
  };
  const audience=async(a='clients')=>(await root('select user_id from spotivity_private.announcement_audience($1) order by user_id',[a])).rows.map(r=>r.user_id);
  const code=async(promise,expected)=>{await assert.rejects(promise,error=>{assert.equal(error.code,expected,error.message);return true;});};

  await pg.exec(MIGRATION);
  for(const [a,k] of [['clients',clientKey],['admins',adminKey]])
   await root("insert into spotivity_private.announcement_credentials(audience,token_hash,enabled)values($1,encode(sha256(convert_to($2,'UTF8')),'hex'),true)",[a,k]);
  const token=async person=>(await root('select spotivity_private.announcement_unsubscribe_token($1) v',[uid(person)])).rows[0].v;
  const unsubscribe=(tok,subscribed=false)=>as(null,'select public.announcement_unsubscribe($1,$2) v',[tok,subscribed]);
  let campaigns=0;
  async function campaign(aud,people){
   const id=uid(9000+(++campaigns));
   await root(`insert into spotivity_private.announcement_campaigns(id,audience,subject,message,fingerprint,recipient_count,status,approved_at,approved_until)
    values($1,$2,'Program de sărbători','Bazele au program redus.',$3,$4,'approved',now()-interval '1 minute',now()+interval '1 day')`,[id,aud,fingerprint,people.length]);
   const rows=[];
   for(const p of people)rows.push((await root(`insert into spotivity_private.announcement_recipients(campaign_id,user_id,to_email)
    select $1,u.id,lower(u.email) from auth.users u where u.id=$2 returning id`,[id,uid(p)])).rows[0].id);
   return {id,rows};
  }
  const claim=(aud,c,r,key)=>as(null,'select public.announcement_claim($1,$2,$3) v',[aud,c.id,r],key).then(x=>x.rows[0].v);

  await t.test('the link is personal, signed and stable; anyone can use it without an account',async()=>{
   const a=await token(1),b=await token(2);
   assert.match(a,new RegExp(`^${uid(1)}\\.[0-9a-f]{32}$`));
   assert.notEqual(a.split('.')[1],b.split('.')[1]);
   assert.equal(await token(1),a);
   assert.deepEqual(await audience(),[uid(1),uid(2),uid(5)]);
   assert.deepEqual((await unsubscribe(a)).rows[0].v,{ok:true,subscribed:false});
   assert.deepEqual((await unsubscribe(a)).rows[0].v,{ok:true,subscribed:false},'twice is fine');
   assert.deepEqual(await audience(),[uid(2),uid(5)]);
   assert.deepEqual(await audience('admins'),[uid(3),uid(4)],'administrator announcements are not affected');
  });
  await t.test('a changed, borrowed or malformed link is refused and changes nothing',async()=>{
   const b=await token(2);
   for(const bad of [b.slice(0,-1)+(b.endsWith('0')?'1':'0'),`${uid(2)}.${(await token(5)).split('.')[1]}`,'x',`${uid(2)}`,'','<script>',b.toUpperCase()])
    await code(unsubscribe(bad),'22023');
   await code(unsubscribe(null),'22023');
   assert.deepEqual(await audience(),[uid(2),uid(5)]);
  });
  await t.test('the same link subscribes again',async()=>{
   assert.deepEqual((await unsubscribe(await token(1),true)).rows[0].v,{ok:true,subscribed:true});
   assert.deepEqual(await audience(),[uid(1),uid(2),uid(5)]);
   await unsubscribe(await token(1));
  });
  await t.test('client announcements carry the footer link and the one-click header values',async()=>{
   const c=await campaign('clients',[2]);
   const mail=await claim('clients',c,c.rows[0],clientKey);
   const tok=await token(2);
   assert.equal(mail.send,true);
   assert.equal(mail.unsubscribe_url,`https://spotivity.ro/dezabonare/?t=${tok}`);
   assert.equal(mail.list_unsubscribe,`<https://ndubcdwohqzgxpuiowye.supabase.co/functions/v1/announcement-unsubscribe?t=${tok}>`);
   assert.equal(mail.list_unsubscribe_post,'List-Unsubscribe=One-Click');
   assert.ok(mail.html.includes(`<a href="https://spotivity.ro/dezabonare/?t=${tok}" style="color:#526052">Dezabonează-te</a>`));
   assert.ok(mail.html.endsWith('</td></tr></table></td></tr></table></body></html>')&&mail.html.split('Dezabonează-te').length===2);
   assert.ok(mail.text.endsWith(`Dezabonează-te: https://spotivity.ro/dezabonare/?t=${tok}`));
   assert.match(mail.html,/Program de sărbători/);
  });
  await t.test('an account that unsubscribed after approval is skipped, not emailed',async()=>{
   const c=await campaign('clients',[5]);
   await unsubscribe(await token(5));
   const mail=await claim('clients',c,c.rows[0],clientKey);
   assert.deepEqual([mail.send,mail.status],[false,'audience_changed']);
   assert.equal((await root('select status,skip_reason from spotivity_private.announcement_recipients where id=$1',[c.rows[0]])).rows[0].skip_reason,'audience_changed');
   await unsubscribe(await token(5),true);
  });
  await t.test('administrator announcements stay as they were: no footer, no headers',async()=>{
   const c=await campaign('admins',[3]);
   const mail=await claim('admins',c,c.rows[0],adminKey);
   assert.equal(mail.send,true);
   assert.equal(mail.unsubscribe_url,null);assert.equal(mail.list_unsubscribe,null);assert.equal(mail.list_unsubscribe_post,null);
   assert.doesNotMatch(mail.html,/Dezabon/);
  });
  await t.test('a signed-in client switches announcements off and on; others cannot',async()=>{
   assert.equal((await as(2,'select public.my_announcement_subscription() v')).rows[0].v,true);
   assert.equal((await as(2,'select public.set_my_announcement_subscription(false) v')).rows[0].v,false);
   assert.equal((await as(2,'select public.my_announcement_subscription() v')).rows[0].v,false);
   assert.deepEqual(await audience(),[uid(5)]);
   assert.equal((await as(2,'select public.set_my_announcement_subscription(true) v')).rows[0].v,true);
   await code(as(null,'select public.set_my_announcement_subscription(false)'),'42501');
   assert.equal((await as(null,'select public.my_announcement_subscription() v').catch(e=>({rows:[{v:e.code}]}))).rows[0].v,'42501','anonymous callers have no access');
  });
  await t.test('the secret and the list stay private',async()=>{
   for(const person of [null,2,4]){
    await code(as(person,'select secret from spotivity_private.announcement_unsubscribe_secret'),'42501');
    await code(as(person,'select user_id from spotivity_private.announcement_optouts'),'42501');
    await code(as(person,'select spotivity_private.announcement_unsubscribe_token($1)',[uid(2)]),'42501');
   }
   assert.ok((await root('select char_length(secret) n from spotivity_private.announcement_unsubscribe_secret')).rows[0].n>=64);
  });
  await t.test('a deleted account: its link answers without error and nothing is kept',async()=>{
   const tok=await token(5);
   await root('delete from public.clienti where user_id=$1',[uid(5)]);
   await unsubscribe(tok);
   await root('delete from auth.users where id=$1',[uid(5)]);
   assert.equal((await root('select count(*)::int n from spotivity_private.announcement_optouts where user_id=$1',[uid(5)])).rows[0].n,0);
   assert.deepEqual((await unsubscribe(tok)).rows[0].v,{ok:true,subscribed:false});
  });
  await t.test('the guard refuses a second run; the revert restores 029/030 and 061 applies again',async()=>{
   await root('select 1');
   await assert.rejects(pg.exec(MIGRATION),/already applied/);
   await pg.exec('rollback');
   await root('select 1');
   await pg.exec(REVERT);
   assert.equal((await root('select max(version)::int v from spotivity_private.migrations')).rows[0].v,60);
   assert.equal((await root("select to_regclass('spotivity_private.announcement_optouts') v")).rows[0].v,null);
   const c=await campaign('clients',[2]);
   const mail=await claim('clients',c,c.rows[0],clientKey);
   assert.equal(mail.send,true);assert.equal('unsubscribe_url' in mail,false);assert.doesNotMatch(mail.html,/Dezabon/);
   await root('select 1');
   await pg.exec(MIGRATION);
   assert.equal((await root('select max(version)::int v from spotivity_private.migrations')).rows[0].v,61);
  });
 }finally{await pg.close();}
});
