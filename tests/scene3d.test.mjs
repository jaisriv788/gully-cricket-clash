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
console.log('scene3d.test.mjs PASS (renders=' + renders + ', meshes=' + meshes + ')');
