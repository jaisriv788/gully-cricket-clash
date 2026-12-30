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

  /* ================= V5: variations, shot modes, formats =================
     All names/wording are original and generic. A delivery now carries
     variation + power (0..1, default 0.7) on top of the legacy
     type/slower fields, which normalizeDelivery maps across. */
  function variation(id, name, kind, speed, swing, spin, bounce, difficulty, desc) {
    return { id: id, name: name, kind: kind, speed: speed, swing: swing,
      spin: spin, bounce: bounce, difficulty: difficulty, desc: desc };
  }
  GCC.VARIATIONS = [
    variation('stock', 'Stock ball', 'pace', [132, 148], 0.25, 0, 0.5, 0.17,
      'Your regular pace delivery, hitting a hard length.'),
    variation('inswing', 'Inswing', 'pace', [130, 146], 0.85, 0, 0.45, 0.2,
      'Curves in towards the pads and stumps.'),
    variation('outswing', 'Outswing', 'pace', [131, 147], -0.85, 0, 0.45, 0.195,
      'Curves away, tempting the drive and the edge.'),
    variation('off-cutter', 'Off-cutter', 'pace', [118, 132], 0.3, 0.4, 0.45, 0.19,
      'Grips and cuts back in off the seam.'),
    variation('leg-cutter', 'Leg-cutter', 'pace', [118, 133], -0.3, -0.4, 0.45, 0.19,
      'Grips and slides away off the seam.'),
    variation('slower', 'Slower ball', 'pace', [112, 128], 0.15, 0.2, 0.4, 0.21,
      'Same action, much less pace — swings come too early.'),
    variation('yorker', 'Yorker', 'pace', [133, 149], 0.2, 0, 0.1, 0.24,
      'Full and fast at the toes, hard to get under.'),
    variation('bouncer', 'Bouncer', 'pace', [128, 142], 0.1, 0, 1, 0.22,
      'Short and climbing at head height.'),
    variation('off-spin', 'Off-spin', 'spin', [78, 90], 0, 0.85, 0.45, 0.12,
      'Turns in towards the right-hander.'),
    variation('leg-spin', 'Leg-spin', 'spin', [76, 89], 0, -0.95, 0.55, 0.15,
      'Big turn away, with extra bounce.'),
    variation('googly', 'Googly', 'spin', [77, 90], 0, 0.7, 0.5, 0.19,
      'Looks like leg-spin, turns the other way.')
  ];
  GCC.variationById = function (id) {
    for (var i = 0; i < GCC.VARIATIONS.length; i++) {
      if (GCC.VARIATIONS[i].id === id) return GCC.VARIATIONS[i];
    }
    return null;
  };
  // Base flight time (ms) per variation at power 0.7 / release 0.72.
  // Stock/yorker/bouncer/off-spin keep the v4 timings exactly.
  var VARIATION_DURATION = {
    stock: 1000, inswing: 1010, outswing: 1010, 'off-cutter': 1120,
    'leg-cutter': 1120, slower: 1300, yorker: 950, bouncer: 1100,
    'off-spin': 1420, 'leg-spin': 1380, googly: 1400
  };

  GCC.SHOT_MODES = [
    { id: 'defence', name: 'Defence', risk: 0.15, reward: 0.2,
      desc: 'Dead bat, soft hands. Very safe, few runs.' },
    { id: 'stroke', name: 'Stroke', risk: 0.5, reward: 0.6,
      desc: 'Normal ground strokes along the turf.' },
    { id: 'loft', name: 'Loft', risk: 0.85, reward: 1,
      desc: 'Hit over the top: more boundaries, more catches.' }
  ];
  GCC.shotModeById = function (id) {
    for (var i = 0; i < GCC.SHOT_MODES.length; i++) {
      if (GCC.SHOT_MODES[i].id === id) return GCC.SHOT_MODES[i];
    }
    return null;
  };

  GCC.FORMATS = [
    { id: '2', label: '2 overs', overs: 2, wickets: 3 },
    { id: '5', label: '5 overs', overs: 5, wickets: 5 },
    { id: '10', label: '10 overs', overs: 10, wickets: 8 },
    { id: '20', label: '20 overs', overs: 20, wickets: 10 }
  ];
  GCC.formatById = function (id) {
    for (var i = 0; i < GCC.FORMATS.length; i++) {
      if (GCC.FORMATS[i].id === String(id)) return GCC.FORMATS[i];
    }
    return null;
  };

  /* ---------------- V5: pitch report ---------------- */
  var PITCH_TYPES = {
    flat: { type: 'flat', label: 'Flat batting deck', weather: 'Clear and warm',
      parPerOver: 10.5, bounce: 0.45, spin: 0.25, swing: 0.2,
      desc: 'True bounce and nothing for the bowlers — runs should flow.' },
    green: { type: 'green', label: 'Green seamer', weather: 'Overcast with a breeze',
      parPerOver: 7.5, bounce: 0.65, spin: 0.2, swing: 0.9,
      desc: 'Grass and cloud: the ball will swing and seam early.' },
    dusty: { type: 'dusty', label: 'Dry, dusty turner', weather: 'Hot and dry',
      parPerOver: 8, bounce: 0.35, spin: 0.95, swing: 0.15,
      desc: 'Dry and cracked — spin will grip and turn sharply.' },
    hard: { type: 'hard', label: 'Hard, bouncy deck', weather: 'Bright sunshine',
      parPerOver: 9.5, bounce: 0.9, spin: 0.3, swing: 0.35,
      desc: 'Pace and carry: short balls climb, drives race away.' }
  };
  GCC.PITCH_TYPES = PITCH_TYPES;
  GCC.pitchByType = function (type) {
    var p = PITCH_TYPES[type] || PITCH_TYPES.flat;
    var out = {};
    for (var k in p) out[k] = p[k];
    return out;
  };
  GCC.generatePitch = function (rng, type) {
    if (type && PITCH_TYPES[type]) return GCC.pitchByType(type);
    var r = (typeof rng === 'function' ? rng : Math.random)();
    var picked = r < 0.34 ? 'flat' : r < 0.56 ? 'green' : r < 0.78 ? 'dusty' : 'hard';
    return GCC.pitchByType(picked);
  };

  /* ---------------- V5: generic fictional players ----------------
     Deterministic per team code: invented initial + surname combos,
     no real players. Roles run in batting order. */
  var INVENTED_SURNAMES = ['Varnock', 'Trellis', 'Marnow', 'Quillan', 'Haverly',
    'Zorwick', 'Pentlow', 'Ravenshaw', 'Kestrel', 'Dunmore', 'Aldervane',
    'Bramble', 'Corvath', 'Elmsford', 'Fenwick', 'Galloway', 'Hartmere',
    'Iverness', 'Jorvik', 'Kesterton', 'Larkspur', 'Millhaven', 'Norbrook',
    'Ostervale', 'Pemberton', 'Quarryman', 'Rookfield', 'Stonebridge',
    'Thornbury', 'Umberton', 'Valemont', 'Westbrook', 'Yarrowfield', 'Zelminster'];
  function seededRng(seedText) {
    var h = 2166136261;
    var s = String(seedText || 'GCC');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  GCC.generatePlayers = function (teamCode) {
    var rng = seededRng('players:' + (teamCode || 'IND'));
    var roles = ['Batter', 'Batter', 'Batter', 'Batter', 'All-rounder',
      'Wicketkeeper', 'All-rounder', 'Bowler', 'Bowler', 'Bowler', 'Bowler'];
    var used = {}, players = [];
    function rating(lo, hi) { return Math.round(lo + rng() * (hi - lo)); }
    for (var i = 0; i < 11; i++) {
      var surname, guard = 0;
      do {
        surname = INVENTED_SURNAMES[Math.floor(rng() * INVENTED_SURNAMES.length)];
      } while (used[surname] && ++guard < 40);
      used[surname] = true;
      var initial = String.fromCharCode(65 + Math.floor(rng() * 26));
      var role = roles[i], bat, bowl, style;
      if (role === 'Batter') {
        bat = rating(78, 92); bowl = rating(40, 58);
        style = rng() < 0.5 ? 'Medium' : (rng() < 0.5 ? 'Off-spin' : 'Leg-spin');
      } else if (role === 'Wicketkeeper') {
        bat = rating(72, 86); bowl = rating(40, 50); style = 'Medium';
      } else if (role === 'All-rounder') {
        bat = rating(68, 84); bowl = rating(66, 84);
        style = ['Fast', 'Medium', 'Off-spin', 'Leg-spin'][Math.floor(rng() * 4)];
      } else {
        bat = rating(55, 72); bowl = rating(76, 92);
        // A balanced attack: two pace, one spin, one mixed.
        style = i === 7 ? 'Fast' : i === 8 ? (rng() < 0.5 ? 'Fast' : 'Medium')
          : i === 9 ? (rng() < 0.5 ? 'Off-spin' : 'Leg-spin')
          : ['Fast', 'Medium', 'Off-spin', 'Leg-spin'][Math.floor(rng() * 4)];
      }
      players.push({
        name: initial + '. ' + surname, role: role, bat: bat, bowl: bowl,
        hand: rng() < 0.28 ? 'L' : 'R', style: style
      });
    }
    return players;
  };
  GCC.bestBowlerIdx = function (players) {
    var best = 0;
    for (var i = 1; i < (players || []).length; i++) {
      if (players[i].bowl > players[best].bowl) best = i;
    }
    return best;
  };

  /* ---------------- V5: scorecard + migration ---------------- */
  function emptyInningsCard(team) {
    return { team: team, batting: {}, bowling: {}, fow: [],
      extras: { wides: 0, noballs: 0, total: 0 } };
  }
  GCC.emptyInningsCard = emptyInningsCard;
  function battingEntry(card, idx) {
    if (!card.batting[idx]) {
      card.batting[idx] = { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: null };
    }
    return card.batting[idx];
  }
  function bowlingEntry(card, idx) {
    if (!card.bowling[idx]) card.bowling[idx] = { balls: 0, runs: 0, wickets: 0 };
    return card.bowling[idx];
  }
  function resetInningsPeople(state) {
    state.strikerIdx = 0;
    state.nonStrikerIdx = 1;
    state.nextBatterIdx = 2;
    state.lastBowlerIdx = null;
    var bowlingTeam = state.players ? state.players[GCC.bowlingIndex(state)] : null;
    state.bowlerIdx = bowlingTeam ? GCC.bestBowlerIdx(bowlingTeam) : 10;
  }
  /* Fill every V5 field a pre-V5 saved/online state may lack.
     Safe to call repeatedly; never overwrites live values. */
  GCC.ensureV5 = function (state) {
    if (!state || typeof state !== 'object') return state;
    if (!Array.isArray(state.teamCodes) || state.teamCodes.length < 2) {
      state.teamCodes = ['IND', 'AUS'];
    }
    if (typeof state.batting !== 'number') state.batting = 0;
    if (typeof state.innings !== 'number') state.innings = 1;
    if (!state.pitch || !state.pitch.type) {
      state.pitch = (typeof state.pitch === 'string')
        ? GCC.pitchByType(state.pitch) : GCC.generatePitch();
    }
    if (!Array.isArray(state.players) || state.players.length < 2 ||
        !Array.isArray(state.players[0]) || !Array.isArray(state.players[1])) {
      var existing = Array.isArray(state.players) ? state.players : [];
      state.players = [
        Array.isArray(existing[0]) && existing[0].length ? existing[0]
          : GCC.generatePlayers(state.teamCodes[0]),
        Array.isArray(existing[1]) && existing[1].length ? existing[1]
          : GCC.generatePlayers(state.teamCodes[1])
      ];
    }
    if (!Array.isArray(state.card) || state.card.length < 2) {
      var firstTeam = state.innings === 2 ? GCC.bowlingIndex(state) : state.batting;
      state.card = [emptyInningsCard(firstTeam), emptyInningsCard(1 - firstTeam)];
    }
    for (var c = 0; c < 2; c++) {
      var card = state.card[c];
      if (!card || typeof card !== 'object') card = state.card[c] = emptyInningsCard(c);
      if (typeof card.team !== 'number') card.team = c;
      if (!card.batting) card.batting = {};
      if (!card.bowling) card.bowling = {};
      if (!Array.isArray(card.fow)) card.fow = [];
      if (!card.extras || typeof card.extras !== 'object') {
        card.extras = { wides: 0, noballs: 0, total: 0 };
      }
      if (typeof card.extras.wides !== 'number') card.extras.wides = 0;
      if (typeof card.extras.noballs !== 'number') card.extras.noballs = 0;
      if (typeof card.extras.total !== 'number') {
        card.extras.total = card.extras.wides + card.extras.noballs;
      }
    }
    if (!state.toss || typeof state.toss !== 'object') {
      state.toss = { caller: 1, call: null, result: null, winner: null, choice: null };
    }
    if (typeof state.toss.caller !== 'number') state.toss.caller = 1;
    if (!('call' in state.toss)) state.toss.call = null;
    if (!('result' in state.toss)) state.toss.result = null;
    if (!('winner' in state.toss)) state.toss.winner = null;
    if (!('choice' in state.toss)) state.toss.choice = null;
    if (typeof state.strikerIdx !== 'number') state.strikerIdx = 0;
    if (typeof state.nonStrikerIdx !== 'number') {
      state.nonStrikerIdx = state.strikerIdx === 1 ? 0 : 1;
    }
    if (typeof state.nextBatterIdx !== 'number') {
      state.nextBatterIdx = Math.max(state.strikerIdx, state.nonStrikerIdx) + 1;
    }
    if (typeof state.bowlerIdx !== 'number') {
      state.bowlerIdx = GCC.bestBowlerIdx(state.players[GCC.bowlingIndex(state)]);
    }
    if (!('lastBowlerIdx' in state)) state.lastBowlerIdx = null;
    if (!Array.isArray(state.wagon) || state.wagon.length < 2) state.wagon = [[], []];
    if (!Array.isArray(state.pitchMap)) state.pitchMap = [];
    if (!Array.isArray(state.fieldByTeam)) state.fieldByTeam = ['balanced', 'balanced'];
    if (!state.fieldPreset) state.fieldPreset = state.fieldByTeam[GCC.bowlingIndex(state)] || 'balanced';
    if (!Array.isArray(state.overBalls)) state.overBalls = [];
    if (typeof state.ballSeq !== 'number') state.ballSeq = 0;
    if (typeof state.version !== 'number') state.version = 1;
    if (typeof state.runs !== 'number') state.runs = 0;
    if (typeof state.wickets !== 'number') state.wickets = 0;
    if (typeof state.balls !== 'number') state.balls = 0;
    if (!state.shotMode) state.shotMode = 'stroke';
    if (!state.variation) state.variation = 'stock';
    if (typeof state.deliveryPower !== 'number') state.deliveryPower = 0.7;
    return state;
  };

  /* ---------------- V5: toss ---------------- */
  GCC.applyToss = function (state, call, coin) {
    GCC.ensureV5(state);
    var normalisedCall = String(call || 'heads').toLowerCase() === 'tails' ? 'tails' : 'heads';
    var result = coin == null
      ? (Math.random() < 0.5 ? 'heads' : 'tails')
      : (String(coin).toLowerCase() === 'tails' ? 'tails' : 'heads');
    state.toss.call = normalisedCall;
    state.toss.result = result;
    state.toss.winner = result === normalisedCall
      ? state.toss.caller : 1 - state.toss.caller;
    state.toss.choice = null;
    state.version = (state.version || 1) + 1;
    return state.toss;
  };
  GCC.chooseToss = function (state, choice) {
    GCC.ensureV5(state);
    var picked = choice === 'bowl' ? 'bowl' : 'bat';
    var winner = typeof state.toss.winner === 'number' ? state.toss.winner : 0;
    state.toss.winner = winner;
    state.toss.choice = picked;
    state.batting = picked === 'bat' ? winner : 1 - winner;
    state.card = [emptyInningsCard(state.batting),
      emptyInningsCard(GCC.bowlingIndex(state))];
    resetInningsPeople(state);
    state.phase = 'pitch';
    state.version = (state.version || 1) + 1;
    return state;
  };
  GCC.aiTossChoice = function (state) {
    GCC.ensureV5(state);
    var pitch = state.pitch || {};
    if (pitch.type === 'green') return 'bowl'; // use the swing first
    if (pitch.type === 'flat' || pitch.type === 'hard') return 'bat';
    if (pitch.type === 'dusty') return 'bat'; // bat before it crumbles
    return (pitch.parPerOver || 8) >= 9 ? 'bat' : 'bowl';
  };

  /* Original generic commentary line, naming the shot/variation and
     the speed-gun reading when the outcome carries them. */
  GCC.commentaryFor = function (outcome, state) {
    outcome = outcome || {};
    var line = outcome.commentary || '';
    if (!line) {
      if (outcome.wicket) line = 'That is out! The fielding side celebrates.';
      else if (outcome.extra === 'wide') line = 'Too wide — an extra run.';
      else if (outcome.extra === 'noball') line = 'No-ball called, free hit to come.';
      else if (outcome.runs >= 6) line = 'Over the rope for six!';
      else if (outcome.runs === 4) line = 'Races away to the boundary for four!';
      else if (outcome.runs > 0) line = 'Worked away for ' + outcome.runs +
        (outcome.runs === 1 ? ' run.' : ' runs.');
      else line = 'No run off that one.';
    }
    var bits = [];
    var variation = outcome.variation ? GCC.variationById(outcome.variation) : null;
    if (variation) bits.push(variation.name);
    if (typeof outcome.speedKmh === 'number') bits.push(outcome.speedKmh + ' km/h');
    if (outcome.shotName && outcome.shotName !== 'No shot') bits.push(outcome.shotName);
    if (state && state.pitch && outcome.wicket && state.pitch.type === 'dusty' &&
        variation && variation.kind === 'spin') {
      line += ' The dusty surface did its work.';
    }
    return bits.length ? bits.join(', ') + ' — ' + line : line;
  };

  /* ---------------- Match state ----------------
     settings: { mode:'computer'|'local'|'online', teamCodes:[a,b],
                 labels:[labelA,labelB], overs, wickets, difficulty,
                 battingFirst:0|1, role:'host'|'guest'|null,
                 roomCode, peerId, myIndex:0|1|null,
                 toss?:bool, tossCaller?:0|1, pitch?:object|string,
                 players?:[teamA,teamB], format?:formatId } */
  GCC.createMatch = function (settings) {
    settings = settings || {};
    var format = settings.format ? GCC.formatById(settings.format) : null;
    var teamCodes = (settings.teamCodes || ['IND', 'AUS']).slice();
    var batting = typeof settings.battingFirst === 'number' ? settings.battingFirst : 0;
    var pitch = settings.pitch && typeof settings.pitch === 'object'
      ? settings.pitch
      : typeof settings.pitch === 'string' ? GCC.pitchByType(settings.pitch)
      : GCC.generatePitch(settings.rng);
    var players = Array.isArray(settings.players) && settings.players.length >= 2
      ? settings.players
      : [GCC.generatePlayers(teamCodes[0]), GCC.generatePlayers(teamCodes[1])];
    var state = {
      v: 1,
      mode: settings.mode,
      // toss | pitch | playing | break | result. Default stays
      // 'playing' for back-compat; the game passes toss:true.
      phase: settings.toss ? 'toss' : 'playing',
      teamCodes: teamCodes,
      labels: (settings.labels || teamCodes).slice(),
      format: format ? format.id : (settings.format || null),
      oversLimit: typeof settings.overs === 'number' ? settings.overs
        : format ? format.overs : 2,
      wicketsLimit: typeof settings.wickets === 'number' ? settings.wickets
        : format ? format.wickets : 3,
      difficulty: settings.difficulty || 'normal',
      role: settings.role || null,    // online only
      roomCode: settings.roomCode || null,
      peerId: settings.peerId || null,
      myIndex: (settings.myIndex === undefined ? null : settings.myIndex),
      innings: 1,
      batting: batting,               // index into teamCodes
      runs: 0, wickets: 0, balls: 0,  // current innings
      firstInnings: null,             // {team, runs, wickets, balls}
      target: null,
      freeHit: false,
      overBalls: [],                  // chips for the current over
      ballSeq: 0,                     // increments every delivery (sync / dedupe)
      version: 1,                     // increments every state change (online sync)
      lastOutcome: null,
      wagon: [[], []],                // per-team wagon-wheel entries (v4)
      pitchMap: [],                   // every delivery's aim point (v4)
      fieldByTeam: [settings.fieldPreset || 'balanced', settings.fieldPreset || 'balanced'],
      fieldPreset: settings.fieldPreset || 'balanced', // current bowling side's field
      creaseX: 0,                     // striker's crease position (synced online)
      result: null,                   // {winner:0|1|null, text}
      muted: !!settings.muted,
      // ---- V5 ----
      pitch: pitch,
      toss: {
        caller: typeof settings.tossCaller === 'number' ? settings.tossCaller : 1,
        call: null, result: null, winner: null, choice: null
      },
      players: players,
      card: [emptyInningsCard(batting), emptyInningsCard(1 - batting)],
      strikerIdx: 0, nonStrikerIdx: 1, nextBatterIdx: 2,
      bowlerIdx: 10, lastBowlerIdx: null,
      shotMode: 'stroke', variation: 'stock', deliveryPower: 0.7
    };
    resetInningsPeople(state);
    return state;
  };

  GCC.bowlingIndex = function (state) { return state.batting === 0 ? 1 : 0; };
  GCC.ballsLeft = function (state) { return state.oversLimit * 6 - state.balls; };
  GCC.runsNeeded = function (state) {
    return state.target == null ? null : Math.max(0, state.target - state.runs);
  };

  /* ---------------- Delivery profile ----------------
     delivery: { line:-2..2, length:'yorker'|'full'|'good'|'short',
                 type:'fast'|'yorker'|'bouncer'|'spin',
                 variation?:variationId, power?:0..1 (default 0.7),
                 slower?:bool, release?:0..1 (release-meter quality) }
     Power trades pace/difficulty against accuracy (the accuracy cost
     lands in applyReleaseDeviation's spray). */
  GCC.deliveryProfile = function (d) {
    d = GCC.normalizeDelivery ? GCC.normalizeDelivery(d) : d;
    var variation = GCC.variationById(d.variation) || GCC.VARIATIONS[0];
    var duration = VARIATION_DURATION[variation.id] || 1000;
    var difficulty = variation.difficulty;
    var power = (typeof d.power === 'number') ? GCC.clamp(d.power, 0, 1) : 0.7;
    duration -= Math.round((power - 0.7) * (variation.kind === 'spin' ? 70 : 150));
    difficulty += (power - 0.7) * (variation.kind === 'spin' ? 0.08 : 0.14);
    if (d.length === 'yorker') { duration -= 40; difficulty += 0.05; }
    if (d.length === 'short')  { duration += 60; difficulty += 0.03; }
    if (d.length === 'full')   { difficulty -= 0.03; }
    // Continuous placement: very full / very short and balls attacking
    // the stumps are harder; wide balls are harder to reach.
    if (typeof d.aimY === 'number') {
      difficulty += Math.abs(d.aimY - 0.5) * 0.04;
      duration += Math.round((d.aimY - 0.5) * 90);
    }
    if (typeof d.aimX === 'number') {
      difficulty += Math.abs(d.aimX) * 0.05;
      if (Math.abs(d.aimX) < 0.14) difficulty += 0.02; // at the stumps
    } else {
      difficulty += Math.abs(d.line) * 0.035;
    }
    // Legacy slower flag on a non-slower variation (e.g. slower spin):
    // arrives later than the batsman expects. The slower variation
    // already bakes this into its base duration/difficulty.
    if (d.slower && variation.id !== 'slower') { duration += 300; difficulty += 0.045; }
    // Release-meter quality: a perfect release is quicker and harder to
    // hit; a poor release is a loose ball the batsman can punish.
    var release = (typeof d.release === 'number') ? GCC.clamp(d.release, 0, 1) : 0.72;
    duration -= Math.round((release - 0.7) * 110);
    difficulty += (release - 0.72) * 0.24;
    return { duration: duration, difficulty: difficulty, release: release,
      variation: variation.id, power: power, kind: variation.kind,
      swing: variation.swing, spin: variation.spin, bounce: variation.bounce };
  };

  /* Believable speed-gun reading (km/h) for a delivery. The variation's
     speed range is the base; power and release quality move the reading
     within it (more power = quicker). A legacy slower flag on spin
     drops ~9 km/h. Clamped to the variation's range. */
  GCC.ballSpeedKmh = function (delivery) {
    var d = GCC.normalizeDelivery(delivery || {});
    var variation = GCC.variationById(d.variation) || GCC.VARIATIONS[0];
    var range = variation.speed;
    var release = (typeof d.release === 'number') ? GCC.clamp(d.release, 0, 1) : 0.72;
    var power = (typeof d.power === 'number') ? GCC.clamp(d.power, 0, 1) : 0.7;
    var frac = 0.5 + (power - 0.7) * 0.9 + (release - 0.72) * 0.35 +
      GCC.rand(-0.32, 0.32);
    var speed = range[0] + GCC.clamp(frac, 0, 1) * (range[1] - range[0]);
    var drop = (d.slower && variation.id !== 'slower' && variation.kind === 'spin') ? 9 : 0;
    speed = GCC.clamp(speed - drop, range[0] - drop, range[1] - drop);
    return Math.round(speed);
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
  /* Suitability of a named shot combo for this delivery, crease
     position and field. Accepts a legacy direction string or a shot
     object {shotId|foot+dir, loft, creaseX}. opts: {field, creaseX}. */
  GCC.shotSuitability = function (delivery, shotInput, loft, opts) {
    opts = opts || {};
    var d = GCC.normalizeDelivery(delivery || {});
    var shot = typeof shotInput === 'string'
      ? GCC.normalizeShot({ direction: shotInput, loft: loft }, d)
      : GCC.normalizeShot(Object.assign({}, shotInput,
          // An explicit shot mode wins over the legacy loft argument.
          (shotInput && shotInput.mode) ? {}
            : { loft: loft != null ? loft : shotInput && shotInput.loft }), d);
    if (!shot) return { name: 'No shot', score: 0 };
    var creaseX = GCC.clamp(
      typeof opts.creaseX === 'number' ? opts.creaseX : (shot.creaseX || 0),
      GCC.CREASE_MIN, GCC.CREASE_MAX);
    if (shot.id === 'leave') return { name: 'Leave', score: 0, shotId: 'leave', sector: 180, mode: shot.mode };
    var score = 0;
    if (shot.id === 'defend' || shot.mode === 'defence') {
      score = 0.05;
      if (d.length === 'yorker') score += 0.1;
      if (d.type === 'spin') score += 0.04;
      if (d.type === 'bouncer') score -= 0.03;
      if (Math.abs(d.aimX) < 0.15) score += 0.04; // straight ball, dead bat
    } else {
      // Length match: the heart of shot selection.
      var lengths = shot.lengths || [];
      if (lengths.indexOf(d.length) >= 0) score += 0.15;
      else if ((d.length === 'good' && lengths.indexOf('full') >= 0) ||
               (d.length === 'full' && lengths.indexOf('good') >= 0) ||
               (d.length === 'good' && lengths.indexOf('short') >= 0)) score += 0.02;
      else score -= 0.2; // v4: wrong length edges/misses more often
      // Line match.
      var ballSide = d.aimX < -0.14 ? 'off' : d.aimX > 0.14 ? 'leg' : 'straight';
      if (shot.line === 'any') score += 0.01;
      else if (shot.line === ballSide) score += 0.09;
      else if (shot.line === 'straight' || ballSide === 'straight') score -= 0.045;
      else score -= 0.19; // hitting across the line to the wrong side
      // Delivery-type matchups.
      if (d.type === 'spin') {
        if (shot.id === 'sweep' || shot.id === 'reverse-sweep') score += 0.1;
        else if (shot.id === 'cut' || shot.id === 'pull' || shot.id === 'hook') score -= 0.1;
        else if (shot.foot === 'front') score += 0.04;
      }
      if (d.type === 'bouncer') {
        if (shot.id === 'hook' || shot.id === 'pull') score += 0.08;
        else if (shot.foot === 'front') score -= 0.17; // wrong footwork vs the short ball
      }
      if (d.type === 'yorker' || d.length === 'yorker') {
        score += shot.id === 'dig-out' ? 0.08 : shot.id === 'flick' ? -0.06 : -0.15;
      }
      score -= shot.risk || 0;
      // Crease position: across to off opens the leg side but cramps
      // off-side shots and exposes the stumps; backing away to leg
      // opens the off side but makes leg balls harder to reach.
      var legShot = shot.sector > 24, offShot = shot.sector < -24;
      if (creaseX < -0.2) {
        if (legShot) score += Math.min(0.1, -creaseX * 0.14);
        if (offShot) score -= Math.min(0.07, -creaseX * 0.09);
        if (Math.abs(d.aimX) < 0.18) score -= 0.06; // stumps exposed
      } else if (creaseX > 0.2) {
        if (offShot) score += Math.min(0.1, creaseX * 0.14);
        if (legShot) score -= Math.min(0.08, creaseX * 0.11);
      }
      if (shot.loft) score += score > 0.08 ? 0.03 : -0.06;
    }
    var field = GCC.fieldEffect(opts.field || d.field || 'balanced', shot.sector, !!shot.loft);
    return {
      name: shot.name, score: GCC.clamp(score, -0.42, 0.3),
      shotId: shot.id, sector: shot.sector, field: field, creaseX: creaseX,
      mode: shot.mode
    };
  };

  // V4 stricter timing: Perfect is a genuinely middled ball now.
  GCC.timingLabel = function (timing) {
    var a = Math.abs(timing);
    if (a <= 32) return 'Perfect timing!';
    if (a <= 72) return 'Good timing';
    if (a <= 125) return timing < 0 ? 'A bit early' : 'A bit late';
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
    leave:  ['Left alone, through to the keeper.', 'Good leave, no shot offered.'],
    runout: ['RUN OUT! Direct hit — he was nowhere near home!',
             'They pushed for the extra and paid for it — run out!',
             'Brilliant throw! Run out by a mile!',
             'Hesitation in the middle… and he\'s run out!']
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
    delivery = GCC.normalizeDelivery(delivery);
    var profile = GCC.deliveryProfile(delivery);
    var rng = Math.random;
    var nshot = shot ? GCC.normalizeShot(shot, delivery) : null;
    var creaseX = GCC.clamp(
      typeof opts.creaseX === 'number' ? opts.creaseX : (nshot ? nshot.creaseX || 0 : 0),
      GCC.CREASE_MIN, GCC.CREASE_MAX);
    var suit = nshot
      ? GCC.shotSuitability(delivery, nshot, nshot.loft, { field: opts.field || delivery.field, creaseX: creaseX })
      : null;
    /* V5 context: pitch + player ratings. Sources, in order: explicit
       opts, the match state in opts.state, fields the AI stamps on the
       delivery/shot. All optional — absent means neutral. */
    var pitch = opts.pitch || delivery.pitch ||
      (opts.state && opts.state.pitch) || null;
    if (typeof pitch === 'string') pitch = GCC.pitchByType(pitch);
    var variation = GCC.variationById(delivery.variation) || GCC.VARIATIONS[0];
    var batRating = typeof opts.batRating === 'number' ? opts.batRating
      : nshot && typeof nshot.batRating === 'number' ? nshot.batRating
      : opts.striker && typeof opts.striker.bat === 'number' ? opts.striker.bat
      : null;
    var bowlRating = typeof opts.bowlRating === 'number' ? opts.bowlRating
      : typeof delivery.bowlRating === 'number' ? delivery.bowlRating
      : opts.bowler && typeof opts.bowler.bowl === 'number' ? opts.bowler.bowl
      : null;
    if (opts.state && opts.state.players) {
      var st = opts.state;
      if (batRating == null && st.players[st.batting] &&
          st.players[st.batting][st.strikerIdx]) {
        batRating = st.players[st.batting][st.strikerIdx].bat;
      }
      if (bowlRating == null && st.players[GCC.bowlingIndex(st)] &&
          st.players[GCC.bowlingIndex(st)][st.bowlerIdx]) {
        bowlRating = st.players[GCC.bowlingIndex(st)][st.bowlerIdx].bowl;
      }
    }
    // Pitch effect on shot quality (positive helps the batter).
    var pitchAdj = 0;
    if (pitch) {
      if (pitch.type === 'flat') pitchAdj += 0.035;
      else if (pitch.type === 'green') {
        pitchAdj -= variation.kind === 'pace'
          ? 0.02 + 0.04 * Math.abs(variation.swing) : 0.01;
      } else if (pitch.type === 'dusty') {
        pitchAdj -= variation.kind === 'spin'
          ? 0.025 + 0.04 * Math.abs(variation.spin) : -0.01;
      } else if (pitch.type === 'hard') {
        pitchAdj += (delivery.length === 'short' || variation.id === 'bouncer')
          ? -0.04 : delivery.length === 'full' ? 0.015 : 0.01;
      }
    }
    var ratingAdj = 0;
    if (batRating != null) ratingAdj += (batRating - 72) * 0.0012;
    if (bowlRating != null) ratingAdj -= (bowlRating - 72) * 0.0012;
    ratingAdj = GCC.clamp(ratingAdj, -0.04, 0.04);
    var out = {
      runs: 0, wicket: false, dismissal: null, extra: null, legal: true,
      quality: 0, banner: null, commentary: '',
      shotName: nshot ? suit.name : 'No shot',
      shotId: nshot ? nshot.id : null,
      shotFoot: nshot ? nshot.foot : null,
      shotDir: nshot ? nshot.dir : null,
      sector: nshot ? nshot.sector : null,
      creaseX: creaseX,
      fieldPreset: opts.field || delivery.field || 'balanced',
      timingLabel: nshot && nshot.id !== 'leave' ? GCC.timingLabel(nshot.timing || 0) : null,
      suitability: suit ? suit.score : 0,
      loft: !!(nshot && nshot.loft),
      mode: nshot ? nshot.mode : null,
      shotMode: nshot ? nshot.mode : null,
      power: nshot ? nshot.power : 0,
      variation: delivery.variation,
      variationName: variation.name,
      deliveryPower: delivery.power,
      pitchType: pitch ? pitch.type : null,
      speedKmh: GCC.ballSpeedKmh(delivery),
      deliveryAim: { aimX: delivery.aimX, aimY: delivery.aimY, type: delivery.type }
    };
    shot = nshot;

    var isWideLine = GCC.isWideAim(delivery.aimX);

    /* --- No shot offered / deliberate leave --- */
    if (!shot || shot.id === 'leave') {
      if (isWideLine) {
        out.extra = 'wide'; out.legal = false; out.runs = 1;
        out.banner = 'WIDE'; out.commentary = GCC.pick(COMMENTARY.wide);
        return finish(out, delivery, opts);
      }
      if (GCC.hittingStumps(delivery.aimX, delivery.aimY)) {
        // Straight ball, no shot: usually fatal.
        var pOut = delivery.type === 'spin' ? 0.55 : 0.8;
        if (delivery.length === 'yorker') pOut = 0.9;
        pOut = GCC.clamp(pOut - pitchAdj - ratingAdj, 0.05, 0.97);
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

    /* --- Shot quality: timing + shot suitability - delivery difficulty ---
       V4 narrower windows: the same timing error costs more quality. */
    var timingWindow = delivery.type === 'spin' ? 165 : 132; // spin is slower, easier to time
    var timingScore = Math.exp(-Math.pow(shot.timing / timingWindow, 2)); // 1 = perfect
    // The slower ball deceives: swinging early at it is punished extra.
    if (delivery.slower && shot.timing < -70) timingScore *= 0.72;
    var matchup = out.suitability * 0.64;

    var fieldBonus = suit && suit.field ? suit.field.bonus : 0;
    var quality = timingScore + matchup - profile.difficulty + fieldBonus * 0.55 +
      pitchAdj + ratingAdj + GCC.rand(-0.045, 0.045);
    quality = GCC.clamp(quality, -0.2, 1.15);
    out.quality = quality;

    /* Wide ball swung at and missed badly */
    if (isWideLine && quality < 0.32) {
      out.extra = 'wide'; out.legal = false; out.runs = 1;
      out.banner = 'WIDE'; out.commentary = GCC.pick(COMMENTARY.wide);
      return finish(out, delivery, opts);
    }

    if (shot.id === 'defend' || shot.mode === 'defence') {
      // Defence mode: dead bat. Very safe, almost never scores big —
      // only a truly poor contact at the stumps gets you out.
      if (quality < 0.12 && GCC.hittingStumps(delivery.aimX, delivery.aimY) && rng() < 0.4) {
        out.wicket = true; out.dismissal = delivery.type === 'spin' ? 'lbw' : 'bowled';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY[out.dismissal]);
      } else if (quality > 0.78 && rng() < 0.4) {
        out.runs = 1; out.commentary = 'Soft hands, they steal a single.';
      } else {
        out.runs = 0; out.commentary = GCC.pick(COMMENTARY.dot);
      }
      return finish(out, delivery, opts);
    }

    /* Attacking shot. Lofting raises both the six chance and the
       caught-in-the-deep risk when the contact is not clean.
       Shot power (v4, 0..1, default 0.55 = neutral): swinging hard
       turns good contact into boundaries/sixes but makes poor
       contact likelier to carry to a fielder; soft hands place the
       ball for 1s and 2s with fewer boundaries and fewer catches. */
    var r = rng();
    var loft = !!shot.loft;
    var catchBoost = suit && suit.field ? suit.field.catchRisk : 0;
    var power = out.power;
    var powerDelta = power - 0.55;
    var smashRisk = Math.max(0, power - 0.7) * 0.4;   // extra catch risk, poor contact
    var placed = Math.max(0, 0.45 - power);           // soft-hands placement
    if (quality >= 0.99) {
      var canSix = delivery.length !== 'yorker' &&
        (loft || shot.direction === 'straight' || shot.direction === 'leg');
      var sixP = (delivery.length === 'full' || delivery.length === 'short' || delivery.type === 'spin') ? 0.7 : 0.42;
      if (loft) sixP = Math.min(0.92, sixP + 0.3);
      sixP = GCC.clamp(sixP + powerDelta * 0.45, 0, 0.95);
      if (power < 0.35) sixP *= 0.25; // timed, not muscled — rarely clears the rope
      if (canSix && r < sixP) { out.runs = 6; out.banner = 'SIX!'; out.commentary = GCC.pick(COMMENTARY.six); }
      else if (power < 0.4 && rng() < 0.45) {
        out.runs = rng() < 0.5 ? 3 : 2;
        out.commentary = 'Placed into the gap, chased down inside the rope.';
      }
      else { out.runs = 4; out.banner = 'FOUR!'; out.commentary = GCC.pick(COMMENTARY.four); }
    } else if (quality >= 0.88) {
      // Near-perfect timing launched straight or to leg can clear the rope.
      var launchP = GCC.clamp((loft ? 0.62 : 0.3) + powerDelta * 0.5, 0.05, 0.9);
      if (Math.abs(shot.timing) < 60 && (loft || shot.direction !== 'off') &&
          delivery.length !== 'yorker' && r < launchP) {
        out.runs = 6; out.banner = 'SIX!'; out.commentary = GCC.pick(COMMENTARY.six);
      } else if (loft && r < launchP + 0.1 + catchBoost + smashRisk * 0.5) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = 'Launched it… but not enough! Caught in the deep!';
      } else if (r < 0.72 + powerDelta * 0.3) { out.runs = 4; out.banner = 'FOUR!'; out.commentary = GCC.pick(COMMENTARY.four); }
      else if (r < 0.9) { out.runs = 2; out.commentary = GCC.pick(COMMENTARY.runs); }
      else { out.runs = 3; out.commentary = 'Chased down just inside the rope — three runs!'; }
    } else if (quality >= 0.68) {
      if (loft && r < 0.2 + catchBoost + smashRisk) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = 'Skied the lofted shot — taken in the deep!';
      } else if (rng() < Math.max(0, power - 0.72) * 0.55) {
        // Muscled through the infield: good contact + big swing = four.
        out.runs = 4; out.banner = 'FOUR!'; out.commentary = GCC.pick(COMMENTARY.four);
      } else {
        out.runs = r < 0.45 + powerDelta * 0.25 ? 2 : 1;
        out.commentary = GCC.pick(COMMENTARY.runs);
      }
    } else if (quality >= 0.5) {
      if (loft && r < 0.3 + catchBoost + smashRisk - placed * 0.15) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY.caught);
      } else {
        out.runs = r < 0.55 + placed * 0.35 - Math.max(0, power - 0.75) * 0.2 ? 1 : 0;
        out.commentary = out.runs ? GCC.pick(COMMENTARY.runs) : GCC.pick(COMMENTARY.dot);
      }
    } else if (quality >= 0.34) {
      if (r < (loft ? 0.34 : 0.16) + catchBoost + smashRisk - placed * 0.12) {
        out.wicket = true; out.dismissal = 'caught';
        out.banner = 'WICKET!'; out.commentary = GCC.pick(COMMENTARY.caught);
      } else {
        out.runs = r < 0.4 + placed * 0.3 ? 1 : 0;
        out.commentary = out.runs ? 'Mishit, but it falls safe. One run.' : GCC.pick(COMMENTARY.dot);
      }
    } else {
      // Poor contact: big wicket risk, worse if swinging hard.
      var pWicket = (quality < 0.12 ? 0.62 : 0.42) + smashRisk - placed * 0.1;
      if (GCC.hittingStumps(delivery.aimX, delivery.aimY) && shot.direction !== 'straight') pWicket += 0.12;
      if (creaseX < -0.3 && Math.abs(delivery.aimX) < 0.22) pWicket += 0.14; // moved across, stumps exposed
      if (shot.id === 'reverse-sweep') pWicket += 0.12;
      if (r < pWicket) {
        out.wicket = true;
        out.dismissal = (GCC.hittingStumps(delivery.aimX, delivery.aimY) && Math.abs(shot.timing) > 200)
          ? (delivery.type === 'spin' && creaseX < -0.2 ? 'lbw' : 'bowled') : 'caught';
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

  /* ================= V4: manual running + fielding control =================
     computeOutcome gives the "natural" result of the shot. Before it is
     applied, the batting side may push for one extra run and the
     fielding side gets a fielding/throw mini-challenge. The UI calls
     interactiveInfo to decide what to prompt, collects the inputs,
     then resolveInteractive produces the FINAL outcome to apply.
     Sixes, wickets and extras can never be changed by either side. */
  GCC.interactiveInfo = function (outcome) {
    var info = { canRun: false, canField: false, safeRuns: 0, maxRuns: 0, reason: '' };
    if (!outcome) { info.reason = 'No ball to resolve.'; return info; }
    info.safeRuns = outcome.runs;
    info.maxRuns = outcome.runs;
    if (outcome.wicket) { info.reason = 'Wicket — nothing to run for.'; return info; }
    if (outcome.extra) { info.reason = 'Extra called — no running or fielding play.'; return info; }
    if (outcome.runs >= 6) { info.reason = 'Six — over the rope, no fielding chance.'; return info; }
    // A fielder can cut runs off / save the boundary on 1..4.
    info.canField = outcome.runs >= 1;
    if (outcome.runs >= 4) { info.reason = 'Boundary — a great stop can save it.'; return info; }
    if (outcome.runs === 3) { info.reason = 'Three already — no fourth on offer.'; return info; }
    // Runs 0..2: one extra is on if the contact was decent (placed in
    // a gap / dropped short of the fielder), not off a beaten bat.
    if ((outcome.quality || 0) >= 0.34) {
      info.canRun = true;
      info.maxRuns = outcome.runs + 1;
      info.reason = outcome.runs === 0 ? 'Quick single on!' : 'Extra run on — push for it?';
    } else {
      info.reason = 'Straight to the fielder — no run there.';
    }
    return info;
  };

  // Chance the extra run is completed, given the runs already banked.
  function runSuccessP(outcome, bankedRuns, fieldingQuality, throwQuality) {
    var p = 0.62 + ((outcome.quality || 0) - 0.5) * 0.35 - bankedRuns * 0.07;
    // Sector gap: hit into a big gap and the throw has further to come.
    if (typeof outcome.sector === 'number') {
      var gap = GCC.fieldEffect(outcome.fieldPreset || 'balanced', outcome.sector, !!outcome.loft).gap;
      if (gap > 29) p += 0.08;
      else if (gap < 15) p -= 0.08;
    }
    p -= (fieldingQuality - 0.5) * 0.28;
    p -= (throwQuality - 0.5) * 0.32;
    return GCC.clamp(p, 0.18, 0.92);
  }

  /* Resolve fielding + running into a NEW final outcome (input is not
     mutated). input: { attemptRun:bool, fieldingQuality:0..1,
     throwQuality:0..1 } — qualities default to a neutral 0.5. */
  GCC.resolveInteractive = function (outcome, input) {
    input = input || {};
    var out = {};
    for (var k in outcome) out[k] = outcome[k];
    if (outcome.deliveryAim) {
      out.deliveryAim = { aimX: outcome.deliveryAim.aimX,
        aimY: outcome.deliveryAim.aimY, type: outcome.deliveryAim.type };
    }
    var fq = GCC.clamp(typeof input.fieldingQuality === 'number' ? input.fieldingQuality : 0.5, 0, 1);
    var tq = GCC.clamp(typeof input.throwQuality === 'number' ? input.throwQuality : 0.5, 0, 1);
    out.interactiveResolved = true;
    out.runAttempt = false;
    out.fieldingQuality = fq;
    out.throwQuality = tq;

    var info = GCC.interactiveInfo(outcome);
    if (!info.canRun && !info.canField) return out; // six / wicket / extra / dead ball

    /* --- Fielding first: it decides how many runs are banked. --- */
    if (info.canField) {
      if (out.runs >= 4) {
        // Boundary save: only excellent fielding gets there.
        if (fq >= 0.85 && Math.random() < 0.35 + (fq - 0.85) * 2) {
          out.runs = (fq >= 0.95 && Math.random() < 0.5) ? 2 : 3;
          out.banner = 'SAVED!';
          out.fieldingSave = true;
          out.commentary = 'Incredible stop on the rope — boundary saved, ' +
            out.runs + (out.runs === 1 ? ' run!' : ' runs!');
        }
      } else if (fq >= 0.65) {
        // Good fielding occasionally cuts a run off.
        var cutP = fq >= 0.85 ? 0.3 + (fq - 0.85) * 1.3 : (fq - 0.65) * 0.55;
        if (Math.random() < cutP) {
          out.runs -= 1;
          out.fieldingSave = true;
          out.commentary = out.runs === 0
            ? 'Brilliant fielding — cuts off the single!'
            : 'Sharp fielding keeps them to ' + out.runs + '.';
        }
      } else if (fq < 0.3 && Math.random() < (0.3 - fq) * 0.9) {
        // Misfield: the ball squirts away for an extra run.
        out.runs = Math.min(4, out.runs + 1);
        out.misfield = true;
        if (out.runs >= 4) out.banner = 'FOUR!';
        out.commentary = 'Misfield! It squirts away and they take an extra run.';
      }
    }

    /* --- Then the running call, from the runs now banked. --- */
    if (input.attemptRun && info.canRun && out.runs < 3) {
      out.runAttempt = true;
      var banked = out.runs; // completed before the extra attempt
      if (Math.random() < runSuccessP(out, banked, fq, tq)) {
        out.runs = Math.min(3, banked + 1);
        out.commentary = banked === 0
          ? 'Quick single — they scamper through!'
          : 'They push for the extra and make it! Great running.';
      } else {
        out.wicket = true;
        out.dismissal = 'runout';
        out.banner = 'RUN OUT!';
        out.runs = banked;
        out.commentary = GCC.pick(COMMENTARY.runout);
      }
    }
    return out;
  };

  /* Should the AI push for the extra run? Weighs the completion
     chance against wickets in hand, balls left and chase pressure. */
  GCC.aiRunDecision = function (state, outcome) {
    var info = GCC.interactiveInfo(outcome);
    if (!info.canRun) return false;
    var p = runSuccessP(outcome, outcome.runs, 0.55, 0.55);
    var ballsLeft = GCC.ballsLeft(state);
    var lastWicket = state.wickets >= state.wicketsLimit - 1;
    if (state.innings === 2 && state.target != null) {
      var need = GCC.runsNeeded(state);
      if (need <= outcome.runs) return false;      // already home
      if (need === outcome.runs + 1) return p > 0.35; // winning run: go
      var rrr = need / Math.max(1, ballsLeft / 6);
      var chaseBar = rrr > 12 ? 0.45 : rrr > 9 ? 0.52 : 0.6;
      return p >= chaseBar + (lastWicket ? 0.08 : 0);
    }
    var bar = lastWicket ? 0.72 : ballsLeft <= 6 ? 0.52 : ballsLeft <= 12 ? 0.57 : 0.62;
    return p >= bar;
  };

  /* AI fielding mini-challenge quality by difficulty (0..1). The UI
     can call this for both the stop and the throw. */
  GCC.aiFieldingQuality = function (state) {
    var diff = state && state.difficulty;
    var mean = diff === 'hard' ? 0.72 : diff === 'easy' ? 0.42 : 0.58;
    var sigma = diff === 'hard' ? 0.13 : diff === 'easy' ? 0.16 : 0.15;
    return GCC.clamp(GCC.gauss(mean, sigma), 0.05, 0.97);
  };

  /* Apply an outcome to the state. Returns event flags for the UI. */
  GCC.applyOutcome = function (state, outcome) {
    GCC.ensureV5(state);
    var events = { inningsEnded: false, matchEnded: false, overEnded: false };
    var strikerBefore = state.strikerIdx;
    var bowlerBefore = state.bowlerIdx;
    state.ballSeq += 1;
    state.version += 1;
    state.runs += outcome.runs;
    if (outcome.wicket) state.wickets += 1;
    if (outcome.legal) state.balls += 1;
    state.freeHit = !!outcome.freeHitNext;
    state.lastOutcome = {
      runs: outcome.runs, wicket: outcome.wicket, dismissal: outcome.dismissal,
      extra: outcome.extra, commentary: outcome.commentary, banner: outcome.banner,
      shotName: outcome.shotName || null, timingLabel: outcome.timingLabel || null,
      shotId: outcome.shotId || null, sector: outcome.sector,
      fieldPreset: outcome.fieldPreset || state.fieldPreset || 'balanced',
      speedKmh: (typeof outcome.speedKmh === 'number') ? outcome.speedKmh : null,
      power: (typeof outcome.power === 'number') ? outcome.power : null,
      quality: (typeof outcome.quality === 'number') ? outcome.quality : null,
      loft: !!outcome.loft,
      mode: outcome.mode || outcome.shotMode || null,
      variation: outcome.variation || null,
      deliveryPower: (typeof outcome.deliveryPower === 'number') ? outcome.deliveryPower : null,
      strikerIdx: strikerBefore, bowlerIdx: bowlerBefore,
      deliveryAim: outcome.deliveryAim || null,
      interactiveResolved: !!outcome.interactiveResolved,
      runAttempt: !!outcome.runAttempt,
      fieldingQuality: (typeof outcome.fieldingQuality === 'number') ? outcome.fieldingQuality : null
    };

    /* V4 wagon wheel + pitch map. Guard states saved by older
       versions (or online peers) that lack these arrays. */
    if (!Array.isArray(state.wagon) || state.wagon.length < 2) state.wagon = [[], []];
    if (!Array.isArray(state.wagon[state.batting])) state.wagon[state.batting] = [];
    if (!Array.isArray(state.pitchMap)) state.pitchMap = [];
    if (outcome.sector != null) {
      var wagonList = state.wagon[state.batting];
      wagonList.push({
        innings: state.innings, sector: outcome.sector, runs: outcome.runs,
        shotId: outcome.shotId || null, wicket: !!outcome.wicket,
        extra: outcome.extra || null, mode: outcome.mode || null,
        strikerIdx: strikerBefore
      });
      if (wagonList.length > 200) wagonList.splice(0, wagonList.length - 200);
    }
    if (outcome.deliveryAim &&
        typeof outcome.deliveryAim.aimX === 'number' &&
        typeof outcome.deliveryAim.aimY === 'number') {
      state.pitchMap.push({
        innings: state.innings,
        aimX: outcome.deliveryAim.aimX, aimY: outcome.deliveryAim.aimY,
        type: outcome.deliveryAim.type || 'fast',
        variation: outcome.variation || null,
        runs: outcome.runs, wicket: !!outcome.wicket
      });
      if (state.pitchMap.length > 200) {
        state.pitchMap.splice(0, state.pitchMap.length - 200);
      }
    }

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
    var inningsOver = allOut || oversDone || targetReached;

    /* ---- V5 scorecard ---- */
    var card = state.card[state.innings - 1] || state.card[0];
    card.team = state.batting;
    var batEntry = battingEntry(card, strikerBefore);
    var bowlEntry = bowlingEntry(card, bowlerBefore);
    // Runs off the bat: a wide's runs are all extras; a no-ball's
    // penalty run is an extra, the rest belong to the striker.
    var batRuns = outcome.extra === 'wide' ? 0
      : outcome.extra === 'noball' ? Math.max(0, outcome.runs - 1)
      : outcome.runs;
    var completedRuns = outcome.extra ? Math.max(0, outcome.runs - 1) : outcome.runs;
    if (outcome.extra !== 'wide') batEntry.balls += 1; // no-ball still faced
    batEntry.runs += batRuns;
    if (batRuns === 4) batEntry.fours += 1;
    if (batRuns === 6) batEntry.sixes += 1;
    if (outcome.legal) bowlEntry.balls += 1;
    bowlEntry.runs += outcome.runs;
    if (outcome.extra === 'wide') { card.extras.wides += 1; card.extras.total += outcome.runs; }
    if (outcome.extra === 'noball') { card.extras.noballs += 1; card.extras.total += 1; }
    if (outcome.wicket) {
      batEntry.out = true;
      batEntry.how = outcome.dismissal || 'out';
      if (outcome.dismissal !== 'runout') bowlEntry.wickets += 1;
      card.fow.push({
        score: state.runs, wkt: state.wickets,
        player: strikerBefore, over: GCC.oversText(state.balls)
      });
      if (!allOut && state.nextBatterIdx <= 10) {
        state.strikerIdx = state.nextBatterIdx;
        state.nextBatterIdx += 1;
        events.newBatterIdx = state.strikerIdx;
        battingEntry(card, state.strikerIdx); // appears on the card
      }
    }
    // Strike rotation: odd completed runs, then change of ends.
    if (completedRuns % 2 === 1) {
      var swap = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = swap;
    }
    if (outcome.legal && state.balls > 0 && state.balls % 6 === 0) {
      var endSwap = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = endSwap;
      if (!inningsOver) {
        // Rotate the bowler: never the same bowler in consecutive
        // overs; prefer strong bowlers who have bowled less.
        state.lastBowlerIdx = bowlerBefore;
        var attack = state.players[GCC.bowlingIndex(state)] || [];
        var bestIdx = bowlerBefore, bestScore = -Infinity;
        for (var bi = 0; bi < attack.length; bi++) {
          if (bi === bowlerBefore) continue;
          var bowled = card.bowling[bi] ? card.bowling[bi].balls : 0;
          var score = (attack[bi].bowl || 0) - Math.floor(bowled / 6) * 7;
          if (score > bestScore) { bestScore = score; bestIdx = bi; }
        }
        state.bowlerIdx = bestIdx;
        events.newBowlerIdx = bestIdx;
      }
    }
    events.strikerIdx = state.strikerIdx;
    events.nonStrikerIdx = state.nonStrikerIdx;
    events.bowlerIdx = state.bowlerIdx;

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
    GCC.ensureV5(state);
    state.innings = 2;
    state.batting = GCC.bowlingIndex(state);
    state.runs = 0; state.wickets = 0; state.balls = 0;
    state.overBalls = []; state.freeHit = false; state._clearChipsNextBall = false;
    state.phase = 'playing';
    state.creaseX = 0;
    // V4 arrays: keep the match's wagon/pitch history, guard old saves.
    if (!Array.isArray(state.wagon) || state.wagon.length < 2) state.wagon = [[], []];
    if (!Array.isArray(state.pitchMap)) state.pitchMap = [];
    if (state.fieldByTeam) state.fieldPreset = state.fieldByTeam[GCC.bowlingIndex(state)];
    // V5: fresh openers, best bowler of the new bowling side.
    state.card[1].team = state.batting;
    resetInningsPeople(state);
    state.version += 1;
    return state;
  };

  GCC.setFieldPreset = function (state, presetId) {
    var preset = GCC.fieldPresetById(presetId);
    if (!state.fieldByTeam) state.fieldByTeam = ['balanced', 'balanced'];
    state.fieldByTeam[GCC.bowlingIndex(state)] = preset.id;
    state.fieldPreset = preset.id;
    state.version += 1;
    return preset.id;
  };


  /* ================= V3: aim, crease, shot combos, fields =================
     Aim coordinates (bowler placement, in the bowler's hands):
       aimX: metres from the stumps, -0.85 (wide outside off) .. +0.85 (down leg)
       aimY: 0 = yorker at the toes, 0.25 full, 0.5 good length, 0.8 short, 1 = bouncer
     Crease position (batsman movement):
       creaseX: metres from normal guard, negative = moved across to the
       off side (A / ◀), positive = backed away to the leg side (D / ▶). */
  GCC.AIM_X_MIN = -0.85; GCC.AIM_X_MAX = 0.85;
  GCC.CREASE_MIN = -0.85; GCC.CREASE_MAX = 0.75;
  GCC.lengthFromAimY = function (aimY) {
    return aimY < 0.14 ? 'yorker' : aimY < 0.38 ? 'full' : aimY < 0.68 ? 'good' : 'short';
  };
  GCC.lineFromAimX = function (aimX) {
    return GCC.clamp(Math.round(aimX / 0.27), -2, 2);
  };
  GCC.aimFromLineLength = function (line, length) {
    var aimY = length === 'yorker' ? 0.05 : length === 'full' ? 0.27
      : length === 'short' ? 0.84 : 0.52;
    return { aimX: GCC.clamp((line || 0) * 0.27, GCC.AIM_X_MIN, GCC.AIM_X_MAX), aimY: aimY };
  };
  GCC.normalizeDelivery = function (d) {
    d = d || {};
    /* V5 variation mapping: an explicit valid variation wins; legacy
       type/slower map across (fast->stock, spin->off-spin, pace slower
       ->slower variation; slower spin keeps off-spin + slower flag).
       type is then derived back from the variation so every legacy
       consumer keeps working. */
    var variationId = (d.variation && GCC.variationById(d.variation))
      ? d.variation : null;
    if (!variationId) {
      if (d.slower && d.type !== 'spin') variationId = 'slower';
      else if (d.type === 'yorker') variationId = 'yorker';
      else if (d.type === 'bouncer') variationId = 'bouncer';
      else if (d.type === 'spin') variationId = 'off-spin';
      else variationId = 'stock';
    } else if (d.slower && GCC.variationById(variationId).kind === 'pace' &&
               variationId !== 'slower') {
      variationId = 'slower';
    }
    var variation = GCC.variationById(variationId);
    var type = variationId === 'yorker' ? 'yorker'
      : variationId === 'bouncer' ? 'bouncer'
      : variation.kind === 'spin' ? 'spin' : 'fast';
    var out = {
      line: d.line, length: d.length, type: type,
      variation: variationId,
      power: (typeof d.power === 'number') ? GCC.clamp(d.power, 0, 1) : 0.7,
      slower: variationId === 'slower' || !!d.slower, release: d.release,
      aimX: (typeof d.aimX === 'number') ? d.aimX : null,
      aimY: (typeof d.aimY === 'number') ? d.aimY : null,
      intendedAimX: d.intendedAimX, intendedAimY: d.intendedAimY,
      field: d.field || null,
      pitch: d.pitch || null,
      bowlRating: (typeof d.bowlRating === 'number') ? d.bowlRating : null
    };
    if (out.aimX == null || out.aimY == null) {
      var aim = GCC.aimFromLineLength(out.line || 0, out.length || 'good');
      if (out.aimX == null) out.aimX = aim.aimX;
      if (out.aimY == null) out.aimY = aim.aimY;
    }
    out.aimX = GCC.clamp(out.aimX, GCC.AIM_X_MIN - 0.25, GCC.AIM_X_MAX + 0.25);
    out.aimY = GCC.clamp(out.aimY, -0.05, 1.08);
    out.line = GCC.lineFromAimX(out.aimX);
    out.length = GCC.lengthFromAimY(out.aimY);
    return out;
  };
  GCC.deliveryFromAim = function (aimX, aimY, type, slower, opts) {
    opts = opts || {};
    return GCC.normalizeDelivery({
      aimX: GCC.clamp(aimX, GCC.AIM_X_MIN, GCC.AIM_X_MAX),
      aimY: GCC.clamp(aimY, 0, 1),
      type: type || 'fast', slower: !!slower,
      variation: opts.variation, power: opts.power,
      release: opts.release, field: opts.field || null,
      pitch: opts.pitch || null, bowlRating: opts.bowlRating
    });
  };
  /* Release-meter accuracy = deviation from the bowler's aim marker.
     A perfect release hits the marker; a poor one sprays the ball.
     V5: bowling with more power sprays more at the same release. */
  GCC.applyReleaseDeviation = function (delivery, release) {
    var d = GCC.normalizeDelivery(delivery);
    var q = GCC.clamp(typeof release === 'number' ? release : 0.72, 0, 1);
    d.intendedAimX = d.aimX; d.intendedAimY = d.aimY;
    d.release = q;
    var powerSpray = 1 + (d.power - 0.7) * 0.9;
    var sigmaX = (1 - q) * 0.34 * powerSpray, sigmaY = (1 - q) * 0.3 * powerSpray;
    if (q >= 0.95) { sigmaX *= 0.25; sigmaY *= 0.25; }
    d.aimX = GCC.clamp(d.aimX + GCC.gauss(0, sigmaX), GCC.AIM_X_MIN - 0.3, GCC.AIM_X_MAX + 0.3);
    d.aimY = GCC.clamp(d.aimY + GCC.gauss(0, sigmaY), -0.06, 1.1);
    d.line = GCC.lineFromAimX(d.aimX);
    d.length = GCC.lengthFromAimY(d.aimY);
    return d;
  };
  GCC.isWideAim = function (aimX) { return Math.abs(aimX) > 0.52; };
  GCC.hittingStumps = function (aimX, aimY) {
    return Math.abs(aimX) < 0.17 && aimY < 0.92;
  };

  /* ---------------- Field presets ----------------
     Positions are metres in scene space (striker z=-9, bowler z=+10,
     off side -X). Eight movable fielders: slip + 7 outfielders
     (the keeper stays behind the stumps). Sector angle is measured
     from the striker: 0 = straight, negative = off side,
     positive = leg side, ±180 = behind the keeper. */
  function fp(name, x, z) { return { name: name, x: x, z: z }; }
  GCC.FIELD_PRESETS = [
    {
      id: 'attacking', name: 'Attacking', icon: '⚔️',
      desc: 'Slips, gully and close catchers. More wickets, more gaps to score through.',
      bestFor: 'New batsman, defending a small target, early overs',
      positions: [fp('1st slip', -2.3, -12.4), fp('gully', -8.5, -11), fp('point', -17, -7),
        fp('cover', -15, 1), fp('mid-off', -8, 13), fp('mid-on', 8, 13),
        fp('midwicket', 16, 0), fp('short leg', 4.5, -7.5)]
    },
    {
      id: 'balanced', name: 'Balanced', icon: '⚖️',
      desc: 'A slip and a ring of infielders with boundary cover behind square.',
      bestFor: 'Default field for most of the match',
      positions: [fp('slip', -2.4, -12.3), fp('point', -23, -8), fp('cover', -19, 1),
        fp('mid-off', -9, 15), fp('mid-on', 9, 15), fp('midwicket', 19, 1),
        fp('square leg', 23, -8), fp('fine leg', 14, -21)]
    },
    {
      id: 'defensive', name: 'Defensive', icon: '🛡️',
      desc: 'Boundary riders everywhere. Stops fours, gives away easy singles.',
      bestFor: 'Batsman is set and scoring freely, protecting a big total',
      positions: [fp('third man', -20, -30), fp('deep point', -40, -12), fp('deep cover', -38, 10),
        fp('long-off', -14, 42), fp('long-on', 14, 42), fp('deep midwicket', 38, 10),
        fp('deep square leg', 40, -12), fp('fine leg', 20, -32)]
    },
    {
      id: 'spin-trap', name: 'Spin Trap', icon: '🕸️',
      desc: 'Close catchers round the bat for spin: slip, leg slip, short leg, silly point.',
      bestFor: 'Bowling spin, batsman sweeping or padding up',
      positions: [fp('slip', -2.2, -12.2), fp('leg slip', 2.6, -12.2), fp('silly point', -4.2, -6.2),
        fp('short leg', 4.2, -6.8), fp('cover', -16, 0), fp('mid-off', -8, 14),
        fp('mid-on', 8, 14), fp('midwicket', 17, 0)]
    },
    {
      id: 'pace-bounce', name: 'Pace & Bounce', icon: '🚀',
      desc: 'Deep square leg and fine leg for the pull/hook, third man for the cut.',
      bestFor: 'Bouncers and short-pitched pace bowling',
      positions: [fp('slip', -2.4, -12.6), fp('gully', -10, -11.5), fp('third man', -22, -28),
        fp('cover', -18, 1), fp('mid-off', -9, 15), fp('mid-on', 9, 15),
        fp('deep square leg', 38, -10), fp('fine leg', 22, -30)]
    },
    {
      id: 'death', name: 'Death Overs', icon: '💀',
      desc: 'Straight boundaries protected, deep cover and midwicket back for the big shots.',
      bestFor: 'Final overs, wide yorkers, batsman swinging hard',
      positions: [fp('third man', -24, -30), fp('deep point', -42, -8), fp('deep cover', -36, 16),
        fp('long-off', -11, 46), fp('long-on', 11, 46), fp('deep midwicket', 36, 16),
        fp('deep square leg', 40, -10), fp('fine leg', 18, -34)]
    }
  ];
  GCC.fieldPresetById = function (id) {
    for (var i = 0; i < GCC.FIELD_PRESETS.length; i++) {
      if (GCC.FIELD_PRESETS[i].id === id) return GCC.FIELD_PRESETS[i];
    }
    return GCC.FIELD_PRESETS[1]; // balanced
  };
  GCC.sectorOfPosition = function (pos) {
    // Angle from striker (0,-9): 0 straight, - off, + leg.
    return Math.atan2(pos.x, pos.z + 9) * 180 / Math.PI;
  };
  /* How the field affects a shot into a sector: gap = bonus,
     fielder in the way = penalty (close catcher also raises catch risk). */
  GCC.fieldEffect = function (presetId, sector, loft) {
    var preset = GCC.fieldPresetById(presetId);
    var best = null;
    preset.positions.forEach(function (pos) {
      var ang = GCC.sectorOfPosition(pos);
      var diff = Math.abs(((sector - ang + 540) % 360) - 180);
      var depth = Math.hypot(pos.x, pos.z + 9);
      var score = diff + Math.max(0, depth - 46) * 0.35;
      if (!best || score < best.score) best = { diff: diff, depth: depth, score: score, name: pos.name };
    });
    // Keeper covers straight behind.
    var keeperDiff = Math.abs(((sector - 180 + 540) % 360) - 180);
    if (keeperDiff < 14) best = { diff: keeperDiff, depth: 4, score: keeperDiff, name: 'keeper' };
    var bonus, catchRisk = 0;
    if (best.diff < 11 && best.depth < 13) {
      // Close catcher (slip/short leg): danger if mistimed, but a clean
      // ground shot races past them to the rope.
      bonus = loft ? -0.09 : -0.03; catchRisk = loft ? 0.15 : 0.09;
    } else if (best.diff < 11 && best.depth < 28) {
      bonus = -0.1; catchRisk = loft ? 0.15 : 0.09;
    } else if (best.diff < 15) {
      bonus = best.depth >= 34 ? -0.06 : -0.08; catchRisk = loft ? 0.1 : 0.05;
    } else if (best.diff < 20) { bonus = -0.015; catchRisk = loft ? 0.04 : 0.015; }
    else if (best.diff > 38) { bonus = 0.11; }
    else if (best.diff > 29) { bonus = 0.07; }
    else if (best.diff > 23) { bonus = 0.03; }
    else bonus = 0;
    // Lofting over a close infield is rewarded; lofting to a boundary
    // rider is not. This is what makes attacking vs defensive fields
    // play differently.
    if (loft && best.depth < 28 && best.diff >= 11) bonus += 0.06;
    if (loft && best.depth >= 34 && best.diff < 24) bonus -= 0.035;
    return { bonus: bonus, catchRisk: catchRisk, nearest: best.name, gap: best.diff };
  };

  /* ---------------- Shot combos (EA Cricket style) ----------------
     Hold W = front foot, hold S = back foot, arrow = direction.
     dir is the 8-way arrow direction; sector is where the ball goes. */
  function combo(id, name, foot, dir, keys, touch, best, sector, lengths, line, risk) {
    return {
      id: id, name: name, foot: foot, dir: dir, keys: keys, touch: touch,
      best: best, sector: sector, lengths: lengths, line: line, risk: risk || 0
    };
  }
  GCC.SHOT_COMBOS = [
    combo('straight-drive', 'Straight drive', 'front', 'N', 'W + ↑', 'FRONT + swipe ↑', 'Full or good length, straight', 0, ['full', 'good'], 'straight'),
    combo('cover-drive', 'Cover drive', 'front', 'NW', 'W + ↖ (↑+←)', 'FRONT + swipe ↖', 'Full, outside off stump', -38, ['full', 'good'], 'off'),
    combo('square-drive', 'Square drive', 'front', 'W', 'W + ←', 'FRONT + swipe ←', 'Full and wide outside off', -78, ['full'], 'off'),
    combo('on-drive', 'On drive', 'front', 'NE', 'W + ↗ (↑+→)', 'FRONT + swipe ↗', 'Full, on leg stump', 34, ['full', 'good'], 'leg'),
    combo('flick', 'Flick to midwicket', 'front', 'E', 'W + →', 'FRONT + swipe →', 'Full or good, on the pads', 72, ['full', 'good'], 'leg'),
    combo('sweep', 'Sweep', 'front', 'SE', 'W + ↘ (↓+→)', 'FRONT + swipe ↘', 'Spin, good length, leg side', 112, ['good', 'full'], 'leg'),
    combo('reverse-sweep', 'Reverse sweep', 'front', 'SW', 'W + ↙ (↓+←)', 'FRONT + swipe ↙', 'Spin only — very risky!', -118, ['good', 'full'], 'any', 0.23),
    combo('dig-out', 'Dig out', 'front', 'S', 'W + ↓', 'FRONT + swipe ↓', 'Yorker at your toes', 4, ['yorker'], 'straight'),
    combo('cut', 'Cut', 'back', 'W', 'S + ←', 'BACK + swipe ←', 'Short and wide outside off', -86, ['short'], 'off'),
    combo('back-punch', 'Back-foot punch', 'back', 'NW', 'S + ↖ (↑+←)', 'BACK + swipe ↖', 'Short of a length, off side', -34, ['short', 'good'], 'off'),
    combo('pull', 'Pull', 'back', 'E', 'S + →', 'BACK + swipe →', 'Short, leg side / body line', 78, ['short'], 'leg'),
    combo('hook', 'Hook', 'back', 'NE', 'S + ↗ (↑+→)', 'BACK + swipe ↗', 'Bouncer at head height', 52, ['short'], 'leg', 0.05),
    combo('fine-glance', 'Fine-leg glance', 'back', 'SE', 'S + ↘ (↓+→)', 'BACK + swipe ↘', 'Good length, down the leg side', 142, ['good', 'full'], 'leg'),
    combo('late-cut', 'Late cut / guide to third man', 'back', 'S', 'S + ↓', 'BACK + swipe ↓', 'Good length, just outside off', -138, ['good'], 'off', 0.04),
    combo('straight-punch', 'Straight punch', 'back', 'N', 'S + ↑', 'BACK + swipe ↑', 'Short of a length, straight', 2, ['short', 'good'], 'straight'),
    combo('back-sweep', 'Back-foot sweep', 'back', 'SW', 'S + ↙ (↓+←)', 'BACK + swipe ↙', 'Spin, dragging it from off — risky', -112, ['good'], 'any', 0.17)
  ];
  GCC.shotById = function (id) {
    for (var i = 0; i < GCC.SHOT_COMBOS.length; i++) {
      if (GCC.SHOT_COMBOS[i].id === id) return GCC.SHOT_COMBOS[i];
    }
    return null;
  };
  /* Resolve footwork + direction to a named shot. No footwork key =
     auto footwork: the sensible shot for that direction and length. */
  GCC.resolveShot = function (foot, dir, delivery) {
    var d = GCC.normalizeDelivery(delivery || {});
    if (dir === 'defend') {
      return { id: 'defend', name: d.type === 'bouncer' ? 'Duck / block' : 'Defensive block',
        foot: foot || 'auto', dir: 'defend', sector: 8, lengths: ['yorker', 'good', 'full'], line: 'any', risk: 0 };
    }
    if (dir === 'leave') {
      return { id: 'leave', name: 'Leave', foot: foot || 'auto', dir: 'leave', sector: 180, lengths: [], line: 'any', risk: 0 };
    }
    if (foot === 'front' || foot === 'back') {
      for (var i = 0; i < GCC.SHOT_COMBOS.length; i++) {
        var c = GCC.SHOT_COMBOS[i];
        if (c.foot === foot && c.dir === dir) return c;
      }
    }
    // Auto footwork by direction + length.
    var short = d.length === 'short' || d.type === 'bouncer';
    var autoId = {
      N: d.length === 'yorker' ? 'dig-out' : short ? 'straight-punch' : 'straight-drive',
      NW: short ? 'back-punch' : 'cover-drive',
      W: short ? 'cut' : 'square-drive',
      SW: 'late-cut',
      S: 'defend',
      SE: d.type === 'spin' ? 'sweep' : 'fine-glance',
      E: short ? 'pull' : 'flick',
      NE: short ? 'hook' : 'on-drive'
    }[dir] || 'straight-drive';
    if (autoId === 'defend') return GCC.resolveShot('auto', 'defend', d);
    var shot = GCC.shotById(autoId);
    // Return a copy marked auto so commentary/guide can tell.
    var copy = {};
    for (var k in shot) copy[k] = shot[k];
    copy.autoFoot = true;
    return copy;
  };
  /* ---------------- V4 swipe batting (mobile, no shot pad) ----------------
     Pure mapping from a touch gesture to a shot direction + power.
     Input (screen coords: dx right, dy DOWN):
       { dx, dy, durationMs, foot }  foot passes through ('front'|'back'|'auto')
     Rules:
       quick tap            (dist < 18px, < 250ms)   -> leave
       press-and-hold       (dist < 18px, >= 280ms)  -> defend
         (250-279ms with no movement also defends: not a quick tap)
       short downward swipe (dy > 28px, mostly down, dist < 90px)
                                                      -> defend (dead bat)
       otherwise an 8-way direction from the swipe vector:
         up=N, up-right=NE, right=E, down-right=SE, down=S,
         down-left=SW, left=W, up-left=NW
     Power 0..1 grows with swipe distance and velocity; a fast, long
     swipe (power >= 0.78) lofts the shot, a gentle one places it.
     Returns { dir, power, loft, defend, leave, tap, foot } where dir
     is an 8-way code or 'defend'/'leave', ready for resolveShot /
     normalizeShot ({ foot, dir, power, loft, timing }). */
  GCC.gestureShot = function (gesture) {
    gesture = gesture || {};
    var dx = typeof gesture.dx === 'number' ? gesture.dx : 0;
    var dy = typeof gesture.dy === 'number' ? gesture.dy : 0;
    var durationMs = typeof gesture.durationMs === 'number' ? gesture.durationMs : 0;
    var foot = gesture.foot || 'auto';
    var dist = Math.hypot(dx, dy);
    if (dist < 18) {
      if (durationMs < 250) {
        return { dir: 'leave', power: 0, loft: false, defend: false, leave: true, tap: true, foot: foot, mode: 'defence' };
      }
      return { dir: 'defend', power: 0.1, loft: false, defend: true, leave: false, tap: false, foot: foot, mode: 'defence' };
    }
    // Short, mostly-downward swipe: get the bat down on it.
    if (dy > 28 && dy > Math.abs(dx) * 1.25 && dist < 90) {
      return { dir: 'defend', power: 0.15, loft: false, defend: true, leave: false, tap: false, foot: foot, mode: 'defence' };
    }
    // Compass angle: 0 = up (N), clockwise through NE/E/SE/S/SW/W/NW.
    var angle = Math.atan2(dx, -dy) * 180 / Math.PI;
    var dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    var dir = dirs[((Math.round(angle / 45) % 8) + 8) % 8];
    var velocity = dist / Math.max(1, durationMs); // px per ms
    var power = GCC.clamp(
      0.15 + 0.55 * GCC.clamp((dist - 20) / 220, 0, 1) +
             0.3 * GCC.clamp((velocity - 0.15) / 1.1, 0, 1),
      0, 1);
    return {
      dir: dir, power: power, loft: power >= 0.78,
      defend: false, leave: false, tap: false, foot: foot,
      mode: power >= 0.78 ? 'loft' : 'stroke'
    };
  };
  GCC.legacyDirection = function (shot) {
    if (!shot) return null;
    if (shot.id === 'defend' || shot.dir === 'defend') return 'defend';
    if (shot.id === 'leave' || shot.dir === 'leave') return 'leave';
    if (shot.sector <= -24) return 'off';
    if (shot.sector >= 24) return 'leg';
    return 'straight';
  };
  /* V5 shot mode from any input: explicit mode wins, then legacy
     defend/leave, then the legacy loft flag, else stroke. */
  function shotModeOf(shot) {
    if (shot.mode && GCC.shotModeById(shot.mode)) return shot.mode;
    if (shot.shotMode && GCC.shotModeById(shot.shotMode)) return shot.shotMode;
    if (shot.defend || shot.dir === 'defend' || shot.direction === 'defend' ||
        shot.shotId === 'defend' || shot.leave || shot.dir === 'leave' ||
        shot.direction === 'leave' || shot.shotId === 'leave') return 'defence';
    if (shot.loft) return 'loft';
    return 'stroke';
  }
  GCC.shotModeOf = shotModeOf;
  function finishShot(out, shot) {
    out.timing = shot.timing || 0;
    out.mode = shotModeOf(shot);
    out.shotMode = out.mode;
    // Mode and the legacy loft flag always agree after normalising.
    out.loft = out.mode === 'loft';
    out.power = (typeof shot.power === 'number') ? GCC.clamp(shot.power, 0, 1) : 0.55;
    out.creaseX = shot.creaseX || 0;
    out.batRating = (typeof shot.batRating === 'number') ? shot.batRating : null;
    out.direction = GCC.legacyDirection(out);
    return out;
  }
  /* Normalise any shot input (legacy {direction} or v3 combo) to a combo. */
  GCC.normalizeShot = function (shot, delivery) {
    if (!shot) return null;
    if (shot.shotId && GCC.shotById(shot.shotId)) {
      var base = GCC.shotById(shot.shotId);
      var out = {};
      for (var k in base) out[k] = base[k];
      return finishShot(out, shot);
    }
    var shortBall = delivery && (delivery.length === 'short' || delivery.type === 'bouncer');
    var wantsLoft = shotModeOf(shot) === 'loft';
    var dirMap = {
      off: shortBall ? 'W' : 'NW', straight: 'N',
      leg: shortBall ? (wantsLoft ? 'NE' : 'E') : (delivery && delivery.type === 'spin' ? 'SE' : 'E'),
      defend: 'defend', leave: 'leave'
    };
    var dir = shot.dir ||
      (shot.shotId === 'defend' ? 'defend' : shot.shotId === 'leave' ? 'leave' : null) ||
      dirMap[shot.direction] || 'N';
    var resolved = GCC.resolveShot(shot.foot || 'auto', dir, delivery);
    var out2 = {};
    for (var k2 in resolved) out2[k2] = resolved[k2];
    return finishShot(out2, shot);
  };


  /* ---------------- AI ---------------- */
  /* AI field choice by match situation. */
  GCC.aiField = function (state) {
    var ballsLeft = GCC.ballsLeft(state);
    var lastOver = ballsLeft <= 6;
    if (state.innings === 2 && state.target != null) {
      var need = GCC.runsNeeded(state);
      if (lastOver && need <= 18) return 'death';
      if (need <= 12 && ballsLeft >= 12) return 'attacking'; // need wickets
      if (need / Math.max(1, ballsLeft) > 2.2) return 'defensive'; // protect boundaries
    }
    if (lastOver) return 'death';
    if (state.wickets === 0 && state.balls < 6) return 'attacking'; // new batsman
    if (state.wickets >= state.wicketsLimit - 1) return 'attacking';
    return Math.random() < 0.22 ? 'pace-bounce' : 'balanced';
  };

  GCC.aiDelivery = function (state) {
    GCC.ensureV5(state);
    var diff = state.difficulty;
    var field = GCC.aiField(state);
    var death = GCC.ballsLeft(state) <= 6;
    var pitchType = state.pitch ? state.pitch.type : 'flat';
    // Intent sequences: bouncer then full, wide yorker at the death,
    // spin into the trap field, etc. ballSeq gives a simple rhythm.
    // V5: the specific variation follows the pitch and situation —
    // swing on green, spin on dusty, bounce on hard, cutters/slower
    // balls on flat, yorkers/slower balls at the death.
    var seq = state.ballSeq % 4;
    var variation, aimX, aimY;
    var r = Math.random();
    var spinP = diff === 'easy' ? 0.34 : diff === 'hard' ? 0.22 : 0.24;
    if (pitchType === 'dusty') spinP += 0.22;
    else if (pitchType === 'green') spinP -= 0.1;
    else if (pitchType === 'flat') spinP += 0.04;
    else if (pitchType === 'hard') spinP -= 0.05;
    spinP = GCC.clamp(spinP, 0.05, 0.6);
    if (death && r < 0.55) { // death bowling: yorker, slower ball, cutter
      variation = GCC.pick(['yorker', 'yorker', 'yorker', 'slower', 'off-cutter']);
      if (variation === 'yorker') {
        aimX = GCC.pick([-0.62, -0.5, 0.08, -0.08]); aimY = GCC.rand(0, 0.12);
      } else { aimX = GCC.rand(-0.35, 0.3); aimY = GCC.rand(0.35, 0.65); }
      field = 'death';
    } else if (seq === 1 && r < (pitchType === 'hard' ? 0.7 : 0.55)) {
      variation = 'bouncer'; aimX = GCC.rand(0.05, 0.4); aimY = GCC.rand(0.82, 1);
      if (Math.random() < 0.4) field = 'pace-bounce';
    } else if (seq === 2 && r < 0.5) { // follow it full, swinging if green
      variation = pitchType === 'green'
        ? GCC.pick(['inswing', 'outswing', 'inswing', 'outswing', 'stock'])
        : GCC.pick(['stock', 'inswing', 'outswing']);
      aimX = GCC.rand(-0.15, 0.2); aimY = GCC.rand(0.12, 0.3);
    } else if (Math.random() < spinP) { // spin, trickier on a dusty deck
      variation = pitchType === 'dusty'
        ? GCC.pick(['off-spin', 'leg-spin', 'googly', 'leg-spin', 'googly'])
        : GCC.pick(['off-spin', 'off-spin', 'leg-spin', 'googly']);
      aimX = GCC.rand(-0.45, 0.45); aimY = GCC.rand(0.3, 0.62);
      if (Math.random() < 0.5) field = 'spin-trap';
    } else {
      var pool = pitchType === 'green'
        ? ['inswing', 'outswing', 'inswing', 'outswing', 'stock', 'off-cutter']
        : pitchType === 'dusty'
        ? ['stock', 'off-cutter', 'leg-cutter', 'slower', 'stock']
        : pitchType === 'hard'
        ? ['stock', 'bouncer', 'stock', 'yorker', 'inswing']
        : pitchType === 'flat'
        ? ['stock', 'slower', 'off-cutter', 'leg-cutter', 'yorker', 'stock']
        : ['stock', 'stock', 'yorker', 'bouncer'];
      if (diff === 'easy') pool = pool.concat(['stock', 'stock']);
      variation = GCC.pick(pool);
      if (variation === 'yorker') { aimX = GCC.rand(-0.35, 0.3); aimY = GCC.rand(0, 0.14); }
      else if (variation === 'bouncer') { aimX = GCC.rand(-0.1, 0.45); aimY = GCC.rand(0.8, 1); }
      else if (variation === 'inswing') {
        aimX = GCC.rand(-0.1, 0.3); aimY = GCC.pick([0.25, 0.4, 0.52]) + GCC.rand(-0.05, 0.05);
      } else if (variation === 'outswing') {
        aimX = GCC.rand(-0.45, -0.1); aimY = GCC.pick([0.25, 0.4, 0.52]) + GCC.rand(-0.05, 0.05);
      } else {
        // Mostly a fourth-stump channel, occasionally straight or wide.
        aimX = GCC.pick([-0.42, -0.32, -0.22, -0.1, 0.05, 0.2, 0.38]) + GCC.rand(-0.06, 0.06);
        aimY = GCC.pick([0.28, 0.45, 0.52, 0.6, 0.72]) + GCC.rand(-0.05, 0.05);
        if (diff === 'easy' && Math.random() < 0.28) { aimX = GCC.pick([-0.72, 0.68, 0.5]); aimY = 0.3; }
      }
    }
    var relMean = diff === 'hard' ? 0.84 : diff === 'easy' ? 0.52 : 0.69;
    var release = GCC.clamp(GCC.gauss(relMean, 0.15), 0.08, 0.99);
    // Power by intent: yorkers/bouncers are bowled hard, slower balls
    // and spin are floated up. Harder difficulty = more power overall.
    var power;
    if (variation === 'slower') power = GCC.rand(0.45, 0.65);
    else if (variation === 'yorker' || variation === 'bouncer') power = GCC.rand(0.72, 0.95);
    else if (GCC.variationById(variation).kind === 'spin') power = GCC.rand(0.45, 0.8);
    else if (diff === 'hard') power = GCC.rand(0.65, 0.95);
    else if (diff === 'easy') power = GCC.rand(0.35, 0.75);
    else power = GCC.rand(0.5, 0.85);
    var intended = GCC.deliveryFromAim(aimX, aimY, null, false, {
      variation: variation, power: power, pitch: state.pitch
    });
    intended.field = field;
    var actual = GCC.applyReleaseDeviation(intended, release);
    actual.field = field;
    actual.pitch = state.pitch;
    return actual;
  };

  /* AI batsman: picks a sensible combo for the ball, sometimes moves
     in the crease (across to sweep, backing away to cut). */
  GCC.aiShot = function (state, delivery) {
    var diff = state.difficulty;
    delivery = GCC.normalizeDelivery(delivery);
    // V4: tighter AI timing to stay competitive under stricter windows.
    var sigma = diff === 'hard' ? 58 : diff === 'easy' ? 112 : 74;
    var profile = GCC.deliveryProfile(delivery);
    // Harder balls still disturb AI timing, but less than v3 — the
    // narrower timing window already does much of that work.
    sigma *= (1 + profile.difficulty * 0.7);
    var aggression = 0.5;
    if (state.innings === 2 && state.target != null) {
      var needed = GCC.runsNeeded(state), left = Math.max(1, GCC.ballsLeft(state));
      var rrr = needed / (left / 6);
      aggression = GCC.clamp(rrr / 14, 0.25, 1);
      sigma *= (0.95 + aggression * 0.08);
    } else if (GCC.ballsLeft(state) <= 12) {
      aggression = 0.8; // death overs: swing hard
    }
    // Crease movement with intent.
    var creaseX = 0;
    var moveR = Math.random();
    if (delivery.type === 'spin' && moveR < 0.3) creaseX = GCC.rand(-0.75, -0.35); // across to sweep
    else if (delivery.aimX < -0.35 && moveR < 0.28) creaseX = GCC.rand(0.3, 0.65); // back away to cut
    else if (moveR < 0.16) creaseX = GCC.rand(-0.3, 0.3);
    var defendP = state.wickets >= state.wicketsLimit - 1 ? 0.2
      : aggression > 0.7 ? 0.02 : 0.07;
    if (Math.random() < defendP) {
      return { shotId: 'defend', foot: 'front', dir: 'defend', direction: 'defend',
        mode: 'defence', loft: false,
        timing: GCC.gauss(0, sigma * 0.8), power: 0.1, creaseX: creaseX };
    }
    if (GCC.isWideAim(delivery.aimX) && Math.random() < 0.5) {
      return { shotId: 'leave', foot: 'auto', dir: 'leave', direction: 'leave',
        mode: 'defence', loft: false, timing: 0, power: 0, creaseX: creaseX };
    }
    // Candidate combos scored by suitability; AI usually picks a good one.
    var candidates = GCC.SHOT_COMBOS.map(function (c) {
      return { combo: c, score: GCC.shotSuitability(delivery,
        { shotId: c.id, creaseX: creaseX }, false,
        { field: state.fieldPreset, creaseX: creaseX }).score };
    }).sort(function (a, b) { return b.score - a.score; });
    var pickIdx = Math.random() < 0.82 ? Math.floor(Math.random() * 2)
      : Math.floor(Math.random() * Math.min(8, candidates.length));
    var chosen = candidates[pickIdx].combo;
    var mean = aggression > 0.75 ? -15 : 0;
    var loft = chosen.id !== 'dig-out' && delivery.length !== 'yorker' &&
      Math.random() < (aggression > 0.7 ? 0.42 : aggression > 0.45 ? 0.13 : 0.05);
    return {
      shotId: chosen.id, foot: chosen.foot, dir: chosen.dir,
      direction: GCC.legacyDirection(chosen),
      mode: loft ? 'loft' : 'stroke',
      timing: GCC.gauss(mean, sigma), loft: loft, creaseX: creaseX,
      // Lofted = full swing; ground shots are timed/placed, harder
      // when chasing. Mirrors the human swipe power scale.
      power: loft ? GCC.rand(0.78, 0.95)
        : GCC.clamp(GCC.rand(0.45, 0.72) + aggression * 0.08, 0, 1)
    };
  };

  // Node test support (ignored in the browser).
  if (typeof module !== 'undefined' && module.exports) module.exports = GCC;
})(typeof window !== 'undefined' ? window : globalThis);
