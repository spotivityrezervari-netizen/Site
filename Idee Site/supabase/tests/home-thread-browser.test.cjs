// "Firul Spotivity" (14.12.2026): the hero line logo, the thread past every sport section to
// the footer logo and the rolling balls, on the real index.html in Chromium. Every request
// outside the local site is aborted; nothing hosted is read or written.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.SITE_BASE_URL||'http://127.0.0.1:8105/';
(async()=>{
 const launch={executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true};
 const browser=await chromium.launch(launch);
 const open=async(path,width,height,reducedMotion='no-preference')=>{
  const context=await browser.newContext({viewport:{width,height},reducedMotion});
  await context.route(url=>new URL(url).origin!==new URL(base).origin,route=>route.abort());
  const page=await context.newPage(),csp=[];
  page.on('console',message=>{if(/Content Security Policy/i.test(message.text()))csp.push(message.text());});
  await page.goto(new URL(path,base).href,{waitUntil:'load'});
  await page.waitForFunction(()=>document.readyState==='complete');
  return {page,csp,close:()=>context.close()};
 };
 const state=page=>page.evaluate(()=>{
  const rect=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,width:r.width,height:r.height};};
  const shell=document.querySelector('.home-shell'),line=document.getElementById('fir-line');
  const nodes=[...document.querySelectorAll('.fir-node')].filter(node=>getComputedStyle(node).display!=='none');
  return {
   on:shell.classList.contains('fir-on'),
   length:line.getTotalLength(),
   offset:Number(line.style.strokeDashoffset||NaN),
   nodes:nodes.map(node=>({box:rect(node),lit:node.classList.contains('lit'),art:rect(node.closest('section').querySelector('.home-hero-art')),title:rect(node.closest('section').querySelector('h2'))})),
   balls:document.querySelectorAll('#fir-balls .fir-ball').length,
   hidden:[...document.querySelectorAll('.fir-defs,#fir-balls,#fir-thread,#fir-logo,#fir-end,.fir-node')].every(el=>el.getAttribute('aria-hidden')==='true'&&getComputedStyle(el).pointerEvents==='none'),
   focusable:document.querySelectorAll('.fir-defs [tabindex],#fir-balls [tabindex],#fir-thread [tabindex]').length,
   overflow:document.documentElement.scrollWidth-innerWidth,
   logo:rect(document.getElementById('fir-logo')),card:rect(document.querySelector('.welcome-photo-frame')),copy:rect(document.querySelector('.welcome-copy')),
   end:rect(document.getElementById('fir-end'))
  };
 });
 const apart=(a,b)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
 try{
  for(const [width,height] of [[1528,684],[1920,1080],[1366,768],[820,1180],[390,844]]){
   const view=await open('',width,height);
   // A ring lights only once the drawn thread has reached it (owner, 21.12): at every scroll step,
   // each ring is lit exactly when the drawn length passes the ring's place on the path.
   const early=await view.page.evaluate(async()=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const line=document.getElementById('fir-line'),bad=[];let checked=0;
    const nodes=[...document.querySelectorAll('.fir-node')];
    // first let the court rows finish loading (the page grows), as the bottom check below does
    let height=-1;
    for(let i=0;i<40&&height!==document.documentElement.scrollHeight;i++){height=document.documentElement.scrollHeight;scrollTo(0,height);await new Promise(resolve=>setTimeout(resolve,100));await frame();}
    for(let y=0;y<=document.documentElement.scrollHeight;y+=Math.round(innerHeight/5)){
     scrollTo(0,y);await frame();
     const len=line.getTotalLength(),drawn=len-Number(line.style.strokeDashoffset||0),m=line.getScreenCTM();
     for(const node of nodes){
      const r=node.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
      let at=0,best=Infinity;
      for(let l=0;l<=len;l+=2){const p=line.getPointAtLength(l),x=m.a*p.x+m.c*p.y+m.e,yy=m.b*p.x+m.d*p.y+m.f,d=Math.hypot(x-cx,yy-cy);if(d<best){best=d;at=l;}}
      if(Math.abs(drawn-at)<6)continue; // the tip is on the ring right now
      checked++;
      if(node.classList.contains('lit')!==(drawn>at))bad.push({y,drawn:Math.round(drawn),at:Math.round(at),lit:node.classList.contains('lit')});
     }
    }
    scrollTo(0,0);await frame();
    return {bad,checked};
   });
   assert.ok(early.checked>10,`Rings were checked while scrolling at ${width}px`);
   assert.deepEqual(early.bad,[],`A ring lights only when the thread reaches it at ${width}px`);
   // The court rows render after load and make the page taller: scroll again until the
   // height is stable, so "the bottom" is the real bottom of the page.
   await view.page.evaluate(async()=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    let height=-1;
    for(let i=0;i<40&&height!==document.documentElement.scrollHeight;i++){
     height=document.documentElement.scrollHeight;
     scrollTo(0,height);
     await new Promise(resolve=>setTimeout(resolve,100));
     await frame();
    }
   });
   const s=await state(view.page);
   assert.equal(s.on,true,`The thread runs on the full homepage at ${width}px`);
   assert.ok(s.length>height,`The thread path is drawn at ${width}px`);
   assert.equal(s.nodes.length,5,'One ring per sport section');
   assert.ok(s.nodes.every(node=>node.lit),'At the bottom every ring is lit');
   assert.equal(s.balls,5,'One rolling ball per sport section');
   for (const node of s.nodes) {
    assert.ok(apart(node.box,node.art),`A ring never sits on a sport photo at ${width}px: ${JSON.stringify(node)}`);
    assert.ok(apart(node.box,node.title),`A ring never sits on a sport title at ${width}px`);
   }
   assert.ok(apart(s.logo,s.copy),`The hero logo stays clear of the hero text at ${width}px`);
   assert.ok(s.logo.right<=width+1,`The hero logo stays on screen at ${width}px`);
   assert.ok(s.end.width>0,'The footer logo ends the thread');
   assert.equal(s.hidden,true,'All decoration is hidden from assistive technology and ignores the pointer');
   assert.equal(s.focusable,0);
   assert.ok(s.overflow<=0,`No sideways scroll at ${width}px (${s.overflow})`);
   assert.deepEqual(view.csp,[],'No CSP violation');
   await view.close();
  }
  console.log('PASS the thread, five rings, five balls and both logos fit 1920, 1528, 1366, 820 and 390px without covering photos, titles or text');

  const top=await open('',1528,684);
  const atTop=await state(top.page);
  assert.ok(atTop.offset>0,'At the top the thread is only partly drawn');
  await top.page.evaluate(()=>scrollTo(0,1600));
  await top.page.waitForFunction(previous=>Number(document.getElementById('fir-line').style.strokeDashoffset)<previous,atTop.offset);
  await top.close();
  console.log('PASS the thread draws further while scrolling');

  const still=await open('',1528,684,'reduce');
  const s=await state(still.page);
  assert.equal(s.offset,0,'Reduced motion shows the whole thread');
  assert.ok(s.nodes.every(node=>node.lit),'Reduced motion lights every ring');
  await still.close();
  console.log('PASS reduced motion shows the thread fully drawn and every ring lit');

  for (const path of ['ro/sporturi/fotbal/','ro/targu-mures/fotbal/']) {
   const sport=await open(path,1528,684);
   const t=await state(sport.page);
   assert.equal(t.on,false,`${path} keeps the plain layout`);
   assert.equal(t.nodes.length,0);
   assert.equal(await sport.page.locator('#fir-thread').isVisible(),false);
   await sport.close();
  }
  console.log('PASS sport pages built from the same template stay without the thread');

  const printed=await open('',1528,684);
  await printed.page.emulateMedia({media:'print'});
  assert.deepEqual(await printed.page.evaluate(()=>['#fir-balls','#fir-thread','#fir-logo','#fir-end'].map(s=>getComputedStyle(document.querySelector(s)).display)),['none','none','none','none']);
  await printed.close();
  console.log('PASS print hides the decoration');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
