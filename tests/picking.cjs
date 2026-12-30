'use strict';
// Cross-check the real pointer hit areas against the projected keyboard targets.
// Also sample the continuous 3D move with a paused clock, including the reverse.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require(process.env.POPPY_TEST_PLAYWRIGHT||'playwright');
const {serve,LAUNCH}=require('./smoke.cjs');
const out=process.env.POPPY_EVIDENCE;

async function check(){
  assert.ok(out,'Set POPPY_EVIDENCE to a folder');
  fs.mkdirSync(out,{recursive:true});
  const site=await serve(require('node:path').resolve(__dirname,'..'));
  let browser;
  try {
    const errors=[];
    browser=await chromium.launch(LAUNCH.chromium);
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
    await page.route(url=>url.origin!==site.origin,r=>r.abort());
    await page.clock.install();
    await page.goto(site.origin+'/?view=explore');
    await page.waitForSelector('body[data-ready=true]',{timeout:15000});
    const shot=name=>page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)));
    const step=ms=>page.clock.fastForward(ms);
    const click=selector=>page.locator(selector).click({force:true});
    const results=[];
    for(const [phase,n] of [['mixed',24],['primary',20],['permanent',28]]) {
      await click('[data-phase="'+phase+'"]');
      await step(500);
      const crowns=await page.locator('#jawKeys button').evaluateAll(buttons=>buttons.map(b=>{
        const r=b.getBoundingClientRect();
        return {id:b.dataset.id,x:r.x+r.width/2,y:r.y+r.height/2};
      }));
      assert.equal(crowns.length,n);
      for(const {id,x,y} of crowns){
        await page.mouse.move(x,y);
        const hit=await page.locator('#tip').evaluate(el=>el.hidden?'':el.innerText.split(' · ').at(-1));
        if(hit!==id) errors.push(phase+' expected '+id+' got '+hit);
      }
      const {x,y}=crowns.at(-1);
      await step(60);
      await shot(phase+'-hover');
      await page.mouse.click(x,y);
      await step(202);
      if(phase==='mixed') await shot('lifting');
      await step(158);
      if(phase==='mixed') await shot('turning');
      await step(420);
      await shot(phase+'-close');
      assert.equal(await page.getAttribute('body','data-tooth'),crowns.at(-1).id);
      const ids=await page.locator('#map button').evaluateAll(buttons=>buttons.map(b=>{
        const {x,y,width,height}=b.getBoundingClientRect();
        return document.elementFromPoint(x+width/2,y+height/2)?.closest('button')?.dataset.id;
      }));
      assert.deepEqual(ids,crowns.map(t=>t.id));
      results.push({phase,crowns:n,map:n});
      await click('#mapToggle');
      await step(100);
      if(phase==='permanent') await shot('enlarged');
      await click('#map [data-id="'+crowns[3].id+'"]');
      await step(400);
      assert.equal(await page.getAttribute('body','data-tooth'),crowns[3].id);
      await click('#back');
      await step(368);
      if(phase==='mixed') await shot('returning');
      await step(440);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(site.missing,[]);
    console.log('Passed all 72 crown and 72 map hit tests');
    fs.writeFileSync(out+'/picking.json',JSON.stringify({results,errors},null,2));
  } finally {
    await browser?.close();
    await site.close();
  }
}
check().catch(e=>{console.error(e);process.exitCode=1});
