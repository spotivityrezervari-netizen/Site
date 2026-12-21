// Exercise the actual public build with its Netlify response headers. The real
// pinned SDK runs in Chromium; all Supabase transport uses disposable SQL/RLS.
const {chromium}=require('playwright');
const {readFileSync,mkdirSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const {servePublicArtifact}=require('./public-artifact-server.cjs');
const {createFixture,host}=require('./club-request-fixture.cjs');
const directory=resolve(process.env.PUBLIC_BUILD_DIR||join(__dirname,'../../../dist'));
const screenshotDir=process.env.SPOTIVITY_TEST_SCREENSHOT_DIR;
let checks=0;
const pass=message=>{checks++;console.log('PASS',message);};

(async()=>{
  const site=await servePublicArtifact({directory});let fixture,browser,legacySite;
  try{
    const response=await fetch(site.url),headers=response.headers,html=await response.text();
    assert.equal(response.status,200);assert.equal(html,readFileSync(join(directory,'index.html'),'utf8'));
    const policy=headers.get('content-security-policy');assert.ok(policy,'Enforced HTTP CSP must be present');
    const directives=new Map(policy.split(';').map(rule=>rule.trim().split(/\s+/)).filter(tokens=>tokens[0]).map(([name,...sources])=>[name,sources]));
    assert.deepEqual(directives.get('default-src'),["'none'"]);
    assert.ok(directives.get('script-src').includes("'self'"));
    assert.ok(!directives.get('script-src').some(source=>["'unsafe-inline'","'unsafe-eval'",'https:','*'].includes(source)));
    assert.deepEqual(directives.get('script-src-attr'),["'none'"]);
    assert.deepEqual(directives.get('base-uri'),["'none'"]);assert.deepEqual(directives.get('object-src'),["'none'"]);
    assert.deepEqual(directives.get('frame-ancestors'),["'none'"]);assert.deepEqual(directives.get('form-action'),["'self'"]);
    assert.equal(headers.get('x-content-type-options'),'nosniff');assert.equal(headers.get('x-frame-options'),'DENY');assert.equal(headers.get('referrer-policy'),'no-referrer');
    assert.match(headers.get('strict-transport-security'),/max-age=31536000/);assert.match(headers.get('permissions-policy'),/geolocation=\(self\)/);
    assert.ok(!html.includes('Content-Security-Policy-Report-Only'));
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, 'Published HTML must not contain inline event attributes');
    pass('the built index is served with enforced CSP, anti-framing, no-referrer, MIME, permissions and HTTPS headers');

    legacySite=await servePublicArtifact({directory,applyHeaders:false});
    const legacyResponse=await fetch(legacySite.url);
    assert.equal(legacyResponse.headers.get('content-security-policy'),null);
    assert.equal(legacyResponse.headers.get('referrer-policy'),null);
    const metaPolicy=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    assert.ok(metaPolicy,'The document must protect hosts without custom response headers');
    const supportedPolicy=policy.split(';').map(rule=>rule.trim()).filter(rule=>rule&&!rule.startsWith('frame-ancestors ')).join('; ');
    assert.equal(metaPolicy[1],supportedPolicy,'Meta CSP must retain every directive supported in a document policy');
    assert.ok(html.indexOf(metaPolicy[0])<html.search(/<(?:script|link|img)\b/i),'CSP must precede every resource');
    assert.match(html,/<meta name="referrer" content="no-referrer">/);
    pass('the document carries the strict supported CSP and no-referrer policy before resources, even without hosting headers');

    const privatePaths=['/AGENTS.md','/README.md','/netlify.toml','/package.json','/admin.html','/.git/config','/_headers','/deploy/netlify/_headers',
      '/scripts/build-public.mjs','/scripts/start-site.sh','/supabase/001_security.sql','/supabase/020_booking_groups.sql',
      '/supabase/tests/schema.sql','/supabase/tests/club-request-fixture.cjs','/supabase/functions/club-applications/handler.ts',
      '/supabase/functions/booking-workflow/handler.ts'];
    for(const path of privatePaths){const result=await fetch(new URL(path,site.url));assert.equal(result.status,404,path);assert.ok(!(await result.text()).includes('create or replace function'),path);}
    pass('documentation, SQL migrations, test fixtures, Edge source, Git metadata and deployment configuration have no public URL');

    const localTags=[...html.matchAll(/<(?:script|link)\b[^>]*>/g)]
      .map(([tag])=>/^<script\b/i.test(tag)||/\brel="(?:stylesheet|icon)"/i.test(tag)?tag.match(/\b(?:src|href)="([^"]+)"/)?.[1]:null)
      .filter(value=>value&&!/^https?:/.test(value));
    assert.ok(localTags.some(path=>path.startsWith('js/modules/public-auth.js')));assert.ok(localTags.some(path=>path.startsWith('js/modules/admin-core.js')));
    for(const path of localTags){const result=await fetch(new URL(path,site.url));assert.equal(result.status,200,path);assert.ok(result.headers.get('content-type')?.startsWith(/\.css(?:\?|$)/.test(path)?'text/css':/\.js(?:\?|$)/.test(path)?'text/javascript':'image/'),path);}
    const sdkTag=html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^\"]+)" integrity="(sha384-[^\"]+)"/);assert.ok(sdkTag);
    assert.ok(directives.get('script-src').includes(sdkTag[1]),'Only the pinned SDK CDN path is allowed');
    const sdk=execFileSync('curl',['--fail','--location','--silent','--show-error','--max-time','30',sdkTag[1]],{maxBuffer:2*1024*1024});
    assert.equal('sha384-'+createHash('sha384').update(sdk).digest('base64'),sdkTag[2]);
    pass('every referenced module, stylesheet and icon exists in the build and the allowed SDK bytes match their pinned SRI');

    fixture=await createFixture();
    const launch={executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true};
    const proxy=process.env.HTTPS_PROXY||process.env.https_proxy;if(proxy){const url=new URL(proxy);launch.proxy={server:url.origin,bypass:'127.0.0.1,localhost'};}
    browser=await chromium.launch(launch);
    const context=await browser.newContext({timezoneId:'Europe/Bucharest',viewport:{width:390,height:844}});
    const errors=[],resourceFailures=[],forbiddenRequests=[],referrerProbes=[];
    await context.addInitScript(()=>{
      window.__deploymentCSP=[];
      document.addEventListener('securitypolicyviolation',event=>window.__deploymentCSP.push({directive:event.effectiveDirective,blocked:event.blockedURI,disposition:event.disposition}));
    });
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if([site.url,legacySite.url].some(local=>url.origin===new URL(local).origin)){
        if(url.searchParams.has('referrer-probe'))referrerProbes.push(req.headers().referer??null);
        return route.continue();
      }
      if(req.url()===sdkTag[1])return route.fulfill({status:200,contentType:'application/javascript',body:sdk,headers:{'access-control-allow-origin':'*'}});
      if(url.hostname===host){
        if(url.pathname==='/auth/v1/settings')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({external:{google:false}}),headers:{'access-control-allow-origin':'*'}});
        return fixture.browserRoute(route);
      }
      forbiddenRequests.push(req.url());return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(url=>url.hostname.endsWith('.supabase.co'),socket=>socket.close());
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
    page.on('response',response=>{if(new URL(response.url()).origin===new URL(site.url).origin&&response.status()>=400)resourceFailures.push(response.url());});
    await page.goto(site.url,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>typeof window.SpotivityModules?.publicAuth==='function'&&typeof window.SpotivityModules?.adminCore==='function'&&typeof window.SpotivityBooking?.create==='function');
    await page.locator('#sport-fotbal .home-hero-art img').evaluate(image=>image.decode());
    assert.deepEqual(await page.evaluate(()=>window.__deploymentCSP),[],'Existing startup must not generate CSP violations');
    // Each language has its own address; the English home is translated before JavaScript runs.
    await page.goto(site.url+'en/',{waitUntil:'networkidle'});await page.waitForFunction(()=>window.lang==='en');
    assert.equal(await page.locator('#home-nav-search-input').getAttribute('placeholder'),'Court or centre');
    assert.deepEqual(await page.evaluate(()=>window.__deploymentCSP),[],'The English home starts without CSP violations');
    await page.goto(site.url+'ro/sporturi/fotbal/',{waitUntil:'networkidle'});await page.waitForFunction(()=>window.lang==='ro');
    await page.evaluate(()=>{window.__sameDocument=true;});
    await page.locator('button.card-sport[data-sport="Fotbal"]').click();await page.locator('#modal-terenuri').waitFor({state:'visible'});
    assert.equal(page.url(),site.url+'ro/sporturi/fotbal/');
    assert.equal(await page.evaluate(()=>window.__sameDocument),true,'The sport page opens the court chooser directly without another page');
    await page.locator('.card-teren-poza').filter({hasText:'Court A'}).click();await page.locator('#modal-rezervare').waitFor({state:'visible'});
    await page.keyboard.press('Escape');await page.locator('#modal-rezervare').waitFor({state:'hidden'});await page.evaluate(()=>window.SpotivityNavigation?.whenSettled());
    pass('the real built modules and images initialize under CSP, language listeners work, and the court/booking dialogs still open');

    // Netlify serves 404.html with the same strict headers (style-src-elem 'self'),
    // so the page must not rely on an inline <style> block.
    const notFound=await context.newPage(),notFoundFailures=[];
    notFound.on('response',response=>{if(response.status()>=400)notFoundFailures.push(response.status()+' '+response.url());});
    await notFound.goto(new URL('404.html',site.url).href,{waitUntil:'load'});
    const notFoundState=await notFound.evaluate(()=>({csp:window.__deploymentCSP,background:getComputedStyle(document.body).backgroundColor,logo:document.querySelector('img').naturalWidth,h1:document.querySelector('h1')?.textContent}));
    assert.deepEqual(notFoundState.csp,[],'404.html must render without CSP violations');assert.deepEqual(notFoundFailures,[]);
    assert.equal(notFoundState.background,'rgb(16, 26, 20)','404.html stylesheet must apply under the enforced CSP');
    assert.ok(notFoundState.logo>0,'404.html logo must load');assert.equal(notFoundState.h1,'Pagina nu a fost găsită');
    await notFound.close();
    pass('the static 404 page renders its stylesheet and logo under the enforced Netlify CSP');

    for(const width of [390,1440]){
      await page.setViewportSize({width,height:width<768?844:1000});
      const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1);
      await page.locator('#btn-top-cont').click();await page.locator('#modal-auth').waitFor({state:'visible'});
      const box=await page.locator('#modal-auth .modal-continut').boundingBox();assert.ok(box.x>=-1&&box.x+box.width<=width+1);
      await page.locator('#login-email').fill('alice@example.test');await page.locator('#login-parola').fill('fixture-password');await page.locator('#btn-executa-login').click();await page.locator('#modal-auth').waitFor({state:'hidden'});
      await page.waitForFunction(()=>window.getSpotivityProfileUser?.()?.email==='alice@example.test');
      await page.locator('#btn-top-cont').click();await page.locator('#modal-profil').waitFor({state:'visible'});assert.equal(await page.locator('#btn-administreaza-baza').isVisible(),false);
      if(screenshotDir){mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`deployment-profile-${width}.png`)});}
      await page.locator('#btn-logout').click();await page.waitForFunction(async()=>(await db.auth.getSession()).data.session===null);
    }
    assert.deepEqual(await page.evaluate(()=>window.__deploymentCSP),[],'Existing auth/styles must remain usable under the enforced policy');
    assert.deepEqual(errors,[]);assert.deepEqual(resourceFailures,[]);
    pass('desktop and phone password sign-in, profile, ordinary-account permissions, inline styles and logout work without CSP or asset errors');

    await page.evaluate(()=>{
      const inline=document.createElement('script');inline.textContent='window.__deploymentInlineExecuted = true';document.head.append(inline);
      const attribute=document.createElement('button');attribute.setAttribute('onclick','window.__deploymentAttributeExecuted = true');document.body.append(attribute);attribute.click();attribute.remove();
      const external=document.createElement('script');external.src='https://unapproved-script.example.invalid/injected.js';document.head.append(external);
      const alternate=document.createElement('script');alternate.src='https://cdn.jsdelivr.net/npm/unapproved-package@1.0.0/index.js';document.head.append(alternate);
    });
    await page.waitForFunction(()=>window.__deploymentCSP.filter(event=>event.directive==='script-src-elem').length>=3);
    await page.waitForFunction(()=>window.__deploymentCSP.some(event=>event.directive==='script-src-attr'));
    const attacks=await page.evaluate(()=>({inline:window.__deploymentInlineExecuted,attribute:window.__deploymentAttributeExecuted,violations:window.__deploymentCSP}));
    assert.equal(attacks.attribute,undefined,'Injected event attributes must never execute');
    assert.equal(attacks.inline,undefined);assert.ok(attacks.violations.some(event=>event.blocked==='inline'&&event.disposition==='enforce'));
    assert.ok(attacks.violations.some(event=>event.blocked.startsWith('https://unapproved-script.example.invalid/')));
    assert.ok(attacks.violations.some(event=>event.blocked.startsWith('https://cdn.jsdelivr.net/npm/unapproved-package')));
    assert.deepEqual(forbiddenRequests,[],'CSP must reject unapproved scripts before the network adapter');
    pass('enforced browser CSP blocks injected inline scripts and event attributes, unapproved external hosts and other packages on the approved CDN');

    await page.goto(legacySite.url+'?source=referrer-check#private-link-context',{waitUntil:'networkidle'});
    await page.waitForFunction(()=>typeof window.SpotivityModules?.publicAuth==='function'&&typeof window.SpotivityBooking?.create==='function');
    assert.deepEqual(await page.evaluate(()=>window.__deploymentCSP),[],'Startup must also work with only the document policy');
    await page.evaluate(async()=>{
      const image=new Image();image.src='assets/imagini/avatar2.png?referrer-probe=1';document.body.append(image);await image.decode();image.remove();
      const inline=document.createElement('script');inline.textContent='window.__legacyInlineExecuted = true';document.head.append(inline);
      const attribute=document.createElement('button');attribute.setAttribute('onclick','window.__legacyAttributeExecuted = true');document.body.append(attribute);attribute.click();attribute.remove();
      fetch('https://unapproved-network.example.invalid/private-context').catch(()=>{});
    });
    await page.waitForFunction(()=>window.__deploymentCSP.some(event=>event.directive==='script-src-elem')&&window.__deploymentCSP.some(event=>event.directive==='script-src-attr')&&window.__deploymentCSP.some(event=>event.directive==='connect-src'));
    assert.deepEqual(referrerProbes,[null],'The document policy must omit even a same-origin request referrer');
    assert.deepEqual(await page.evaluate(()=>({inline:window.__legacyInlineExecuted,attribute:window.__legacyAttributeExecuted})),{inline:undefined,attribute:undefined});
    assert.deepEqual(forbiddenRequests,[],'The document policy must block disallowed connections before the network adapter');
    assert.deepEqual(errors,[]);assert.deepEqual(resourceFailures,[]);
    pass('without custom hosting headers, the real app still initializes while meta CSP blocks script/event injection and unapproved connections, and no-referrer omits the URL');
    console.log(`${checks} public deployment browser checks passed.`);
  }finally{if(browser)await browser.close();if(fixture)await fixture.close();if(legacySite)await legacySite.close();await site.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
