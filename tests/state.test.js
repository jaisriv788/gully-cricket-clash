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
assert(aiBalance.wkPerBall > 0.05 && aiBalance.wkPerBall < 0.2,
  'AI wicket rate sane: ' + aiBalance.wkPerBall);
// Casual Space-bar straight shot still scores.
const casual = balanceSim(() => ({ direction: 'straight', timing: GCC.gauss(0, 110) }), 'normal', 5000);
console.log('  balance casual space (sigma110): ' + casual.rpb.toFixed(3) +
  ' runs/ball, ' + casual.wkPerBall.toFixed(3) + ' wickets/ball');
assert(casual.rpb > 0.75, 'casual straight shot still viable: ' + casual.rpb);
assert(casual.wkPerBall > 0.05 && casual.wkPerBall < 0.25,
  'casual wicket rate sane: ' + casual.wkPerBall);

// ================= V5: variations =================
assert.deepStrictEqual(GCC.VARIATIONS.map((v) => v.id),
  ['stock', 'inswing', 'outswing', 'off-cutter', 'leg-cutter', 'slower',
   'yorker', 'bouncer', 'off-spin', 'leg-spin', 'googly']);
for (const v of GCC.VARIATIONS) {
  assert(v.name && v.desc, v.id + ' named/described');
  assert(v.kind === 'pace' || v.kind === 'spin', v.id + ' kind');
  assert(Array.isArray(v.speed) && v.speed[0] < v.speed[1], v.id + ' speed range');
  for (const k of ['swing', 'spin', 'bounce', 'difficulty']) {
    assert.strictEqual(typeof v[k], 'number', v.id + '.' + k);
  }
}
assert(GCC.variationById('inswing').swing > 0.5, 'inswing swings in');
assert(GCC.variationById('outswing').swing < -0.5, 'outswing swings away');
assert(GCC.variationById('off-spin').spin > 0.5, 'off-spin turns in');
assert(GCC.variationById('leg-spin').spin < -0.5, 'leg-spin turns away');
assert(GCC.variationById('googly').spin > 0, 'googly turns the other way');
assert.strictEqual(Math.max(...GCC.VARIATIONS.map((v) => v.bounce)),
  GCC.variationById('bouncer').bounce, 'bouncer bounces most');
assert(GCC.variationById('yorker').bounce < 0.2, 'yorker stays low');
assert.strictEqual(GCC.variationById('nope'), null);
// Legacy mapping + power default/clamp.
assert.strictEqual(GCC.normalizeDelivery({ type: 'fast' }).variation, 'stock');
assert.strictEqual(GCC.normalizeDelivery({ type: 'fast' }).power, 0.7);
const legacySlower = GCC.normalizeDelivery({ type: 'fast', slower: true });
assert.strictEqual(legacySlower.variation, 'slower');
assert(legacySlower.slower && legacySlower.type === 'fast');
assert.strictEqual(GCC.normalizeDelivery({ type: 'spin' }).variation, 'off-spin');
const slowerSpin = GCC.normalizeDelivery({ type: 'spin', slower: true });
assert.strictEqual(slowerSpin.variation, 'off-spin');
assert(slowerSpin.slower && slowerSpin.type === 'spin');
assert.strictEqual(GCC.normalizeDelivery({ type: 'yorker' }).variation, 'yorker');
assert.strictEqual(GCC.normalizeDelivery({ type: 'bouncer' }).variation, 'bouncer');
const googly = GCC.normalizeDelivery({ variation: 'googly', power: 2 });
assert.strictEqual(googly.type, 'spin');
assert.strictEqual(googly.power, 1, 'delivery power clamped');
assert.strictEqual(GCC.normalizeDelivery({ variation: 'inswing', power: 0.9 }).type, 'fast');
// Profiles are distinct; power = quicker + harder.
const vProf = (variation, power) => GCC.deliveryProfile(
  { aimX: 0, aimY: 0.5, variation, power: power == null ? 0.7 : power, release: 0.72 });
assert(vProf('slower').duration > vProf('stock').duration + 200, 'slower ball arrives later');
assert(vProf('off-spin').duration > vProf('stock').duration + 300, 'spin is slower through the air');
assert(vProf('yorker').duration < vProf('stock').duration, 'yorker is quicker');
assert(vProf('inswing').difficulty > vProf('stock').difficulty, 'swing is harder to hit');
assert(vProf('googly').difficulty > vProf('off-spin').difficulty, 'googly deceives');
assert(vProf('stock', 1).duration < vProf('stock', 0.3).duration, 'more power = quicker');
assert(vProf('stock', 1).difficulty > vProf('stock', 0.3).difficulty, 'more power = harder');
assert.strictEqual(vProf('googly').variation, 'googly');
// Speed gun follows variation + power, inside the variation range.
function variationSpeed(variation, power, n) {
  let sum = 0;
  const range = GCC.variationById(variation).speed;
  for (let i = 0; i < n; i++) {
    const s = GCC.ballSpeedKmh({ variation, power, release: 0.72 });
    assert(s >= range[0] && s <= range[1], variation + ' speed in range: ' + s);
    sum += s;
  }
  return sum / n;
}
assert(variationSpeed('stock', 0.7, 800) > variationSpeed('slower', 0.7, 800) + 10,
  'slower ball is much slower on the gun');
assert(variationSpeed('yorker', 0.7, 800) > variationSpeed('bouncer', 0.7, 800),
  'yorker quicker than bouncer');
assert(variationSpeed('off-spin', 0.7, 800) < 95, 'spin is slow on the gun');
assert(variationSpeed('stock', 0.95, 800) > variationSpeed('stock', 0.3, 800) + 2,
  'more power = more pace');
// More power sprays more at the same release quality.
let devFullPower = 0, devSoft = 0;
for (let i = 0; i < 600; i++) {
  const base = { aimX: -0.3, aimY: 0.4, variation: 'stock' };
  const a = GCC.applyReleaseDeviation({ ...base, power: 1 }, 0.5);
  devFullPower += Math.abs(a.aimX - base.aimX) + Math.abs(a.aimY - base.aimY);
  const b = GCC.applyReleaseDeviation({ ...base, power: 0 }, 0.5);
  devSoft += Math.abs(b.aimX - base.aimX) + Math.abs(b.aimY - base.aimY);
}
assert(devFullPower > devSoft * 1.4, 'full power costs accuracy');
// AI picks variations for pitch/situation, always with power.
function aiVariationShare(pitchType, balls, overs, wanted, n) {
  const st = GCC.createMatch({ mode: 'computer', teamCodes: ['IND', 'AUS'],
    labels: ['a', 'b'], overs, wickets: 10, difficulty: 'normal',
    battingFirst: 0, pitch: pitchType });
  st.balls = balls;
  let hits = 0;
  for (let i = 0; i < n; i++) {
    st.ballSeq = i;
    const d = GCC.aiDelivery(st);
    assert(GCC.variationById(d.variation), 'AI variation valid: ' + d.variation);
    assert(d.power >= 0 && d.power <= 1, 'AI power in range');
    assert(d.field && d.pitch && d.pitch.type === pitchType, 'AI stamps field+pitch');
    if (wanted.includes(d.variation)) hits++;
  }
  return hits / n;
}
const spinKinds = ['off-spin', 'leg-spin', 'googly'];
assert(aiVariationShare('dusty', 0, 20, spinKinds, 700) >
       aiVariationShare('green', 0, 20, spinKinds, 700) + 0.15,
  'dusty pitch gets much more spin than green');
assert(aiVariationShare('green', 0, 20, ['inswing', 'outswing'], 700) >
       aiVariationShare('flat', 0, 20, ['inswing', 'outswing'], 700) + 0.08,
  'green pitch gets more swing than flat');
assert(aiVariationShare('flat', 7, 2, ['yorker', 'slower', 'off-cutter'], 700) > 0.4,
  'death overs get yorkers/slower balls/cutters');
console.log('  v5 variations: PASS');

// ================= V5: shot modes =================
assert.deepStrictEqual(GCC.SHOT_MODES.map((m) => m.id), ['defence', 'stroke', 'loft']);
for (const m of GCC.SHOT_MODES) assert(m.name && m.desc, m.id + ' documented');
assert.strictEqual(GCC.normalizeShot({ direction: 'straight', timing: 0 }, {}).mode, 'stroke');
assert.strictEqual(GCC.normalizeShot({ direction: 'straight', loft: true }, {}).mode, 'loft');
assert.strictEqual(GCC.normalizeShot({ direction: 'defend' }, {}).mode, 'defence');
assert.strictEqual(GCC.normalizeShot({ shotId: 'defend' }, {}).mode, 'defence');
assert.strictEqual(GCC.normalizeShot({ direction: 'leave' }, {}).mode, 'defence');
const modeWins = GCC.normalizeShot({ shotId: 'cover-drive', mode: 'stroke', loft: true }, {});
assert.strictEqual(modeWins.mode, 'stroke');
assert.strictEqual(modeWins.loft, false, 'explicit mode beats legacy loft flag');
const loftMode = GCC.normalizeShot({ shotId: 'cover-drive', mode: 'loft' }, {});
assert(loftMode.loft, 'loft mode sets legacy loft flag');
assert.strictEqual(swipe(0, -140, 250).mode, 'stroke');
assert.strictEqual(smash.mode, 'loft');
assert.strictEqual(hold.mode, 'defence');
assert.strictEqual(tap.mode, 'defence');
// Ordering: defence safest + fewest runs, loft most boundaries + wickets.
function modeSim(mode, n) {
  let runs = 0, wk = 0, bound = 0;
  for (let i = 0; i < n; i++) {
    const o = GCC.computeOutcome({ aimX: -0.1, aimY: 0.25, type: 'fast', release: 0.7 },
      { shotId: 'straight-drive', timing: GCC.gauss(0, 85), power: 0.7, mode }, {});
    assert.strictEqual(o.mode, mode, 'outcome.mode set');
    runs += o.runs; if (o.wicket) wk++; if (o.runs >= 4) bound++;
  }
  return { rpb: runs / n, wk: wk / n, bound: bound / n };
}
const defMode = modeSim('defence', 4000);
const strokeMode = modeSim('stroke', 4000);
const loftModeSim = modeSim('loft', 4000);
console.log('  v5 modes def/stroke/loft rpb ' + defMode.rpb.toFixed(2) + '/' +
  strokeMode.rpb.toFixed(2) + '/' + loftModeSim.rpb.toFixed(2) + ' wk ' +
  defMode.wk.toFixed(3) + '/' + strokeMode.wk.toFixed(3) + '/' + loftModeSim.wk.toFixed(3));
assert(defMode.rpb < 0.4 && defMode.rpb < strokeMode.rpb, 'defence scores fewest');
assert(defMode.wk < strokeMode.wk, 'defence is safest');
assert(defMode.bound === 0, 'defence never hits boundaries');
assert(loftModeSim.bound > strokeMode.bound + 0.04, 'loft hits more boundaries');
assert(loftModeSim.wk > strokeMode.wk + 0.04, 'loft gets out more');
// AI shot always carries a consistent mode.
for (let i = 0; i < 200; i++) {
  const s = GCC.aiShot(aiState, GCC.aiDelivery(aiState));
  assert(['defence', 'stroke', 'loft'].includes(s.mode), 'AI mode valid: ' + s.mode);
  assert.strictEqual(!!s.loft, s.mode === 'loft', 'AI loft flag matches mode');
}
console.log('  v5 shot modes: PASS');

// ================= V5: formats, pitch, toss =================
assert.deepStrictEqual(GCC.FORMATS.map((f) => [f.id, f.overs, f.wickets]),
  [['2', 2, 3], ['5', 5, 5], ['10', 10, 8], ['20', 20, 10]]);
for (const f of GCC.FORMATS) assert(f.label, f.id + ' labelled');
const formatMatch = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'],
  labels: ['a', 'b'], format: '10', battingFirst: 0 });
assert.strictEqual(formatMatch.oversLimit, 10);
assert.strictEqual(formatMatch.wicketsLimit, 8);
assert.strictEqual(formatMatch.phase, 'playing', 'default phase stays playing');
assert.strictEqual(GCC.generatePitch(() => 0).type, 'flat');
assert.strictEqual(GCC.generatePitch(() => 0.4).type, 'green');
assert.strictEqual(GCC.generatePitch(() => 0.6).type, 'dusty');
assert.strictEqual(GCC.generatePitch(() => 0.9).type, 'hard');
for (const t of ['flat', 'green', 'dusty', 'hard']) {
  const p = GCC.pitchByType(t);
  assert(p.label && p.weather && p.desc && p.parPerOver > 0, t + ' pitch report complete');
  for (const k of ['bounce', 'spin', 'swing']) assert.strictEqual(typeof p[k], 'number');
}
assert(GCC.pitchByType('green').swing > GCC.pitchByType('flat').swing);
assert(GCC.pitchByType('dusty').spin > GCC.pitchByType('flat').spin);
assert(GCC.pitchByType('hard').bounce > GCC.pitchByType('flat').bounce);
assert(GCC.pitchByType('flat').parPerOver > GCC.pitchByType('green').parPerOver);
// Pitch effects point the right way.
function pitchSim(pitchType, variation, aimY, n) {
  let runs = 0, wk = 0;
  for (let i = 0; i < n; i++) {
    const o = GCC.computeOutcome({ aimX: -0.2, aimY, variation, release: 0.75 },
      { direction: 'straight', timing: GCC.gauss(0, 85), power: 0.6, mode: 'stroke' },
      { pitch: GCC.pitchByType(pitchType) });
    assert.strictEqual(o.pitchType, pitchType);
    assert.strictEqual(o.variation, variation);
    runs += o.runs; if (o.wicket) wk++;
  }
  return { rpb: runs / n, wk: wk / n };
}
assert(pitchSim('flat', 'inswing', 0.45, 4000).rpb >
       pitchSim('green', 'inswing', 0.45, 4000).rpb + 0.15,
  'swing bowls better on green than flat');
assert(pitchSim('flat', 'off-spin', 0.45, 4000).rpb >
       pitchSim('dusty', 'off-spin', 0.45, 4000).rpb + 0.2,
  'spin bowls better on dusty than flat');
assert(pitchSim('flat', 'bouncer', 0.9, 4000).rpb >
       pitchSim('hard', 'bouncer', 0.9, 4000).rpb + 0.1,
  'bouncers are nastier on a hard deck');
// Ratings modestly matter.
function ratingSim(bat, bowl, n) {
  let runs = 0, wk = 0;
  for (let i = 0; i < n; i++) {
    const o = GCC.computeOutcome({ aimX: -0.1, aimY: 0.4, type: 'fast', release: 0.72 },
      { direction: 'straight', timing: GCC.gauss(0, 90), power: 0.6 },
      { batRating: bat, bowlRating: bowl });
    runs += o.runs; if (o.wicket) wk++;
  }
  return { rpb: runs / n, wk: wk / n };
}
const strongBat = ratingSim(92, 45, 4000);
const weakBat = ratingSim(58, 92, 4000);
assert(strongBat.rpb > weakBat.rpb + 0.15, 'better batter vs weaker bowler scores more');
assert(strongBat.wk < weakBat.wk, 'better batter vs weaker bowler gets out less');
// Toss flow.
const tossMatch = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'],
  labels: ['a', 'b'], overs: 5, wickets: 5, battingFirst: 0,
  toss: true, pitch: 'green' });
assert.strictEqual(tossMatch.phase, 'toss');
assert.strictEqual(tossMatch.pitch.type, 'green');
assert.deepStrictEqual(tossMatch.toss,
  { caller: 1, call: null, result: null, winner: null, choice: null });
GCC.applyToss(tossMatch, 'heads', 'heads');
assert.strictEqual(tossMatch.toss.winner, 1, 'caller wins a correct call');
assert.strictEqual(GCC.aiTossChoice(tossMatch), 'bowl', 'bowl first on green');
GCC.chooseToss(tossMatch, 'bat');
assert.strictEqual(tossMatch.batting, 1);
assert.strictEqual(tossMatch.phase, 'pitch');
assert.strictEqual(tossMatch.card[0].team, 1);
assert.strictEqual(tossMatch.bowlerIdx, GCC.bestBowlerIdx(tossMatch.players[0]));
const toss2 = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'],
  labels: ['a', 'b'], overs: 5, wickets: 5, battingFirst: 0, toss: true, pitch: 'flat' });
GCC.applyToss(toss2, 'tails', 'heads');
assert.strictEqual(toss2.toss.winner, 0, 'wrong call loses the toss');
assert.strictEqual(GCC.aiTossChoice(toss2), 'bat', 'bat first on flat');
GCC.chooseToss(toss2, 'bowl');
assert.strictEqual(toss2.batting, 1, 'winner bowls, other side bats');
assert.strictEqual(toss2.phase, 'pitch');
console.log('  v5 formats/pitch/toss: PASS');

// ================= V5: players + scorecard =================
const squad = GCC.generatePlayers('IND');
assert.strictEqual(squad.length, 11);
assert.deepStrictEqual(GCC.generatePlayers('IND'), squad, 'players deterministic per team');
assert.notDeepStrictEqual(GCC.generatePlayers('AUS'), squad, 'teams differ');
assert.strictEqual(new Set(squad.map((p) => p.name)).size, 11, 'names unique');
assert.strictEqual(squad.filter((p) => p.role === 'Wicketkeeper').length, 1);
assert.strictEqual(squad.filter((p) => p.role === 'Bowler').length, 4);
for (const p of squad) {
  assert(/^[A-Z]\. [A-Z][a-z]+$/.test(p.name), 'generic fictional name: ' + p.name);
  assert(['Batter', 'All-rounder', 'Wicketkeeper', 'Bowler'].includes(p.role));
  assert(p.bat >= 55 && p.bat <= 92, 'bat rating in range: ' + p.bat);
  assert(p.bowl >= 40 && p.bowl <= 92, 'bowl rating in range: ' + p.bowl);
  assert(p.hand === 'R' || p.hand === 'L');
  assert(['Fast', 'Medium', 'Off-spin', 'Leg-spin'].includes(p.style));
}
const cardMatch = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'],
  labels: ['a', 'b'], overs: 5, wickets: 5, battingFirst: 0, pitch: 'flat' });
assert.strictEqual(cardMatch.players.length, 2);
assert.strictEqual(cardMatch.strikerIdx, 0);
assert.strictEqual(cardMatch.nonStrikerIdx, 1);
assert.strictEqual(cardMatch.nextBatterIdx, 2);
const firstBowler = cardMatch.bowlerIdx;
assert.strictEqual(firstBowler, GCC.bestBowlerIdx(cardMatch.players[1]),
  'best bowler opens');
assert.strictEqual(cardMatch.card.length, 2);
assert.strictEqual(cardMatch.card[0].team, 0);
assert.strictEqual(cardMatch.card[1].team, 1);
const legal = (over) => baseOutcome(Object.assign({ sector: null }, over));
// Single: striker scores, strike rotates.
GCC.applyOutcome(cardMatch, legal({ runs: 1 }));
assert.deepStrictEqual(cardMatch.card[0].batting[0],
  { runs: 1, balls: 1, fours: 0, sixes: 0, out: false, how: null });
assert.strictEqual(cardMatch.strikerIdx, 1, 'single swaps strike');
assert.strictEqual(cardMatch.nonStrikerIdx, 0);
assert.strictEqual(cardMatch.card[0].bowling[firstBowler].balls, 1);
assert.strictEqual(cardMatch.card[0].bowling[firstBowler].runs, 1);
// Four: boundary counted, strike stays.
GCC.applyOutcome(cardMatch, legal({ runs: 4, banner: 'FOUR!' }));
assert.strictEqual(cardMatch.card[0].batting[1].fours, 1);
assert.strictEqual(cardMatch.card[0].batting[1].runs, 4);
assert.strictEqual(cardMatch.strikerIdx, 1, 'four keeps strike');
// Wicket: out/how/FOW, new batter in, bowler credited.
GCC.applyOutcome(cardMatch, legal({ runs: 0, wicket: true, dismissal: 'bowled' }));
assert.strictEqual(cardMatch.card[0].batting[1].out, true);
assert.strictEqual(cardMatch.card[0].batting[1].how, 'bowled');
assert.deepStrictEqual(cardMatch.card[0].fow,
  [{ score: 5, wkt: 1, player: 1, over: '0.3' }]);
assert.strictEqual(cardMatch.strikerIdx, 2, 'next batter walks in');
assert.strictEqual(cardMatch.nextBatterIdx, 3);
assert.strictEqual(cardMatch.card[0].bowling[firstBowler].wickets, 1);
// Wide: extra, no ball faced, bowler concedes, strike unchanged.
const bowlerBallsBeforeWide = cardMatch.card[0].bowling[firstBowler].balls;
GCC.applyOutcome(cardMatch, legal({ runs: 1, extra: 'wide', legal: false }));
assert.strictEqual(cardMatch.card[0].extras.wides, 1);
assert.strictEqual(cardMatch.card[0].extras.total, 1);
assert.strictEqual(cardMatch.card[0].batting[2].balls, 0, 'wide is not faced');
assert.strictEqual(cardMatch.card[0].bowling[firstBowler].balls, bowlerBallsBeforeWide);
assert.strictEqual(cardMatch.strikerIdx, 2, 'wide keeps strike');
// No-ball: penalty is an extra, bat runs belong to the striker.
GCC.applyOutcome(cardMatch, legal({ runs: 3, extra: 'noball', legal: false }));
assert.strictEqual(cardMatch.card[0].extras.noballs, 1);
assert.strictEqual(cardMatch.card[0].extras.total, 2);
assert.strictEqual(cardMatch.card[0].batting[2].runs, 2, 'no-ball penalty not off the bat');
assert.strictEqual(cardMatch.card[0].batting[2].balls, 1, 'no-ball is faced');
assert.strictEqual(cardMatch.strikerIdx, 2, 'two completed runs keep strike');
// Run out: bowler not credited, FOW recorded, crossing swaps ends.
const bowlerWktsBefore = cardMatch.card[0].bowling[firstBowler].wickets;
GCC.applyOutcome(cardMatch, legal({ runs: 1, wicket: true, dismissal: 'runout' }));
assert.strictEqual(cardMatch.card[0].bowling[firstBowler].wickets, bowlerWktsBefore,
  'run out is not the bowler\'s wicket');
assert.strictEqual(cardMatch.card[0].fow.length, 2);
assert.strictEqual(cardMatch.card[0].fow[1].player, 2);
assert.strictEqual(cardMatch.card[0].batting[2].how, 'runout');
assert.strictEqual(cardMatch.nonStrikerIdx, 3, 'new batter crossed to the far end');
assert.strictEqual(cardMatch.strikerIdx, 0);
// Over end: ends swap, bowler rotates and never bowls consecutive overs.
const rotateMatch = GCC.createMatch({ mode: 'local', teamCodes: ['IND', 'AUS'],
  labels: ['a', 'b'], overs: 5, wickets: 5, battingFirst: 0, pitch: 'flat' });
const over1Bowler = rotateMatch.bowlerIdx;
for (let i = 0; i < 6; i++) GCC.applyOutcome(rotateMatch, legal({ runs: 0 }));
assert.strictEqual(rotateMatch.strikerIdx, 1, 'ends swap after the over');
assert.notStrictEqual(rotateMatch.bowlerIdx, over1Bowler, 'bowler rotates');
assert.strictEqual(rotateMatch.lastBowlerIdx, over1Bowler);
const over2Bowler = rotateMatch.bowlerIdx;
for (let i = 0; i < 6; i++) GCC.applyOutcome(rotateMatch, legal({ runs: 0 }));
assert.notStrictEqual(rotateMatch.bowlerIdx, over2Bowler, 'no consecutive overs');
assert.strictEqual(rotateMatch.strikerIdx, 0, 'ends swap back');
assert.strictEqual(rotateMatch.card[0].bowling[over1Bowler].balls, 6);
assert.strictEqual(rotateMatch.card[0].bowling[over2Bowler].balls, 6);
// Second innings resets people, keeps the first card.
cardMatch.phase = 'break';
GCC.startSecondInnings(cardMatch);
assert.strictEqual(cardMatch.batting, 1);
assert.strictEqual(cardMatch.strikerIdx, 0);
assert.strictEqual(cardMatch.nonStrikerIdx, 1);
assert.strictEqual(cardMatch.nextBatterIdx, 2);
assert.strictEqual(cardMatch.bowlerIdx, GCC.bestBowlerIdx(cardMatch.players[0]),
  'new bowling side\'s best bowler opens the chase');
assert.strictEqual(cardMatch.card[1].team, 1);
assert.strictEqual(cardMatch.card[0].fow.length, 2, 'first-innings card preserved');
// Commentary names variation, speed and shot.
const commOutcome = GCC.computeOutcome(
  { aimX: -0.42, aimY: 0.25, variation: 'outswing', power: 0.8 },
  { foot: 'front', dir: 'NW', timing: 0, mode: 'stroke' }, {});
const commLine = GCC.commentaryFor(commOutcome, cardMatch);
assert(commLine.includes('Outswing'), 'commentary names variation: ' + commLine);
assert(commLine.includes(commOutcome.speedKmh + ' km/h'), 'commentary has speed');
assert(commLine.includes(commOutcome.shotName), 'commentary has shot name');
assert(GCC.commentaryFor({ runs: 6 }, null).includes('six'));
console.log('  v5 players/scorecard/commentary: PASS');

// ================= V5: ensureV5 migration =================
const legacyState = {
  mode: 'local', phase: 'playing', teamCodes: ['ENG', 'PAK'], labels: ['a', 'b'],
  oversLimit: 2, wicketsLimit: 3, difficulty: 'normal', innings: 1, batting: 0,
  runs: 12, wickets: 1, balls: 8, ballSeq: 9, version: 10, overBalls: ['1', '4']
};
GCC.ensureV5(legacyState);
assert(legacyState.pitch && legacyState.pitch.type, 'migration adds pitch');
assert.strictEqual(legacyState.players.length, 2);
assert.strictEqual(legacyState.players[0].length, 11);
assert.strictEqual(legacyState.card.length, 2);
assert.strictEqual(legacyState.card[0].team, 0);
assert.deepStrictEqual(legacyState.card[0].extras, { wides: 0, noballs: 0, total: 0 });
assert.strictEqual(legacyState.strikerIdx, 0);
assert.strictEqual(legacyState.bowlerIdx, GCC.bestBowlerIdx(legacyState.players[1]));
assert(legacyState.toss && legacyState.toss.caller === 1);
const pitchRef = legacyState.pitch;
const playersRef = legacyState.players;
GCC.ensureV5(legacyState);
assert.strictEqual(legacyState.pitch, pitchRef, 'ensureV5 is idempotent');
assert.strictEqual(legacyState.players, playersRef, 'ensureV5 keeps players');
// A migrated legacy state can keep playing and scoring on the card.
GCC.applyOutcome(legacyState, legal({ runs: 2 }));
assert.strictEqual(legacyState.runs, 14);
assert.strictEqual(legacyState.card[0].batting[0].runs, 2);
console.log('  v5 ensureV5 migration: PASS');

console.log('state.test.js PASS');
