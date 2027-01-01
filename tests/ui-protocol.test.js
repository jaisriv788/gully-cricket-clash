/* UI + online protocol tests with jsdom, a virtual clock and a fake
   PeerJS broker. Needs jsdom (npm --prefix tests install); skips cleanly
   without it. Run: node tests/ui-protocol.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (e) {
  console.log('ui-protocol.test.js SKIP (jsdom not installed — run npm --prefix tests install)');
  process.exit(0);
}
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '');
const scripts = ['state.js', 'audio.js', 'render.js', 'network.js', 'game.js']
  .map((f) => fs.readFileSync(path.join(root, 'js', f), 'utf8'));

/* Fake PeerJS broker shared by all windows in a scenario. */
function makeBroker() {
  const peers = new Map();
  class FakeConn {
    constructor() { this.handlers = {}; this.open = false; this.other = null; }
    on(ev, cb) { (this.handlers[ev] = this.handlers[ev] || []).push(cb); }
    emit(ev, arg) { (this.handlers[ev] || []).forEach((cb) => cb(arg)); }
    send(msg) {
      const copy = JSON.parse(JSON.stringify(msg));
      const other = this.other;
      queueMicrotask(() => other && other.emit('data', copy));
    }
    close() {
      this.open = false;
      const other = this.other;
      queueMicrotask(() => { this.emit('close'); if (other) { other.open = false; other.emit('close'); } });
    }
  }
  class FakePeer {
    constructor(idOrOpts) {
      this.id = typeof idOrOpts === 'string'
        ? idOrOpts : 'guest-' + Math.random().toString(36).slice(2, 9);
      this.handlers = {};
      this.destroyed = false;
      if (peers.has(this.id)) {
        queueMicrotask(() => this.emit('error', { type: 'unavailable-id' }));
      } else {
        peers.set(this.id, this);
        queueMicrotask(() => this.emit('open', this.id));
      }
    }
    on(ev, cb) { (this.handlers[ev] = this.handlers[ev] || []).push(cb); }
    emit(ev, arg) { (this.handlers[ev] || []).forEach((cb) => cb(arg)); }
    connect(remoteId) {
      const mine = new FakeConn();
      const theirs = new FakeConn();
      mine.other = theirs; theirs.other = mine;
      const remote = peers.get(remoteId);
      queueMicrotask(() => {
        if (!remote) { this.emit('error', { type: 'peer-unavailable' }); return; }
        remote.emit('connection', theirs);
        mine.open = true; theirs.open = true;
        mine.emit('open'); theirs.emit('open');
      });
      return mine;
    }
    reconnect() {}
    destroy() { this.destroyed = true; peers.delete(this.id); }
  }
  return FakePeer;
}

function makeWindow(broker, savedSession) {
  const dom = new JSDOM(html, {
    url: 'http://localhost/gully-cricket-clash/',
    runScripts: 'outside-only',
    pretendToBeVisual: false
  });
  const w = dom.window;
  let vnow = 100000;
  let timerSeq = 0;
  const timers = new Map();
  let rafQueue = [];
  w.setTimeout = (fn, ms) => { const id = ++timerSeq; timers.set(id, { fn, due: vnow + (ms || 0) }); return id; };
  w.clearTimeout = (id) => timers.delete(id);
  w.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
  Object.defineProperty(w, 'performance', { value: { now: () => vnow } });
  // Canvas 2D stub (the 3D module is not loaded in jsdom; 2D fallback path).
  const ctxStub = new Proxy({}, {
    get(t, prop) {
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop in t) return t[prop];
      return function () {};
    },
    set(t, prop, v) { t[prop] = v; return true; }
  });
  w.HTMLCanvasElement.prototype.getContext = () => ctxStub;
  w.Peer = broker;
  if (savedSession) {
    Object.keys(savedSession).forEach((k) => w.sessionStorage.setItem(k, savedSession[k]));
  }
  scripts.forEach((code) => w.eval(code));
  const api = {
    w, doc: w.document,
    now: () => vnow,
    async advance(ms) {
      const end = vnow + ms;
      while (vnow < end) {
        vnow = Math.min(end, vnow + 25);
        let ran = true;
        while (ran) {
          ran = false;
          for (const [id, t] of [...timers.entries()]) {
            if (t.due <= vnow) { timers.delete(id); t.fn(); ran = true; }
          }
        }
        const queue = rafQueue; rafQueue = [];
        queue.forEach((cb) => cb(vnow));
        await Promise.resolve();
        await new Promise((r) => setImmediate(r));
      }
    },
    visible(id) { return !w.document.getElementById(id).classList.contains('hidden'); },
    click(id) { w.document.getElementById(id).click(); },
    key(k) {
      w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
    },
    keyUp(k) {
      w.document.dispatchEvent(new w.KeyboardEvent('keyup', { key: k, bubbles: true }));
    },
    pointer(type, x, y, targetId) {
      const el = w.document.getElementById(targetId || 'stage');
      el.dispatchEvent(new w.MouseEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y
      }));
    },
    swipe(x1, y1, x2, y2, targetId) {
      this.pointer('pointerdown', x1, y1, targetId);
      this.pointer('pointermove', (x1 + x2) / 2, (y1 + y2) / 2, targetId);
      this.pointer('pointermove', x2, y2, targetId);
      this.pointer('pointerup', x2, y2, targetId);
    }
  };
  return api;
}

async function flush() {
  await Promise.resolve();
  await new Promise((r) => setImmediate(r));
}

/* Drive one window through whatever the game asks for, until the result
   panel shows or the step budget runs out. Returns true if finished. */
function quickMatch(win, mode) {
  win.doc.querySelector('[data-mode="' + mode + '"]').click();
  win.doc.querySelector('[data-overs="custom"]').click();
  win.doc.getElementById('input-custom-overs').value = '1';
  win.doc.querySelector('[data-wickets="1"]').click();
}
async function driveFlow(win) {
  if (win.visible('panel-toss')) {
    if (!win.doc.getElementById('toss-call-row').classList.contains('hidden')) {
      win.click('btn-toss-heads');
    } else if (!win.doc.getElementById('toss-choice-row').classList.contains('hidden')) {
      win.click('btn-toss-bat');
    }
    await win.advance(420);
    return true;
  }
  if (win.visible('panel-pitch')) {
    const btn = win.doc.getElementById('btn-pitch-continue');
    if (!btn.disabled) win.click('btn-pitch-continue');
    await win.advance(160);
    return true;
  }
  if (win.visible('panel-order')) {
    const btn = win.doc.getElementById('btn-order-confirm');
    if (!btn.disabled) win.click('btn-order-confirm');
    await win.advance(160);
    return true;
  }
  return false;
}
async function drive(win, maxSteps, partner) {
  for (let step = 0; step < maxSteps; step++) {
    if (win.visible('panel-result')) return true;
    if (partner && await driveFlow(partner)) { await win.advance(160); continue; }
    if (await driveFlow(win)) { if (partner) await partner.advance(160); continue; }
    if (partner && partner.visible('controls-interactive')) {
      const ps = partner.doc.getElementById('btn-stay');
      const pt = partner.doc.getElementById('btn-throw');
      if (!ps.disabled && !ps.closest('.hidden')) ps.click();
      if (!pt.disabled && !pt.closest('.hidden')) pt.click();
      await partner.advance(450); await win.advance(450);
      continue;
    }
    if (win.visible('controls-interactive')) {
      const stay = win.doc.getElementById('btn-stay');
      const thr = win.doc.getElementById('btn-throw');
      if (!stay.disabled && !stay.closest('.hidden')) stay.click();
      if (!thr.disabled && !thr.closest('.hidden')) thr.click();
      await win.advance(450);
      if (partner) await partner.advance(450);
      continue;
    }
    if (win.visible('btn-skip-replay')) { win.click('btn-skip-replay'); await win.advance(80); continue; }
    if (partner && partner.visible('btn-skip-replay')) {
      partner.click('btn-skip-replay'); await partner.advance(80); await win.advance(80); continue;
    }
    // Online: batting controls now show while the bowler aims, so drive
    // the partner's bowling turn too or neither side can proceed.
    if (partner && partner.visible('controls-bowling') && !win.visible('controls-bowling')) {
      const pBowl = partner.doc.getElementById('btn-bowl');
      if (!pBowl.classList.contains('releasing')) {
        partner.key('ArrowRight');
        const pv = partner.doc.querySelectorAll('.variation-btn');
        if (pv.length) pv[step % pv.length].click();
        const fb = partner.doc.querySelectorAll('#bowl-field .seg');
        if (fb.length) fb[step % fb.length].click();
        partner.click('btn-bowl');
        await partner.advance(500); await win.advance(500);
      } else {
        partner.click('btn-bowl'); // release
        await partner.advance(150); await win.advance(150);
      }
      continue;
    }
    if (win.visible('panel-pass')) { win.click('btn-pass-ready'); await win.advance(60); continue; }
    if (win.visible('panel-break')) {
      const btn = win.doc.getElementById('btn-break-continue');
      if (!btn.classList.contains('hidden')) { win.click('btn-break-continue'); await win.advance(60); continue; }
    }
    if (win.visible('controls-bowling')) {
      const bowlBtn = win.doc.getElementById('btn-bowl');
      if (!bowlBtn.classList.contains('releasing')) {
        // Aim with keyboard + set a field, like a real bowler.
        win.key('ArrowLeft'); win.key('ArrowLeft'); win.key('ArrowDown');
        const varBtns = win.doc.querySelectorAll('.variation-btn');
        if (varBtns.length) varBtns[(step + 2) % varBtns.length].click();
        const fieldBtns = win.doc.querySelectorAll('#bowl-field .seg');
        if (fieldBtns.length && step % 2 === 0) fieldBtns[step % fieldBtns.length].click();
        win.click('btn-bowl'); // start run-up / release meter
        await win.advance(760); // needle near the green
        if (partner) await partner.advance(760);
        win.click('btn-bowl'); // RELEASE
        await win.advance(80);
        continue;
      }
    }
    if (win.visible('controls-batting')) {
      // Crease movement + footwork + combo shot. Contact time varies by
      // mode, so probe with arrows (too-early presses are ignored).
      win.click('btn-mode-loft'); // mode select (synced online via crease msg)
      win.key('a'); await win.advance(220); win.keyUp('a'); // shuffle across
      if (partner) await partner.advance(220);
      win.key('w'); // front foot held
      for (let attempt = 0; attempt < 4 && win.visible('controls-batting'); attempt++) {
        await win.advance(950);
        if (partner) await partner.advance(950);
        if (!win.visible('controls-batting')) break;
        win.key('Shift');
        win.key(step % 3 === 0 ? 'ArrowLeft' : step % 3 === 1 ? 'ArrowUp' : 'ArrowRight');
        if (step % 3 === 0) win.key('ArrowUp'); // diagonal combo NW
        win.keyUp('Shift');
        await win.advance(160);
        if (partner) await partner.advance(160);
      }
      win.keyUp('w');
      continue;
    }
    await win.advance(300);
    if (partner) await partner.advance(300);
  }
  return win.visible('panel-result');
}

(async () => {
  /* ---- Guide + v3 controls exist and match the documented combos ---- */
  {
    const win = makeWindow(makeBroker());
    await flush();
    assert(win.doc.getElementById('btn-guide-menu'), 'menu How to Play button');
    win.click('btn-guide-menu');
    await win.advance(50);
    assert(win.visible('panel-help'), 'guide opens from menu');
    const shotRows = win.doc.querySelectorAll('#guide-shots tbody tr');
    assert(shotRows.length >= 20, 'guide shot combo table rows: ' + shotRows.length);
    const guideText = win.doc.getElementById('panel-help').textContent;
    for (const name of ['Cover drive', 'Sweep', 'Reverse sweep', 'Cut', 'Pull', 'Hook',
      'Dig out', 'Late cut', 'Move in crease', 'Attacking', 'Death Overs', 'Spin Trap',
      'swipe', 'Tap on the pitch = leave', 'RUN', 'STAY', 'THROW', 'DIVE', 'fielding',
      'wagon wheel', 'pitch map', 'replay', 'run out',
      'Defence', 'Stroke', 'Loft', 'joystick', 'double-tap or hold the Defence button',
      'variation wheel', 'power meter', 'toss', 'pitch report', 'batting order',
      'scorecard', 'timing strip', '2 / 5 / 10 / 20 overs', 'Heads', 'Tails']) {
      assert(guideText.includes(name), 'guide mentions ' + name);
    }
    const fieldRows = win.doc.querySelectorAll('#guide-fields tbody tr');
    assert.strictEqual(fieldRows.length, 6, 'guide field table rows');
    win.click('btn-help-close');
    // v5: joystick + Defence/Stroke/Loft, variation wheel, toss/pitch/order/scorecard.
    assert.strictEqual(win.doc.querySelectorAll('.pad-btn').length, 0, 'no shot pad');
    assert(win.doc.getElementById('joystick') && win.doc.getElementById('bowl-joystick'),
      'batting + bowling joysticks');
    assert.strictEqual(win.doc.querySelectorAll('.shot-mode-btn').length, 3, 'Defence/Stroke/Loft buttons');
    assert(win.doc.getElementById('btn-mode-stroke').classList.contains('selected'),
      'Stroke selected by default');
    // v6: graphics quality select persists in sessionStorage only.
    const gfxSel = win.doc.getElementById('graphics-quality');
    assert(gfxSel, 'graphics quality select in menu');
    assert.deepStrictEqual([...gfxSel.options].map((o) => o.value),
      ['auto', 'high', 'medium', 'low'], 'graphics options');
    gfxSel.value = 'low';
    gfxSel.dispatchEvent(new win.w.Event('change', { bubbles: true }));
    await win.advance(20);
    assert.strictEqual(win.w.sessionStorage.getItem('gully-cricket-clash:graphics'),
      'low', 'graphics choice in sessionStorage');
    assert(guideText.includes('Graphics quality') && guideText.includes('motion blur'),
      'guide explains graphics quality');
    const varBtns = win.doc.querySelectorAll('.variation-btn');
    assert.strictEqual(varBtns.length, win.w.GCC.VARIATIONS.length,
      'variation wheel has every GCC.VARIATIONS entry');
    assert.strictEqual(win.doc.querySelectorAll('.variation-group').length, 2, 'pace + spin groups');
    for (const id of ['panel-toss', 'panel-pitch', 'panel-order', 'panel-scorecard',
      'timing-strip', 'timing-marker', 'field-diagram', 'btn-scorecard',
      'hud-striker', 'hud-nonstriker', 'hud-bowler', 'rotate-hint']) {
      assert(win.doc.getElementById(id), 'v5 DOM #' + id);
    }
    for (const f of ['2', '5', '10', '20', 'custom']) {
      assert(win.doc.querySelector('[data-format="' + f + '"]'), 'format preset ' + f);
    }
    assert(win.doc.getElementById('btn-foot-front') && win.doc.getElementById('btn-foot-back'),
      'FRONT/BACK chips remain');
    assert(win.doc.getElementById('crease-dot'), 'crease meter remains');
    assert(win.doc.getElementById('aim-pad') && win.doc.getElementById('field-map'));
    assert(win.doc.getElementById('pitch-map'), 'pitch map mini in bowling controls');
    assert(win.doc.getElementById('btn-wagon') && win.doc.getElementById('wagon-canvas'),
      'wagon wheel toggle + canvas');
    assert(win.doc.getElementById('btn-run') && win.doc.getElementById('btn-stay') &&
      win.doc.getElementById('btn-throw') && win.doc.getElementById('btn-dive'),
      'interactive RUN/STAY/THROW/DIVE chips exist');
    assert.strictEqual(win.doc.querySelectorAll('#bowl-field .seg').length, 6, 'field preset buttons');
    console.log('  guide + v5 joystick/mode/wheel controls: PASS');
  }

  /* ---- Vs Computer: toss -> pitch -> order -> match, sessionStorage only ---- */
  {
    const win = makeWindow(makeBroker());
    await flush();
    // Format presets set overs + suggested wickets.
    win.doc.querySelector('[data-mode="computer"]').click();
    win.doc.querySelector('[data-format="10"]').click();
    assert(win.doc.querySelector('[data-format="10"]').classList.contains('active'), '10-over format active');
    assert(win.doc.querySelector('[data-wickets="8"]').classList.contains('active'), '10 overs suggests 8 wickets');
    win.doc.querySelector('[data-format="20"]').click();
    assert(win.doc.querySelector('[data-wickets="10"]').classList.contains('active'), '20 overs suggests 10 wickets');
    quickMatch(win, 'computer');
    win.click('btn-start');
    await win.advance(100);
    assert(win.visible('panel-toss'), 'toss screen first');
    win.click('btn-toss-heads');
    for (let i = 0; i < 30 && !win.visible('panel-pitch'); i++) {
      if (!win.doc.getElementById('toss-choice-row').classList.contains('hidden')) {
        win.click('btn-toss-bat');
      }
      await win.advance(300);
    }
    assert(win.visible('panel-pitch'), 'pitch report after toss');
    assert(win.doc.getElementById('pitch-report').textContent.includes('Par score'), 'pitch par shown');
    win.click('btn-pitch-continue');
    await win.advance(100);
    assert(win.visible('panel-order'), 'batting order after pitch');
    assert.strictEqual(win.doc.querySelectorAll('.order-row').length, 22, 'both XIs shown');
    const firstName = win.doc.querySelector('.order-row .order-name').textContent;
    win.doc.querySelector('.order-row .order-move button:last-child').click(); // move opener down
    assert(win.doc.querySelector('.order-row .order-name').textContent !== firstName,
      'own XI reorder works');
    win.click('btn-order-confirm');
    await win.advance(150);
    assert(win.visible('hud'), 'score strip shows at match start');
    assert(win.doc.getElementById('hud-striker').textContent.length > 2, 'striker in score strip');
    assert(win.doc.getElementById('hud-bowler').textContent.length > 2, 'bowler in score strip');
    assert(win.visible('field-diagram-wrap'), 'field diagram visible during play');
    win.click('btn-scorecard');
    await win.advance(60);
    assert(win.visible('panel-scorecard'), 'live scorecard overlay opens');
    assert(win.doc.getElementById('scorecard-body').textContent.includes('Bowler'), 'scorecard figures');
    win.click('btn-scorecard-close');
    const done = await drive(win, 340);
    assert(done, 'vs Computer match completes');
    assert(win.doc.getElementById('result-text').textContent.length > 5, 'result text present');
    assert.strictEqual(win.w.localStorage.length, 0, 'localStorage untouched');
    assert(win.w.sessionStorage.length > 0, 'match kept in sessionStorage');
    const savedState = JSON.parse(win.w.sessionStorage.getItem('gully-cricket-clash:v1'));
    assert(Array.isArray(savedState.wagon) && savedState.wagon.length === 2 &&
      Array.isArray(savedState.wagon[0]) && Array.isArray(savedState.wagon[1]),
      'wagon data in session state');
    assert(Array.isArray(savedState.pitchMap) && savedState.pitchMap.length > 0,
      'pitch map data in session state: ' + JSON.stringify(savedState.pitchMap));
    assert(savedState.pitchMap.some((d) => d.variation), 'variation recorded on deliveries');
    assert(Array.isArray(savedState.card) && savedState.card.length === 2, 'scorecard in state');
    assert(win.doc.getElementById('result-scorecard').textContent.includes('Batter'),
      'result scorecard auto-shown');
    console.log('  vs Computer match: PASS');
  }

  /* ---- Refresh restore: new window, same sessionStorage ---- */
  {
    const broker = makeBroker();
    // Mid-flow refresh: toss -> pitch screen restores.
    {
      const flow = makeWindow(broker);
      await flush();
      quickMatch(flow, 'computer');
      flow.click('btn-start');
      await flow.advance(80);
      flow.click('btn-toss-tails');
      for (let i = 0; i < 30 && !flow.visible('panel-pitch'); i++) {
        if (!flow.doc.getElementById('toss-choice-row').classList.contains('hidden')) {
          flow.click('btn-toss-bowl');
        }
        await flow.advance(300);
      }
      assert(flow.visible('panel-pitch'), 'pitch before refresh');
      const savedFlow = {};
      for (let i = 0; i < flow.w.sessionStorage.length; i++) {
        const k = flow.w.sessionStorage.key(i);
        savedFlow[k] = flow.w.sessionStorage.getItem(k);
      }
      const flow2 = makeWindow(broker, savedFlow);
      await flush();
      await flow2.advance(150);
      assert(flow2.visible('panel-pitch'), 'pitch screen restored after refresh');
    }
    const win = makeWindow(broker);
    await flush();
    quickMatch(win, 'computer');
    win.click('btn-start');
    await win.advance(100);
    for (let i = 0; i < 40 && !win.visible('controls-batting') && !win.visible('controls-bowling'); i++) {
      await driveFlow(win);
      await win.advance(200);
    }
    // Play until at least one ball is bowled (scoreboard chips appear).
    for (let i = 0; i < 80 && !win.doc.querySelector('#hud-balls .ball-chip'); i++) {
      await drive(win, 3);
    }
    assert(win.doc.querySelector('#hud-balls .ball-chip'), 'a ball was bowled before refresh');
    const saved = {};
    for (let i = 0; i < win.w.sessionStorage.length; i++) {
      const k = win.w.sessionStorage.key(i);
      saved[k] = win.w.sessionStorage.getItem(k);
    }
    const scoreBefore = win.doc.getElementById('hud-score').textContent;
    const win2 = makeWindow(broker, saved);
    await flush();
    await win2.advance(200);
    assert(win2.visible('hud'), 'HUD restored after refresh');
    assert.strictEqual(win2.doc.getElementById('hud-score').textContent, scoreBefore,
      'score restored after refresh');
    console.log('  refresh restore: PASS');
  }

  /* ---- Same device pass-and-play ---- */
  {
    const win = makeWindow(makeBroker());
    await flush();
    quickMatch(win, 'local');
    win.click('btn-start');
    await win.advance(100);
    const done = await drive(win, 380);
    assert(done, 'same-device match completes');
    console.log('  same device match: PASS');
  }

  /* ---- Online room code: host + guest, full match, state in sync ---- */
  {
    const broker = makeBroker();
    const host = makeWindow(broker);
    const guest = makeWindow(broker);
    await flush();
    quickMatch(host, 'online');
    host.click('btn-start'); // create room
    await flush(); await host.advance(100);
    const code = host.doc.getElementById('lobby-code').textContent.trim();
    assert(code.length === 5, 'host got a room code: ' + code);
    guest.doc.querySelector('[data-mode="online"]').click();
    guest.doc.querySelector('[data-role="guest"]').click();
    guest.doc.getElementById('input-room-code').value = code;
    guest.click('btn-start'); // join (same default team as host -> re-pick flow)
    await flush(); await guest.advance(100); await host.advance(100); await flush();
    assert(guest.visible('panel-setup'), 'guest asked to re-pick after same-team clash');
    guest.click('btn-start'); // confirm the auto-suggested different team
    await flush(); await guest.advance(100); await host.advance(100); await flush();
    assert(host.visible('btn-lobby-start'), 'host can start after guest joins');
    host.click('btn-lobby-start');
    await flush(); await host.advance(100); await guest.advance(100); await flush();
    assert(host.visible('panel-toss') && guest.visible('panel-toss'), 'both at the toss');
    assert(guest.doc.getElementById('toss-call-row').classList.contains('hidden') === false,
      'guest calls the toss online');
    assert(host.doc.getElementById('toss-call-row').classList.contains('hidden'),
      'host waits for guest call');
    guest.click('btn-toss-heads');
    await flush();
    for (let i = 0; i < 40 && !(host.visible('panel-order') && guest.visible('panel-order')); i++) {
      await driveFlow(host);
      await flush();
      await driveFlow(guest);
      await flush();
      await host.advance(250); await guest.advance(250); await flush();
    }
    assert(host.visible('panel-order') && guest.visible('panel-order'),
      'toss + pitch synced online, both at batting order');
    // Guest reorders own XI (second team list) — host must see the sync.
    const guestRows = guest.doc.querySelectorAll('.order-team')[1].querySelectorAll('.order-row');
    const guestOpener = guestRows[0].querySelector('.order-name').textContent;
    guestRows[0].querySelector('.order-move button:last-child').click();
    await flush(); await host.advance(120); await guest.advance(120); await flush();
    const hostGuestRows = host.doc.querySelectorAll('.order-team')[1].querySelectorAll('.order-row');
    assert(hostGuestRows[0].querySelector('.order-name').textContent !== guestOpener,
      'guest order_update synced to host');
    guest.click('btn-order-confirm');
    await flush(); await host.advance(120); await flush();
    host.click('btn-order-confirm');
    await flush(); await host.advance(150); await guest.advance(150); await flush();
    assert(host.visible('hud') && guest.visible('hud'), 'both players in the match');
    // Force the interactive window on the host to prove online sync:
    // host sends interactive_start, guest answers, host resolves.
    let interactiveResolved = 0;
    host.w.GCC.computeOutcome = () => ({
      runs: 1, wicket: false, dismissal: null, extra: null, legal: true,
      quality: 0.8, banner: null, commentary: 'Into the gap.',
      shotName: 'Cover drive', timingLabel: 'Good timing', shotId: 'cover-drive',
      sector: -38, fieldPreset: 'balanced', creaseX: 0, loft: false, speedKmh: 132
    });
    host.w.GCC.interactiveInfo = () => ({ canRun: true, canField: true, safeRuns: 1, maxRuns: 2 });
    host.w.GCC.resolveInteractive = (outcome, input) => {
      interactiveResolved += 1;
      return Object.assign({}, outcome, {
        runs: input.attemptRun ? 2 : 1, wicket: false, dismissal: null,
        banner: null, commentary: 'Interactive resolved online.'
      });
    };
    const hostState = JSON.parse(host.w.sessionStorage.getItem('gully-cricket-clash:v1'));
    assert(Array.isArray(hostState.fieldByTeam) && hostState.fieldByTeam.length === 2,
      'field settings in synced state');
    // Drive both windows alternately until both see the result.
    let finished = false;
    let guestSawInteractive = false;
    for (let round = 0; round < 60 && !finished; round++) {
      await drive(host, 14, guest);
      await flush();
      if (guest.visible('controls-interactive')) guestSawInteractive = true;
      await drive(guest, 14, host);
      await flush();
      if (guest.visible('controls-interactive')) guestSawInteractive = true;
      finished = host.visible('panel-result') && guest.visible('panel-result');
    }
    assert(finished, 'online match completes on both sides');
    assert(interactiveResolved > 0, 'host resolved interactive windows online: ' + interactiveResolved);
    assert.strictEqual(
      host.doc.getElementById('result-text').textContent,
      guest.doc.getElementById('result-text').textContent,
      'host and guest agree on the result');
    assert.strictEqual(host.w.localStorage.length + guest.w.localStorage.length, 0,
      'localStorage untouched online');
    const hostFinal = JSON.parse(host.w.sessionStorage.getItem('gully-cricket-clash:v1'));
    assert(hostFinal.pitchMap.some((d) => d.variation), 'variation synced online');
    assert(hostFinal.wagon.flat().some((e) => e.mode), 'shot mode synced online');
    console.log('  online room-code match: PASS');
  }

  /* ---- v5 gestures: joystick, modes, swipe shot, variation + power ---- */
  {
    const win = makeWindow(makeBroker());
    await flush();
    quickMatch(win, 'computer');
    win.doc.querySelector('[data-first="a"]').click(); // skip toss, human bats
    win.click('btn-start');
    await win.advance(120);
    assert(win.visible('panel-pitch'), 'pitch screen when toss skipped');
    win.click('btn-pitch-continue');
    await win.advance(80);
    win.click('btn-order-confirm');
    await win.advance(120);
    assert(win.visible('controls-batting'), 'batting overlay shows');
    // Joystick: right = crease, up = FRONT footwork.
    const joy = win.doc.getElementById('joystick');
    joy.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    win.pointer('pointerdown', 112, 60, 'joystick');
    win.pointer('pointerup', 112, 60, 'joystick');
    assert(parseFloat(win.doc.getElementById('crease-dot').style.left) > 55,
      'joystick right moves crease');
    win.pointer('pointerdown', 60, 8, 'joystick');
    win.pointer('pointerup', 60, 8, 'joystick');
    assert(win.doc.getElementById('joystick-foot-label').textContent.includes('FRONT'),
      'joystick up = FRONT footwork');
    win.pointer('pointerdown', 60, 112, 'joystick');
    win.pointer('pointerup', 60, 112, 'joystick');
    assert(win.doc.getElementById('joystick-foot-label').textContent.includes('BACK'),
      'joystick down = BACK footwork');
    // Mode buttons: tap selects.
    win.click('btn-mode-loft');
    assert(win.doc.getElementById('btn-mode-loft').classList.contains('selected'), 'Loft mode selected');
    win.click('btn-mode-stroke');
    assert(win.doc.getElementById('btn-mode-stroke').classList.contains('selected'), 'Stroke mode selected');
    // Crease drag BEFORE release moves the batsman (dot leaves centre).
    const dotBefore = win.doc.getElementById('crease-dot').style.left;
    win.pointer('pointerdown', 200, 300);
    win.pointer('pointermove', 255, 302);
    win.pointer('pointerup', 255, 302);
    const dotAfter = win.doc.getElementById('crease-dot').style.left;
    assert(dotAfter !== dotBefore && parseFloat(dotAfter) > 50,
      'drag before release moves crease: ' + dotBefore + ' -> ' + dotAfter);
    // Swipe during delivery = shot (fires at threshold crossing).
    await win.advance(2400); // into the delivery phase, near contact
    win.swipe(200, 420, 200, 330); // swipe up = straight
    let balled = false;
    for (let i = 0; i < 40 && !balled; i++) {
      if (win.visible('controls-interactive')) {
        const stay = win.doc.getElementById('btn-stay');
        if (!stay.disabled && !stay.closest('.hidden')) stay.click();
      }
      if (win.visible('btn-skip-replay')) win.click('btn-skip-replay');
      await win.advance(300);
      balled = !!win.doc.querySelector('#hud-balls .ball-chip');
    }
    assert(balled, 'swipe shot resolved a ball');
    assert(!win.doc.getElementById('timing-strip').classList.contains('hidden') ||
      win.doc.getElementById('timing-strip-label').textContent.length > 0,
      'timing strip marker shown after shot');
    console.log('  joystick + modes + swipe batting: PASS');
  }
  {
    const win = makeWindow(makeBroker());
    await flush();
    quickMatch(win, 'computer');
    win.doc.querySelector('[data-first="b"]').click(); // computer bats, human bowls
    win.click('btn-start');
    await win.advance(120);
    win.click('btn-pitch-continue');
    await win.advance(80);
    win.click('btn-order-confirm');
    await win.advance(120);
    assert(win.visible('controls-bowling'), 'bowling controls show');
    // Variation wheel selection.
    win.doc.querySelector('[data-variation="googly"]').click();
    assert(win.doc.querySelector('[data-variation="googly"]').classList.contains('selected'),
      'googly selected in variation wheel');
    assert(win.doc.getElementById('variation-desc').textContent.includes('Googly'),
      'variation description shown');
    // Bowling joystick aim.
    const bjoy = win.doc.getElementById('bowl-joystick');
    bjoy.getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 120 });
    const aimJoyBefore = win.doc.getElementById('aim-readout').textContent;
    win.pointer('pointerdown', 112, 20, 'bowl-joystick');
    win.pointer('pointerup', 112, 20, 'bowl-joystick');
    assert(win.doc.getElementById('aim-readout').textContent !== aimJoyBefore,
      'bowling joystick moves aim');
    const aimBefore = win.doc.getElementById('aim-readout').textContent;
    // Drag on the pitch = exact aim.
    win.pointer('pointerdown', 200, 300);
    win.pointer('pointermove', 300, 380);
    win.pointer('pointerup', 300, 380);
    const aimAfter = win.doc.getElementById('aim-readout').textContent;
    assert(aimAfter !== aimBefore, 'drag on pitch moves aim: ' + aimBefore + ' -> ' + aimAfter);
    // Swipe up = bowl (starts run-up / release meter).
    win.swipe(200, 460, 200, 350);
    await win.advance(60);
    assert(win.doc.getElementById('btn-bowl').classList.contains('releasing'),
      'swipe up starts the release meter');
    // Tap stage during meter = release.
    win.pointer('pointerdown', 200, 300);
    await win.advance(80);
    assert(!win.doc.getElementById('btn-bowl').classList.contains('releasing'),
      'tap during meter releases the ball');
    console.log('  variation wheel + joystick aim + power meter: PASS');
  }

  /* ---- Interactive RUN/STAY chips appear; timeout resolves ---- */
  {
    const win = makeWindow(makeBroker());
    await flush();
    win.w.GCC.interactiveInfo = () => ({ canRun: true, canField: true, safeRuns: 1, maxRuns: 2 });
    win.w.GCC.computeOutcome = () => ({
      runs: 1, wicket: false, dismissal: null, extra: null, legal: true,
      quality: 0.8, banner: null, commentary: 'Into the gap.',
      shotName: 'Cover drive', timingLabel: 'Good timing', shotId: 'cover-drive',
      sector: -38, fieldPreset: 'balanced', creaseX: 0, loft: false, speedKmh: 132
    });
    let resolvedInput = null;
    win.w.GCC.resolveInteractive = (outcome, input) => {
      resolvedInput = input;
      return Object.assign({}, outcome, {
        runs: input.attemptRun ? 2 : 1, wicket: false, dismissal: null,
        banner: null, commentary: 'Interactive test outcome.'
      });
    };
    quickMatch(win, 'computer');
    win.doc.querySelector('[data-first="a"]').click();
    win.click('btn-start');
    await win.advance(120);
    win.click('btn-pitch-continue');
    await win.advance(80);
    win.click('btn-order-confirm');
    await win.advance(120);
    // Play a shot, then wait for the decision window.
    await win.advance(2400);
    win.key('ArrowUp');
    let sawChips = false;
    for (let i = 0; i < 30 && !sawChips; i++) {
      await win.advance(200);
      sawChips = win.visible('controls-interactive') &&
        !win.doc.getElementById('btn-run').closest('.hidden') &&
        !win.doc.getElementById('btn-stay').closest('.hidden');
    }
    assert(sawChips, 'RUN/STAY chips appear in the decision window');
    // Do nothing: the ~3.2s timeout must resolve it (stay default).
    await win.advance(4200);
    assert(!win.visible('controls-interactive'), 'interactive window closed after timeout');
    assert(resolvedInput && resolvedInput.attemptRun === false,
      'timeout defaults to stay: ' + JSON.stringify(resolvedInput));
    assert(win.doc.querySelector('#hud-balls .ball-chip'), 'ball applied after timeout');
    assert.strictEqual(win.w.localStorage.length, 0, 'localStorage untouched (interactive)');
    console.log('  interactive chips + timeout: PASS');
  }

  console.log('ui-protocol.test.js PASS');
  process.exit(0); // PeerJS heartbeat intervals would otherwise keep Node alive
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
