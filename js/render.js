/* Gully Cricket Clash — render.js (v5: variation ball paths + labels,
   pitch-type tints via scene.pitch / setPitch, boundary/wicket/win
   celebrations, generic player identity, batsman-larger landscape
   layout; original vector artwork only)
   All artwork is smooth vector drawing on a high-DPI canvas:
   articulated players (bezier torsos, rounded limbs, gradients, shading),
   a floodlit stadium with crowd, and an animated ball with a motion trail.
   No images, no pixel art, nothing boxy. */
(function (global) {
  'use strict';
  var GCC = global.GCC || (global.GCC = {});
  var clamp = GCC.clamp;

  /* ---------- geometry helpers ---------- */
  function ellipse(c, x, y, rx, ry, fill) {
    c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
  }
  function circle(c, x, y, r, fill) { ellipse(c, x, y, r, r, fill); }
  function limb(c, x1, y1, x2, y2, width, color) {
    c.beginPath();
    c.moveTo(x1, y1); c.lineTo(x2, y2);
    c.lineWidth = Math.max(1, width); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = color; c.stroke();
  }
  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  var SKIN = ['#8d5524', '#a9713f', '#c68642', '#e0ac69', '#6f4423', '#b07a4a'];

  /* ---------- v5 shared state logic (mirrors scene3d.js) ---------- */
  var VARIATION_LABELS = {
    'stock': 'Stock ball', 'inswing': 'Inswing', 'outswing': 'Outswing',
    'off-cutter': 'Off-cutter', 'leg-cutter': 'Leg-cutter', 'slower': 'Slower ball',
    'yorker': 'Yorker', 'bouncer': 'Bouncer', 'off-spin': 'Off-spin',
    'leg-spin': 'Leg-spin', 'googly': 'Googly'
  };
  function normalizeVariationId(raw) {
    if (raw == null) return null;
    var id = String(raw).toLowerCase().replace(/[\s_]+/g, '-');
    var alias = {
      'in-swing': 'inswing', 'out-swing': 'outswing', 'offcutter': 'off-cutter',
      'legcutter': 'leg-cutter', 'slower-ball': 'slower', 'change-up': 'slower',
      'offbreak': 'off-spin', 'off-break': 'off-spin', 'legbreak': 'leg-spin',
      'leg-break': 'leg-spin', 'wrong-un': 'googly', 'spin': 'off-spin',
      'fast': 'stock', 'pace': 'stock', 'seam': 'stock', 'stock-ball': 'stock',
      'stock-seam': 'stock'
    };
    if (alias[id]) return alias[id];
    return VARIATION_LABELS[id] ? id : null;
  }
  // Screen X: left = off side, right = leg side (right-hand striker).
  function variationOf(delivery) {
    var d = delivery || {};
    var profile = d.profile || d.deliveryProfile || {};
    var id = normalizeVariationId(d.variation) ||
      normalizeVariationId(d.variationId) ||
      normalizeVariationId(profile.variation) ||
      normalizeVariationId(profile.variationId) ||
      normalizeVariationId(d.spinType) ||
      normalizeVariationId(d.id) || normalizeVariationId(profile.id) ||
      normalizeVariationId(d.type);
    if (!id) {
      id = d.slower ? 'slower' : d.length === 'yorker' ? 'yorker'
        : d.length === 'short' ? 'bouncer' : 'stock';
    }
    if (d.slower && id === 'stock') id = 'slower';
    var power = typeof d.power === 'number' ? d.power
      : typeof d.variationPower === 'number' ? d.variationPower
      : typeof profile.power === 'number' ? profile.power
      : id === 'slower' ? 0.35
      : id === 'off-spin' || id === 'leg-spin' || id === 'googly' ? 0.55
      : id === 'yorker' || id === 'bouncer' ? 0.8 : 0.7;
    return {
      id: id, power: clamp(power, 0, 1), label: VARIATION_LABELS[id],
      swing: id === 'inswing' ? 1 : id === 'outswing' ? -1 : 0,
      spin: id === 'off-spin' || id === 'googly' ? 1 : id === 'leg-spin' ? -1 : 0,
      seam: id === 'off-cutter' ? 1 : id === 'leg-cutter' ? -1 : 0,
      slower: id === 'slower' || !!d.slower
    };
  }

  var PITCH_TINTS = {
    flat: { type: 'flat', label: 'Flat', grass: ['#45a854', '#339145', '#226b35'],
      pitch: ['#e2c184', '#ecd096', '#d3af6d'], cracks: false, sheen: false },
    green: { type: 'green', label: 'Green', grass: ['#35b558', '#239644', '#166e31'],
      pitch: ['#b5c47e', '#c2cd8d', '#a3b46e'], cracks: false, sheen: false },
    dusty: { type: 'dusty', label: 'Dusty', grass: ['#8fae4e', '#77963f', '#5c7a30'],
      pitch: ['#c79a5b', '#d3a868', '#b48347'], cracks: true, sheen: false },
    hard: { type: 'hard', label: 'Hard', grass: ['#3f9e4d', '#2e8540', '#1e6330'],
      pitch: ['#e8cf96', '#f2dda6', '#dcc084'], cracks: false, sheen: true }
  };
  var storedPitchType = 'flat';
  function normalizePitchType(raw) {
    if (raw == null) return null;
    var id = String(raw).toLowerCase().replace(/[\s_]+/g, '-');
    if (id === 'green' || id === 'green-top' || id === 'seaming') return 'green';
    if (id === 'dusty' || id === 'dry' || id === 'turning' || id === 'worn') return 'dusty';
    if (id === 'hard' || id === 'bouncy' || id === 'shiny') return 'hard';
    if (id === 'flat' || id === 'batting' || id === 'true') return 'flat';
    return null;
  }
  function pitchTypeOf(input) {
    if (typeof input === 'string') return normalizePitchType(input);
    if (input && typeof input === 'object') {
      return normalizePitchType(
        (input.pitch && typeof input.pitch === 'object' ? input.pitch.type
          : typeof input.pitch === 'string' ? input.pitch : null) ||
        input.pitchType || input.type || input.name);
    }
    return null;
  }
  function setPitch(input) {
    var type = pitchTypeOf(input);
    if (type) storedPitchType = type;
    return storedPitchType;
  }
  function pitchTintOf(scene) {
    var type = pitchTypeOf(scene) || storedPitchType;
    return PITCH_TINTS[type] || PITCH_TINTS.flat;
  }

  var manualCelebration = { kind: null, side: 'batting', startedAt: null, durationMs: 3600 };
  var currentCelebration = { kind: null, side: null, intensity: 0, excitement: 0 };
  function normalizeCelebrationKind(kind) {
    if (kind == null) return null;
    var id = String(kind).toLowerCase();
    if (id === 'four' || id === 'six' || id === 'boundary') return 'boundary';
    if (id === 'wicket' || id === 'out') return 'wicket';
    if (id === 'win' || id === 'won' || id === 'victory' || id === 'result') return 'win';
    return null;
  }
  function triggerCelebration(kind, opts) {
    opts = opts || {};
    manualCelebration.kind = normalizeCelebrationKind(kind);
    manualCelebration.side = opts.side === 'bowling' ? 'bowling' : 'batting';
    manualCelebration.startedAt = null; // anchored on the next draw
    manualCelebration.durationMs = opts.durationMs || 3600;
    if (!manualCelebration.kind) {
      currentCelebration = { kind: null, side: null, intensity: 0, excitement: 0 };
    }
    return getCelebration();
  }
  function getCelebration() {
    return { kind: currentCelebration.kind, side: currentCelebration.side,
      intensity: currentCelebration.intensity, excitement: currentCelebration.excitement };
  }
  function celebrationOf(scene, elapsed, now) {
    var out = scene.outcome || {};
    var kind = null, side = null, intensity = 0;
    if (manualCelebration.kind) {
      if (manualCelebration.startedAt == null) manualCelebration.startedAt = now;
      var left = manualCelebration.durationMs - (now - manualCelebration.startedAt);
      if (left > 0) {
        kind = manualCelebration.kind; side = manualCelebration.side;
        intensity = clamp(left / 900, 0.35, 1);
      } else manualCelebration.kind = null;
    }
    if (!kind) {
      var isWin = scene.phase === 'result' || scene.phase === 'win' ||
        scene.matchWon === true || scene.win === true || out.win === true ||
        out.matchWon === true || normalizeCelebrationKind(scene.celebration) === 'win' ||
        (scene.celebrate === true && scene.phase === 'idle') ||
        (scene.result && scene.result.winner != null);
      if (isWin && !scene.interactive) {
        kind = 'win'; intensity = 1;
        side = (scene.bowlingWon === true || out.bowlingWon === true ||
          scene.winner === 'bowling' || scene.winnerSide === 'bowling')
          ? 'bowling' : 'batting';
      } else if (scene.phase === 'outcome' && !scene.interactive) {
        var ot = clamp(elapsed / (scene.outcomeMs || 2400), 0, 1);
        var envelope = clamp((ot - 0.3) / 0.25, 0, 1);
        envelope = envelope * envelope * (3 - 2 * envelope);
        if (ot > 0.88) envelope *= lerp(1, 0.55, (ot - 0.88) / 0.12);
        if (out.runs >= 4) { kind = 'boundary'; side = 'batting'; intensity = envelope; }
        else if (out.wicket || out.dismissal === 'runout' ||
            out.dismissal === 'bowled' || out.dismissal === 'caught' ||
            out.dismissal === 'lbw' || scene.celebrate === true) {
          kind = 'wicket'; side = 'bowling'; intensity = Math.max(envelope, 0.4);
        }
      }
    }
    currentCelebration = {
      kind: kind, side: side, intensity: intensity,
      excitement: kind ? clamp(0.45 + intensity * 0.55, 0, 1) : 0
    };
    return currentCelebration;
  }

  // Generic identity from optional players/idx data (mirrors scene3d).
  function identityOf(scene, role) {
    var idx = role === 'striker'
        ? (scene.strikerIdx != null ? scene.strikerIdx : scene.strikerIndex)
      : role === 'nonStriker'
        ? (scene.nonStrikerIdx != null ? scene.nonStrikerIdx : scene.nonStrikerIndex)
      : (scene.bowlerIdx != null ? scene.bowlerIdx : scene.bowlerIndex);
    if (role === 'nonStriker' && idx == null && scene.strikerIdx != null) {
      idx = scene.strikerIdx + 1;
    }
    var direct = role === 'striker' ? (scene.strikerPlayer || scene.striker)
      : role === 'nonStriker' ? scene.nonStrikerPlayer
      : (scene.bowlerPlayer || scene.bowler);
    var list = role !== 'bowler'
      ? (scene.battingPlayers || scene.players)
      : (scene.bowlingPlayers || scene.players);
    if (Array.isArray(list) && list.length && Array.isArray(list[0])) {
      var teamIdx = typeof scene.batting === 'number' ? scene.batting : 0;
      list = list[role !== 'bowler' ? teamIdx : 1 - teamIdx] || list[0];
    }
    var player = (direct && typeof direct === 'object') ? direct
      : (Array.isArray(list) && typeof idx === 'number' && list.length)
        ? list[((idx % list.length) + list.length) % list.length] : null;
    var handRaw = player && (player.handedness || player.hand || player.battingHand);
    if (handRaw == null && role === 'striker') {
      handRaw = scene.strikerHandedness || scene.batsmanHand || scene.handedness;
    }
    if (!player && typeof idx !== 'number' && handRaw == null) return null;
    var seed = typeof idx === 'number' ? Math.abs(Math.round(idx)) : 0;
    if (player && player.name) {
      var nameStr = String(player.name);
      for (var ni = 0; ni < nameStr.length; ni++) seed += nameStr.charCodeAt(ni) * (ni + 3);
    }
    var skin = player && (player.skinTone != null ? player.skinTone : player.skin);
    if (typeof skin === 'number') skin = SKIN[Math.abs(Math.round(skin)) % SKIN.length];
    if (!skin) skin = SKIN[seed % SKIN.length];
    var height = player && typeof player.height === 'number' ? player.height : null;
    height = height == null ? 0.96 + ((seed * 37) % 10) / 100
      : height > 1.3 ? clamp(height / 1.78, 0.9, 1.1) : clamp(height, 0.9, 1.1);
    var build = player && player.build;
    build = typeof build === 'number' ? clamp(build > 1.3 ? build / 80 : build, 0.88, 1.14)
      : build === 'slim' ? 0.92 : build === 'broad' || build === 'stocky' ? 1.1
      : build === 'athletic' ? 1.03 : 0.94 + ((seed * 53) % 13) / 100;
    var handId = handRaw == null ? '' : String(handRaw).toLowerCase();
    return {
      index: typeof idx === 'number' ? idx : null, skin: skin,
      height: height, build: build,
      handedness: (handId === 'l' || handId.indexOf('left') >= 0) ? 'left' : 'right',
      number: player ? (player.number != null ? player.number
        : player.jerseyNumber != null ? player.jerseyNumber
        : player.jersey != null ? player.jersey
        : typeof idx === 'number' ? idx + 1 : null) : null
    };
  }

  /* ---------- crowd (pre-generated, deterministic) ---------- */
  var crowd = [];
  (function buildCrowd() {
    var seed = 42;
    function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
    var palette = ['#f4d35e', '#ee964b', '#faf0ca', '#90e0a8', '#7ec8e3', '#f28482', '#ffffff', '#cdb4db', '#ffd6a5'];
    for (var i = 0; i < 900; i++) {
      crowd.push({
        u: rnd(), v: Math.pow(rnd(), 0.8),
        color: palette[Math.floor(rnd() * palette.length)],
        phase: rnd() * Math.PI * 2, size: 0.7 + rnd() * 0.7
      });
    }
  })();

  /* ---------- layout ---------- */
  function layout(W, H, scene) {
    var reserve = (scene && scene.reserveBottom) || 0;
    var groundBottom = H - reserve;
    var horizon = H * 0.295;
    var cx = W / 2;
    var farY = horizon + (groundBottom - horizon) * 0.30;   // batsman's crease
    var nearY = groundBottom - Math.max(14, H * 0.02);      // bowler's crease
    var landscape = W > H;
    var batH = landscape
      ? clamp(Math.min(H * 0.26, W * 0.22), 92, 230)
      : clamp(Math.min(H * 0.21, W * 0.30), 92, 196);
    return {
      W: W, H: H, cx: cx, horizon: horizon, groundBottom: groundBottom,
      farY: farY, nearY: nearY, landscape: landscape,
      pitchHalfFar: clamp(W * 0.052, 24, 64),
      pitchHalfNear: clamp(W * 0.155, 62, 210),
      batH: batH, bowlH: batH * (landscape ? 1.38 : 1.52)
    };
  }

  /* ---------- stadium ---------- */
  function drawStadium(c, L, now, excitement) {
    var W = L.W, H = L.H;
    // Dusk sky
    var sky = c.createLinearGradient(0, 0, 0, L.horizon * 1.25);
    sky.addColorStop(0, '#0a1e42');
    sky.addColorStop(0.55, '#173d75');
    sky.addColorStop(0.85, '#7a4a7e');
    sky.addColorStop(1, '#e8833a');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, L.horizon + 2);

    // Soft clouds
    c.save();
    c.globalAlpha = 0.16; c.fillStyle = '#ffffff';
    for (var i = 0; i < 5; i++) {
      var cloudX = ((i * 0.23 + now * 0.000004) % 1.15) * W;
      var cloudY = H * (0.045 + (i % 3) * 0.035);
      ellipse(c, cloudX, cloudY, W * 0.09, H * 0.016);
      ellipse(c, cloudX + W * 0.05, cloudY + 4, W * 0.06, H * 0.013);
    }
    c.restore();

    // Stands: three sweeping tiers
    var standTop = H * 0.085;
    var tiers = [
      { y0: standTop, y1: H * 0.165, shade: '#1d3557' },
      { y0: H * 0.165, y1: H * 0.235, shade: '#24406b' },
      { y0: H * 0.235, y1: L.horizon, shade: '#2b4a7a' }
    ];
    tiers.forEach(function (tier) {
      var g = c.createLinearGradient(0, tier.y0, 0, tier.y1);
      g.addColorStop(0, tier.shade); g.addColorStop(1, '#152a4a');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-W * 0.04, tier.y1);
      c.quadraticCurveTo(L.cx, tier.y0 - H * 0.028, W * 1.04, tier.y1);
      c.lineTo(W * 1.04, tier.y1 + 2); c.lineTo(-W * 0.04, tier.y1 + 2);
      c.closePath(); c.fill();
    });
    // Roof line
    c.beginPath();
    c.moveTo(-W * 0.04, standTop + H * 0.012);
    c.quadraticCurveTo(L.cx, standTop - H * 0.045, W * 1.04, standTop + H * 0.012);
    c.lineWidth = Math.max(3, H * 0.008); c.strokeStyle = 'rgba(255,255,255,0.35)'; c.stroke();

    // Crowd dots with a gentle bob (bigger when excited)
    var bobAmp = 0.8 + excitement * 3.2;
    for (var j = 0; j < crowd.length; j++) {
      var p = crowd[j];
      var x = p.u * W;
      var curveDip = Math.pow(Math.abs(p.u - 0.5) * 2, 2) * H * 0.03;
      var y = standTop + H * 0.018 + p.v * (L.horizon - standTop - H * 0.03) + curveDip;
      if (y > L.horizon - 3) continue;
      var bob = Math.sin(now * (0.002 + excitement * 0.006) + p.phase) * bobAmp;
      c.globalAlpha = 0.75;
      circle(c, x, y + bob, Math.max(1.1, H * 0.0032 * p.size), p.color);
    }
    c.globalAlpha = 1;

    // Floodlights
    [0.07, 0.93].forEach(function (u) {
      var fx = u * W, fy = H * 0.055;
      limb(c, fx, fy + H * 0.02, fx, L.horizon, Math.max(3, W * 0.005), '#3a4a63');
      var glow = c.createRadialGradient(fx, fy, 2, fx, fy, W * 0.17);
      glow.addColorStop(0, 'rgba(255,246,200,0.55)');
      glow.addColorStop(1, 'rgba(255,246,200,0)');
      c.fillStyle = glow;
      c.fillRect(fx - W * 0.17, fy - W * 0.17, W * 0.34, W * 0.34);
      roundRectPath(c, fx - W * 0.028, fy - H * 0.018, W * 0.056, H * 0.036, 5);
      c.fillStyle = '#22314d'; c.fill();
      for (var r = 0; r < 2; r++) for (var col = 0; col < 4; col++) {
        circle(c, fx - W * 0.019 + col * W * 0.0125, fy - H * 0.008 + r * H * 0.016,
          Math.max(1.6, W * 0.0035), '#fff6c8');
      }
    });

    // Scoreboard
    var sbW = clamp(W * 0.17, 92, 190), sbH = sbW * 0.42;
    roundRectPath(c, L.cx - sbW / 2, H * 0.028, sbW, sbH, 8);
    c.fillStyle = 'rgba(5,18,36,0.92)'; c.fill();
    c.strokeStyle = 'rgba(255,183,3,0.75)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#ffb703';
    c.font = '800 ' + Math.round(sbH * 0.34) + 'px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('GULLY CLASH', L.cx, H * 0.028 + sbH / 2);
  }

  function drawOutfield(c, L, tint) {
    tint = tint || PITCH_TINTS.flat;
    var W = L.W;
    var g = c.createRadialGradient(L.cx, L.horizon, 40, L.cx, L.groundBottom, Math.max(W, L.H) * 0.85);
    g.addColorStop(0, tint.grass[0]);
    g.addColorStop(0.55, tint.grass[1]);
    g.addColorStop(1, tint.grass[2]);
    c.fillStyle = g;
    c.fillRect(0, L.horizon, W, L.H - L.horizon);

    // Mowing stripes radiating from the pitch
    c.save();
    c.beginPath(); c.rect(0, L.horizon, W, L.H - L.horizon); c.clip();
    for (var i = -7; i <= 7; i++) {
      if (i % 2 === 0) continue;
      c.beginPath();
      c.moveTo(L.cx, L.horizon - 10);
      c.lineTo(L.cx + i * W * 0.11, L.H);
      c.lineTo(L.cx + (i + 1) * W * 0.11, L.H);
      c.closePath();
      c.fillStyle = 'rgba(255,255,255,0.055)';
      c.fill();
    }
    c.restore();

    // Boundary rope
    c.beginPath();
    c.ellipse(L.cx, L.horizon + (L.groundBottom - L.horizon) * 0.52,
      W * 0.52, (L.groundBottom - L.horizon) * 0.55, 0, Math.PI * 0.06, Math.PI * 0.94);
    c.lineWidth = Math.max(3, L.H * 0.006);
    c.setLineDash([14, 9]);
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.stroke();
    c.setLineDash([]);

    // Ad boards along the far boundary
    var boards = [
      { t: 'GULLY', bg: '#ffb703', fg: '#3a2400' },
      { t: 'CLASH', bg: '#118ab2', fg: '#ffffff' },
      { t: 'PLAY FREE', bg: '#ef476f', fg: '#ffffff' },
      { t: 'NO SIGN-UP', bg: '#06d6a0', fg: '#04302b' },
      { t: 'GULLY', bg: '#7b2cbf', fg: '#ffffff' }
    ];
    var bw = W / boards.length;
    boards.forEach(function (b, idx) {
      var x = idx * bw, y = L.horizon - L.H * 0.004, bh = clamp(L.H * 0.032, 16, 30);
      c.fillStyle = b.bg;
      c.fillRect(x + 1, y, bw - 2, bh);
      c.fillStyle = b.fg;
      c.font = '800 ' + Math.round(bh * 0.52) + 'px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(b.t, x + bw / 2, y + bh / 2 + 1);
    });
  }

  function drawPitch(c, L, tint) {
    tint = tint || PITCH_TINTS.flat;
    var topY = L.farY - L.batH * 0.34;
    var botY = L.nearY + L.H * 0.035;
    var g = c.createLinearGradient(0, topY, 0, botY);
    g.addColorStop(0, tint.pitch[0]);
    g.addColorStop(0.5, tint.pitch[1]);
    g.addColorStop(1, tint.pitch[2]);
    c.beginPath();
    c.moveTo(L.cx - L.pitchHalfFar, topY);
    c.lineTo(L.cx + L.pitchHalfFar, topY);
    c.lineTo(L.cx + L.pitchHalfNear, botY);
    c.lineTo(L.cx - L.pitchHalfNear, botY);
    c.closePath();
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(120,85,30,0.35)'; c.lineWidth = 1.5; c.stroke();

    // Worn patches
    c.save(); c.globalAlpha = 0.16; c.fillStyle = '#a87f3d';
    ellipse(c, L.cx, lerp(topY, botY, 0.32), L.pitchHalfFar * 0.75, L.H * 0.02);
    ellipse(c, L.cx, lerp(topY, botY, 0.72), L.pitchHalfNear * 0.55, L.H * 0.03);
    c.restore();

    if (tint.sheen) { // hard deck: glossy light band down the strip
      c.save(); c.globalAlpha = 0.16; c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(L.cx - L.pitchHalfFar * 0.35, topY);
      c.lineTo(L.cx + L.pitchHalfFar * 0.1, topY);
      c.lineTo(L.cx + L.pitchHalfNear * 0.25, botY);
      c.lineTo(L.cx - L.pitchHalfNear * 0.45, botY);
      c.closePath(); c.fill(); c.restore();
    }
    if (tint.cracks) { // dusty deck: dry cracks (deterministic)
      c.save();
      c.strokeStyle = 'rgba(110,74,34,0.55)';
      c.lineWidth = 1.2;
      var seed = 7331;
      function crnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
      for (var ci = 0; ci < 42; ci++) {
        var cy = lerp(topY, botY, crnd());
        var halfC = lerp(L.pitchHalfFar, L.pitchHalfNear, (cy - topY) / (botY - topY));
        var cxp = L.cx + (crnd() - 0.5) * halfC * 1.7;
        c.beginPath(); c.moveTo(cxp, cy);
        for (var cs = 0; cs < 3; cs++) {
          cxp += (crnd() - 0.5) * halfC * 0.5;
          cy += (crnd() - 0.5) * L.H * 0.035;
          c.lineTo(cxp, cy);
        }
        c.stroke();
      }
      c.restore();
    }

    // Creases
    function halfAt(y) {
      var t = (y - topY) / (botY - topY);
      return lerp(L.pitchHalfFar, L.pitchHalfNear, clamp(t, 0, 1));
    }
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    [L.farY + L.batH * 0.035, L.farY - L.batH * 0.16, L.nearY - L.bowlH * 0.05].forEach(function (y, i) {
      var half = halfAt(y) * (i === 1 ? 1.25 : 1.05);
      c.beginPath(); c.moveTo(L.cx - half, y); c.lineTo(L.cx + half, y);
      c.lineWidth = i === 1 ? 2.4 : 3.2; c.stroke();
    });
  }

  function drawStumps(c, x, y, h, broken) {
    // y = base of stumps. Three rounded stumps + bails.
    var w = h * 0.085, gap = h * 0.115;
    var g = c.createLinearGradient(x - gap, y - h, x + gap, y);
    g.addColorStop(0, '#ffd166'); g.addColorStop(1, '#e09f3e');
    [-gap, 0, gap].forEach(function (dx, i) {
      var tilt = broken && i === 1 ? 0.5 : broken && i === 2 ? 0.22 : 0;
      c.save();
      c.translate(x + dx, y); c.rotate(tilt);
      roundRectPath(c, -w / 2, -h, w, h, w / 2);
      c.fillStyle = g; c.fill();
      c.fillStyle = 'rgba(160,40,40,0.85)';
      c.fillRect(-w / 2, -h * 0.82, w, h * 0.07);
      c.restore();
    });
    if (!broken) {
      [-gap / 2, gap / 2].forEach(function (dx) {
        roundRectPath(c, x + dx - gap * 0.42, y - h - h * 0.045, gap * 0.84, h * 0.045, h * 0.02);
        c.fillStyle = '#f4e3b2'; c.fill();
      });
    }
  }

  /* ---------- player body parts ---------- */
  function drawTorso(c, hipX, hipY, shoX, shoY, width, team, backNumber) {
    var wHip = width * 0.82, wSho = width;
    var g = c.createLinearGradient(shoX - wSho, shoY, shoX + wSho, hipY);
    g.addColorStop(0, team.primary);
    g.addColorStop(0.55, team.primary);
    g.addColorStop(1, team.dark);
    c.beginPath();
    c.moveTo(shoX - wSho, shoY + width * 0.12);
    c.quadraticCurveTo(shoX - wSho * 1.02, (shoY + hipY) / 2, hipX - wHip, hipY);
    c.quadraticCurveTo(hipX, hipY + width * 0.22, hipX + wHip, hipY);
    c.quadraticCurveTo(shoX + wSho * 1.02, (shoY + hipY) / 2, shoX + wSho, shoY + width * 0.12);
    c.quadraticCurveTo(shoX, shoY - width * 0.3, shoX - wSho, shoY + width * 0.12);
    c.closePath();
    c.fillStyle = g; c.fill();
    // Side shading + trim stripe
    c.save(); c.clip();
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(shoX + wSho * 0.35, shoY - width * 0.3, wSho * 0.8, hipY - shoY + width * 0.4);
    c.fillStyle = team.trim;
    c.globalAlpha = 0.9;
    c.fillRect(shoX - wSho, hipY - width * 0.16, wSho * 2, width * 0.13);
    c.globalAlpha = 1;
    c.restore();
    if (backNumber) {
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.font = '900 ' + Math.round(width * 1.05) + 'px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(backNumber, shoX, (shoY + hipY) / 2 + width * 0.05);
    }
  }

  function drawHead(c, x, y, r, skin, opts) {
    opts = opts || {};
    // Neck
    limb(c, x, y + r * 0.55, x, y + r * 1.25, r * 0.72, skin);
    // Face/head with soft shading
    var g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r * 1.25);
    g.addColorStop(0, shade(skin, 1.18));
    g.addColorStop(1, shade(skin, 0.82));
    circle(c, x, y, r, g);
    // Ears
    circle(c, x - r * 0.98, y + r * 0.08, r * 0.24, shade(skin, 0.9));
    circle(c, x + r * 0.98, y + r * 0.08, r * 0.24, shade(skin, 0.9));

    if (opts.helmet) {
      var team = opts.team;
      // Helmet dome
      var hg = c.createLinearGradient(x - r, y - r * 1.25, x + r, y + r * 0.4);
      hg.addColorStop(0, shade(team.primary, 1.25));
      hg.addColorStop(1, team.dark);
      c.beginPath();
      c.arc(x, y - r * 0.08, r * 1.14, Math.PI * 0.98, Math.PI * 2.02);
      c.quadraticCurveTo(x + r * 1.12, y + r * 0.42, x + r * 0.78, y + r * 0.5);
      c.lineTo(x - r * 0.78, y + r * 0.5);
      c.quadraticCurveTo(x - r * 1.12, y + r * 0.42, x - r * 1.14, y - r * 0.08);
      c.closePath();
      c.fillStyle = hg; c.fill();
      // Peak
      c.beginPath();
      c.ellipse(x, y - r * 0.32, r * 1.22, r * 0.3, 0, 0, Math.PI);
      c.fillStyle = team.dark; c.fill();
      // Grille
      c.strokeStyle = 'rgba(220,228,238,0.95)';
      c.lineWidth = Math.max(1.2, r * 0.09);
      for (var i = -2; i <= 2; i++) {
        c.beginPath();
        c.moveTo(x + i * r * 0.34, y - r * 0.28);
        c.quadraticCurveTo(x + i * r * 0.4, y + r * 0.55, x + i * r * 0.3, y + r * 0.98);
        c.stroke();
      }
      [0.05, 0.42, 0.78].forEach(function (v) {
        c.beginPath();
        c.moveTo(x - r * 0.82, y + r * v);
        c.quadraticCurveTo(x, y + r * (v + 0.14), x + r * 0.82, y + r * v);
        c.stroke();
      });
    } else if (opts.cap) {
      var cg = c.createLinearGradient(x - r, y - r, x + r, y);
      cg.addColorStop(0, shade(opts.team.primary, 1.2));
      cg.addColorStop(1, opts.team.dark);
      c.beginPath();
      c.arc(x, y - r * 0.12, r * 1.05, Math.PI, Math.PI * 2);
      c.closePath(); c.fillStyle = cg; c.fill();
      c.beginPath();
      c.ellipse(x, y - r * 0.14, r * 1.28, r * 0.32, 0, 0, Math.PI);
      c.fillStyle = opts.team.dark; c.fill();
      circle(c, x, y - r * 1.14, r * 0.16, opts.team.trim);
    } else {
      // Hair
      c.beginPath();
      c.arc(x, y - r * 0.18, r * 1.02, Math.PI * 0.95, Math.PI * 2.05);
      c.quadraticCurveTo(x + r * 0.7, y - r * 0.52, x, y - r * 0.46);
      c.quadraticCurveTo(x - r * 0.7, y - r * 0.52, x - r * 1.02, y - r * 0.18);
      c.closePath();
      c.fillStyle = opts.hair || '#201612'; c.fill();
    }
    if (!opts.helmet && !opts.back) {
      // Simple friendly face
      circle(c, x - r * 0.34, y + r * 0.12, r * 0.09, '#241a12');
      circle(c, x + r * 0.34, y + r * 0.12, r * 0.09, '#241a12');
      c.beginPath();
      c.arc(x, y + r * 0.34, r * 0.34, Math.PI * 0.15, Math.PI * 0.85);
      c.lineWidth = Math.max(1.2, r * 0.09); c.strokeStyle = 'rgba(60,32,18,0.8)'; c.stroke();
    }
  }

  // Lighten/darken a #rrggbb colour by a factor.
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
    var g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
    var b = clamp(Math.round((n & 255) * f), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawArm(c, shoX, shoY, elbX, elbY, handX, handY, h, team, skin, glove) {
    var upperW = h * 0.075, foreW = h * 0.06;
    limb(c, shoX, shoY, elbX, elbY, upperW, team.primary);           // sleeve
    limb(c, elbX, elbY, handX, handY, foreW, skin);                   // forearm
    if (glove) {
      ellipse(c, handX, handY, h * 0.042, h * 0.055, '#f5f2e8');
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1;
      c.beginPath(); c.ellipse(handX, handY, h * 0.042, h * 0.055, 0, 0, Math.PI * 2); c.stroke();
    } else {
      circle(c, handX, handY, h * 0.04, skin);
    }
  }

  function drawLeg(c, hipX, hipY, kneeX, kneeY, footX, footY, h, team, pads) {
    limb(c, hipX, hipY, kneeX, kneeY, h * 0.105, team.dark);          // thigh (trousers)
    limb(c, kneeX, kneeY, footX, footY - h * 0.02, h * 0.085, team.dark);
    if (pads) {
      // Batting pad: cream, rounded, with straps — drawn over the shin/thigh front.
      var px = (kneeX + footX) / 2, py = (kneeY + footY) / 2;
      var ang = Math.atan2(footY - kneeY, footX - kneeX) - Math.PI / 2;
      c.save(); c.translate(px, py); c.rotate(ang);
      var pw = h * 0.115, ph = h * 0.34;
      var g = c.createLinearGradient(-pw / 2, 0, pw / 2, 0);
      g.addColorStop(0, '#efe9da'); g.addColorStop(0.5, '#fbf8ef'); g.addColorStop(1, '#d9d0ba');
      roundRectPath(c, -pw / 2, -ph / 2, pw, ph, pw * 0.42);
      c.fillStyle = g; c.fill();
      c.strokeStyle = 'rgba(120,105,70,0.4)'; c.lineWidth = 1; c.stroke();
      c.fillStyle = 'rgba(120,105,70,0.35)';
      [-0.28, 0, 0.28].forEach(function (v) { c.fillRect(-pw / 2, ph * v - 1.5, pw, 3); });
      c.restore();
    }
    // Shoe
    ellipse(c, footX + h * 0.015, footY - h * 0.012, h * 0.062, h * 0.026, '#f2f2f2');
    ellipse(c, footX + h * 0.015, footY - h * 0.004, h * 0.062, h * 0.014, team.trim);
  }

  function shadow(c, x, y, w) {
    c.save(); c.globalAlpha = 0.28;
    ellipse(c, x, y, w, w * 0.16, '#0c3d1c');
    c.restore();
  }

  /* ---------- batsman (front view, far end) ---------- */
  function drawBatsman(c, x, y, h, team, pose) {
    // pose: { crouch, swing, swingDir, tap, skin, build, mirror, celebrate }
    if (pose.mirror) { // left-hand stance: flip the whole figure
      c.save(); c.translate(x * 2, 0); c.scale(-1, 1);
      var mirrored = {};
      for (var mk in pose) mirrored[mk] = pose[mk];
      mirrored.mirror = false;
      drawBatsman(c, x, y, h, team, mirrored);
      c.restore();
      return;
    }
    var skin = pose.skin || SKIN[1];
    var crouch = pose.crouch || 0;
    var hipY = y - h * (0.52 - crouch * 0.07);
    var shoY = hipY - h * 0.30;
    var lean = (pose.swing || 0) * h * 0.05;
    var shoX = x + lean;
    shadow(c, x, y + h * 0.015, h * 0.34);

    // Legs in stance; front leg steps into the shot.
    var step = Math.abs(pose.swing || 0) * h * 0.1;
    var frontFootX = x - h * 0.13 - step * (pose.swingDir === 'leg' ? 0.2 : 1);
    var backFootX = x + h * 0.15 + step * (pose.swingDir === 'leg' ? 1 : 0.2);
    drawLeg(c, x + h * 0.07, hipY, x + h * 0.17, y - h * 0.27, backFootX, y, h, team, true);
    drawLeg(c, x - h * 0.07, hipY, x - h * 0.16, y - h * 0.27, frontFootX, y, h, team, true);

    drawTorso(c, x, hipY, shoX, shoY, h * 0.155 * (pose.build || 1), team, null);

    // Bat + hands: stance tap, backlift, then swing sweep by direction.
    var swing = pose.swing || 0; // 0 = stance, 1 = full follow-through
    var handBaseX = x + h * 0.1, handBaseY = hipY + h * 0.04;
    var batAngle; // radians from straight-down, + = toward leg side (screen right)
    var handX = handBaseX, handY = handBaseY;
    if (pose.celebrate) { // bat raised high to the crowd
      batAngle = 2.85;
      handX = x + h * 0.24; handY = shoY - h * 0.3;
    } else if (swing <= 0) {
      var tap = Math.sin(pose.tap || 0) * 0.06;
      batAngle = 0.38 + tap - (pose.backlift || 0) * 0.85;
      handY -= (pose.backlift || 0) * h * 0.1;
    } else {
      var s = easeOut(clamp(swing, 0, 1));
      if (pose.swingDir === 'off')       { batAngle = lerp(-0.5, -2.25, s); handX = lerp(handBaseX, x - h * 0.24, s); handY = lerp(handBaseY, shoY + h * 0.16, s); }
      else if (pose.swingDir === 'leg')  { batAngle = lerp(0.5, 2.35, s);   handX = lerp(handBaseX, x + h * 0.26, s); handY = lerp(handBaseY, shoY + h * 0.1, s); }
      else if (pose.swingDir === 'defend') { batAngle = lerp(0.3, 0.05, s); handX = lerp(handBaseX, x - h * 0.02, s); handY = lerp(handBaseY, hipY + h * 0.1, s); }
      else /* straight */                { batAngle = lerp(-0.45, 0.55, s); handX = lerp(handBaseX, x + h * 0.02, s); handY = lerp(handBaseY, hipY - h * 0.05, s); }
    }
    // Arms to the bat handle (gloved hands together)
    drawArm(c, shoX + h * 0.13, shoY + h * 0.04, shoX + h * 0.2, (shoY + handY) / 2, handX, handY, h, team, skin, true);
    if (pose.celebrate) {
      drawArm(c, shoX - h * 0.13, shoY + h * 0.04, shoX - h * 0.26, shoY - h * 0.14,
        x - h * 0.3, shoY - h * 0.32, h, team, skin, true);
    } else {
      drawArm(c, shoX - h * 0.13, shoY + h * 0.04, shoX - h * 0.05, (shoY + handY) / 2 + h * 0.03, handX - h * 0.02, handY - h * 0.03, h, team, skin, true);
    }
    drawBat(c, handX, handY, h * 0.46, batAngle, team);

    drawHead(c, shoX, shoY - h * 0.115, h * 0.082, skin, { helmet: true, team: team });
  }

  function drawBat(c, handX, handY, len, angle, team) {
    c.save();
    c.translate(handX, handY);
    c.rotate(angle);
    // Handle
    limb(c, 0, -len * 0.06, 0, len * 0.3, len * 0.045, '#3a3a3a');
    // Blade with wood gradient + coloured sticker
    var bw = len * 0.17;
    var g = c.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    g.addColorStop(0, '#d9b878'); g.addColorStop(0.5, '#f0d9a0'); g.addColorStop(1, '#c8a45c');
    roundRectPath(c, -bw / 2, len * 0.26, bw, len * 0.74, bw * 0.32);
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(120,85,30,0.45)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = team.trim;
    roundRectPath(c, -bw * 0.32, len * 0.42, bw * 0.64, len * 0.3, bw * 0.2);
    c.fill();
    c.restore();
  }

  /* ---------- bowler (back view, foreground) ---------- */
  function drawBowler(c, x, y, h, team, pose) {
    // pose: { runPhase, armAngle, lean, crouch, skin, build, number,
    //         celebrate, dejected }
    var skin = pose.skin || SKIN[0];
    var crouch = pose.crouch || 0;
    var hipY = y - h * (0.52 - crouch * 0.06);
    var shoY = hipY - h * 0.30;
    var leanX = (pose.lean || 0) * h * 0.06;
    var shoX = x + leanX;
    shadow(c, x, y + h * 0.015, h * 0.36);

    var rp = pose.runPhase || 0;
    var stride = Math.sin(rp) * h * 0.17;
    var liftL = Math.max(0, Math.sin(rp + Math.PI)) * h * 0.09;
    var liftR = Math.max(0, Math.sin(rp)) * h * 0.09;
    // Legs (trousers, no pads)
    drawLeg(c, x - h * 0.07, hipY, x - h * 0.1 + stride * 0.5, y - h * 0.27 - liftL * 0.5, x - h * 0.09 + stride, y - liftL, h, team, false);
    drawLeg(c, x + h * 0.07, hipY, x + h * 0.1 - stride * 0.5, y - h * 0.27 - liftR * 0.5, x + h * 0.09 - stride, y - liftR, h, team, false);

    drawTorso(c, x, hipY, shoX, shoY, h * 0.165 * (pose.build || 1), team,
      pose.number != null ? String(pose.number) : '7');

    // Non-bowling arm pumps opposite the run (or celebrates / despairs).
    var pump = Math.sin(rp) * 0.7;
    var leftHandX = shoX - h * 0.24, leftHandY = shoY + h * (0.3 + pump * 0.08);
    if (pose.celebrate) { leftHandX = shoX - h * 0.28; leftHandY = shoY - h * 0.34; }
    else if (pose.dejected) { leftHandX = shoX - h * 0.13; leftHandY = shoY - h * 0.16; }
    drawArm(c, shoX - h * 0.15, shoY + h * 0.04, shoX - h * 0.26, shoY + h * 0.2, leftHandX, leftHandY, h, team, skin, false);

    // Bowling arm: angle 0 = straight up, PI = straight down.
    var a = pose.celebrate ? 0.35 : pose.dejected ? 0.55
      : pose.armAngle != null ? pose.armAngle : Math.PI * 0.92;
    var armLen = h * 0.36;
    var shoRX = shoX + h * 0.15, shoRY = shoY + h * 0.04;
    var handX = shoRX + Math.sin(a) * armLen;
    var handY = shoRY - Math.cos(a) * armLen;
    var elbX = shoRX + Math.sin(a - 0.18) * armLen * 0.55;
    var elbY = shoRY - Math.cos(a - 0.18) * armLen * 0.55;
    drawArm(c, shoRX, shoRY, elbX, elbY, handX, handY, h, team, skin, false);

    drawHead(c, shoX, shoY - h * 0.115, h * 0.082, skin, { back: true, hair: '#17100b' });

    return { handX: handX, handY: handY };
  }

  /* ---------- keeper & fielders ---------- */
  function drawKeeper(c, x, y, h, team, pose) {
    var skin = pose.skin || SKIN[2];
    var rise = pose.celebrate || pose.dejected ? 1 : pose.rise || 0;
    var hipY = y - h * (0.34 + rise * 0.18);
    var shoY = hipY - h * 0.27;
    shadow(c, x, y + h * 0.015, h * 0.32);
    drawLeg(c, x - h * 0.08, hipY, x - h * 0.2, y - h * 0.2, x - h * 0.19, y, h, team, true);
    drawLeg(c, x + h * 0.08, hipY, x + h * 0.2, y - h * 0.2, x + h * 0.19, y, h, team, true);
    drawTorso(c, x, hipY, x, shoY, h * 0.15, team, null);
    var gloveY = pose.celebrate ? shoY - h * 0.34
      : pose.dejected ? shoY - h * 0.14
      : y - h * (0.16 + rise * 0.3);
    var spread = pose.celebrate ? h * 0.27 : pose.dejected ? h * 0.13
      : h * (0.13 - rise * 0.07);
    drawArm(c, x - h * 0.13, shoY + h * 0.04, x - h * 0.2, (shoY + gloveY) / 2, x - spread, gloveY, h, team, skin, true);
    drawArm(c, x + h * 0.13, shoY + h * 0.04, x + h * 0.2, (shoY + gloveY) / 2, x + spread, gloveY, h, team, skin, true);
    drawHead(c, x, shoY - h * 0.11, h * 0.08, skin, { helmet: true, team: team });
    return { gloveX: x, gloveY: gloveY };
  }

  function drawFielder(c, x, y, h, team, now, seedPhase, celebrate, opts) {
    opts = opts || {};
    if (opts.highlight) {
      var pulse = 1 + Math.sin(now * 0.012) * 0.12;
      c.save();
      c.strokeStyle = opts.quality > 0.66 ? '#2ee66b' : opts.quality > 0.33 ? '#ffd166' : '#ef476f';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(x, y + h * 0.02, h * 0.34 * pulse, h * 0.09 * pulse, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    if (opts.dive) { x += h * 0.16; y += h * 0.1; }
    var skin = SKIN[seedPhase % SKIN.length];
    var sway = Math.sin(now * 0.0016 + seedPhase * 2.1) * h * 0.012;
    var jump = celebrate ? Math.abs(Math.sin(now * 0.012 + seedPhase)) * h * 0.09 : 0;
    var yy = y - jump;
    var hipY = yy - h * 0.5, shoY = hipY - h * 0.29;
    shadow(c, x, y + h * 0.015, h * 0.3);
    drawLeg(c, x - h * 0.07, hipY, x - h * 0.14, yy - h * 0.26, x - h * 0.16, yy, h, team, false);
    drawLeg(c, x + h * 0.07, hipY, x + h * 0.14, yy - h * 0.26, x + h * 0.16, yy, h, team, false);
    drawTorso(c, x + sway, hipY, x + sway, shoY, h * 0.145, team, null);
    if (celebrate) {
      drawArm(c, x - h * 0.13, shoY + h * 0.04, x - h * 0.24, shoY - h * 0.12, x - h * 0.27, shoY - h * 0.3, h, team, skin, false);
      drawArm(c, x + h * 0.13, shoY + h * 0.04, x + h * 0.24, shoY - h * 0.12, x + h * 0.27, shoY - h * 0.3, h, team, skin, false);
    } else if (opts.dejected) { // hands on heads after a boundary
      drawArm(c, x - h * 0.13, shoY + h * 0.04, x - h * 0.22, shoY - h * 0.06, x - h * 0.1, shoY - h * 0.18, h, team, skin, false);
      drawArm(c, x + h * 0.13, shoY + h * 0.04, x + h * 0.22, shoY - h * 0.06, x + h * 0.1, shoY - h * 0.18, h, team, skin, false);
    } else {
      // Ready position: hands low in front.
      drawArm(c, x - h * 0.13, shoY + h * 0.04, x - h * 0.18, shoY + h * 0.2, x - h * 0.05, hipY + h * 0.08, h, team, skin, false);
      drawArm(c, x + h * 0.13, shoY + h * 0.04, x + h * 0.18, shoY + h * 0.2, x + h * 0.05, hipY + h * 0.08, h, team, skin, false);
    }
    drawHead(c, x + sway, shoY - h * 0.11, h * 0.08, skin, { cap: true, team: team });
  }

  /* ---------- ball ---------- */
  function drawBall(c, x, y, r, spinAngle) {
    c.save();
    c.globalAlpha = 0.3;
    ellipse(c, x, y + r * 1.6, r * 0.95, r * 0.32, '#0c3d1c');
    c.restore();
    var g = c.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.15, x, y, r * 1.3);
    g.addColorStop(0, '#e74c3c');
    g.addColorStop(0.6, '#c0392b');
    g.addColorStop(1, '#7e1f16');
    circle(c, x, y, r, g);
    // Seam
    c.save();
    c.translate(x, y); c.rotate(spinAngle || 0);
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = Math.max(1, r * 0.14);
    c.setLineDash([r * 0.32, r * 0.26]);
    c.beginPath(); c.ellipse(0, 0, r * 0.62, r * 0.95, 0, 0, Math.PI * 2); c.stroke();
    c.restore();
    circle(c, x - r * 0.38, y - r * 0.42, r * 0.22, 'rgba(255,255,255,0.55)');
  }

  /* ---------- scene animation ----------
     scene: {
       phase: 'idle'|'runup'|'delivery'|'outcome',
       phaseStart: timestamp, runupMs, deliveryMs, outcomeMs,
       delivery, shotDirection, outcome,
       battingTeam, bowlingTeam, reserveBottom, showTimingRing,
       excitement: 0..1, celebrate: bool
     } */
  function ballPath(L, scene, bowlerHand) {
    var d = scene.delivery || { line: 0, length: 'good', type: 'fast' };
    var info = variationOf(d);
    var release = { x: L.cx + L.pitchHalfNear * 0.3 + L.bowlH * 0.17, y: L.nearY - L.bowlH * 0.94, r: L.bowlH * 0.042 };
    var aimX = typeof d.aimX === 'number' ? d.aimX : (d.line || 0) * 0.27;
    var aimY = typeof d.aimY === 'number' ? d.aimY
      : d.length === 'yorker' ? 0.05 : d.length === 'full' ? 0.27 : d.length === 'short' ? 0.84 : 0.52;
    if (info.id === 'yorker') aimY = Math.min(aimY, 0.06);
    if (info.id === 'bouncer') aimY = Math.max(aimY, 0.82);
    var swingShift = info.swing * (0.16 + info.power * 0.26) * L.pitchHalfFar * 1.6;
    var turnShift = (info.spin * (0.2 + info.power * 0.3) +
      info.seam * (0.1 + info.power * 0.16)) * L.pitchHalfFar * 1.6;
    var lineX = L.cx + aimX * L.pitchHalfFar * 2.3 + swingShift;
    var bounceT = Math.max(0.42, Math.min(0.94, 0.94 - aimY * 0.52));
    var bounce = {
      x: lerp(release.x, lineX, bounceT),
      y: lerp(L.nearY - L.bowlH * 0.1, L.farY, bounceT),
      r: lerp(release.r, L.batH * 0.045, bounceT)
    };
    var contactH = info.id === 'bouncer' ? 0.82 : info.id === 'yorker' ? 0.08
      : aimY < 0.14 ? 0.1 : aimY > 0.68 ? 0.62 : aimY < 0.38 ? 0.26 : 0.4;
    var contact = { x: lineX + turnShift, y: L.farY - L.batH * contactH, r: L.batH * 0.045 };
    return { release: release, bounce: bounce, contact: contact, bounceT: bounceT,
      variation: info.id, power: info.power };
  }

  function deliveryBallPos(L, scene, path, t) {
    // t: 0 at release, 1 at contact. Slower/power warp progress inside
    // the same deliveryMs (contact instant unchanged); swing curves
    // late to a shifted bounce, spin/cutters turn/seam after bouncing
    // to a shifted contact. Mirrors scene3d.js deliveryBallAt.
    var info = variationOf(scene.delivery);
    var warp = (info.power - 0.65) * 0.07;
    if (info.slower) warp -= 0.12;
    if (info.spin) warp -= 0.025;
    var tt = clamp(t + Math.sin(clamp(t, 0, 1) * Math.PI) * warp, 0, 1);
    var x, y, r;
    if (tt < path.bounceT) {
      var u = tt / path.bounceT;
      x = lerp(path.release.x, path.bounce.x, u);
      var arc = info.slower ? 0.09 : info.spin ? 0.016
        : info.id === 'yorker' ? 0.02 : 0.045;
      y = lerp(path.release.y, path.bounce.y, u) - Math.sin(u * Math.PI) * L.H * arc;
      x -= info.swing * (0.14 + info.power * 0.16) * L.pitchHalfFar * 1.6 * Math.sin(u * Math.PI);
      x -= info.spin * 0.16 * L.pitchHalfFar * 1.6 * Math.sin(u * Math.PI); // drift
      x -= info.seam * 0.06 * L.pitchHalfFar * 1.6 * Math.sin(u * Math.PI);
      r = lerp(path.release.r, path.bounce.r, u);
    } else {
      var v = (tt - path.bounceT) / (1 - path.bounceT);
      x = lerp(path.bounce.x, path.contact.x, v);
      var rise = info.id === 'bouncer' ? 0.1 : info.id === 'yorker' ? 0.004
        : info.spin ? 0.04 : info.slower ? 0.04 : 0.028;
      y = lerp(path.bounce.y, path.contact.y, v) -
        Math.sin(v * Math.PI) * L.H * rise * 0.45 * (0.7 + info.power * 0.5);
      x -= (info.spin * 0.2 + info.seam * 0.1) * L.pitchHalfFar * 1.6 * Math.sin(v * Math.PI);
      if (info.seam) x += Math.sin(v * Math.PI * 3) * L.pitchHalfFar * 0.05;
      r = lerp(path.bounce.r, path.contact.r, v);
    }
    return { x: x, y: y, r: r };
  }
  function sampleDelivery(sceneOrDelivery, W, H, t) {
    var scene = sceneOrDelivery && sceneOrDelivery.delivery
      ? sceneOrDelivery : { delivery: sceneOrDelivery };
    var L = layout(W || 1280, H || 720, scene);
    var path = ballPath(L, scene, null);
    var pos = deliveryBallPos(L, scene, path, t);
    return { x: pos.x, y: pos.y, r: pos.r, bounceT: path.bounceT,
      bounce: path.bounce, contact: path.contact };
  }

  function outcomeBallPos(L, scene, path, t, keeper) {
    var out = scene.outcome || {};
    var from = path.contact;
    var dir = scene.shotDirection;
    var to, arc = 0.04, grow = 0;
    if (out.dismissal === 'runout' || scene.interactive) {
      // Ball out to a fielder; interactive holds there, run-out throws
      // flat at the end under threat (odd completed runs = striker end).
      var sector = typeof out.sector === 'number' ? out.sector
        : dir === 'leg' ? 72 : dir === 'off' ? -52 : 0;
      var sideX = Math.sin(sector * Math.PI / 180);
      var fielderPt = {
        x: L.cx + sideX * L.W * 0.32,
        y: lerp(L.farY, L.nearY, 0.34), r: from.r * 1.05
      };
      if (scene.interactive) {
        var it = easeOut(clamp(Math.min(t, 0.62) / 0.62, 0, 1));
        return {
          x: lerp(from.x, fielderPt.x, it),
          y: lerp(from.y, fielderPt.y, it) - Math.sin(it * Math.PI) * L.H * 0.035,
          r: lerp(from.r, fielderPt.r, it)
        };
      }
      var toStrikerEnd = (out.runs || 0) % 2 === 1;
      var stumpPt = toStrikerEnd
        ? { x: L.cx - L.pitchHalfFar * 0.18, y: L.farY - L.batH * 0.16, r: from.r }
        : { x: L.cx - L.pitchHalfNear * 0.52, y: L.nearY - L.bowlH * 0.14, r: from.r * 1.5 };
      if (t < 0.42) {
        var ft2 = easeOut(t / 0.42);
        return {
          x: lerp(from.x, fielderPt.x, ft2),
          y: lerp(from.y, fielderPt.y, ft2) - Math.sin(ft2 * Math.PI) * L.H * 0.035,
          r: lerp(from.r, fielderPt.r, ft2)
        };
      }
      if (t < 0.52) return fielderPt; // pickup hold
      if (t < 0.72) {
        var tw = easeOut((t - 0.52) / 0.2);
        return {
          x: lerp(fielderPt.x, stumpPt.x, tw),
          y: lerp(fielderPt.y, stumpPt.y, tw) - Math.sin(tw * Math.PI) * L.H * 0.03,
          r: lerp(fielderPt.r, stumpPt.r, tw)
        };
      }
      var dw = clamp((t - 0.72) / 0.28, 0, 1);
      return {
        x: stumpPt.x + dw * L.W * 0.05,
        y: stumpPt.y + Math.sin(dw * Math.PI) * -L.H * 0.02 + dw * L.H * 0.03,
        r: stumpPt.r
      };
    }
    if (out.wicket && out.dismissal === 'bowled') {
      to = { x: L.cx - L.pitchHalfFar * 0.18, y: L.farY - L.batH * 0.16, r: from.r };
      arc = 0.005;
    } else if (out.wicket && out.dismissal === 'caught') {
      to = { x: L.cx - L.W * 0.21, y: L.farY - L.batH * 0.55, r: from.r * 0.9 };
      arc = 0.16;
    } else if (out.extra === 'wide' || !dir || dir === 'leave') {
      to = { x: keeper.gloveX, y: keeper.gloveY, r: from.r };
      arc = 0.01;
    } else if (out.runs === 6) {
      if (dir === 'off') to = { x: L.W * 0.03, y: L.horizon + L.H * 0.05, r: from.r * 0.55 };
      else if (dir === 'leg') to = { x: L.W * 0.97, y: L.horizon + L.H * 0.05, r: from.r * 0.55 };
      else { to = { x: L.cx + L.W * 0.06, y: L.groundBottom + L.H * 0.04, r: from.r * 2.6 }; grow = 1; }
      arc = dir === 'straight' ? 0.1 : 0.2;
    } else if (out.runs === 4) {
      if (dir === 'off') to = { x: L.W * 0.015, y: lerp(L.farY, L.nearY, 0.42), r: from.r * 1.15 };
      else if (dir === 'leg') to = { x: L.W * 0.985, y: lerp(L.farY, L.nearY, 0.42), r: from.r * 1.15 };
      else { to = { x: L.cx - L.W * 0.1, y: L.groundBottom, r: from.r * 2.1 }; grow = 1; }
      arc = 0.02;
    } else if (out.runs > 0) {
      var side = dir === 'leg' ? 1 : dir === 'off' ? -1 : 0.25;
      to = { x: L.cx + side * L.W * 0.3, y: lerp(L.farY, L.nearY, 0.3), r: from.r * 1.05 };
      arc = 0.03;
    } else {
      // Dot / defend: drops dead near the pitch.
      to = { x: from.x + (dir === 'leg' ? 1 : -1) * L.W * 0.035, y: L.farY + L.batH * 0.06, r: from.r };
      arc = 0.012;
    }
    var e = easeOut(clamp(t, 0, 1));
    return {
      x: lerp(from.x, to.x, e),
      y: lerp(from.y, to.y, e) - Math.sin(e * Math.PI) * L.H * arc,
      r: lerp(from.r, to.r, e)
    };
  }

  GCC.render = {
    layout: layout,
    setPitch: setPitch,
    getPitch: function () { return storedPitchType; },
    pitchTintOf: pitchTintOf,
    variationOf: variationOf,
    triggerCelebration: triggerCelebration,
    getCelebration: getCelebration,
    _test: {
      layout: layout, ballPath: ballPath, deliveryBallPos: deliveryBallPos,
      sampleDelivery: sampleDelivery, variationOf: variationOf,
      pitchTintOf: pitchTintOf, identityOf: identityOf
    },
    draw: function (c, W, H, scene, now) {
      /* v4: replay re-animates run-up -> delivery -> outcome in slow
         motion from replay progress; interactive holds at the fielder. */
      var isReplay = scene.phase === 'replay' || scene.replay === true;
      if (isReplay || scene.phase === 'interactive') {
        var eff = {};
        for (var ek in scene) eff[ek] = scene[ek];
        eff._trail = scene._trail || [];
        scene._trail = eff._trail;
        if (scene.phase === 'interactive') {
          eff.phase = 'outcome';
          eff.interactive = true;
          if (!eff.outcome) eff.outcome = { runs: scene.runsCompleted || 0, wicket: false, dismissal: null, extra: null };
          if (!eff.outcomeMs) eff.outcomeMs = 3200;
        } else {
          var replayMs = scene.outcomeMs || 5200;
          var rp = clamp((now - (scene.phaseStart || now)) / replayMs, 0, 1);
          eff.replay = true;
          eff.interactive = false;
          eff.fielding = null;
          eff.showTimingRing = false;
          eff.showAimMarker = false;
          if (!eff.outcome) eff.outcome = { runs: 0, wicket: false, dismissal: null, extra: null };
          if (rp < 0.14) {
            eff.phase = 'runup'; eff.runupMs = 900;
            eff.phaseStart = now - (rp / 0.14) * 900;
          } else if (rp < 0.42) {
            eff.phase = 'delivery'; eff.deliveryMs = 1300;
            eff.phaseStart = now - ((rp - 0.14) / 0.28) * 1300;
            eff.swingStartedAt = eff.phaseStart + 1080;
          } else {
            eff.phase = 'outcome'; eff.outcomeMs = 2600;
            eff.phaseStart = now - ((rp - 0.42) / 0.58) * 2600;
            eff.swingStartedAt = eff.phaseStart - 220;
          }
        }
        scene = eff;
      }
      var L = layout(W, H, scene);
      var battingTeam = scene.battingTeam || GCC.TEAMS[0];
      var bowlingTeam = scene.bowlingTeam || GCC.TEAMS[1];
      var elapsed = now - (scene.phaseStart || now);
      var tint = pitchTintOf(scene);
      if (scene.pitch !== undefined || scene.pitchType !== undefined) {
        storedPitchType = tint.type;
      }
      var celeb = celebrationOf(scene, elapsed, now);
      var excitement = Math.max(scene.excitement || 0, celeb.excitement);
      var strikerIdent = identityOf(scene, 'striker');
      var bowlerIdent = identityOf(scene, 'bowler');
      var bowlingCelebrates = celeb.kind === 'wicket' ||
        (celeb.kind === 'win' && celeb.side === 'bowling');
      var battingCelebrates = celeb.kind === 'boundary' ||
        (celeb.kind === 'win' && celeb.side === 'batting');
      var bowlingDejected = celeb.kind === 'boundary' ||
        (celeb.kind === 'win' && celeb.side === 'batting');

      drawStadium(c, L, now, excitement);
      drawOutfield(c, L, tint);
      drawPitch(c, L, tint);

      // Far stumps + keeper + slip (behind batsman)
      var keeperX = L.cx + L.pitchHalfFar * 1.8;
      var keeperY = L.farY - L.batH * 0.3;
      var keeperPose = { rise: 0, celebrate: bowlingCelebrates && celeb.intensity > 0.25,
        dejected: bowlingDejected && celeb.intensity > 0.25 };
      if (scene.phase === 'outcome' && scene.outcome &&
          (scene.outcome.extra === 'wide' || !scene.shotDirection ||
           (scene.outcome.dismissal === 'runout' && (scene.outcome.runs || 0) % 2 === 1))) {
        keeperPose.rise = easeOut(clamp(elapsed / 500, 0, 1));
      }
      var keeper = drawKeeper(c, keeperX, keeperY, L.batH * 0.92, bowlingTeam, keeperPose);
      var outcomeOt = scene.phase === 'outcome'
        ? clamp(elapsed / (scene.outcomeMs || 1150), 0, 1) : 0;
      var isRunout = !!(scene.outcome && scene.outcome.dismissal === 'runout');
      var celebrate = bowlingCelebrates && celeb.intensity > 0.25 &&
        !(isRunout && outcomeOt < 0.72);
      drawFielder(c, L.cx - L.pitchHalfFar * 2.6, keeperY + L.batH * 0.16,
        L.batH * 0.9, bowlingTeam, now, 3, celebrate,
        { dejected: bowlingDejected && celeb.intensity > 0.25 });
      var stumpsBroken = scene.phase === 'outcome' && scene.outcome && !scene.interactive &&
        ((scene.outcome.dismissal === 'bowled' && elapsed > 130) ||
         (isRunout && (scene.outcome.runs || 0) % 2 === 1 && outcomeOt >= 0.72));
      drawStumps(c, L.cx - L.pitchHalfFar * 0.18, L.farY + L.batH * 0.02, L.batH * 0.3, stumpsBroken);
      if (stumpsBroken) {
        // Bails flying
        var bt = clamp((elapsed - 130) / 650, 0, 1);
        [-1, 1].forEach(function (s) {
          var bx = L.cx - L.pitchHalfFar * 0.18 + s * (L.batH * 0.05 + bt * L.batH * 0.22);
          var by = L.farY - L.batH * 0.3 - Math.sin(bt * Math.PI) * L.batH * 0.22 + bt * L.batH * 0.18;
          c.save(); c.translate(bx, by); c.rotate(bt * 9 * s);
          roundRectPath(c, -L.batH * 0.035, -2, L.batH * 0.07, 4, 2);
          c.fillStyle = '#f4e3b2'; c.fill();
          c.restore();
        });
      }

      // Outfielders from the current field preset (projected roughly).
      var preset = GCC.fieldPresetById ? GCC.fieldPresetById(scene.fieldPreset || 'balanced') : null;
      if (preset) {
        var projected = preset.positions.slice(1).map(function (pos) {
          var depth = Math.max(0, Math.min(1, (pos.z + 34) / 84));
          return {
            x: L.cx + (pos.x / 68) * L.W * 0.46,
            y: lerp(L.farY - L.batH * 0.2, L.nearY + L.bowlH * 0.1, depth),
            h: L.batH * (0.75 + depth * 0.55)
          };
        });
        var controlledIdx = -1;
        if (scene.fielding && scene.fielding.active) {
          var sec = scene.outcome && typeof scene.outcome.sector === 'number'
            ? scene.outcome.sector
            : scene.shotDirection === 'leg' ? 72 : scene.shotDirection === 'off' ? -52 : 0;
          var tx = L.cx + Math.sin(sec * Math.PI / 180) * L.W * 0.32;
          var ty = lerp(L.farY, L.nearY, 0.34);
          var bestD = 1e18;
          projected.forEach(function (pf, i) {
            var d = (pf.x - tx) * (pf.x - tx) + (pf.y - ty) * (pf.y - ty);
            if (d < bestD) { bestD = d; controlledIdx = i; }
          });
        }
        projected.forEach(function (pf, i) {
          var fx = pf.x, fy = pf.y, opts = null;
          if (i === controlledIdx) {
            fx += clamp(scene.fielding.dx || 0, -1, 1) * L.W * 0.045;
            fy += clamp(scene.fielding.dz || 0, -1, 1) * L.H * 0.03;
            opts = {
              highlight: true, dive: !!scene.fielding.dive,
              quality: typeof scene.fielding.quality === 'number' ? scene.fielding.quality : 0.5
            };
          }
          if (!opts && bowlingDejected && celeb.intensity > 0.25) {
            opts = { dejected: true };
          }
          drawFielder(c, fx, fy, pf.h, bowlingTeam, now, i + 1, celebrate, opts);
        });
      }

      // Batsman pose by phase
      var batPose = { crouch: 0.55, tap: now * 0.006, backlift: 0, swing: 0, swingDir: scene.shotDirection };
      if (scene.phase === 'runup') {
        batPose.backlift = easeInOut(clamp(elapsed / (scene.runupMs || 900), 0, 1)) * 0.55;
      } else if (scene.phase === 'delivery') {
        var dt = clamp(elapsed / (scene.deliveryMs || 1100), 0, 1);
        batPose.backlift = 0.55 + dt * 0.45;
        if (scene.swingStartedAt) {
          batPose.swing = clamp((now - scene.swingStartedAt) / 300, 0, 1);
        }
      } else if (scene.phase === 'outcome') {
        batPose.swing = clamp(elapsed / 300 + 0.55, 0, 1);
        if (!scene.shotDirection) batPose.swing = 0;
        if (scene.interactive) batPose.swing = Math.min(batPose.swing, 0.85);
        batPose.crouch = 0.35;
      }
      if (strikerIdent) {
        batPose.skin = strikerIdent.skin;
        batPose.build = strikerIdent.build;
        batPose.mirror = strikerIdent.handedness === 'left';
      }
      batPose.celebrate = battingCelebrates && celeb.intensity > 0.3 &&
        scene.phase !== 'delivery' && scene.phase !== 'runup';
      var batSide = batPose.mirror ? -1 : 1;
      var batX = L.cx + batSide * L.pitchHalfFar * 0.52 +
        (scene.creaseX || 0) * L.pitchHalfFar * 2.1;
      var batDrawH = L.batH * (strikerIdent ? strikerIdent.height : 1);
      // Guard indicator under the batsman.
      c.save();
      c.strokeStyle = (scene.creaseX || 0) < -0.3 ? 'rgba(239,71,111,0.9)' : 'rgba(126,200,227,0.85)';
      c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(batX, L.farY + 3, L.batH * 0.3, L.batH * 0.07, 0, 0, Math.PI * 2); c.stroke();
      c.restore();
      var batJump = batPose.celebrate
        ? Math.abs(Math.sin(now * 0.012)) * batDrawH * 0.05 : 0;
      drawBatsman(c, batX, L.farY - batJump, batDrawH, battingTeam, batPose);

      // Running / hesitating / run-out partner mid-pitch (v4).
      if (scene.phase === 'outcome' && scene.outcome &&
          (scene.interactive || isRunout || scene.runAttempt != null ||
           (scene.outcome.runs >= 1 && scene.outcome.runs <= 3))) {
        var rRuns = clamp(scene.outcome.runs || 0, 0, 3);
        var rTotal;
        if (scene.interactive) rTotal = Math.floor(rRuns) + 0.5;
        else if (isRunout) rTotal = rRuns + easeOut(clamp((outcomeOt - 0.14) / 0.58, 0, 1)) * 0.74;
        else if (scene.runAttempt === false) {
          var rrp = clamp((outcomeOt - 0.16) / 0.76, 0, 1);
          rTotal = clamp(rrp / 0.6, 0, 1) * rRuns +
            (rrp <= 0.6 ? 0 : Math.sin(clamp((rrp - 0.6) / 0.4, 0, 1) * Math.PI) * 0.42);
        } else rTotal = clamp((outcomeOt - 0.16) / 0.76, 0, 1) * rRuns;
        var rLeg = Math.floor(Math.min(rTotal, 3.9999));
        var rFrac = rLeg % 2 === 0 ? rTotal - rLeg : 1 - (rTotal - rLeg);
        var runnerY = lerp(L.farY, L.nearY, rFrac);
        var runnerH = lerp(L.batH, L.bowlH * 0.82, rFrac);
        var runnerX = L.cx - lerp(L.pitchHalfFar, L.pitchHalfNear, rFrac) * 0.55;
        var bounce = scene.interactive ? Math.abs(Math.sin(now * 0.006)) * runnerH * 0.03 : 0;
        drawBatsman(c, runnerX, runnerY - bounce, runnerH, battingTeam, {
          crouch: scene.interactive ? 0.7 : 0.25, tap: now * 0.01,
          backlift: 0, swing: 0, swingDir: scene.shotDirection
        });
        if (isRunout && outcomeOt >= 0.72) {
          c.save();
          c.fillStyle = '#ef476f';
          c.font = '900 ' + Math.round(clamp(L.H * 0.032, 16, 30)) + 'px "Segoe UI", system-ui, sans-serif';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText('RUN OUT!', runnerX, runnerY - runnerH * 1.18);
          c.restore();
        }
      }

      // Near stumps (bowler's end), beside the bowler
      var nearBroken = isRunout && (scene.outcome.runs || 0) % 2 === 0 &&
        outcomeOt >= 0.72 && !scene.interactive;
      drawStumps(c, L.cx - L.pitchHalfNear * 0.52, L.nearY + L.bowlH * 0.03, L.bowlH * 0.3, nearBroken);

      // Bowler pose by phase
      var bowlPose = { runPhase: 0, armAngle: Math.PI * 0.94, lean: 0, crouch: 0.12 };
      var bowlerX = L.cx + L.pitchHalfNear * 0.34;
      var bowlerY = L.nearY;
      if (scene.phase === 'idle') {
        bowlPose.runPhase = Math.sin(now * 0.0022) * 0.25;
        bowlPose.armAngle = Math.PI * 0.94 + Math.sin(now * 0.0035) * 0.12; // bouncing the ball, waiting
        bowlPose.crouch = 0.12 + Math.sin(now * 0.0035) * 0.04;
      } else if (scene.phase === 'runup') {
        var rt = clamp(elapsed / (scene.runupMs || 900), 0, 1);
        bowlPose.runPhase = rt * Math.PI * 7;
        // Arm winds back then whips over at the end of the run-up.
        bowlPose.armAngle = rt < 0.78
          ? lerp(Math.PI * 0.94, Math.PI * 1.45, easeInOut(rt / 0.78))
          : lerp(Math.PI * 1.45, Math.PI * 2.0, easeInOut((rt - 0.78) / 0.22));
        bowlPose.lean = rt * 0.7;
        bowlerY = lerp(L.nearY + L.H * 0.045, L.nearY, easeOut(rt));
        bowlerX = lerp(L.cx + L.pitchHalfNear * 0.55, L.cx + L.pitchHalfNear * 0.3, rt);
      } else if (scene.phase === 'delivery' || scene.phase === 'outcome') {
        var ft = clamp(elapsed / 650, 0, 1);
        bowlPose.armAngle = lerp(Math.PI * 2.0, Math.PI * 2.75, easeOut(ft)); // follow-through across body
        if (isRunout && outcomeOt >= 0.74) { bowlPose.armAngle = 0.12; bowlPose.lean = 0.1; }
        bowlPose.lean = lerp(0.7, 1.15, easeOut(ft));
        bowlPose.crouch = lerp(0.1, 0.42, easeOut(ft));
        bowlPose.runPhase = Math.PI * 7 + ft * 2.2;
        bowlerY = L.nearY - ft * L.H * 0.012;
      }
      if (bowlerIdent) {
        bowlPose.skin = bowlerIdent.skin;
        bowlPose.build = bowlerIdent.build;
        bowlPose.number = bowlerIdent.number;
      }
      bowlPose.celebrate = bowlingCelebrates && celeb.intensity > 0.25;
      bowlPose.dejected = bowlingDejected && celeb.intensity > 0.25;
      var bowlDrawH = L.bowlH * (bowlerIdent ? bowlerIdent.height : 1);
      var bowlJump = bowlPose.celebrate
        ? Math.abs(Math.sin(now * 0.012 + 0.7)) * bowlDrawH * 0.04 : 0;
      var bowler = drawBowler(c, bowlerX, bowlerY - bowlJump, bowlDrawH, bowlingTeam, bowlPose);

      // Bowler's aim marker on the pitch.
      if (scene.showAimMarker && scene.aim) {
        var aimPath = ballPath(L, { delivery: { aimX: scene.aim.x, aimY: scene.aim.y, type: 'fast' } }, null);
        var pulse = 1 + Math.sin(now * 0.01) * 0.15;
        c.save();
        c.strokeStyle = '#ef476f'; c.lineWidth = 3;
        c.beginPath();
        c.ellipse(aimPath.bounce.x, aimPath.bounce.y, L.batH * 0.16 * pulse, L.batH * 0.05 * pulse, 0, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = '#ef476f';
        circle(c, aimPath.bounce.x, aimPath.bounce.y, 3.5, '#ef476f');
        c.restore();
      }

      /* ---- Ball ---- */
      var path = ballPath(L, scene, { x: bowler.handX, y: bowler.handY });
      var ball = null;
      if (scene.phase === 'idle' || scene.phase === 'runup') {
        ball = { x: bowler.handX, y: bowler.handY, r: L.bowlH * 0.042 };
        scene._trail = [];
      } else if (scene.phase === 'delivery') {
        var t = clamp(elapsed / (scene.deliveryMs || 1100), 0, 1);
        ball = deliveryBallPos(L, scene, path, t);
        // Pitch mark once it bounces
        if (t >= path.bounceT) {
          c.save(); c.globalAlpha = 0.35;
          ellipse(c, path.bounce.x, path.bounce.y, L.batH * 0.05, L.batH * 0.016, '#8a6a30');
          c.restore();
        }
        // Timing ring: closes onto the contact point exactly when the ball arrives.
        if (scene.showTimingRing) {
          var ringR = lerp(L.batH * 0.34, path.contact.r * 1.7, easeInOut(t));
          c.beginPath();
          c.arc(path.contact.x, path.contact.y, ringR, 0, Math.PI * 2);
          c.lineWidth = 3;
          c.strokeStyle = t > 0.82 ? 'rgba(255,183,3,0.95)' : 'rgba(255,255,255,0.55)';
          c.stroke();
        }
      } else if (scene.phase === 'outcome') {
        var ot = clamp(elapsed / (scene.outcomeMs || 1150), 0, 1);
        ball = outcomeBallPos(L, scene, path, ot, keeper);
      }

      if (ball) {
        // Motion trail
        scene._trail = scene._trail || [];
        if (scene.phase === 'delivery' || scene.phase === 'outcome') {
          scene._trail.push({ x: ball.x, y: ball.y, r: ball.r });
          if (scene._trail.length > 14) scene._trail.shift();
          scene._trail.forEach(function (p, i) {
            c.save();
            c.globalAlpha = (i / scene._trail.length) * 0.22;
            circle(c, p.x, p.y, p.r * (0.45 + 0.5 * i / scene._trail.length), '#e74c3c');
            c.restore();
          });
        }
        drawBall(c, ball.x, ball.y, ball.r, now * 0.02);
      }

      // v5 badges: variation label while the ball is coming down,
      // celebration label once the outcome lands.
      if (!isReplay && scene.delivery &&
          (scene.phase === 'runup' || scene.phase === 'delivery')) {
        var varInfo = variationOf(scene.delivery);
        c.save();
        var vW = clamp(W * 0.3, 150, 250), vH = clamp(H * 0.04, 24, 38);
        roundRectPath(c, 14, H * 0.06, vW, vH, vH / 2);
        c.fillStyle = 'rgba(5,18,36,0.85)'; c.fill();
        c.strokeStyle = 'rgba(126,200,227,0.85)'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = '#ffffff';
        c.font = '800 ' + Math.round(vH * 0.46) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(varInfo.label.toUpperCase() + ' · ' +
          Math.round(varInfo.power * 100) + '%', 14 + vH * 0.5, H * 0.06 + vH / 2 + 1);
        c.restore();
      } else if (!isReplay && celeb.kind && celeb.intensity > 0.3 &&
          !(scene.fielding && scene.fielding.active)) {
        c.save();
        var cW = clamp(W * 0.36, 180, 300), cH = clamp(H * 0.042, 26, 40);
        roundRectPath(c, 14, H * 0.06, cW, cH, cH / 2);
        c.fillStyle = 'rgba(40,26,4,0.88)'; c.fill();
        c.strokeStyle = 'rgba(255,183,3,0.9)'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = '#ffe9b0';
        c.font = '900 ' + Math.round(cH * 0.46) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(celeb.kind === 'boundary' ? 'BOUNDARY — BAT RAISED!'
          : celeb.kind === 'wicket' ? 'WICKET — THEY CELEBRATE!'
          : 'WINNERS — CROWD GOES WILD!',
          14 + cH * 0.5, H * 0.06 + cH / 2 + 1);
        c.restore();
      }

      // v4 badges: replay letterbox + label, fielding indicator.
      if (isReplay) {
        c.save();
        c.fillStyle = 'rgba(2,4,10,0.88)';
        c.fillRect(0, 0, W, H * 0.045);
        c.fillRect(0, H * 0.955, W, H * 0.045);
        c.fillStyle = 'rgba(16,32,72,0.16)';
        c.fillRect(0, 0, W, H);
        var badgeW = clamp(W * 0.3, 150, 240), badgeH = clamp(H * 0.042, 26, 40);
        roundRectPath(c, 14, H * 0.06, badgeW, badgeH, badgeH / 2);
        c.fillStyle = 'rgba(5,18,36,0.88)'; c.fill();
        c.strokeStyle = 'rgba(255,183,3,0.8)'; c.lineWidth = 1.5; c.stroke();
        if (Math.sin(now * 0.008) > -0.2) circle(c, 14 + badgeH * 0.55, H * 0.06 + badgeH / 2, badgeH * 0.16, '#ef476f');
        c.fillStyle = '#ffffff';
        c.font = '800 ' + Math.round(badgeH * 0.46) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('REPLAY · SLOW-MO', 14 + badgeH * 0.95, H * 0.06 + badgeH / 2 + 1);
        c.restore();
      } else if (scene.fielding && scene.fielding.active) {
        c.save();
        var fW = clamp(W * 0.34, 170, 260), fH = clamp(H * 0.04, 24, 38);
        roundRectPath(c, 14, H * 0.06, fW, fH, fH / 2);
        c.fillStyle = 'rgba(4,40,24,0.85)'; c.fill();
        c.strokeStyle = 'rgba(46,230,107,0.85)'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = '#eafff2';
        c.font = '800 ' + Math.round(fH * 0.46) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(scene.fielding.dive ? 'DIVING!' : 'FIELDING — YOUR MAN', 14 + fH * 0.5, H * 0.06 + fH / 2 + 1);
        c.restore();
      }

      // Gentle vignette for a broadcast feel
      var vig = c.createRadialGradient(L.cx, H * 0.45, Math.min(W, H) * 0.42, L.cx, H * 0.5, Math.max(W, H) * 0.78);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.32)');
      c.fillStyle = vig;
      c.fillRect(0, 0, W, H);
    }
  };
})(window);
