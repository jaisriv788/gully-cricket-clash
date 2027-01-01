/* Gully Cricket Clash — game.js
   Controller: screens, turns, input (keyboard + touch + swipe), AI turns,
   online protocol (host authoritative), and session restore/reconnect.
   Rules live in state.js, drawing in render.js, sound in audio.js,
   peer-to-peer transport in network.js. */
(function () {
  'use strict';
  var GCC = window.GCC;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- DOM ---------------- */
  var canvas = $('game');
  var stage = $('stage');
  var ctx = canvas.getContext('2d');
  var els = {
    hud: $('hud'), hudBatTeam: $('hud-bat-team'), hudScore: $('hud-score'),
    hudOvers: $('hud-overs'), hudSub: $('hud-sub'), hudBalls: $('hud-balls'),
    banner: $('banner'), bannerText: $('banner-text'),
    commentary: $('commentary'), toast: $('toast'),
    menu: $('panel-menu'), setup: $('panel-setup'), lobby: $('panel-lobby'),
    pass: $('panel-pass'), breakPanel: $('panel-break'), result: $('panel-result'),
    help: $('panel-help'), confirm: $('panel-confirm'),
    setupTitle: $('setup-title'), setupError: $('setup-error'),
    labelTeamA: $('label-team-a'), labelTeamB: $('label-team-b'),
    blockTeamB: $('block-team-b'), blockOnline: $('block-online-role'),
    blockSettings: $('block-match-settings'), blockDifficulty: $('block-difficulty'),
    blockBatFirst: $('block-bat-first'), labelBatFirst: $('label-bat-first'),
    firstA: $('first-a'), firstB: $('first-b'),
    joinCodeRow: $('join-code-row'), inputRoomCode: $('input-room-code'),
    onlineHint: $('online-hint'),
    customOversRow: $('custom-overs-row'), customWicketsRow: $('custom-wickets-row'),
    inputCustomOvers: $('input-custom-overs'), inputCustomWickets: $('input-custom-wickets'),
    btnStart: $('btn-start'), btnSetupBack: $('btn-setup-back'),
    lobbyTitle: $('lobby-title'), lobbyCode: $('lobby-code'), lobbyStatus: $('lobby-status'),
    lobbyCodeWrap: $('lobby-code-wrap'),
    btnLobbyStart: $('btn-lobby-start'), btnLobbyCancel: $('btn-lobby-cancel'),
    btnCopyCode: $('btn-copy-code'), btnCopyLink: $('btn-copy-link'),
    passTitle: $('pass-title'), passText: $('pass-text'), btnPassReady: $('btn-pass-ready'),
    breakTitle: $('break-title'), breakText: $('break-text'), btnBreakContinue: $('btn-break-continue'),
    resultTitle: $('result-title'), resultText: $('result-text'), resultScore: $('result-score'),
    btnRematch: $('btn-rematch'), btnResultMenu: $('btn-result-menu'),
    btnHelp: $('btn-help'), btnHelpClose: $('btn-help-close'),
    btnMute: $('btn-mute'), btnLeave: $('btn-leave'),
    confirmTitle: $('confirm-title'), confirmText: $('confirm-text'),
    btnConfirmYes: $('btn-confirm-yes'), btnConfirmNo: $('btn-confirm-no'),
    controlsBowling: $('controls-bowling'), controlsBatting: $('controls-batting'),
    controlsWaiting: $('controls-waiting'), waitingText: $('waiting-text'),
    controlsInteractive: $('controls-interactive'),
    interactivePrompt: $('interactive-prompt'), interactiveHint: $('interactive-hint'),
    interactiveTimerFill: $('interactive-timer-fill'),
    interactiveRunGroup: $('interactive-run-group'), interactiveFieldGroup: $('interactive-field-group'),
    interactiveRunLabel: $('interactive-run-label'), interactiveFieldLabel: $('interactive-field-label'),
    btnRun: $('btn-run'), btnStay: $('btn-stay'), btnThrow: $('btn-throw'), btnDive: $('btn-dive'),
    fielderMarker: $('fielder-marker'), swipeTrail: $('swipe-trail'),
    btnSkipReplay: $('btn-skip-replay'), btnWagon: $('btn-wagon'),
    panelWagon: $('panel-wagon'), btnWagonClose: $('btn-wagon-close'),
    wagonCanvas: $('wagon-canvas'), pitchCanvas: $('pitch-canvas'), wagonLegend: $('wagon-legend'),
    breakWagonCanvas: $('break-wagon-canvas'), resultWagonCanvas: $('result-wagon-canvas'),
    pitchMap: $('pitch-map'), hudSpeed: $('hud-speed'), hudRrr: $('hud-rrr'),
    battingPrompt: $('batting-prompt'), btnBowl: $('btn-bowl'),
    btnCamera: $('btn-camera'), timingFeedback: $('timing-feedback'),
    releaseMeter: $('release-meter'), meterNeedle: $('meter-needle'),
    btnSlower: $('btn-slower'),
    btnGuideMenu: $('btn-guide-menu'),
    btnFootFront: $('btn-foot-front'), btnFootBack: $('btn-foot-back'),
    creaseDot: $('crease-dot'),
    aimPad: $('aim-pad'), aimMarker: $('aim-marker'), aimReadout: $('aim-readout'),
    fieldMap: $('field-map'), fieldMapLabel: $('field-map-label'), bowlField: $('bowl-field'),
    hudStriker: $('hud-striker'), hudNonStriker: $('hud-nonstriker'), hudBowler: $('hud-bowler'), hudTarget: $('hud-target'),
    timingStrip: $('timing-strip'), timingMarker: $('timing-marker'), timingStripLabel: $('timing-strip-label'),
    fieldDiagram: $('field-diagram'), fieldDiagramWrap: $('field-diagram-wrap'), fieldDiagramLabel: $('field-diagram-label'),
    rotateHint: $('rotate-hint'), btnRotateDismiss: $('btn-rotate-dismiss'),
    bannerSub: $('banner-sub'), commentaryLatest: $('commentary-latest'), commentaryHistory: $('commentary-history'),
    joystick: $('joystick'), bowlJoystick: $('bowl-joystick'), joystickFootLabel: $('joystick-foot-label'),
    modeBtns: document.querySelectorAll('.shot-mode-btn'),
    variationWheel: $('variation-wheel'), variationDesc: $('variation-desc'),
    tossPanel: $('panel-toss'), tossCoin: $('toss-coin'), tossText: $('toss-text'), tossStatus: $('toss-status'),
    tossCallRow: $('toss-call-row'), tossChoiceRow: $('toss-choice-row'),
    btnTossHeads: $('btn-toss-heads'), btnTossTails: $('btn-toss-tails'),
    btnTossBat: $('btn-toss-bat'), btnTossBowl: $('btn-toss-bowl'),
    pitchPanel: $('panel-pitch'), pitchReport: $('pitch-report'), pitchStatus: $('pitch-status'),
    btnPitchContinue: $('btn-pitch-continue'),
    orderPanel: $('panel-order'), orderTeams: $('order-teams'), orderStatus: $('order-status'),
    btnOrderConfirm: $('btn-order-confirm'),
    scorecardPanel: $('panel-scorecard'), scorecardBody: $('scorecard-body'),
    btnScorecard: $('btn-scorecard'), btnScorecardClose: $('btn-scorecard-close'),
    breakScorecard: $('break-scorecard'), resultScorecard: $('result-scorecard')
  };
  var PANELS = [els.menu, els.setup, els.lobby, els.pass, els.breakPanel, els.result, els.tossPanel, els.pitchPanel, els.orderPanel];
  var CONTROL_BARS = [els.controlsBowling, els.controlsBatting, els.controlsWaiting, els.controlsInteractive];

  /* ---------------- App state ---------------- */
  var setup = {
    mode: 'computer', teamA: 'IND', teamB: 'AUS',
    overs: 2, wickets: 3, difficulty: 'normal',
    batFirst: 'toss', onlineRole: 'host'
  };
  var match = null;            // authoritative match state (host / local)
  var lobby = null;            // online lobby state before match starts
  var pendingGuestTeam = null; // host: guest's chosen team
  var guestNeedsTeamPick = false;
  var intentionalLeave = false;
  var reconnectAttempts = 0;

  var scene = {
    phase: 'idle', phaseStart: performance.now(),
    runupMs: 850, deliveryMs: 1100, outcomeMs: 1150,
    delivery: null, shotDirection: null, outcome: null,
    battingTeam: GCC.teamByCode('IND'), bowlingTeam: GCC.teamByCode('AUS'),
    reserveBottom: 0, showTimingRing: false, excitement: 0,
    celebrate: false, swingStartedAt: 0, _trail: [],
    shotLoft: false, menuMode: true, scoreText: 'GULLY CLASH', scoreSub: '',
    outcomeSeq: 0, showLandingMarker: false, prevWicket: false, matchKey: '',
    creaseX: 0, aim: null, showAimMarker: false, fieldPreset: 'balanced',
    shotId: null, shotFoot: null, shotDir: null, swingContactAt: 0,
    interactive: false, replay: false, runAttempt: false,
    fielding: { active: false, dx: 0, dz: 0, dive: false, quality: 0 },
    lastSpeedKmh: null
  };

  var turn = {
    delivery: { line: 0, length: 'good', type: 'fast' },
    aim: { x: 0, y: 0.52 },
    slower: false, loftHeld: false, defendHeld: false,
    footwork: null, moveDir: 0, creaseX: 0, remoteCreaseX: 0,
    lastCreaseSync: 0, pendingShotTimer: null, pendingShotAt: 0,
    meterActive: false, meterStart: 0, meterDuration: 1500, pendingDelivery: null,
    shotMode: 'stroke', variation: 'stock', power: 0.62,
    lastDefenceTapAt: 0, defenceHoldTimer: null, lastETapAt: 0,
    awaitingShot: false, shotTaken: false, resolved: true,
    contactTime: 0, ballSeq: 0, aiShot: null
  };
  var inter = null;        // interactive running/fielding window state
  var replayState = null;  // { proceed: fn } while a replay is playing
  var INTERACTIVE_MS = 3200;
  var REPLAY_MS = 2400;

  function haptic(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }
  function clamp01(v) { return Math.max(0, Math.min(1, typeof v === 'number' && isFinite(v) ? v : 0)); }

  /* ---- v4 contract fallbacks (state.js owns the real implementations;
     these keep the controller working if a function is missing) ---- */
  function gestureShot(input) {
    if (typeof GCC.gestureShot === 'function') return GCC.gestureShot(input);
    var dx = input.dx || 0, dy = input.dy || 0, dur = Math.max(1, input.durationMs || 1);
    var dist = Math.hypot(dx, dy);
    if (dist < 14) {
      return dur >= 320
        ? { dir: 'defend', power: 0.15, loft: false, defend: true, leave: false }
        : { dir: 'leave', power: 0, loft: false, defend: false, leave: true };
    }
    if (dy > 16 && dy > Math.abs(dx) * 1.25 && dist < 72) {
      return { dir: 'defend', power: 0.2, loft: false, defend: true, leave: false };
    }
    var ang = Math.atan2(-dy, dx) * 180 / Math.PI;
    var dirs = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
    var dir = dirs[Math.round(((ang % 360) + 360) % 360 / 45) % 8];
    var vel = dist / dur; // px per ms
    var power = clamp01((dist - 18) / 175 * 0.55 + vel / 2.4 * 0.5);
    return { dir: dir, power: power, loft: power > 0.8 && dist > 110, defend: false, leave: false };
  }
  function interactiveInfo(outcome) {
    if (typeof GCC.interactiveInfo === 'function') {
      try { return GCC.interactiveInfo(outcome) || {}; } catch (e) {}
    }
    var playable = outcome && !outcome.wicket && !outcome.extra &&
      outcome.runs >= 0 && outcome.runs <= 3 && outcome.shotId &&
      outcome.shotId !== 'leave' && outcome.quality > 0.3;
    if (!playable) return { canRun: false, canField: false, safeRuns: outcome ? outcome.runs : 0, maxRuns: outcome ? outcome.runs : 0 };
    return { canRun: true, canField: true, safeRuns: outcome.runs, maxRuns: Math.min(3, outcome.runs + 1) };
  }
  function resolveInteractive(outcome, input) {
    if (typeof GCC.resolveInteractive === 'function') {
      try { return GCC.resolveInteractive(outcome, input); } catch (e) {}
    }
    var info = interactiveInfo(outcome);
    var out = {};
    for (var k in outcome) out[k] = outcome[k];
    var safe = typeof info.safeRuns === 'number' ? info.safeRuns : outcome.runs;
    var max = typeof info.maxRuns === 'number' ? info.maxRuns : safe;
    if (!input.attemptRun || max <= safe) {
      out.runs = safe;
      if (input.attemptRun) out.commentary = 'They scamper through — ' + safe + (safe === 1 ? ' run.' : ' runs.');
      return out;
    }
    var danger = clamp01(input.fieldingQuality) * 0.55 + clamp01(input.throwQuality) * 0.35;
    if (Math.random() < 0.72 - danger * 0.75) {
      out.runs = max;
      out.commentary = 'Brilliant running! They push it to ' + max + (max === 1 ? ' run!' : ' runs!');
    } else {
      out.runs = safe;
      out.wicket = true; out.dismissal = 'runout'; out.banner = 'WICKET!';
      out.commentary = 'Direct hit — RUN OUT! The extra run was never there!';
    }
    return out;
  }
  function aiRunDecision(outcome) {
    if (typeof GCC.aiRunDecision === 'function') {
      try { return !!GCC.aiRunDecision(match, outcome); } catch (e) {}
    }
    var info = interactiveInfo(outcome);
    if (!info.canRun || info.maxRuns <= info.safeRuns) return false;
    var need = match && match.innings === 2 && match.target != null ? GCC.runsNeeded(match) : 99;
    return Math.random() < (need <= 6 ? 0.75 : 0.45);
  }
  function aiFieldingQuality() {
    if (typeof GCC.aiFieldingQuality === 'function') {
      try { return clamp01(GCC.aiFieldingQuality(match)); } catch (e) {}
    }
    var base = match && match.difficulty === 'hard' ? 0.72 : match && match.difficulty === 'easy' ? 0.38 : 0.55;
    return clamp01(base + (Math.random() - 0.5) * 0.25);
  }
  function estimateSpeedKmh(delivery) {
    if (!delivery) return null;
    var base = delivery.type === 'spin' ? 82 : delivery.type === 'bouncer' ? 138
      : delivery.type === 'yorker' ? 141 : 136;
    if (delivery.slower) base -= 34;
    var rel = typeof delivery.release === 'number' ? delivery.release : 0.72;
    return Math.round(base + (rel - 0.72) * 18 + (Math.random() - 0.5) * 4);
  }
  function normalizeMatchData() {
    if (!match) return;
    if (!Array.isArray(match.wagon) || match.wagon.length !== 2 ||
        !Array.isArray(match.wagon[0]) || !Array.isArray(match.wagon[1])) {
      match.wagon = [[], []];
    }
    if (!Array.isArray(match.pitchMap)) match.pitchMap = [];
  }

  /* ================= V5 defensive layer =================
     state.js owns VARIATIONS / SHOT_MODES / FORMATS / toss / pitch /
     players / card / commentaryFor / ensureV5. Everything below uses
     those when present and falls back to local equivalents so the UI
     works (and tests pass) while state.js is mid-edit. Fallback data
     is only written into the match when the real field is absent. */
  var FALLBACK_VARIATIONS = [
    { id: 'stock-seam', name: 'Stock Seam', kind: 'pace', speed: 0.8, swing: 0.3, spin: 0, bounce: 0.5, difficulty: 0.4, desc: 'Hard length, seam upright — the stock ball.' },
    { id: 'outswinger', name: 'Outswinger', kind: 'pace', speed: 0.78, swing: 0.85, spin: 0, bounce: 0.45, difficulty: 0.62, desc: 'Swings away late — nick bait outside off.' },
    { id: 'inswinger', name: 'Inswinger', kind: 'pace', speed: 0.78, swing: -0.85, spin: 0, bounce: 0.45, difficulty: 0.62, desc: 'Curves into the pads and stumps.' },
    { id: 'cross-seam', name: 'Cross-Seam', kind: 'pace', speed: 0.82, swing: 0.1, spin: 0, bounce: 0.75, difficulty: 0.55, desc: 'Hits the deck, extra bounce, hard to line up.' },
    { id: 'slower-ball', name: 'Slower Ball', kind: 'pace', speed: 0.5, swing: 0.1, spin: 0, bounce: 0.4, difficulty: 0.6, desc: 'Same action, arrives late — swing early, sky it.' },
    { id: 'off-cutter', name: 'Off-Cutter', kind: 'pace', speed: 0.58, swing: 0, spin: 0.45, bounce: 0.5, difficulty: 0.58, desc: 'Grips and cuts back in off the pitch.' },
    { id: 'leg-cutter', name: 'Leg-Cutter', kind: 'pace', speed: 0.58, swing: 0, spin: -0.45, bounce: 0.5, difficulty: 0.58, desc: 'Grips and leaves the right-hander.' },
    { id: 'knuckle', name: 'Knuckle Ball', kind: 'pace', speed: 0.52, swing: 0.2, spin: 0, bounce: 0.35, difficulty: 0.66, desc: 'Floats and dips — very hard to pick.' },
    { id: 'yorker', name: 'Yorker', kind: 'pace', speed: 0.9, swing: 0.2, spin: 0, bounce: 0.05, difficulty: 0.7, desc: 'At the toes. Dig it out or lose the stumps.' },
    { id: 'bouncer', name: 'Bouncer', kind: 'pace', speed: 0.88, swing: 0, spin: 0, bounce: 1, difficulty: 0.6, desc: 'Head height — hook it or duck.' },
    { id: 'off-break', name: 'Off-Break', kind: 'spin', speed: 0.35, swing: 0, spin: 0.8, bounce: 0.5, difficulty: 0.55, desc: 'Turns into the right-hander.' },
    { id: 'leg-break', name: 'Leg-Break', kind: 'spin', speed: 0.35, swing: 0, spin: -0.85, bounce: 0.55, difficulty: 0.62, desc: 'Big turn away — the classic wicket ball.' },
    { id: 'googly', name: 'Googly', kind: 'spin', speed: 0.36, swing: 0, spin: 0.7, bounce: 0.5, difficulty: 0.72, desc: 'Looks like a leg-break, turns the other way.' },
    { id: 'top-spinner', name: 'Top-Spinner', kind: 'spin', speed: 0.42, swing: 0, spin: 0.25, bounce: 0.85, difficulty: 0.6, desc: 'Dips and bounces — skied catches.' },
    { id: 'arm-ball', name: 'Arm Ball', kind: 'spin', speed: 0.45, swing: 0.3, spin: 0.05, bounce: 0.35, difficulty: 0.58, desc: 'Skids straight on — LBW shout.' },
    { id: 'flighted', name: 'Flighted', kind: 'spin', speed: 0.3, swing: 0, spin: 0.6, bounce: 0.45, difficulty: 0.5, desc: 'Tossed up — tempt the big shot.' }
  ];
  function variationsList() {
    var v = (GCC.VARIATIONS && GCC.VARIATIONS.length) ? GCC.VARIATIONS : FALLBACK_VARIATIONS;
    return v.filter(function (x) { return x && x.id; });
  }
  function variationById(id) {
    var list = variationsList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }
  function shotModesList() {
    var m = GCC.SHOT_MODES;
    if (Array.isArray(m) && m.length) return m.map(function (x) { return typeof x === 'string' ? x : x.id; }).filter(Boolean);
    if (m && typeof m === 'object') return Object.keys(m);
    return ['defence', 'stroke', 'loft'];
  }
  function validShotMode(mode) {
    return shotModesList().indexOf(mode) >= 0 ? mode : 'stroke';
  }
  function formatsList() {
    var f = GCC.FORMATS, out = [];
    var wk = { 2: 3, 5: 5, 10: 10, 20: 10 };
    if (Array.isArray(f)) f.forEach(function (x) {
      var overs = typeof x === 'number' ? x : x && (x.overs || x.oversLimit);
      if (overs) out.push({ overs: overs, wickets: (x && x.wickets) || wk[overs] || 10 });
    });
    if (!out.length) out = [2, 5, 10, 20].map(function (o) { return { overs: o, wickets: wk[o] }; });
    return out;
  }
  var GENERIC_NAMES = [
    ['A. Rao', 'V. Menon', 'K. Iyer', 'S. Patil', 'R. Khan', 'D. Bose', 'N. Verma', 'P. Singh', 'M. Das', 'T. Nair', 'J. Kulkarni'],
    ['B. Carter', 'L. Smith', 'O. Brown', 'E. Taylor', 'H. Wilson', 'C. Davies', 'F. Evans', 'G. Thomas', 'I. Roberts', 'W. Walker', 'Y. Wright'],
    ['Z. Ahmed', 'U. Farooq', 'Q. Sheikh', 'X. Iqbal', 'A. Malik', 'V. Hussain', 'K. Raza', 'S. Anwar', 'R. Butt', 'D. Aslam', 'N. Tariq'],
    ['P. Fernando', 'M. Perera', 'T. Silva', 'J. Bandara', 'K. Mendis', 'R. Jayasuriya', 'S. Kumara', 'D. Herath', 'N. Fernando', 'A. Mathews', 'C. Karunaratne']
  ];
  var GENERIC_ROLES = ['Opener', 'Opener', 'Batter', 'Batter', 'Keeper', 'All-rounder', 'All-rounder', 'Bowler', 'Bowler', 'Bowler', 'Bowler'];
  function fallbackPlayers(teamIdx) {
    var names = GENERIC_NAMES[teamIdx % GENERIC_NAMES.length];
    return names.map(function (name, i) {
      var bowler = i >= 7, all = i === 5 || i === 6;
      return {
        name: name, role: GENERIC_ROLES[i],
        bat: bowler ? 38 + ((i * 7) % 18) : 92 - i * 5,
        bowl: bowler ? 88 - (i - 7) * 4 : all ? 72 - (i - 5) * 6 : 30 + ((i * 11) % 20),
        hand: i % 4 === 2 ? 'L' : 'R',
        style: bowler ? (i % 2 ? 'Spin' : 'Fast') : all ? 'Medium' : '—'
      };
    });
  }
  var FALLBACK_PITCHES = [
    { type: 'Flat deck', weather: 'Sunny, light breeze', parPerOver: 11, desc: 'A batting paradise — true bounce, small margin for bowlers. Par is high; defend with yorkers and slower balls.' },
    { type: 'Green top', weather: 'Overcast, humid', parPerOver: 7.5, desc: 'Grass and cloud: the ball will seam and swing early. Bowl first if you can; leave well outside off.' },
    { type: 'Dry turner', weather: 'Hot and dry', parPerOver: 8, desc: 'Dusty surface, grip for the spinners. Sweep and use your feet; bowl spin into a trap field.' },
    { type: 'Two-paced', weather: 'Partly cloudy', parPerOver: 8.5, desc: 'Bounce varies — some balls hold up. Cutters and cross-seam are gold; time it, do not force it.' },
    { type: 'Hard and bouncy', weather: 'Clear skies', parPerOver: 9.5, desc: 'Carry and bounce for the quicks. Pull and cut score; the bouncer is a real weapon.' }
  ];
  function fallbackPitch() {
    var p = FALLBACK_PITCHES[Math.floor(Math.random() * FALLBACK_PITCHES.length)];
    return { type: p.type, label: p.type, weather: p.weather, parPerOver: p.parPerOver, desc: p.desc };
  }
  function emptyCardInnings(team) {
    return { team: team, batting: [], bowling: [], fow: [], total: 0, wickets: 0, balls: 0 };
  }
  function ensureV5Local() {
    if (!match) return;
    if (typeof GCC.ensureV5 === 'function') { try { GCC.ensureV5(match); } catch (e) {} }
    normalizeMatchData();
    if (!match.pitch || typeof match.pitch !== 'object') {
      match.pitch = (typeof GCC.generatePitch === 'function')
        ? (function () { try { return GCC.generatePitch(); } catch (e) { return fallbackPitch(); } })()
        : fallbackPitch();
    }
    if (!Array.isArray(match.players) || match.players.length !== 2 ||
        !Array.isArray(match.players[0]) || !match.players[0].length) {
      match.players = [fallbackPlayers(0), fallbackPlayers(1)];
    }
    if (typeof match.strikerIdx !== 'number') match.strikerIdx = 0;
    if (typeof match.nonStrikerIdx !== 'number') match.nonStrikerIdx = 1;
    if (typeof match.bowlerIdx !== 'number') match.bowlerIdx = defaultBowlerIdx();
    if (!match.card || typeof match.card !== 'object') {
      match.card = { innings: [emptyCardInnings(match.batting), emptyCardInnings(GCC.bowlingIndex(match))] };
    }
    if (!match.toss || typeof match.toss !== 'object') match.toss = { caller: match.mode === 'online' ? 1 : 0, call: null, result: null, winner: null, choice: null };
  }
  function defaultBowlerIdx() {
    if (!match || !match.players) return 10;
    var xi = match.players[GCC.bowlingIndex(match)] || [];
    var best = Math.min(10, xi.length - 1), bestRating = -1;
    xi.forEach(function (pl, i) {
      if (pl && typeof pl.bowl === 'number' && pl.bowl > bestRating) { bestRating = pl.bowl; best = i; }
    });
    return best;
  }
  function playerAt(teamIdx, idx) {
    if (!match || !match.players || !match.players[teamIdx]) return null;
    return match.players[teamIdx][idx] || null;
  }
  function strikerPlayer() { return playerAt(match.batting, match.strikerIdx || 0); }
  function nonStrikerPlayer() { return playerAt(match.batting, match.nonStrikerIdx == null ? 1 : match.nonStrikerIdx); }
  function bowlerPlayer() { return playerAt(GCC.bowlingIndex(match), match.bowlerIdx == null ? 10 : match.bowlerIdx); }

  /* Scorecard adapter: read state.card in whatever shape state.js
     uses; fall back to players + totals. Returns innings list with
     {team, batting:[{name,runs,balls,fours,sixes,out,dismissal}],
      bowling:[{name,balls,runs,wickets}], fow:[...], total, wickets, balls} */
  function dismissalText(how) {
    return { bowled: 'bowled', caught: 'caught', lbw: 'lbw', runout: 'run out',
      stumped: 'stumped', hitwicket: 'hit wicket' }[how] || how;
  }
  function cardInningsList() {
    var out = [];
    if (!match) return out;
    var card = match.card || {};
    var raw = Array.isArray(card.innings) ? card.innings
      : Array.isArray(card) ? card : null;
    if (raw) {
      raw.forEach(function (inn, i) {
        if (!inn || typeof inn !== 'object') return;
        var battingRaw = inn.batting || inn.batters || inn.bat || [];
        var bowlingRaw = inn.bowling || inn.bowlers || inn.bowl || [];
        // state.js card: batting/bowling are objects keyed by player idx.
        function keyedList(raw) {
          if (Array.isArray(raw)) return raw;
          return Object.keys(raw || {}).sort(function (a, b) { return a - b; })
            .map(function (k) { var e = {}; var src = raw[k] || {}; for (var key in src) e[key] = src[key]; e.idx = Number(k); return e; });
        }
        battingRaw = keyedList(battingRaw);
        bowlingRaw = keyedList(bowlingRaw);
        var team = typeof inn.team === 'number' ? inn.team
          : i === 0 && match.firstInnings ? match.firstInnings.team
          : i === 0 ? match.batting : GCC.bowlingIndex(match);
        var batting = (Array.isArray(battingRaw) ? battingRaw : []).map(function (b) {
          if (!b) return null;
          return {
            name: b.name || (playerAt(team, b.idx != null ? b.idx : b.playerIdx) || {}).name || 'Batter',
            runs: b.runs || 0, balls: b.balls || 0,
            fours: b.fours || b['4s'] || 0, sixes: b.sixes || b['6s'] || 0,
            out: !!(b.out || b.dismissal || b.howOut || b.how),
            dismissal: b.dismissal || b.howOut || b.outText || (b.how ? dismissalText(b.how) : '')
          };
        }).filter(Boolean);
        var bowling = (Array.isArray(bowlingRaw) ? bowlingRaw : []).map(function (b) {
          if (!b) return null;
          return {
            name: b.name || (playerAt(team === 0 ? 1 : 0, b.idx != null ? b.idx : b.playerIdx) || {}).name || 'Bowler',
            balls: typeof b.balls === 'number' ? b.balls : Math.round((b.overs || 0) * 6),
            runs: b.runs || b.runsConceded || 0, wickets: b.wickets || 0
          };
        }).filter(Boolean);
        var fowRaw = inn.fow || inn.fallOfWickets || inn.fall_of_wickets || [];
        var fow = (Array.isArray(fowRaw) ? fowRaw : []).map(function (f) {
          if (!f) return null;
          if (typeof f === 'string') return { text: f };
          return {
            score: f.score != null ? f.score : f.runs, wkt: f.wkt || f.wicket || f.wickets,
            player: typeof f.player === 'number'
              ? ((playerAt(team, f.player) || {}).name || '') : (f.player || f.name || ''),
            over: f.over != null ? f.over : f.overs
          };
        }).filter(Boolean);
        if (i === match.innings - 1 && !batting.length) {
          [strikerPlayer(), nonStrikerPlayer()].forEach(function (pl) {
            if (pl) batting.push({ name: pl.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: '' });
          });
        }
        if (i === match.innings - 1 && !bowling.length && bowlerPlayer()) {
          bowling.push({ name: bowlerPlayer().name, balls: 0, runs: 0, wickets: 0 });
        }
        var hasData = batting.length || bowling.length || inn.total || inn.runs || (inn.extras && inn.extras.total);
        if (!hasData && i > 0 && match.innings === 1) return;
        out.push({
          team: team, batting: batting, bowling: bowling, fow: fow,
          extras: inn.extras || null,
          total: inn.total != null ? inn.total : inn.runs != null ? inn.runs
            : i === match.innings - 1 ? match.runs
            : i === 0 && match.firstInnings ? match.firstInnings.runs
            : batting.reduce(function (a, b) { return a + b.runs; }, 0) +
              (inn.extras ? inn.extras.total || 0 : 0),
          wickets: inn.wickets != null ? inn.wickets
            : i === match.innings - 1 ? match.wickets
            : i === 0 && match.firstInnings ? match.firstInnings.wickets
            : batting.filter(function (b) { return b.out; }).length,
          balls: inn.balls != null ? inn.balls
            : i === match.innings - 1 ? match.balls
            : i === 0 && match.firstInnings ? match.firstInnings.balls
            : bowling.reduce(function (a, b) { return a + b.balls; }, 0)
        });
      });
    }
    if (!out.length) {
      // No usable card yet: show the current pair + bowler.
      var inn = emptyCardInnings(match.batting);
      inn.total = match.runs; inn.wickets = match.wickets; inn.balls = match.balls;
      [strikerPlayer(), nonStrikerPlayer()].forEach(function (pl) {
        if (pl) inn.batting.push({ name: pl.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: '' });
      });
      var bp = bowlerPlayer();
      if (bp) inn.bowling.push({ name: bp.name, balls: 0, runs: 0, wickets: 0 });
      out.push(inn);
    }
    return out;
  }
  function battingFiguresFor(name) {
    var list = cardInningsList();
    var inn = list[match.innings - 1] || list[list.length - 1];
    if (!inn) return null;
    for (var i = 0; i < inn.batting.length; i++) if (inn.batting[i].name === name) return inn.batting[i];
    return null;
  }
  function bowlingFiguresFor(name) {
    var list = cardInningsList();
    var inn = list[match.innings - 1] || list[list.length - 1];
    if (!inn) return null;
    for (var i = 0; i < inn.bowling.length; i++) if (inn.bowling[i].name === name) return inn.bowling[i];
    return null;
  }
  /* Local card/striker tracking — only when state.js has no ensureV5
     (i.e. it is not maintaining card/indices itself). */
  function trackOutcomeLocally(outcome) {
    if (typeof GCC.ensureV5 === 'function' || !match) return;
    ensureV5Local();
    var innIdx = match.innings - 1;
    if (!match.card.innings[innIdx]) match.card.innings[innIdx] = emptyCardInnings(match.batting);
    var inn = match.card.innings[innIdx];
    inn.team = match.batting;
    function batEntry(idx) {
      var pl = playerAt(match.batting, idx);
      var name = pl ? pl.name : 'Batter ' + (idx + 1);
      for (var i = 0; i < inn.batting.length; i++) if (inn.batting[i].name === name) return inn.batting[i];
      var e = { name: name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: '' };
      inn.batting.push(e);
      return e;
    }
    function bowlEntry() {
      var pl = bowlerPlayer();
      var name = pl ? pl.name : 'Bowler';
      for (var i = 0; i < inn.bowling.length; i++) if (inn.bowling[i].name === name) return inn.bowling[i];
      var e = { name: name, balls: 0, runs: 0, wickets: 0 };
      inn.bowling.push(e);
      return e;
    }
    var striker = batEntry(match.strikerIdx || 0);
    batEntry(match.nonStrikerIdx == null ? 1 : match.nonStrikerIdx);
    var bowler = bowlEntry();
    var batRuns = outcome.extra ? 0 : outcome.runs;
    if (outcome.extra !== 'wide') striker.balls += 1;
    striker.runs += batRuns;
    if (batRuns === 4) striker.fours += 1;
    if (batRuns === 6) striker.sixes += 1;
    if (outcome.legal) bowler.balls += 1;
    bowler.runs += outcome.runs;
    if (outcome.wicket && outcome.dismissal !== 'runout') bowler.wickets += 1;
    if (outcome.wicket) {
      striker.out = true;
      striker.dismissal = outcome.dismissal === 'bowled' ? 'b ' + bowler.name
        : outcome.dismissal === 'caught' ? 'c & b ' + bowler.name
        : outcome.dismissal === 'runout' ? 'run out'
        : outcome.dismissal === 'lbw' ? 'lbw b ' + bowler.name : 'out';
      inn.fow.push({
        score: match.runs, wkt: match.wickets, player: striker.name,
        over: GCC.oversText(match.balls)
      });
    }
    inn.total = match.runs; inn.wickets = match.wickets; inn.balls = match.balls;
    // Strike rotation + new batter + bowler rotation.
    var crossed = outcome.runs % 2 === 1;
    if (crossed) {
      var tmp = match.strikerIdx; match.strikerIdx = match.nonStrikerIdx; match.nonStrikerIdx = tmp;
    }
    if (outcome.wicket && match.wickets < match.wicketsLimit) {
      var used = Math.max(match.strikerIdx || 0, match.nonStrikerIdx || 0);
      // New batter replaces the dismissed striker (after any crossing).
      match.strikerIdx = Math.min(10, used + 1);
      batEntry(match.strikerIdx);
    }
    if (outcome.legal && match.balls % 6 === 0 && match.balls > 0 && match.phase === 'playing') {
      var t2 = match.strikerIdx; match.strikerIdx = match.nonStrikerIdx; match.nonStrikerIdx = t2;
      var xi = match.players[GCC.bowlingIndex(match)] || [];
      var next = match.bowlerIdx, guard = 0;
      do { next = (next + 1) % Math.max(1, xi.length); guard++; }
      while (guard < 12 && xi[next] && typeof xi[next].bowl === 'number' && xi[next].bowl < 55);
      match.bowlerIdx = next;
    }
  }
  function commentaryText(outcome) {
    if (typeof GCC.commentaryFor === 'function') {
      try {
        var c = GCC.commentaryFor(outcome, match);
        if (typeof c === 'string' && c) return c;
        if (c && typeof c.text === 'string' && c.text) return c.text;
      } catch (e) {}
    }
    return outcome.commentary || '';
  }

  var keysDown = {};
  var timers = [];
  function setTimer(fn, ms) {
    var id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  /* ---------------- Generic UI helpers ---------------- */
  function showPanel(panel) {
    PANELS.forEach(function (p) { p.classList.toggle('hidden', p !== panel); });
    scene.menuMode = (panel === els.menu || panel === els.setup || panel === els.tossPanel || panel === els.pitchPanel || panel === els.orderPanel);
  }
  function showControls(bar) {
    CONTROL_BARS.forEach(function (b) { b.classList.toggle('hidden', b !== bar); });
    requestAnimationFrame(updateReserve);
  }
  function updateReserve() {
    var visible = CONTROL_BARS.filter(function (b) { return !b.classList.contains('hidden'); })[0];
    scene.reserveBottom = 64; // bottom score strip
    els.commentary.style.bottom = '';
    var live = !!(match && match.phase === 'playing');
    if (els.fieldDiagramWrap) els.fieldDiagramWrap.classList.toggle('hidden', !live);
    if (els.rotateHint) {
      var portrait = window.innerHeight > window.innerWidth;
      els.rotateHint.classList.toggle('hidden', !(live && portrait && !rotateHintDismissed));
    }
  }
  var toastTimer = null;
  function toast(msg, info) {
    els.toast.textContent = msg;
    els.toast.classList.toggle('info', !!info);
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.add('hidden'); }, 4200);
  }
  var bannerTimer = null;
  function showBanner(text, cls, sub) {
    if (!text) return;
    els.bannerText.textContent = text;
    if (els.bannerSub) els.bannerSub.textContent = sub || '';
    els.bannerText.className = cls || '';
    els.banner.classList.remove('hidden');
    // Restart the pop animation.
    els.bannerText.style.animation = 'none';
    void els.bannerText.offsetWidth;
    els.bannerText.style.animation = '';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { els.banner.classList.add('hidden'); }, 1500);
  }
  var timingTimer = null;
  function showTimingFeedback(text, cls) {
    if (!text) return;
    els.timingFeedback.textContent = text;
    els.timingFeedback.className = cls || '';
    els.timingFeedback.style.animation = 'none';
    void els.timingFeedback.offsetWidth;
    els.timingFeedback.style.animation = '';
    clearTimeout(timingTimer);
    timingTimer = setTimeout(function () { els.timingFeedback.classList.add('hidden'); }, 1500);
  }
  var commentaryHistory = [];
  function setCommentary(text) {
    if (!text) { els.commentary.classList.add('hidden'); return; }
    if (commentaryHistory[commentaryHistory.length - 1] !== text) {
      commentaryHistory.push(text);
      if (commentaryHistory.length > 4) commentaryHistory.shift();
    }
    if (els.commentaryLatest) {
      els.commentaryLatest.textContent = text;
      els.commentaryHistory.textContent = commentaryHistory.slice(0, -1).join('  ·  ');
    } else els.commentary.textContent = text;
    els.commentary.classList.remove('hidden');
    updateReserve();
  }
  var timingStripTimer = null;
  function showTimingStrip(timingMs, label) {
    if (!els.timingStrip) return;
    var t = typeof timingMs === 'number' ? GCC.clamp(timingMs, -420, 420) : 0;
    var pct = 50 + (t / 420) * 50;
    els.timingMarker.style.left = pct + '%';
    els.timingStripLabel.textContent = label ||
      (Math.abs(t) <= 45 ? 'PERFECT' : t < 0 ? 'EARLY ' + Math.abs(Math.round(t)) + 'ms' : 'LATE ' + Math.round(t) + 'ms');
    els.timingStrip.classList.remove('hidden');
    clearTimeout(timingStripTimer);
    timingStripTimer = setTimeout(function () { els.timingStrip.classList.add('hidden'); }, 2600);
  }
  var rotateHintDismissed = false;
  var confirmCallback = null;
  function askConfirm(title, text, cb) {
    els.confirmTitle.textContent = title;
    els.confirmText.textContent = text;
    confirmCallback = cb;
    els.confirm.classList.remove('hidden');
  }
  els.btnConfirmYes.addEventListener('click', function () {
    els.confirm.classList.add('hidden');
    GCC.audio.click();
    if (confirmCallback) confirmCallback(true);
    confirmCallback = null;
  });
  els.btnConfirmNo.addEventListener('click', function () {
    els.confirm.classList.add('hidden');
    GCC.audio.click();
    if (confirmCallback) confirmCallback(false);
    confirmCallback = null;
  });

  function bindSegmented(containerId, attr, onPick) {
    var container = $(containerId);
    container.addEventListener('click', function (e) {
      var btn = e.target.closest('.seg');
      if (!btn) return;
      container.querySelectorAll('.seg').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      GCC.audio.unlock(); GCC.audio.click();
      onPick(btn.dataset[attr], btn);
    });
  }
  function setSegmented(containerId, attr, value) {
    $(containerId).querySelectorAll('.seg').forEach(function (b) {
      b.classList.toggle('active', String(b.dataset[attr]) === String(value));
    });
  }

  /* ---------------- Mute (sessionStorage only, like everything else) ---------------- */
  var MUTE_KEY = 'gully-cricket-clash:muted';
  function loadMuted() {
    try { return sessionStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
  }
  function applyMuted(m) {
    GCC.audio.setMuted(m);
    els.btnMute.textContent = m ? '🔇' : '🔊';
    try { sessionStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch (e) {}
    if (match) { match.muted = m; GCC.storage.save(match); }
  }
  els.btnMute.addEventListener('click', function () {
    GCC.audio.unlock();
    applyMuted(!GCC.audio.isMuted());
    if (!GCC.audio.isMuted()) GCC.audio.click();
  });
  /* ---------------- Graphics quality (sessionStorage only) ---------------- */
  var GRAPHICS_KEY = 'gully-cricket-clash:graphics';
  function loadGraphics() {
    try {
      var v = sessionStorage.getItem(GRAPHICS_KEY);
      return ['auto', 'high', 'medium', 'low'].indexOf(v) >= 0 ? v : 'auto';
    } catch (e) { return 'auto'; }
  }
  function applyGraphics(setting, announce) {
    try { sessionStorage.setItem(GRAPHICS_KEY, setting); } catch (e) {}
    var sel = $('graphics-quality');
    if (sel && sel.value !== setting) sel.value = setting;
    if (GCC.render3d && GCC.render3d.setQuality) {
      var q = GCC.render3d.setQuality(setting);
      if (announce) toast('Graphics: ' + setting + ' (' + q.tier + ')', true);
    } else if (announce) {
      toast('Graphics: ' + setting + ' (applies to the 3D view)', true);
    }
  }
  (function wireGraphics() {
    var sel = $('graphics-quality');
    if (!sel) return;
    sel.value = loadGraphics();
    sel.addEventListener('change', function () {
      GCC.audio.unlock();
      applyGraphics(sel.value, true);
      GCC.audio.click();
    });
  })();
  function buildGuide() {
    var shotsBody = document.querySelector('#guide-shots tbody');
    if (shotsBody && !shotsBody.children.length) {
      GCC.SHOT_COMBOS.forEach(function (c) {
        var tr = document.createElement('tr');
        var touch = c.touch
          .replace(/FRONT\s*\+\s*(swipe\s*)?/, 'Joystick ▲ FRONT + swipe ')
          .replace(/BACK\s*\+\s*(swipe\s*)?/, 'Joystick ▼ BACK + swipe ');
        [c.name, c.keys, touch, c.best].forEach(function (text, i) {
          var td = document.createElement('td');
          if (i === 1 || i === 2) td.className = 'keys';
          td.textContent = text;
          tr.appendChild(td);
        });
        shotsBody.appendChild(tr);
      });
      var extra = [
        ['Defence mode', 'E select · double-tap/hold E = block', 'Tap Defence, swipe any way · double-tap/hold Defence = instant block', 'Good length / yorker you must survive'],
        ['Stroke mode', 'Space straight · arrows', 'Tap Stroke, swipe direction', 'Placement along the ground'],
        ['Loft mode', 'Shift select + arrow', 'Tap Loft, swipe direction', 'Full balls / spin in the slot — six or out!'],
        ['Leave', 'L', 'Tap on the pitch', 'Wide balls outside off stump'],
        ['Move in crease', 'Hold A / D', 'Joystick ◀ ▶ (or drag before release)', 'Across to flick/sweep · back away to cut/drive'],
        ['Footwork', 'Hold W front / S back', 'Joystick ▲ FRONT / ▼ BACK', 'Front to full, back to short'],
        ['Run / stay', 'R / T', 'RUN/STAY chips or swipe ↑', 'Push for the extra run — or be run out!'],
        ['Fielding', 'Arrows/WASD + Space throw · V dive', 'Drag to chase · tap THROW · DIVE chip', 'Cut off the run, hit the stumps']
      ];
      extra.forEach(function (row) {
        var tr = document.createElement('tr');
        row.forEach(function (text, i) {
          var td = document.createElement('td');
          if (i === 1 || i === 2) td.className = 'keys';
          td.textContent = text;
          tr.appendChild(td);
        });
        shotsBody.appendChild(tr);
      });
    }
    var varBody = document.querySelector('#guide-variations tbody');
    if (varBody && !varBody.children.length) {
      variationsList().forEach(function (v) {
        var tr = document.createElement('tr');
        [v.name, v.kind === 'spin' ? 'Spin' : 'Pace', v.desc || ''].forEach(function (text) {
          var td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        varBody.appendChild(tr);
      });
    }
    var fieldsBody = document.querySelector('#guide-fields tbody');
    if (fieldsBody && !fieldsBody.children.length) {
      GCC.FIELD_PRESETS.forEach(function (f) {
        var tr = document.createElement('tr');
        [f.icon + ' ' + f.name, f.desc, f.bestFor].forEach(function (text) {
          var td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        fieldsBody.appendChild(tr);
      });
    }
  }
  function openGuide() {
    GCC.audio.unlock(); GCC.audio.click();
    buildGuide();
    els.help.classList.remove('hidden');
    try { sessionStorage.setItem('gully-cricket-clash:guide-seen', '1'); } catch (e) {}
  }
  els.btnHelp.addEventListener('click', openGuide);
  if (els.btnGuideMenu) els.btnGuideMenu.addEventListener('click', openGuide);
  els.btnHelpClose.addEventListener('click', function () { GCC.audio.click(); els.help.classList.add('hidden'); });

  /* ---------------- Setup screen ---------------- */
  function renderTeamGrid(containerId, selectedCode, onPick) {
    var container = $(containerId);
    container.innerHTML = '';
    GCC.TEAMS.forEach(function (team) {
      var btn = document.createElement('button');
      btn.className = 'team-chip' + (team.code === selectedCode ? ' selected' : '');
      btn.setAttribute('aria-label', team.name);
      var jersey = document.createElement('span');
      jersey.className = 'jersey';
      jersey.style.background = 'linear-gradient(180deg,' + team.primary + ' 58%,' + team.trim + ' 58%,' + team.trim + ' 72%,' + team.dark + ' 72%)';
      var name = document.createElement('span');
      name.className = 'tname';
      name.textContent = team.name;
      btn.appendChild(jersey); btn.appendChild(name);
      btn.addEventListener('click', function () { GCC.audio.unlock(); GCC.audio.click(); onPick(team.code); });
      container.appendChild(btn);
    });
  }

  function refreshSetupUI() {
    var mode = setup.mode;
    els.setupError.classList.add('hidden');
    els.blockOnline.classList.toggle('hidden', mode !== 'online');
    els.blockDifficulty.classList.toggle('hidden', mode !== 'computer');
    var isGuest = mode === 'online' && setup.onlineRole === 'guest';
    els.blockTeamB.classList.toggle('hidden', mode === 'online');
    els.blockSettings.classList.toggle('hidden', isGuest);
    els.blockBatFirst.classList.toggle('hidden', isGuest);
    els.joinCodeRow.classList.toggle('hidden', !isGuest);

    if (mode === 'computer') {
      els.setupTitle.textContent = 'Vs Computer';
      els.labelTeamA.textContent = 'Your team';
      els.labelTeamB.textContent = 'Computer team';
      els.firstA.textContent = 'Me'; els.firstB.textContent = 'Computer';
      els.btnStart.textContent = 'Start Match ▶';
    } else if (mode === 'local') {
      els.setupTitle.textContent = 'Same Device — 2 Players';
      els.labelTeamA.textContent = 'Player 1 team';
      els.labelTeamB.textContent = 'Player 2 team';
      els.firstA.textContent = 'Player 1'; els.firstB.textContent = 'Player 2';
      els.btnStart.textContent = 'Start Match ▶';
    } else {
      els.setupTitle.textContent = 'Online Room Code';
      els.labelTeamA.textContent = 'Your team';
      els.firstA.textContent = 'Me'; els.firstB.textContent = 'Opponent';
      els.onlineHint.textContent = isGuest
        ? 'Enter the code your friend shared. They choose the match settings.'
        : 'You\'ll get a code to share with your friend. You choose the match settings.';
      els.btnStart.textContent = guestNeedsTeamPick ? 'Confirm Team ▶'
        : isGuest ? 'Join Room ▶' : 'Create Room ▶';
    }
    renderTeamGrid('teams-a', setup.teamA, function (code) {
      setup.teamA = code;
      if (setup.mode !== 'online' && setup.teamB === code) {
        setup.teamB = GCC.TEAMS.filter(function (t) { return t.code !== code; })[0].code;
      }
      refreshSetupUI(); previewSceneTeams();
    });
    renderTeamGrid('teams-b', setup.teamB, function (code) {
      setup.teamB = code;
      if (setup.teamA === code) {
        setup.teamA = GCC.TEAMS.filter(function (t) { return t.code !== code; })[0].code;
      }
      refreshSetupUI(); previewSceneTeams();
    });
  }

  function previewSceneTeams() {
    if (match) return;
    scene.battingTeam = GCC.teamByCode(setup.teamA);
    scene.bowlingTeam = GCC.teamByCode(setup.mode === 'online' ? (setup.teamA === 'AUS' ? 'IND' : 'AUS') : setup.teamB);
  }

  function openSetup(mode) {
    setup.mode = mode;
    guestNeedsTeamPick = false;
    refreshSetupUI();
    previewSceneTeams();
    showPanel(els.setup);
    showControls(null);
  }

  document.querySelectorAll('.mode-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      GCC.audio.unlock(); GCC.audio.click();
      openSetup(btn.dataset.mode);
    });
  });
  els.btnSetupBack.addEventListener('click', function () {
    GCC.audio.click();
    if (guestNeedsTeamPick) { // cancelling a team re-pick leaves the room
      leaveToMenu(true);
      return;
    }
    showPanel(els.menu);
  });

  bindSegmented('online-role', 'role', function (role) { setup.onlineRole = role; refreshSetupUI(); });
  bindSegmented('overs-preset', 'overs', function (v) {
    els.customOversRow.classList.toggle('hidden', v !== 'custom');
    els.customWicketsRow.classList.toggle('hidden', v !== 'custom' &&
      $('wickets-preset').querySelector('.seg.active') &&
      $('wickets-preset').querySelector('.seg.active').dataset.wickets !== 'custom');
    if (v !== 'custom') {
      setup.overs = parseInt(v, 10);
      var fmt = formatsList().filter(function (f) { return f.overs === setup.overs; })[0];
      if (fmt) { setup.wickets = fmt.wickets; setSegmented('wickets-preset', 'wickets', fmt.wickets); }
    }
  });
  bindSegmented('wickets-preset', 'wickets', function (v) {
    els.customWicketsRow.classList.toggle('hidden', v !== 'custom');
    if (v !== 'custom') setup.wickets = parseInt(v, 10);
  });
  bindSegmented('difficulty', 'diff', function (v) { setup.difficulty = v; });
  bindSegmented('bat-first', 'first', function (v) { setup.batFirst = v; });

  function readMatchSettings() {
    var overs = setup.overs, wickets = setup.wickets;
    if (!$('custom-overs-row').classList.contains('hidden')) {
      overs = GCC.clamp(parseInt(els.inputCustomOvers.value, 10) || 2, 1, 20);
    }
    if (!$('custom-wickets-row').classList.contains('hidden')) {
      wickets = GCC.clamp(parseInt(els.inputCustomWickets.value, 10) || 3, 1, 10);
    }
    return { overs: overs, wickets: wickets };
  }

  function setupError(msg) {
    els.setupError.textContent = msg;
    els.setupError.classList.remove('hidden');
  }

  els.btnStart.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (guestNeedsTeamPick) {
      // Re-send chosen team to the host on the existing connection.
      guestNeedsTeamPick = false;
      if (lobby) { lobby.myTeam = setup.teamA; GCC.storage.save(lobby); }
      GCC.net.send({ type: 'hello', team: setup.teamA });
      showLobby('Waiting for the host to start…', false);
      return;
    }
    if (setup.mode === 'online') {
      if (setup.onlineRole === 'host') startOnlineHost();
      else startOnlineGuest();
    } else {
      startLocalMatch();
    }
  });

  /* ---------------- Match helpers ---------------- */
  function teamOf(index) { return GCC.teamByCode(match.teamCodes[index]); }
  function playerLabel(index) {
    if (!match) return '';
    if (match.mode === 'local') return index === 0 ? 'Player 1' : 'Player 2';
    if (match.mode === 'computer') return index === 0 ? 'You' : 'Computer';
    return index === match.myIndex ? 'You' : 'Opponent';
  }
  function iAmBatting() { return match && match.myIndex !== null && match.batting === match.myIndex; }
  function iAmBowling() { return match && match.myIndex !== null && GCC.bowlingIndex(match) === match.myIndex; }
  function humanBatting() {
    if (!match) return false;
    if (match.mode === 'local') return true;
    return iAmBatting();
  }
  function humanBowling() {
    if (!match) return false;
    if (match.mode === 'local') return true;
    return iAmBowling();
  }

  function syncSceneTeams() {
    if (!match) return;
    scene.battingTeam = teamOf(match.batting);
    scene.bowlingTeam = teamOf(GCC.bowlingIndex(match));
    // V5: pitch surface + player identity for scene/render.
    scene.pitch = match.pitch || null;
    scene.players = match.players || null;
    scene.batting = match.batting;
    scene.strikerIdx = match.strikerIdx;
    scene.nonStrikerIdx = match.nonStrikerIdx;
    scene.bowlerIdx = match.bowlerIdx;
    scene.phase2 = match.phase;
    if (match.phase === 'result' && match.result) scene.result = match.result;
  }

  function updateHUD() {
    if (!match) { els.hud.classList.add('hidden'); return; }
    syncSceneTeams();
    els.hud.classList.remove('hidden');
    var batTeam = teamOf(match.batting);
    els.hudBatTeam.textContent = batTeam.code + ' · ' + playerLabel(match.batting);
    els.hudScore.textContent = match.runs + '/' + match.wickets;
    els.hudOvers.textContent = '(' + GCC.oversText(match.balls) + ' / ' + match.oversLimit + ' ov)';
    var sub = 'Innings ' + match.innings + ' · ' + teamOf(GCC.bowlingIndex(match)).code + ' bowling';
    if (match.innings === 2 && match.target != null) {
      var need = GCC.runsNeeded(match), left = GCC.ballsLeft(match);
      sub = 'Target ' + match.target + ' · Need ' + need + ' off ' + left + (left === 1 ? ' ball' : ' balls');
    }
    if (match.freeHit) sub += ' · FREE HIT';
    els.hudSub.textContent = sub;
    if (els.hudSpeed) {
      els.hudSpeed.textContent = scene.lastSpeedKmh ? '⚡ ' + scene.lastSpeedKmh + ' km/h' : '';
    }
    if (els.hudRrr) {
      if (match.innings === 2 && match.target != null && GCC.ballsLeft(match) > 0) {
        els.hudRrr.textContent = 'RRR ' + (GCC.runsNeeded(match) / (GCC.ballsLeft(match) / 6)).toFixed(2);
      } else if (match.balls > 0) {
        els.hudRrr.textContent = 'CRR ' + (match.runs / (match.balls / 6)).toFixed(2);
      } else els.hudRrr.textContent = '';
    }
    if (els.btnWagon) els.btnWagon.classList.remove('hidden');
    ensureV5Local();
    var sp = strikerPlayer(), nsp = nonStrikerPlayer(), bp = bowlerPlayer();
    function figText(pl, isBowler) {
      if (!pl) return '';
      if (isBowler) {
        var bf = bowlingFiguresFor(pl.name);
        return '🎯 ' + pl.name + (bf ? ' ' + GCC.oversText(bf.balls) + '-' + bf.runs + '-' + bf.wickets : '');
      }
      var f = battingFiguresFor(pl.name);
      return pl.name + (f ? ' ' + f.runs + ' (' + f.balls + ')' : '');
    }
    if (els.hudStriker) els.hudStriker.textContent = sp ? figText(sp, false) + ' *' : '';
    if (els.hudNonStriker) els.hudNonStriker.textContent = nsp ? figText(nsp, false) : '';
    if (els.hudBowler) els.hudBowler.textContent = bp ? figText(bp, true) : '';
    if (els.hudTarget) {
      els.hudTarget.textContent = match.innings === 2 && match.target != null
        ? 'Target ' + match.target : match.pitch ? 'Par ' + match.pitch.parPerOver + '/ov' : '';
    }
    if (els.btnScorecard) els.btnScorecard.classList.remove('hidden');
    scene.scoreText = batTeam.code + ' ' + match.runs + '/' + match.wickets;
    scene.scoreSub = match.innings === 2 && match.target != null
      ? 'Need ' + GCC.runsNeeded(match) + ' off ' + GCC.ballsLeft(match)
      : GCC.oversText(match.balls) + ' / ' + match.oversLimit + ' overs';
    scene.matchKey = match.mode + ':' + match.teamCodes.join('-') + ':' + match.innings;
    els.hudBalls.innerHTML = '';
    match.overBalls.forEach(function (chip) {
      var span = document.createElement('span');
      span.className = 'ball-chip' + (chip === '4' ? ' four' : chip === '6' ? ' six'
        : chip === 'W' ? ' wicket' : (chip === 'wd' || chip === 'nb') ? ' extra' : '');
      span.textContent = chip;
      els.hudBalls.appendChild(span);
    });
  }

  function saveMatch() { if (match) { match.creaseX = turn.creaseX; GCC.storage.save(match); } }

  /* ---------------- Wagon wheel & pitch map ---------------- */
  function drawWagon(canvasEl) {
    if (!canvasEl || !canvasEl.getContext) return;
    var g = canvasEl.getContext('2d');
    if (!g || !g.clearRect) return;
    var W = canvasEl.width, H = canvasEl.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#2f8a3e';
    g.beginPath(); g.ellipse(cx, cy, R, R, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(cx, cy, R - 3, R - 3, 0, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1;
    [0.38, 0.68].forEach(function (f) {
      g.beginPath(); g.ellipse(cx, cy, R * f, R * f, 0, 0, Math.PI * 2); g.stroke();
    });
    // Pitch (striker at bottom centre of the strip).
    g.fillStyle = '#e8cd92';
    g.fillRect(cx - 5, cy - R * 0.34, 10, R * 0.68);
    var sx = cx, sy = cy + R * 0.3;
    normalizeMatchData();
    var colors = ['#ffb703', '#7ec8e3'];
    var counts = [0, 0];
    if (match) {
      match.wagon.forEach(function (entries, idx) {
        entries.forEach(function (e) {
          if (!e || typeof e.sector !== 'number') return;
          counts[idx] += 1;
          var rad = e.sector * Math.PI / 180;
          var len = e.runs >= 6 ? R * 1.02 : e.runs >= 4 ? R * 0.94
            : e.runs >= 2 ? R * 0.68 : e.runs >= 1 ? R * 0.5 : R * 0.3;
          var ex = sx + Math.sin(rad) * len;
          var ey = sy - Math.cos(rad) * len;
          g.strokeStyle = e.wicket ? '#ef476f' : colors[idx];
          g.lineWidth = e.runs >= 4 ? 3.5 : 2.2;
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
          g.fillStyle = e.wicket ? '#ef476f' : colors[idx];
          g.beginPath(); g.arc(ex, ey, e.wicket ? 4.5 : 3.5, 0, Math.PI * 2); g.fill();
        });
      });
    }
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(sx, sy, 4, 0, Math.PI * 2); g.fill();
    if (els.wagonLegend && canvasEl === els.wagonCanvas) {
      els.wagonLegend.textContent = match
        ? '🟡 ' + match.teamCodes[0] + ' (' + counts[0] + ' shots) · 🔵 ' +
          match.teamCodes[1] + ' (' + counts[1] + ' shots) · 🔴 wicket'
        : 'Where the runs went';
    }
  }
  function drawPitchMap(canvasEl) {
    if (!canvasEl || !canvasEl.getContext) return;
    var g = canvasEl.getContext('2d');
    if (!g || !g.clearRect) return;
    var W = canvasEl.width, H = canvasEl.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#d9ba7c'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(47,138,62,0.55)';
    g.fillRect(0, 0, W * 0.14, H); g.fillRect(W * 0.86, 0, W * 0.14, H);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
    [0.1, 0.9].forEach(function (f) {
      g.beginPath(); g.moveTo(W * 0.14, H * f); g.lineTo(W * 0.86, H * f); g.stroke();
    });
    g.fillStyle = '#f2c14e';
    g.fillRect(W / 2 - 9, H * 0.93, 18, 5);
    normalizeMatchData();
    var typeColors = { fast: '#ef476f', yorker: '#ffb703', bouncer: '#fb8500', spin: '#7ec8e3' };
    if (match) {
      match.pitchMap.forEach(function (d) {
        if (!d || typeof d.aimX !== 'number') return;
        var px = W / 2 + (d.aimX / 0.95) * (W / 2 - 6);
        var py = H * 0.92 - clamp01(d.aimY) * H * 0.82;
        g.fillStyle = typeColors[d.type] || '#ffffff';
        g.beginPath(); g.arc(px, py, 4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1; g.stroke();
      });
    }
  }
  function refreshWagonViews() {
    drawWagon(els.wagonCanvas);
    drawPitchMap(els.pitchCanvas);
    drawPitchMap(els.pitchMap);
  }
  if (els.btnWagon) els.btnWagon.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    refreshWagonViews();
    els.panelWagon.classList.remove('hidden');
  });
  if (els.btnWagonClose) els.btnWagonClose.addEventListener('click', function () {
    GCC.audio.click();
    els.panelWagon.classList.add('hidden');
  });

  /* ---------------- Scorecard overlay ---------------- */
  function renderScorecardInto(container) {
    if (!container || !match) return;
    ensureV5Local();
    container.innerHTML = '';
    var list = cardInningsList();
    if (!list.length) {
      container.innerHTML = '<p class="scorecard-empty">No scorecard yet — play a ball first.</p>';
      return;
    }
    list.forEach(function (inn) {
      var wrap = document.createElement('div');
      wrap.className = 'scorecard-innings';
      var h = document.createElement('h3');
      h.textContent = teamOf(inn.team).name + ' — ' + inn.total + '/' + inn.wickets +
        ' (' + GCC.oversText(inn.balls) + ' ov)';
      wrap.appendChild(h);
      function table(headers, rows) {
        var t = document.createElement('table');
        t.className = 'scorecard-table';
        var thead = document.createElement('thead');
        var htr = document.createElement('tr');
        headers.forEach(function (hd, i) {
          var th = document.createElement('th');
          th.textContent = hd;
          if (i > 0) th.className = 'num';
          htr.appendChild(th);
        });
        thead.appendChild(htr); t.appendChild(thead);
        var tbody = document.createElement('tbody');
        rows.forEach(function (r) {
          var tr = document.createElement('tr');
          if (r.notout) tr.className = 'notout';
          r.cells.forEach(function (c, i) {
            var td = document.createElement('td');
            td.textContent = c;
            if (i > 0) td.className = 'num';
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        t.appendChild(tbody);
        return t;
      }
      if (inn.batting.length) {
        wrap.appendChild(table(['Batter', 'R', 'B', '4s', '6s'], inn.batting.map(function (b) {
          return {
            notout: !b.out,
            cells: [b.name + (b.out ? (b.dismissal ? '  ' + b.dismissal : '  out') : '  not out'),
              String(b.runs), String(b.balls), String(b.fours), String(b.sixes)]
          };
        })));
      }
      if (inn.bowling.length) {
        wrap.appendChild(table(['Bowler', 'O', 'R', 'W'], inn.bowling.map(function (b) {
          return { cells: [b.name, GCC.oversText(b.balls), String(b.runs), String(b.wickets)] };
        })));
      }
      if (inn.extras && inn.extras.total) {
        var ex = document.createElement('p');
        ex.className = 'scorecard-fow';
        ex.textContent = 'Extras: ' + inn.extras.total +
          ' (wides ' + (inn.extras.wides || 0) + ', no-balls ' + (inn.extras.noballs || 0) + ')';
        wrap.appendChild(ex);
      }
      if (inn.fow.length) {
        var fow = document.createElement('p');
        fow.className = 'scorecard-fow';
        fow.textContent = 'Fall of wickets: ' + inn.fow.map(function (f) {
          return f.text || ((f.wkt || '?') + '-' + (f.score != null ? f.score : '?') +
            ' (' + (f.player || '') + (f.over != null ? ', ' + f.over + ' ov' : '') + ')');
        }).join(' · ');
        wrap.appendChild(fow);
      }
      container.appendChild(wrap);
    });
  }
  if (els.btnScorecard) els.btnScorecard.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    renderScorecardInto(els.scorecardBody);
    els.scorecardPanel.classList.remove('hidden');
  });
  if (els.btnScorecardClose) els.btnScorecardClose.addEventListener('click', function () {
    GCC.audio.click();
    els.scorecardPanel.classList.add('hidden');
  });
  if (els.btnRotateDismiss) els.btnRotateDismiss.addEventListener('click', function () {
    rotateHintDismissed = true;
    els.rotateHint.classList.add('hidden');
  });

  function beginMatch() {
    clearTimers();
    normalizeMatchData();
    cancelReplay();
    clearInteractive();
    intentionalLeave = false;
    reconnectAttempts = 0;
    els.btnLeave.classList.remove('hidden');
    ensureV5Local();
    syncSceneTeams();
    updateHUD();
    saveMatch();
    if (match.phase === 'toss') { showToss(); return; }
    if (match.phase === 'pitch') { showPitch(); return; }
    if (match.phase === 'order') { showOrder(); return; }
    if (match.phase === 'break') { showBreak(); return; }
    if (match.phase === 'result') { showResult(); return; }
    match.phase = 'playing';
    showPanel(null);
    nextBall();
  }


  /* ================= V5 flow: toss -> pitch -> order -> match ================= */
  var flowTimeout = null;
  var orderReadyMine = false;
  function clearFlowTimeout() { if (flowTimeout) { clearTimeout(flowTimeout); flowTimeout = null; } }
  function tossCaller() { return match.mode === 'online' ? 1 : 0; }
  function tossStage() {
    var t = match.toss || {};
    if (t.choice) return 'done';
    if (typeof t.winner === 'number') return 'choice';
    return 'call';
  }
  function iCanCallToss() {
    if (match.mode === 'online') return match.role === 'guest';
    return true; // computer: you call; local: Player 1 calls
  }
  function iCanChooseToss() {
    var winner = match.toss && match.toss.winner;
    if (typeof winner !== 'number') return false;
    if (match.mode === 'online') return winner === match.myIndex;
    if (match.mode === 'computer') return winner === 0;
    return true; // local: winner chooses (pass prompt first if P2)
  }
  function applyTossLocal(call) {
    ensureV5Local();
    var caller = tossCaller();
    var coin = Math.random() < 0.5 ? 'heads' : 'tails';
    var winner = null;
    if (typeof GCC.applyToss === 'function') {
      try {
        match.toss = match.toss || {};
        match.toss.caller = caller;
        GCC.applyToss(match, call, coin);
        if (match.toss && (match.toss.winner === 0 || match.toss.winner === 1)) winner = match.toss.winner;
      } catch (e) { winner = null; }
    }
    if (winner === null) winner = coin === call ? caller : 1 - caller;
    match.toss = match.toss || {};
    match.toss.caller = caller;
    match.toss.call = call;
    match.toss.coin = coin;
    match.toss.result = coin;
    match.toss.winner = winner;
    match.toss.stage = 'choice';
    match.phase = 'toss';
    saveMatch();
    return winner;
  }
  function chooseTossLocal(choice) {
    ensureV5Local();
    var winner = match.toss.winner;
    if (typeof GCC.chooseToss === 'function') {
      try { GCC.chooseToss(match, choice); } catch (e) {}
    }
    match.batting = choice === 'bat' ? winner : 1 - winner;
    match.toss.choice = choice;
    match.toss.stage = 'done';
    match.phase = 'pitch';
    match.strikerIdx = 0; match.nonStrikerIdx = 1;
    match.bowlerIdx = defaultBowlerIdx();
    if (match.fieldByTeam) match.fieldPreset = match.fieldByTeam[GCC.bowlingIndex(match)];
    scene.fieldPreset = match.fieldPreset || 'balanced';
    syncSceneTeams();
    saveMatch();
  }
  function aiTossChoiceLocal() {
    if (typeof GCC.aiTossChoice === 'function') {
      try {
        var c = GCC.aiTossChoice(match);
        if (c === 'bat' || c === 'bowl') return c;
        if (c && (c.choice === 'bat' || c.choice === 'bowl')) return c.choice;
      } catch (e) {}
    }
    var type = match.pitch && match.pitch.type ? String(match.pitch.type).toLowerCase() : '';
    if (type.indexOf('green') >= 0 || type.indexOf('seam') >= 0) return 'bowl';
    return Math.random() < 0.78 ? 'bat' : 'bowl';
  }
  function showToss() {
    clearFlowTimeout();
    ensureV5Local();
    showControls(null);
    showPanel(els.tossPanel);
    updateHUD();
    renderToss(false);
    // Online host timeouts: never stall on a silent guest.
    if (match.mode === 'online' && match.role === 'host') {
      if (tossStage() === 'call') {
        flowTimeout = setTimeout(function () {
          if (match && match.phase === 'toss' && tossStage() === 'call') hostResolveTossCall('heads');
        }, 20000);
      } else if (tossStage() === 'choice' && match.toss.winner === 1) {
        flowTimeout = setTimeout(function () {
          if (match && match.phase === 'toss' && tossStage() === 'choice') hostResolveTossChoice('bat');
        }, 20000);
      }
    }
  }
  function renderToss(animate) {
    var t = match.toss || {};
    var stage = tossStage();
    els.tossCoin.classList.toggle('show-tails', t.coin === 'tails' || t.result === 'tails');
    if (animate) {
      els.tossCoin.classList.remove('flipping');
      void els.tossCoin.offsetWidth;
      els.tossCoin.classList.add('flipping');
    }
    els.tossCallRow.classList.toggle('hidden', stage !== 'call' || !iCanCallToss());
    els.tossChoiceRow.classList.add('hidden');
    if (stage === 'call') {
      var caller = tossCaller();
      els.tossText.textContent = match.mode === 'online'
        ? (iCanCallToss() ? 'You call it — heads or tails?' : 'Your opponent is calling…')
        : match.mode === 'local'
          ? 'Player 1 (' + teamOf(0).name + ') — call heads or tails.'
          : 'You call it — heads or tails?';
      els.tossStatus.textContent = teamOf(caller).name + ' to call · ' +
        teamOf(0).name + ' vs ' + teamOf(1).name + ' · ' + match.oversLimit + ' overs';
    } else if (stage === 'choice') {
      var winner = t.winner;
      els.tossText.textContent = '🪙 It\'s ' + (t.coin || t.result || '') + '! ' +
        teamOf(winner).name + ' win the toss.';
      els.tossStatus.textContent = match.mode === 'computer' && winner !== 0
        ? 'Computer is deciding…'
        : iCanChooseToss() ? playerLabel(winner) + ' — bat or bowl first?'
        : 'Waiting for ' + playerLabel(winner) + ' to choose…';
      if (iCanChooseToss() && !(match.mode === 'computer' && winner !== 0)) {
        els.tossChoiceRow.classList.remove('hidden');
      }
    }
  }
  function afterTossFlip() {
    renderToss(true);
    GCC.audio.whistle();
    var winner = match.toss.winner;
    setTimer(function () {
      if (!match || match.phase !== 'toss') return;
      if (match.mode === 'computer' && winner !== 0) {
        var choice = aiTossChoiceLocal();
        els.tossStatus.textContent = 'Computer chooses to ' + choice + ' first.';
        setTimer(function () {
          if (!match || match.phase !== 'toss') return;
          chooseTossLocal(choice);
          showPitch();
        }, 800);
        return;
      }
      if (match.mode === 'local' && winner === 1 && !match.toss.passed) {
        els.passTitle.textContent = 'Pass to Player 2';
        els.passText.textContent = teamOf(1).name + ' won the toss — Player 2, choose bat or bowl. Player 1, no peeking!';
        showPanel(els.pass);
        passCallback = function () {
          match.toss.passed = true; saveMatch();
          showPanel(els.tossPanel); renderToss(false);
        };
        return;
      }
      renderToss(false);
      if (match.mode === 'online' && match.role === 'host') showTossTimeoutsOnly();
    }, 950);
  }
  function showTossTimeoutsOnly() {
    clearFlowTimeout();
    if (match.mode === 'online' && match.role === 'host' &&
        tossStage() === 'choice' && match.toss.winner === 1) {
      flowTimeout = setTimeout(function () {
        if (match && match.phase === 'toss' && tossStage() === 'choice') hostResolveTossChoice('bat');
      }, 20000);
    }
  }
  function hostResolveTossCall(call) {
    clearFlowTimeout();
    applyTossLocal(call === 'tails' ? 'tails' : 'heads');
    GCC.net.send({ type: 'toss_result', state: guestCopy(match) });
    afterTossFlip();
  }
  function hostResolveTossChoice(choice) {
    clearFlowTimeout();
    chooseTossLocal(choice === 'bowl' ? 'bowl' : 'bat');
    GCC.net.send({ type: 'phase_sync', state: guestCopy(match) });
    showPitch();
  }
  function onTossCall(call) {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'toss' || tossStage() !== 'call' || !iCanCallToss()) return;
    if (match.mode === 'online') { // guest calls, host flips
      els.tossCallRow.classList.add('hidden');
      els.tossStatus.textContent = 'You called ' + call + ' — flipping…';
      GCC.net.send({ type: 'toss_call', call: call });
      return;
    }
    applyTossLocal(call);
    afterTossFlip();
  }
  function onTossChoice(choice) {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'toss' || tossStage() !== 'choice' || !iCanChooseToss()) return;
    if (match.mode === 'online' && match.role === 'guest') {
      els.tossChoiceRow.classList.add('hidden');
      els.tossStatus.textContent = 'You chose to ' + choice + ' first — waiting for the pitch report…';
      GCC.net.send({ type: 'toss_choice', choice: choice });
      return;
    }
    if (match.mode === 'online' && match.role === 'host') { hostResolveTossChoice(choice); return; }
    chooseTossLocal(choice);
    showPitch();
  }
  if (els.btnTossHeads) els.btnTossHeads.addEventListener('click', function () { onTossCall('heads'); });
  if (els.btnTossTails) els.btnTossTails.addEventListener('click', function () { onTossCall('tails'); });
  if (els.btnTossBat) els.btnTossBat.addEventListener('click', function () { onTossChoice('bat'); });
  if (els.btnTossBowl) els.btnTossBowl.addEventListener('click', function () { onTossChoice('bowl'); });

  function showPitch() {
    clearFlowTimeout();
    ensureV5Local();
    showControls(null);
    showPanel(els.pitchPanel);
    syncSceneTeams();
    updateHUD();
    var pitch = match.pitch || {};
    var par = typeof pitch.parPerOver === 'number' ? pitch.parPerOver : null;
    els.pitchReport.innerHTML = '';
    function card(label, value) {
      var d = document.createElement('div');
      d.className = 'pitch-card';
      var l = document.createElement('div'); l.className = 'pitch-label'; l.textContent = label;
      var v = document.createElement('div'); v.className = 'pitch-value'; v.textContent = value;
      d.appendChild(l); d.appendChild(v);
      els.pitchReport.appendChild(d);
    }
    card('Pitch', pitch.label || pitch.type || 'True surface');
    card('Weather', pitch.weather || 'Clear');
    card('Par score', par != null ? Math.round(par * match.oversLimit) + ' (' + par + '/over)' : '—');
    card('Batting first', teamOf(match.batting).name);
    var desc = document.createElement('p');
    desc.className = 'pitch-desc';
    desc.textContent = pitch.desc || '';
    els.pitchReport.appendChild(desc);
    var guestWaiting = match.mode === 'online' && match.role === 'guest';
    els.btnPitchContinue.disabled = guestWaiting;
    els.btnPitchContinue.textContent = guestWaiting ? 'Waiting for host…' : 'See the teams ▶';
    els.pitchStatus.textContent = match.toss && typeof match.toss.winner === 'number'
      ? teamOf(match.toss.winner).name + ' won the toss and chose to ' + (match.toss.choice || 'bat') + ' first.'
      : teamOf(match.batting).name + ' bat first.';
    if (match.mode === 'online' && match.role === 'host') {
      flowTimeout = setTimeout(function () {
        if (match && match.phase === 'pitch') advanceFromPitch();
      }, 25000);
    }
  }
  function advanceFromPitch() {
    clearFlowTimeout();
    match.phase = 'order';
    if (!Array.isArray(match.orderReady)) match.orderReady = [false, false];
    orderReadyMine = false;
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'phase_sync', state: guestCopy(match) });
    }
    showOrder();
  }
  if (els.btnPitchContinue) els.btnPitchContinue.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'pitch') return;
    if (match.mode === 'online' && match.role === 'guest') return;
    advanceFromPitch();
  });

  function editableOrderTeam(teamIdx) {
    if (match.mode === 'local') return true;
    if (match.mode === 'computer') return teamIdx === 0;
    return teamIdx === match.myIndex;
  }
  function showOrder() {
    clearFlowTimeout();
    ensureV5Local();
    showControls(null);
    showPanel(els.orderPanel);
    updateHUD();
    renderOrder();
    if (match.mode === 'online' && match.role === 'host') {
      flowTimeout = setTimeout(function () {
        if (match && match.phase === 'order') startPlayingFromOrder();
      }, 40000);
    }
  }
  function renderOrder() {
    els.orderTeams.innerHTML = '';
    [0, 1].forEach(function (teamIdx) {
      var wrap = document.createElement('div');
      wrap.className = 'order-team';
      var h = document.createElement('h3');
      h.textContent = teamOf(teamIdx).name + ' (' + playerLabel(teamIdx) + ')' +
        (teamIdx === match.batting ? ' · batting first' : ' · bowling first');
      wrap.appendChild(h);
      var list = document.createElement('ol');
      list.className = 'order-list';
      (match.players[teamIdx] || []).forEach(function (pl, i) {
        var li = document.createElement('li');
        li.className = 'order-row';
        var num = document.createElement('span'); num.className = 'order-num'; num.textContent = i + 1;
        var name = document.createElement('span'); name.className = 'order-name'; name.textContent = pl.name;
        var meta = document.createElement('span'); meta.className = 'order-meta';
        meta.textContent = pl.role + ' · ' + (pl.hand === 'L' ? 'LHB' : 'RHB') +
          ' · Bat ' + pl.bat + ' · Bowl ' + pl.bowl + (pl.style && pl.style !== '—' ? ' · ' + pl.style : '');
        li.appendChild(num); li.appendChild(name); li.appendChild(meta);
        if (editableOrderTeam(teamIdx)) {
          var move = document.createElement('span'); move.className = 'order-move';
          [['▲', -1], ['▼', 1]].forEach(function (pair) {
            var b = document.createElement('button');
            b.textContent = pair[0];
            b.setAttribute('aria-label', 'Move ' + pl.name + (pair[1] < 0 ? ' up' : ' down'));
            b.disabled = (pair[1] < 0 && i === 0) || (pair[1] > 0 && i === match.players[teamIdx].length - 1);
            b.addEventListener('click', function () { moveInOrder(teamIdx, i, pair[1]); });
            move.appendChild(b);
          });
          li.appendChild(move);
        }
        list.appendChild(li);
      });
      wrap.appendChild(list);
      els.orderTeams.appendChild(wrap);
    });
    var ready = Array.isArray(match.orderReady) ? match.orderReady : [false, false];
    els.orderStatus.textContent = match.mode === 'online'
      ? (orderReadyMine || ready[match.myIndex]
          ? 'You are ready — waiting for your opponent…'
          : 'Reorder your XI with ▲▼, then confirm. Both players must confirm.')
      : match.mode === 'local'
        ? 'Both players: reorder your XI with ▲▼ (pass the device), then confirm.'
        : 'Reorder your XI with ▲▼, then confirm. The computer XI is shown for scouting.';
    els.btnOrderConfirm.disabled = !!(match.mode === 'online' && (orderReadyMine || ready[match.myIndex]));
    els.btnOrderConfirm.textContent = els.btnOrderConfirm.disabled ? 'Waiting for opponent…' : 'Confirm & play ▶';
  }
  function moveInOrder(teamIdx, idx, delta) {
    if (!match || match.phase !== 'order' || !editableOrderTeam(teamIdx)) return;
    var xi = match.players[teamIdx];
    var j = idx + delta;
    if (j < 0 || j >= xi.length) return;
    var tmp = xi[idx]; xi[idx] = xi[j]; xi[j] = tmp;
    GCC.audio.unlock(); GCC.audio.click();
    saveMatch();
    renderOrder();
    if (match.mode === 'online') {
      if (match.role === 'host') {
        GCC.net.send({ type: 'order_sync', state: guestCopy(match) });
      } else {
        GCC.net.send({
          type: 'order_update', team: teamIdx,
          names: xi.map(function (pl) { return pl.name; })
        });
      }
    }
  }
  function startPlayingFromOrder() {
    clearFlowTimeout();
    match.phase = 'playing';
    match.strikerIdx = 0; match.nonStrikerIdx = 1; match.nextBatterIdx = 2;
    match.bowlerIdx = defaultBowlerIdx();
    if (match.fieldByTeam) match.fieldPreset = match.fieldByTeam[GCC.bowlingIndex(match)];
    scene.fieldPreset = match.fieldPreset || 'balanced';
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'state_sync', state: guestCopy(match) });
    }
    showPanel(null);
    syncSceneTeams();
    updateHUD();
    toast(teamOf(match.batting).name + ' to bat — play!', true);
    nextBall();
  }
  if (els.btnOrderConfirm) els.btnOrderConfirm.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'order') return;
    if (match.mode === 'online') {
      orderReadyMine = true;
      if (!Array.isArray(match.orderReady)) match.orderReady = [false, false];
      match.orderReady[match.myIndex] = true;
      saveMatch();
      renderOrder();
      if (match.role === 'guest') {
        GCC.net.send({ type: 'order_ready' });
      } else if (match.orderReady[0] && match.orderReady[1]) {
        startPlayingFromOrder();
      }
      return;
    }
    startPlayingFromOrder();
  });

  /* ---------------- Turn flow ---------------- */
  function nextBall() {
    if (!match || match.phase !== 'playing') return;
    clearTimers();
    turn.resolved = false;
    turn.shotTaken = false;
    turn.awaitingShot = false;
    turn.aiShot = null;
    turn.ballSeq = match.ballSeq + 1;
    scene.phase = 'idle';
    scene.phaseStart = performance.now();
    scene.outcome = null;
    scene.shotDirection = null;
    scene.swingStartedAt = 0;
    scene.celebrate = false;
    scene.showTimingRing = false;
    scene.shotLoft = false;
    scene.showLandingMarker = false;
    scene.showAimMarker = false;
    scene.shotId = null; scene.shotFoot = null; scene.shotDir = null;
    scene.interactive = false; scene.replay = false; scene.runAttempt = false;
    scene.fielding = { active: false, dx: 0, dz: 0, dive: false, quality: 0 };
    cancelReplay();
    clearInteractive();
    turn.creaseX = 0; turn.remoteCreaseX = 0; turn.moveDir = 0;
    turn.aim = { x: 0, y: 0.52 }; // fresh aim marker each ball
    scene.creaseX = 0;
    if (match.fieldByTeam) match.fieldPreset = match.fieldByTeam[GCC.bowlingIndex(match)];
    scene.fieldPreset = match.fieldPreset || 'balanced';
    scene.prevWicket = !!(match.lastOutcome && match.lastOutcome.wicket);
    drawFieldMap();
    hideReleaseMeter();
    syncSceneTeams();
    updateHUD();
    showPanel(null);

    var bowlerIdx = GCC.bowlingIndex(match);
    if (match.mode === 'local') {
      // Pass-and-play: cover screen so the batsman can't see the delivery choice.
      showControls(null);
      els.passTitle.textContent = 'Pass to ' + playerLabel(bowlerIdx);
      els.passText.textContent = teamOf(bowlerIdx).name + ' to bowl. ' +
        playerLabel(match.batting) + ', no peeking at the delivery!';
      showPanel(els.pass);
      passCallback = function () { showPanel(null); showBowlingControls(); };
    } else if (match.mode === 'computer') {
      if (humanBowling()) {
        showBowlingControls();
      } else {
        // Computer sets its field first so fielders jog into place,
        // while the batsman can already move in the crease.
        var aiField = GCC.aiField(match);
        GCC.setFieldPreset(match, aiField);
        scene.fieldPreset = aiField;
        saveMatch();
        showBattingControls('Computer bowling · ' + GCC.fieldPresetById(aiField).name +
          ' field — joystick to move, pick Defence/Stroke/Loft, swipe to hit!');
        setTimer(function () { startDelivery(aiDeliveryV5()); }, 900);
      }
    } else { // online
      if (iAmBowling()) {
        showBowlingControls();
      } else {
        showBattingControls('Opponent setting field & variation — joystick to move, pick a mode, swipe to hit!');
      }
    }
  }

  var passCallback = null;
  els.btnPassReady.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (passCallback) { var cb = passCallback; passCallback = null; cb(); }
  });

  function showWaiting(text) {
    els.waitingText.textContent = text;
    showControls(els.controlsWaiting);
  }
  function aimLengthName(y) {
    return y < 0.14 ? 'yorker' : y < 0.38 ? 'full' : y < 0.68 ? 'good length' : y < 0.9 ? 'short' : 'bouncer length';
  }
  function aimLineName(x) {
    return x < -0.52 ? 'wide outside off' : x < -0.3 ? 'outside off'
      : x < -0.13 ? 'off stump' : x <= 0.13 ? 'at the stumps'
      : x <= 0.32 ? 'leg stump' : x <= 0.52 ? 'down leg' : 'wide down leg';
  }
  function updateAimUI() {
    var x = turn.aim.x, y = turn.aim.y;
    if (els.aimMarker) {
      els.aimMarker.style.left = ((x - GCC.AIM_X_MIN) / (GCC.AIM_X_MAX - GCC.AIM_X_MIN) * 100) + '%';
      els.aimMarker.style.top = ((1 - y) * 88 + 6) + '%';
    }
    if (els.aimReadout) {
      els.aimReadout.textContent = 'Aim: ' + aimLengthName(y) + ', ' + aimLineName(x);
    }
    setSegmented('bowl-line', 'line', GCC.lineFromAimX(x));
    setSegmented('bowl-length', 'length', GCC.lengthFromAimY(y));
  }
  function setAim(x, y) {
    turn.aim.x = GCC.clamp(x, GCC.AIM_X_MIN, GCC.AIM_X_MAX);
    turn.aim.y = GCC.clamp(y, 0, 1);
    turn.delivery.line = GCC.lineFromAimX(turn.aim.x);
    turn.delivery.length = GCC.lengthFromAimY(turn.aim.y);
    updateAimUI();
    updateDeliveryPreview();
  }
  function currentFieldPreset() {
    if (match && match.fieldByTeam) return match.fieldByTeam[GCC.bowlingIndex(match)] || 'balanced';
    return (match && match.fieldPreset) || scene.fieldPreset || 'balanced';
  }
  function drawFieldMap() {
    drawFieldInto(els.fieldMap);
    drawFieldInto(els.fieldDiagram);
    var preset0 = GCC.fieldPresetById(scene.fieldPreset || currentFieldPreset());
    if (els.fieldDiagramLabel) els.fieldDiagramLabel.textContent = preset0.icon + ' ' + preset0.name + ' field';
  }
  function drawFieldInto(c) {
    if (!c || !c.getContext) return;
    var g = c.getContext('2d');
    if (!g || !g.clearRect) return;
    var W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#2f8a3e';
    g.beginPath(); g.ellipse(cx, cy, cx - 3, cy - 3, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(cx, cy, cx - 5, cy - 5, 0, 0, Math.PI * 2); g.stroke();
    // Pitch (vertical, striker at bottom).
    g.fillStyle = '#e8cd92';
    g.fillRect(cx - 4, cy - 24, 8, 48);
    var preset = GCC.fieldPresetById(scene.fieldPreset || currentFieldPreset());
    function dot(x, z, color, r) {
      var px = cx + (x / 68) * (cx - 8);
      var py = cy - (z / 74) * (cy - 8);
      g.fillStyle = color;
      g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.stroke();
    }
    preset.positions.forEach(function (pos) { dot(pos.x, pos.z, '#ffb703', 4); });
    dot(0.3, -12.7, '#ffffff', 3.5); // keeper
    dot(0, -9.15, '#ef476f', 4); // striker
    dot(-0.4, 10.3, '#7ec8e3', 3.5); // bowler
    if (els.fieldMapLabel) els.fieldMapLabel.textContent = '🧭 ' + preset.icon + ' ' + preset.name;
  }
  function setFieldUI(presetId, sync) {
    var preset = GCC.fieldPresetById(presetId);
    scene.fieldPreset = preset.id;
    if (els.bowlField) {
      els.bowlField.querySelectorAll('.seg').forEach(function (b) {
        b.classList.toggle('active', b.dataset.field === preset.id);
      });
    }
    drawFieldMap();
    if (match && humanBowling()) {
      if (!match.fieldByTeam) match.fieldByTeam = ['balanced', 'balanced'];
      match.fieldByTeam[GCC.bowlingIndex(match)] = preset.id;
      match.fieldPreset = preset.id;
      saveMatch();
      if (sync && match.mode === 'online') {
        GCC.net.send({ type: 'field', field: preset.id });
      }
    }
    return preset.id;
  }
  function buildFieldButtons() {
    if (!els.bowlField || els.bowlField.children.length) return;
    GCC.FIELD_PRESETS.forEach(function (f) {
      var btn = document.createElement('button');
      btn.className = 'seg';
      btn.dataset.field = f.id;
      btn.textContent = f.icon + ' ' + f.name;
      btn.title = f.desc;
      btn.addEventListener('click', function () {
        GCC.audio.unlock(); GCC.audio.click();
        setFieldUI(f.id, true);
        toast('Field: ' + f.name + ' — ' + f.desc, true);
      });
      els.bowlField.appendChild(btn);
    });
  }
  function updateDeliveryPreview() {
    scene.delivery = buildDelivery(turn.power);
    scene.delivery.field = scene.fieldPreset;
    scene.aim = { x: turn.aim.x, y: turn.aim.y };
    scene.showAimMarker = !els.controlsBowling.classList.contains('hidden');
    scene.showLandingMarker = true;
  }
  function variationType(v) {
    if (!v) return 'fast';
    if (v.kind === 'spin') return 'spin';
    if (v.id === 'yorker') return 'yorker';
    if (v.id === 'bouncer') return 'bouncer';
    return 'fast';
  }
  function variationSlower(v) {
    return !!v && ['slower', 'off-cutter', 'leg-cutter', 'knuckle', 'slower-ball'].indexOf(v.id) >= 0;
  }
  function buildVariationWheel() {
    if (!els.variationWheel || els.variationWheel.children.length) return;
    [['pace', 'PACE'], ['spin', 'SPIN']].forEach(function (group) {
      var row = document.createElement('div');
      row.className = 'variation-group';
      var label = document.createElement('span');
      label.className = 'variation-group-label';
      label.textContent = group[1];
      row.appendChild(label);
      variationsList().filter(function (v) { return (v.kind || 'pace') === group[0]; })
        .forEach(function (v) {
          var btn = document.createElement('button');
          btn.className = 'variation-btn';
          btn.dataset.variation = v.id;
          btn.textContent = v.name;
          btn.title = v.desc || v.name;
          btn.addEventListener('click', function () {
            GCC.audio.unlock(); GCC.audio.click();
            setVariation(v.id, true);
          });
          row.appendChild(btn);
        });
      els.variationWheel.appendChild(row);
    });
  }
  function setVariation(id, adjustAim) {
    var v = variationById(id);
    turn.variation = v.id;
    turn.delivery.type = variationType(v);
    turn.slower = variationSlower(v);
    if (els.variationWheel) {
      els.variationWheel.querySelectorAll('.variation-btn').forEach(function (b) {
        b.classList.toggle('selected', b.dataset.variation === v.id);
      });
    }
    if (els.variationDesc) {
      els.variationDesc.textContent = v.name + ' — ' + (v.desc || '');
    }
    setSegmented('bowl-type', 'type', turn.delivery.type);
    if (els.btnSlower) {
      els.btnSlower.classList.toggle('active', turn.slower);
      els.btnSlower.setAttribute('aria-pressed', String(turn.slower));
    }
    if (adjustAim) {
      if (v.id === 'yorker') setAim(turn.aim.x, Math.min(turn.aim.y, 0.08));
      else if (v.id === 'bouncer') setAim(turn.aim.x, Math.max(turn.aim.y, 0.88));
      else updateDeliveryPreview();
    } else updateDeliveryPreview();
    return v;
  }
  function buildDelivery(power) {
    var v = variationById(turn.variation);
    var d = GCC.deliveryFromAim(turn.aim.x, turn.aim.y, variationType(v), variationSlower(v));
    d.variation = v.id;
    d.power = clamp01(typeof power === 'number' ? power : turn.power);
    d.field = currentFieldPreset();
    return d;
  }
  function aiDeliveryV5() {
    var d = GCC.aiDelivery(match);
    if (!d.variation) {
      var pool = variationsList().filter(function (v) {
        return variationType(v) === d.type && variationSlower(v) === !!d.slower;
      });
      if (!pool.length) pool = variationsList().filter(function (v) { return variationType(v) === d.type; });
      d.variation = pool.length ? pool[Math.floor(Math.random() * pool.length)].id : 'stock';
    }
    if (typeof d.power !== 'number') {
      d.power = Math.round(clamp01(0.35 + (typeof d.release === 'number' ? d.release : 0.7) * 0.55) * 100) / 100;
    }
    return d;
  }
  function showBowlingControls() {
    buildFieldButtons();
    buildVariationWheel();
    setVariation(turn.variation, false);
    showControls(els.controlsBowling);
    els.btnBowl.textContent = 'BOWL ▶';
    els.btnBowl.classList.remove('releasing');
    setFieldUI(currentFieldPreset(), false);
    updateAimUI();
    updateDeliveryPreview();
    drawPitchMap(els.pitchMap);
    setCommentary(match && match.freeHit
      ? 'Free hit! The batsman can swing freely.'
      : playerLabel(GCC.bowlingIndex(match)) + ' to bowl — aim, pick a variation, set your field.');
  }
  function showBattingControls(prompt) {
    if (prompt) els.battingPrompt.textContent = prompt;
    showControls(els.controlsBatting);
    updateCreaseUI();
  }
  function updateCreaseUI() {
    if (els.creaseDot) {
      var pct = (turn.creaseX - GCC.CREASE_MIN) / (GCC.CREASE_MAX - GCC.CREASE_MIN) * 100;
      els.creaseDot.style.left = pct + '%';
    }
    var footNow = (typeof keysDown !== 'undefined' && keysDown.w) ? 'front'
      : (typeof keysDown !== 'undefined' && keysDown.s) ? 'back' : turn.footwork;
    if (els.btnFootFront) {
      els.btnFootFront.classList.toggle('active', footNow === 'front');
      els.btnFootFront.setAttribute('aria-pressed', String(footNow === 'front'));
    }
    if (els.btnFootBack) {
      els.btnFootBack.classList.toggle('active', footNow === 'back');
      els.btnFootBack.setAttribute('aria-pressed', String(footNow === 'back'));
    }
    if (els.joystickFootLabel) {
      els.joystickFootLabel.textContent = footNow === 'front' ? 'FRONT ▲'
        : footNow === 'back' ? 'BACK ▼' : 'AUTO';
    }
  }
  function setShotMode(mode, sync) {
    turn.shotMode = validShotMode(mode);
    if (els.modeBtns) els.modeBtns.forEach(function (b) {
      var on = b.dataset.shotMode === turn.shotMode;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (sync && match && match.mode === 'online' && humanBatting()) {
      GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100,
        foot: currentFootwork(), mode: turn.shotMode });
    }
  }
  function instantDefend() {
    if (!match || match.phase !== 'playing' || !humanBatting()) return false;
    if (scene.phase !== 'delivery' || !turn.awaitingShot || turn.shotTaken) return false;
    return playShotCombo('defend', performance.now(), { mode: 'defence', power: 0.15 });
  }
  if (els.modeBtns) els.modeBtns.forEach(function (btn) {
    var mode = btn.dataset.shotMode;
    btn.addEventListener('click', function () {
      GCC.audio.unlock(); GCC.audio.click();
      setShotMode(mode, true);
    });
    if (mode === 'defence') {
      // Double-tap or hold while ball live = instant defend.
      btn.addEventListener('pointerdown', function () {
        var now = performance.now();
        if (now - turn.lastDefenceTapAt < 420) {
          turn.lastDefenceTapAt = 0;
          instantDefend();
          return;
        }
        turn.lastDefenceTapAt = now;
        clearTimeout(turn.defenceHoldTimer);
        turn.defenceHoldTimer = setTimeout(function () { instantDefend(); }, 380);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
        btn.addEventListener(ev, function () { clearTimeout(turn.defenceHoldTimer); });
      });
    }
  });

  /* Bowling selection UI */
  bindSegmented('bowl-line', 'line', function (v) { setAim(parseInt(v, 10) * 0.27, turn.aim.y); });
  bindSegmented('bowl-length', 'length', function (v) {
    var aimY = v === 'yorker' ? 0.05 : v === 'full' ? 0.27 : v === 'short' ? 0.84 : 0.52;
    if (v === 'yorker' && turn.delivery.type !== 'spin') { turn.delivery.type = 'yorker'; setSegmented('bowl-type', 'type', 'yorker'); }
    if (v === 'short' && turn.delivery.type === 'yorker') { turn.delivery.type = 'bouncer'; setSegmented('bowl-type', 'type', 'bouncer'); }
    setAim(turn.aim.x, aimY);
  });
  bindSegmented('bowl-type', 'type', function (v) {
    turn.delivery.type = v;
    var matchVar = { fast: 'stock', yorker: 'yorker', bouncer: 'bouncer', spin: 'off-spin' }[v];
    if (matchVar) setVariation(matchVar, false);
    if (v === 'yorker') setAim(turn.aim.x, Math.min(turn.aim.y, 0.1));
    else if (v === 'bouncer') setAim(turn.aim.x, Math.max(turn.aim.y, 0.86));
    else updateDeliveryPreview();
  });
  function setSlower(on) {
    if (on && !variationSlower(variationById(turn.variation))) { setVariation('slower', false); return; }
    if (!on && variationSlower(variationById(turn.variation))) { setVariation('stock', false); return; }
    turn.slower = !!on;
    els.btnSlower.classList.toggle('active', turn.slower);
    els.btnSlower.setAttribute('aria-pressed', String(turn.slower));
    updateDeliveryPreview();
  }
  els.btnSlower.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    setSlower(!turn.slower);
  });

  (function bindAimPad() {
    if (!els.aimPad) return;
    var dragging = false;
    function aimFromEvent(e) {
      var rect = els.aimPad.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var fx = GCC.clamp((e.clientX - rect.left) / rect.width, 0, 1);
      var fy = GCC.clamp((e.clientY - rect.top) / rect.height, 0, 1);
      setAim(GCC.AIM_X_MIN + fx * (GCC.AIM_X_MAX - GCC.AIM_X_MIN),
        GCC.clamp(1 - (fy - 0.06) / 0.88, 0, 1));
    }
    els.aimPad.addEventListener('pointerdown', function (e) {
      e.preventDefault(); GCC.audio.unlock();
      dragging = true;
      if (els.aimPad.setPointerCapture) { try { els.aimPad.setPointerCapture(e.pointerId); } catch (err) {} }
      aimFromEvent(e);
    });
    els.aimPad.addEventListener('pointermove', function (e) { if (dragging) aimFromEvent(e); });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      els.aimPad.addEventListener(ev, function () { dragging = false; });
    });
  })();

  els.btnBowl.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (turn.meterActive) { lockRelease(); return; }
    bowlChosen(buildDelivery(turn.power));
  });

  /* Bowling release meter: the bowler runs in and the player stops the
     needle in the green. Perfect release = quicker, harder ball;
     poor release = loose ball and a higher no-ball risk. */
  function meterPosition(now) {
    var t = clamp01((now - turn.meterStart) / turn.meterDuration);
    return t;
  }
  function startReleaseMeter(delivery) {
    turn.meterActive = true;
    turn.pendingDelivery = delivery;
    turn.meterStart = performance.now();
    turn.meterDuration = 1500;
    scene.phase = 'runup';
    scene.phaseStart = turn.meterStart;
    scene.runupMs = turn.meterDuration;
    scene.delivery = delivery;
    scene.showLandingMarker = true;
    scene.prevWicket = false;
    els.releaseMeter.classList.remove('hidden');
    els.controlsBowling.classList.add('meter-lock');
    els.btnBowl.textContent = 'RELEASE!';
    els.btnBowl.classList.add('releasing');
    setCommentary('Running in… RELEASE in the power sweet zone!');
    setTimer(function () { if (turn.meterActive) lockRelease(); }, turn.meterDuration + 60);
  }
  function hideReleaseMeter() {
    turn.meterActive = false;
    turn.pendingDelivery = null;
    if (els.releaseMeter) els.releaseMeter.classList.add('hidden');
    if (els.controlsBowling) els.controlsBowling.classList.remove('meter-lock');
    if (els.btnBowl) {
      els.btnBowl.textContent = 'BOWL ▶';
      els.btnBowl.classList.remove('releasing');
    }
  }
  function lockRelease() {
    if (!turn.meterActive || !turn.pendingDelivery) return;
    var pos = meterPosition(performance.now()); // needle = power 0..1
    turn.power = Math.round(pos * 100) / 100;
    // Sweet zone ~0.62: pace + accuracy. Far right = max pace, spray.
    var quality = Math.max(0.05, 1 - Math.abs(pos - 0.62) * 1.7);
    var delivery = GCC.applyReleaseDeviation(turn.pendingDelivery, Math.round(quality * 100) / 100);
    delivery.field = turn.pendingDelivery.field || currentFieldPreset();
    delivery.variation = turn.pendingDelivery.variation || turn.variation;
    delivery.power = turn.power;
    hideReleaseMeter();
    showTimingFeedback(
      (pos >= 0.5 && pos <= 0.75) ? 'Sweet zone! Power ' + Math.round(pos * 100) + '%'
      : pos > 0.88 ? 'Max pace — sprayed it!'
      : pos < 0.3 ? 'Gentle — accurate but slow'
      : 'Power ' + Math.round(pos * 100) + '%',
      (pos >= 0.5 && pos <= 0.75) ? 'perfect' : pos > 0.88 ? 'bad' : 'good');
    GCC.audio.whistle();
    proceedDelivery(delivery);
  }

  function bowlChosen(delivery) {
    if (!match || match.phase !== 'playing' || turn.resolved) return;
    startReleaseMeter(delivery);
  }

  function proceedDelivery(delivery) {
    if (!match || match.phase !== 'playing') return;
    showControls(null);
    if (match.mode === 'local') {
      scene.phase = 'idle';
      scene.phaseStart = performance.now();
      els.passTitle.textContent = 'Pass to ' + playerLabel(match.batting);
      els.passText.textContent = teamOf(match.batting).name + ' to bat. Watch the ball and time your shot!';
      showPanel(els.pass);
      passCallback = function () { showPanel(null); startDelivery(delivery, { runupMs: 850 }); };
    } else if (match.mode === 'online' && match.role === 'guest') {
      // Guest bowler: host runs the delivery and echoes it back to start both animations.
      GCC.net.send({ type: 'delivery_choice', ballSeq: turn.ballSeq, delivery: delivery });
      showWaiting('Bowling…');
    } else if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'delivery_start', ballSeq: turn.ballSeq, delivery: delivery });
      startDelivery(delivery, { runupMs: 340 });
    } else {
      startDelivery(delivery, { runupMs: 340 });
    }
  }

  function startDelivery(delivery, opts) {
    opts = opts || {};
    if (!match) return;
    cancelReplay();
    clearInteractive();
    clearTimers();
    turn.delivery = delivery;
    turn.resolved = false;
    turn.shotTaken = false;
    var profile = GCC.deliveryProfile(delivery);
    scene.delivery = delivery;
    scene.outcome = null;
    scene.shotDirection = null;
    scene.swingStartedAt = 0;
    scene.phase = 'runup';
    scene.phaseStart = performance.now();
    scene.runupMs = opts.runupMs || 1250;
    scene.shotLoft = false;
    scene.prevWicket = false;
    scene.showLandingMarker = true;
    hideReleaseMeter();
    scene.deliveryMs = profile.duration;
    if (delivery.field) {
      scene.fieldPreset = delivery.field;
      if (match.mode !== 'online' || match.role === 'host') {
        GCC.setFieldPreset(match, delivery.field);
        saveMatch();
      } else {
        match.fieldPreset = delivery.field;
        if (!match.fieldByTeam) match.fieldByTeam = ['balanced', 'balanced'];
        match.fieldByTeam[GCC.bowlingIndex(match)] = delivery.field;
      }
    }
    scene.showTimingRing = humanBatting();
    scene.showAimMarker = false;
    setCommentary(null);
    showPanel(null);

    if (humanBatting()) {
      showBattingControls(match.freeHit
        ? 'FREE HIT — Loft mode, swing big, you can\'t get out!'
        : 'Pick Defence/Stroke/Loft, swipe to hit · tap pitch = leave');
    } else if (match.mode === 'computer') {
      showWaiting('You bowl — the computer is batting…');
    } else if (match.mode === 'online') {
      showWaiting(iAmBowling() ? 'Bowling…' : 'Opponent is bowling…');
    } else {
      showControls(els.controlsBatting);
    }

    var releaseAt = scene.runupMs;
    turn.contactTime = performance.now() + releaseAt + scene.deliveryMs;

    setTimer(function () {
      scene.phase = 'delivery';
      scene.phaseStart = performance.now();
      turn.awaitingShot = true;
      GCC.audio.whistle();
    }, releaseAt);

    // AI batsman (computer mode, human bowling): schedule its shot.
    if (match.mode === 'computer' && !humanBatting()) {
      turn.aiShot = GCC.aiShot(match, delivery);
      if (!turn.aiShot.mode) {
        turn.aiShot.mode = turn.aiShot.shotId === 'defend' ? 'defence'
          : turn.aiShot.loft ? 'loft' : 'stroke';
      }
      turn.creaseX = turn.aiShot.creaseX || 0; // AI shuffles in the crease
      scene.shotId = turn.aiShot.shotId;
      scene.shotFoot = turn.aiShot.foot;
      scene.shotDir = turn.aiShot.dir;
      var aiAt = releaseAt + scene.deliveryMs + (turn.aiShot ? turn.aiShot.timing : 0);
      setTimer(function () {
        if (turn.aiShot) {
          scene.shotDirection = turn.aiShot.direction;
          scene.shotId = turn.aiShot.shotId;
          scene.shotFoot = turn.aiShot.foot;
          scene.shotDir = turn.aiShot.dir;
          scene.shotLoft = !!turn.aiShot.loft;
          scene.swingStartedAt = performance.now();
          scene.swingContactAt = turn.contactTime;
        }
      }, Math.max(releaseAt + 150, aiAt));
      setTimer(function () { resolveBall(turn.aiShot); },
        Math.max(releaseAt + scene.deliveryMs + 40, aiAt + 30));
    } else if (match.mode !== 'online' || match.role === 'host') {
      // Local / computer / host: resolve as a leave if no shot comes.
      setTimer(function () {
        if (!turn.shotTaken) resolveBall(null);
      }, releaseAt + scene.deliveryMs + 480);
    } else {
      // Online guest batting: tell the host if we don't play a shot.
      setTimer(function () {
        if (!turn.shotTaken && humanBatting()) {
          turn.shotTaken = true;
          GCC.net.send({ type: 'shot', ballSeq: turn.ballSeq, shot: null, creaseX: turn.creaseX });
          showWaiting('Waiting for the result…');
        }
      }, releaseAt + scene.deliveryMs + 480);
    }
  }

  /* Batting input — EA Cricket style:
     hold A/D move in crease · hold W front foot / S back foot ·
     arrow (8-way, diagonals = two arrows) = shot + timing ·
     Space casual straight · Shift loft · E defend · L leave. */
  function currentFootwork() {
    if (keysDown.w) return 'front';
    if (keysDown.s) return 'back';
    return turn.footwork; // touch toggle, or null = auto
  }
  function playShotCombo(dir, pressedAt, opts) {
    opts = opts || {};
    if (!match || match.phase !== 'playing') return false;
    if (scene.phase !== 'delivery' || !turn.awaitingShot || turn.shotTaken) return false;
    if (!humanBatting()) return false;
    var now = pressedAt || performance.now();
    var timing = now - turn.contactTime;
    if (timing < -750 && dir !== 'leave') return false; // far too early — accidental
    turn.shotTaken = true;
    var foot = opts.foot || currentFootwork() || 'auto';
    var mode = validShotMode(opts.mode || turn.shotMode);
    var power = typeof opts.power === 'number' ? clamp01(opts.power)
      : turn.loftHeld ? 0.9 : 0.68;
    var shot;
    if (dir !== 'leave' && (mode === 'defence' || turn.defendHeld || dir === 'defend')) {
      shot = { shotId: 'defend', foot: foot === 'auto' ? 'front' : foot, dir: 'defend',
        direction: 'defend', timing: Math.round(timing), loft: false, mode: 'defence',
        power: Math.min(power, 0.3), creaseX: turn.creaseX };
    } else {
      var resolved = GCC.resolveShot(foot, dir, turn.delivery);
      var loft = resolved.id !== 'defend' && resolved.id !== 'leave' &&
        (mode === 'loft' || turn.loftHeld ||
         (mode === 'stroke' && typeof opts.loft === 'boolean' ? false : false));
      // Stroke stays along the ground; Loft goes over the top.
      shot = {
        shotId: resolved.id, foot: resolved.foot, dir: dir,
        direction: GCC.legacyDirection(resolved),
        timing: dir === 'leave' ? 0 : Math.round(timing),
        loft: loft,
        mode: dir === 'leave' ? mode : (loft ? 'loft' : 'stroke'),
        power: mode === 'loft' ? Math.max(power, 0.78) : power,
        creaseX: turn.creaseX
      };
    }
    showTimingStrip(shot.timing, dir === 'leave' ? 'LEFT IT' : null);
    scene.shotDirection = shot.direction;
    scene.shotId = shot.shotId;
    scene.shotFoot = shot.foot;
    scene.shotDir = shot.dir;
    scene.shotLoft = !!shot.loft;
    scene.swingStartedAt = performance.now();
    scene.swingContactAt = turn.contactTime;
    GCC.audio.unlock();
    if (match.mode === 'online' && match.role === 'guest') {
      GCC.net.send({ type: 'shot', ballSeq: turn.ballSeq, shot: shot });
      showWaiting('Waiting for the result…');
      return true;
    }
    var delay = Math.max(0, turn.contactTime - 30 - performance.now());
    setTimer(function () { resolveBall(shot); }, delay);
    return true;
  }
  // Legacy wrapper (swipe / old callers): direction -> combo direction.
  function playShot(direction) {
    var map = { off: 'NW', straight: 'N', leg: 'E', defend: 'defend', leave: 'leave' };
    playShotCombo(map[direction] || 'N');
  }

  function setLoft(on) { turn.loftHeld = !!on; } // PC Shift only; mobile lofts via fast long swipe
  function setDefend(on) { turn.defendHeld = !!on; } // PC E only; mobile holds / short swipe down
  // Footwork toggles (touch): tap FRONT or BACK, tap again for auto.
  function bindFootButton(btn, foot) {
    if (!btn) return;
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault(); GCC.audio.unlock(); GCC.audio.click();
      turn.footwork = turn.footwork === foot ? null : foot;
      updateCreaseUI();
    });
  }
  bindFootButton(els.btnFootFront, 'front');
  bindFootButton(els.btnFootBack, 'back');
  /* Virtual joysticks. Batting: ◀▶ crease, ▲ FRONT / ▼ BACK footwork
     (stays selected; double-tap = auto). Bowling: drag = aim. */
  function bindJoystick(el, onMove, onTap) {
    if (!el) return;
    var knob = el.querySelector('.joystick-knob');
    var active = null, lastTapAt = 0;
    function setKnob(dx, dy) {
      if (knob) knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
    }
    function handle(e) {
      var rect = el.getBoundingClientRect();
      var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      var dx = e.clientX - cx, dy = e.clientY - cy;
      var max = rect.width / 2 - 8;
      var dist = Math.hypot(dx, dy);
      if (dist > max && dist > 0) { dx = dx / dist * max; dy = dy / dist * max; }
      setKnob(dx, dy);
      onMove(max ? dx / max : 0, max ? dy / max : 0);
    }
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); GCC.audio.unlock();
      active = e.pointerId;
      if (el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (err) {} }
      var now = performance.now();
      if (onTap && now - lastTapAt < 420) { onTap(); lastTapAt = 0; }
      else lastTapAt = now;
      handle(e);
    });
    el.addEventListener('pointermove', function (e) {
      if (active !== null && e.pointerId === active) handle(e);
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      el.addEventListener(ev, function () { active = null; setKnob(0, 0); });
    });
  }
  bindJoystick(els.joystick, function (nx, ny) {
    if (!match || match.phase !== 'playing' || !humanBatting()) return;
    turn.creaseX = GCC.clamp(nx * 0.85, GCC.CREASE_MIN, GCC.CREASE_MAX);
    scene.creaseX = turn.creaseX;
    if (ny < -0.42) turn.footwork = 'front';
    else if (ny > 0.42) turn.footwork = 'back';
    updateCreaseUI();
    var now = performance.now();
    if (match.mode === 'online' && now - turn.lastCreaseSync > 140) {
      turn.lastCreaseSync = now;
      GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100,
        foot: currentFootwork(), mode: turn.shotMode });
    }
  }, function () { turn.footwork = null; updateCreaseUI(); });
  bindJoystick(els.bowlJoystick, function (nx, ny) {
    if (!match || match.phase !== 'playing' || !humanBowling() || turn.meterActive) return;
    setAim(nx * 0.85, GCC.clamp(0.52 - ny * 0.55, 0, 1));
  }, null);
  /* ================= v4 gesture engine (stage pointer events) =================
     Batting (delivery phase): swipe anywhere = shot, fired at the ~28px
     threshold crossing so timing is responsive; power is estimated from
     swipe velocity + projected follow-through. Tap = leave, press-hold /
     short downward swipe = defend.
     Batting (before release): slow drag ◀ ▶ = crease movement.
     Bowling: drag = exact aim, fast swipe up = bowl, tap during meter =
     release. Interactive: swipe up = run, drag = field, tap = throw,
     double-tap = dive. Replay: tap = skip. */
  var SWIPE_THRESHOLD = 28;
  var pointerState = null;
  var trailPoints = [];
  var trailFadeTimer = null;
  var lastTapAt = 0;

  function drawTrail() {
    var c = els.swipeTrail;
    if (!c || !c.getContext) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(window.innerWidth * dpr)) {
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
      c.style.width = window.innerWidth + 'px';
      c.style.height = window.innerHeight + 'px';
    }
    var g = c.getContext('2d');
    if (!g || !g.clearRect) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (trailPoints.length < 2) return;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (var i = 1; i < trailPoints.length; i++) {
      var f = i / trailPoints.length;
      g.strokeStyle = 'rgba(255,183,3,' + (0.25 + f * 0.7) + ')';
      g.lineWidth = 2 + f * 7;
      g.beginPath();
      g.moveTo(trailPoints[i - 1].x, trailPoints[i - 1].y);
      g.lineTo(trailPoints[i].x, trailPoints[i].y);
      g.stroke();
    }
    // Direction arrowhead at the tip.
    var a = trailPoints[trailPoints.length - 2], b = trailPoints[trailPoints.length - 1];
    var ang = Math.atan2(b.y - a.y, b.x - a.x);
    g.fillStyle = 'rgba(255,214,90,0.95)';
    g.beginPath();
    g.moveTo(b.x + Math.cos(ang) * 16, b.y + Math.sin(ang) * 16);
    g.lineTo(b.x + Math.cos(ang + 2.5) * 13, b.y + Math.sin(ang + 2.5) * 13);
    g.lineTo(b.x + Math.cos(ang - 2.5) * 13, b.y + Math.sin(ang - 2.5) * 13);
    g.closePath(); g.fill();
  }
  function fadeTrail() {
    clearTimeout(trailFadeTimer);
    trailFadeTimer = setTimeout(function () { trailPoints = []; drawTrail(); }, 420);
  }

  function fireGestureShot(dx, dy, durationMs, pressedAt) {
    var dist = Math.hypot(dx, dy);
    var vel = dist / Math.max(16, durationMs); // px/ms
    // Project follow-through: a fast swipe keeps travelling after the
    // threshold, so scale the vector to the length it is heading for.
    // Downward (defend) swipes are not projected — short means block.
    var projected = dist;
    if (!(dy > 0 && dy > Math.abs(dx))) {
      projected = Math.min(230, dist + vel * 95);
    }
    var scale = dist > 0 ? projected / dist : 1;
    var g = gestureShot({
      dx: dx * scale, dy: dy * scale,
      durationMs: Math.max(16, durationMs + (projected - dist) / Math.max(0.2, vel)),
      foot: currentFootwork() || 'auto'
    });
    if (!g || !g.dir) return false;
    var dir = g.defend ? 'defend' : g.leave ? 'leave' : g.dir;
    var fired = playShotCombo(dir, pressedAt, {
      power: typeof g.power === 'number' ? g.power : 0.6,
      loft: !!g.loft,
      foot: currentFootwork() || 'auto'
    });
    if (fired) haptic(dir === 'defend' || dir === 'leave' ? 12 : 22);
    return fired;
  }

  function bowlingVisible() { return !els.controlsBowling.classList.contains('hidden'); }

  stage.addEventListener('pointerdown', function (e) {
    GCC.audio.unlock();
    var now = performance.now();
    if (replayState) { skipReplay(); return; }
    if (turn.meterActive && bowlingVisible()) {
      // Tap stage during the meter = release lock (new touch only; the
      // swipe-up touch that started the meter is already tracked).
      if (!pointerState) { lockRelease(); return; }
    }
    pointerState = {
      id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY,
      t: now, fired: false, mode: null,
      aimX: turn.aim.x, aimY: turn.aim.y, creaseX: turn.creaseX,
      phaseAtStart: scene.phase, holdTimer: null
    };
    if (inter) {
      pointerState.mode = 'interactive';
      return;
    }
    if (bowlingVisible() && humanBowling() && !turn.meterActive) {
      pointerState.mode = 'bowl-aim';
      return;
    }
    if (humanBatting() && match && match.phase === 'playing') {
      if (scene.phase === 'delivery' && turn.awaitingShot && !turn.shotTaken) {
        pointerState.mode = 'bat-swipe';
        trailPoints = [{ x: e.clientX, y: e.clientY }];
        // Press-hold = defend, resolved on timeout so timing stays live.
        pointerState.holdTimer = setTimeout(function () {
          if (pointerState && pointerState.mode === 'bat-swipe' && !pointerState.fired) {
            pointerState.fired = fireGestureShot(0, 4, 460, performance.now());
            if (pointerState.fired) fadeTrail();
          }
        }, 430);
      } else if (scene.phase === 'idle' || scene.phase === 'runup') {
        pointerState.mode = 'crease-drag';
      }
    }
  });

  stage.addEventListener('pointermove', function (e) {
    if (!pointerState || (e.pointerId !== undefined && pointerState.id !== undefined && e.pointerId !== pointerState.id)) return;
    var ps = pointerState;
    var dx = e.clientX - ps.x, dy = e.clientY - ps.y;
    var now = performance.now();
    var dt = Math.max(1, now - ps.t);

    if (ps.mode === 'interactive' && inter) {
      // Drag moves the fielder; a fast swipe up calls the run.
      if (inter.fieldHuman && !inter.throwLocked) {
        moveFielder(e.clientX - ps.lastX, e.clientY - ps.lastY);
      }
      if (inter.batHuman && inter.info.canRun && inter.attemptRun === null &&
          dy < -56 && dt < 380 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        chooseRun(true);
        ps.fired = true;
      }
      ps.lastX = e.clientX; ps.lastY = e.clientY;
      return;
    }
    if (ps.mode === 'bowl-aim') {
      if (turn.meterActive) return;
      // Fast long swipe up = bowl (aim restored — it wasn't an aim drag).
      if (!ps.fired && dy < -72 && dt < 420 && Math.abs(dy) > Math.abs(dx) * 1.25) {
        ps.fired = true;
        setAim(ps.aimX, ps.aimY);
        els.btnBowl.click();
        return;
      }
      var ndx = dx / Math.max(200, window.innerWidth * 0.5);
      var ndy = dy / Math.max(200, window.innerHeight * 0.5);
      setAim(ps.aimX + ndx * 1.5, ps.aimY - ndy * 1.35);
      return;
    }
    if (ps.mode === 'crease-drag') {
      // Slow drag before release moves the batsman in the crease. If the
      // ball is released mid-drag this touch stays a crease drag — the
      // shot needs a fresh swipe, so the two never conflict.
      turn.creaseX = GCC.clamp(ps.creaseX + dx / 150, GCC.CREASE_MIN, GCC.CREASE_MAX);
      scene.creaseX = turn.creaseX;
      updateCreaseUI();
      if (match && match.mode === 'online' && now - turn.lastCreaseSync > 140) {
        turn.lastCreaseSync = now;
        GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100, foot: currentFootwork(), mode: turn.shotMode });
      }
      return;
    }
    if (ps.mode === 'bat-swipe') {
      trailPoints.push({ x: e.clientX, y: e.clientY });
      if (trailPoints.length > 40) trailPoints.shift();
      drawTrail();
      if (!ps.fired && Math.hypot(dx, dy) >= SWIPE_THRESHOLD) {
        clearTimeout(ps.holdTimer);
        // Fire at threshold crossing — don't wait for pointerup.
        ps.fired = fireGestureShot(dx, dy, dt, now);
        if (ps.fired) fadeTrail();
        else ps.t = now, ps.x = e.clientX, ps.y = e.clientY; // too early: re-arm
      }
    }
  });

  function endPointer(e, cancelled) {
    if (!pointerState) return;
    var ps = pointerState;
    pointerState = null;
    clearTimeout(ps.holdTimer);
    if (cancelled) { fadeTrail(); return; }
    var dx = e.clientX - ps.x, dy = e.clientY - ps.y;
    var dt = performance.now() - ps.t;
    var dist = Math.hypot(dx, dy);

    if (ps.mode === 'interactive' && inter && !ps.fired) {
      if (dist < 24 && dt < 400) { // tap
        var now = performance.now();
        if (inter.fieldHuman && !inter.throwLocked) {
          if (now - lastTapAt < 360) diveFielder(); // double-tap dive
          throwBall();
        } else if (inter.batHuman && inter.attemptRun === null) {
          chooseRun(false); // tap = stay when not fielding
        }
        lastTapAt = now;
      }
      return;
    }
    if (ps.mode === 'bat-swipe' && !ps.fired) {
      if (dist >= SWIPE_THRESHOLD) {
        // Slow swipe that only crossed on release: full-swipe power.
        fireGestureShot(dx, dy, dt, performance.now());
      } else {
        // Tap = leave, hold = defend (gestureShot decides).
        fireGestureShot(dx, dy, dt, performance.now());
      }
      fadeTrail();
    }
    // bowl-aim / crease-drag: nothing on release (swipe-up already fired).
  }
  stage.addEventListener('pointerup', function (e) { endPointer(e, false); });
  stage.addEventListener('pointercancel', function (e) { endPointer(e, true); });

  function arrowDirFromKeys() {
    var up = keysDown.arrowup, down = keysDown.arrowdown;
    var left = keysDown.arrowleft, right = keysDown.arrowright;
    if (up && left) return 'NW';
    if (up && right) return 'NE';
    if (down && left) return 'SW';
    if (down && right) return 'SE';
    if (up) return 'N';
    if (down) return 'S';
    if (left) return 'W';
    if (right) return 'E';
    return null;
  }
  document.addEventListener('keyup', function (e) {
    var key = e.key.toLowerCase();
    keysDown[key] = false;
    if (key === 'shift') setLoft(false);
    if (key === 'e') { setDefend(false); clearTimeout(turn.defenceHoldTimer); }
    if ((key === 'a' && turn.moveDir < 0) || (key === 'd' && turn.moveDir > 0)) {
      turn.moveDir = keysDown.a ? -1 : keysDown.d ? 1 : 0;
      updateCreaseUI();
    }
    if (key === 'w' || key === 's') updateCreaseUI();
  });
  document.addEventListener('keydown', function (e) {
    var key = e.key.toLowerCase();
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    var wasDown = !!keysDown[key];
    keysDown[key] = true;
    if (key === 'shift') { setLoft(true); if (match && match.phase === 'playing' && humanBatting()) setShotMode('loft', true); return; }
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) e.preventDefault();
    GCC.audio.unlock();
    if (!els.help.classList.contains('hidden')) {
      if (key === 'escape') els.help.classList.add('hidden');
      return;
    }
    if (key === 'c' && !match) { cycleCamera(); return; }

    if (!els.pass.classList.contains('hidden') && (key === ' ' || key === 'enter')) { els.btnPassReady.click(); return; }
    if (!els.breakPanel.classList.contains('hidden') && key === 'enter' && !els.btnBreakContinue.classList.contains('hidden')) { els.btnBreakContinue.click(); return; }
    if (replayState) { skipReplay(); return; } // any key skips the replay
    if (!match || match.phase !== 'playing') return;
    if (key === 'c' && !inter) { cycleCamera(); return; }
    if (inter) {
      // Decision window: keys are repurposed — R run, T stay,
      // arrows/WASD move the fielder, Space throws, V dives.
      var step = 22;
      if (key === 'r') chooseRun(true);
      else if (key === 't') chooseRun(false);
      else if (key === 'v') { diveFielder(); throwBall(); }
      else if (key === ' ' || key === 'enter') { if (inter.fieldHuman) throwBall(); }
      else if (key === 'arrowleft' || key === 'a') moveFielder(-step, 0);
      else if (key === 'arrowright' || key === 'd') moveFielder(step, 0);
      else if (key === 'arrowup' || key === 'w') moveFielder(0, -step);
      else if (key === 'arrowdown' || key === 's') moveFielder(0, step);
      return;
    }

    var bowlingVisible = !els.controlsBowling.classList.contains('hidden');
    if (bowlingVisible) {
      if (turn.meterActive) {
        if (key === ' ' || key === 'enter') els.btnBowl.click();
        return;
      }
      var lines = { '1': -2, '2': -1, '3': 0, '4': 1, '5': 2 };
      var lengths = { '6': 'yorker', '7': 'full', '8': 'good', '9': 'short' };
      var nudge = 0.055;
      if (key === 'arrowleft' || key === 'a') setAim(turn.aim.x - nudge, turn.aim.y);
      else if (key === 'arrowright' || key === 'd') setAim(turn.aim.x + nudge, turn.aim.y);
      else if (key === 'arrowup' || key === 'w') setAim(turn.aim.x, turn.aim.y + nudge);
      else if (key === 'arrowdown' || key === 's') setAim(turn.aim.x, turn.aim.y - nudge);
      else if (lines[key] !== undefined) setAim(lines[key] * 0.27, turn.aim.y);
      else if (lengths[key]) {
        var ly = lengths[key] === 'yorker' ? 0.05 : lengths[key] === 'full' ? 0.27
          : lengths[key] === 'short' ? 0.84 : 0.52;
        setAim(turn.aim.x, ly);
      } else if (key === 'q') {
        var vlist = variationsList();
        var vi = vlist.map(function (v) { return v.id; }).indexOf(turn.variation);
        var nv = setVariation(vlist[(vi + 1) % vlist.length].id, true);
        toast('Variation: ' + nv.name, true);
      } else if (key === 'f') setSlower(!turn.slower);
      else if (key === 'g') {
        var ids = GCC.FIELD_PRESETS.map(function (f) { return f.id; });
        var next = ids[(ids.indexOf(currentFieldPreset()) + 1) % ids.length];
        setFieldUI(next, true);
        toast('Field: ' + GCC.fieldPresetById(next).name, true);
      } else if (key === ' ' || key === 'enter') els.btnBowl.click();
      return;
    }

    // Batting keys.
    if (key === 'a') { turn.moveDir = -1; updateCreaseUI(); return; }
    if (key === 'd') { turn.moveDir = 1; updateCreaseUI(); return; }
    if (key === 'w' || key === 's') { updateCreaseUI(); return; }
    if (key === '1') { setShotMode('defence', true); return; }
    if (key === '2') { setShotMode('stroke', true); return; }
    if (key === '3') { setShotMode('loft', true); return; }
    if (key === 'e') {
      // E selects Defence mode; double-tap/hold E while ball live = instant defend.
      setShotMode('defence', true);
      setDefend(true);
      if (!wasDown) {
        var nowE = performance.now();
        if (nowE - turn.lastETapAt < 420) { turn.lastETapAt = 0; instantDefend(); }
        else {
          turn.lastETapAt = nowE;
          clearTimeout(turn.defenceHoldTimer);
          turn.defenceHoldTimer = setTimeout(function () {
            if (keysDown.e) instantDefend();
          }, 380);
        }
      }
      return;
    }
    if (key === 'l') { playShotCombo('leave'); return; }
    if (key === ' ') { setShotMode('stroke', true); playShotCombo('N', performance.now(), { mode: 'stroke' }); return; }
    if (key.indexOf('arrow') === 0 && !wasDown) {
      if (turn.pendingShotTimer) return; // diagonal buffer already running
      turn.pendingShotAt = performance.now();
      // Brief buffer so ↑+← registers as a diagonal combo; timing is
      // measured from the first arrow press, so fairness is unaffected.
      turn.pendingShotTimer = setTimeout(function () {
        turn.pendingShotTimer = null;
        var dir = arrowDirFromKeys();
        if (dir) playShotCombo(dir, turn.pendingShotAt);
      }, 65);
    }
  });

  /* Resolve a ball (local / computer / online host only — host is authoritative).
     v4: compute the base outcome; if it offers a running/fielding decision,
     open the interactive window BEFORE applying it. */
  function resolveBall(shot) {
    if (!match || turn.resolved) return;
    turn.resolved = true;
    turn.awaitingShot = false;
    clearTimers();
    var outcome = GCC.computeOutcome(turn.delivery, shot, {
      state: match, pitch: match.pitch,
      freeHit: match.freeHit,
      field: match.fieldPreset || scene.fieldPreset,
      creaseX: shot && typeof shot.creaseX === 'number' ? shot.creaseX
        : (match.mode === 'online' && !iAmBatting() ? turn.remoteCreaseX : turn.creaseX)
    });
    enrichOutcome(outcome, shot);
    var info = interactiveInfo(outcome);
    if (info && (info.canRun || info.canField) && interactiveEligible(outcome, info)) {
      startInteractive(outcome, shot, info, false);
      return;
    }
    finalizeOutcome(outcome, shot);
  }
  function enrichOutcome(outcome, shot) {
    if (typeof outcome.speedKmh !== 'number') outcome.speedKmh = estimateSpeedKmh(turn.delivery);
    if (typeof outcome.power !== 'number') {
      outcome.power = shot && typeof shot.power === 'number' ? clamp01(shot.power) : 0;
    }
    scene.lastSpeedKmh = outcome.speedKmh;
    if (turn.delivery) {
      outcome.variation = outcome.variation || turn.delivery.variation || null;
      if (typeof outcome.power !== 'number' || !shot) {
        outcome.deliveryPower = typeof turn.delivery.power === 'number' ? turn.delivery.power : null;
      }
    }
    if (shot && shot.mode) outcome.mode = shot.mode;
    if (!outcome.mode && match) {
      outcome.mode = (match.mode === 'online' && !iAmBatting())
        ? (turn.remoteMode || null)
        : humanBatting() ? turn.shotMode : null;
    }
    return outcome;
  }
  function interactiveEligible(outcome, info) {
    if (!outcome || outcome.wicket || outcome.runs >= 6) return false; // 4s can be saved by fielding
    // Never delay a match/innings-ending ball behind a decision window.
    var safe = typeof info.safeRuns === 'number' ? info.safeRuns : outcome.runs;
    if (match.innings === 2 && match.target != null && match.runs + safe >= match.target) return false;
    if (outcome.legal && match.balls + 1 >= match.oversLimit * 6) return false;
    return true;
  }
  function finalizeOutcome(outcome, shot) {
    normalizeMatchData();
    var wagonBefore = match.wagon[0].length + match.wagon[1].length;
    var pitchBefore = match.pitchMap.length;
    var inningsIdx = match.innings - 1;
    var events = GCC.applyOutcome(match, outcome);
    trackOutcomeLocally(outcome);
    // Fallbacks only if state.js didn't record wagon/pitch data itself.
    if (match.wagon[0].length + match.wagon[1].length === wagonBefore &&
        typeof outcome.sector === 'number' && outcome.shotId && outcome.shotId !== 'leave') {
      match.wagon[inningsIdx].push({
        innings: inningsIdx + 1, sector: outcome.sector, runs: outcome.runs,
        shotId: outcome.shotId, wicket: !!outcome.wicket
      });
    }
    if (match.pitchMap.length === pitchBefore && turn.delivery) {
      match.pitchMap.push({
        aimX: turn.delivery.aimX, aimY: turn.delivery.aimY, type: turn.delivery.type,
        variation: turn.delivery.variation || null,
        power: typeof turn.delivery.power === 'number' ? turn.delivery.power : null
      });
    }
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({
        type: 'outcome', ballSeq: turn.ballSeq,
        delivery: turn.delivery,
        shot: shot || null,
        shotDirection: shot ? shot.direction : null,
        creaseX: outcome.creaseX,
        outcome: outcome,
        state: guestCopy(match)
      });
    }
    playOutcome(outcome, shot ? shot.direction : null, events);
  }

  /* ================= Interactive running + fielding ================= */
  function clearInteractive() {
    if (inter && inter.timer) clearTimeout(inter.timer);
    if (inter && inter.earlyTimer) clearTimeout(inter.earlyTimer);
    inter = null;
    scene.interactive = false;
    scene.runAttempt = false;
    scene.fielding = { active: false, dx: 0, dz: 0, dive: false, quality: 0 };
    if (els.fielderMarker) els.fielderMarker.classList.add('hidden');
    if (els.controlsInteractive && !els.controlsInteractive.classList.contains('hidden')) {
      showControls(null);
    }
  }
  function fielderTarget(outcome) {
    var sector = typeof outcome.sector === 'number' ? outcome.sector : 0;
    var rad = sector * Math.PI / 180;
    return { x: Math.sin(rad), y: -Math.cos(rad) }; // screen-space direction
  }
  function startInteractive(base, shot, info, isGuest) {
    clearInteractive();
    var batHuman = humanBatting();
    var fieldHuman = humanBowling();
    inter = {
      ballSeq: turn.ballSeq, base: base, shot: shot, info: info, isGuest: !!isGuest,
      startedAt: performance.now(), deadline: performance.now() + INTERACTIVE_MS,
      batHuman: batHuman, fieldHuman: fieldHuman,
      attemptRun: null, fieldingQuality: null, throwQuality: null,
      throwLocked: false, remoteInput: null, timer: null, earlyTimer: null,
      fielder: { x: 0, y: 0, dive: false },
      target: fielderTarget(base)
    };
    // AI supplies its side immediately in computer mode.
    if (match.mode === 'computer') {
      if (!batHuman) inter.attemptRun = aiRunDecision(base);
      if (!fieldHuman) {
        inter.fieldingQuality = aiFieldingQuality();
        inter.throwQuality = clamp01(inter.fieldingQuality + (Math.random() - 0.5) * 0.15);
        inter.throwLocked = true;
      }
    }
    // Preview animation of the base outcome during the window.
    scene.phase = 'interactive';
    scene.phaseStart = performance.now();
    scene.outcomeMs = INTERACTIVE_MS;
    scene.outcome = base;
    scene.interactive = true;
    scene.runAttempt = false;
    scene.fielding = { active: true, dx: 0, dz: 0, dive: false, quality: 0 };
    scene.shotDirection = shot ? shot.direction : scene.shotDirection;
    if (base.shotId) scene.shotId = base.shotId;
    scene.shotLoft = !!base.loft;
    scene.showLandingMarker = false;
    scene.showAimMarker = false;
    scene.showTimingRing = false;
    scene.excitement = 0.55;
    if (typeof base.speedKmh === 'number') scene.lastSpeedKmh = base.speedKmh;
    if (base.timingLabel) {
      showTimingFeedback((base.shotName ? base.shotName + ' · ' : '') + base.timingLabel,
        base.timingLabel.indexOf('Perfect') === 0 ? 'perfect'
        : base.timingLabel.indexOf('Good') === 0 ? 'good' : 'bad');
    }
    if (shot && shot.direction && shot.direction !== 'defend' && base.quality > 0.25) {
      GCC.audio.batHit(Math.min(1, base.quality));
      haptic(18);
    }
    updateHUD();
    showInteractiveControls();
    var safe = info.safeRuns, max = info.maxRuns;
    setCommentary((info.reason || ('Into the gap! Safe: ' + safe +
      (safe === 1 ? ' run' : ' runs') + (max > safe ? ' — push for ' + max + '?' : ''))) +
      (base.speedKmh ? ' · ⚡ ' + base.speedKmh + ' km/h' : ''));
    if (!isGuest && match.mode === 'online' && match.role === 'host') {
      GCC.net.send({
        type: 'interactive_start', ballSeq: turn.ballSeq,
        baseOutcome: base, info: info, deadlineMs: INTERACTIVE_MS,
        delivery: turn.delivery, shot: shot || null
      });
    }
    if (inter.attemptRun !== null) scene.runAttempt = !!inter.attemptRun;
    if (inter.fieldingQuality !== null) scene.fielding.quality = inter.fieldingQuality;
    inter.timer = setTimeout(function () { finishInteractive(true); }, INTERACTIVE_MS);
    // No human decision needed (e.g. boundary save vs AI fielding):
    // show the chase briefly, then resolve — don't stall for 3.2s.
    if (!isGuest && interactiveInputsComplete()) {
      inter.earlyTimer = setTimeout(function () { finishInteractive(false); }, 1050);
    }
  }
  function showInteractiveControls() {
    if (!inter) return;
    var info = inter.info;
    var local = match.mode === 'local';
    els.interactiveRunGroup.classList.toggle('hidden', !(inter.batHuman && info.canRun));
    els.interactiveFieldGroup.classList.toggle('hidden', !(inter.fieldHuman && info.canField));
    els.interactiveRunLabel.textContent = local
      ? '🏃 ' + playerLabel(match.batting) + ' batting' : '🏃 Batting';
    els.interactiveFieldLabel.textContent = local
      ? '🧤 ' + playerLabel(GCC.bowlingIndex(match)) + ' fielding' : '🧤 Fielding';
    els.btnRun.textContent = 'RUN! 🏃' + (info.maxRuns > info.safeRuns ? ' (' + info.maxRuns + ')' : '');
    els.btnStay.textContent = 'STAY ✋ (' + info.safeRuns + ')';
    els.btnRun.disabled = false; els.btnStay.disabled = false;
    els.btnThrow.disabled = false; els.btnDive.disabled = false;
    [els.btnRun, els.btnStay, els.btnThrow, els.btnDive].forEach(function (b) {
      b.classList.remove('chosen');
    });
    els.interactivePrompt.textContent = !info.canRun && info.canField
      ? '🧤 ' + (info.reason || 'Chase it down — save the runs!')
      : inter.batHuman && inter.fieldHuman
      ? '🏃 Run or stay? · 🧤 Chase it down and throw!'
      : inter.batHuman ? '🏃 Push for the extra run?'
      : inter.fieldHuman ? '🧤 Chase it down — throw at the stumps!'
      : '🏃 They\'re deciding…';
    if (els.fielderMarker) {
      els.fielderMarker.classList.toggle('hidden', !(inter.fieldHuman && info.canField));
      els.fielderMarker.classList.remove('dive');
      positionFielderMarker();
    }
    showControls(els.controlsInteractive);
  }
  function positionFielderMarker() {
    if (!inter || !els.fielderMarker) return;
    var px = 50 + inter.fielder.x / Math.max(320, window.innerWidth) * 100;
    var py = 62 + inter.fielder.y / Math.max(420, window.innerHeight) * 100;
    els.fielderMarker.style.left = GCC.clamp(px, 4, 96) + '%';
    els.fielderMarker.style.top = GCC.clamp(py, 12, 88) + '%';
  }
  function moveFielder(dxPx, dyPx) {
    if (!inter || inter.throwLocked) return;
    inter.fielder.x = GCC.clamp(inter.fielder.x + dxPx, -240, 240);
    inter.fielder.y = GCC.clamp(inter.fielder.y + dyPx, -240, 240);
    scene.fielding.dx = inter.fielder.x / 120;
    scene.fielding.dz = -inter.fielder.y / 120;
    scene.fielding.quality = computeFieldingQuality().fieldingQuality;
    positionFielderMarker();
  }
  function diveFielder() {
    if (!inter || inter.throwLocked || inter.fielder.dive) return;
    inter.fielder.dive = true;
    scene.fielding.dive = true;
    // Dive lunges toward the ball.
    moveFielder(inter.target.x * 34, inter.target.y * 34);
    if (els.fielderMarker) els.fielderMarker.classList.add('dive');
    haptic(30);
  }
  function computeFieldingQuality() {
    // Believable model: how far the fielder moved toward the ball's sector,
    // plus dive bonus; throw quality peaks mid-window (set, then throw).
    var f = inter.fielder;
    var dist = Math.hypot(f.x, f.y);
    var align = dist > 4 ? (f.x * inter.target.x + f.y * inter.target.y) / dist : 0;
    var moveScore = clamp01(dist / 150) * (0.3 + 0.7 * Math.max(0, align));
    var fq = clamp01(0.22 + 0.62 * moveScore + (f.dive ? 0.13 : 0));
    var frac = clamp01((performance.now() - inter.startedAt) / INTERACTIVE_MS);
    var tq = inter.throwLocked
      ? clamp01(1 - Math.abs(frac - 0.62) * 1.35)
      : 0.32; // never threw: loopy late return
    return { fieldingQuality: Math.round(fq * 100) / 100, throwQuality: Math.round(tq * 100) / 100 };
  }
  function sendGuestInteractiveInput() {
    if (!inter || !inter.isGuest) return;
    var payload = { type: 'interactive_input', ballSeq: inter.ballSeq };
    if (inter.batHuman && inter.attemptRun !== null) payload.attemptRun = inter.attemptRun;
    if (inter.fieldHuman && inter.throwLocked) {
      payload.fieldingQuality = inter.fieldingQuality;
      payload.throwQuality = inter.throwQuality;
    }
    GCC.net.send(payload);
  }
  function chooseRun(attempt) {
    if (!inter || !inter.batHuman || inter.attemptRun !== null) return;
    inter.attemptRun = !!attempt;
    scene.runAttempt = !!attempt;
    els.btnRun.disabled = true; els.btnStay.disabled = true;
    (attempt ? els.btnRun : els.btnStay).classList.add('chosen');
    haptic(attempt ? 24 : 10);
    sendGuestInteractiveInput();
    maybeFinishInteractiveEarly();
  }
  function throwBall() {
    if (!inter || !inter.fieldHuman || inter.throwLocked) return;
    inter.throwLocked = true;
    var q = computeFieldingQuality();
    inter.fieldingQuality = q.fieldingQuality;
    inter.throwQuality = q.throwQuality;
    scene.fielding.quality = q.fieldingQuality;
    els.btnThrow.disabled = true; els.btnDive.disabled = true;
    els.btnThrow.classList.add('chosen');
    haptic(20);
    sendGuestInteractiveInput();
    maybeFinishInteractiveEarly();
  }
  if (els.btnRun) els.btnRun.addEventListener('click', function () { GCC.audio.unlock(); chooseRun(true); });
  if (els.btnStay) els.btnStay.addEventListener('click', function () { GCC.audio.unlock(); chooseRun(false); });
  if (els.btnThrow) els.btnThrow.addEventListener('click', function () { GCC.audio.unlock(); throwBall(); });
  if (els.btnDive) els.btnDive.addEventListener('click', function () {
    GCC.audio.unlock(); diveFielder(); throwBall();
  });
  function interactiveInputsComplete() {
    if (!inter) return false;
    var runDone = !inter.info.canRun || inter.attemptRun !== null ||
      (inter.remoteInput && typeof inter.remoteInput.attemptRun === 'boolean');
    var fieldDone = !inter.info.canField || inter.throwLocked ||
      (inter.remoteInput && typeof inter.remoteInput.fieldingQuality === 'number');
    // Online: the remote side must have answered for its role.
    if (match.mode === 'online' && !inter.isGuest) {
      var guestBatting = match.batting === 1;
      if (guestBatting && inter.info.canRun &&
          !(inter.remoteInput && typeof inter.remoteInput.attemptRun === 'boolean')) runDone = false;
      if (!guestBatting && inter.info.canField &&
          !(inter.remoteInput && typeof inter.remoteInput.fieldingQuality === 'number')) fieldDone = false;
    }
    return runDone && fieldDone;
  }
  function maybeFinishInteractiveEarly() {
    if (!inter || inter.isGuest) return; // guest waits for host's outcome
    if (!interactiveInputsComplete()) return;
    clearTimeout(inter.timer);
    inter.earlyTimer = setTimeout(function () { finishInteractive(false); }, 380);
  }
  function finishInteractive(timedOut) {
    if (!inter) return;
    if (inter.isGuest) {
      // Host resolves and sends the final outcome; just lock our controls.
      els.btnRun.disabled = true; els.btnStay.disabled = true;
      els.btnThrow.disabled = true; els.btnDive.disabled = true;
      els.interactivePrompt.textContent = 'Waiting for the result…';
      return;
    }
    var done = inter;
    clearTimeout(done.timer);
    clearTimeout(done.earlyTimer);
    // Timeout defaults: stay + AI fielding (or the fielder's movement so far).
    var attemptRun = done.attemptRun;
    if (attemptRun === null && done.remoteInput &&
        typeof done.remoteInput.attemptRun === 'boolean') {
      attemptRun = done.remoteInput.attemptRun;
    }
    if (attemptRun === null) attemptRun = false;
    var fq = done.fieldingQuality, tq = done.throwQuality;
    if (fq === null && done.remoteInput && typeof done.remoteInput.fieldingQuality === 'number') {
      fq = done.remoteInput.fieldingQuality;
      tq = done.remoteInput.throwQuality;
    }
    if (fq === null) {
      if (done.fieldHuman) {
        var q = computeFieldingQuality();
        fq = q.fieldingQuality; tq = q.throwQuality;
      } else {
        fq = aiFieldingQuality();
        tq = clamp01(fq + (Math.random() - 0.5) * 0.15);
      }
    }
    var finalOutcome = resolveInteractive(done.base, {
      attemptRun: !!attemptRun,
      fieldingQuality: clamp01(fq),
      throwQuality: clamp01(typeof tq === 'number' ? tq : fq)
    }) || done.base;
    enrichOutcome(finalOutcome, done.shot);
    if (finalOutcome.dismissal === 'runout') {
      finalOutcome.banner = finalOutcome.banner || 'WICKET!';
      haptic([60, 40, 90]);
    }
    clearInteractive();
    finalizeOutcome(finalOutcome, done.shot);
  }
  function hostOnInteractiveInput(msg) {
    if (!inter || inter.isGuest || msg.ballSeq !== inter.ballSeq) return;
    var guestBatting = match.batting === 1;
    inter.remoteInput = inter.remoteInput || {};
    // Validate side: guest may only answer for their own role. Clamp values.
    if (guestBatting && typeof msg.attemptRun === 'boolean') {
      inter.remoteInput.attemptRun = msg.attemptRun;
      scene.runAttempt = msg.attemptRun;
    }
    if (!guestBatting && typeof msg.fieldingQuality === 'number') {
      inter.remoteInput.fieldingQuality = clamp01(msg.fieldingQuality);
      inter.remoteInput.throwQuality = clamp01(
        typeof msg.throwQuality === 'number' ? msg.throwQuality : msg.fieldingQuality);
    }
    maybeFinishInteractiveEarly();
  }
  function guestOnInteractiveStart(msg) {
    if (!match || match.phase !== 'playing') return;
    turn.ballSeq = msg.ballSeq;
    turn.delivery = msg.delivery || turn.delivery;
    scene.delivery = turn.delivery;
    var base = msg.baseOutcome || {};
    enrichOutcome(base, msg.shot);
    // Guest shows their side's controls; base outcome is NOT applied here.
    startInteractive(base, msg.shot || null, msg.info || interactiveInfo(base), true);
  }

  /* ================= Slow-mo replays ================= */
  function replayEligible(outcome) {
    return outcome && (outcome.runs >= 4 || outcome.wicket);
  }
  function startReplay(proceed) {
    replayState = { proceed: proceed };
    scene.phase = 'replay';
    scene.replay = true;
    scene.phaseStart = performance.now();
    scene.outcomeMs = REPLAY_MS;
    setCommentary('🎬 Replay — slow motion');
    if (els.btnSkipReplay) els.btnSkipReplay.classList.remove('hidden');
    setTimer(function () { finishReplay(); }, REPLAY_MS);
  }
  function finishReplay() {
    if (!replayState) return;
    var proceed = replayState.proceed;
    replayState = null;
    scene.replay = false;
    if (els.btnSkipReplay) els.btnSkipReplay.classList.add('hidden');
    if (proceed) proceed();
  }
  function skipReplay() {
    if (!replayState) return;
    clearTimers();
    finishReplay();
  }
  function cancelReplay() {
    // Visual only: a new delivery/next ball cancels without side effects.
    replayState = null;
    scene.replay = false;
    if (els.btnSkipReplay) els.btnSkipReplay.classList.add('hidden');
  }
  if (els.btnSkipReplay) els.btnSkipReplay.addEventListener('click', function () {
    GCC.audio.unlock(); skipReplay();
  });

  function outcomeDuration(outcome) {
    if (!outcome) return 2200;
    if (outcome.runs === 6) return 3300;
    if (outcome.wicket) return 3100;
    if (outcome.runs === 4) return 3000;
    if (outcome.runs >= 1 && outcome.runs <= 3) return 3300; // running between wickets
    return 2200;
  }
  function playOutcome(outcome, shotDirection, events) {
    clearInteractive();
    scene.phase = 'outcome';
    scene.outcomeMs = outcomeDuration(outcome);
    // After an interactive window the ball is already in the outfield:
    // backdate the outcome timeline so the throw/run continues seamlessly
    // instead of replaying the shot from contact.
    scene.phaseStart = performance.now() -
      (outcome.interactiveResolved ? scene.outcomeMs * 0.45 : 0);
    scene.outcome = outcome;
    scene.outcomeSeq = match ? match.ballSeq : scene.outcomeSeq + 1;
    scene.shotDirection = shotDirection;
    if (outcome.shotId) scene.shotId = outcome.shotId;
    if (typeof outcome.creaseX === 'number' && !humanBatting()) scene.creaseX = outcome.creaseX;
    scene.shotLoft = !!outcome.loft;
    scene.showLandingMarker = false;
    scene.showAimMarker = false;
    if (typeof outcome.speedKmh === 'number') scene.lastSpeedKmh = outcome.speedKmh;
    if (outcome.timingLabel) {
      var cls = outcome.timingLabel.indexOf('Perfect') === 0 ? 'perfect'
        : outcome.timingLabel.indexOf('Good') === 0 ? 'good' : 'bad';
      showTimingFeedback(
        (outcome.shotName ? outcome.shotName + ' · ' : '') + outcome.timingLabel, cls);
    }
    if (shotDirection && !scene.swingStartedAt) scene.swingStartedAt = performance.now() - 120;
    scene.showTimingRing = false;
    scene.excitement = outcome.runs >= 4 || outcome.wicket ? 1 : 0.35;
    scene.celebrate = !!outcome.wicket;
    showControls(null);
    updateHUD();
    setCommentary(commentaryText(outcome) +
      (typeof GCC.commentaryFor === 'function' ? ''
        : (outcome.speedKmh ? ' · ⚡ ' + outcome.speedKmh + ' km/h' : '') +
          (outcome.variation ? ' · ' + variationById(outcome.variation).name : '')));
    if (!outcome.interactiveResolved && shotDirection && shotDirection !== 'defend' && outcome.quality > 0.25) {
      GCC.audio.batHit(Math.min(1, outcome.quality));
    } else if (!outcome.interactiveResolved && shotDirection === 'defend') {
      GCC.audio.batHit(0.25);
    }
    if (outcome.wicket) haptic([70, 40, 110]);
    else if (outcome.runs >= 6) haptic([40, 30, 40, 30, 90]);
    else if (outcome.runs >= 4) haptic([35, 25, 60]);
    else if (shotDirection && outcome.quality > 0.4) haptic(16);
    setTimer(function () { GCC.audio.forOutcome(outcome); }, outcome.wicket ? 250 : 420);
    if (outcome.banner) {
      var cls = outcome.banner === 'SIX!' ? 'gold'
        : (outcome.banner === 'WICKET!' || outcome.banner === 'RUN OUT!') ? 'red'
        : (outcome.banner === 'FOUR!' || outcome.banner === 'SAVED!') ? 'teal' : '';
      var sp2 = match ? strikerPlayer() : null;
      var sub = outcome.wicket && bowlerPlayer() ? bowlerPlayer().name + ' strikes!'
        : outcome.runs >= 4 && sp2 ? sp2.name + (outcome.shotName ? ' · ' + outcome.shotName : '')
        : outcome.shotName || '';
      showBanner(outcome.banner, cls, sub);
    }
    setTimer(function () {
      if (!match) return;
      var proceed = function () {
        if (!match) return;
        if (events && events.matchEnded) showResult();
        else if (events && events.inningsEnded) showBreak();
        else if (match.phase === 'result') showResult();
        else if (match.phase === 'break') showBreak();
        else nextBall();
      };
      if (replayEligible(outcome)) startReplay(proceed);
      else proceed();
    }, scene.outcomeMs * (outcome.interactiveResolved ? 0.55 : 1) + 450);
  }

  /* ---------------- Innings break & result ---------------- */
  function showBreak() {
    clearTimers();
    cancelReplay();
    clearInteractive();
    showControls(null);
    syncSceneTeams();
    updateHUD();
    var first = match.firstInnings;
    els.breakTitle.textContent = 'Innings Break';
    els.breakText.innerHTML = '';
    var line1 = document.createElement('div');
    line1.textContent = teamOf(first.team).name + ' scored ' + first.runs + '/' + first.wickets +
      ' (' + GCC.oversText(first.balls) + ' overs).';
    var line2 = document.createElement('div');
    var chasing = GCC.bowlingIndex(match);
    line2.textContent = teamOf(chasing).name + ' need ' + match.target + ' runs from ' +
      match.oversLimit + (match.oversLimit === 1 ? ' over' : ' overs') + ' to win.';
    els.breakText.appendChild(line1); els.breakText.appendChild(line2);
    var guestWaiting = match.mode === 'online' && match.role === 'guest';
    els.btnBreakContinue.classList.toggle('hidden', guestWaiting);
    if (guestWaiting) {
      var wait = document.createElement('div');
      wait.className = 'hint';
      wait.textContent = 'Waiting for the host to start the chase…';
      els.breakText.appendChild(wait);
    }
    renderScorecardInto(els.breakScorecard);
    drawWagon(els.breakWagonCanvas);
    showPanel(els.breakPanel);
    setCommentary(null);
  }
  els.btnBreakContinue.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'break') return;
    GCC.startSecondInnings(match);
    if (typeof GCC.ensureV5 !== 'function') {
      match.strikerIdx = 0; match.nonStrikerIdx = 1; match.bowlerIdx = defaultBowlerIdx();
    } else ensureV5Local();
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'state_sync', state: guestCopy(match) });
    }
    showPanel(null);
    syncSceneTeams();
    updateHUD();
    nextBall();
  });

  function showResult() {
    clearTimers();
    cancelReplay();
    clearInteractive();
    showControls(null);
    updateHUD();
    setCommentary(null);
    scene.phase = 'idle';
    scene.phaseStart = performance.now();
    scene.celebrate = true;
    scene.excitement = 1;
    if (match.result && match.result.winner !== null) {
      scene.battingTeam = teamOf(match.result.winner);
      scene.bowlingTeam = teamOf(match.result.winner === 0 ? 1 : 0);
    }
    els.resultTitle.textContent = match.result && match.result.winner === null ? 'It\'s a Tie!' : 'Match Result';
    els.resultText.textContent = match.result ? match.result.text : '';
    var first = match.firstInnings;
    els.resultScore.textContent = first
      ? teamOf(first.team).code + ' ' + first.runs + '/' + first.wickets + '  ·  ' +
        teamOf(match.batting).code + ' ' + match.runs + '/' + match.wickets +
        ' (' + GCC.oversText(match.balls) + ' ov)'
      : '';
    els.btnRematch.textContent = match.mode === 'online' && match.role === 'guest'
      ? 'Ask for Rematch ↻' : 'Rematch ↻';
    renderScorecardInto(els.resultScorecard);
    drawWagon(els.resultWagonCanvas);
    showPanel(els.result);
    GCC.audio.cheer(true);
  }

  els.btnRematch.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match) return;
    if (match.mode === 'online' && match.role === 'guest') {
      GCC.net.send({ type: 'rematch_request' });
      toast('Rematch requested — waiting for the host…', true);
      return;
    }
    restartMatch();
  });
  els.btnResultMenu.addEventListener('click', function () {
    GCC.audio.click();
    leaveToMenu(true);
  });

  function restartMatch() {
    var prev = match;
    match = GCC.createMatch({
      mode: prev.mode, teamCodes: prev.teamCodes, labels: prev.labels,
      overs: prev.oversLimit, wickets: prev.wicketsLimit, difficulty: prev.difficulty,
      battingFirst: 0, toss: true, tossCaller: prev.mode === 'online' ? 1 : 0, role: prev.role, roomCode: prev.roomCode,
      peerId: prev.peerId, myIndex: prev.myIndex, muted: GCC.audio.isMuted(),
      fieldPreset: prev.fieldPreset
    });
    if (prev.fieldByTeam) match.fieldByTeam = prev.fieldByTeam.slice();
    match.phase = 'toss';
    match.toss = { caller: match.mode === 'online' ? 1 : 0, call: null, result: null, winner: null, choice: null };
    match.orderReady = [false, false];
    orderReadyMine = false;
    ensureV5Local();
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'start', state: guestCopy(match) });
    }
    toast('Rematch — to the toss!', true);
    beginMatch();
  }

  /* ---------------- Leave ---------------- */
  els.btnLeave.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    askConfirm('Leave the match?',
      match && match.mode === 'online'
        ? 'The match will end for both players and all match data will be deleted.'
        : 'All match data will be deleted.',
      function (yes) { if (yes) leaveToMenu(true); });
  });

  function leaveToMenu(notifyOpponent) {
    intentionalLeave = true;
    clearTimers();
    cancelReplay();
    clearInteractive();
    hideReleaseMeter();
    setLoft(false);
    setDefend(false);
    turn.moveDir = 0; turn.footwork = null; turn.creaseX = 0;
    scene.creaseX = 0; scene.showAimMarker = false;
    scene.menuMode = true;
    if (notifyOpponent && match && match.mode === 'online') {
      GCC.net.send({ type: 'leave' });
    }
    GCC.net.close();
    match = null;
    lobby = null;
    pendingGuestTeam = null;
    guestNeedsTeamPick = false;
    GCC.storage.clear();
    clearFlowTimeout();
    commentaryHistory = [];
    els.hud.classList.add('hidden');
    els.btnLeave.classList.add('hidden');
    if (els.btnScorecard) els.btnScorecard.classList.add('hidden');
    if (els.scorecardPanel) els.scorecardPanel.classList.add('hidden');
    if (els.timingStrip) els.timingStrip.classList.add('hidden');
    if (els.fieldDiagramWrap) els.fieldDiagramWrap.classList.add('hidden');
    if (els.rotateHint) els.rotateHint.classList.add('hidden');
    if (els.btnWagon) els.btnWagon.classList.add('hidden');
    if (els.panelWagon) els.panelWagon.classList.add('hidden');
    scene.lastSpeedKmh = null;
    setCommentary(null);
    showControls(null);
    scene.phase = 'idle';
    scene.phaseStart = performance.now();
    scene.celebrate = false;
    scene.excitement = 0;
    previewSceneTeams();
    showPanel(els.menu);
  }

  /* ---------------- Local / computer match start ---------------- */
  function startLocalMatch() {
    var settings = readMatchSettings();
    var doToss = setup.batFirst === 'toss';
    var battingFirst = doToss ? 0 : setup.batFirst === 'a' ? 0 : 1;
    match = GCC.createMatch({
      mode: setup.mode,
      teamCodes: [setup.teamA, setup.teamB],
      labels: setup.mode === 'local' ? ['Player 1', 'Player 2'] : ['You', 'Computer'],
      overs: settings.overs, wickets: settings.wickets,
      difficulty: setup.difficulty, battingFirst: battingFirst, toss: doToss, tossCaller: 0,
      myIndex: setup.mode === 'computer' ? 0 : null,
      muted: GCC.audio.isMuted()
    });
    lobby = null;
    match.phase = doToss ? 'toss' : 'pitch';
    match.toss = doToss ? { caller: setup.mode === 'online' ? 1 : 0, call: null, result: null, winner: null, choice: null } : { winner: battingFirst, choice: 'bat', stage: 'done', skipped: true };
    match.orderReady = [false, false];
    orderReadyMine = false;
    ensureV5Local();
    beginMatch();
  }

  /* ---------------- Online ---------------- */
  function guestCopy(state) {
    var copy = JSON.parse(JSON.stringify(state));
    copy.role = 'guest';
    copy.myIndex = 1;
    return copy;
  }

  function showLobby(status, showStart) {
    showPanel(els.lobby);
    showControls(null);
    els.lobbyStatus.textContent = status;
    els.btnLobbyStart.classList.toggle('hidden', !showStart);
  }

  function startOnlineHost(existingLobby) {
    var settings = existingLobby
      ? { overs: existingLobby.overs, wickets: existingLobby.wickets }
      : readMatchSettings();
    var code = existingLobby ? existingLobby.roomCode : GCC.net.makeCode();
    lobby = {
      v: 1, phase: 'lobby', mode: 'online', role: 'host',
      roomCode: code, peerId: null,
      myTeam: existingLobby ? existingLobby.myTeam : setup.teamA,
      overs: settings.overs, wickets: settings.wickets,
      batFirst: existingLobby ? existingLobby.batFirst : setup.batFirst,
      muted: GCC.audio.isMuted()
    };
    pendingGuestTeam = null;
    intentionalLeave = false;
    GCC.storage.save(lobby);
    els.btnLeave.classList.remove('hidden');
    els.lobbyTitle.textContent = 'Waiting for your friend…';
    els.lobbyCodeWrap.classList.remove('hidden');
    els.lobbyCode.textContent = code;
    showLobby('Creating your room…', false);
    GCC.net.createHost(code, hostHandlers());
  }

  function hostHandlers() {
    return {
      onOpen: function (peerId) {
        if (lobby) { lobby.peerId = peerId; GCC.storage.save(lobby); }
        if (match) { match.peerId = peerId; saveMatch(); }
        if (!match) els.lobbyStatus.textContent = 'Room ready. Share the code — waiting for your friend to join…';
      },
      onStatus: function (msg) { els.lobbyStatus.textContent = msg; },
      onConnect: function () {
        reconnectAttempts = 0;
        if (!match) els.lobbyStatus.textContent = 'Friend connected! Waiting for their team choice…';
      },
      onData: hostOnData,
      onClose: function () {
        if (intentionalLeave) return;
        if (match && match.phase === 'playing') {
          clearTimers();
          turn.awaitingShot = false;
          scene.phase = 'idle';
          scene.phaseStart = performance.now();
          showPanel(null);
          showWaiting('Opponent disconnected. Waiting for them to reconnect… (the match is saved in this tab)');
          toast('Opponent disconnected — waiting for reconnect.', true);
        } else if (!match) {
          pendingGuestTeam = null;
          showLobby('Your friend disconnected. Still waiting — share the code again.', false);
        }
      },
      onError: function (err) {
        if (intentionalLeave) return;
        toast(err.message);
        if (!match) showLobby(err.message, false);
      }
    };
  }

  function hostOnData(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'hello') {
      if (match) { // reconnect during/after a match
        GCC.net.send({ type: 'resume', state: guestCopy(match) });
        resumeAfterReconnect();
        return;
      }
      if (!lobby) return;
      if (msg.team === lobby.myTeam) {
        GCC.net.send({ type: 'team_taken', hostTeam: lobby.myTeam });
        els.lobbyStatus.textContent = 'Your friend picked the same team — they\'re choosing another…';
        return;
      }
      pendingGuestTeam = msg.team;
      GCC.net.send({
        type: 'welcome', hostTeam: lobby.myTeam,
        overs: lobby.overs, wickets: lobby.wickets
      });
      els.lobbyTitle.textContent = 'Opponent joined! 🎉';
      showLobby('You: ' + GCC.teamByCode(lobby.myTeam).name +
        '  vs  Friend: ' + GCC.teamByCode(pendingGuestTeam).name +
        ' · ' + lobby.overs + (lobby.overs === 1 ? ' over' : ' overs') +
        ', ' + lobby.wickets + ' wickets. Ready when you are!', true);
      GCC.audio.cheer(false);
      return;
    }
    if (msg.type === 'resume') {
      if (match) {
        GCC.net.send({ type: 'resume', state: guestCopy(match) });
        resumeAfterReconnect();
      }
      return;
    }
    if (!match) return;
    if (msg.type === 'toss_call') {
      if (match.phase === 'toss' && tossStage() === 'call') {
        hostResolveTossCall(msg.call === 'tails' ? 'tails' : 'heads');
      }
      return;
    }
    if (msg.type === 'toss_choice') {
      if (match.phase === 'toss' && tossStage() === 'choice' && match.toss.winner === 1) {
        hostResolveTossChoice(msg.choice === 'bowl' ? 'bowl' : 'bat');
      }
      return;
    }
    if (msg.type === 'order_update') {
      if (match.phase !== 'order' || msg.team !== 1 || !Array.isArray(msg.names)) return;
      var xi = match.players[1] || [];
      var byName = {};
      xi.forEach(function (pl) { byName[pl.name] = pl; });
      if (msg.names.length !== xi.length) return;
      var reordered = [];
      for (var oi = 0; oi < msg.names.length; oi++) {
        if (!byName[msg.names[oi]]) return; // not a permutation — reject
        reordered.push(byName[msg.names[oi]]);
        delete byName[msg.names[oi]];
      }
      match.players[1] = reordered;
      saveMatch();
      GCC.net.send({ type: 'order_sync', state: guestCopy(match) });
      if (!els.orderPanel.classList.contains('hidden')) renderOrder();
      return;
    }
    if (msg.type === 'order_ready') {
      if (match.phase !== 'order') return;
      if (!Array.isArray(match.orderReady)) match.orderReady = [false, false];
      match.orderReady[1] = true;
      saveMatch();
      if (match.orderReady[0] && match.orderReady[1]) startPlayingFromOrder();
      else if (!els.orderPanel.classList.contains('hidden')) renderOrder();
      return;
    }
    if (msg.type === 'interactive_input') { hostOnInteractiveInput(msg); return; }
    if (msg.type === 'field') {
      // Only the bowling side sets the field.
      if (!iAmBowling() && msg.field) {
        GCC.setFieldPreset(match, msg.field);
        scene.fieldPreset = match.fieldPreset;
        saveMatch();
        drawFieldMap();
      }
      return;
    }
    if (msg.type === 'crease') {
      if (!iAmBatting() && typeof msg.creaseX === 'number') {
        turn.remoteCreaseX = GCC.clamp(msg.creaseX, GCC.CREASE_MIN, GCC.CREASE_MAX);
        turn.remoteFoot = ['front', 'back'].indexOf(msg.foot) >= 0 ? msg.foot : null;
        turn.remoteMode = validShotMode(msg.mode);
      }
      return;
    }
    if (msg.type === 'delivery_choice') {
      if (match.phase !== 'playing' || msg.ballSeq !== turn.ballSeq) return;
      if (iAmBatting()) {
        var delivery = GCC.normalizeDelivery(msg.delivery || {});
        var gv = variationById(msg.delivery && msg.delivery.variation);
        delivery.variation = gv.id;
        delivery.type = variationType(gv);
        delivery.slower = variationSlower(gv);
        delivery.power = clamp01(typeof (msg.delivery && msg.delivery.power) === 'number'
          ? msg.delivery.power : 0.62);
        delivery.field = msg.delivery && msg.delivery.field
          ? GCC.fieldPresetById(msg.delivery.field).id : match.fieldPreset;
        GCC.setFieldPreset(match, delivery.field);
        scene.fieldPreset = delivery.field;
        GCC.net.send({ type: 'delivery_start', ballSeq: turn.ballSeq, delivery: delivery });
        startDelivery(delivery);
      }
    } else if (msg.type === 'shot') {
      if (match.phase !== 'playing' || msg.ballSeq !== turn.ballSeq || turn.resolved) return;
      if (typeof msg.creaseX === 'number') {
        turn.remoteCreaseX = GCC.clamp(msg.creaseX, GCC.CREASE_MIN, GCC.CREASE_MAX);
      }
      if (msg.shot) {
        var validDirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'defend', 'leave'];
        var shot = {
          shotId: GCC.shotById(msg.shot.shotId) ? msg.shot.shotId : null,
          foot: ['front', 'back', 'auto'].indexOf(msg.shot.foot) >= 0 ? msg.shot.foot : 'auto',
          dir: validDirs.indexOf(msg.shot.dir) >= 0 ? msg.shot.dir : 'N',
          direction: msg.shot.direction,
          timing: GCC.clamp(msg.shot.timing || 0, -800, 800),
          loft: !!msg.shot.loft,
          power: clamp01(typeof msg.shot.power === 'number' ? msg.shot.power : 0.68),
          creaseX: GCC.clamp(msg.shot.creaseX || 0, GCC.CREASE_MIN, GCC.CREASE_MAX),
          mode: validShotMode(msg.shot.mode)
        };
        if (shot.mode === 'defence') { shot.shotId = 'defend'; shot.dir = 'defend'; shot.direction = 'defend'; shot.loft = false; }
        if (shot.mode === 'loft' && shot.shotId !== 'defend' && shot.shotId !== 'leave') shot.loft = true;
        if (shot.mode === 'stroke') shot.loft = false;
        turn.remoteCreaseX = shot.creaseX;
        scene.shotDirection = shot.direction;
        scene.shotId = shot.shotId;
        scene.shotFoot = shot.foot;
        scene.shotDir = shot.dir;
        scene.shotLoft = !!shot.loft;
        if (!scene.swingStartedAt) scene.swingStartedAt = performance.now();
        scene.swingContactAt = turn.contactTime;
        resolveBall(shot);
      } else {
        resolveBall(null);
      }
    } else if (msg.type === 'rematch_request') {
      askConfirm('Rematch?', 'Your opponent wants a rematch. Play again with the same teams?', function (yes) {
        if (yes) restartMatch();
        else GCC.net.send({ type: 'rematch_declined' });
      });
    } else if (msg.type === 'leave') {
      toast('Your opponent left the match.');
      leaveToMenu(false);
    }
  }

  function resumeAfterReconnect() {
    toast('Opponent reconnected — resuming the match.', true);
    if (!match) return;
    if (match.phase === 'toss') showToss();
    else if (match.phase === 'pitch') showPitch();
    else if (match.phase === 'order') showOrder();
    else if (match.phase === 'playing') nextBall();
    else if (match.phase === 'break') showBreak();
    else if (match.phase === 'result') showResult();
  }

  els.btnLobbyStart.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!lobby || !pendingGuestTeam) return;
    var doToss = lobby.batFirst === 'toss';
    var battingFirst = doToss ? 0 : lobby.batFirst === 'a' ? 0 : 1;
    match = GCC.createMatch({
      mode: 'online',
      teamCodes: [lobby.myTeam, pendingGuestTeam],
      labels: ['Host', 'Guest'],
      overs: lobby.overs, wickets: lobby.wickets,
      battingFirst: battingFirst, toss: doToss, tossCaller: 1, role: 'host',
      roomCode: lobby.roomCode, peerId: GCC.net.myPeerId(),
      myIndex: 0, muted: GCC.audio.isMuted()
    });
    match.phase = doToss ? 'toss' : 'pitch';
    match.toss = doToss ? { caller: 1, call: null, result: null, winner: null, choice: null } : { caller: 1, winner: battingFirst, choice: 'bat', stage: 'done', skipped: true };
    match.orderReady = [false, false];
    orderReadyMine = false;
    ensureV5Local();
    lobby = null;
    GCC.net.send({ type: 'start', state: guestCopy(match) });
    beginMatch();
  });

  els.btnLobbyCancel.addEventListener('click', function () {
    GCC.audio.click();
    leaveToMenu(true);
  });

  function copyText(text, doneMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast(doneMsg, true); }
      catch (e) { toast('Copy failed — the code is: ' + text, true); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(doneMsg, true); }, fallback);
    } else fallback();
  }
  els.btnCopyCode.addEventListener('click', function () {
    if (lobby) copyText(lobby.roomCode, 'Room code copied!');
  });
  els.btnCopyLink.addEventListener('click', function () {
    if (!lobby) return;
    var base = location.origin && location.origin !== 'null'
      ? location.origin + location.pathname
      : location.href.split('?')[0];
    copyText(base + '?room=' + lobby.roomCode, 'Invite link copied! Send it to your friend.');
  });

  function startOnlineGuest(existingLobby) {
    var code = existingLobby ? existingLobby.roomCode : GCC.net.normalizeCode(els.inputRoomCode.value);
    if (!existingLobby && code.length < 4) {
      setupError('Enter the room code your friend shared (5 characters).');
      return;
    }
    lobby = {
      v: 1, phase: 'lobby', mode: 'online', role: 'guest',
      roomCode: code, peerId: null,
      myTeam: existingLobby ? existingLobby.myTeam : setup.teamA,
      muted: GCC.audio.isMuted()
    };
    intentionalLeave = false;
    GCC.storage.save(lobby);
    els.btnLeave.classList.remove('hidden');
    els.lobbyTitle.textContent = 'Joining room…';
    els.lobbyCodeWrap.classList.add('hidden');
    showLobby('Connecting to room ' + code + '…', false);
    GCC.net.joinRoom(code, guestHandlers());
  }

  function guestHandlers() {
    return {
      onOpen: function (peerId) {
        if (lobby) { lobby.peerId = peerId; GCC.storage.save(lobby); }
        if (match) { match.peerId = peerId; saveMatch(); }
      },
      onConnect: function () {
        reconnectAttempts = 0;
        if (match) {
          GCC.net.send({ type: 'resume', version: match.version });
          showWaiting('Reconnected! Syncing the match…');
        } else if (lobby) {
          GCC.net.send({ type: 'hello', team: lobby.myTeam });
          showLobby('Connected! Waiting for the host to start the match…', false);
        }
      },
      onData: guestOnData,
      onClose: function () {
        if (intentionalLeave) return;
        // Auto-reconnect: the host may have refreshed their tab.
        if ((match && match.phase === 'playing') || lobby) {
          clearTimers();
          turn.awaitingShot = false;
          scene.phase = 'idle';
          scene.phaseStart = performance.now();
          showPanel(null);
          showWaiting('Connection lost. Trying to reconnect… (your match is saved in this tab)');
          scheduleGuestReconnect();
        }
      },
      onError: function (err) {
        if (intentionalLeave) return;
        if (match || lobby) {
          // During a match/lobby, keep trying quietly for a while.
          if (reconnectAttempts < 12) { scheduleGuestReconnect(); return; }
        }
        toast(err.message);
        if (!match) showLobby(err.message + ' Go back and check the code.', false);
      }
    };
  }

  function scheduleGuestReconnect() {
    if (intentionalLeave) return;
    reconnectAttempts += 1;
    if (reconnectAttempts > 15) {
      showWaiting('Could not reconnect. The host may have closed their tab — the match has ended. Use Leave to go back.');
      toast('Could not reconnect to the host.');
      return;
    }
    var code = match ? match.roomCode : lobby && lobby.roomCode;
    if (!code) return;
    setTimer(function () {
      if (!intentionalLeave) GCC.net.joinRoom(code, guestHandlers());
    }, 3500);
  }

  function guestOnData(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'room_full') {
      toast('That room already has two players.');
      leaveToMenu(false);
      return;
    }
    if (msg.type === 'team_taken') {
      guestNeedsTeamPick = true;
      setup.mode = 'online';
      setup.onlineRole = 'guest';
      setup.teamA = GCC.TEAMS.filter(function (t) { return t.code !== msg.hostTeam; })[0].code;
      refreshSetupUI();
      showPanel(els.setup);
      setupError('Your friend already picked ' + GCC.teamByCode(msg.hostTeam).name + '. Choose a different team!');
      return;
    }
    if (msg.type === 'welcome') {
      els.lobbyTitle.textContent = 'You\'re in! 🎉';
      showLobby('Host: ' + GCC.teamByCode(msg.hostTeam).name + '  vs  You: ' +
        GCC.teamByCode(lobby.myTeam).name + ' · ' + msg.overs +
        (msg.overs === 1 ? ' over' : ' overs') + ', ' + msg.wickets +
        ' wickets. Waiting for the host to start…', false);
      GCC.audio.cheer(false);
      return;
    }
    if (msg.type === 'start' || msg.type === 'resume') {
      match = msg.state;
      ensureV5Local();
      lobby = null;
      orderReadyMine = !!(Array.isArray(match.orderReady) && match.orderReady[1]);
      saveMatch();
      if (msg.type === 'start' && match.tossText) toast(match.tossText, true);
      if (msg.type === 'resume') toast('Match synced — resuming.', true);
      beginMatch();
      return;
    }
    if (msg.type === 'toss_result') {
      match = msg.state;
      ensureV5Local();
      lobby = null;
      saveMatch();
      showPanel(els.tossPanel);
      showControls(null);
      updateHUD();
      afterTossFlip();
      return;
    }
    if (msg.type === 'phase_sync' || msg.type === 'order_sync') {
      var wasOrder = match && match.phase === 'order';
      match = msg.state;
      ensureV5Local();
      lobby = null;
      saveMatch();
      if (match.phase === 'pitch') showPitch();
      else if (match.phase === 'order') {
        if (msg.type === 'order_sync' && wasOrder && !els.orderPanel.classList.contains('hidden')) renderOrder();
        else showOrder();
      }
      else if (match.phase === 'toss') showToss();
      return;
    }
    if (!match) return;
    if (msg.type === 'field') {
      if (!iAmBowling() && msg.field) {
        match.fieldPreset = GCC.fieldPresetById(msg.field).id;
        if (!match.fieldByTeam) match.fieldByTeam = ['balanced', 'balanced'];
        match.fieldByTeam[GCC.bowlingIndex(match)] = match.fieldPreset;
        scene.fieldPreset = match.fieldPreset;
        saveMatch();
        drawFieldMap();
      }
      return;
    }
    if (msg.type === 'crease') {
      if (!iAmBatting() && typeof msg.creaseX === 'number') {
        turn.remoteCreaseX = GCC.clamp(msg.creaseX, GCC.CREASE_MIN, GCC.CREASE_MAX);
        turn.remoteFoot = ['front', 'back'].indexOf(msg.foot) >= 0 ? msg.foot : null;
        turn.remoteMode = validShotMode(msg.mode);
      }
      return;
    }
    if (msg.type === 'interactive_start') { guestOnInteractiveStart(msg); return; }
    if (msg.type === 'delivery_start') {
      if (match.phase === 'playing') {
        turn.ballSeq = msg.ballSeq;
        startDelivery(msg.delivery, { runupMs: iAmBatting() ? 1250 : 340 });
      }
    } else if (msg.type === 'outcome') {
      var events = {
        matchEnded: msg.state.phase === 'result',
        inningsEnded: msg.state.phase === 'break'
      };
      match = msg.state;
      normalizeMatchData();
      saveMatch();
      turn.delivery = msg.delivery;
      scene.delivery = msg.delivery;
      if (msg.shot) {
        scene.shotId = msg.shot.shotId || scene.shotId;
        scene.shotFoot = msg.shot.foot || scene.shotFoot;
        scene.shotDir = msg.shot.dir || scene.shotDir;
      }
      if (typeof msg.creaseX === 'number') turn.remoteCreaseX = msg.creaseX;
      enrichOutcome(msg.outcome, msg.shot);
      playOutcome(msg.outcome, msg.shotDirection, events);
    } else if (msg.type === 'state_sync') {
      match = msg.state;
      ensureV5Local();
      saveMatch();
      if (match.phase === 'playing') { showPanel(null); syncSceneTeams(); updateHUD(); nextBall(); }
      else if (match.phase === 'toss') showToss();
      else if (match.phase === 'pitch') showPitch();
      else if (match.phase === 'order') showOrder();
      else if (match.phase === 'break') showBreak();
      else if (match.phase === 'result') showResult();
    } else if (msg.type === 'rematch_declined') {
      toast('The host declined the rematch.');
    } else if (msg.type === 'leave') {
      toast('Your opponent left the match.');
      leaveToMenu(false);
    }
  }

  /* ---------------- Camera toggle ---------------- */
  var CAMERA_NAMES = { broadcast: 'Broadcast', batting: 'Batting', wide: 'Wide' };
  function cycleCamera() {
    GCC.audio.unlock();
    if (GCC.render3d) {
      var mode = GCC.render3d.cycleCamera();
      els.btnCamera.title = 'Camera: ' + CAMERA_NAMES[mode] + ' (C)';
      toast('Camera: ' + CAMERA_NAMES[mode], true);
    } else {
      toast('3D camera unavailable — 2D fallback view', true);
    }
    GCC.audio.click();
  }
  els.btnCamera.addEventListener('click', cycleCamera);

  /* ---------------- Canvas sizing + render loop ---------------- */
  var viewW = 0, viewH = 0;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (GCC.render3d) GCC.render3d.resize(viewW, viewH);
    updateReserve();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  var lastFrameAt = 0;
  function frame(now) {
    scene.excitement = Math.max(0, scene.excitement - 0.004);
    if (turn.meterActive) {
      els.meterNeedle.style.left = (meterPosition(now) * 100) + '%';
    }
    if (inter && els.interactiveTimerFill) {
      els.interactiveTimerFill.style.width =
        Math.max(0, (inter.deadline - now) / INTERACTIVE_MS * 100) + '%';
    }
    var frameDt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 0.016;
    lastFrameAt = now;
    if (match && match.phase === 'playing' && humanBatting() &&
        els.help.classList.contains('hidden') &&
        (scene.phase === 'idle' || scene.phase === 'runup' || scene.phase === 'delivery')) {
      var move = turn.moveDir;
      if (keysDown.a) move = -1;
      else if (keysDown.d) move = 1;
      if (move !== 0 && !turn.shotTaken) {
        turn.creaseX = GCC.clamp(turn.creaseX + move * frameDt * 1.7,
          GCC.CREASE_MIN, GCC.CREASE_MAX);
        updateCreaseUI();
        if (match.mode === 'online' && now - turn.lastCreaseSync > 140) {
          turn.lastCreaseSync = now;
          GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100, foot: currentFootwork(), mode: turn.shotMode });
        }
      }
      scene.creaseX = turn.creaseX;
    } else if (match && match.phase === 'playing') {
      var targetCrease = (match.mode === 'online' && !iAmBatting())
        ? turn.remoteCreaseX : turn.creaseX;
      scene.creaseX += (targetCrease - scene.creaseX) * Math.min(1, frameDt * 7);
    }
    if (GCC.render3d) {
      GCC.render3d.draw(scene, now);
    } else {
      GCC.render.draw(ctx, viewW, viewH, scene, now);
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- Boot: restore from sessionStorage ----------------
     Refresh -> restore exactly where the match was (start of current ball).
     Tab closed -> sessionStorage is gone, so we land on the menu. */
  function boot() {
    resize();
    applyMuted(loadMuted());
    applyGraphics(loadGraphics(), false);
    buildGuide();
    buildFieldButtons();
    buildVariationWheel();
    setVariation(turn.variation, false);
    setShotMode(turn.shotMode, false);
    updateAimUI();
    drawFieldMap();
    requestAnimationFrame(frame);

    var saved = GCC.storage.load();
    if (saved && saved.mode === 'online' && saved.phase === 'lobby') {
      setup.mode = 'online';
      setup.onlineRole = saved.role;
      setup.teamA = saved.myTeam || 'IND';
      if (saved.role === 'host') startOnlineHost(saved);
      else startOnlineGuest(saved);
      toast('Restored your room after refresh.', true);
      return;
    }
    if (saved && saved.teamCodes && saved.phase) {
      match = saved;
      ensureV5Local();
      if (!match.fieldByTeam) match.fieldByTeam = ['balanced', 'balanced'];
      if (!match.fieldPreset) match.fieldPreset = match.fieldByTeam[GCC.bowlingIndex(match)];
      scene.fieldPreset = match.fieldPreset;
      turn.creaseX = match.creaseX || 0;
      scene.creaseX = turn.creaseX;
      els.btnLeave.classList.remove('hidden');
      syncSceneTeams();
      updateHUD();
      if (match.mode === 'online') {
        intentionalLeave = false;
        orderReadyMine = !!(Array.isArray(match.orderReady) && match.myIndex != null && match.orderReady[match.myIndex]);
        if (['toss', 'pitch', 'order', 'break', 'result'].indexOf(match.phase) >= 0) {
          beginMatch(); // restore exact pre-match screen
        } else {
          showPanel(null);
          showWaiting('Reconnecting to your opponent…');
        }
        if (match.role === 'host') {
          GCC.net.createHost(match.roomCode, hostHandlers());
          // If the guest never left, they'll reconnect to us; if they're
          // still connected to the old tab session, their auto-reconnect
          // brings them back. Resume the turn meanwhile so the host isn't stuck.
          setTimer(function () {
            if (match && !GCC.net.isConnected()) {
              showWaiting('Waiting for your opponent to reconnect… (share code ' + match.roomCode + ' if needed)');
            }
          }, 2500);
        } else {
          GCC.net.joinRoom(match.roomCode, guestHandlers());
        }
        toast('Match restored after refresh.', true);
      } else {
        beginMatch();
        toast('Match restored after refresh.', true);
      }
      return;
    }

    // Invite link: ?room=CODE opens the join screen pre-filled.
    var params = new URLSearchParams(location.search);
    var room = params.get('room');
    if (room) {
      setup.onlineRole = 'guest';
      openSetup('online');
      setSegmented('online-role', 'role', 'guest');
      refreshSetupUI();
      els.inputRoomCode.value = GCC.net.normalizeCode(room);
      toast('You were invited to room ' + GCC.net.normalizeCode(room) + ' — pick your team and join!', true);
      return;
    }
    showPanel(els.menu);
    previewSceneTeams();
    var guideSeen = false;
    try { guideSeen = sessionStorage.getItem('gully-cricket-clash:guide-seen') === '1'; } catch (e) {}
    if (!guideSeen) {
      toast('New here? Tap 📖 How to Play for shot combos, crease movement and field settings!', true);
    }
  }

  boot();
})();
