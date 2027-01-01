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


// --- V5: default camera is batsman-prominent, modes unchanged ---
{
  assert.strictEqual(api.getCameraMode(), 'broadcast', 'default mode name kept');
  api.resize(1280, 720); // landscape-first
  frames({ ...base, phase: 'idle', phaseStart: now }, 40);
  let cam = api._test.getCameraState();
  assert.strictEqual(cam.mode, 'broadcast');
  assert(cam.fov <= 40.5, 'landscape telephoto fov=' + cam.fov);
  assert(cam.pos.z <= 24.5 && cam.pos.y <= 6.5,
    'landscape camera low/close pos=' + JSON.stringify(cam.pos));
  assert(cam.target.z <= -6.5, 'target on the striker, z=' + cam.target.z);
  api.resize(390, 844); // portrait still playable: pulled back + wider
  frames({ ...base, phase: 'idle', phaseStart: now }, 50);
  cam = api._test.getCameraState();
  assert(cam.portrait && cam.fov >= 50 && cam.pos.z >= 27,
    'portrait framing fov=' + cam.fov + ' z=' + cam.pos.z);
  api.resize(1280, 720);
  frames({ ...base, phase: 'idle', phaseStart: now }, 20);
  console.log('  v5 camera: PASS');
}

// --- V5: delivery variation paths ---
{
  const sample = api._test.sampleDelivery;
  const pace = (variation, power) => ({
    line: 0, length: 'good', type: 'fast', aimX: 0, aimY: 0.52, variation, power
  });
  // Swing: opposite late movement + opposite contact shift.
  const inLate = sample(pace('inswing', 0.8), 0.8);
  const outLate = sample(pace('outswing', 0.8), 0.8);
  assert(inLate.x > outLate.x + 0.3,
    'inswing curves leg-side of outswing late: ' + inLate.x + ' vs ' + outLate.x);
  assert(sample(pace('inswing', 0.8), 1).contact.x > 0.2, 'inswing contact +X');
  assert(sample(pace('outswing', 0.8), 1).contact.x < -0.2, 'outswing contact -X');
  // Spin turn after bounce; googly opposite to leg-spin.
  const spin = (variation) => ({
    line: 0, length: 'good', type: 'spin', aimX: 0, aimY: 0.52, variation, power: 0.7
  });
  const off = sample(spin('off-spin'), 1);
  const leg = sample(spin('leg-spin'), 1);
  const googly = sample(spin('googly'), 1);
  assert(Math.abs(off.bounce.x) < 0.01 && Math.abs(leg.bounce.x) < 0.01,
    'spin deviation happens after the bounce');
  assert(off.contact.x > 0.25 && leg.contact.x < -0.25,
    'off/leg turn opposite: ' + off.contact.x + ' vs ' + leg.contact.x);
  assert(googly.contact.x > 0.25, 'googly turns with off-spin, against leg-spin');
  // Cutters seam the same way, smaller.
  const offCut = sample(pace('off-cutter', 0.7), 1);
  const legCut = sample(pace('leg-cutter', 0.7), 1);
  assert(offCut.contact.x > 0.1 && legCut.contact.x < -0.1, 'cutters seam opposite');
  assert(Math.abs(offCut.contact.x) < Math.abs(off.contact.x), 'cutter seam < spin turn');
  // Slower lags mid-flight but contact instant/point sync is kept;
  // power moves the ball ahead/behind inside the same duration.
  const stockMid = sample(pace('stock', 0.68), 0.5);
  const slowerMid = sample(pace('slower', 0.35), 0.5);
  assert(slowerMid.z > stockMid.z + 0.8,
    'slower visibly behind mid-flight z=' + slowerMid.z + ' vs ' + stockMid.z);
  assert.strictEqual(sample(pace('slower', 0.35), 1).z,
    sample(pace('stock', 0.68), 1).z, 'same contact point/time');
  assert(sample(pace('stock', 0.95), 0.5).z < sample(pace('stock', 0.15), 0.5).z - 0.3,
    'higher power is ahead mid-flight');
  // Yorker full at the toes, bouncer high.
  const yorker = sample(pace('yorker', 0.85), 1);
  assert(yorker.contact.y < 0.2 && yorker.bounce.z < -8.3,
    'yorker at toes y=' + yorker.contact.y + ' bounceZ=' + yorker.bounce.z);
  const bouncer = sample(pace('bouncer', 0.85), 1);
  assert(bouncer.contact.y > 1.4 && bouncer.bounce.z > -4,
    'bouncer high/short y=' + bouncer.contact.y + ' bounceZ=' + bouncer.bounce.z);
  // Mapping fallbacks: type / slower flag / profile / id.
  assert.strictEqual(api._test.variationOf({ type: 'spin' }).id, 'off-spin');
  assert.strictEqual(api._test.variationOf({ type: 'fast', slower: true }).id, 'slower');
  assert.strictEqual(api._test.variationOf({ id: 'outswing' }).swing, -1);
  const prof = api._test.variationOf({ profile: { variation: 'googly', power: 0.9 } });
  assert.strictEqual(prof.id, 'googly');
  assert.strictEqual(prof.power, 0.9);
  console.log('  v5 variations: PASS');
}

// --- V5: pitch tint API + auto-read from state ---
{
  assert.strictEqual(api.setPitch('flat'), 'flat');
  const flatPitch = api._test.pitchMat.color.getHex();
  const flatGrass = api._test.groundMat.color.getHex();
  assert.strictEqual(api.setPitch('green'), 'green');
  assert.notStrictEqual(api._test.pitchMat.color.getHex(), flatPitch, 'green pitch tint');
  assert.notStrictEqual(api._test.groundMat.color.getHex(), flatGrass, 'green grass tint');
  assert.strictEqual(api._test.pitchCracks.visible, false);
  frames({ ...base, phase: 'idle', phaseStart: now, pitch: { type: 'dusty' } }, 4);
  assert.strictEqual(api.getPitch(), 'dusty', 'auto-read state.pitch');
  assert.strictEqual(api._test.pitchCracks.visible, true, 'dusty cracks show');
  assert.strictEqual(api.setPitch({ pitch: { type: 'hard' } }), 'hard');
  assert.strictEqual(api._test.pitchSheen.visible, true, 'hard sheen shows');
  assert.strictEqual(api._test.pitchCracks.visible, false);
  assert.strictEqual(api.setPitch('nonsense'), 'hard', 'unknown pitch keeps current');
  assert.strictEqual(api.setPitch({ pitchType: 'flat' }), 'flat');
  console.log('  v5 pitch: PASS');
}

// --- V5: celebrations (boundary / wicket / win) ---
{
  ballCycle(base.delivery, 'straight',
    { runs: 6, wicket: false, dismissal: null, extra: null, shotName: 'Straight drive', loft: true },
    { shotLoft: true });
  let celeb = api.getCelebration();
  assert.strictEqual(celeb.kind, 'boundary');
  assert.strictEqual(celeb.side, 'batting');
  assert(celeb.excitement > 0.6, 'crowd excitement boosted ' + celeb.excitement);
  assert(api._test.getStriker().pose.handR.y > 1.75,
    'batsman raises bat, handR.y=' + api._test.getStriker().pose.handR.y);
  ballCycle({ line: 0, length: 'yorker', type: 'yorker', variation: 'yorker' }, null,
    { runs: 0, wicket: true, dismissal: 'bowled', extra: null, shotName: 'No shot' });
  celeb = api.getCelebration();
  assert.strictEqual(celeb.kind, 'wicket');
  assert.strictEqual(celeb.side, 'bowling');
  assert(api._test.bowler.pose.handR.y > 1.6,
    'bowler celebrates wicket, handR.y=' + api._test.bowler.pose.handR.y);
  api.triggerCelebration('win');
  frames({ ...base, phase: 'idle', phaseStart: now }, 12);
  celeb = api.getCelebration();
  assert.strictEqual(celeb.kind, 'win', 'manual win trigger');
  assert(api._test.getStriker().pose.handR.y > 1.75, 'winner raises bat');
  api.triggerCelebration(null);
  frames({ ...base, phase: 'result', phaseStart: now, result: { winner: 0 } }, 12);
  assert.strictEqual(api.getCelebration().kind, 'win', 'result phase celebrates');
  frames({ ...base, phase: 'idle', phaseStart: now }, 6);
  assert.strictEqual(api.getCelebration().kind, null, 'celebration clears');
  console.log('  v5 celebrations: PASS');
}

// --- V5: generic player identity + left-hand striker ---
{
  const players = [
    [{ name: 'A. One', hand: 'L', number: 99, height: 1.9, build: 'broad', skinTone: 0x6f4423 },
     { name: 'B. Two', hand: 'R', number: 12 }],
    [{ name: 'C. Three', hand: 'R', number: 7 }]
  ];
  frames({ ...base, phase: 'idle', phaseStart: now, players, batting: 0,
    strikerIdx: 0, nonStrikerIdx: 1, bowlerIdx: 0 }, 30);
  assert.strictEqual(api._test.getStrikerHandedness(), 'left');
  const ident = api._test.getIdentity('striker');
  assert.strictEqual(ident.number, 99);
  assert.strictEqual(ident.handedness, 'left');
  assert(ident.height > 1.03 && ident.build > 1.05,
    'height/build applied ' + ident.height + '/' + ident.build);
  assert.strictEqual(api._test.getStriker().mats.skin.color.getHex(), 0x6f4423);
  assert(api._test.getStriker().root.position.x < -0.2,
    'left-hander stands mirrored, x=' + api._test.getStriker().root.position.x);
  assert(api._test.getStriker().root.scale.y > 1.03, 'root scaled by height');
  frames({ ...base, phase: 'idle', phaseStart: now }, 30);
  assert.strictEqual(api._test.getStrikerHandedness(), 'right', 'defaults restore');
  assert(api._test.getStriker().root.position.x > 0.2, 'right-hander back on leg side');
  assert.strictEqual(api._test.getStriker().root.scale.y, 1);
  console.log('  v5 identity: PASS');
}

// --- V5: 2D fallback parity (variation label/path, pitch tint,
//     celebration label, identity, landscape layout) ---
{
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const texts = [], stops = [];
  const ctxTarget = {};
  const ctx = new Proxy(ctxTarget, {
    get(t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop: (o, col) => stops.push(String(col)) });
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
  const scene2d = {
    battingTeam: bat, bowlingTeam: bowl, reserveBottom: 120, excitement: 0.2,
    shotDirection: 'straight'
  };
  const t2 = 9000;
  render2d.draw(ctx, 1280, 720, { ...scene2d, phase: 'delivery', phaseStart: t2,
    deliveryMs: 1100, pitch: { type: 'green' },
    delivery: { line: 0, length: 'good', type: 'fast', aimX: 0, aimY: 0.52,
      variation: 'outswing', power: 0.8 } }, t2 + 400);
  assert(texts.some((x) => x.includes('OUTSWING')), '2D variation label drawn');
  assert(stops.includes('#c2cd8d') || stops.includes('#239644'),
    '2D green pitch/grass tint used');
  assert.strictEqual(render2d.getPitch(), 'green', '2D auto-read pitch');
  stops.length = 0; texts.length = 0;
  assert.strictEqual(render2d.setPitch('dusty'), 'dusty');
  render2d.draw(ctx, 1280, 720, { ...scene2d, phase: 'idle', phaseStart: t2,
    delivery: base.delivery }, t2 + 100);
  assert(stops.includes('#d3a868'), '2D dusty pitch tint via setPitch');
  render2d.setPitch('flat');
  texts.length = 0;
  render2d.draw(ctx, 1280, 720, { ...scene2d, phase: 'outcome', phaseStart: t2,
    outcomeMs: 3200, delivery: base.delivery,
    outcome: { runs: 6, wicket: false, dismissal: null, extra: null, sector: 0 } },
    t2 + 2200);
  assert(texts.some((x) => x.includes('BOUNDARY')), '2D boundary celebration label');
  assert.strictEqual(render2d.getCelebration().kind, 'boundary');
  render2d.triggerCelebration('win');
  texts.length = 0;
  render2d.draw(ctx, 1280, 720, { ...scene2d, phase: 'idle', phaseStart: t2,
    delivery: base.delivery }, t2 + 3000);
  assert(texts.some((x) => x.includes('WINNERS')), '2D win celebration label');
  render2d.triggerCelebration(null);
  const sample2d = render2d._test.sampleDelivery;
  const pace2d = (variation, power) => ({ line: 0, length: 'good', type: 'fast',
    aimX: 0, aimY: 0.52, variation, power });
  assert(sample2d(pace2d('inswing', 0.8), 1280, 720, 1).contact.x >
    sample2d(pace2d('outswing', 0.8), 1280, 720, 1).contact.x + 10,
    '2D swing directions differ');
  const spin2d = (variation) => ({ line: 0, length: 'good', type: 'spin',
    aimX: 0, aimY: 0.52, variation, power: 0.7 });
  assert(sample2d(spin2d('off-spin'), 1280, 720, 1).contact.x >
    sample2d(spin2d('leg-spin'), 1280, 720, 1).contact.x + 10,
    '2D spin directions differ');
  assert(sample2d(pace2d('slower', 0.35), 1280, 720, 0.85).y >
    sample2d(pace2d('stock', 0.68), 1280, 720, 0.85).y + 10,
    '2D slower ball lags mid-flight');
  const ident2d = render2d._test.identityOf(
    { players: [[{ name: 'A. One', hand: 'L' }], []], batting: 0, strikerIdx: 0 },
    'striker');
  assert.strictEqual(ident2d.handedness, 'left', '2D left-hand identity');
  assert(render2d.layout(1280, 720, {}).batH > render2d.layout(390, 844, {}).batH,
    '2D landscape batsman larger');
  console.log('  v5 2D fallback: PASS');
}


// --- V6 graphics: instancing, PBR, reflection, emissive, fog, post ---
{
  const targetLog = [];
  let currentTarget = null, disposed = false;
  const richRenderer = () => ({
    shadowMap: {}, capabilities: { getMaxAnisotropy: () => 8 },
    state: { buffers: { depth: { setMask() {} } } },
    setSize() {}, setPixelRatio() {}, clear() {},
    setRenderTarget(rt) { currentTarget = rt; },
    getRenderTarget() { return currentTarget; },
    render(scene, camera) {
      assert(scene && camera);
      targetLog.push(currentTarget ? 'rt' : 'screen');
    },
    dispose() { disposed = true; }
  });
  const gfx = createScene3D(THREE, {}, {
    rendererFactory: richRenderer, quality: 'high',
    deviceHints: { mobile: false, cores: 8, deviceMemory: 8 }
  });
  gfx.resize(1280, 720);
  let gnow = 5000;
  const gframes = (state, n, step = 16) => {
    for (let i = 0; i < n; i++) { gnow += step; gfx.draw(state, gnow); }
  };
  gframes({ ...base, phase: 'idle', phaseStart: gnow, menuMode: true, excitement: 0 }, 8);
  let info = gfx.graphicsInfo();
  const highInstances = info.totalInstances, highDrawCalls = info.drawCallsEstimate;
  assert.strictEqual(info.quality.tier, 'high');
  assert.strictEqual(info.quality.counts.crowd, 3600, 'instanced crowd count');
  assert.strictEqual(info.quality.counts.grass, 7000, 'instanced grass count');
  assert.strictEqual(info.quality.counts.seats, 2400, 'instanced seats count');
  assert(info.totalInstances > 14000, 'total instances=' + info.totalInstances);
  const instNames = info.instanced.map((i) => i.name);
  for (const name of ['crowd-bodies', 'crowd-heads', 'seats', 'grass-tufts',
    'roof-flags', 'trees', 'confetti', 'boundary-padding',
    'boundary-led-strip', 'ad-board-posts', 'floodlight-bulbs']) {
    assert(instNames.includes(name), 'instanced mesh present: ' + name);
  }
  assert(instNames.filter((n) => n.startsWith('ad-boards-')).length === 6,
    'ad boards instanced per artwork');
  assert(info.drawCallsEstimate < 569,
    'draw calls below v5 meshes: ' + info.drawCallsEstimate);
  // PBR: maps on materials, environment, physical helmet + visor.
  assert(info.pbrMaterials > 80, 'PBR materials with rough+normal: ' + info.pbrMaterials);
  assert(info.envApplied && gfx._test.scene.environment, 'PMREM/env applied');
  assert(gfx._test.pitchMat.roughnessMap && gfx._test.pitchMat.normalMap, 'pitch PBR maps');
  assert(gfx._test.groundMat.roughnessMap && gfx._test.groundMat.normalMap, 'grass PBR maps');
  const helmetMat = gfx._test.cast[1].mats.helmet;
  assert(helmetMat.isMeshPhysicalMaterial && helmetMat.clearcoat > 0.5, 'helmet clearcoat PBR');
  let visors = 0;
  gfx._test.scene.traverse((o) => { if (o.userData.gfxName === 'helmet-visor') visors++; });
  assert(visors >= 2, 'helmet visors present: ' + visors);
  // Volumetric fog layers.
  assert(gfx._test.scene.fog.isFogExp2, 'FogExp2 base layer');
  assert.strictEqual(info.shafts, 4, 'four volumetric shafts');
  assert.strictEqual(info.hazeLayers, 3, 'ground haze layers');
  assert.strictEqual(info.dust, 900, 'dust motes');
  assert(gfx._test.shaftMeshes.every((m) => m.visible), 'shafts visible on high');
  // Planar reflection runs and is sized by tier.
  assert(info.reflection.enabled && info.reflection.size === 512, 'reflection 512 on high');
  assert(info.reflection.updates > 0, 'reflection rendered: ' + info.reflection.updates);
  assert(targetLog.includes('rt') && targetLog.includes('screen'),
    'reflection/composer render targets used');
  gfx.setPitch('hard');
  assert(gfx.graphicsInfo().reflection.strength > 0.25, 'hard pitch stronger reflection');
  gfx.setPitch('dusty');
  assert(gfx.graphicsInfo().reflection.strength < 0.1, 'dusty pitch weaker reflection');
  gfx.setPitch('flat');
  // Composer: passes order + grading uniforms + blur response.
  assert(info.composer.enabled, 'composer enabled on high');
  assert.deepStrictEqual(info.composer.passes,
    ['scene', 'motion-blur', 'colour-grade'], 'composer pass order');
  assert(info.composer.grade.saturation > 1 && info.composer.grade.vignette > 0,
    'colour grade uniforms set');
  let sawBlur = false, maxBlur = 0;
  const outcomeState = { ...base, phase: 'outcome', phaseStart: gnow,
    outcomeMs: 2400, shotDirection: 'straight', swingStartedAt: gnow - 80,
    outcomeSeq: 991, excitement: 1,
    outcome: { runs: 6, wicket: false, dismissal: null, extra: null, shotName: 'Straight drive', loft: true } };
  for (let i = 0; i < 90; i++) {
    gnow += 16;
    gfx.draw({ ...outcomeState, phaseStart: gnow - i * 16 }, gnow);
    const ci = gfx.graphicsInfo().composer;
    if (ci.lastPasses.includes('motion-blur')) sawBlur = true;
    maxBlur = Math.max(maxBlur, ci.blurStrength);
  }
  assert(sawBlur && maxBlur > 0.01, 'motion blur responds to ball/camera motion: ' + maxBlur);
  // Emissive animation: celebration boosts boards/lamps/screen/strip.
  const calm = gfx.graphicsInfo().emissive;
  gframes({ ...base, phase: 'idle', phaseStart: gnow, excitement: 0 }, 30);
  const calmInfo = gfx.graphicsInfo().emissive;
  gframes({ ...base, phase: 'idle', phaseStart: gnow, excitement: 1 }, 30);
  const hotInfo = gfx.graphicsInfo().emissive;
  assert(hotInfo.lamps > calmInfo.lamps, 'floodlight emissive boosts');
  assert(hotInfo.screen > calmInfo.screen, 'screen emissive boosts');
  assert(hotInfo.boundaryStrip !== calmInfo.boundaryStrip, 'boundary strip animates');
  assert(hotInfo.boards[0] > 0.4, 'LED boards emissive');
  // LED bails flash on a wicket.
  gframes({ ...base, phase: 'outcome', phaseStart: gnow, outcomeMs: 2400,
    outcomeSeq: 992, shotDirection: null,
    outcome: { runs: 0, wicket: true, dismissal: 'bowled', extra: null, shotName: 'No shot' } }, 40);
  assert(Math.max(...gfx.graphicsInfo().emissive.bails) > 1,
    'LED bails flash on wicket');
  // Quality tiers gate counts/effects.
  gfx.setQuality('medium');
  info = gfx.graphicsInfo();
  assert.strictEqual(info.quality.counts.crowd, 2200, 'medium crowd count');
  assert.strictEqual(info.quality.counts.grass, 3500, 'medium grass count');
  assert.strictEqual(info.reflection.size, 256, 'medium reflection 256');
  assert.strictEqual(info.reflection.every, 2, 'medium reflection throttled');
  assert.strictEqual(info.composer.blurTaps, 5, 'medium blur taps');
  gfx.resize(1280, 720);
  assert.strictEqual(gfx._test.reflector.rt.width, 256, 'reflection target resized');
  assert(gfx._test.composer.sceneRT.width > 1000, 'composer target sized');
  gfx.setQuality('low');
  info = gfx.graphicsInfo();
  assert.strictEqual(info.composer.enabled, false, 'low: no composer');
  assert.strictEqual(info.reflection.enabled, false, 'low: no reflection');
  assert(gfx._test.shaftMeshes.every((m) => !m.visible), 'low: shafts off');
  assert.strictEqual(gfx._test.reflector.mesh.visible, false, 'low: reflector hidden');
  const updatesBefore = gfx.graphicsInfo().reflection.updates;
  gframes({ ...base, phase: 'idle', phaseStart: gnow }, 6);
  assert.strictEqual(gfx.graphicsInfo().reflection.updates, updatesBefore,
    'low: reflection not rendered');
  assert.deepStrictEqual(gfx.graphicsInfo().composer.lastPasses, ['direct'],
    'low: direct render');
  gfx.setQuality('high');
  assert.strictEqual(gfx.graphicsInfo().quality.counts.crowd, 3600, 'high restores counts');
  // Resize + dispose.
  gfx.resize(390, 844);
  assert(gfx._test.composer.sceneRT.height > gfx._test.composer.sceneRT.width,
    'composer follows portrait resize');
  gfx.dispose();
  assert(disposed, 'dispose reaches renderer');
  console.log('  v6 instancing/PBR/reflection/emissive/fog/post: PASS' +
    ' (high instances=' + highInstances + ', drawCalls~' + highDrawCalls + ' vs v5 569)');
}
// Auto tier detection + FPS downgrade.
{
  const stub = () => ({ shadowMap: {}, setSize() {}, setPixelRatio() {},
    render() {}, dispose() {} });
  const mobile = createScene3D(THREE, {}, { rendererFactory: stub,
    deviceHints: { mobile: true, cores: 8, deviceMemory: 8, devicePixelRatio: 2 } });
  assert.strictEqual(mobile.getQuality().tier, 'medium', 'auto: phone -> medium');
  const weak = createScene3D(THREE, {}, { rendererFactory: stub,
    deviceHints: { mobile: true, cores: 2, deviceMemory: 2 } });
  assert.strictEqual(weak.getQuality().tier, 'low', 'auto: weak device -> low');
  const auto = createScene3D(THREE, {}, { rendererFactory: stub,
    deviceHints: { mobile: false, cores: 8, deviceMemory: 8 } });
  assert.strictEqual(auto.getQuality().tier, 'high', 'auto: desktop -> high');
  let anow = 1000;
  for (let i = 0; i < 950; i++) {
    anow += 50; // sustained 20fps
    auto.draw({ ...base, phase: 'idle', phaseStart: anow, menuMode: true }, anow);
  }
  const aq = auto.getQuality();
  assert(aq.downgrades >= 1 && aq.tier !== 'high',
    'auto FPS downgrade: ' + JSON.stringify(aq));
  auto.setQuality('high');
  assert.strictEqual(auto.getQuality().tier, 'high', 'manual high pins tier');
  console.log('  v6 quality tiers/auto-downgrade: PASS (auto ended ' + aq.tier + ')');
}

console.log('scene3d.test.mjs PASS (renders=' + renders + ', meshes=' + meshes + ')');
