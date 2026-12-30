'use strict';
// Browser smoke test for the static page. It serves this repository on a loopback port, uses the
// page as a visitor would, and leaves pictures and smoke-results.json in POPPY_EVIDENCE.
//
//   POPPY_EVIDENCE=results node tests/smoke.cjs          every test, in Chromium and then WebKit
//   FAST=1 POPPY_EVIDENCE=results node tests/smoke.cjs   Chromium pictures only
//
// POPPY_TEST_PLAYWRIGHT can name an installed Playwright package.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { isDeepStrictEqual, stripVTControlCharacters } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const FAST = process.env.FAST === '1';
const STAGE = 'canvas#stage, #stage canvas';
const UNIVERSAL = /^([1-9]|[12]\d|3[0-2]|[A-T])$/;

// Every wait has a limit, so a broken page cannot hold a shared test machine.
const READY_LIMIT = 45_000;
const TEST_LIMIT = 120_000;
const RUN_LIMIT = 15 * 60_000;
const TOUR_HOLD = 6_000; // A stopped tour must stay stopped for this long.

const LAUNCH = {
  chromium: {
    args: [
      '--enable-unsafe-swiftshader', // Software WebGL where there is no GPU.
      '--ignore-gpu-blocklist',
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
    ],
  },
  webkit: {},
};
const LAYOUTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
};
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
};

async function serve(root) {
  const missing = [];
  const server = http.createServer(async (request, response) => {
    let name = '';
    try {
      name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = path.join(root, name.endsWith('/') ? name + 'index.html' : name);
      // Covers ".git" as well as "..".
      if (path.relative(root, file).split(path.sep).some(part => part.startsWith('.'))) throw new Error('Not part of the site');
      const body = await fs.promises.readFile(file);
      response.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      response.end(body);
    } catch {
      const icon = name === '/favicon.ico'; // Browsers ask for this one on their own.
      if (!icon) missing.push(name);
      response.writeHead(icon ? 204 : 404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    missing,
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

/** Reads until `accept` is satisfied. A failure says what was there instead. */
async function until(read, accept, problem, limit = 15_000) {
  const end = Date.now() + limit;
  for (;;) {
    const value = await read();
    if (accept(value)) return value;
    if (Date.now() >= end) throw new Error(`${problem}. Last seen: ${JSON.stringify(value)}`);
    await delay(100);
  }
}

function within(promise, limit, what) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${limit / 1000} seconds`)), limit);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Pictures are small RGBA grids, compared loosely so that antialiasing does not count.
const colours = picture => {
  const seen = new Set();
  for (let i = 0; i < picture.length; i += 4) seen.add(picture.slice(i, i + 3).map(channel => channel >> 4).join());
  return seen.size;
};
const changed = (before, after) => {
  let count = 0;
  for (let i = 0; i < before.length; i += 4) {
    if ([0, 1, 2].some(channel => Math.abs(before[i + channel] - after[i + channel]) > 24)) count++;
  }
  return count / (before.length / 4);
};

/** One visitor on one freshly opened page. */
class Visitor {
  constructor(page, { engine, touch, out, result }) {
    Object.assign(this, { page, engine, touch, out, result });
  }

  async open(origin) {
    await this.page.goto(origin + '/');
    await until(() => this.page.evaluate(() => document.body.dataset.ready ?? null), ready => ready === 'true',
      'body[data-ready] did not become "true"', READY_LIMIT);
    this.rest = await this.steady('The page did not come to rest');
  }

  state() {
    return this.page.evaluate(() => ({
      view: document.body.dataset.view ?? null,
      tooth: document.body.dataset.tooth ?? null,
      reveal: Number(document.querySelector('#reveal')?.value ?? NaN),
    }));
  }

  /** Waits until the state stops changing. */
  async steady(problem) {
    let last = await this.state();
    const seen = await until(async () => {
      await delay(500);
      const previous = last;
      last = await this.state();
      return { previous, now: last };
    }, ({ previous, now }) => isDeepStrictEqual(previous, now), problem);
    return seen.now;
  }

  /** Waits for the named parts of the state, such as { view: 'focus', tooth: 'R' }. */
  expect(wanted) {
    const matches = state => Object.entries(wanted).every(([key, value]) =>
      key === 'reveal' ? Math.abs(state.reveal - value) < 1 : state[key] === value);
    return until(() => this.state(), matches, `Expected ${JSON.stringify(wanted)}`);
  }

  /** Waits until a pointer at the middle of the control would reach it. */
  reachable(selector) {
    return until(() => this.page.evaluate(wanted => {
      const element = document.querySelector(wanted);
      if (!element) return 'missing';
      if (element.disabled) return 'disabled';
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 'hidden';
      let box = element.getBoundingClientRect();
      if (box.top < 0 || box.bottom > innerHeight) {
        element.scrollIntoView({ block: 'nearest' });
        box = element.getBoundingClientRect();
      }
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (element.contains(top)) return 'ready';
      return top ? `behind ${top.tagName.toLowerCase()}#${top.id}` : 'off screen';
    }, selector), found => found === 'ready', `${selector} cannot be pressed`);
  }

  async press(selector) {
    await this.reachable(selector);
    // Labels follow the 3D scene. Do not also wait for them to stand perfectly still.
    const target = this.page.locator(selector);
    await (this.touch ? target.tap({ force: true }) : target.click({ force: true }));
  }

  /** Waits until no tooth is on its way between the full mouth and the close view. */
  landed() {
    return until(() => this.page.evaluate(() => document.body.hasAttribute('data-moving')), moving => !moving, 'The teeth did not stop moving');
  }

  /** Times each lift and return from now on. An attribute that is gone by the end of the same task does not count. */
  watchMoves() {
    return this.page.evaluate(() => {
      const moves = window.smokeMoves = [];
      let began = null;
      new MutationObserver(() => {
        if (document.body.hasAttribute('data-moving')) began ??= performance.now();
        else if (began !== null) {
          moves.push(Math.round(performance.now() - began));
          began = null;
        }
      }).observe(document.body, { attributeFilter: ['data-moving'] });
    });
  }

  moves() {
    return this.page.evaluate(() => window.smokeMoves);
  }

  /** The middle of a crown in the full mouth. Its keyboard button stands there but lets the pointer through. */
  async crown(id) {
    await this.landed();
    const found = await this.page.evaluate(async ({ wanted, stage }) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const box = document.querySelector(`#jawKeys button[data-id="${wanted}"]`)?.getBoundingClientRect();
      if (!box?.width) return { problem: 'has no place in the full mouth' };
      const x = box.x + box.width / 2, y = box.y + box.height / 2, top = document.elementFromPoint(x, y);
      return top?.matches(stage) ? { x, y } : { problem: top ? `is behind ${top.tagName.toLowerCase()}#${top.id}` : 'is off screen' };
    }, { wanted: id, stage: STAGE });
    assert.ok(!found.problem, `Tooth ${id} ${found.problem}`);
    return found;
  }

  /** Clicks or taps the crown itself in the 3D picture. */
  async pick(id) {
    const { x, y } = await this.crown(id);
    await (this.touch ? this.page.touchscreen.tap(x, y) : this.page.mouse.click(x, y));
  }

  /** The label over the teeth, or nothing while it is hidden. */
  tip() {
    return this.page.locator('#tip').evaluate(tip =>
      tip.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? tip.textContent : '');
  }

  async named(id) {
    const { BY_ID } = await import('../src/anatomy.js');
    return until(() => this.tip(), shown => shown.toLowerCase().includes(BY_ID[id].name), `The label does not name tooth ${id}, the ${BY_ID[id].name}`);
  }

  /** Waits for the full mouth at one age, with a keyboard button for every tooth. */
  mouth(phase, teeth) {
    const wanted = { view: 'mouth', explore: 'true', phase, kicker: `${teeth} teeth shown`, keys: teeth };
    return until(() => this.page.evaluate(() => ({
      view: document.body.dataset.view,
      explore: document.querySelector('#whole').ariaPressed,
      phase: Array.from(document.querySelectorAll('#ages > button[aria-pressed=true]'), button => button.dataset.phase).join(),
      kicker: document.querySelector('#kicker').textContent,
      keys: document.querySelectorAll('#jawKeys button[data-id]').length,
    })), now => isDeepStrictEqual(now, wanted), `Expected ${JSON.stringify(wanted)}`);
  }

  /** Waits for one tooth up close. Explore stays the current view and the small arches mark that tooth alone. */
  chosen(tooth) {
    const wanted = { view: 'focus', tooth, nav: 'whole', map: tooth };
    return until(() => this.page.evaluate(() => ({
      view: document.body.dataset.view,
      tooth: document.body.dataset.tooth,
      nav: Array.from(document.querySelectorAll('nav button[aria-pressed=true]'), button => button.id).join(),
      map: Array.from(document.querySelectorAll('#map button[aria-pressed=true]'), button => button.dataset.id).join(),
    })), now => isDeepStrictEqual(now, wanted), `Expected ${JSON.stringify(wanted)}`);
  }

  /** Drags left to right across the stage. Playwright can only drag a finger in Chromium. */
  async drag() {
    const box = await this.page.locator(STAGE).first().boundingBox();
    assert.ok(box, 'The stage has no size');
    const y = box.y + box.height / 2;
    const x = share => box.x + box.width * share;
    if (!this.touch) {
      await this.page.mouse.move(x(0.15), y);
      await this.page.mouse.down();
      await this.page.mouse.move(x(0.85), y, { steps: 20 });
      await this.page.mouse.up();
      return;
    }
    const input = await this.page.context().newCDPSession(this.page);
    const send = (type, touchPoints) => input.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x: x(0.15), y }]);
    for (let step = 1; step <= 20; step++) await send('touchMove', [{ x: x(0.15 + 0.7 * step / 20), y }]);
    await send('touchEnd', []);
    await input.detach();
  }

  /** The 3D picture alone, or one part of it, without the page's text, controls or background. */
  async scene(clip) {
    const isolate = on => this.page.evaluate(css => {
      // A constructed sheet also works under a strict content security policy.
      const sheet = window.smokeSheet ??= new CSSStyleSheet();
      sheet.replaceSync(css);
      if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }, on ? `*, *::before, *::after { visibility: hidden !important; transition: none !important }
      html, body, #stage, canvas { background: none !important }
      canvas#stage, #stage canvas { visibility: visible !important }` : '');
    await isolate(true);
    let png;
    try {
      png = await this.page.screenshot({ caret: 'initial', clip });
    } finally {
      await isolate(false);
    }
    return this.page.evaluate(async encoded => {
      const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 120;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
    }, png.toString('base64'));
  }

  /** Waits for movement to end and returns that picture. A scene with idle motion only uses up the limit. */
  async settle(limit = 8_000) {
    await this.landed();
    const end = Date.now() + limit;
    let before = await this.scene();
    while (Date.now() < end) {
      await delay(250);
      const now = await this.scene();
      if (changed(before, now) < 0.002) return now;
      before = now;
    }
    return before;
  }

  async shot(name, { settle = true } = {}) {
    if (settle) await this.settle();
    const file = `${this.engine}-${name}.png`;
    await this.page.screenshot({ path: path.join(this.out, file), caret: 'initial', animations: 'disabled' });
    if (this.engine === 'chromium' && name === 'desktop-rest') {
      await this.page.screenshot({path:path.join(this.out,'cover.jpg'), type:'jpeg', quality:90, animations:'disabled'});
    }
    this.result.pictures.push(file);
  }

  /** Checks that a noticeable part of the scene is different, not only the page's state. */
  async sceneChangedFrom(before, what) {
    const share = changed(before, await this.settle());
    this.result.details[what] = `${(share * 100).toFixed(1)}% of the picture changed`;
    assert.ok(share > 0.01, `The scene looks the same after: ${what}`);
  }

  async fits() {
    const { width } = this.page.viewportSize();
    const found = await this.page.evaluate(limit => ({
      // A page that clips its overflow cannot scroll, but can still cut off a control.
      scrolls: document.documentElement.scrollWidth > limit &&
        ![document.documentElement, document.body].some(element => /hidden|clip/.test(getComputedStyle(element).overflowX)),
      cutOff: [...document.querySelectorAll('button, input, select')].filter(element => {
        const box = element.getBoundingClientRect();
        return element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (box.left < -1 || box.right > limit + 1);
      }).map(element => '#' + element.id),
    }), width);
    assert.deepEqual(found, { scrolls: false, cutOff: [] }, `The page does not fit a width of ${width}: ${JSON.stringify(found)}`);
  }
}

const CONTROLS = ['#reveal', '#surface', '#beneath', '#whole', '#tour'];
const age = phase => `#ages > button[data-phase=${phase}]`;

/** Opens the page again, noting requests for music and metering whatever reaches the speakers. */
async function meter(visitor) {
  const { page } = visitor;
  const requests = [];
  page.on('request', request => { if (new URL(request.url()).pathname.endsWith('.mp3')) requests.push(request.url()); });
  await page.addInitScript(() => {
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        if (window.smokeMeter?.context !== to.context) window.smokeMeter = new AnalyserNode(to.context);
        connect.call(this, window.smokeMeter);
      }
      return connect.call(this, to, ...rest);
    };
  });
  await visitor.open(new URL(page.url()).origin);
  // A suspended meter keeps its last reading, so sound is a wave that changes between two readings.
  const sound = () => page.evaluate(async () => {
    const read = () => { const wave = new Float32Array(2048); window.smokeMeter?.getFloatTimeDomainData(wave); return wave; };
    const before = read();
    await new Promise(resolve => setTimeout(resolve, 100));
    const change = Math.max(...read().map((value, i) => Math.abs(value - before[i])));
    const [music, tour] = ['#music', '#tour'].map(id => document.querySelector(id));
    return { change, state: music.dataset.state, music: music.ariaPressed, tour: tour.ariaPressed, left: tour.querySelector('small').textContent };
  });
  return { requests, sound };
}
const audible = now => now.music === 'true' && now.state === 'playing' && now.change > 1e-3;
const silent = now => now.music === 'false' && now.state === 'off' && now.change < 1e-4;

const growth = {
  name: 'follow the canine in both directions', layout:'desktop',
  async run(visitor) {
    const {page} = visitor;
    await visitor.press('#grow');
    await visitor.expect({view:'grow'});
    const before=await visitor.settle();
    await visitor.press('#late');
    await visitor.reachable('#adult');
    await visitor.sceneChangedFrom(before,'growth');
    assert.equal(await page.locator('#baby').isVisible(),false);
    await visitor.shot('desktop-grown');
    await visitor.press('#adult');
    await visitor.chosen('27');
    await visitor.landed();
    await page.keyboard.press('Escape');
    await visitor.expect({view:'grow'});
    await page.locator('#age').focus();
    await page.keyboard.press('Home');
    await visitor.reachable('#baby');
    assert.ok(changed(before,await visitor.settle())<.005,'Rewinding changed the starting geometry');
    await visitor.press('#pair');
    await visitor.expect({view:'pair',reveal:visitor.rest.reveal});
  }
};
async function tourChapters(visitor){
  const {page}=visitor;
  for (const [name,time,view] of [['switch',7.3,'grow'],['molar',18.7,'focus']]){
    await page.goto(new URL('?t='+time,page.url()).href);
    await page.waitForSelector('body[data-ready=true]');
    await visitor.expect({view});
    if (view==='grow') {
      assert.equal(await page.locator('#age').inputValue(),'50');
      assert.match(await page.locator('#description').innerText(),/loosens and falls out/);
      await visitor.reachable('#baby');
      await visitor.reachable('#adult');
    }
    await visitor.shot('desktop-'+name);
  }
  await visitor.expect({view:'focus',tooth:'19'});
  const top=await visitor.settle();
  assert.equal(await page.locator('#crownView').getAttribute('aria-pressed'),'true');
  await visitor.press('#crownView');
  await visitor.sceneChangedFrom(top,'return to side view');
  const side=await visitor.settle();
  await visitor.press('#crownView');
  await visitor.sceneChangedFrom(side,'view crown');
}
const about = {
  name: 'about the illustration and responsive header', layout:'desktop',
  async run(visitor) {
    const {page} = visitor;
    assert.equal(await page.title(), 'Beneath the Gumline');
    assert.doesNotMatch(await page.locator('body').innerText(), /illustrative anatomy|fictional example|Poppy Kids|Poppy Practice/i);
    await visitor.shot('desktop-rest');
    await visitor.press('#about');
    assert.ok(await page.locator('#info').isVisible());
    assert.match(await page.locator('#scope').innerText(), /fictional example/i);
    assert.equal(await page.locator('#info a[href="https://www.poppykidsdental.com/"]').innerText(), 'Poppy Kids Pediatric Dentistry');
    await visitor.shot('desktop-about', {settle:false});
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#info').isHidden());
    await visitor.expect({view:'pair',reveal:visitor.rest.reveal});
    for(const [width,height] of [[1024,768],[820,760],[771,650],[768,1024],[390,844],[320,640]]){
      await page.setViewportSize({width,height});
      // The ResizeObserver requests one render to reproject the tooth labels.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await visitor.fits();
      const overlaps=await page.evaluate(()=>{
        const logo=document.querySelector('#home img');
        if(!logo?.naturalWidth) return ['no logo'];
        const buttons=Array.from(document.querySelectorAll('header button')).filter(b=>b.offsetWidth);
        return buttons.flatMap((a,i)=>buttons.slice(i+1).filter(b=>{
          const u=a.getBoundingClientRect(),v=b.getBoundingClientRect();
          return u.left<v.right && v.left<u.right && u.top<v.bottom && v.top<u.bottom;
        }).map(b=>[a.id,b.id]));
      });
      assert.deepEqual(overlaps, [], 'Header at '+width);
      if(width===390||width===320) await visitor.shot('header-'+width);
    }
    await visitor.press('#about');
    await visitor.shot('mobile-about',{settle:false});
    await visitor.reachable('#info > a');
    await visitor.press('#info button');
    assert.ok(await page.locator('#info').isHidden());
  }
};
const explore = {
  name: 'explore the mouth by pointer and keyboard', layout: 'desktop',
  async run(visitor) {
    const { page, engine, result } = visitor;
    const travels = async (what, action) => {
      const before = (await visitor.moves()).length;
      await action();
      await visitor.landed();
      const moves = await visitor.moves();
      assert.ok(moves.length > before, `The tooth jumps instead of travelling: ${what}`);
      result.details[what] = `${moves.at(-1)} ms`;
    };
    await visitor.watchMoves();
    await visitor.press('#whole');
    await visitor.press(age('permanent'));
    await visitor.mouth('permanent', 28);
    const mouth = await visitor.settle();

    // The narrowest crown, one at the back of the other arch, and then no tooth.
    for (const id of ['25', '2']) {
      const { x, y } = await visitor.crown(id);
      await page.mouse.move(x, y);
      await visitor.named(id);
    }
    const stage = await page.locator(STAGE).first().boundingBox();
    await page.mouse.move(stage.x + 4, stage.y + 4);
    await until(() => visitor.tip(), shown => !shown, 'The label stays when the pointer leaves the teeth');

    const { x, y } = await visitor.crown('19');
    const clip = { x: x - 40, y: y - 40, width: 80, height: 80 };
    const plain = await visitor.scene(clip);
    await page.mouse.move(x, y);
    await visitor.named('19');
    result.details.highlight = await until(async () => changed(plain, await visitor.scene(clip)), share => share > 0.02,
      'Tooth 19 does not light up under the pointer');
    await visitor.shot('desktop-explore-hover', { settle: false });
    await travels('lift', async () => {
      await visitor.pick('19');
      await visitor.chosen('19');
    });

    const first = await visitor.settle();
    assert.equal(await page.locator('#map button[data-id]').count(), 28, 'The small arches show other teeth than the mouth did');
    await visitor.press('#map button[data-id="8"]');
    await visitor.chosen('8');
    await visitor.sceneChangedFrom(first, 'switch from 19 to 8 in the small arches');
    await visitor.shot('desktop-explore-selected', { settle: false });

    await travels('return', async () => {
      await visitor.press('#back');
      await visitor.shot('desktop-explore-returning', { settle: false });
      // The picture is evidence only. A slow machine may take it after the tooth is back.
      result.details.returningPicture = await page.evaluate(() => document.body.hasAttribute('data-moving')) ? 'on the way' : 'after landing';
      await visitor.mouth('permanent', 28);
    });
    assert.ok(changed(mouth, await visitor.settle()) < 0.01, 'The mouth looks different after the tooth returned');
    await visitor.shot('desktop-explore-returned', { settle: false });

    // The same journey by keyboard. WebKit can leave buttons out of the Tab order on a Mac, so there it starts on a tooth.
    const focused = () => page.evaluate(() => document.activeElement?.closest('#jawKeys') ? document.activeElement.dataset.id : null);
    if (engine === 'chromium') {
      await page.locator('#whole').focus();
      for (let tabs = 0; tabs < 20 && !await focused(); tabs++) await page.keyboard.press('Tab');
    } else {
      await page.locator('#jawKeys button:not([tabindex="-1"])').first().focus();
    }
    const start = await focused();
    assert.ok(start, 'The Tab key does not reach the teeth');
    await page.keyboard.press('ArrowRight');
    const next = await until(focused, id => id && id !== start, 'ArrowRight did not move to another tooth');
    await visitor.named(next);
    await visitor.shot('desktop-explore-keyboard', { settle: false }); // Settling would take the focus away.
    await page.keyboard.press('Enter');
    await visitor.chosen(next);
    await visitor.landed();
    await page.keyboard.press('Escape');
    await visitor.mouth('permanent', 28);
  },
};
const tests = [
  about,
  {
    name: 'music while exploring', layout: 'desktop',
    async run(visitor) {
      const { requests, sound } = await meter(visitor);
      await visitor.press('#beneath');
      await visitor.expect({ reveal: 100 });
      assert.ok(silent(await sound()), 'There is music before anyone asks for it');
      assert.deepEqual(requests, [], 'The music loads before anyone asks for it');
      await visitor.press('#music');
      visitor.result.details.music = await until(sound, audible, 'The music does not play');
      for (const [control, view] of [['#whole', 'mouth'], ['#grow', 'grow']]) {
        await visitor.press(control);
        await visitor.expect({ view });
        assert.equal((await sound()).state, 'playing', `${control} interrupted the music`);
        await until(sound, audible, `The music is silent after ${control}`);
      }
      await visitor.shot('desktop-music');
      await visitor.press('#music');
      await until(sound, silent, 'The music does not turn off');
      await visitor.press('#tour');
      await until(sound, now => now.tour === 'true', 'The tour did not start');
      await delay(1_000);
      const muted = await sound();
      assert.ok(silent(muted), `The tour turned muted music back on: ${JSON.stringify(muted)}`);
      assert.equal(requests.length, 1, 'The music should load once');
    },
  },
  {
    name: 'music with the guided tour', layout: 'desktop',
    async run(visitor) {
      const { requests, sound } = await meter(visitor);
      await visitor.press('#tour'); // It lasts 20 seconds, so there are no pictures here.
      const start = await until(sound, audible, 'The tour plays no music');
      for (const [wanted, problem] of [[silent, 'The music does not turn off'], [audible, 'The music does not come back']]) {
        await visitor.press('#music');
        assert.equal((await until(sound, wanted, `${problem} during the tour`)).tour, 'true', 'The music button stopped the tour');
      }
      await until(sound, now => now.tour === 'true' && now.left < start.left, 'The tour did not go on', 5_000);
      await visitor.press('#tour');
      await until(sound, now => now.tour === 'false' && silent(now), 'Pausing the tour did not stop the music');
      await visitor.press('#tour');
      await until(sound, now => now.tour === 'true' && audible(now), 'Resuming the tour did not resume the music');
      await until(sound, now => now.tour === 'false' && silent(now), 'Tour did not finish quietly', 30_000);
      assert.equal(requests.length, 1, 'The music should load once');
    },
  },
  {
    name: 'music on a phone', layout: 'mobile',
    async run(visitor) {
      const { page } = visitor;
      const { sound } = await meter(visitor);
      for (const [width, height] of [[390, 844], [320, 640]]) {
        await page.setViewportSize({ width, height });
        await visitor.press('#music');
        await until(sound, audible, `A tap does not play the music at a width of ${width}`);
        await visitor.fits();
        const [home, music] = await Promise.all(['#home', '#music'].map(id => page.locator(id).boundingBox()));
        assert.ok(home.x + home.width <= music.x, `The music button covers the logo at a width of ${width}`);
        await visitor.shot(`mobile-${width}-music`);
        await visitor.press('#music');
        await until(sound, silent, `A tap does not turn the music off at a width of ${width}`);
      }
    },
  },
  {name:'open tour chapters and turn a molar crown up',layout:'desktop',run:tourChapters},
  growth,
  explore,
  {
    name: 'desktop at rest', layout: 'desktop',
    async run(visitor) {
      const { page, result } = visitor;
      await visitor.shot('desktop-rest');
      result.details.rest = visitor.rest;
      await visitor.expect({ view: 'pair' });
      for (const control of CONTROLS) await visitor.reachable(control);
      assert.deepEqual(await page.locator('nav button').evaluateAll(buttons => buttons.map(button => button.id)), ['pair', 'grow', 'whole']);
      assert.equal((await page.locator('#whole').textContent()).trim(), 'Explore');
      assert.equal(await page.locator('#focus, #teeth, select').count(), 0, 'The old tooth lab button or dropdown is still there');
      assert.deepEqual(await page.locator('#reveal').evaluate(({ type, min, max }) => ({ type, min, max })),
        { type: 'range', min: '0', max: '100' });
      const webgl = await page.locator(STAGE).first().evaluate(canvas => {
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        return gl && { version: gl.getParameter(gl.VERSION), lost: gl.isContextLost() };
      });
      result.details.webgl = webgl;
      assert.ok(webgl && !webgl.lost, 'The stage has no working WebGL context');
      result.details.colours = colours(await visitor.scene());
      assert.ok(result.details.colours >= 12, `The stage looks blank: ${result.details.colours} colours`);
      // Request blocking does not see these connections.
      assert.equal(await page.locator('link[rel~="preconnect"], link[rel~="dns-prefetch"]').count(), 0, 'The page opens an outside connection');
    },
  },
  {
    name: 'drag across the stage', layout: 'desktop',
    async run(visitor) {
      await visitor.press('#surface');
      await visitor.expect({ reveal: 0 });
      const before = await visitor.settle();
      await visitor.drag();
      await until(() => visitor.state(), state => state.reveal >= 50, 'Dragging left to right did not reveal');
      await visitor.sceneChangedFrom(before, 'drag');
      await visitor.shot('desktop-dragged');
      const after = await visitor.state();
      assert.ok(after.reveal >= 50, 'The reveal did not stay after the drag');
      assert.equal(after.view, 'pair', 'A drag must not select a tooth');
    },
  },
  {
    name: 'slider by keyboard', layout: 'desktop',
    async run(visitor) {
      const { page } = visitor;
      await page.locator('#reveal').focus();
      await page.keyboard.press('Home');
      await visitor.expect({ reveal: 0 });
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
      await until(() => visitor.state(), state => state.reveal > 0, 'ArrowRight did not move the slider');
      await page.keyboard.press('End');
      await visitor.expect({ view: 'pair', reveal: 100 });
      await page.keyboard.press('Home');
      await visitor.expect({ view: 'pair', reveal: 0 });
    },
  },
  {
    name: 'surface and beneath', layout: 'desktop',
    async run(visitor) {
      await visitor.press('#surface');
      await visitor.expect({ reveal: 0 });
      const surface = await visitor.settle();
      await visitor.press('#beneath');
      await visitor.expect({ reveal: 100 });
      await visitor.sceneChangedFrom(surface, 'beneath');
      await visitor.shot('desktop-revealed');
      await visitor.press('#surface');
      await visitor.expect({ reveal: 0 });
    },
  },
  {
    name: 'labels R and 27', layout: 'desktop',
    async run(visitor) {
      const { rest } = visitor;
      await visitor.press('#beneath');
      await visitor.expect({ reveal: 100 });
      const pair = await visitor.settle();

      await visitor.press('#baby');
      await visitor.chosen('R');
      await visitor.sceneChangedFrom(pair, 'focus on R');
      await visitor.shot('desktop-focus-R');
      await visitor.press('#next');
      const next = await until(() => visitor.state(), state => UNIVERSAL.test(state.tooth) && state.tooth !== 'R', '#next did not move to another tooth');
      assert.equal(next.view, 'focus');
      await visitor.chosen(next.tooth);
      await visitor.press('#prev');
      await visitor.chosen('R');
      await visitor.press('#home');
      await visitor.expect({ view: 'pair', reveal: rest.reveal });

      await visitor.press('#beneath');
      await visitor.expect({ reveal: 100 });
      await visitor.press('#adult');
      await visitor.chosen('27');
      await visitor.shot('desktop-focus-27');
      // Escape leads back to the section the label belongs to. The button always leads to the full mouth.
      await visitor.page.keyboard.press('Escape');
      await visitor.expect({ view: 'pair', reveal: 100 });
      await visitor.press('#baby');
      await visitor.chosen('R');
      await visitor.press('#back');
      await visitor.expect({ view: 'mouth' });
    },
  },
  {
    name: 'whole mouth and reset', layout: 'desktop',
    async run(visitor) {
      const before = await visitor.settle();
      await visitor.press('#whole');
      await visitor.expect({ view: 'mouth' });
      await visitor.sceneChangedFrom(before, 'whole mouth');
      await visitor.shot('desktop-mouth');
      for (const [phase,n] of [['primary',20],['permanent',28],['mixed',24]]) {
        await visitor.press(age(phase));
        await visitor.mouth(phase, n);
      }
      await visitor.press('#home');
      await visitor.expect({ view: 'pair', reveal: visitor.rest.reveal });
      await visitor.shot('desktop-reset');
    },
  },
  {
    name: 'guided tour', layout: 'desktop',
    async run(visitor) {
      await visitor.settle();
      const before = await visitor.state();
      await visitor.press('#tour');
      visitor.result.details.tour = await until(() => visitor.state(), state => !isDeepStrictEqual(state, before), 'The tour did not start', 30_000);
      await visitor.shot('desktop-tour', { settle: false });
      await visitor.press('#tour');
      const stopped = await visitor.steady('The tour did not stop');
      await delay(TOUR_HOLD);
      assert.deepEqual(await visitor.state(), stopped, 'The tour went on after it was stopped');
      await visitor.press('#whole');
      await visitor.expect({ view: 'mouth' });
      await visitor.press('#home');
      await visitor.expect({ view: 'pair', reveal: visitor.rest.reveal });
    },
  },
  {
    name: 'mobile with reduced motion', layout: 'mobile',
    async run(visitor) {
      const { page, engine, result } = visitor;
      await visitor.shot('mobile-rest');
      for (const control of CONTROLS) await visitor.reachable(control);
      await visitor.fits();
      const still = await visitor.settle();
      await delay(1_000);
      assert.ok(changed(still, await visitor.scene()) < 0.005, 'The scene keeps moving at rest although reduced motion is on');

      if (engine === 'chromium') {
        await visitor.press('#surface');
        await visitor.expect({ reveal: 0 });
        await visitor.drag();
        await until(() => visitor.state(), state => state.reveal >= 50, 'Dragging a finger did not reveal');
      } else {
        result.details.touchDrag = 'not tested: Playwright cannot drag a finger in this browser';
      }
      await visitor.press('#beneath');
      await visitor.expect({ view: 'pair', reveal: 100 });
      await visitor.reachable('#adult');
      await visitor.shot('mobile-revealed');
      await visitor.fits();

      await visitor.press('#baby');
      await visitor.expect({ view: 'focus', tooth: 'R' });
      await visitor.reachable('#next');
      await visitor.reachable('#prev');
      await visitor.shot('mobile-focus-R');
      await visitor.fits();
      await visitor.press('#home');
      await visitor.expect({ view: 'pair', reveal: visitor.rest.reveal });

      await visitor.press('#whole');
      await visitor.expect({ view: 'mouth' });
      await visitor.shot('mobile-mouth');
      await visitor.fits();

      await visitor.watchMoves();
      await visitor.press(age('primary'));
      await visitor.mouth('primary', 20);
      await visitor.pick('K');
      await visitor.chosen('K');
      await visitor.reachable('#back');
      await visitor.shot('mobile-explore-focus');
      await visitor.fits();
      // A phone opens the small arches in a larger window, where a finger can hit one tooth.
      await visitor.press('#mapToggle');
      await visitor.reachable('#map button[data-id="A"]');
      await visitor.shot('mobile-map', { settle: false });
      await visitor.fits();
      await visitor.press('#map button[data-id="A"]');
      await visitor.chosen('A');
      await visitor.press('#back');
      await visitor.mouth('primary', 20);
      assert.deepEqual(await visitor.moves(), [], 'The teeth travel although reduced motion is on');

      await visitor.press('#home');
      await visitor.expect({ view: 'pair' });
      await page.setViewportSize({ width: 320, height: 640 });
      await visitor.shot('mobile-320');
      await visitor.fits();
      await visitor.press('#whole');
      await visitor.press(age('primary'));
      await visitor.mouth('primary', 20);
      await visitor.fits();
      // The tooth map button appears about where this tooth was. One tap must not press both.
      await visitor.pick('B');
      await visitor.chosen('B');
      await visitor.fits();
      await visitor.reachable('#back');
    },
  },
];

const pictures = [
  about,
  growth,
  explore,
  {
    name: 'desktop pictures', layout: 'desktop',
    async run(visitor) {
      await visitor.shot('desktop-rest');
      await visitor.press('#beneath');
      await visitor.expect({ reveal: 100 });
      await visitor.shot('desktop-revealed');
      await visitor.press('#baby');
      await visitor.expect({ view: 'focus', tooth: 'R' });
      await visitor.shot('desktop-focus-R');
      await visitor.press('#home');
      await visitor.expect({ view: 'pair' });
      await visitor.press('#whole');
      await visitor.expect({ view: 'mouth' });
      await visitor.shot('desktop-mouth');
      await tourChapters(visitor);
    },
  },
  { name: 'mobile picture', layout: 'mobile', async run(visitor) {
    await visitor.shot('mobile-rest');
    await visitor.press('#whole');
    await visitor.expect({view:'mouth'});
    await visitor.shot('mobile-mouth');
    await visitor.pick('7');
    await visitor.chosen('7');
    await visitor.shot('mobile-lateral');
    await visitor.fits();
  } },
];

const text = error => stripVTControlCharacters(String(error?.message ?? error)).slice(0, 2_000);

async function runTest(browser, engine, test, site, out) {
  const started = Date.now();
  const result = {
    engine, name: test.name, outcome: 'passed', opened: false, seconds: 0,
    errors: [], pageErrors: [], externalRequests: [], missingFiles: [], pictures: [], details: {},
  };
  site.missing.length = 0;
  const layout = LAYOUTS[test.layout];
  const context = await browser.newContext({ ...layout, serviceWorkers: 'block' });
  try {
    await context.route(url => /^https?:$/.test(url.protocol) && url.origin !== site.origin, route => {
      result.externalRequests.push(route.request().url());
      return route.abort().catch(() => {});
    });
    const page = await context.newPage();
    page.on('pageerror', error => result.pageErrors.push(text(error)));
    page.on('console', message => { if (message.type() === 'error') result.pageErrors.push(text(message.text())); });
    page.on('websocket', socket => result.externalRequests.push(socket.url()));
    const visitor = new Visitor(page, { engine, touch: Boolean(layout.hasTouch), out, result });
    try {
      await within((async () => {
        await visitor.open(site.origin);
        result.opened = true;
        await test.run(visitor);
      })(), TEST_LIMIT, 'The test');
    } catch (error) {
      result.errors.push(text(error));
      const file = `${engine}-failed-${test.name.replace(/\W+/g, '-')}.png`;
      await page.screenshot({ path: path.join(out, file), caret: 'initial', timeout: 5_000 }).then(() => result.pictures.push(file), () => {});
    }
  } catch (error) {
    result.errors.push(text(error));
  } finally {
    await within(context.close(), 15_000, 'Closing the page').catch(error => result.errors.push(text(error)));
  }
  result.missingFiles.push(...site.missing);
  if (result.pageErrors.length) result.errors.push(`The page reported ${result.pageErrors.length} error(s): ${result.pageErrors[0]}`);
  if (result.externalRequests.length) result.errors.push(`The page asked for ${result.externalRequests.join(', ')}`);
  if (result.missingFiles.length) result.errors.push(`Missing from the site: ${result.missingFiles.join(', ')}`);
  if (result.errors.length) result.outcome = 'failed';
  result.seconds = (Date.now() - started) / 1000;
  return result;
}

async function main() {
  const out = process.env.POPPY_EVIDENCE;
  assert.ok(out, 'Set POPPY_EVIDENCE to a folder for the pictures and results.');
  fs.mkdirSync(out, { recursive: true });
  const playwright = require(process.env.POPPY_TEST_PLAYWRIGHT || 'playwright');
  const selected = FAST ? pictures : tests;
  const report = { mode: FAST ? 'fast' : 'full', finished: false, browsers: {}, passed: 0, failed: 0, notRun: 0, tests: [] };
  const save = () => {
    const count = outcome => report.tests.filter(test => test.outcome === outcome).length;
    Object.assign(report, { passed: count('passed'), failed: count('failed'), notRun: count('not run') });
    fs.writeFileSync(path.join(out, 'smoke-results.json'), JSON.stringify(report, null, 2) + '\n');
  };
  const add = result => {
    report.tests.push(result);
    save(); // A run that is cut short still leaves what it found.
    console.log(`${result.outcome.toUpperCase()}  ${result.engine}  ${result.name}`);
    for (const error of result.errors ?? []) console.log('  ' + error);
  };
  setTimeout(() => {
    console.error(`Stopped after ${RUN_LIMIT / 60_000} minutes.`);
    process.exit(1); // Playwright ends its browsers with this process.
  }, RUN_LIMIT).unref();

  const site = await serve(ROOT);
  try {
    for (const engine of FAST ? ['chromium'] : ['chromium', 'webkit']) {
      let browser;
      let usable = true;
      try {
        browser = await playwright[engine].launch(LAUNCH[engine]);
        report.browsers[engine] = browser.version();
        for (const test of selected) {
          if (!usable) {
            add({ engine, name: test.name, outcome: 'not run' });
            continue;
          }
          const result = await runTest(browser, engine, test, site, out);
          add(result);
          usable = result.opened; // Do not wait for the same broken page again.
        }
      } catch (error) {
        add({ engine, name: 'browser', outcome: 'failed', errors: [text(error)] });
      } finally {
        if (browser) await within(browser.close(), 15_000, 'Closing the browser').catch(error => console.error(text(error)));
      }
    }
    report.finished = true;
  } finally {
    await site.close();
    save();
  }
  console.log(`${report.passed} passed, ${report.failed} failed, ${report.notRun} not run`);
  if (report.failed || report.notRun) process.exitCode = 1;
}

module.exports = {serve, LAUNCH};
if (require.main === module) main().catch(error => {
  console.error(text(error));
  process.exitCode = 1;
});
