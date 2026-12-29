/* 3D scene construction + choreography test.
   Needs three (npm --prefix tests install). Skips cleanly without it. */
import assert from 'node:assert';
let THREE;
try {
  THREE = await import('three');
} catch (e) {
  console.log('scene3d.test.mjs SKIP (three not installed — run npm --prefix tests install)');
  process.exit(0);
}
const { createScene3D } = await import('../js/scene3d.js');
import { createRequire } from 'node:module';
const GCC = createRequire(import.meta.url)('../js/state.js');

let renders = 0;
const stubRenderer = () => ({
  shadowMap: {}, setSize() {}, setPixelRatio() {},
  render(scene, camera) { renders++; assert(scene && camera); },
  dispose() {}
});
const api = createScene3D(THREE, {}, { rendererFactory: stubRenderer });
api.resize(1280, 720);
api.resize(390, 844); // portrait phone

const bat = { code: 'IND', primary: '#1b62c4', dark: '#0f3f80', trim: '#ff9933' };
const bowl = { code: 'AUS', primary: '#f2b705', dark: '#c78f00', trim: '#00703c' };
let now = 1000;
const base = {
  battingTeam: bat, bowlingTeam: bowl, reserveBottom: 190, excitement: 0.2,
  delivery: { line: 0, length: 'good', type: 'fast', release: 0.85 },
  matchKey: 'test:IND-AUS:1', scoreText: 'IND 42/1', scoreSub: 'Need 16 off 9'
};
function frames(state, n, step = 50) {
  for (let i = 0; i < n; i++) { now += step; api.draw(state, now); }
}
function ballCycle(delivery, shotDirection, outcome, extra = {}) {
  let start = now;
  frames({ ...base, phase: 'idle', phaseStart: start, delivery }, 6);
  start = now;
  frames({ ...base, phase: 'runup', phaseStart: start, runupMs: 1250, delivery, showLandingMarker: true }, 25);
  start = now;
  frames({ ...base, phase: 'delivery', phaseStart: start, deliveryMs: 1080, delivery, showTimingRing: true, shotDirection, swingStartedAt: start + 1000, ...extra }, 22);
  start = now;
  frames({ ...base, phase: 'outcome', phaseStart: start, outcomeMs: 3200, delivery, shotDirection, swingStartedAt: start - 80, outcome, outcomeSeq: Math.random(), ...extra }, 64);
  return api._test.getOutcomePlan();
}

frames({ ...base, phase: 'idle', phaseStart: now, menuMode: true }, 10);
assert.strictEqual(ballCycle(base.delivery, 'straight',
  { runs: 6, wicket: false, dismissal: null, extra: null, shotName: 'Straight drive', loft: true },
  { shotLoft: true }).kind, 'six');
assert.strictEqual(ballCycle({ line: 0, length: 'yorker', type: 'yorker' }, null,
  { runs: 0, wicket: true, dismissal: 'bowled', extra: null, shotName: 'No shot' }).kind, 'bowled');
assert.strictEqual(ballCycle({ line: -2, length: 'short', type: 'bouncer' }, 'off',
  { runs: 4, wicket: false, dismissal: null, extra: null, shotName: 'Cut shot' }).kind, 'four');
assert.strictEqual(ballCycle({ line: 1, length: 'good', type: 'spin' }, 'leg',
  { runs: 2, wicket: false, dismissal: null, extra: null, shotName: 'Sweep shot' }).kind, 'runs');
assert.strictEqual(ballCycle({ line: 2, length: 'good', type: 'fast' }, 'leave',
  { runs: 1, wicket: false, dismissal: null, extra: 'wide', shotName: 'Leave' }).kind, 'keeper');
assert.strictEqual(ballCycle(base.delivery, 'straight',
  { runs: 0, wicket: true, dismissal: 'caught', extra: null, shotName: 'Straight drive', loft: true },
  { shotLoft: true }).kind, 'caught');

// Odd runs swap the striker for the next ball.
const strikerBefore = api._test.getStriker();
ballCycle(base.delivery, 'off',
  { runs: 1, wicket: false, dismissal: null, extra: null, shotName: 'Cover drive' });
frames({ ...base, phase: 'idle', phaseStart: now }, 4);
assert.notStrictEqual(api._test.getStriker(), strikerBefore, 'striker swaps after a single');

// Camera modes cycle and render in each.
assert.strictEqual(api.cycleCamera(), 'batting');
frames({ ...base, phase: 'idle', phaseStart: now }, 4);
assert.strictEqual(api.cycleCamera(), 'wide');
frames({ ...base, phase: 'idle', phaseStart: now }, 4);
assert.strictEqual(api.cycleCamera(), 'broadcast');

let meshes = 0;
api._test.scene.traverse((o) => { if (o.isMesh) meshes++; });
assert(meshes > 300, 'stadium + cast built, meshes=' + meshes);
assert.strictEqual(api._test.cast.length, 13, 'full cast: bowler, 2 batsmen, keeper, slip, umpire, 7 fielders');
assert(renders > 400);

// --- V3: field presets match state.js and fielders jog to them ---
for (const preset of GCC.FIELD_PRESETS) {
  const scenePos = api._test.FIELD_PRESETS[preset.id];
  assert(scenePos, 'scene has field ' + preset.id);
  preset.positions.forEach((pos, i) => {
    assert.strictEqual(scenePos[i][0], pos.x, preset.id + ' x' + i);
    assert.strictEqual(scenePos[i][1], pos.z, preset.id + ' z' + i);
  });
}
frames({ ...base, phase: 'idle', phaseStart: now, fieldPreset: 'death' }, 90, 50);
assert.strictEqual(api._test.getFieldId(), 'death');
{
  const death = GCC.fieldPresetById('death');
  const f0 = api._test.fielders[0];
  assert(Math.hypot(f0.root.position.x - death.positions[1].x,
    f0.root.position.z - death.positions[1].z) < 2.5, 'fielder jogged to death field spot');
}
frames({ ...base, phase: 'idle', phaseStart: now, fieldPreset: 'balanced' }, 90, 50);

// --- V3: aim marker, guard indicator, crease offset, named shots ---
frames({ ...base, phase: 'idle', phaseStart: now, showAimMarker: true,
  aim: { x: -0.62, y: 0.06 }, creaseX: -0.6 }, 6);
assert.strictEqual(api._test.aimMarker.visible, true, 'aim marker shows');
assert(api._test.aimMarker.position.x < -0.4, 'aim marker at wide yorker spot');
assert(api._test.guardMarker.position.x < 0.1, 'guard marker follows crease movement');
for (const shotId of ['cover-drive', 'sweep', 'reverse-sweep', 'cut', 'pull', 'hook', 'dig-out', 'late-cut']) {
  const plan = ballCycle({ aimX: 0.1, aimY: 0.5, type: 'spin' }, 'leg',
    { runs: 2, wicket: false, dismissal: null, extra: null, shotName: shotId, shotId, sector: 70 },
    { shotId, shotFoot: 'front', creaseX: -0.4, swingContactAt: now + 1400 });
  assert(plan && plan.sector === 70, shotId + ' outcome sector honoured');
}
console.log('  v3 fields/aim/crease/shots: PASS');

// --- V4: run-out (throw to stumps, bails off, short of crease) ---
{
  const plan = ballCycle(base.delivery, 'leg',
    { runs: 1, wicket: true, dismissal: 'runout', extra: null, shotName: 'Flick', sector: 72 },
    { runAttempt: true, shotId: 'flick' });
  assert.strictEqual(plan.kind, 'runout', 'runout outcome plan kind');
  assert.strictEqual(plan.runoutEnd, 'striker', 'attempting 2nd run: throw at striker end');
  assert(Math.abs(plan.throwTarget.z - -10.06) < 0.01, 'throw target is the far stumps');
  const run = api._test.getRunState();
  assert.strictEqual(run.mode, 'runout');
  assert(run.total > 1.6 && run.total < 1.85, 'batsman short of crease, total=' + run.total);
  const bail = api._test.stumpsFar.bails[0];
  assert(bail.mesh.position.distanceTo(bail.home) > 0.5, 'bails knocked off by the throw');
  console.log('  v4 runout: PASS');
}

// --- V4: manual running — turn back and committed extra run ---
{
  ballCycle(base.delivery, 'leg',
    { runs: 1, wicket: false, dismissal: null, extra: null, shotName: 'Flick', sector: 72 },
    { runAttempt: false, shotId: 'flick' });
  assert.strictEqual(api._test.getRunState().mode, 'turn-back');
  ballCycle(base.delivery, 'leg',
    { runs: 2, wicket: false, dismissal: null, extra: null, shotName: 'Flick', sector: 72 },
    { runAttempt: true, shotId: 'flick' });
  const run = api._test.getRunState();
  assert.strictEqual(run.mode, 'extra-run');
  assert(Math.abs(run.total - 2) < 0.05, 'extra run completed, total=' + run.total);
  console.log('  v4 manual running: PASS');
}

// --- V4: slow-motion replay from a different camera ---
{
  frames({ ...base, phase: 'idle', phaseStart: now }, 20);
  const start = now;
  const replayState = {
    ...base, phase: 'replay', replay: true, phaseStart: start, outcomeMs: 6000,
    shotDirection: 'straight', shotLoft: true, shotId: 'straight-drive',
    outcome: { runs: 6, wicket: false, dismissal: null, extra: null, sector: 0 },
    outcomeSeq: 424242
  };
  frames(replayState, 36); // p=0.3: virtual delivery, slow motion
  let replay = api._test.getReplay();
  assert.strictEqual(replay.active, true, 'replay active');
  assert.strictEqual(replay.virtualPhase, 'delivery', 'replay re-animates the delivery');
  assert.strictEqual(replay.angle, 'high-wide', 'six replay uses high-wide angle');
  assert.strictEqual(replay.kind, 'six');
  const ballMid = api._test.getBallPos();
  assert(ballMid.z > -9.5 && ballMid.z < 9.5, 'ball mid-delivery in replay, z=' + ballMid.z);
  assert(api._test.camera.position.x < -10, 'replay camera is not the broadcast angle');
  frames(replayState, 84); // p=1: virtual outcome complete
  replay = api._test.getReplay();
  assert(replay.progress > 0.98, 'replay progress completes');
  assert.strictEqual(api._test.getOutcomePlan().kind, 'six', 'replay plan kind');
  frames({ ...base, phase: 'idle', phaseStart: now }, 6);
  assert.strictEqual(api._test.getReplay().active, false, 'replay ends cleanly');

  // Bowled replay uses the stump-cam angle.
  const start2 = now;
  frames({
    ...base, phase: 'replay', replay: true, phaseStart: start2, outcomeMs: 5000,
    shotDirection: 'straight',
    outcome: { runs: 0, wicket: true, dismissal: 'bowled', extra: null },
    outcomeSeq: 434343
  }, 12);
  assert.strictEqual(api._test.getReplay().angle, 'stump-cam');
  assert.strictEqual(api._test.getOutcomePlan().kind, 'bowled');
  frames({ ...base, phase: 'idle', phaseStart: now }, 6);
  console.log('  v4 replay: PASS');
}

// --- V4: interactive window + player-controlled fielding ---
{
  frames({ ...base, phase: 'idle', phaseStart: now }, 60); // fielders settle home
  const start = now;
  const intState = {
    ...base, phase: 'interactive', interactive: true, phaseStart: start, outcomeMs: 4000,
    shotDirection: 'leg', shotId: 'flick',
    outcome: { runs: 1, wicket: false, dismissal: null, extra: null, sector: 72 },
    outcomeSeq: 515151,
    fielding: { active: true, dx: 1, dz: 0, dive: false, quality: 0.8 }
  };
  frames(intState, 12);
  assert.strictEqual(api._test.isInteractive(), true, 'interactive phase recognised');
  const controlled = api._test.getControlledFielder();
  assert(controlled, 'nearest fielder is player-controlled');
  assert.strictEqual(api._test.fieldingRing.visible, true, 'highlight ring under controlled fielder');
  assert.strictEqual(api._test.getFielding().ringVisible, true);
  const x0 = controlled.root.position.x;
  frames(intState, 30);
  assert(controlled.root.position.x - x0 > 3,
    'controlled fielder moves with dx, moved=' + (controlled.root.position.x - x0));
  const run = api._test.getRunState();
  assert.strictEqual(run.mode, 'hesitate', 'batsmen hesitate mid-pitch');
  assert(Math.abs(run.frac - 0.5) < 0.08, 'hesitating mid-pitch, frac=' + run.frac);
  // Ball rolls to the fielder area and holds during the window.
  const ballHold = api._test.getBallPos().clone();
  frames({ ...intState, fielding: { active: true, dx: 0, dz: 0, dive: false, quality: 0.8 } }, 20);
  assert(api._test.getBallPos().distanceTo(ballHold) < 0.25, 'ball holds with fielder');
  // Dive animation.
  const divesBefore = api._test.getFielding().diveCount;
  frames({ ...intState, fielding: { active: true, dx: 0, dz: 0, dive: true, quality: 0.9 } }, 3);
  const fielding = api._test.getFielding();
  assert.strictEqual(fielding.diving, true, 'dive in progress');
  assert(fielding.diveCount > divesBefore, 'dive triggered');
  assert(controlled.pose.lean > 0.7 || controlled.pose.hipY < 0.75,
    'dive pose: lean=' + controlled.pose.lean + ' hipY=' + controlled.pose.hipY);
  frames({ ...base, phase: 'idle', phaseStart: now }, 30);
  assert.strictEqual(api._test.fieldingRing.visible, false, 'ring hides after fielding ends');
  console.log('  v4 interactive/fielding: PASS');
}

// --- V4: 2D fallback renders replay / runout / fielding ---
{
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const texts = [];
  const ctxTarget = {};
  const ctx = new Proxy(ctxTarget, {
    get(t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'fillText') return (txt) => texts.push(String(txt));
      if (prop in t) return t[prop];
      return () => {};
    },
    set(t, prop, value) { t[prop] = value; return true; }
  });
  const sandbox = { window: { GCC }, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(new URL('../js/render.js', import.meta.url), 'utf8'), sandbox);
  const render2d = sandbox.window.GCC.render;
  assert(render2d && typeof render2d.draw === 'function', '2D renderer loaded');
  const scene2d = {
    battingTeam: bat, bowlingTeam: bowl, reserveBottom: 190, excitement: 0.3,
    delivery: base.delivery, shotDirection: 'leg'
  };
  let t2 = 5000;
  render2d.draw(ctx, 900, 700, { ...scene2d, phase: 'replay', replay: true, phaseStart: t2, outcomeMs: 5000,
    outcome: { runs: 6, wicket: false, dismissal: null, extra: null, sector: 72 } }, t2 + 3000);
  assert(texts.some((x) => x.includes('REPLAY')), '2D replay label drawn');
  render2d.draw(ctx, 900, 700, { ...scene2d, phase: 'outcome', phaseStart: t2, outcomeMs: 3000,
    runAttempt: true, outcome: { runs: 1, wicket: true, dismissal: 'runout', extra: null, sector: 72 } }, t2 + 2600);
  assert(texts.some((x) => x.includes('RUN OUT')), '2D run-out label drawn');
  render2d.draw(ctx, 390, 844, { ...scene2d, phase: 'interactive', interactive: true, phaseStart: t2,
    outcomeMs: 4000, outcome: { runs: 1, wicket: false, dismissal: null, extra: null, sector: 72 },
    fielding: { active: true, dx: 1, dz: 0, dive: true, quality: 0.8 } }, t2 + 2000);
  assert(texts.some((x) => x.includes('DIVING') || x.includes('FIELDING')), '2D fielding label drawn');
  console.log('  v4 2D fallback: PASS');
}

console.log('scene3d.test.mjs PASS (renders=' + renders + ', meshes=' + meshes + ')');
