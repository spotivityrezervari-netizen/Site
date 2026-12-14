// Real Chromium + pinned Supabase SDK + disposable PostgreSQL/RLS (058 columns and
// guard). Every hosted Auth, REST and Storage request is intercepted; no live writes.
// A base admin ticks facilities and adds/removes gallery photos in "Setări bază".
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const {createFixture,uid,host}=require('./club-request-fixture.cjs');
const base=process.env.SITE_BASE_URL||'http://127.0.0.1:8096/';
const bucket='poze_baze_sportive';
let checks=0;
const pass=label=>{checks++;console.log('PASS',label);};

async function login(page,email){
  if(await page.locator('#btn-top-cont').isVisible())await page.locator('#btn-top-cont').click();
  else{if(!await page.locator('#home-mobile-menu').isVisible())await page.locator('#btn-mobile-menu').click();await page.locator('#home-mobile-menu [data-profile-target]').click();}
  await page.locator('#modal-auth').waitFor({state:'visible'});
  await page.locator('#login-email').fill(email);await page.locator('#login-parola').fill('fixture-password');
  await page.locator('#btn-executa-login').click();await page.locator('#modal-auth').waitFor({state:'hidden'});await page.waitForLoadState('networkidle');
}
async function editor(page){
  await page.locator('#owner-home').waitFor({state:'visible'});
  const open=page.locator('#owner-home-bases [data-owner-action="base"]').first();
  await open.waitFor({state:'visible'});await open.click();
  await page.locator('#admin-baza-form').waitFor({state:'visible'});
}

(async()=>{
  const fixture=await createFixture();let browser;
  const {pg,root,objects}=fixture;
  const own=uid(1901);
  const png=readFileSync(join(__dirname,'fixtures','photo-256.png'));
  const errors=[],contexts=[];
  const row=()=>root(async()=>(await pg.query('select facilitati,galerie,poza,poza_profil from public.baze_sportive where id=$1',[own])).rows[0]);
  try{
    // 058 without its version prerequisites (the browser fixture stops at 046).
    const migration=readFileSync(join(__dirname,'..','058_base_facilities_gallery.sql'),'utf8')
      .replace(/do \$guard\$[\s\S]*?\$guard\$;/,'').replace(/insert into spotivity_private\.migrations[^;]*;/,'');
    await root(async()=>{
      await pg.exec(migration);
      await pg.query("insert into public.baze_sportive(id,nume,oras,descriere) values($1,'Club Galerie','Cluj-Napoca','Descriere de test')",[own]);
      await pg.query('update public.terenuri set baza_sportiva_id=$1 where nume=$2',[own,'Court A']);
      await pg.query('insert into public.baze_sportive_admini(baza_id,user_id) values($1,$2)',[own,uid(3)]);
    });
    const launch={executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true};
    browser=await chromium.launch(launch);
    const html=readFileSync(join(__dirname,'../../index.html'),'utf8');
    const sdkTag=html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^\"]+)" integrity="(sha384-[^\"]+)"/);assert.ok(sdkTag);
    const sdk=execFileSync('curl',['--fail','--location','--silent','--show-error','--max-time','30',sdkTag[1]],{maxBuffer:2*1024*1024});
    assert.equal('sha384-'+createHash('sha384').update(sdk).digest('base64'),sdkTag[2]);
    const context=await browser.newContext({timezoneId:'Europe/Bucharest',viewport:{width:390,height:844}});contexts.push(context);
    await context.route(sdkTag[1],r=>r.fulfill({status:200,contentType:'application/javascript',body:sdk,headers:{'access-control-allow-origin':'*'}}));
    await context.route(url=>url.hostname===host||url.hostname.endsWith('.supabase.co'),route=>fixture.browserRoute(route));
    await context.routeWebSocket(url=>url.hostname===host||url.hostname.endsWith('.supabase.co'),ws=>ws.close());
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
    await page.goto(base,{waitUntil:'networkidle'});await login(page,'admin@example.test');await editor(page);

    // Facilities: ticked boxes are saved with the description, in the reviewed order.
    await page.locator('#admin-baza-facilities-section').waitFor({state:'visible'});
    assert.equal(await page.locator('#baza-facilitati input[data-facility]').count(),12);
    await page.locator('#baza-facilitati input[data-facility="parcare"]').check();
    await page.locator('#baza-facilitati input[data-facility="vestiare"]').check();
    await page.locator('#baza-descriere').fill('Descriere nouă');
    await page.locator('#btn-salveaza-baza').click();
    await page.waitForFunction(()=>document.getElementById('admin-baza-status').textContent.includes('salvată'));
    assert.deepEqual((await row()).facilitati,['vestiare','parcare']);
    await editor(page);
    assert.equal(await page.locator('#baza-facilitati input[data-facility="vestiare"]').isChecked(),true);
    assert.equal(await page.locator('#baza-facilitati input[data-facility="bar"]').isChecked(),false);
    pass('a base admin saves facilities with the description and sees them ticked again');

    // Gallery: two photos at once, then one removed (and its file deleted).
    await page.locator('#admin-baza-gallery-section').waitFor({state:'visible'});
    assert.equal(await page.locator('#btn-baza-galerie-add').isDisabled(),true);
    await page.locator('#baza-galerie-file').setInputFiles([{name:'a.png',mimeType:'image/png',buffer:png},{name:'b.png',mimeType:'image/png',buffer:png}]);
    await page.locator('#btn-baza-galerie-add').click();
    await page.waitForFunction(()=>document.getElementById('admin-baza-gallery-status').textContent.includes('adăugate'));
    const added=(await row()).galerie;assert.equal(added.length,2);
    for(const path of added){assert.match(path,new RegExp('^'+own+'/[0-9a-f-]{36}\\.png$'));assert.ok(objects.has(bucket+'/'+path));}
    assert.equal(await page.locator('#baza-galerie-list img').count(),2);
    assert.equal(await page.locator('#baza-galerie-count').textContent(),'2 din 8 fotografii');
    await page.locator(`[data-gallery-remove="${added[0]}"]`).click();
    await page.waitForFunction(()=>document.getElementById('admin-baza-gallery-status').textContent.includes('eliminată'));
    assert.deepEqual((await row()).galerie,[added[1]]);
    assert.equal(objects.has(bucket+'/'+added[0]),false);assert.ok(objects.has(bucket+'/'+added[1]));
    pass('gallery photos upload into the base folder, list in the editor and are removed with their file');

    // Wrong type or more than 8 photos are refused before any upload.
    const before=[...objects.keys()].length;
    await page.locator('#baza-galerie-file').setInputFiles({name:'x.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
    await page.locator('#btn-baza-galerie-add').click();
    await page.waitForFunction(()=>document.getElementById('admin-baza-gallery-status').textContent.includes('5 MB'));
    await page.locator('#baza-galerie-file').setInputFiles(Array.from({length:8},(_,i)=>({name:`p${i}.png`,mimeType:'image/png',buffer:png})));
    await page.locator('#btn-baza-galerie-add').click();
    await page.waitForFunction(()=>document.getElementById('admin-baza-gallery-status').textContent.includes('cel mult 8'));
    assert.equal([...objects.keys()].length,before);assert.equal((await row()).galerie.length,1);
    pass('SVG files and a ninth photo are refused before any upload');

    for(const width of[320,390,768,1440]){
      await page.setViewportSize({width,height:width<768?844:1000});
      const fit=await page.locator('#admin-baza-gallery-section').evaluate(node=>({page:document.documentElement.scrollWidth,right:node.getBoundingClientRect().right}));
      assert.ok(fit.page<=width+1&&fit.right<=width+1,`${width}: ${JSON.stringify(fit)}`);
    }
    pass('the gallery editor fits 320, 390, 768 and 1440 px');
    assert.deepEqual(errors,[]);
    console.log(`\n${checks} base gallery browser checks passed.`);
  }finally{
    for(const context of contexts)await context.close();
    if(browser)await browser.close();
    await fixture.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
