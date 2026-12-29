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

// Timing labels.
assert.strictEqual(GCC.timingLabel(0), 'Perfect timing!');
assert.strictEqual(GCC.timingLabel(-120), 'A bit early');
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

console.log('state.test.js PASS');
