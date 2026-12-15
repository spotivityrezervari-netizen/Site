const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const factory = import(pathToFileURL(path.join(__dirname,'../functions/booking-notifications/handler.ts')).href);
const tokens = import(pathToFileURL(path.join(__dirname,'../functions/_shared/booking-token.ts')).href);
const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const LEASE = 'bbbbbbbb-2222-4222-8222-222222222222';
const BOOKING = 'cccccccc-3333-4333-8333-333333333333';
const SERVICE = 'the-service-role-secret';
const CANCEL_SECRET = 'independent-cancellation-secret-32bytes';
const BOOKING_HOOK = 'https://hook.eu2.make.com/booking12345678901234567890';
const CHAT_HOOK = 'https://hook.eu2.make.com/chat12345678901234567890123';
const PAGES_SITE = 'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/';
const day = '2026-10-25';
const POLICY_WARNING = 'La mai mult de 3 neprezentări sau anulări târzii, riști închiderea contului.';
const lateCancellation = total_count => ({ total_count, threshold: 3, warning: POLICY_WARNING });
function job(kind='booking_created_client', overrides={}) {
  return {
    notification_id: ID,lease_token:LEASE,attempt:1,kind,booking_id:BOOKING,
    recipient:{email:kind.endsWith('owner')?'owner@example.test':'client@example.test',name:'Ana'},
    booking:{id:BOOKING,courtName:'Teren unu',sport:'Fotbal',baseName:'Baza Verde',city:'Cluj-Napoca',dayISO:day,hours:['18:00','19:00'],remainingHours:[],amountRON:200,customerName:'Ana',customerEmail:'client@example.test',customerPhone:'+40 721 123 456'},
    chat:{courtName:'Teren unu',customerName:'Ana',preview:'Aveți vestiar?'},...overrides,
  };
}
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
function request(body={action:'dispatch'}, token=SERVICE, method='POST') {
  return new Request('https://project.supabase.co/functions/v1/booking-notifications',{method,headers:token?{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}:{'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});
}
async function fixture(overrides={}) {
  const calls=[]; const pending=overrides.jobs??[job()];
  const fetch=async(url,options={})=>{
    const endpoint=new URL(url); const headers=new Headers(options.headers);const body=typeof options.body==='string'?JSON.parse(options.body):null;
    const call={url,path:endpoint.pathname,method:options.method,body,headers,redirect:options.redirect};calls.push(call);
    if(overrides.fetch){const response=await overrides.fetch(call,calls);if(response!==undefined)return response;}
    if(endpoint.pathname.endsWith('/get_booking_notification_config')) return json(overrides.settings??{ready:true,booking_webhook_url:BOOKING_HOOK,chat_webhook_url:CHAT_HOOK});
    if(endpoint.pathname.endsWith('/claim_booking_notifications')) return json(pending);
    if(endpoint.pathname.endsWith('/attach_cancellation_token')) return json(true);
    if(endpoint.pathname.endsWith('/finish_booking_notification')) return json(true);
    if(url===BOOKING_HOOK||url===CHAT_HOOK) return new Response('Accepted',{status:200});
    assert.fail(`Unexpected request: ${options.method} ${url}`);
  };
  const {createHandler}=await factory;
  return {handler:createHandler({url:'https://project.supabase.co',serviceKey:SERVICE,cancellationSecret:CANCEL_SECRET,...overrides.config},{fetch,timeoutMs:100,...overrides.dependencies}),calls};
}

test('dispatcher requires exact server authorization and never trusts a public JWT or HTTP GET',async()=>{
  const {handler,calls}=await fixture();
  for(const token of [null,'anon-public-key','eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.','the-service-role-secret-wrong']) assert.equal((await handler(request({action:'dispatch'},token))).status,401);
  assert.equal((await handler(request({},SERVICE,'GET'))).status,405);
  assert.equal(calls.length,0);
});
test('browser production origins do not grant CORS or replace exact notification service authorization',async()=>{
  const {handler,calls}=await fixture();
  for(const origin of ['https://spotivity.ro','https://www.spotivity.ro']) {
    for(const token of [null,'real-user-access-jwt-validated-by-auth','eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.']) {
      const incoming=request({action:'dispatch'},token);incoming.headers.set('Origin',origin);
      const response=await handler(incoming);assert.equal(response.status,401);assert.equal(response.headers.get('Access-Control-Allow-Origin'),null);
    }
    const preflight=await handler(new Request('https://edge.test/booking-notifications',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}}));
    assert.equal(preflight.status,405);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),null);
  }
  assert.equal(calls.length,0);
});
test('unconfigured transport and missing independent production secret leave all jobs queued',async()=>{
  for(const options of [
    {settings:{ready:false,booking_webhook_url:BOOKING_HOOK,chat_webhook_url:CHAT_HOOK}},
    {settings:{ready:true,booking_webhook_url:null,chat_webhook_url:null}},
    {settings:{ready:true,booking_webhook_url:'https://evil.example/steal',chat_webhook_url:null}},
    {config:{cancellationSecret:''}},
    {config:{cancellationSecret:undefined}},
  ]) {
    const {handler,calls}=await fixture(options); const response=await handler(request());
    assert.equal(response.status,200);assert.equal((await response.json()).status,'pending_configuration');
    assert.ok(!calls.some(call=>/claim_booking_notifications|finish_booking_notification/.test(call.path)));
    assert.ok(!calls.some(call=>call.url.startsWith('https://hook.')));
  }
});
test('client receipt derives/attaches only the digest before submitting a deterministic private cancellation link',async()=>{
  const {handler,calls}=await fixture(); const response=await handler(request({action:'dispatch',booking_id:BOOKING}));const result=await response.json();
  assert.equal(response.status,200);assert.deepEqual(result,{status:'submitted',submitted:1,queued:0,blocked:0});
  const claim=calls.find(call=>call.path.endsWith('/claim_booking_notifications'));assert.equal(claim.body.p_booking_id,BOOKING);assert.equal(claim.body.p_lease_seconds,120);
  const attach=calls.find(call=>call.path.endsWith('/attach_cancellation_token'));assert.equal(attach.body.p_booking_id,BOOKING);
  const {deriveBookingCancellationToken,hashCancellationToken}=await tokens;
  const token=await deriveBookingCancellationToken(CANCEL_SECRET,BOOKING);assert.equal(attach.body.p_token_hash,await hashCancellationToken(token));
  assert.ok(!JSON.stringify(attach.body).includes(token));
  const send=calls.find(call=>call.url===BOOKING_HOOK);assert.ok(calls.indexOf(attach)<calls.indexOf(send));
  assert.equal(send.headers.get('X-Spotivity-Notification-Id'),ID);assert.equal(send.headers.get('Authorization'),null);assert.equal(send.redirect,'error');
  assert.equal(send.body.notification_id,ID);assert.equal(send.body.to.email,'client@example.test');assert.match(send.body.text,/18:00\s*–\s*20:00/);
  assert.ok(send.body.text.includes(`#anulare-rezervare=${BOOKING}&token=${token}`));
  assert.ok(!JSON.stringify(send.body).includes(SERVICE));assert.ok(!JSON.stringify(send.body).includes(CANCEL_SECRET));
  const finished=calls.find(call=>call.path.endsWith('/finish_booking_notification'));assert.equal(finished.body.p_outcome,'submitted');assert.equal(finished.body.p_error_code,null);
  assert.ok(!JSON.stringify(result).includes(token));assert.ok(!JSON.stringify(result).includes('client@example.test'));
});
test('owner bookings/cancellations and client cancellation notices contain no raw cancellation credentials',async()=>{
  for(const kind of ['booking_created_owner','booking_cancelled_owner','booking_cancelled_client']){
    const {handler,calls}=await fixture({jobs:[job(kind)]});await handler(request());
    assert.ok(!calls.some(call=>call.path.endsWith('/attach_cancellation_token')));
    const send=calls.find(call=>call.url===BOOKING_HOOK);assert.ok(send);assert.ok(!send.body.html.includes('#anulare-rezervare='));
    if(kind.endsWith('_owner')) assert.ok(send.body.text.includes('+40 721 123 456'));
    if(kind.endsWith('_owner')) assert.ok(!send.body.text.includes(POLICY_WARNING));
  }
});
test('late cancellation uses the existing customer event, authoritative snapshot and one deduplicated submission',async()=>{
  const {handler,calls}=await fixture({jobs:[job('booking_cancelled_client',{late_cancellation:lateCancellation(4)})]});
  const result=await(await handler(request({action:'dispatch',late_cancellation:lateCancellation(999)}))).json();
  assert.deepEqual(result,{status:'submitted',submitted:1,queued:0,blocked:0});
  const sends=calls.filter(call=>call.url===BOOKING_HOOK);assert.equal(sends.length,1);
  const send=sends[0];assert.equal(send.body.kind,'booking_cancelled_client');assert.equal(send.body.notification_id,ID);
  assert.equal(send.headers.get('X-Spotivity-Notification-Id'),ID);
  assert.match(send.body.subject,/^Anulare târzie:/);
  for(const content of [send.body.html,send.body.text]) {
    for(const value of ['a 4-a anulare târzie',POLICY_WARNING,'Teren unu','25 octombrie 2026','18:00–19:00','19:00–20:00'])assert.ok(content.includes(value),value);
    assert.ok(!content.includes('999'));
    assert.ok(!content.includes('#anulare-rezervare='));
  }
  assert.deepEqual(calls.filter(call=>call.path.startsWith('/rest/v1/rpc/')).map(call=>call.path.split('/').at(-1)),['get_booking_notification_config','claim_booking_notifications','finish_booking_notification']);
});
test('ordinary cancellation cannot acquire a late penalty from dispatch input or booking fields',async()=>{
  const ordinary=job('booking_cancelled_client');ordinary.booking.lateCancellation={totalCount:800};ordinary.booking.late_cancellation=lateCancellation(900);
  const {handler,calls}=await fixture({jobs:[ordinary]});
  assert.equal((await(await handler(request({action:'dispatch',late_cancellation:lateCancellation(999)}))).json()).submitted,1);
  const send=calls.find(call=>call.url===BOOKING_HOOK);assert.match(send.body.subject,/^Rezervare anulată:/);
  assert.ok(!send.body.text.includes('anulare târzie'));assert.ok(!send.body.text.includes('Anulări târzii în total'));
  assert.ok(send.body.text.includes(POLICY_WARNING));
});
test('invalid event metadata blocks mail rather than inventing a late count or falling back to ordinary cancellation',async()=>{
  const invalid=[null,[],{},lateCancellation(0),lateCancellation(-1),lateCancellation(1.5),lateCancellation('4'),lateCancellation(Number.MAX_SAFE_INTEGER+1),{...lateCancellation(4),threshold:4},{...lateCancellation(4),warning:'Contul a fost închis.'}];
  for(const metadata of invalid) {
    const {handler,calls}=await fixture({jobs:[job('booking_cancelled_client',{late_cancellation:metadata})]});
    const result=await(await handler(request())).json();assert.equal(result.blocked,1);assert.equal(result.submitted,0);
    assert.ok(!calls.some(call=>call.url===BOOKING_HOOK));
    const finish=calls.find(call=>call.path.endsWith('/finish_booking_notification'));
    assert.equal(finish.body.p_outcome,'blocked');assert.equal(finish.body.p_error_code,'invalid_template_input');
  }
  for(const kind of ['booking_created_client','booking_created_owner','booking_cancelled_owner','chat_client','account_welcome']) {
    const {handler,calls}=await fixture({jobs:[job(kind,{late_cancellation:lateCancellation(4)})]});
    assert.equal((await(await handler(request())).json()).blocked,1);
    assert.ok(!calls.some(call=>call.url===BOOKING_HOOK||call.url===CHAT_HOOK));
  }
});
test('retrying the late cancellation retains the event count and original notification identity',async()=>{
  const pending=job('booking_cancelled_client',{late_cancellation:lateCancellation(3)});
  const {handler,calls}=await fixture({jobs:[pending],fetch:call=>call.url===BOOKING_HOOK?new Response('Retry',{status:503}):undefined});
  for(let attempt=0;attempt<2;attempt++)assert.equal((await(await handler(request())).json()).queued,1);
  const sends=calls.filter(call=>call.url===BOOKING_HOOK);assert.equal(sends.length,2);
  assert.deepEqual(sends[0].body,sends[1].body);
  for(const send of sends){assert.equal(send.body.notification_id,ID);assert.ok(send.body.text.includes('a 3-a anulare târzie'));}
  for(const finish of calls.filter(call=>call.path.endsWith('/finish_booking_notification'))){assert.equal(finish.body.p_notification_id,ID);assert.equal(finish.body.p_outcome,'retry');}
});
test('a partial booking receipt retains the cancellation link for its remaining hour',async()=>{
  const {handler,calls}=await fixture({jobs:[job('booking_created_client',{booking:{...job().booking,hours:['19:00'],amountRON:100}})]});
  assert.equal((await (await handler(request())).json()).submitted,1);
  const send=calls.find(call=>call.url===BOOKING_HOOK);
  assert.match(send.body.text,/19:00\s*–\s*20:00/);assert.ok(!send.body.text.includes('18:00–19:00'));
  assert.ok(send.body.text.includes(`#anulare-rezervare=${BOOKING}&token=`));
  assert.equal(send.body.record.amountRON,100);
});
test('chat uses its separate scenario and carries escaped HTML with the authorized recipient',async()=>{
  const {handler,calls}=await fixture({jobs:[job('chat_owner',{booking_id:null,chat:{courtName:'<Teren>',customerName:'Ana',preview:'<script>private()</script>'}})]});
  const response=await handler(request());assert.equal((await response.json()).status,'submitted');
  const send=calls.find(call=>call.url===CHAT_HOOK);assert.equal(send.body.to.email,'owner@example.test');assert.equal(send.body.booking_id,null);
  assert.ok(send.body.html.includes('&lt;script&gt;private()&lt;/script&gt;'));assert.ok(!send.body.html.includes('<script>'));
  assert.equal(send.body.record.preview,'<script>private()</script>');
});
test('a missing chat scenario does not claim chat jobs',async()=>{
  const {handler,calls}=await fixture({settings:{ready:true,booking_webhook_url:BOOKING_HOOK,chat_webhook_url:null},jobs:[]});
  await handler(request());const claim=calls.find(call=>call.path.endsWith('/claim_booking_notifications'));
  assert.ok(!claim.body.p_kinds.includes('chat_owner'));assert.ok(!claim.body.p_kinds.includes('chat_client'));assert.ok(claim.body.p_kinds.includes('account_welcome'));assert.ok(claim.body.p_kinds.includes('open_match'));assert.ok(claim.body.p_kinds.includes('booking_waitlist'));assert.equal(claim.body.p_kinds.length,8);
});
test('temporary Make errors retry the same stable notification ID and permanent errors block without leaking provider responses',async()=>{
  for(const [status,outcome,errorCode] of [[429,'retry','make_http_429'],[503,'retry','make_http_503'],[400,'blocked','make_rejected']]){
    const {handler,calls}=await fixture({fetch:call=>call.url===BOOKING_HOOK?new Response('Sensitive provider configuration must not be logged',{status}):undefined});
    const response=await handler(request());const body=await response.json();assert.equal(response.status,200);assert.equal(body.status,'queued');
    const finished=calls.find(call=>call.path.endsWith('/finish_booking_notification'));assert.equal(finished.body.p_notification_id,ID);assert.equal(finished.body.p_outcome,outcome);assert.equal(finished.body.p_error_code,errorCode);
    assert.ok(!JSON.stringify(body).includes('Sensitive provider'));assert.ok(!JSON.stringify(finished.body).includes('Sensitive provider'));
  }
});
test('network uncertainty retries with the original ID and an explicit uncertain outcome',async()=>{
  const {handler,calls}=await fixture({fetch:call=>{if(call.url===BOOKING_HOOK) throw new Error('Network failed after remote acceptance');}});
  const response=await handler(request());assert.equal((await response.json()).queued,1);
  const finished=calls.find(call=>call.path.endsWith('/finish_booking_notification'));assert.equal(finished.body.p_error_code,'delivery_uncertain');assert.equal(finished.body.p_outcome,'retry');assert.equal(finished.body.p_notification_id,ID);
});
test('a failed token attachment never sends a nonworking cancellation link',async()=>{
  const {handler,calls}=await fixture({fetch:call=>call.path.endsWith('/attach_cancellation_token')?json({error:'temporarily unavailable'},503):undefined});
  assert.equal((await (await handler(request())).json()).queued,1);assert.ok(!calls.some(call=>call.url===BOOKING_HOOK));
  assert.equal(calls.find(call=>call.path.endsWith('/finish_booking_notification')).body.p_error_code,'database_unavailable');
});
test('malformed template input is blocked without sending any email',async()=>{
  const {handler,calls}=await fixture({jobs:[job('booking_created_owner',{recipient:{email:'victim@example.test\r\nBcc:other@example.test'}})]});
  const result=await (await handler(request())).json();assert.equal(result.blocked,1);
  assert.ok(!calls.some(call=>call.url===BOOKING_HOOK));assert.equal(calls.find(call=>call.path.endsWith('/finish_booking_notification')).body.p_error_code,'invalid_template_input');
});
test('unacknowledged accepted mail remains queued for lease recovery rather than reporting successful submission',async()=>{
  const {handler}=await fixture({fetch:call=>call.path.endsWith('/finish_booking_notification')?json(false):undefined});
  assert.equal((await (await handler(request())).json()).status,'queued');
});
test('invalid request payloads fail before any database or provider access',async()=>{
  for(const body of [{action:'other'},{action:'dispatch',booking_id:'not-a-uuid'},[],null]){
    const {handler,calls}=await fixture();assert.equal((await handler(request(body))).status,400);assert.equal(calls.length,0);
  }
});


test('verified account welcome uses the booking transport and exposes no booking or cancellation capability',async()=>{
  const {handler,calls}=await fixture({jobs:[job('account_welcome',{booking_id:null,booking:undefined,chat:undefined,account:{firstName:'Ana'}})]});
  const result=await(await handler(request())).json();
  assert.equal(result.submitted,1);
  const send=calls.find(call=>call.url===BOOKING_HOOK);
  assert.equal(send.body.kind,'account_welcome');assert.equal(send.body.booking_id,null);
  assert.deepEqual(send.body.record,{firstName:'Ana'});assert.match(send.body.text,/Salut, Ana!/);
  assert.ok(!calls.some(call=>call.path.endsWith('/attach_cancellation_token')));
  assert.ok(!send.body.html.includes('token='));assert.ok(!send.body.html.includes('#anulare-rezervare'));
  assert.ok(!JSON.stringify(send.body).includes(SERVICE));
});

test('client chat notification uses the chat transport, current authorized recipient and secure message reference',async()=>{
  const chat={courtName:'Teren unu',baseName:'Baza Verde',customerName:'Ana',preview:'Răspuns de la bază',messageID:'12345'};
  const {handler,calls}=await fixture({jobs:[job('chat_client',{booking_id:null,booking:undefined,chat})]});
  const result=await(await handler(request())).json();assert.equal(result.submitted,1);
  const claim=calls.find(call=>call.path.endsWith('/claim_booking_notifications'));assert.ok(claim.body.p_kinds.includes('chat_client'));
  const send=calls.find(call=>call.url===CHAT_HOOK);assert.ok(send);assert.equal(send.body.kind,'chat_client');assert.equal(send.body.to.email,'client@example.test');assert.equal(send.body.booking_id,null);
  assert.equal(send.body.record.messageID,'12345');assert.match(send.body.html,/spotivity-action=chat&amp;message=12345/);
  assert.ok(!calls.some(call=>call.path.endsWith('/attach_cancellation_token')));
  for(const secret of [SERVICE,CANCEL_SECRET,'#anulare-rezervare='])assert.ok(!JSON.stringify(send.body).includes(secret));
});


test('database pause remains authoritative with environment webhooks or an explicit true override', async () => {
  for(const config of [{bookingMakeWebhookURL:BOOKING_HOOK},{chatMakeWebhookURL:CHAT_HOOK},{makeWebhookURL:BOOKING_HOOK,notificationsReady:true}]) {
    const {handler,calls}=await fixture({settings:{ready:false,booking_webhook_url:BOOKING_HOOK,chat_webhook_url:CHAT_HOOK},config});
    const result=await(await handler(request())).json();
    assert.equal(result.status,'pending_configuration');
    assert.deepEqual(calls.map(call=>call.path),['/rest/v1/rpc/get_booking_notification_config']);
  }
});

test('environment destinations preserve the other stored scenario and default mail links use the canonical site', async () => {
  const {handler,calls}=await fixture({config:{bookingMakeWebhookURL:BOOKING_HOOK},settings:{ready:true,booking_webhook_url:null,chat_webhook_url:CHAT_HOOK}});
  assert.equal((await(await handler(request())).json()).submitted,1);
  const claim=calls.find(call=>call.path.endsWith('/claim_booking_notifications'));
  assert.ok(claim.body.p_kinds.includes('chat_client'));
  const send=calls.find(call=>call.url===BOOKING_HOOK);
  assert.ok(send.body.html.includes('https://spotivity.ro/#anulare-rezervare='));
  assert.ok(!send.body.html.includes('spotivityrezervari-netizen.github.io'));
});

test('server site override keeps every email app action and cancellation capability on the reviewed Pages path', async () => {
  for(const kind of ['booking_created_client','booking_created_owner','booking_cancelled_client','booking_cancelled_owner','chat_owner','chat_client','account_welcome']) {
    const item=job(kind,{account:{firstName:'Ana'},chat:{courtName:'Teren unu',customerName:'Ana',preview:'Mesaj',messageID:'12345'}});
    if(kind==='booking_cancelled_client')item.late_cancellation=lateCancellation(4);
    const {handler,calls}=await fixture({config:{siteURL:PAGES_SITE},jobs:[item]});
    const result=await(await handler(request({action:'dispatch',siteURL:'https://evil.example/'}))).json();assert.equal(result.submitted,1,kind);
    const send=calls.find(call=>call.url===BOOKING_HOOK||call.url===CHAT_HOOK);
    const links=[...send.body.html.matchAll(/href="([^"]+)"/g)].map(match=>match[1].replaceAll('&amp;','&'));
    const appLinks=links.filter(link=>!link.startsWith('mailto:')&&!link.startsWith('tel:')&&!link.startsWith('https://calendar.google.com/'));
    assert.ok(appLinks.length>0,kind);
    for(const link of appLinks)assert.ok(link.startsWith(PAGES_SITE),`${kind}: ${link}`);
    assert.ok(send.body.html.includes(`${PAGES_SITE}assets/imagini/spotivity-96.png`),kind);
    assert.ok(!send.body.html.includes('https://spotivity.ro/'),kind);
    assert.ok(!send.body.text.includes('https://spotivity.ro/'),kind);
    assert.ok(!send.body.html.includes('evil.example'),kind);
    if(kind==='booking_created_client') {
      const {deriveBookingCancellationToken}=await tokens;
      const token=await deriveBookingCancellationToken(CANCEL_SECRET,BOOKING);
      assert.ok(appLinks.includes(`${PAGES_SITE}#anulare-rezervare=${BOOKING}&token=${token}`));
      assert.ok(appLinks.includes(`${PAGES_SITE}#token=${token}&rezervare=${BOOKING}`));
      const calendar=links.find(link=>link.startsWith('https://calendar.google.com/'));
      assert.ok(new URL(calendar).searchParams.get('details').includes(PAGES_SITE));
    }
  }
});

test('foreign or unsafe server site configuration blocks delivery before attaching cancellation credentials', async () => {
  for(const siteURL of ['https://evil.example/','http://spotivity.ro/','javascript:alert(1)','https://spotivityrezervari-netizen.github.io/Site/Idee%20Site-evil/','https://spotivityrezervari-netizen.github.io/Site/other/','https://user:secret@spotivity.ro/','https://spotivity.ro/%2e%2e/other','https://spotivity.ro/\r\nBcc:evil@example.test']) {
    const {handler,calls}=await fixture({config:{siteURL}});
    const result=await(await handler(request())).json();assert.equal(result.blocked,1,siteURL);assert.equal(result.submitted,0);
    assert.ok(!calls.some(call=>call.url===BOOKING_HOOK||call.url===CHAT_HOOK));
    assert.ok(!calls.some(call=>call.path.endsWith('/attach_cancellation_token')));
    const finish=calls.find(call=>call.path.endsWith('/finish_booking_notification'));
    assert.equal(finish.body.p_outcome,'blocked');assert.equal(finish.body.p_error_code,'invalid_template_input');
  }
});

test('configuration lookup failure never falls back to unpaused environment delivery', async () => {
  const {handler,calls}=await fixture({config:{bookingMakeWebhookURL:BOOKING_HOOK},fetch:call=>call.path.endsWith('/get_booking_notification_config')?json({message:'unavailable'},503):undefined});
  assert.equal((await handler(request())).status,503);
  assert.deepEqual(calls.map(call=>call.path),['/rest/v1/rpc/get_booking_notification_config']);
});

test('attendance warnings and corrections use the existing booking transport and no cancellation capability',async()=>{
 for(const [status,total] of [['no_show',4],['present',0]]){
  const attendance={status,total_count:total,threshold:3,warning:POLICY_WARNING};
  const {handler,calls}=await fixture({jobs:[job('booking_attendance_client',{attendance})]});
  assert.equal((await(await handler(request())).json()).submitted,1);
  const sends=calls.filter(c=>c.url===BOOKING_HOOK);assert.equal(sends.length,1);
  const mail=sends[0].body;assert.equal(mail.to.email,'client@example.test');assert.equal(mail.kind,'booking_attendance_client');
  assert.match(mail.subject,status==='no_show'?/Neprezentare la rezervare/:/Prezență corectată/);
  for(const content of [mail.text,mail.html]){
   assert.ok(content.includes('Abateri în total (neprezentări și anulări târzii)'));
   assert.ok(content.includes('O rezervare se numără cel mult o dată'));
   assert.ok(!content.includes('#anulare-rezervare='));
  }
  assert.ok(!calls.some(c=>c.path.endsWith('/attach_cancellation_token')));
 }
});
test('invalid attendance metadata blocks a notice before any provider request',async()=>{
 for(const attendance of [{status:'unknown',total_count:4,threshold:3,warning:POLICY_WARNING},{status:'no_show',total_count:0,threshold:3,warning:POLICY_WARNING},{status:'no_show',total_count:4,threshold:9,warning:POLICY_WARNING}]){
  const {handler,calls}=await fixture({jobs:[job('booking_attendance_client',{attendance})]});
  assert.equal((await(await handler(request())).json()).blocked,1);
  assert.ok(!calls.some(c=>c.url===BOOKING_HOOK));
 }
});
test('legacy queued cancellation metadata remains compatible and new snapshots include the combined count',async()=>{
 const late={total_count:2,incident_total_count:5,threshold:3,warning:'La mai mult de 3 neprezentări, riști închiderea contului.'};
 const {handler,calls}=await fixture({jobs:[job('booking_cancelled_client',{late_cancellation:late})]});
 assert.equal((await(await handler(request())).json()).submitted,1);
 const mail=calls.find(c=>c.url===BOOKING_HOOK).body;
 assert.ok(mail.text.includes('Anulări târzii în total: 2'));
 assert.ok(mail.text.includes('Abateri în total (neprezentări și anulări târzii): 5'));
 assert.ok(mail.text.includes(POLICY_WARNING));
});
test('open match emails go through the booking scenario with the server-rendered body and no contact data',async()=>{
  const match={id:'11111111-2222-4333-8444-555555555555',event:'no_show',sport:'Fotbal',courtName:'Terenul <1>',baseName:'Baza',city:'Cluj',mapsURL:'',dayISO:'2026-12-05',
    startTime:'18:00',endTime:'20:00',pricePerPlayer:25,playersTotal:10,spotsLeft:0,playerName:'Ana P.',noShowKind:'no_show',
    standing:{strikes:3,limit:3,tier:1,banned_until:'2026-12-19T18:00:00+00:00',permanent:false}};
  const {handler,calls}=await fixture({jobs:[job('open_match',{open_match:match,booking:undefined})]});
  assert.equal((await (await handler(request())).json()).submitted,1);
  const send=calls.find(call=>call.url===BOOKING_HOOK);
  assert.equal(send.body.kind,'open_match');assert.match(send.body.subject,/Neprezentare la meci/);
  assert.ok(send.body.text.includes('3 din 3'));assert.ok(send.body.text.includes('Rezervările la terenuri nu sunt afectate.'));
  assert.ok(send.body.html.includes('Terenul &lt;1&gt;'));assert.equal(send.body.record.id,match.id);
  assert.ok(send.body.text.includes('spotivity-action=open-matches'));
  const bad=await fixture({jobs:[job('open_match',{open_match:{...match,event:'other'},booking:undefined})]});
  assert.equal((await (await bad.handler(request())).json()).blocked,1);assert.ok(!bad.calls.some(call=>call.url===BOOKING_HOOK));
});
test('waiting list emails (059) go through the booking scenario with only the free hours and a link to book them',async()=>{
  const waitlist={entryId:'22222222-3333-4444-8555-666666666666',courtId:'7',courtName:'Terenul <2>',sport:'Tenis',baseName:'Baza',city:'Cluj',mapsURL:'',
    dayISO:'2026-12-20',hours:['18:00','19:00'],pricePerHour:'120'};
  const {handler,calls}=await fixture({jobs:[job('booking_waitlist',{booking_id:null,waitlist,booking:undefined,chat:undefined})]});
  assert.equal((await (await handler(request())).json()).submitted,1);
  const send=calls.find(call=>call.url===BOOKING_HOOK);
  assert.equal(send.body.kind,'booking_waitlist');assert.equal(send.body.booking_id,null);
  assert.match(send.body.subject,/S-au eliberat orele 18:00–19:00, 19:00–20:00 la Terenul <2>/);
  assert.ok(send.body.html.includes('Terenul &lt;2&gt;'));assert.ok(send.body.text.includes('120 lei / oră'));
  assert.ok(send.body.text.includes('spotivity-action=waitlist&entry=22222222-3333-4444-8555-666666666666'));
  assert.equal(send.body.record.entryId,waitlist.entryId);
  assert.ok(!calls.some(call=>call.path.endsWith('/attach_cancellation_token')),'no cancellation capability for someone else’s booking');
  for(const broken of [{waitlist:{...waitlist,entryId:'nope'}},{waitlist:{...waitlist,hours:[]}},{waitlist:{...waitlist,hours:['18:30']}},{waitlist,booking_id:BOOKING},{waitlist:undefined}]){
    const bad=await fixture({jobs:[job('booking_waitlist',{booking_id:null,booking:undefined,chat:undefined,...broken})]});
    assert.equal((await (await bad.handler(request())).json()).blocked,1);assert.ok(!bad.calls.some(call=>call.url===BOOKING_HOOK));
  }
  const smuggled=await fixture({jobs:[job('booking_created_client',{waitlist})]});
  assert.equal((await (await smuggled.handler(request())).json()).blocked,1);
});
