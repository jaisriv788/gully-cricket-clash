/* Rules tests — plain Node, no dependencies: node tests/state.test.js */
'use strict';
const assert = require('assert');
const GCC = require('../js/state.js');

// Shot suitability: right shot rewarded, wrong shot punished.
const yorker = { line: 0, length: 'yorker', type: 'yorker' };
assert(GCC.shotSuitability(yorker, 'defend').score > GCC.shotSuitability(yorker, 'leg', true).score);
assert.strictEqual(GCC.shotSuitability({ line: -2, length: 'short', type: 'bouncer' }, 'off').name, 'Cut');
assert.strictEqual(GCC.shotSuitability({ line: 1, length: 'short', type: 'bouncer' }, 'leg', true).name, 'Hook');
assert.strictEqual(GCC.shotSuitability({ line: 1, length: 'good', type: 'spin' }, 'leg').name, 'Sweep');
assert.strictEqual(GCC.shotSuitability({ line: 0, length: 'full', type: 'fast' }, 'straight').name, 'Straight drive');

// Timing labels (v4 stricter windows: 32 / 72 / 125ms).
assert.strictEqual(GCC.timingLabel(0), 'Perfect timing!');
assert.strictEqual(GCC.timingLabel(32), 'Perfect timing!');
assert.strictEqual(GCC.timingLabel(-33), 'Good timing');
assert.strictEqual(GCC.timingLabel(72), 'Good timing');
assert.strictEqual(GCC.timingLabel(-73), 'A bit early');
assert.strictEqual(GCC.timingLabel(-120), 'A bit early');
assert.strictEqual(GCC.timingLabel(125), 'A bit late');
assert.strictEqual(GCC.timingLabel(-126), 'Way too early');
assert.strictEqual(GCC.timingLabel(300), 'Way too late');

// Release quality + slower ball affect the delivery profile.
const perfect = GCC.deliveryProfile({ line: 0, length: 'good', type: 'fast', release: 0.98 });
const loose = GCC.deliveryProfile({ line: 0, length: 'good', type: 'fast', release: 0.1 });
assert(perfect.duration < loose.duration, 'perfect release is quicker');
assert(perfect.difficulty > loose.difficulty, 'perfect release is harder to hit');
const slower = GCC.deliveryProfile({ line: 0, length: 'good', type: 'fast', slower: true });
assert(slower.duration > GCC.deliveryProfile({ line: 0, length: 'good', type: 'fast' }).duration);

// Leave a wide = wide; leave a straight ball = bowled risk; loft metadata flows through.
let wides = 0;
for (let i = 0; i < 200; i++) {
  const o = GCC.computeOutcome({ line: 2, length: 'good', type: 'fast' }, { direction: 'leave', timing: 0 }, {});
  if (o.extra === 'wide') wides++;
  assert.strictEqual(o.shotName, 'Leave');
}
assert(wides > 150, 'leaving a wide ball is usually called wide');
const lofted = GCC.computeOutcome({ line: 0, length: 'full', type: 'fast' },
  { direction: 'straight', timing: 0, loft: true }, {});
assert.strictEqual(lofted.loft, true);
assert(lofted.timingLabel === 'Perfect timing!');

// Full AI-vs-AI matches always terminate with a result.
for (const diff of ['easy', 'normal', 'hard']) {
  for (let m = 0; m < 60; m++) {
    const st = GCC.createMatch({
      mode: 'computer', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
      overs: 2, wickets: 3, difficulty: diff, battingFirst: m % 2
    });
    let guard = 0;
    while (st.phase !== 'result' && guard++ < 500) {
      if (st.phase === 'break') { GCC.startSecondInnings(st); continue; }
      const d = GCC.aiDelivery(st);
      const shot = GCC.aiShot(st, d);
      GCC.applyOutcome(st, GCC.computeOutcome(d, shot, { freeHit: st.freeHit }));
    }
    assert.strictEqual(st.phase, 'result', diff + ' match terminates');
    assert(st.result && st.result.text.length > 5);
  }
}

// Custom overs/wickets are honoured.
const custom = GCC.createMatch({
  mode: 'local', teamCodes: ['ENG', 'PAK'], labels: ['p1', 'p2'],
  overs: 1, wickets: 1, battingFirst: 0
});
assert.strictEqual(GCC.ballsLeft(custom), 6);

// --- V3: shot combos resolve exactly as documented ---
for (const c of GCC.SHOT_COMBOS) {
  const r = GCC.resolveShot(c.foot, c.dir, { line: 0, length: 'good', type: 'fast' });
  assert.strictEqual(r.id, c.id, c.keys + ' -> ' + c.name);
  assert(c.keys && c.touch && c.best, c.name + ' documented for guide');
}
assert.strictEqual(GCC.resolveShot('front', 'NW', { line: -1, length: 'full', type: 'fast' }).name, 'Cover drive');
assert.strictEqual(GCC.resolveShot('front', 'SE', { line: 1, length: 'good', type: 'spin' }).name, 'Sweep');
assert.strictEqual(GCC.resolveShot('back', 'W', { line: -2, length: 'short', type: 'bouncer' }).name, 'Cut');
assert.strictEqual(GCC.resolveShot('auto', 'SE', { line: 1, length: 'good', type: 'spin' }).name, 'Sweep');
// Right combo rewarded, wrong combo punished.
const fullOff = { aimX: -0.42, aimY: 0.25, type: 'fast' };
assert(GCC.shotSuitability(fullOff, { foot: 'front', dir: 'NW' }).score >
       GCC.shotSuitability(fullOff, { foot: 'back', dir: 'E' }).score);
const shortLeg = { aimX: 0.35, aimY: 0.88, type: 'bouncer' };
assert(GCC.shotSuitability(shortLeg, { foot: 'back', dir: 'E' }).score >
       GCC.shotSuitability(shortLeg, { foot: 'front', dir: 'N' }).score);
// Reverse sweep is high risk vs pace.
assert(GCC.shotSuitability({ aimX: 0, aimY: 0.5, type: 'fast' }, { foot: 'front', dir: 'SW' }).score < 0);

// --- V3: crease movement matters ---
const spinLeg = { aimX: 0.2, aimY: 0.5, type: 'spin' };
assert(GCC.shotSuitability(spinLeg, { foot: 'front', dir: 'SE', creaseX: -0.65 }).score >
       GCC.shotSuitability(spinLeg, { foot: 'front', dir: 'SE', creaseX: 0.5 }).score,
  'moving across opens the sweep');
const wideOff = { aimX: -0.5, aimY: 0.8, type: 'fast' };
assert(GCC.shotSuitability(wideOff, { foot: 'back', dir: 'W', creaseX: 0.6 }).score >
       GCC.shotSuitability(wideOff, { foot: 'back', dir: 'W', creaseX: -0.6 }).score,
  'backing away opens the cut');
// Moving across and missing a straight ball is more often fatal.
let outAcross = 0, outNormal = 0;
for (let i = 0; i < 600; i++) {
  const d = { aimX: 0.02, aimY: 0.5, type: 'fast', release: 0.9 };
  const shot = { foot: 'front', dir: 'NW', timing: 320 };
  if (GCC.computeOutcome(d, { ...shot, creaseX: -0.7 }, {}).wicket) outAcross++;
  if (GCC.computeOutcome(d, { ...shot, creaseX: 0 }, {}).wicket) outNormal++;
}
assert(outAcross > outNormal, 'across exposes stumps: ' + outAcross + ' vs ' + outNormal);

// --- V3: bowler aim + release deviation ---
const intended = GCC.deliveryFromAim(-0.62, 0.06, 'yorker', false);
assert.strictEqual(intended.length, 'yorker');
assert(GCC.isWideAim(-0.72) && !GCC.isWideAim(-0.4));
let devPerfect = 0, devPoor = 0;
for (let i = 0; i < 400; i++) {
  const a = GCC.applyReleaseDeviation(intended, 0.99);
  devPerfect += Math.abs(a.aimX - intended.aimX) + Math.abs(a.aimY - intended.aimY);
  const b = GCC.applyReleaseDeviation(intended, 0.15);
  devPoor += Math.abs(b.aimX - intended.aimX) + Math.abs(b.aimY - intended.aimY);
}
assert(devPoor > devPerfect * 4, 'poor release sprays off the marker');
assert.strictEqual(GCC.applyReleaseDeviation(intended, 0.99).intendedAimX, intended.aimX);

// --- V3: field presets ---
assert.strictEqual(GCC.FIELD_PRESETS.length, 6);
for (const f of GCC.FIELD_PRESETS) {
  assert.strictEqual(f.positions.length, 8, f.name + ' has slip + 7 fielders');
  assert(f.desc && f.bestFor, f.name + ' documented');
}
// Lofting straight: death field protects it, attacking field invites it.
assert(GCC.fieldEffect('death', 0, true).bonus < GCC.fieldEffect('attacking', 0, true).bonus);
assert(GCC.fieldEffect('defensive', -38, true).bonus < GCC.fieldEffect('attacking', -38, true).bonus);
// Pull into pace-&-bounce deep square is covered better than into spin trap.
assert(GCC.fieldEffect('pace-bounce', 78, false).bonus < GCC.fieldEffect('spin-trap', 78, false).bonus);
const fst = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
  overs: 2, wickets: 3, battingFirst: 0 });
GCC.setFieldPreset(fst, 'death');
assert.strictEqual(fst.fieldPreset, 'death');
assert.strictEqual(fst.fieldByTeam[1], 'death', 'bowling side field stored');
assert(GCC.aiField(fst), 'AI picks a field');
const aiD = GCC.aiDelivery(fst);
assert(typeof aiD.aimX === 'number' && typeof aiD.aimY === 'number' && aiD.field, 'AI aims + sets field');
const aiS = GCC.aiShot(fst, aiD);
assert(aiS.shotId && typeof aiS.creaseX === 'number', 'AI plays combos + moves in crease');
console.log('  v3 combos/crease/aim/fields: PASS');

// ================= V4: stricter timing / quicker deliveries =================
const prof = (type) => GCC.deliveryProfile({ aimX: 0, aimY: 0.5, type, release: 0.72 }).duration;
assert(Math.abs(prof('fast') - 1000) <= 15, 'fast ~1000ms, got ' + prof('fast'));
assert(Math.abs(prof('yorker') - 950) <= 15, 'yorker ~950ms, got ' + prof('yorker'));
assert(Math.abs(prof('bouncer') - 1100) <= 15, 'bouncer ~1100ms, got ' + prof('bouncer'));
assert(Math.abs(prof('spin') - 1420) <= 15, 'spin ~1420ms, got ' + prof('spin'));
// Wrong shot/footwork punished harder than the right one.
assert(GCC.shotSuitability(shortLeg, { foot: 'front', dir: 'N' }).score < -0.25,
  'front-foot drive at a bouncer is a bad idea');
assert(GCC.shotSuitability(fullOff, { foot: 'back', dir: 'E' }).score < -0.2,
  'pulling a full ball outside off is a bad idea');

// ================= V4: swipe gesture mapping =================
const swipe = (dx, dy, durationMs, foot) => GCC.gestureShot({ dx, dy, durationMs, foot: foot || 'auto' });
// All 8 directions (screen coords: up = N).
assert.strictEqual(swipe(0, -140, 220).dir, 'N');
assert.strictEqual(swipe(100, -100, 220).dir, 'NE');
assert.strictEqual(swipe(140, 0, 220).dir, 'E');
assert.strictEqual(swipe(100, 100, 220).dir, 'SE');
assert.strictEqual(swipe(0, 160, 220).dir, 'S', 'long downward swipe is a shot, not a defend');
assert.strictEqual(swipe(-100, 100, 220).dir, 'SW');
assert.strictEqual(swipe(-140, 0, 220).dir, 'W');
assert.strictEqual(swipe(-100, -100, 220).dir, 'NW');
// Tap = leave, press-hold = defend, short downward swipe = defend.
const tap = swipe(4, -3, 120);
assert(tap.leave && tap.tap && tap.dir === 'leave' && !tap.loft, 'quick tap leaves');
const hold = swipe(2, 2, 420);
assert(hold.defend && hold.dir === 'defend' && !hold.tap, 'press-hold defends');
const deadBat = swipe(6, 55, 180);
assert(deadBat.defend && deadBat.dir === 'defend', 'short downward swipe defends');
assert.strictEqual(swipe(70, 70, 200).dir, 'SE', 'diagonal down-right is a sweep, not a defend');
// Power: fast + long lofts, gentle places.
const smash = swipe(30, -280, 170);
assert(smash.power >= 0.78 && smash.loft, 'fast long swipe lofts: power ' + smash.power);
const gentle = swipe(10, -60, 320);
assert(gentle.power < 0.45 && !gentle.loft, 'gentle swipe places it: power ' + gentle.power);
const normalSwipe = swipe(0, -140, 250);
assert(normalSwipe.power > 0.4 && normalSwipe.power < 0.78 && !normalSwipe.loft);
assert.strictEqual(swipe(0, -140, 250, 'front').foot, 'front', 'foot passes through');
// Touch wording in the guide is swipe-based now; keys unchanged.
for (const c of GCC.SHOT_COMBOS) assert(/swipe/.test(c.touch), c.name + ' touch says swipe: ' + c.touch);
assert.strictEqual(GCC.shotById('cover-drive').touch, 'FRONT + swipe ↖');

// ================= V4: shot power =================
assert.strictEqual(GCC.normalizeShot({ direction: 'straight', timing: 0 }, {}).power, 0.55,
  'power defaults to neutral 0.55');
assert.strictEqual(GCC.normalizeShot({ shotId: 'pull', timing: 0, power: 0.9 }, {}).power, 0.9);
assert.strictEqual(GCC.normalizeShot({ direction: 'straight', power: 2 }, {}).power, 1, 'power clamped');
assert.strictEqual(GCC.normalizeShot({ shotId: 'defend', power: 0.1 }, {}).id, 'defend');
assert.strictEqual(GCC.normalizeShot({ shotId: 'leave', power: 0 }, {}).id, 'leave');
// Gesture output feeds straight into normalizeShot.
const gestureShot = GCC.normalizeShot({ ...swipe(-100, -100, 200, 'front'), timing: 0 },
  { aimX: -0.42, aimY: 0.25, type: 'fast' });
assert.strictEqual(gestureShot.id, 'cover-drive');
assert(gestureShot.power > 0.4);
function powerSim(power, timing, loft, n) {
  let runs = 0, wk = 0, bound = 0;
  for (let i = 0; i < n; i++) {
    const o = GCC.computeOutcome({ aimX: -0.1, aimY: 0.25, type: 'fast', release: 0.7 },
      { direction: 'straight', timing, loft, power }, {});
    assert.strictEqual(o.power, power, 'outcome.power set');
    runs += o.runs; if (o.wicket) wk++; if (o.runs >= 4) bound++;
  }
  return { rpb: runs / n, wk: wk / n, bound: bound / n };
}
const hardGood = powerSim(0.95, 0, true, 2000);
const softGood = powerSim(0.25, 0, true, 2000);
assert(hardGood.bound > softGood.bound + 0.15,
  'high power + good contact = boundaries: ' + hardGood.bound + ' vs ' + softGood.bound);
assert(hardGood.rpb > softGood.rpb, 'high power scores more when middled');
const hardPoor = powerSim(0.95, 170, true, 3000);
const softPoor = powerSim(0.25, 170, true, 3000);
assert(hardPoor.wk > softPoor.wk + 0.03,
  'high power + poor contact = caught: ' + hardPoor.wk + ' vs ' + softPoor.wk);

// ================= V4: ball speed =================
function speedRange(delivery, n) {
  let lo = 999, hi = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const s = GCC.ballSpeedKmh({ ...delivery, release: Math.random() });
    lo = Math.min(lo, s); hi = Math.max(hi, s); sum += s;
  }
  return { lo, hi, mean: sum / n };
}
let sr = speedRange({ type: 'fast' }, 1500);
assert(sr.lo >= 132 && sr.hi <= 148, 'fast 132-148: ' + sr.lo + '-' + sr.hi);
sr = speedRange({ type: 'yorker' }, 1500);
assert(sr.lo >= 130 && sr.hi <= 152, 'yorker similar to fast: ' + sr.lo + '-' + sr.hi);
sr = speedRange({ type: 'bouncer' }, 1500);
assert(sr.lo >= 128 && sr.hi <= 142, 'bouncer 128-142: ' + sr.lo + '-' + sr.hi);
sr = speedRange({ type: 'spin' }, 1500);
assert(sr.lo >= 78 && sr.hi <= 92, 'spin 78-92: ' + sr.lo + '-' + sr.hi);
const slowerMean = speedRange({ type: 'fast', slower: true }, 1500).mean;
const stockMean = speedRange({ type: 'fast' }, 1500).mean;
assert(stockMean - slowerMean > 13 && stockMean - slowerMean < 23,
  'slower ball ~18km/h down: ' + stockMean.toFixed(1) + ' -> ' + slowerMean.toFixed(1));
// Release quality shows on the gun.
let relHi = 0, relLo = 0;
for (let i = 0; i < 800; i++) {
  relHi += GCC.ballSpeedKmh({ type: 'fast', release: 0.98 });
  relLo += GCC.ballSpeedKmh({ type: 'fast', release: 0.15 });
}
assert(relHi > relLo, 'perfect release is quicker on the gun');
const speedOutcome = GCC.computeOutcome({ aimX: 0.1, aimY: 0.4, type: 'fast' },
  { direction: 'straight', timing: 0 }, {});
assert(speedOutcome.speedKmh >= 132 && speedOutcome.speedKmh <= 148, 'outcome.speedKmh set');
assert.deepStrictEqual(speedOutcome.deliveryAim, { aimX: 0.1, aimY: 0.4, type: 'fast' },
  'outcome.deliveryAim set');

// ================= V4: manual running + fielding =================
const baseOutcome = (over) => Object.assign({
  runs: 1, wicket: false, dismissal: null, extra: null, legal: true,
  quality: 0.7, banner: null, commentary: 'x', sector: 0, fieldPreset: 'balanced'
}, over || {});
let info = GCC.interactiveInfo(baseOutcome({ runs: 0, quality: 0.5 }));
assert(info.canRun && info.safeRuns === 0 && info.maxRuns === 1 && !info.canField, 'quick single on');
info = GCC.interactiveInfo(baseOutcome({ runs: 2, quality: 0.8 }));
assert(info.canRun && info.canField && info.safeRuns === 2 && info.maxRuns === 3, 'push for three');
info = GCC.interactiveInfo(baseOutcome({ runs: 3, quality: 0.9 }));
assert(!info.canRun && info.canField && info.maxRuns === 3, 'no fourth run');
info = GCC.interactiveInfo(baseOutcome({ runs: 4, quality: 0.95 }));
assert(!info.canRun && info.canField, 'boundary can be saved');
info = GCC.interactiveInfo(baseOutcome({ runs: 6, quality: 1 }));
assert(!info.canRun && !info.canField, 'six is untouchable');
info = GCC.interactiveInfo(baseOutcome({ runs: 0, wicket: true, dismissal: 'bowled' }));
assert(!info.canRun && !info.canField, 'wicket is untouchable');
info = GCC.interactiveInfo(baseOutcome({ runs: 1, extra: 'wide', legal: false }));
assert(!info.canRun && !info.canField, 'extra is untouchable');
info = GCC.interactiveInfo(baseOutcome({ runs: 1, quality: 0.2 }));
assert(!info.canRun && info.canField, 'mishit to fielder: no extra run, fielding still live');
info = GCC.interactiveInfo(baseOutcome({ runs: 0, quality: 0.1 }));
assert(!info.canRun && !info.canField, 'beaten bat: nothing on');

// Stay: no attempt + neutral fielding leaves the outcome alone.
const stayIn = baseOutcome({ runs: 1 });
const stayed = GCC.resolveInteractive(stayIn, { attemptRun: false, fieldingQuality: 0.5, throwQuality: 0.5 });
assert.strictEqual(stayed.runs, 1);
assert(stayed.interactiveResolved && !stayed.runAttempt && stayed.fieldingQuality === 0.5);
// Input is never mutated.
const frozen = baseOutcome({ runs: 2 });
const frozenCopy = JSON.stringify(frozen);
for (let i = 0; i < 200; i++) {
  GCC.resolveInteractive(frozen, { attemptRun: true, fieldingQuality: 1, throwQuality: 1 });
}
assert.strictEqual(JSON.stringify(frozen), frozenCopy, 'resolveInteractive does not mutate input');
// Successful extra run happens, and so does the run out.
let extraMade = 0, runOuts = 0, runOutRunsOk = true;
for (let i = 0; i < 2000; i++) {
  const o = GCC.resolveInteractive(baseOutcome({ runs: 1 }),
    { attemptRun: true, fieldingQuality: 0.5, throwQuality: 0.5 });
  if (o.runs === 2 && !o.wicket) extraMade++;
  if (o.wicket) {
    runOuts++;
    if (o.dismissal !== 'runout' || o.banner !== 'RUN OUT!' || o.runs !== 1) runOutRunsOk = false;
    assert(o.commentary.length > 5, 'runout commentary');
  }
  assert(o.runAttempt && o.interactiveResolved);
}
assert(extraMade > 700, 'extra run often made: ' + extraMade + '/2000');
assert(runOuts > 300, 'run out is a real risk: ' + runOuts + '/2000');
assert(runOutRunsOk, 'run out keeps the banked run');
// Quick single from 0: run out means 0 runs.
let quickMade = 0, quickOut0 = 0;
for (let i = 0; i < 1500; i++) {
  const o = GCC.resolveInteractive(baseOutcome({ runs: 0, quality: 0.55 }),
    { attemptRun: true, fieldingQuality: 0.5, throwQuality: 0.5 });
  if (o.runs === 1 && !o.wicket) quickMade++;
  if (o.wicket && o.runs === 0) quickOut0++;
}
assert(quickMade > 400 && quickOut0 > 200, 'quick single is a gamble: ' + quickMade + '/' + quickOut0);
// Boundary save, run cut, and misfield are all possible.
let saved = 0, cut = 0, misfield = 0;
for (let i = 0; i < 1500; i++) {
  const o = GCC.resolveInteractive(baseOutcome({ runs: 4, quality: 0.95, banner: 'FOUR!' }),
    { attemptRun: false, fieldingQuality: 1, throwQuality: 1 });
  if (o.runs === 2 || o.runs === 3) saved++;
  assert(o.runs >= 2 && o.runs <= 4 && !o.wicket);
}
assert(saved > 500, 'excellent fielding saves the boundary: ' + saved + '/1500');
for (let i = 0; i < 1500; i++) {
  const o = GCC.resolveInteractive(baseOutcome({ runs: 2, quality: 0.8 }),
    { attemptRun: false, fieldingQuality: 1, throwQuality: 1 });
  if (o.runs === 1) cut++;
}
assert(cut > 300, 'good fielding cuts 2 to 1: ' + cut + '/1500');
for (let i = 0; i < 1500; i++) {
  const o = GCC.resolveInteractive(baseOutcome({ runs: 1 }),
    { attemptRun: false, fieldingQuality: 0, throwQuality: 0 });
  if (o.runs === 2) misfield++;
}
assert(misfield > 150, 'poor fielding concedes a misfield run: ' + misfield + '/1500');
// Six / wicket / extra untouched even with extreme inputs.
for (const untouched of [
  baseOutcome({ runs: 6, quality: 1, banner: 'SIX!' }),
  baseOutcome({ runs: 0, wicket: true, dismissal: 'caught', banner: 'WICKET!' }),
  baseOutcome({ runs: 1, extra: 'noball', legal: false, banner: 'NO BALL' })
]) {
  const o = GCC.resolveInteractive(untouched,
    { attemptRun: true, fieldingQuality: 1, throwQuality: 1 });
  assert.strictEqual(o.runs, untouched.runs);
  assert.strictEqual(o.wicket, untouched.wicket);
  assert.strictEqual(o.banner, untouched.banner);
  assert(o.interactiveResolved && !o.runAttempt);
}
// AI running / fielding helpers.
const aiState = GCC.createMatch({ mode: 'computer', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
  overs: 2, wickets: 3, difficulty: 'normal', battingFirst: 0 });
assert.strictEqual(typeof GCC.aiRunDecision(aiState, baseOutcome({ runs: 1, quality: 0.9 })), 'boolean');
assert.strictEqual(GCC.aiRunDecision(aiState, baseOutcome({ runs: 6, quality: 1 })), false);
assert.strictEqual(GCC.aiRunDecision(aiState, baseOutcome({ runs: 0, quality: 0.1 })), false);
let fqEasy = 0, fqHard = 0;
for (let i = 0; i < 800; i++) {
  fqEasy += GCC.aiFieldingQuality({ difficulty: 'easy' });
  fqHard += GCC.aiFieldingQuality({ difficulty: 'hard' });
  const q = GCC.aiFieldingQuality(aiState);
  assert(q >= 0 && q <= 1, 'fielding quality in range');
}
assert(fqHard > fqEasy, 'hard AI fields better than easy AI');

// ================= V4: wagon wheel + pitch map =================
const wagonState = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
  overs: 5, wickets: 3, battingFirst: 0 });
assert.deepStrictEqual(wagonState.wagon, [[], []]);
assert.deepStrictEqual(wagonState.pitchMap, []);
const wagonOutcome = GCC.computeOutcome({ aimX: -0.42, aimY: 0.25, type: 'fast' },
  { foot: 'front', dir: 'NW', timing: 0, power: 0.7 }, {});
GCC.applyOutcome(wagonState, wagonOutcome);
assert.strictEqual(wagonState.wagon[0].length, 1, 'wagon entry for batting team');
assert.strictEqual(wagonState.wagon[1].length, 0);
const wEntry = wagonState.wagon[0][0];
assert.strictEqual(wEntry.innings, 1);
assert.strictEqual(wEntry.sector, -38, 'cover drive sector recorded');
assert.strictEqual(wEntry.shotId, 'cover-drive');
assert.strictEqual(wEntry.runs, wagonOutcome.runs);
assert.strictEqual(wagonState.pitchMap.length, 1);
assert.strictEqual(wagonState.pitchMap[0].aimX, -0.42);
assert.strictEqual(wagonState.pitchMap[0].aimY, 0.25);
assert.strictEqual(wagonState.pitchMap[0].type, 'fast');
assert.strictEqual(wagonState.lastOutcome.speedKmh, wagonOutcome.speedKmh);
assert.strictEqual(wagonState.lastOutcome.dismissal, wagonOutcome.dismissal);
assert.strictEqual(wagonState.lastOutcome.power, 0.7);
// Old saved state without wagon/pitchMap does not crash.
const oldState = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
  overs: 5, wickets: 3, battingFirst: 0 });
delete oldState.wagon; delete oldState.pitchMap;
GCC.applyOutcome(oldState, wagonOutcome);
assert.strictEqual(oldState.wagon[0].length, 1, 'old state gains wagon');
assert.strictEqual(oldState.pitchMap.length, 1, 'old state gains pitchMap');
delete oldState.wagon; delete oldState.pitchMap;
oldState.phase = 'break';
GCC.startSecondInnings(oldState);
assert.deepStrictEqual(oldState.wagon, [[], []], 'second innings guards old state');
assert.deepStrictEqual(oldState.pitchMap, []);
// Wagon is capped.
const capState = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
  overs: 50, wickets: 99, battingFirst: 0 });
for (let i = 0; i < 230; i++) GCC.applyOutcome(capState, baseOutcome({ runs: 1, sector: 10, shotId: 'flick' }));
assert.strictEqual(capState.wagon[0].length, 200, 'wagon capped at 200');
console.log('  v4 timing/swipe/power/speed/running/fielding/wagon: PASS');

// ================= V4: balance simulation =================
// Skilled human proxy: best combo for every ball, sigma 70ms timing,
// firm ground shots with the occasional loft.
function skilledShot(state, delivery) {
  const best = GCC.SHOT_COMBOS
    .map((c) => ({ c, s: GCC.shotSuitability(delivery, { shotId: c.id }, false,
      { field: state.fieldPreset }).score }))
    .sort((a, b) => b.s - a.s)[0].c;
  const loft = best.id !== 'dig-out' && delivery.length !== 'yorker' && Math.random() < 0.15;
  return { shotId: best.id, foot: best.foot, dir: best.dir,
    timing: GCC.gauss(0, 70), loft, power: loft ? 0.85 : 0.62 };
}
function balanceSim(shotFn, difficulty, n) {
  let runs = 0, wk = 0, balls = 0;
  for (let i = 0; i < n; i++) {
    const st = GCC.createMatch({ mode: 'computer', teamCodes: ['IND', 'AUS'], labels: ['a', 'b'],
      overs: 20, wickets: 10, difficulty, battingFirst: 0 });
    st.ballSeq = i;
    const d = GCC.aiDelivery(st);
    const o = GCC.computeOutcome(d, shotFn(st, d), { field: d.field });
    if (o.legal) balls++;
    runs += o.runs;
    if (o.wicket) wk++;
  }
  return { rpb: runs / balls, wkPerBall: wk / balls };
}
const skilled = balanceSim(skilledShot, 'normal', 5000);
console.log('  balance skilled (sigma70): ' + skilled.rpb.toFixed(3) +
  ' runs/ball, ' + skilled.wkPerBall.toFixed(3) + ' wickets/ball');
assert(skilled.rpb > 1.3 && skilled.rpb < 2.4, 'skilled runs/ball in sane band: ' + skilled.rpb);
assert(skilled.wkPerBall > 0.04 && skilled.wkPerBall < 0.16,
  'skilled wicket rate in sane band: ' + skilled.wkPerBall);
const aiBalance = balanceSim((st, d) => GCC.aiShot(st, d), 'normal', 5000);
console.log('  balance AI (normal): ' + aiBalance.rpb.toFixed(3) +
  ' runs/ball, ' + aiBalance.wkPerBall.toFixed(3) + ' wickets/ball');
assert(aiBalance.rpb > 0.9 && aiBalance.rpb < 1.8, 'AI runs/ball sane: ' + aiBalance.rpb);
// Casual Space-bar straight shot still scores.
const casual = balanceSim(() => ({ direction: 'straight', timing: GCC.gauss(0, 110) }), 'normal', 5000);
console.log('  balance casual space (sigma110): ' + casual.rpb.toFixed(3) +
  ' runs/ball, ' + casual.wkPerBall.toFixed(3) + ' wickets/ball');
assert(casual.rpb > 0.75, 'casual straight shot still viable: ' + casual.rpb);

console.log('state.test.js PASS');
