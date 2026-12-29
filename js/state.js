/* Gully Cricket Clash — state.js
   Pure game data + rules: teams, match state, ball outcomes, AI choices,
   and sessionStorage persistence (refresh-safe, gone when the tab closes).
   No DOM, no rendering here, so the rules can be unit-tested in Node. */
(function (global) {
  'use strict';

  var GCC = global.GCC || (global.GCC = {});

  /* ---------------- Teams (generic colours only, no real players) ---------------- */
  GCC.TEAMS = [
    { code: 'IND', name: 'India',        primary: '#1b62c4', dark: '#0f3f80', trim: '#ff9933', text: '#ffffff' },
    { code: 'AUS', name: 'Australia',    primary: '#f2b705', dark: '#c78f00', trim: '#00703c', text: '#1d2b12' },
    { code: 'ENG', name: 'England',      primary: '#16294d', dark: '#0c1930', trim: '#7ec8e3', text: '#ffffff' },
    { code: 'PAK', name: 'Pakistan',     primary: '#0a7a42', dark: '#05522b', trim: '#c9f2d8', text: '#ffffff' },
    { code: 'NZ',  name: 'New Zealand',  primary: '#23232a', dark: '#101014', trim: '#c0c6ce', text: '#ffffff' },
    { code: 'SA',  name: 'South Africa', primary: '#007749', dark: '#004d2e', trim: '#ffb81c', text: '#ffffff' },
    { code: 'SL',  name: 'Sri Lanka',    primary: '#1e40af', dark: '#122a75', trim: '#facc15', text: '#ffffff' },
    { code: 'WI',  name: 'West Indies',  primary: '#70142a', dark: '#470c1a', trim: '#f5c542', text: '#ffffff' }
  ];
  GCC.teamByCode = function (code) {
    for (var i = 0; i < GCC.TEAMS.length; i++) if (GCC.TEAMS[i].code === code) return GCC.TEAMS[i];
    return GCC.TEAMS[0];
  };

  /* ---------------- Small helpers ---------------- */
  GCC.clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  GCC.rand = function (a, b) { return a + Math.random() * (b - a); };
  GCC.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  GCC.oversText = function (balls) { return Math.floor(balls / 6) + '.' + (balls % 6); };
  // Approx normal distribution sample (Box–Muller)
  GCC.gauss = function (mean, sigma) {
    var u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return mean + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  /* ---------------- sessionStorage persistence ----------------
     sessionStorage is exactly the required behaviour: it survives a
     refresh of the same tab, and the browser deletes it when the tab
     (or the whole browser) is closed. No localStorage, no cookies. */
  var STORAGE_KEY = 'gully-cricket-clash:v1';
  GCC.storage = {
    save: function (state) {
      try { global.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode etc. */ }
    },
    load: function () {
      try {
        var raw = global.sessionStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    },
    clear: function () {
      try { global.sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    }
  };

  /* ---------------- Match state ----------------
     settings: { mode:'computer'|'local'|'online', teamCodes:[a,b],
                 labels:[labelA,labelB], overs, wickets, difficulty,
                 battingFirst:0|1, role:'host'|'guest'|null,
                 roomCode, peerId, myIndex:0|1|null } */
  GCC.createMatch = function (settings) {
    return {
      v: 1,
      mode: settings.mode,
      phase: 'playing',               // playing | break | result
      teamCodes: settings.teamCodes.slice(),
      labels: settings.labels.slice(),
      oversLimit: settings.overs,
      wicketsLimit: settings.wickets,
      difficulty: settings.difficulty || 'normal',
      role: settings.role || null,    // online only
      roomCode: settings.roomCode || null,
      peerId: settings.peerId || null,
      myIndex: (settings.myIndex === undefined ? null : settings.myIndex),
      innings: 1,
      batting: settings.battingFirst, // index into teamCodes
      runs: 0, wickets: 0, balls: 0,  // current innings
      firstInnings: null,             // {team, runs, wickets, balls}
      target: null,
      freeHit: false,
      overBalls: [],                  // chips for the current over
      ballSeq: 0,                     // increments every delivery (sync / dedupe)
      version: 1,                     // increments every state change (online sync)
      lastOutcome: null,
      result: null,                   // {winner:0|1|null, text}
      muted: !!settings.muted
    };
  };

  GCC.bowlingIndex = function (state) { return state.batting === 0 ? 1 : 0; };
  GCC.ballsLeft = function (state) { return state.oversLimit * 6 - state.balls; };
  GCC.runsNeeded = function (state) {
    return state.target == null ? null : Math.max(0, state.target - state.runs);
  };

  /* ---------------- Delivery profile ----------------
     delivery: { line:-2..2, length:'yorker'|'full'|'good'|'short',
                 type:'fast'|'yorker'|'bouncer'|'spin',
                 slower?:bool, release?:0..1 (release-meter quality) } */
  GCC.deliveryProfile = function (d) {
    var duration, difficulty;
    switch (d.type) {
      case 'spin':    duration = 1520; difficulty = 0.12; break;
      case 'bouncer': duration = 1180; difficulty = 0.22; break;
      case 'yorker':  duration = 1020; difficulty = 0.24; break;
      default:        duration = 1080; difficulty = 0.17; break; // fast
    }
    if (d.length === 'yorker') { duration -= 40; difficulty += 0.05; }
    if (d.length === 'short')  { duration += 60; difficulty += 0.03; }
    if (d.length === 'full')   { difficulty -= 0.03; }
    // A wide line is harder to reach but easier to leave.
    difficulty += Math.abs(d.line) * 0.035;
    // Slower ball: arrives later than the batsman expects.
    if (d.slower) { duration += 300; difficulty += 0.045; }
    // Release-meter quality: a perfect release is quicker and harder to
    // hit; a poor release is a loose ball the batsman can punish.
    var release = (typeof d.release === 'number') ? GCC.clamp(d.release, 0, 1) : 0.72;
    duration -= Math.round((release - 0.7) * 110);
    difficulty += (release - 0.72) * 0.24;
    return { duration: duration, difficulty: difficulty, release: release };
  };

  function idealDirection(line) {
    if (line <= -1) return 'off';
    if (line >= 1) return 'leg';
    return 'straight';
  }
  GCC.idealDirection = idealDirection;

  /* Which shot the batsman is playing, and how suitable it is for this
     delivery. Real cricket logic: drive full balls, pull/cut short balls,
     sweep spin, dig out yorkers, don't hit across the line. */
  GCC.shotSuitability = function (delivery, direction, loft) {
    var d = delivery;
    var name, score = 0;
    var ideal = idealDirection(d.line);
    if (direction === 'defend') {
      name = d.type === 'bouncer' ? 'Duck / block' : 'Defensive block';
      score = 0.03;
      if (d.length === 'yorker' || d.type === 'yorker') score += 0.1;
      if (d.type === 'spin') score += 0.04;
      if (d.type === 'bouncer') score -= 0.02;
      return { name: name, score: score };
    }
    if (direction === 'leave') return { name: 'Leave', score: 0 };
    if (direction === 'off') {
      name = (d.length === 'short' || d.type === 'bouncer') ? 'Cut shot'
        : d.length === 'full' ? 'Cover drive' : 'Square drive';
    } else if (direction === 'leg') {
      name = (d.length === 'short' || d.type === 'bouncer') ? (loft ? 'Hook shot' : 'Pull shot')
        : d.type === 'spin' ? 'Sweep shot'
        : d.length === 'full' ? 'Flick off the pads' : 'Worked to leg';
    } else {
      name = (d.length === 'yorker' || d.type === 'yorker') ? 'Dig out'
        : d.length === 'full' ? 'Straight drive'
        : d.line >= 1 ? 'On drive' : 'Straight drive';
    }
    if (direction === ideal) score += 0.08;
    else if (direction === 'straight') score += 0.015;
    else score -= 0.17; // hitting across the line to the wrong side
    if (d.length === 'yorker' || d.type === 'yorker') {
      score += direction === 'straight' ? 0.03 : -0.15;
    } else if (d.length === 'full') {
      score += direction === 'straight' ? 0.1 : 0.07;
    } else if (d.length === 'short' || d.type === 'bouncer') {
      score += direction === 'leg' ? 0.12 : direction === 'off' ? 0.08 : -0.17;
    } else { // good length: respect it
      score += direction === ideal ? 0.03 : -0.03;
    }
    if (d.type === 'spin') {
      score += direction === 'leg' ? 0.1 : direction === 'straight' ? 0.05 : 0.01;
    }
    if (Math.abs(d.line) === 2 && direction === ideal) score += 0.05;
    if (loft) score += score > 0.05 ? 0.03 : -0.05; // lofting the wrong ball is reckless
    return { name: name, score: GCC.clamp(score, -0.3, 0.24) };
  };

  GCC.timingLabel = function (timing) {
    var a = Math.abs(timing);
    if (a <= 45) return 'Perfect timing!';
    if (a <= 100) return 'Good timing';
    if (a <= 175) return timing < 0 ? 'A bit early' : 'A bit late';
    return timing < 0 ? 'Way too early' : 'Way too late';
  };

  var COMMENTARY = {
    six:    ['Launched into the stands! Massive six!', 'That is huge — straight over the rope!', 'Clean as a whistle, six runs!'],
    four:   ['Crunched through the gap, four!', 'Beautiful timing, races to the boundary!', 'No chance for the fielder — four!'],
    runs:   ['Worked into the gap, they scamper through.', 'Placed nicely, good running.', 'Nudged away for runs.'],
    dot:    ['Beaten! No run.', 'Solid defence, dot ball.', 'Straight to the fielder, no run.'],
    bowled: ['BOWLED HIM! The stumps are shattered!', 'Cleaned up! What a delivery!'],
    caught: ['Skied it… and taken! Caught!', 'Straight down the fielder\'s throat!'],
    lbw:    ['Trapped in front — that\'s LBW!', 'Plumb! The finger goes up!'],
    wide:   ['Too wide, the umpire stretches his arms.', 'Wayward — called wide.'],
    noball: ['Overstepped! No-ball called.', 'Front foot over the line — no-ball!'],
    leave:  ['Left alone, through to the keeper.', 'Good leave, no shot offered.']
  };

  /* Compute the outcome of one ball.
     shot: null (no shot) or { direction:'off'|'straight'|'leg'|'defend'|'leave',
                               timing: ms relative to ideal contact (neg = early),
                               loft?:bool }
     opts: { freeHit:boolean }
     Returns { runs, wicket, dismissal, extra, legal, quality, banner,
               commentary, shotName, timingLabel, suitability } */
  GCC.computeOutcome = function (delivery, shot, opts) {
    opts = opts || {};
    var profile = GCC.deliveryProfile(delivery);
    var rng = Math.random;
    var out = {
      runs: 0, wicket: false, dismissal: null, extra: null, legal: true,
      quality: 0, banner: null, commentary: '',
      shotName: shot ? GCC.shotSuitability(delivery, shot.direction, shot.loft).name : 'No shot',
      timingLabel: shot && shot.direction !== 'leave' ? GCC.timingLabel(shot.timing || 0) : null,
      suitability: shot ? GCC.shotSuitability(delivery, shot.direction, shot.loft).score : 0,
      loft: !!(shot && shot.loft)
    };

    var isWideLine = Math.abs(delivery.line) === 2;

    /* --- No shot offered / deliberate leave --- */
    if (!shot || shot.direction === 'leave') {
      if (isWideLine) {
        out.extra = 'wide'; out.legal = false; out.runs = 1;
        out.banner = 'WIDE'; out.commentary = GCC.pick(COMMENTARY.wide);
        return finish(out, delivery, opts);
      }
      if (delivery.line === 0) {
        // Straight ball, no shot: usually fatal.
        var pOut = delivery.type === 'spin' ? 0.55 : 0.8;
        if (delivery.length === 'yorker') pOut = 0.9;
        if (rng() < pOut) {
          out.wicket = true;
          out.dismissal = delivery.type === 'spin' ? 'lbw' : 'bowled';
          out.banner = 'WICKET!';
          out.commentary = GCC.pick(COMMENTARY[out.dismissal]);
        } else {
          out.commentary = 'That whistled past the stumps! Lucky escape.';
        }
        return finish(out, delivery, opts);
      }
      out.commentary = GCC.pick(COMMENTARY.leave);
      return finish(out, delivery, opts);
    }

    /* --- Shot quality: timing + shot suitability - delivery difficulty --- */
    var timingWindow = delivery.type === 'spin' ? 215 : 175; // spin is slower, easier to time
    var timingScore = Math.exp(-Math.pow(shot.timing / timingWindow, 2)); // 1 = perfect
    // The slower ball deceives: swinging early at it is punished extra.
    if (delivery.slower && shot.timing < -70) timingScore *= 0.72;
    var matchup = out.suitability * 0.78;

    var quality = timingScore + matchup - profile.difficulty + GCC.rand(-0.045, 0.045);
    quality = GCC.clamp(quality, -0.2, 1.15);
    out.quality = quality;

    /* Wide ball swung at and missed badly */
    if (isWideLine && quality < 0.32) {
      out.extra = 'wide'; out.legal = false; out.runs = 1;
      out.banner = 'WIDE'; out.commentary = GCC.pick(COMMENTARY.wide);
      return finish(out, delivery, opts);
    }

    if (shot.direction === 'defend') {
      if (quality < 0.18 && delivery.line === 0 && rng() < 0.55) {
        out.wicket = true; out.dismissal = delivery.type === 'spin' ? 'lbw' : 'bowled';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY[out.dismissal]);
      } else if (quality > 0.72 && rng() < 0.5) {
        out.runs = 1; out.commentary = 'Soft hands, they steal a single.';
      } else {
        out.runs = 0; out.commentary = GCC.pick(COMMENTARY.dot);
      }
      return finish(out, delivery, opts);
    }

    /* Attacking shot. Lofting raises both the six chance and the
       caught-in-the-deep risk when the contact is not clean. */
    var r = rng();
    var loft = !!shot.loft;
    if (quality >= 0.99) {
      var canSix = delivery.length !== 'yorker' &&
        (loft || shot.direction === 'straight' || shot.direction === 'leg');
      var sixP = (delivery.length === 'full' || delivery.length === 'short' || delivery.type === 'spin') ? 0.7 : 0.42;
      if (loft) sixP = Math.min(0.92, sixP + 0.3);
      if (canSix && r < sixP) { out.runs = 6; out.banner = 'SIX!'; out.commentary = GCC.pick(COMMENTARY.six); }
      else { out.runs = 4; out.banner = 'FOUR!'; out.commentary = GCC.pick(COMMENTARY.four); }
    } else if (quality >= 0.88) {
      // Near-perfect timing launched straight or to leg can clear the rope.
      var launchP = loft ? 0.62 : 0.3;
      if (Math.abs(shot.timing) < 60 && (loft || shot.direction !== 'off') &&
          delivery.length !== 'yorker' && r < launchP) {
        out.runs = 6; out.banner = 'SIX!'; out.commentary = GCC.pick(COMMENTARY.six);
      } else if (loft && r < launchP + 0.1) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = 'Launched it… but not enough! Caught in the deep!';
      } else if (r < 0.72) { out.runs = 4; out.banner = 'FOUR!'; out.commentary = GCC.pick(COMMENTARY.four); }
      else if (r < 0.9) { out.runs = 2; out.commentary = GCC.pick(COMMENTARY.runs); }
      else { out.runs = 3; out.commentary = 'Chased down just inside the rope — three runs!'; }
    } else if (quality >= 0.68) {
      if (loft && r < 0.2) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = 'Skied the lofted shot — taken in the deep!';
      } else {
        out.runs = r < 0.45 ? 2 : 1;
        out.commentary = GCC.pick(COMMENTARY.runs);
      }
    } else if (quality >= 0.5) {
      if (loft && r < 0.3) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY.caught);
      } else {
        out.runs = r < 0.55 ? 1 : 0;
        out.commentary = out.runs ? GCC.pick(COMMENTARY.runs) : GCC.pick(COMMENTARY.dot);
      }
    } else if (quality >= 0.34) {
      if (r < (loft ? 0.34 : 0.16)) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY.caught);
      } else {
        out.runs = r < 0.4 ? 1 : 0;
        out.commentary = out.runs ? 'Mishit, but it falls safe. One run.' : GCC.pick(COMMENTARY.dot);
      }
    } else {
      // Poor contact: big wicket risk.
      var pWicket = quality < 0.12 ? 0.62 : 0.42;
      if (delivery.line === 0 && shot.direction !== 'straight') pWicket += 0.12;
      if (r < pWicket) {
        out.wicket = true;
        out.dismissal = (delivery.line === 0 && Math.abs(shot.timing) > 200) ? 'bowled' : 'caught';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY[out.dismissal]);
      } else {
        out.runs = 0;
        out.commentary = Math.abs(shot.timing) > 260
          ? (shot.timing < 0 ? 'Way too early — swing and a miss!' : 'Too late on that one!')
          : 'Beaten all ends up! Dot ball.';
      }
    }
    return finish(out, delivery, opts);
  };

  // No-ball + free-hit adjustments applied to every outcome.
  function finish(out, delivery, opts) {
    // Overstepping is likelier when the bowler's release was poor.
    var release = (typeof delivery.release === 'number') ? delivery.release : 0.72;
    var noBallChance = delivery.type === 'spin' ? 0.008
      : release < 0.35 ? 0.075 : release > 0.9 ? 0.014 : 0.03;
    if (!out.extra && Math.random() < noBallChance) {
      out.extra = 'noball';
      out.legal = false;
      out.runs += 1;
      out.wicket = false; out.dismissal = null;
      out.banner = 'NO BALL';
      out.commentary = GCC.pick(COMMENTARY.noball) + ' Free hit next ball!';
      out.freeHitNext = true;
      return out;
    }
    if (opts.freeHit && out.wicket) {
      out.wicket = false; out.dismissal = null;
      out.banner = null;
      out.commentary = 'That would have been out — but it\'s a free hit! No run.';
      out.runs = 0;
    }
    return out;
  }

  /* Apply an outcome to the state. Returns event flags for the UI. */
  GCC.applyOutcome = function (state, outcome) {
    var events = { inningsEnded: false, matchEnded: false, overEnded: false };
    state.ballSeq += 1;
    state.version += 1;
    state.runs += outcome.runs;
    if (outcome.wicket) state.wickets += 1;
    if (outcome.legal) state.balls += 1;
    state.freeHit = !!outcome.freeHitNext;
    state.lastOutcome = {
      runs: outcome.runs, wicket: outcome.wicket, dismissal: outcome.dismissal,
      extra: outcome.extra, commentary: outcome.commentary, banner: outcome.banner,
      shotName: outcome.shotName || null, timingLabel: outcome.timingLabel || null
    };

    var chip = outcome.extra === 'wide' ? 'wd'
      : outcome.extra === 'noball' ? 'nb'
      : outcome.wicket ? 'W'
      : String(outcome.runs);
    state.overBalls.push(chip);
    if (outcome.legal && state.balls % 6 === 0) {
      events.overEnded = true;
      // Chips stay visible until the next legal ball of the new over.
      state._clearChipsNextBall = true;
    } else if (state._clearChipsNextBall && outcome.legal) {
      state.overBalls = [chip];
      state._clearChipsNextBall = false;
    }

    var allOut = state.wickets >= state.wicketsLimit;
    var oversDone = state.balls >= state.oversLimit * 6;
    var targetReached = state.innings === 2 && state.target != null && state.runs >= state.target;

    if (allOut || oversDone || targetReached) {
      if (state.innings === 1) {
        state.firstInnings = { team: state.batting, runs: state.runs, wickets: state.wickets, balls: state.balls };
        state.target = state.runs + 1;
        state.phase = 'break';
        events.inningsEnded = true;
      } else {
        state.phase = 'result';
        state.result = computeResult(state);
        events.matchEnded = true;
      }
    }
    return events;
  };

  function computeResult(state) {
    var chasing = state.batting;
    var defending = GCC.bowlingIndex(state);
    var first = state.firstInnings;
    var batName = GCC.teamByCode(state.teamCodes[chasing]).name;
    var defName = GCC.teamByCode(state.teamCodes[defending]).name;
    if (state.runs >= state.target) {
      var wktsLeft = state.wicketsLimit - state.wickets;
      var ballsLeft = state.oversLimit * 6 - state.balls;
      return {
        winner: chasing,
        text: batName + ' win by ' + wktsLeft + (wktsLeft === 1 ? ' wicket' : ' wickets') +
              (ballsLeft > 0 ? ' (' + ballsLeft + (ballsLeft === 1 ? ' ball' : ' balls') + ' to spare)' : '') + '!'
      };
    }
    if (state.runs === first.runs) {
      return { winner: null, text: 'It\'s a tie! ' + first.runs + ' plays ' + state.runs + '. What a game!' };
    }
    var margin = first.runs - state.runs;
    return {
      winner: defending,
      text: defName + ' win by ' + margin + (margin === 1 ? ' run' : ' runs') + '!'
    };
  }

  GCC.startSecondInnings = function (state) {
    state.innings = 2;
    state.batting = GCC.bowlingIndex(state);
    state.runs = 0; state.wickets = 0; state.balls = 0;
    state.overBalls = []; state.freeHit = false; state._clearChipsNextBall = false;
    state.phase = 'playing';
    state.version += 1;
    return state;
  };

  /* ---------------- AI ---------------- */
  GCC.aiDelivery = function (state) {
    var diff = state.difficulty;
    var types = diff === 'hard'
      ? ['fast', 'fast', 'yorker', 'yorker', 'bouncer', 'spin']
      : diff === 'easy'
        ? ['fast', 'fast', 'fast', 'spin', 'spin', 'bouncer']
        : ['fast', 'fast', 'yorker', 'bouncer', 'spin', 'spin'];
    var type = GCC.pick(types);
    // Defending a small target late: bowl more yorkers.
    if (state.innings === 2 && GCC.runsNeeded(state) != null &&
        GCC.runsNeeded(state) <= 12 && GCC.ballsLeft(state) <= 6 && Math.random() < 0.45) {
      type = 'yorker';
    }
    var line = GCC.pick([-1, -1, 0, 0, 0, 1, 1, 2, -2]);
    if (diff === 'easy' && Math.random() < 0.3) line = GCC.pick([-2, 2, 1, -1]); // more hittable/wide
    var length = type === 'yorker' ? 'yorker'
      : type === 'bouncer' ? 'short'
      : type === 'spin' ? GCC.pick(['full', 'good', 'good'])
      : GCC.pick(['good', 'good', 'full', 'short']);
    // Release quality + the occasional slower ball, by difficulty.
    var relMean = diff === 'hard' ? 0.82 : diff === 'easy' ? 0.52 : 0.68;
    var release = GCC.clamp(GCC.gauss(relMean, 0.16), 0.08, 0.99);
    var slower = (type === 'fast' || type === 'yorker') &&
      Math.random() < (diff === 'hard' ? 0.2 : 0.12);
    return { line: line, length: length, type: type, release: release, slower: slower };
  };

  GCC.aiShot = function (state, delivery) {
    var diff = state.difficulty;
    var sigma = diff === 'hard' ? 88 : diff === 'easy' ? 185 : 128;
    var profile = GCC.deliveryProfile(delivery);
    sigma *= (1 + profile.difficulty * 1.15);
    // Chasing hard: swing bigger, time it worse.
    var aggression = 0.5;
    if (state.innings === 2 && state.target != null) {
      var needed = GCC.runsNeeded(state), left = Math.max(1, GCC.ballsLeft(state));
      var rrr = needed / (left / 6);
      aggression = GCC.clamp(rrr / 14, 0.25, 1);
      sigma *= (0.95 + aggression * 0.08);
    }
    // Sometimes just block / leave, especially early with wickets down.
    var defendP = state.wickets >= state.wicketsLimit - 1 ? 0.22 : 0.08;
    if (Math.random() < defendP) {
      return { direction: 'defend', timing: GCC.gauss(0, sigma * 0.8) };
    }
    if (Math.abs(delivery.line) === 2 && Math.random() < 0.45) {
      return { direction: 'leave', timing: 0 }; // leave the wide
    }
    var ideal = idealDirection(delivery.line);
    var direction = Math.random() < 0.72 ? ideal : GCC.pick(['off', 'straight', 'leg']);
    // Aggressive batsmen swing a touch early going for the big shot,
    // and loft when chasing hard or when the ball is in the slot.
    var mean = aggression > 0.75 ? -15 : 0;
    var loft = direction !== 'defend' && delivery.length !== 'yorker' &&
      Math.random() < (aggression > 0.7 ? 0.45 : aggression > 0.45 ? 0.18 : 0.06);
    return { direction: direction, timing: GCC.gauss(mean, sigma), loft: loft };
  };

  // Node test support (ignored in the browser).
  if (typeof module !== 'undefined' && module.exports) module.exports = GCC;
})(typeof window !== 'undefined' ? window : globalThis);
