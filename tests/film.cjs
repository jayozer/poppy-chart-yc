'use strict';
// Render one exact frame per sample. No screen capture, live clock or audio device.
const fs = require('node:fs/promises');
const path = require('node:path');
const {serve, LAUNCH} = require('./smoke.cjs');
const {chromium} = require(process.env.POPPY_TEST_PLAYWRIGHT || 'playwright');
const fps = 30;
const samples = [3.2, 7.3, 11.45, 12.4, 13, 13.58, 13.85, 14.17, 14.32, 14.87,
  15.33, 15.95, 16.29, 16.52, 17.35, 17.84, 18.16, 18.6, 19.13, 19.96];

async function main() {
  const output = process.env.POPPY_EVIDENCE;
  if (!output) throw Error('Set POPPY_EVIDENCE to an output folder');
  const proof = process.env.PROOF === '1';
  const frames = proof ? samples.map(t => Math.round(t*fps)) : Array.from({length:20*fps}, (_,i) => i);
  await fs.mkdir(output, {recursive:true});
  const site = await serve(path.resolve(__dirname,'..'));
  let browser;
  try {
    browser = await chromium.launch(LAUNCH.chromium);
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if(msg.type()==='error') errors.push(msg.text()); });
    await page.route(url => url.origin !== site.origin, route => route.abort());
    await page.route(site.origin+'/film.html', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Studio</title>'}));
    await page.goto(site.origin+'/film.html');
    await page.evaluate(async () => { window.drawFrame = (await import('./tests/film.js')).drawFrame; });
    for (const i of frames) {
      const data = await page.evaluate(t => window.drawFrame(t), i/fps);
      if (errors.length || site.missing.length) throw Error([...errors, ...site.missing].join('\n'));
      if (!data.startsWith('data:image/jpeg;base64,')) throw Error('Image encoding failed');
      await fs.writeFile(path.join(output,'frame-'+String(i).padStart(4,'0')+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
      if (proof || i%fps===0) console.log(new Date().toISOString(), 'Frame',i);
    }
    const report = {fps, frames:frames.length, proof, errors, missing:site.missing};
    await fs.writeFile(path.join(output,'film.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  } finally {
    await browser?.close();
    await site.close();
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
