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
    battingPrompt: $('batting-prompt'), btnBowl: $('btn-bowl'),
    btnCamera: $('btn-camera'), timingFeedback: $('timing-feedback'),
    releaseMeter: $('release-meter'), meterNeedle: $('meter-needle'),
    btnLoft: $('btn-loft'), btnSlower: $('btn-slower')
  };
  var PANELS = [els.menu, els.setup, els.lobby, els.pass, els.breakPanel, els.result];
  var CONTROL_BARS = [els.controlsBowling, els.controlsBatting, els.controlsWaiting];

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
    outcomeSeq: 0, showLandingMarker: false, prevWicket: false, matchKey: ''
  };

  var turn = {
    delivery: { line: 0, length: 'good', type: 'fast' },
    slower: false, loftHeld: false,
    meterActive: false, meterStart: 0, meterDuration: 1500, pendingDelivery: null,
    awaitingShot: false, shotTaken: false, resolved: true,
    contactTime: 0, ballSeq: 0, aiShot: null
  };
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
  els.btnHelp.addEventListener('click', function () { GCC.audio.unlock(); GCC.audio.click(); els.help.classList.remove('hidden'); });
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

  function saveMatch() { if (match) GCC.storage.save(match); }

  function beginMatch() {
    clearTimers();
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
        showWaiting('Computer is bowling… get ready to bat!');
        setTimer(function () { startDelivery(GCC.aiDelivery(match)); }, 500);
      }
    } else { // online
      if (iAmBowling()) {
        showBowlingControls();
      } else {
        showWaiting('Opponent is choosing the delivery…');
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
  function updateDeliveryPreview() {
    scene.delivery = {
      line: turn.delivery.line, length: turn.delivery.length,
      type: turn.delivery.type, slower: turn.slower
    };
    scene.showLandingMarker = true;
  }
  function showBowlingControls() {
    showControls(els.controlsBowling);
    els.btnBowl.textContent = 'BOWL ▶';
    els.btnBowl.classList.remove('releasing');
    updateDeliveryPreview();
    setCommentary(match && match.freeHit
      ? 'Free hit! The batsman can swing freely.'
      : playerLabel(GCC.bowlingIndex(match)) + ' to bowl — pick line, length and ball.');
  }

  /* Bowling selection UI */
  bindSegmented('bowl-line', 'line', function (v) { turn.delivery.line = parseInt(v, 10); updateDeliveryPreview(); });
  bindSegmented('bowl-length', 'length', function (v) {
    turn.delivery.length = v;
    if (v === 'yorker' && turn.delivery.type !== 'spin') { turn.delivery.type = 'yorker'; setSegmented('bowl-type', 'type', 'yorker'); }
    if (v === 'short' && turn.delivery.type === 'yorker') { turn.delivery.type = 'bouncer'; setSegmented('bowl-type', 'type', 'bouncer'); }
    updateDeliveryPreview();
  });
  bindSegmented('bowl-type', 'type', function (v) {
    turn.delivery.type = v;
    if (v === 'yorker') { turn.delivery.length = 'yorker'; setSegmented('bowl-length', 'length', 'yorker'); }
    if (v === 'bouncer') { turn.delivery.length = 'short'; setSegmented('bowl-length', 'length', 'short'); }
    updateDeliveryPreview();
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

  els.btnBowl.addEventListener('click', function () {
    GCC.audio.unlock(); GCC.audio.click();
    if (turn.meterActive) { lockRelease(); return; }
    bowlChosen({
      line: turn.delivery.line, length: turn.delivery.length,
      type: turn.delivery.type, slower: turn.slower
    });
  });

  /* Bowling release meter: the bowler runs in and the player stops the
     needle in the green. Perfect release = quicker, harder ball;
     poor release = loose ball and a higher no-ball risk. */
  function meterPosition(now) {
    var t = clamp01((now - turn.meterStart) / turn.meterDuration);
    return t;
  }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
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
    var delivery = turn.pendingDelivery;
    delivery.release = Math.round(quality * 100) / 100;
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
    scene.showTimingRing = humanBatting();
    setCommentary(null);
    showPanel(null);

    if (humanBatting()) {
      els.battingPrompt.textContent = match.freeHit
        ? 'FREE HIT — swing big, you can\'t get out!'
        : 'Get ready… play your shot as the ball reaches you!';
      showControls(els.controlsBatting);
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
      var aiAt = releaseAt + scene.deliveryMs + (turn.aiShot ? turn.aiShot.timing : 0);
      setTimer(function () {
        if (turn.aiShot) {
          scene.shotDirection = turn.aiShot.direction;
          scene.shotLoft = !!turn.aiShot.loft;
          scene.swingStartedAt = performance.now();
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
          GCC.net.send({ type: 'shot', ballSeq: turn.ballSeq, shot: null });
          showWaiting('Waiting for the result…');
        }
      }, releaseAt + scene.deliveryMs + 480);
    }
  }

  /* Batting input */
  function playShot(direction) {
    if (!match || match.phase !== 'playing') return;
    if (scene.phase !== 'delivery' || !turn.awaitingShot || turn.shotTaken) return;
    if (!humanBatting()) return;
    var now = performance.now();
    var timing = now - turn.contactTime;
    if (timing < -750) return; // far too early — treat as accidental
    turn.shotTaken = true;
    scene.shotDirection = direction;
    scene.shotLoft = !!turn.loftHeld && direction !== 'defend' && direction !== 'leave';
    scene.swingStartedAt = now;
    GCC.audio.unlock();
    var shot = {
      direction: direction,
      timing: direction === 'leave' ? 0 : Math.round(timing),
      loft: scene.shotLoft
    };

    if (match.mode === 'online' && match.role === 'guest') {
      GCC.net.send({ type: 'shot', ballSeq: turn.ballSeq, shot: shot });
      showWaiting('Waiting for the result…');
      return;
    }
    // Resolve when the ball reaches the bat (or right away if late).
    var delay = Math.max(0, turn.contactTime - 30 - now);
    setTimer(function () { resolveBall(shot); }, delay);
  }

  function setLoft(on) {
    turn.loftHeld = !!on;
    els.btnLoft.classList.toggle('active', turn.loftHeld);
    els.btnLoft.setAttribute('aria-pressed', String(turn.loftHeld));
  }
  ['pointerdown'].forEach(function (ev) {
    els.btnLoft.addEventListener(ev, function (e) { e.preventDefault(); GCC.audio.unlock(); setLoft(true); });
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
    els.btnLoft.addEventListener(ev, function () { setLoft(false); });
  });

  document.querySelectorAll('.shot-btn').forEach(function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      btn.classList.add('pressed');
      playShot(btn.dataset.shot);
      setTimeout(function () { btn.classList.remove('pressed'); }, 160);
    });
  });

  // Swipe / tap on the pitch to bat.
  var pointerStart = null;
  stage.addEventListener('pointerdown', function (e) {
    GCC.audio.unlock();
    pointerStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  stage.addEventListener('pointerup', function (e) {
    if (!pointerStart) return;
    var dx = e.clientX - pointerStart.x;
    var dy = e.clientY - pointerStart.y;
    var dt = performance.now() - pointerStart.t;
    pointerStart = null;
    if (!humanBatting() || scene.phase !== 'delivery') return;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {
      if (dt < 350) playShot('straight'); // tap = straight
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) playShot(dx < 0 ? 'off' : 'leg');
    else playShot(dy < 0 ? 'straight' : 'defend');
  });

  document.addEventListener('keyup', function (e) {
    if (e.key.toLowerCase() === 'shift') setLoft(false);
  });
  document.addEventListener('keydown', function (e) {
    var key = e.key.toLowerCase();
    if (key === 'shift') { setLoft(true); return; }
    if (key === 'c') { cycleCamera(); return; }
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) e.preventDefault();
    GCC.audio.unlock();
    if (!els.help.classList.contains('hidden')) return;

    // Pass / break / result shortcuts
    if (!els.pass.classList.contains('hidden') && (key === ' ' || key === 'enter')) { els.btnPassReady.click(); return; }
    if (!els.breakPanel.classList.contains('hidden') && key === 'enter' && !els.btnBreakContinue.classList.contains('hidden')) { els.btnBreakContinue.click(); return; }

    if (!match || match.phase !== 'playing') return;

    var bowlingVisible = !els.controlsBowling.classList.contains('hidden');
    if (bowlingVisible && turn.meterActive) {
      if (key === ' ' || key === 'enter') els.btnBowl.click();
      return;
    }
    if (bowlingVisible) {
      var lines = { '1': -2, '2': -1, '3': 0, '4': 1, '5': 2 };
      var lengths = { q: 'yorker', w: 'full', e: 'good', r: 'short' };
      if (lines[key] !== undefined) {
        turn.delivery.line = lines[key];
        setSegmented('bowl-line', 'line', lines[key]);
      } else if (lengths[key]) {
        turn.delivery.length = lengths[key];
        setSegmented('bowl-length', 'length', lengths[key]);
        updateDeliveryPreview();
      } else if (key === 'f') {
        setSlower(!turn.slower);
      } else if (key === ' ' || key === 'enter') {
        els.btnBowl.click();
      }
      return;
    }
    var shots = {
      arrowleft: 'off', a: 'off',
      arrowright: 'leg', d: 'leg',
      arrowup: 'straight', w: 'straight', ' ': 'straight',
      arrowdown: 'defend', s: 'defend', l: 'leave'
    };
    if (shots[key]) playShot(shots[key]);
  });

  /* Resolve a ball (local / computer / online host only — host is authoritative). */
  function resolveBall(shot) {
    if (!match || turn.resolved) return;
    turn.resolved = true;
    turn.awaitingShot = false;
    clearTimers();
    var outcome = GCC.computeOutcome(turn.delivery, shot, { freeHit: match.freeHit });
    var events = GCC.applyOutcome(match, outcome);
    saveMatch();
    if (match.mode === 'online' && match.role === 'host') {
      GCC.net.send({
        type: 'outcome', ballSeq: turn.ballSeq,
        delivery: turn.delivery,
        shotDirection: shot ? shot.direction : null,
        outcome: outcome,
        state: guestCopy(match)
      });
    }
    playOutcome(outcome, shot ? shot.direction : null, events);
  }

  function outcomeDuration(outcome) {
    if (!outcome) return 2200;
    if (outcome.runs === 6) return 3300;
    if (outcome.wicket) return 3100;
    if (outcome.runs === 4) return 3000;
    if (outcome.runs >= 1 && outcome.runs <= 3) return 3300; // running between wickets
    return 2200;
  }
  function playOutcome(outcome, shotDirection, events) {
    scene.phase = 'outcome';
    scene.phaseStart = performance.now();
    scene.outcomeMs = outcomeDuration(outcome);
    scene.outcome = outcome;
    scene.outcomeSeq = match ? match.ballSeq : scene.outcomeSeq + 1;
    scene.shotDirection = shotDirection;
    scene.shotLoft = !!outcome.loft;
    scene.showLandingMarker = false;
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
    setCommentary(outcome.commentary);
    if (shotDirection && shotDirection !== 'defend' && outcome.quality > 0.25) {
      GCC.audio.batHit(Math.min(1, outcome.quality));
    } else if (shotDirection === 'defend') {
      GCC.audio.batHit(0.25);
    }
    setTimer(function () { GCC.audio.forOutcome(outcome); }, outcome.wicket ? 250 : 420);
    if (outcome.banner) {
      var cls = outcome.banner === 'SIX!' ? 'gold'
        : outcome.banner === 'WICKET!' ? 'red'
        : outcome.banner === 'FOUR!' ? 'teal' : '';
      showBanner(outcome.banner, cls);
    }
    setTimer(function () {
      if (!match) return;
      if (events && events.matchEnded) showResult();
      else if (events && events.inningsEnded) showBreak();
      else if (match.phase === 'result') showResult();
      else if (match.phase === 'break') showBreak();
      else nextBall();
    }, scene.outcomeMs + 450);
  }

  /* ---------------- Innings break & result ---------------- */
  function showBreak() {
    clearTimers();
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
      peerId: prev.peerId, myIndex: prev.myIndex, muted: GCC.audio.isMuted()
    });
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
    hideReleaseMeter();
    setLoft(false);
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
    if (msg.type === 'delivery_choice') {
      if (match.phase !== 'playing' || msg.ballSeq !== turn.ballSeq) return;
      if (iAmBatting()) {
        GCC.net.send({ type: 'delivery_start', ballSeq: turn.ballSeq, delivery: msg.delivery });
        startDelivery(msg.delivery);
      }
    } else if (msg.type === 'shot') {
      if (match.phase !== 'playing' || msg.ballSeq !== turn.ballSeq || turn.resolved) return;
      if (msg.shot) {
        scene.shotDirection = msg.shot.direction;
        scene.shotLoft = !!msg.shot.loft;
        if (!scene.swingStartedAt) scene.swingStartedAt = performance.now();
        var shot = {
          direction: msg.shot.direction,
          timing: GCC.clamp(msg.shot.timing || 0, -800, 800),
          loft: !!msg.shot.loft
        };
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
      lobby = null;
      saveMatch();
      if (msg.type === 'start' && match.tossText) toast(match.tossText, true);
      if (msg.type === 'resume') toast('Match synced — resuming.', true);
      beginMatch();
      return;
    }
    if (!match) return;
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
      saveMatch();
      turn.delivery = msg.delivery;
      scene.delivery = msg.delivery;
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

  function frame(now) {
    scene.excitement = Math.max(0, scene.excitement - 0.004);
    if (turn.meterActive) {
      els.meterNeedle.style.left = (meterPosition(now) * 100) + '%';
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
  }

  boot();
})();
