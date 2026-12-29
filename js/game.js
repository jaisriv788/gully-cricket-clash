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
    fieldMap: $('field-map'), fieldMapLabel: $('field-map-label'), bowlField: $('bowl-field')
  };
  var PANELS = [els.menu, els.setup, els.lobby, els.pass, els.breakPanel, els.result];
  var CONTROL_BARS = [els.controlsBowling, els.controlsBatting, els.controlsWaiting, els.controlsInteractive];

  /* ---------------- App state ---------------- */
  var setup = {
    mode: 'computer', teamA: 'IND', teamB: 'AUS',
    overs: 2, wickets: 3, difficulty: 'normal',
    batFirst: 'a', onlineRole: 'host'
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
    scene.menuMode = (panel === els.menu || panel === els.setup);
  }
  function showControls(bar) {
    CONTROL_BARS.forEach(function (b) { b.classList.toggle('hidden', b !== bar); });
    requestAnimationFrame(updateReserve);
  }
  function updateReserve() {
    var visible = CONTROL_BARS.filter(function (b) { return !b.classList.contains('hidden'); })[0];
    scene.reserveBottom = visible ? visible.offsetHeight + 22 : 0;
    els.commentary.style.bottom = (scene.reserveBottom + 12) + 'px';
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
  function showBanner(text, cls) {
    if (!text) return;
    els.bannerText.textContent = text;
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
  function setCommentary(text) {
    if (!text) { els.commentary.classList.add('hidden'); return; }
    els.commentary.textContent = text;
    els.commentary.classList.remove('hidden');
    updateReserve();
  }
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
  function buildGuide() {
    var shotsBody = document.querySelector('#guide-shots tbody');
    if (shotsBody && !shotsBody.children.length) {
      GCC.SHOT_COMBOS.forEach(function (c) {
        var tr = document.createElement('tr');
        var touch = c.touch
          .replace(/FRONT\s*\+\s*(swipe\s*)?/, 'FRONT chip + swipe ')
          .replace(/BACK\s*\+\s*(swipe\s*)?/, 'BACK chip + swipe ');
        [c.name, c.keys, touch, c.best].forEach(function (text, i) {
          var td = document.createElement('td');
          if (i === 1 || i === 2) td.className = 'keys';
          td.textContent = text;
          tr.appendChild(td);
        });
        shotsBody.appendChild(tr);
      });
      var extra = [
        ['Defensive block', 'Hold E (+ arrow)', 'Press & hold / short swipe ↓', 'Good length / yorker you must survive'],
        ['Leave', 'L', 'Tap', 'Wide balls outside off stump'],
        ['Loft (modifier)', 'Hold Shift + shot', 'Fast, long swipe', 'Full balls / spin in the slot — six or out!'],
        ['Move in crease', 'Hold A / D', 'Slow drag ◀ ▶ before release', 'Across to flick/sweep · back away to cut/drive'],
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
    if (v !== 'custom') setup.overs = parseInt(v, 10);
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
  }

  function updateHUD() {
    if (!match) { els.hud.classList.add('hidden'); return; }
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

  function beginMatch() {
    clearTimers();
    normalizeMatchData();
    cancelReplay();
    clearInteractive();
    intentionalLeave = false;
    reconnectAttempts = 0;
    els.btnLeave.classList.remove('hidden');
    syncSceneTeams();
    updateHUD();
    saveMatch();
    if (match.phase === 'break') { showBreak(); return; }
    if (match.phase === 'result') { showResult(); return; }
    showPanel(null);
    nextBall();
  }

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
    scene.creaseX = 0;
    if (match.fieldByTeam) match.fieldPreset = match.fieldByTeam[GCC.bowlingIndex(match)];
    scene.fieldPreset = match.fieldPreset || 'balanced';
    scene.prevWicket = !!(match.lastOutcome && match.lastOutcome.wicket);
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
        showBattingControls('Computer is bowling (' + GCC.fieldPresetById(aiField).name +
          ' field) — drag ◀ ▶ to move in the crease, then swipe to hit!');
        setTimer(function () { startDelivery(GCC.aiDelivery(match)); }, 900);
      }
    } else { // online
      if (iAmBowling()) {
        showBowlingControls();
      } else {
        showBattingControls('Opponent is setting the field and placing the ball — drag ◀ ▶ to move in the crease, then swipe to hit!');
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
    var c = els.fieldMap;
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
    scene.delivery = GCC.deliveryFromAim(turn.aim.x, turn.aim.y, turn.delivery.type, turn.slower);
    scene.delivery.field = scene.fieldPreset;
    scene.aim = { x: turn.aim.x, y: turn.aim.y };
    scene.showAimMarker = !els.controlsBowling.classList.contains('hidden');
    scene.showLandingMarker = true;
  }
  function showBowlingControls() {
    buildFieldButtons();
    showControls(els.controlsBowling);
    els.btnBowl.textContent = 'BOWL ▶';
    els.btnBowl.classList.remove('releasing');
    setFieldUI(currentFieldPreset(), false);
    updateAimUI();
    updateDeliveryPreview();
    drawPitchMap(els.pitchMap);
    setCommentary(match && match.freeHit
      ? 'Free hit! The batsman can swing freely.'
      : playerLabel(GCC.bowlingIndex(match)) + ' to bowl — place the ball, set your field.');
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
  }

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
    if (v === 'yorker') setAim(turn.aim.x, Math.min(turn.aim.y, 0.1));
    else if (v === 'bouncer') setAim(turn.aim.x, Math.max(turn.aim.y, 0.86));
    else updateDeliveryPreview();
  });
  function setSlower(on) {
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
    var delivery = GCC.deliveryFromAim(turn.aim.x, turn.aim.y, turn.delivery.type, turn.slower);
    delivery.field = currentFieldPreset();
    bowlChosen(delivery);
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
    setCommentary('Running in… release in the green!');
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
    var pos = meterPosition(performance.now());
    var quality = Math.max(0.05, 1 - Math.abs(pos - 0.5) * 1.9);
    var delivery = GCC.applyReleaseDeviation(turn.pendingDelivery, Math.round(quality * 100) / 100);
    delivery.field = turn.pendingDelivery.field || currentFieldPreset();
    hideReleaseMeter();
    showTimingFeedback(
      quality >= 0.92 ? 'Perfect release!' : quality >= 0.7 ? 'Good release'
      : quality >= 0.45 ? 'Okay release' : 'Loose ball…',
      quality >= 0.92 ? 'perfect' : quality >= 0.7 ? 'good' : 'bad');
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
        ? 'FREE HIT — swing big, you can\'t get out!'
        : 'Swipe to hit! Tap = leave · hold = defend · FRONT/BACK chips = footwork');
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
    var power = typeof opts.power === 'number' ? clamp01(opts.power)
      : turn.loftHeld ? 0.9 : 0.68;
    var shot;
    if ((turn.defendHeld || dir === 'defend') && dir !== 'leave') {
      shot = { shotId: 'defend', foot: foot === 'auto' ? 'front' : foot, dir: 'defend',
        direction: 'defend', timing: Math.round(timing), loft: false,
        power: Math.min(power, 0.3), creaseX: turn.creaseX };
    } else {
      var resolved = GCC.resolveShot(foot, dir, turn.delivery);
      shot = {
        shotId: resolved.id, foot: resolved.foot, dir: dir,
        direction: GCC.legacyDirection(resolved),
        timing: dir === 'leave' ? 0 : Math.round(timing),
        loft: (typeof opts.loft === 'boolean' ? opts.loft : !!turn.loftHeld) &&
          resolved.id !== 'defend' && resolved.id !== 'leave',
        power: power,
        creaseX: turn.creaseX
      };
    }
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
        GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100 });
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
    if (key === 'e') setDefend(false);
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
    if (key === 'shift') { setLoft(true); return; }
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
    if (key === 'e') {
      setDefend(true);
      if (!wasDown && scene.phase === 'delivery' && turn.awaitingShot && !turn.shotTaken) {
        // Tap E alone = block; hold E + arrow also blocks (handled in playShotCombo).
        setTimer(function () {
          if (!turn.shotTaken && turn.defendHeld) playShotCombo('S');
        }, 90);
      }
      return;
    }
    if (key === 'l') { playShotCombo('leave'); return; }
    if (key === ' ') { playShotCombo('N'); return; }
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
        aimX: turn.delivery.aimX, aimY: turn.delivery.aimY, type: turn.delivery.type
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
    setCommentary(outcome.commentary +
      (outcome.speedKmh ? ' · ⚡ ' + outcome.speedKmh + ' km/h' : ''));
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
      showBanner(outcome.banner, cls);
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
    drawWagon(els.breakWagonCanvas);
    showPanel(els.breakPanel);
    setCommentary(null);
  }
  els.btnBreakContinue.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!match || match.phase !== 'break') return;
    GCC.startSecondInnings(match);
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
    var firstBatting = prev.firstInnings ? (prev.firstInnings.team === 0 ? 1 : 0) : 0;
    match = GCC.createMatch({
      mode: prev.mode, teamCodes: prev.teamCodes, labels: prev.labels,
      overs: prev.oversLimit, wickets: prev.wicketsLimit, difficulty: prev.difficulty,
      battingFirst: firstBatting, role: prev.role, roomCode: prev.roomCode,
      peerId: prev.peerId, myIndex: prev.myIndex, muted: GCC.audio.isMuted(),
      fieldPreset: prev.fieldPreset
    });
    if (prev.fieldByTeam) match.fieldByTeam = prev.fieldByTeam.slice();
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({ type: 'start', state: guestCopy(match) });
    }
    toast(teamOf(firstBatting).name + ' bat first this time!', true);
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
    els.hud.classList.add('hidden');
    els.btnLeave.classList.add('hidden');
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
    var battingFirst, tossText = null;
    if (setup.batFirst === 'toss') {
      battingFirst = Math.random() < 0.5 ? 0 : 1;
      tossText = '🪙 Toss: ' + GCC.teamByCode(battingFirst === 0 ? setup.teamA : setup.teamB).name + ' bat first!';
    } else {
      battingFirst = setup.batFirst === 'a' ? 0 : 1;
    }
    match = GCC.createMatch({
      mode: setup.mode,
      teamCodes: [setup.teamA, setup.teamB],
      labels: setup.mode === 'local' ? ['Player 1', 'Player 2'] : ['You', 'Computer'],
      overs: settings.overs, wickets: settings.wickets,
      difficulty: setup.difficulty, battingFirst: battingFirst,
      myIndex: setup.mode === 'computer' ? 0 : null,
      muted: GCC.audio.isMuted()
    });
    lobby = null;
    if (tossText) { showBanner('TOSS', 'gold'); toast(tossText, true); }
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
      }
      return;
    }
    if (msg.type === 'delivery_choice') {
      if (match.phase !== 'playing' || msg.ballSeq !== turn.ballSeq) return;
      if (iAmBatting()) {
        var delivery = GCC.normalizeDelivery(msg.delivery || {});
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
          creaseX: GCC.clamp(msg.shot.creaseX || 0, GCC.CREASE_MIN, GCC.CREASE_MAX)
        };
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
    if (match.phase === 'playing') nextBall();
    else if (match.phase === 'break') showBreak();
    else if (match.phase === 'result') showResult();
  }

  els.btnLobbyStart.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (!lobby || !pendingGuestTeam) return;
    var battingFirst, tossText = null;
    if (lobby.batFirst === 'toss') {
      battingFirst = Math.random() < 0.5 ? 0 : 1;
      tossText = '🪙 Toss: ' + GCC.teamByCode(battingFirst === 0 ? lobby.myTeam : pendingGuestTeam).name + ' bat first!';
    } else {
      battingFirst = lobby.batFirst === 'a' ? 0 : 1;
    }
    match = GCC.createMatch({
      mode: 'online',
      teamCodes: [lobby.myTeam, pendingGuestTeam],
      labels: ['Host', 'Guest'],
      overs: lobby.overs, wickets: lobby.wickets,
      battingFirst: battingFirst, role: 'host',
      roomCode: lobby.roomCode, peerId: GCC.net.myPeerId(),
      myIndex: 0, muted: GCC.audio.isMuted()
    });
    match.tossText = tossText;
    lobby = null;
    GCC.net.send({ type: 'start', state: guestCopy(match) });
    if (tossText) toast(tossText, true);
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
      normalizeMatchData();
      lobby = null;
      saveMatch();
      if (msg.type === 'start' && match.tossText) toast(match.tossText, true);
      if (msg.type === 'resume') toast('Match synced — resuming.', true);
      beginMatch();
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
      saveMatch();
      if (match.phase === 'playing') { showPanel(null); syncSceneTeams(); updateHUD(); nextBall(); }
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
          GCC.net.send({ type: 'crease', creaseX: Math.round(turn.creaseX * 100) / 100 });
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
    buildGuide();
    buildFieldButtons();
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
      normalizeMatchData();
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
        showPanel(null);
        showWaiting('Reconnecting to your opponent…');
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
