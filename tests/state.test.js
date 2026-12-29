/* Rules tests — plain Node, no dependencies: node tests/state.test.js */
'use strict';
const assert = require('assert');
const GCC = require('../js/state.js');

// Shot suitability: right shot rewarded, wrong shot punished.
const yorker = { line: 0, length: 'yorker', type: 'yorker' };
assert(GCC.shotSuitability(yorker, 'defend').score > GCC.shotSuitability(yorker, 'leg', true).score);
assert.strictEqual(GCC.shotSuitability({ line: -2, length: 'short', type: 'bouncer' }, 'off').name, 'Cut shot');
assert.strictEqual(GCC.shotSuitability({ line: 1, length: 'short', type: 'bouncer' }, 'leg', true).name, 'Hook shot');
assert.strictEqual(GCC.shotSuitability({ line: 1, length: 'good', type: 'spin' }, 'leg').name, 'Sweep shot');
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
console.log('state.test.js PASS');
