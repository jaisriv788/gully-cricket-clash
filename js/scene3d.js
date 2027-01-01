/* Gully Cricket Clash — scene3d.js (v6)
   V6 graphics pass (rendering only, gameplay untouched):
   1 procedural instancing (crowd/seats/grass/flags/lamps/boards/
   confetti), 2 PBR materials with procedural albedo/roughness/
   normal maps + PMREM environment + ACES, 3 planar reflection on
   the polished pitch strip, 4 emissive LED/floodlight/screen/bail
   lighting, 5 volumetric fog (FogExp2 + light shafts + haze +
   dust), 6 motion blur + colour grading post pipeline. Quality
   tiers Auto/High/Medium/Low gate every expensive feature so
   phones stay smooth; Low renders direct with no composer.
   V5: the default 'broadcast' camera is reframed batsman-prominent
   (landscape-first: tighter telephoto behind the bowler so the striker
   reads large with bowler + pitch still in frame; portrait pulls back
   wider). Camera mode names and cycle order are unchanged
   (broadcast -> batting -> wide) for back-compat. Delivery variations,
   pitch-type tints (setPitch), celebrations and generic player
   identity touches are layered on the v4 choreography.
   Real-time 3D night-broadcast scene built with Three.js: perspective
   stadium, jointed procedural players (run-up, delivery stride, shot
   swings, keeper takes, fielder chases, running between wickets),
   slow-motion replays from a different camera, player-controlled
   fielding with dives, manual running / run-outs, a damped broadcast
   camera that tracks the ball, and outcome-consistent ball
   trajectories. THREE is injected by the loader (render3d.js) so this
   module can also be constructed in Node tests with a stub renderer.
   Coordinate system: pitch along Z, striker at z=-9.2 facing +Z toward
   the bowler (z=+10), broadcast camera behind the bowler at +Z.
   Screen left = off side (-X), screen right = leg side (+X), matching
   the v1 2D renderer and the shot controls. Units are metres. */

export function createScene3D(THREE, canvas, opts) {
  opts = opts || {};
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var easeOut = function (t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };
  var easeInOut = function (t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  // Keyframe track: keys = [[t0,v0],[t1,v1],...], smoothstep between keys.
  function track(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        var span = keys[i][0] - keys[i - 1][0] || 1;
        return lerp(keys[i - 1][1], keys[i][1], smooth((t - keys[i - 1][0]) / span));
      }
    }
    return keys[keys.length - 1][1];
  }
  var V3 = function (x, y, z) { return new THREE.Vector3(x || 0, y || 0, z || 0); };
  var tmpA = V3(), tmpB = V3(), tmpC = V3(), tmpD = V3(), tmpE = V3();
  var UP = V3(0, 1, 0);

  /* ---------------- renderer / scene / camera ---------------- */
  var renderer;
  if (opts.rendererFactory) {
    renderer = opts.rendererFactory(canvas);
  } else {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  if ('toneMapping' in renderer && THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
  }

  var scene = new THREE.Scene();
  // V6 volumetric base layer: exponential height-feel fog for depth
  // (light shafts / haze / dust are added in buildAtmosphere).
  scene.fog = new THREE.FogExp2(0x16264a, 0.0036);
  var maxAniso = 4;
  try {
    if (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) {
      maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
    }
  } catch (e) { maxAniso = 4; }
  var rendererCanPost = !!(renderer.setRenderTarget && renderer.getRenderTarget &&
    renderer.capabilities);

  /* ---------------- V6 graphics quality tiers ----------------
     Auto picks a starting tier from device hints, then a sustained
     slow frame rate downgrades it (never upgrades mid-match, so no
     oscillation). Manual High/Medium/Low pins the tier. Every
     expensive feature reads QUALITY[gfxTier]. */
  var QUALITY = {
    high:   { crowd: 3600, seats: 2400, grass: 7000, flags: 64, confetti: 420,
      dust: 900, reflection: 512, reflectionEvery: 1, blurTaps: 9, blur: 1,
      fog: 0.0036, shaft: 1, haze: 1, shadow: 2048, dpr: 1.75, composer: true },
    medium: { crowd: 2200, seats: 1400, grass: 3500, flags: 40, confetti: 220,
      dust: 450, reflection: 256, reflectionEvery: 2, blurTaps: 5, blur: 0.55,
      fog: 0.003, shaft: 0.65, haze: 0.7, shadow: 1024, dpr: 1.5, composer: true },
    low:    { crowd: 1200, seats: 800, grass: 1200, flags: 24, confetti: 0,
      dust: 0, reflection: 0, reflectionEvery: 0, blurTaps: 0, blur: 0,
      fog: 0.0024, shaft: 0, haze: 0.35, shadow: 512, dpr: 1.25, composer: false }
  };
  var gfxSetting = 'auto';
  var gfxTier = 'high';
  var gfxAutoTier = 'high';
  var gfxDowngrades = 0;
  var gfxFpsEma = 16.7, gfxSlowFrames = 0, gfxFrameCount = 0;
  var gfxLastDowngradeFrame = -10000;
  var instancedRegistry = [];   // {mesh, key, allocated}
  var shaftMeshes = [], shaftMats = [], hazeMeshes = [], hazeMats = [];
  var dustPoints = null, confettiMesh = null;
  var reflector = null;         // planar reflection state (below)
  var composer = null;          // post pipeline state (below)
  var screenMat = null, lampMatRef = null, boundaryStripMat = null;
  var bailMats = [], crowdUniforms = [], grassUniforms = [], flagUniforms = [];
  var envApplied = false;
  function detectAutoTier() {
    var hints = opts.deviceHints || {};
    var nav = (typeof navigator !== 'undefined') ? navigator : {};
    var ua = String(hints.userAgent || nav.userAgent || '');
    var mobile = hints.mobile != null ? !!hints.mobile
      : /Android|iPhone|iPad|Mobile/i.test(ua);
    var cores = hints.cores || nav.hardwareConcurrency || 8;
    var mem = hints.deviceMemory || nav.deviceMemory || (mobile ? 4 : 8);
    var dpr = hints.devicePixelRatio ||
      ((typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (mem <= 2 || cores <= 2) return 'low';
    if (mobile && (mem <= 4 || cores <= 4 || dpr >= 3)) return 'medium';
    if (mobile) return 'medium';
    return 'high';
  }
  function registerInstanced(mesh, key) {
    mesh.userData.gfxKey = key;
    mesh.userData.allocated = mesh.count;
    instancedRegistry.push({ mesh: mesh, key: key, allocated: mesh.count });
    applyInstancedCount(mesh, key);
    return mesh;
  }
  function applyInstancedCount(mesh, key) {
    var want = QUALITY[gfxTier][key];
    if (want == null) return;
    mesh.count = Math.min(mesh.userData.allocated || want, want);
  }
  function applyQuality(tier, reason) {
    if (!QUALITY[tier]) tier = 'high';
    gfxTier = tier;
    var q = QUALITY[tier];
    instancedRegistry.forEach(function (r) { applyInstancedCount(r.mesh, r.key); });
    if (scene.fog) scene.fog.density = q.fog;
    shaftMeshes.forEach(function (m) { m.visible = q.shaft > 0; });
    shaftMats.forEach(function (m) {
      if (m.uniforms && m.uniforms.uIntensity) m.uniforms.uIntensity.value = 0.16 * q.shaft;
    });
    hazeMeshes.forEach(function (m, i) { m.visible = q.haze > 0 && i < (tier === 'low' ? 1 : 3); });
    hazeMats.forEach(function (m) {
      if (m.uniforms && m.uniforms.uIntensity) m.uniforms.uIntensity.value = 0.5 * q.haze;
    });
    if (dustPoints) dustPoints.visible = q.dust > 0;
    if (reflector && reflector.mesh) reflector.mesh.visible = q.reflection > 0;
    if (sun && sun.shadow && sun.shadow.mapSize &&
        sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (composer) composer.enabled = q.composer && rendererCanPost;
    if (typeof resize === 'function' && typeof viewW !== 'undefined' && viewW) {
      resize(viewW, viewH);
    }
    return gfxTier;
  }
  function setQuality(setting) {
    var s = String(setting || 'auto').toLowerCase();
    if (['auto', 'high', 'medium', 'low'].indexOf(s) < 0) s = 'auto';
    gfxSetting = s;
    gfxSlowFrames = 0;
    if (s === 'auto') {
      gfxAutoTier = detectAutoTier();
      // Re-applying auto after manual/downgrade restarts from hints.
      applyQuality(gfxAutoTier, 'auto');
    } else {
      applyQuality(s, 'manual');
    }
    return getQuality();
  }
  function getQuality() {
    return {
      setting: gfxSetting, tier: gfxTier, autoTier: gfxAutoTier,
      downgrades: gfxDowngrades, fpsEmaMs: Math.round(gfxFpsEma * 10) / 10,
      composer: !!(composer && composer.enabled),
      reflection: QUALITY[gfxTier].reflection,
      counts: {
        crowd: QUALITY[gfxTier].crowd, seats: QUALITY[gfxTier].seats,
        grass: QUALITY[gfxTier].grass, flags: QUALITY[gfxTier].flags,
        confetti: QUALITY[gfxTier].confetti, dust: QUALITY[gfxTier].dust
      }
    };
  }
  // FPS watchdog: only in Auto, only sustained slowness, with a long
  // cooldown after each step so a single hitch never flips quality.
  function gfxWatchdog(frameMs) {
    gfxFrameCount++;
    if (!(frameMs > 0) || frameMs > 250) return;
    gfxFpsEma = gfxFpsEma * 0.94 + frameMs * 0.06;
    if (gfxSetting !== 'auto') return;
    if (gfxFpsEma > 27) gfxSlowFrames++; else gfxSlowFrames = Math.max(0, gfxSlowFrames - 2);
    if (gfxSlowFrames > 110 && gfxFrameCount - gfxLastDowngradeFrame > 600) {
      var next = gfxTier === 'high' ? 'medium' : gfxTier === 'medium' ? 'low' : null;
      if (next) {
        gfxDowngrades++;
        gfxLastDowngradeFrame = gfxFrameCount;
        gfxSlowFrames = 0;
        gfxAutoTier = next;
        applyQuality(next, 'fps');
      }
    }
  }
  gfxAutoTier = detectAutoTier();
  gfxTier = gfxAutoTier;
  if (opts.quality) {
    var oq = String(opts.quality).toLowerCase();
    if (QUALITY[oq]) { gfxSetting = oq; gfxTier = oq; }
  }
  var camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 500);
  camera.position.set(1.9, 5.0, 23);
  scene.add(camera); // so replay letterbox bars can ride the camera

  /* Night-match lighting rig: warm floodlight key (the only shadow
     caster), cool fill from the far stands, a rim light so players
     separate from the dark crowd, and a warm spot pool on the pitch.
     Replay mode lerps these toward a cooler, dimmer telephoto look. */
  var hemi = new THREE.HemisphereLight(0xa9c4f2, 0x21492c, 0.78);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffe0ae, 2.25);
  sun.position.set(36, 48, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -36; sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  if ('normalBias' in sun.shadow) sun.shadow.normalBias = 0.025;
  if ('radius' in sun.shadow) sun.shadow.radius = 2.2;
  scene.add(sun);
  var fill = new THREE.DirectionalLight(0x8fb4e8, 0.52);
  fill.position.set(-32, 28, -36);
  scene.add(fill);
  var rim = new THREE.DirectionalLight(0xcfe0ff, 0.85);
  rim.position.set(-14, 22, -52);
  scene.add(rim);
  var pitchLight = new THREE.SpotLight(0xffd9a0, 260, 95, 0.62, 0.65, 1.6);
  pitchLight.position.set(10, 42, 14);
  pitchLight.target.position.set(0, 0, -2);
  scene.add(pitchLight);
  scene.add(pitchLight.target);
  var LIGHT_BASE = {
    hemi: hemi.intensity, sun: sun.intensity, fill: fill.intensity,
    rim: rim.intensity, pitch: pitchLight.intensity,
    fogDensity: 0.0036,
    exposure: renderer.toneMappingExposure || 1.12
  };
  var fogBaseColor = new THREE.Color(0x1d2c50);
  var fogReplayColor = new THREE.Color(0x101c38);
  // Replay letterbox bars (cheap broadcast treatment, no post chain).
  var letterboxMat = new THREE.MeshBasicMaterial({
    color: 0x02040a, transparent: true, opacity: 0, depthTest: false, depthWrite: false
  });
  var letterboxTop = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.16), letterboxMat);
  var letterboxBottom = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.16), letterboxMat);
  letterboxTop.position.set(0, 0.62, -1.15);
  letterboxBottom.position.set(0, -0.62, -1.15);
  letterboxTop.renderOrder = 999;
  letterboxBottom.renderOrder = 999;
  letterboxTop.visible = letterboxBottom.visible = false;
  camera.add(letterboxTop);
  camera.add(letterboxBottom);

  /* ---------------- procedural canvas textures ---------------- */
  function canvasTexture(w, h, draw, linear) {
    try {
      if (typeof document === 'undefined') throw new Error('no dom');
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      var tex = new THREE.CanvasTexture(c);
      // Albedo is sRGB; roughness/normal data maps stay linear.
      if (!linear && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      return tex;
    } catch (e) {
      var data = new Uint8Array([70, 140, 80, 255]);
      var fallback = new THREE.DataTexture(data, 1, 1);
      fallback.needsUpdate = true;
      return fallback;
    }
  }
  function seededRandom(seed) {
    var s = seed;
    return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  }

  var grassTex = canvasTexture(1024, 1024, function (c, w, h) {
    var rnd = seededRandom(7);
    c.fillStyle = '#2f8a3e'; c.fillRect(0, 0, w, h);
    // Concentric mowing rings + radial stripes for a broadcast outfield.
    for (var r = 512; r > 0; r -= 42) {
      c.beginPath(); c.arc(512, 512, r, 0, Math.PI * 2);
      c.fillStyle = (Math.floor(r / 42) % 2) ? 'rgba(255,255,255,0.07)' : 'rgba(0,60,20,0.10)';
      c.fill();
    }
    // Chequerboard mowing on top of the rings (broadcast outfield).
    for (var gx = 0; gx < 8; gx++) for (var gy = 0; gy < 8; gy++) {
      if ((gx + gy) % 2) continue;
      c.fillStyle = 'rgba(255,255,240,0.045)';
      c.fillRect(gx * 128, gy * 128, 128, 128);
    }
    for (var i = 0; i < 14000; i++) {
      c.fillStyle = 'rgba(' + (16 + rnd() * 64) + ',' + (104 + rnd() * 82) + ',' + (26 + rnd() * 44) + ',0.38)';
      c.fillRect(rnd() * w, rnd() * h, 2.2, 3.5);
    }
    // Worn patches where fielders stand + a darker, cooler rim so the
    // floodlit middle pops against the night stands.
    for (var wp = 0; wp < 26; wp++) {
      var wa = rnd() * Math.PI * 2, wr = 150 + rnd() * 320;
      var wg = c.createRadialGradient(512 + Math.cos(wa) * wr, 512 + Math.sin(wa) * wr, 2,
        512 + Math.cos(wa) * wr, 512 + Math.sin(wa) * wr, 26 + rnd() * 40);
      wg.addColorStop(0, 'rgba(176,158,96,0.20)');
      wg.addColorStop(1, 'rgba(176,158,96,0)');
      c.fillStyle = wg; c.fillRect(0, 0, w, h);
    }
    var rimG = c.createRadialGradient(512, 512, 330, 512, 512, 540);
    rimG.addColorStop(0, 'rgba(6,26,40,0)');
    rimG.addColorStop(1, 'rgba(6,26,40,0.42)');
    c.fillStyle = rimG; c.fillRect(0, 0, w, h);
    // Worn square in the middle.
    c.fillStyle = 'rgba(190,170,110,0.55)';
    c.fillRect(512 - 74, 512 - 190, 148, 380);
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;

  var pitchTex = canvasTexture(256, 1024, function (c, w, h) {
    var rnd = seededRandom(21);
    var g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#d9ba7c'); g.addColorStop(0.5, '#e8cd92'); g.addColorStop(1, '#d3af6d');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 4200; i++) {
      c.fillStyle = 'rgba(150,115,55,' + (0.08 + rnd() * 0.16) + ')';
      c.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    // Dry cracks spidering across the surface.
    c.strokeStyle = 'rgba(122,92,44,0.5)';
    for (var cr = 0; cr < 46; cr++) {
      var cx0 = rnd() * w, cy0 = rnd() * h;
      c.lineWidth = 0.8 + rnd() * 0.9;
      c.beginPath(); c.moveTo(cx0, cy0);
      var seg = 3 + Math.floor(rnd() * 4);
      for (var sg = 0; sg < seg; sg++) {
        cx0 += (rnd() - 0.5) * 44; cy0 += (rnd() - 0.5) * 60;
        c.lineTo(cx0, cy0);
      }
      c.stroke();
    }
    // Bowler footmarks / rough outside the creases at both ends.
    [0.14, 0.86].forEach(function (v) {
      for (var fm = 0; fm < 90; fm++) {
        c.fillStyle = 'rgba(140,105,52,' + (0.18 + rnd() * 0.3) + ')';
        c.beginPath();
        c.ellipse(w * (0.16 + rnd() * 0.68), h * v + (rnd() - 0.5) * h * 0.07,
          3 + rnd() * 6, 1.6 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
        c.fill();
      }
    });
    // Worn patches at both ends + footmarks.
    [[0.5, 0.1], [0.5, 0.9], [0.38, 0.82], [0.62, 0.18]].forEach(function (p) {
      var rg = c.createRadialGradient(w * p[0], h * p[1], 4, w * p[0], h * p[1], w * 0.34);
      rg.addColorStop(0, 'rgba(160,120,60,0.5)'); rg.addColorStop(1, 'rgba(160,120,60,0)');
      c.fillStyle = rg; c.fillRect(0, 0, w, h);
    });
    // Creases: bowling crease + popping crease at both ends, return creases.
    c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 5;
    [0.045, 0.955].forEach(function (v) { // bowling creases (through stumps)
      c.beginPath(); c.moveTo(w * 0.06, h * v); c.lineTo(w * 0.94, h * v); c.stroke();
    });
    [0.105, 0.895].forEach(function (v) { // popping creases
      c.beginPath(); c.moveTo(w * 0.02, h * v); c.lineTo(w * 0.98, h * v); c.stroke();
    });
    c.lineWidth = 4;
    [0.24, 0.76].forEach(function (u) { // return creases
      c.beginPath(); c.moveTo(w * u, h * 0.02); c.lineTo(w * u, h * 0.13); c.stroke();
      c.beginPath(); c.moveTo(w * u, h * 0.87); c.lineTo(w * u, h * 0.98); c.stroke();
    });
  });

  var crowdTex = canvasTexture(1024, 256, function (c, w, h) {
    var rnd = seededRandom(99);
    c.fillStyle = '#1c2c4e'; c.fillRect(0, 0, w, h);
    var palette = ['#f4d35e', '#ee964b', '#faf0ca', '#90e0a8', '#7ec8e3', '#f28482', '#ffffff', '#cdb4db', '#ffd6a5', '#5e8ce6'];
    for (var tier = 0; tier < 3; tier++) {
      var y0 = tier * (h / 3);
      c.fillStyle = tier % 2 ? '#22355c' : '#1a2a4c';
      c.fillRect(0, y0, w, h / 3);
      // Seat rows give the tier depth behind the heads.
      for (var row = 0; row < 7; row++) {
        c.fillStyle = row % 2 ? 'rgba(0,0,0,0.20)' : 'rgba(255,255,255,0.05)';
        c.fillRect(0, y0 + row * (h / 21), w, h / 42);
      }
      for (var i = 0; i < 3400; i++) {
        c.fillStyle = palette[Math.floor(rnd() * palette.length)];
        c.globalAlpha = 0.5 + rnd() * 0.5;
        var hx = rnd() * w, hy = y0 + 6 + rnd() * (h / 3 - 12);
        c.beginPath();
        c.arc(hx, hy, 1.6 + rnd() * 1.8, 0, Math.PI * 2);
        c.fill();
        c.fillRect(hx - 2.2, hy + 2, 4.4, 4.5); // shoulders under the head
      }
      // A few home-made banners strung across the tier.
      for (var bn = 0; bn < 3; bn++) {
        c.globalAlpha = 0.9;
        c.fillStyle = palette[Math.floor(rnd() * palette.length)];
        c.fillRect(rnd() * w * 0.85, y0 + 8 + rnd() * (h / 3 - 30), 70 + rnd() * 90, 13);
      }
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(255,255,255,0.28)';
      c.fillRect(0, y0 + h / 3 - 3, w, 3);
    }
  });
  crowdTex.wrapS = THREE.RepeatWrapping;
  crowdTex.repeat.set(6, 1);

  function boardTexture(text, bg, fg) {
    return canvasTexture(512, 96, function (c, w, h) {
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      c.fillStyle = fg;
      c.font = '900 54px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, w / 2, h / 2 + 2);
    });
  }
  var glowTex = canvasTexture(128, 128, function (c, w, h) {
    var g = c.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,248,210,0.9)');
    g.addColorStop(0.35, 'rgba(255,240,190,0.35)');
    g.addColorStop(1, 'rgba(255,240,190,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  // Willow grain for bat blades.
  var batWoodTex = canvasTexture(128, 256, function (c, w, h) {
    var rnd = seededRandom(31);
    var g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#d9b878'); g.addColorStop(0.5, '#eed49c'); g.addColorStop(1, '#c8a45c');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 34; i++) {
      c.strokeStyle = 'rgba(146,108,52,' + (0.16 + rnd() * 0.3) + ')';
      c.lineWidth = 0.8 + rnd() * 1.6;
      var x = 6 + rnd() * (w - 12);
      c.beginPath(); c.moveTo(x, 0);
      c.bezierCurveTo(x + (rnd() - 0.5) * 9, h * 0.33, x + (rnd() - 0.5) * 9, h * 0.66, x, h);
      c.stroke();
    }
    // Red-ball marks near the toe.
    for (var m = 0; m < 7; m++) {
      c.fillStyle = 'rgba(150,40,30,0.28)';
      c.beginPath(); c.arc(w * (0.25 + rnd() * 0.5), h * (0.72 + rnd() * 0.24), 3 + rnd() * 5, 0, Math.PI * 2); c.fill();
    }
  });
  // Leather + stitched seam for the ball.
  var ballTex = canvasTexture(256, 128, function (c, w, h) {
    var rnd = seededRandom(47);
    var g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c93424'); g.addColorStop(0.5, '#a92418'); g.addColorStop(1, '#8c1d12');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 1600; i++) {
      c.fillStyle = 'rgba(60,8,4,' + (0.05 + rnd() * 0.12) + ')';
      c.fillRect(rnd() * w, rnd() * h, 1.6, 1.6);
    }
    [0.25, 0.75].forEach(function (u) {
      c.strokeStyle = 'rgba(255,244,220,0.95)';
      c.lineWidth = 3; c.setLineDash([7, 5]);
      c.beginPath(); c.moveTo(w * u, 0); c.lineTo(w * u, h); c.stroke();
      c.setLineDash([]);
    });
  });

  /* ---------------- V6 PBR procedural maps ----------------
     Every surface gets albedo + roughness + normal maps generated
     on canvas (no downloads). A per-kind height field is painted,
     then roughness (inverted/offset height + speckle) and a Sobel
     normal map are derived from the same field so the three maps
     agree. Data maps are linear colour space. */
  function pbrMaps(kind, size) {
    size = size || 256;
    var seed = { grass: 101, pitch: 202, leather: 303, fabric: 404,
      willow: 505, concrete: 606, metal: 707, vinyl: 808,
      slats: 909, skin: 111 }[kind] || 42;
    var heights = new Float32Array(size * size);
    var rnd = seededRandom(seed);
    var blobs = [];
    for (var b = 0; b < 90; b++) blobs.push([rnd(), rnd(), 0.03 + rnd() * 0.16, rnd()]);
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
      var u = x / size, v = y / size, hgt = 0.5;
      if (kind === 'grass') {
        hgt = 0.45 + 0.35 * Math.sin(u * 220 + Math.sin(v * 160) * 3) *
          Math.sin(v * 260) + (rnd() - 0.5) * 0.25;
      } else if (kind === 'pitch') {
        hgt = 0.55 + (rnd() - 0.5) * 0.18 +
          0.2 * Math.sin(u * 90 + v * 40) * Math.sin(v * 130);
        if ((x * 7 + y * 13) % 97 < 2) hgt -= 0.35; // crack lines
      } else if (kind === 'fabric') {
        hgt = 0.5 + 0.22 * Math.sin(u * Math.PI * 2 * 64) +
          0.22 * Math.sin(v * Math.PI * 2 * 64);
      } else if (kind === 'willow') {
        hgt = 0.55 + 0.18 * Math.sin(u * Math.PI * 2 * 18 + Math.sin(v * 9) * 2);
      } else if (kind === 'slats') {
        hgt = (Math.floor(v * 16) % 2) ? 0.72 : 0.3;
      } else if (kind === 'metal') {
        hgt = 0.6 + 0.08 * Math.sin(u * Math.PI * 2 * 90) + (rnd() - 0.5) * 0.05;
      } else if (kind === 'vinyl') {
        hgt = 0.58 + 0.1 * Math.sin(u * Math.PI * 2 * 8) + (rnd() - 0.5) * 0.06;
      } else { // leather / concrete / skin: pebbled cells
        hgt = 0.5 + (rnd() - 0.5) * 0.3;
      }
      for (var bi = 0; bi < blobs.length; bi++) {
        var dx = u - blobs[bi][0], dy = v - blobs[bi][1];
        var d2 = dx * dx + dy * dy, r2 = blobs[bi][2] * blobs[bi][2];
        if (d2 < r2) hgt += (blobs[bi][3] - 0.5) * 0.22 * (1 - d2 / r2);
      }
      heights[y * size + x] = clamp(hgt, 0, 1);
    }
    function heightAt(x, y) {
      return heights[((y + size) % size) * size + ((x + size) % size)];
    }
    var roughTex = canvasTexture(size, size, function (c, w, h) {
      var img = c.createImageData(w, h);
      var rr = seededRandom(seed + 5);
      for (var i = 0; i < w * h; i++) {
        var base = kind === 'metal' ? 90 : kind === 'vinyl' ? 120
          : kind === 'leather' ? 130 : kind === 'willow' ? 150 : 205;
        var val = clamp(base + (0.5 - heights[i]) * 130 + (rr() - 0.5) * 36, 20, 255);
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = val;
        img.data[i * 4 + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }, true);
    var normalTex = canvasTexture(size, size, function (c, w, h) {
      var img = c.createImageData(w, h);
      var strength = kind === 'grass' || kind === 'pitch' ? 2.4 : 1.5;
      for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
        var dx = (heightAt(xx + 1, yy) - heightAt(xx - 1, yy)) * strength;
        var dy = (heightAt(xx, yy + 1) - heightAt(xx, yy - 1)) * strength;
        var inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        var o = (yy * w + xx) * 4;
        img.data[o] = (-dx * inv * 0.5 + 0.5) * 255;
        img.data[o + 1] = (dy * inv * 0.5 + 0.5) * 255;
        img.data[o + 2] = inv * 255;
        img.data[o + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }, true);
    [roughTex, normalTex].forEach(function (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
    });
    return { roughnessMap: roughTex, normalMap: normalTex };
  }
  var PBR = {
    grass: pbrMaps('grass'), pitch: pbrMaps('pitch', 256),
    leather: pbrMaps('leather', 128), fabric: pbrMaps('fabric', 128),
    willow: pbrMaps('willow', 128), concrete: pbrMaps('concrete'),
    metal: pbrMaps('metal', 128), vinyl: pbrMaps('vinyl', 128),
    slats: pbrMaps('slats', 128), skin: pbrMaps('skin', 128)
  };
  // Near-white weave albedo so team colours tint through the map.
  var fabricTex = canvasTexture(128, 128, function (c, w, h) {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h);
    for (var i = 0; i < w; i += 2) {
      c.fillStyle = (i / 2) % 2 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.12)';
      c.fillRect(i, 0, 1, h); c.fillRect(0, i, w, 1);
    }
  });
  fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping;
  fabricTex.repeat.set(3, 3);
  function pbrMaterial(params, maps, normalScale) {
    var mat = new THREE.MeshStandardMaterial(params);
    if (maps) {
      mat.roughnessMap = maps.roughnessMap;
      mat.normalMap = maps.normalMap;
      if (mat.normalScale) mat.normalScale.set(normalScale || 0.55, normalScale || 0.55);
    }
    mat.envMapIntensity = params && params.envMapIntensity != null
      ? params.envMapIntensity : 0.55;
    return mat;
  }
  /* Image-based lighting: procedural night-stadium equirect (dark
     blue sky, warm horizon, four floodlight blobs, green bounce)
     run through PMREM so PBR surfaces pick up believable ambient
     reflections. Guarded: stub renderers in tests skip PMREM. */
  (function buildEnvironment() {
    try {
      var envTex = canvasTexture(512, 256, function (c, w, h) {
        var g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#0a1c40'); g.addColorStop(0.42, '#27497e');
        g.addColorStop(0.55, '#c97a3a'); g.addColorStop(0.62, '#1d4a2a');
        g.addColorStop(1, '#0d2c18');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        [0.12, 0.38, 0.62, 0.88].forEach(function (u) {
          var rg = c.createRadialGradient(w * u, h * 0.3, 2, w * u, h * 0.3, 46);
          rg.addColorStop(0, 'rgba(255,246,210,1)');
          rg.addColorStop(0.25, 'rgba(255,230,170,0.55)');
          rg.addColorStop(1, 'rgba(255,230,170,0)');
          c.fillStyle = rg; c.fillRect(0, 0, w, h);
        });
      });
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      try {
        if (rendererCanPost && THREE.PMREMGenerator) {
          var pmrem = new THREE.PMREMGenerator(renderer);
          var rt = pmrem.fromEquirectangular(envTex);
          scene.environment = rt.texture;
          pmrem.dispose();
        } else {
          scene.environment = envTex;
        }
      } catch (pmremErr) {
        scene.environment = envTex; // equirect fallback still lights PBR
      }
      envApplied = true;
    } catch (e) { envApplied = false; }
  })();

  /* ---------------- stadium ---------------- */
  var BOUNDARY_X = 60, BOUNDARY_Z = 66;
  var boardMats = [], towerGlows = [], ledMat = null, screenGlow = null;
  var groundMat = null, apronMat = null, pitchMat = null;
  var pitchCracks = null, pitchSheen = null;
  (function buildStadium() {
    // Dusk sky dome.
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x0a1e42) },
        mid: { value: new THREE.Color(0x2a4a86) },
        low: { value: new THREE.Color(0xe8833a) }
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low;',
        'void main(){ float t = normalize(vP).y;',
        ' vec3 c = t > 0.22 ? mix(mid, top, smoothstep(0.22, 0.75, t))',
        '                  : mix(low, mid, smoothstep(-0.04, 0.22, t));',
        ' gl_FragColor = vec4(c, 1.0); }'
      ].join('\n')
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), skyMat));

    // Outfield.
    groundMat = pbrMaterial({ map: grassTex, roughness: 1, envMapIntensity: 0.35 }, PBR.grass, 0.7);
    var ground = new THREE.Mesh(new THREE.CircleGeometry(74, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(1, 1.1, 1);
    ground.receiveShadow = true;
    scene.add(ground);
    // Apron beyond the rope.
    apronMat = pbrMaterial({ color: 0x256b33, roughness: 1, envMapIntensity: 0.3 }, PBR.grass, 0.5);
    var apron = new THREE.Mesh(new THREE.CircleGeometry(96, 48), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.03;
    apron.scale.set(1, 1.1, 1);
    scene.add(apron);

    // Pitch strip.
    pitchMat = pbrMaterial({ map: pitchTex, roughness: 0.95, envMapIntensity: 0.5 }, PBR.pitch, 0.65);
    var pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 20.6), pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.02;
    pitch.receiveShadow = true;
    scene.add(pitch);
    // Dusty-pitch crack overlay + hard-pitch sheen (toggled by setPitch).
    var crackPts = [];
    var crackRnd = seededRandom(7331);
    for (var ci = 0; ci < 90; ci++) {
      var cxp = (crackRnd() - 0.5) * 2.7, czp = (crackRnd() - 0.5) * 19;
      var cSeg = 2 + Math.floor(crackRnd() * 3);
      for (var cs = 0; cs < cSeg; cs++) {
        var nxp = cxp + (crackRnd() - 0.5) * 0.7, nzp = czp + (crackRnd() - 0.5) * 1.1;
        crackPts.push(cxp, 0.035, czp, nxp, 0.035, nzp);
        cxp = nxp; czp = nzp;
      }
    }
    var crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(crackPts), 3));
    pitchCracks = new THREE.LineSegments(crackGeo, new THREE.LineBasicMaterial({
      color: 0x6e4a22, transparent: true, opacity: 0.55, depthWrite: false
    }));
    pitchCracks.visible = false;
    scene.add(pitchCracks);
    pitchSheen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.85, 20.2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false
      }));
    pitchSheen.rotation.x = -Math.PI / 2;
    pitchSheen.position.y = 0.032;
    pitchSheen.visible = false;
    scene.add(pitchSheen);

    // Boundary rope (ellipse tube).
    var ropePts = [];
    for (var i = 0; i <= 96; i++) {
      var a = (i / 96) * Math.PI * 2;
      ropePts.push(V3(Math.cos(a) * BOUNDARY_X, 0.09, Math.sin(a) * BOUNDARY_Z));
    }
    var rope = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts, true), 128, 0.075, 6, true),
      pbrMaterial({ color: 0xf5f5f5, roughness: 0.55, envMapIntensity: 0.8 }, PBR.vinyl, 0.3)
    );
    scene.add(rope);
    // Boundary padding segments (one instanced draw) in team-neutral
    // broadcast colours, just inside the rope.
    var padCount = 56;
    var padMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.4, 0.42, 0.55),
      pbrMaterial({ roughness: 0.42, envMapIntensity: 0.9 }, PBR.vinyl, 0.35), padCount);
    padMesh.userData.gfxName = 'boundary-padding';
    var padColors = [0x14467c, 0xe8edf4, 0x0d6e5f, 0xe8edf4];
    var padMatrix = new THREE.Matrix4(), padQuat = new THREE.Quaternion(),
      padEuler = new THREE.Euler(), padScale = V3(1, 1, 1), padPos = V3(), padCol = new THREE.Color();
    for (var pi = 0; pi < padCount; pi++) {
      var pa = (pi / padCount) * Math.PI * 2;
      padPos.set(Math.cos(pa) * (BOUNDARY_X + 1.1), 0.21, Math.sin(pa) * (BOUNDARY_Z + 1.1));
      padEuler.set(0, -pa + Math.PI / 2, 0);
      padQuat.setFromEuler(padEuler);
      padMatrix.compose(padPos, padQuat, padScale);
      padMesh.setMatrixAt(pi, padMatrix);
      padMesh.setColorAt(pi, padCol.setHex(padColors[pi % padColors.length]));
    }
    if (padMesh.instanceMatrix) padMesh.instanceMatrix.needsUpdate = true;
    if (padMesh.instanceColor) padMesh.instanceColor.needsUpdate = true;
    scene.add(padMesh);
    // Emissive LED strip segments riding the padding (instanced).
    boundaryStripMat = new THREE.MeshStandardMaterial({
      color: 0x101828, emissive: 0xffb703, emissiveIntensity: 1.1, roughness: 0.4 });
    var stripMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.2, 0.07, 0.06), boundaryStripMat, padCount);
    stripMesh.userData.gfxName = 'boundary-led-strip';
    for (var si2 = 0; si2 < padCount; si2++) {
      var sa = (si2 / padCount) * Math.PI * 2;
      padPos.set(Math.cos(sa) * (BOUNDARY_X + 0.78), 0.46, Math.sin(sa) * (BOUNDARY_Z + 0.78));
      padEuler.set(0, -sa + Math.PI / 2, 0);
      padQuat.setFromEuler(padEuler);
      padMatrix.compose(padPos, padQuat, padScale);
      stripMesh.setMatrixAt(si2, padMatrix);
    }
    if (stripMesh.instanceMatrix) stripMesh.instanceMatrix.needsUpdate = true;
    scene.add(stripMesh);
    // LED ribbon ring behind the boards; emissive pulse in draw().
    ledMat = new THREE.MeshStandardMaterial({
      color: 0x0a1830, emissive: 0x2e7fd9, emissiveIntensity: 0.8, roughness: 0.6
    });
    var ledRing = new THREE.Mesh(new THREE.TorusGeometry(65, 0.09, 6, 96), ledMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.scale.set((BOUNDARY_X + 5.2) / 65, (BOUNDARY_Z + 5.2) / 65, 1);
    ledRing.position.y = 1.35;
    scene.add(ledRing);

    // Ad boards around the boundary.
    var boards = [
      ['GULLY CLASH', '#ffb703', '#3a2400'], ['PLAY FREE', '#118ab2', '#ffffff'],
      ['NO SIGN-UP', '#ef476f', '#ffffff'], ['ROOM CODE', '#06d6a0', '#04302b'],
      ['BAT · BOWL · BRAG', '#7b2cbf', '#ffffff'], ['GULLY CLASH', '#e63946', '#ffffff']
    ];
    var boardGeo = new THREE.BoxGeometry(13, 1.05, 0.25);
    // V6 instancing: 30 boards collapse to 6 instanced draws (one per
    // artwork), posts to a single instanced draw. LED boards are
    // self-lit with a glossy PBR face; emissive chase in draw().
    var boardDummy = new THREE.Object3D();
    boards.forEach(function (spec, specIdx) {
      var bTex = boardTexture(spec[0], spec[1], spec[2]);
      var bMat = pbrMaterial({
        map: bTex, emissive: 0xffffff, emissiveMap: bTex,
        emissiveIntensity: 0.55, roughness: 0.32, envMapIntensity: 1.1
      }, PBR.vinyl, 0.2);
      boardMats.push(bMat);
      var perSpec = 5;
      var boardMesh = new THREE.InstancedMesh(boardGeo, bMat, perSpec);
      boardMesh.userData.gfxName = 'ad-boards-' + specIdx;
      for (var k = 0; k < perSpec; k++) {
        var b = specIdx + k * boards.length;
        var ang = (b / 30) * Math.PI * 2;
        boardDummy.position.set(Math.cos(ang) * (BOUNDARY_X + 3.2), 0.55,
          Math.sin(ang) * (BOUNDARY_Z + 3.2));
        boardDummy.lookAt(0, 0.55, 0);
        boardDummy.updateMatrix();
        boardMesh.setMatrixAt(k, boardDummy.matrix);
      }
      if (boardMesh.instanceMatrix) boardMesh.instanceMatrix.needsUpdate = true;
      scene.add(boardMesh);
    });
    var postMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6),
      pbrMaterial({ color: 0x3a4a63, roughness: 0.45, metalness: 0.7, envMapIntensity: 1 },
        PBR.metal, 0.25), 60);
    postMesh.userData.gfxName = 'ad-board-posts';
    for (var pb = 0; pb < 30; pb++) {
      var pang = (pb / 30) * Math.PI * 2;
      var px = Math.cos(pang) * (BOUNDARY_X + 3.2), pz = Math.sin(pang) * (BOUNDARY_Z + 3.2);
      var tx = -Math.sin(pang), tz = Math.cos(pang);
      [-4.6, 4.6].forEach(function (off, oi) {
        boardDummy.position.set(px + tx * off, 0.55, pz + tz * off);
        boardDummy.rotation.set(0, 0, 0);
        boardDummy.updateMatrix();
        postMesh.setMatrixAt(pb * 2 + oi, boardDummy.matrix);
      });
    }
    if (postMesh.instanceMatrix) postMesh.instanceMatrix.needsUpdate = true;
    scene.add(postMesh);

    // Sightscreens at both ends: slatted face + dark frame + wheels.
    var slatTex = canvasTexture(256, 128, function (c, w, h) {
      c.fillStyle = '#eef1f4'; c.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 10) {
        c.fillStyle = 'rgba(90,105,125,0.35)'; c.fillRect(0, y, w, 2);
        c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(0, y + 2, w, 2);
      }
    });
    [-1, 1].forEach(function (s) {
      var screen = new THREE.Mesh(
        new THREE.BoxGeometry(15, 6.5, 0.4),
        pbrMaterial({ map: slatTex, roughness: 0.62, envMapIntensity: 0.7 }, PBR.slats, 0.5)
      );
      screen.position.set(0, 3.45, s * (BOUNDARY_Z + 7));
      scene.add(screen);
      var frameMat = pbrMaterial({ color: 0x22314d, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.9 }, PBR.metal, 0.3);
      [[0, 6.85, 15.4, 0.35], [0, 0.12, 15.4, 0.3]].forEach(function (f) {
        var bar = new THREE.Mesh(new THREE.BoxGeometry(f[2], f[3], 0.5), frameMat);
        bar.position.set(f[0], f[1], s * (BOUNDARY_Z + 7));
        scene.add(bar);
      });
    });

    // Tiered stands: three stepped rings with crowd texture.
    var standMat = pbrMaterial({ map: crowdTex, roughness: 1, side: THREE.BackSide, envMapIntensity: 0.25 }, PBR.concrete, 0.4);
    [[86, 7, 5.5], [94, 14, 6.5], [103, 21.5, 7.5]].forEach(function (tier) {
      var ring = new THREE.Mesh(
        new THREE.CylinderGeometry(tier[0], tier[0] - 3, tier[2], 56, 1, true), standMat);
      ring.position.y = tier[1];
      ring.scale.set(1, 1, 1.08);
      scene.add(ring);
      var fascia = new THREE.Mesh(
        new THREE.TorusGeometry(tier[0] - 3, 0.32, 6, 64),
        pbrMaterial({ color: 0x2b4a7a, roughness: 0.55, metalness: 0.3, envMapIntensity: 0.8 }, PBR.concrete, 0.35)
      );
      fascia.rotation.x = Math.PI / 2;
      fascia.position.y = tier[1] - tier[2] / 2;
      fascia.scale.set(1, 1.08, 1);
      scene.add(fascia);
    });
    // Roof ring.
    var roof = new THREE.Mesh(
      new THREE.CylinderGeometry(112, 104, 3.2, 56, 1, true),
      pbrMaterial({ color: 0x1d3557, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.8 }, PBR.metal, 0.3)
    );
    roof.position.y = 27.5;
    roof.scale.set(1, 1, 1.08);
    scene.add(roof);

    // Floodlight towers.
    var poleMat = pbrMaterial({ color: 0x3a4a63, roughness: 0.42, metalness: 0.75, envMapIntensity: 1.1 }, PBR.metal, 0.3);
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xffedb5, emissiveIntensity: 3.2, roughness: 0.25 });
    lampMatRef = lampMat;
    [[-58, -62], [58, -62], [-58, 62], [58, 62]].forEach(function (pos) {
      var tower = new THREE.Group();
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 30, 8), poleMat);
      pole.position.y = 15;
      tower.add(pole);
      var head = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.4, 0.5),
        pbrMaterial({ color: 0x22314d, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.9 }, PBR.metal, 0.3));
      head.position.y = 30.5;
      tower.add(head);
      // 18 emissive bulbs per tower in ONE instanced draw (was 18).
      var lampMesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.3, 10, 8), lampMat, 18);
      lampMesh.userData.gfxName = 'floodlight-bulbs';
      var lampDummy = new THREE.Object3D(), lampIdx = 0;
      for (var r = 0; r < 3; r++) for (var col = 0; col < 6; col++) {
        lampDummy.position.set(-2.6 + col * 1.04, 29.6 + r * 0.95, 0.36);
        lampDummy.updateMatrix();
        lampMesh.setMatrixAt(lampIdx++, lampDummy.matrix);
      }
      if (lampMesh.instanceMatrix) lampMesh.instanceMatrix.needsUpdate = true;
      tower.add(lampMesh);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.scale.set(24, 24, 1);
      glow.position.y = 30.5;
      tower.add(glow);
      towerGlows.push(glow);
      tower.position.set(pos[0], 0, pos[1]);
      tower.lookAt(0, 0, 0);
      scene.add(tower);
      // V6 volumetric light shaft: additive cone shader with soft
      // fresnel-style edges, animated dust noise and length falloff.
      var coneLen = Math.hypot(pos[0], pos[1], 30);
      var shaftMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, fog: false,
        uniforms: {
          uTime: { value: 0 }, uIntensity: { value: 0.16 },
          uColor: { value: new THREE.Color(0xffe9bb) }
        },
        vertexShader: [
          'varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;',
          'void main(){ vUv = uv;',
          ' vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          ' vNormal = normalize(normalMatrix * normal);',
          ' vView = normalize(-mv.xyz);',
          ' gl_Position = projectionMatrix * mv; }'
        ].join('\n'),
        fragmentShader: [
          'varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;',
          'uniform float uTime; uniform float uIntensity; uniform vec3 uColor;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
          'float noise(vec2 p){ vec2 i = floor(p), f = fract(p);',
          ' f = f*f*(3.0-2.0*f);',
          ' return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),',
          '            mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
          'void main(){',
          ' float edge = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.6);',
          ' float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y) * 0.75);',
          ' float dust = 0.72 + 0.5 * noise(vec2(vUv.x * 14.0, vUv.y * 5.0 - uTime * 0.045));',
          ' float a = uIntensity * edge * along * dust;',
          ' gl_FragColor = vec4(uColor, a); }'
        ].join('\n')
      });
      shaftMats.push(shaftMat);
      var cone = new THREE.Mesh(
        new THREE.ConeGeometry(17, coneLen, 24, 1, true), shaftMat);
      cone.userData.gfxName = 'volumetric-shaft';
      cone.renderOrder = 40;
      shaftMeshes.push(cone);
      cone.position.set(pos[0] / 2, 15.5, pos[1] / 2);
      cone.quaternion.setFromUnitVectors(
        V3(0, 1, 0), V3(pos[0], 30.5, pos[1]).normalize());
      scene.add(cone);
    });
  })();

  /* ---------------- pitch type (v5) ----------------
     state.pitch {type:'flat'|'green'|'dusty'|'hard'} (or pitchType /
     a bare string) tints pitch + outfield. setPitch accepts a type
     string, a {type} object, or a whole state object; draw() also
     auto-reads it from state when present. Unknown/absent keeps the
     current surface. Returns the applied type. */
  var PITCH_TINTS = {
    flat:  { pitch: 0xf7ecd2, grass: 0xe9eedd, apron: 0x2c7340, roughness: 0.95, label: 'Flat' },
    green: { pitch: 0xa9c98b, grass: 0x8fd694, apron: 0x1e6b34, roughness: 0.9, label: 'Green' },
    dusty: { pitch: 0xc99a5e, grass: 0xd8c08e, apron: 0x7a7a3c, roughness: 1, label: 'Dusty' },
    hard:  { pitch: 0xe9d9ae, grass: 0xcfe3bd, apron: 0x2a6e3e, roughness: 0.5, label: 'Hard' }
  };
  var currentPitchType = 'flat';
  function normalizePitchType(raw) {
    if (raw == null) return null;
    var id = String(raw).toLowerCase().replace(/[\s_]+/g, '-');
    if (id === 'green' || id === 'green-top' || id === 'seaming') return 'green';
    if (id === 'dusty' || id === 'dry' || id === 'turning' || id === 'worn') return 'dusty';
    if (id === 'hard' || id === 'bouncy' || id === 'shiny') return 'hard';
    if (id === 'flat' || id === 'batting' || id === 'true') return 'flat';
    return null;
  }
  function setPitch(input) {
    var raw = null;
    if (typeof input === 'string') raw = input;
    else if (input && typeof input === 'object') {
      raw = (input.pitch && typeof input.pitch === 'object' ? input.pitch.type
          : typeof input.pitch === 'string' ? input.pitch : null) ||
        input.pitchType || input.type || input.name || null;
    }
    var type = normalizePitchType(raw);
    if (!type) return currentPitchType;
    currentPitchType = type;
    var tint = PITCH_TINTS[type];
    if (pitchMat) { pitchMat.color.setHex(tint.pitch); pitchMat.roughness = tint.roughness; }
    if (groundMat) groundMat.color.setHex(tint.grass);
    if (apronMat) apronMat.color.setHex(tint.apron);
    if (pitchCracks) pitchCracks.visible = type === 'dusty';
    if (pitchSheen) pitchSheen.visible = type === 'hard';
    if (typeof reflector !== 'undefined' && reflector) {
      reflector.material.uniforms.uStrength.value =
        reflector.strengthByPitch[type] || 0.16;
    }
    return currentPitchType;
  }
  function getPitch() { return currentPitchType; }

  /* ---------------- V6 procedural instancing ----------------
     Crowd bodies + heads, seats, grass tufts, roof flags, trees
     and confetti are each ONE InstancedMesh draw with per-instance
     colour and a phase attribute driving GPU wave/sway/flutter in
     an onBeforeCompile vertex injection (no per-frame CPU matrix
     updates except confetti while it falls). Counts are quality
     gated via registerInstanced + mesh.count. */
  function waveInject(mat, store, snippet, cacheKey) {
    var uniforms = { uTime: { value: 0 }, uAmp: { value: 0.2 } };
    store.push(uniforms);
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uAmp = uniforms.uAmp;
      shader.vertexShader = 'attribute float aPhase;\n' +
        'uniform float uTime;\nuniform float uAmp;\n' +
        shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n' + snippet);
    };
    mat.customProgramCacheKey = function () { return cacheKey; };
    mat.userData.waveUniforms = uniforms;
    return mat;
  }
  function addPhase(geo, phases) {
    geo.setAttribute('aPhase',
      new THREE.InstancedBufferAttribute(new Float32Array(phases), 1));
  }
  var crowdMesh = null, crowdHeadMesh = null;
  (function buildCrowd() {
    var COUNT = 3600;
    var rnd = seededRandom(1234);
    var palette = [0xf4d35e, 0xee964b, 0xfaf0ca, 0x90e0a8, 0x7ec8e3,
      0xf28482, 0xffffff, 0xcdb4db, 0x5e8ce6, 0xe63946];
    var skinPalette = [0x8d5524, 0xa9713f, 0xc68642, 0xe0ac69, 0x6f4423];
    var phases = new Float32Array(COUNT);
    var dummy = new THREE.Object3D(), col = new THREE.Color();
    var bodyMat = waveInject(pbrMaterial(
      { roughness: 0.92, envMapIntensity: 0.3 }, PBR.fabric, 0.3),
      crowdUniforms,
      'transformed.y += sin(uTime * 2.6 + aPhase) * uAmp;',
      'crowd-wave');
    crowdMesh = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.21, 0.48, 2, 6), bodyMat, COUNT);
    crowdMesh.userData.gfxName = 'crowd-bodies';
    var headMat = waveInject(pbrMaterial(
      { roughness: 0.62, envMapIntensity: 0.35 }, PBR.skin, 0.25),
      crowdUniforms,
      'transformed.y += sin(uTime * 2.6 + aPhase) * uAmp;',
      'crowd-wave');
    crowdHeadMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.155, 7, 5), headMat, COUNT);
    crowdHeadMesh.userData.gfxName = 'crowd-heads';
    for (var i = 0; i < COUNT; i++) {
      var tier = i % 3;
      var radius = [84, 92, 101][tier] + rnd() * 2.5;
      var ang = rnd() * Math.PI * 2;
      var y = [4.5, 11.5, 19][tier] + rnd() * 4.5;
      var x = Math.cos(ang) * radius, z = Math.sin(ang) * radius * 1.08;
      phases[i] = ang * 3 + rnd() * 2;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, -ang - Math.PI / 2, 0);
      var sc = 0.92 + rnd() * 0.2;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      crowdMesh.setMatrixAt(i, dummy.matrix);
      crowdMesh.setColorAt(i, col.setHex(palette[Math.floor(rnd() * palette.length)]));
      dummy.position.y = y + 0.62 * sc;
      dummy.updateMatrix();
      crowdHeadMesh.setMatrixAt(i, dummy.matrix);
      crowdHeadMesh.setColorAt(i,
        col.setHex(skinPalette[Math.floor(rnd() * skinPalette.length)]));
    }
    addPhase(crowdMesh.geometry, phases);
    addPhase(crowdHeadMesh.geometry, phases);
    [crowdMesh, crowdHeadMesh].forEach(function (m) {
      if (m.instanceMatrix) m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.frustumCulled = false;
      scene.add(m);
      registerInstanced(m, 'crowd');
    });
    // Seats behind/below the crowd rows (instanced boxes).
    var SEATS = 2400;
    var seatMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.58, 0.14, 0.52),
      pbrMaterial({ roughness: 0.55, envMapIntensity: 0.6 }, PBR.vinyl, 0.3),
      SEATS);
    seatMesh.userData.gfxName = 'seats';
    var seatColors = [0x1d4e89, 0x2a6db0, 0x173a66, 0x7b2cbf];
    for (var si = 0; si < SEATS; si++) {
      var stier = si % 3;
      var sang = (si / SEATS) * Math.PI * 2 * 3 + (rnd() - 0.5) * 0.01;
      var sradius = [85.5, 93.5, 102.5][stier] + (si % 5) * 0.55;
      dummy.position.set(Math.cos(sang) * sradius,
        [3.9, 10.9, 18.4][stier] + (si % 5) * 0.85,
        Math.sin(sang) * sradius * 1.08);
      dummy.rotation.set(0, -sang - Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatMesh.setMatrixAt(si, dummy.matrix);
      seatMesh.setColorAt(si, col.setHex(seatColors[si % seatColors.length]));
    }
    if (seatMesh.instanceMatrix) seatMesh.instanceMatrix.needsUpdate = true;
    if (seatMesh.instanceColor) seatMesh.instanceColor.needsUpdate = true;
    seatMesh.frustumCulled = false;
    scene.add(seatMesh);
    registerInstanced(seatMesh, 'seats');
  })();

  (function buildInstancedDetail() {
    var dummy = new THREE.Object3D(), col = new THREE.Color();
    var rnd = seededRandom(4242);
    // Grass tufts: 5-blade crossed triangles, wind sway in shader.
    var bladePos = [], bladeNorm = [];
    for (var bl = 0; bl < 5; bl++) {
      var ba = (bl / 5) * Math.PI * 2, lean = 0.05 + (bl % 3) * 0.03;
      var bx = Math.cos(ba) * 0.05, bz = Math.sin(ba) * 0.05;
      var px = Math.cos(ba + Math.PI / 2) * 0.035;
      var pz = Math.sin(ba + Math.PI / 2) * 0.035;
      bladePos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz,
        bx + Math.cos(ba) * lean, 0.26, bz + Math.sin(ba) * lean);
      for (var bn = 0; bn < 3; bn++) bladeNorm.push(0, 1, 0);
    }
    var tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(bladePos), 3));
    tuftGeo.setAttribute('normal',
      new THREE.BufferAttribute(new Float32Array(bladeNorm), 3));
    tuftGeo.setAttribute('uv',
      new THREE.BufferAttribute(new Float32Array(bladePos.length / 3 * 2), 2));
    var GRASS = 7000;
    var grassMat = waveInject(pbrMaterial(
      { roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.25 },
      PBR.grass, 0.4), grassUniforms,
      'transformed.x += sin(uTime * 1.8 + aPhase) * 0.045 * clamp(position.y * 4.0, 0.0, 1.0);',
      'grass-sway');
    var grassMesh = new THREE.InstancedMesh(tuftGeo, grassMat, GRASS);
    grassMesh.userData.gfxName = 'grass-tufts';
    var grassPhases = new Float32Array(GRASS);
    var placed = 0, guard = 0;
    while (placed < GRASS && guard++ < GRASS * 4) {
      var ga = rnd() * Math.PI * 2;
      var gr = 4 + Math.pow(rnd(), 0.6) * 58;
      var gx = Math.cos(ga) * gr, gz = Math.sin(ga) * gr * 1.08;
      if (Math.abs(gx) < 3.2 && Math.abs(gz) < 13.5) continue; // keep pitch clear
      dummy.position.set(gx, 0.01, gz);
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      var gs = 0.8 + rnd() * 1.5;
      dummy.scale.set(gs, gs * (0.8 + rnd() * 0.7), gs);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed, dummy.matrix);
      grassMesh.setColorAt(placed, col.setHSL(0.29 + rnd() * 0.06, 0.62, 0.2 + rnd() * 0.16));
      grassPhases[placed] = rnd() * Math.PI * 2;
      placed++;
    }
    addPhase(tuftGeo, grassPhases);
    if (grassMesh.instanceMatrix) grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    grassMesh.frustumCulled = false;
    scene.add(grassMesh);
    registerInstanced(grassMesh, 'grass');
    // Roof flags (instanced, flutter in shader).
    var FLAGS = 64;
    var flagMat = waveInject(pbrMaterial(
      { roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.4 },
      PBR.fabric, 0.3), flagUniforms,
      'transformed.z += sin(uTime * 3.2 + aPhase + position.x * 4.0) * 0.09 * (position.x + 0.45);',
      'flag-flutter');
    var flagMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.9, 0.55, 6, 1), flagMat, FLAGS);
    flagMesh.userData.gfxName = 'roof-flags';
    var flagPhases = new Float32Array(FLAGS);
    var flagColors = [0xffb703, 0x118ab2, 0xef476f, 0x06d6a0, 0xffffff];
    for (var fi = 0; fi < FLAGS; fi++) {
      var fa = (fi / FLAGS) * Math.PI * 2;
      dummy.position.set(Math.cos(fa) * 108, 29.6, Math.sin(fa) * 108 * 1.08);
      dummy.rotation.set(0, -fa, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flagMesh.setMatrixAt(fi, dummy.matrix);
      flagMesh.setColorAt(fi, col.setHex(flagColors[fi % flagColors.length]));
      flagPhases[fi] = rnd() * Math.PI * 2;
    }
    addPhase(flagMesh.geometry, flagPhases);
    if (flagMesh.instanceMatrix) flagMesh.instanceMatrix.needsUpdate = true;
    if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
    flagMesh.frustumCulled = false;
    scene.add(flagMesh);
    registerInstanced(flagMesh, 'flags');
    // Tree silhouettes beyond the stands (instanced cones).
    var treeMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.6, 9, 7),
      pbrMaterial({ color: 0x12351f, roughness: 1, envMapIntensity: 0.2 },
        PBR.grass, 0.5), 90);
    treeMesh.userData.gfxName = 'trees';
    for (var ti = 0; ti < 90; ti++) {
      var ta = (ti / 90) * Math.PI * 2 + rnd() * 0.05;
      var tr = 122 + rnd() * 22;
      dummy.position.set(Math.cos(ta) * tr, 4 + rnd() * 2, Math.sin(ta) * tr * 1.08);
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      var ts = 0.8 + rnd() * 1.1;
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      treeMesh.setMatrixAt(ti, dummy.matrix);
    }
    if (treeMesh.instanceMatrix) treeMesh.instanceMatrix.needsUpdate = true;
    treeMesh.frustumCulled = false;
    scene.add(treeMesh);
    // Confetti (instanced; CPU matrices only while celebrating).
    var CONFETTI = 420;
    confettiMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.13, 0.08),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
      CONFETTI);
    confettiMesh.userData.gfxName = 'confetti';
    confettiMesh.userData.seeds = [];
    for (var ci2 = 0; ci2 < CONFETTI; ci2++) {
      confettiMesh.setColorAt(ci2, col.setHex(flagColors[ci2 % flagColors.length]));
      confettiMesh.userData.seeds.push({
        a: rnd() * Math.PI * 2, r: 6 + rnd() * 42, h: rnd(),
        spin: 1 + rnd() * 3, drift: rnd() * Math.PI * 2
      });
    }
    if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
    confettiMesh.frustumCulled = false;
    confettiMesh.visible = false;
    scene.add(confettiMesh);
    registerInstanced(confettiMesh, 'confetti');
  })();

  /* V6 atmosphere: ground haze layers + dust motes in the light.
     (FogExp2 + floodlight shafts are the other two layers.) */
  (function buildAtmosphere() {
    [0.3, 0.75, 1.4].forEach(function (hy, hi) {
      var hazeMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uTime: { value: 0 }, uIntensity: { value: 0.5 },
          uColor: { value: new THREE.Color(0x9db8dd) },
          uSeed: { value: hi * 17.3 }
        },
        vertexShader: [
          'varying vec2 vUv;',
          'void main(){ vUv = uv;',
          ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
        ].join('\n'),
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform float uTime; uniform float uIntensity;',
          'uniform vec3 uColor; uniform float uSeed;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
          'float noise(vec2 p){ vec2 i = floor(p), f = fract(p);',
          ' f = f*f*(3.0-2.0*f);',
          ' return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),',
          '            mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
          'void main(){',
          ' vec2 c = vUv - 0.5;',
          ' float radial = smoothstep(0.5, 0.12, length(c));',
          ' float n = noise(vUv * 7.0 + uSeed + vec2(uTime * 0.016, uTime * 0.007));',
          ' n = n * 0.65 + 0.35 * noise(vUv * 15.0 - uSeed - vec2(uTime * 0.011, 0.0));',
          ' float a = uIntensity * radial * smoothstep(0.42, 0.85, n) * 0.16;',
          ' gl_FragColor = vec4(uColor, a); }'
        ].join('\n')
      });
      hazeMats.push(hazeMat);
      var haze = new THREE.Mesh(new THREE.CircleGeometry(80, 40), hazeMat);
      haze.rotation.x = -Math.PI / 2;
      haze.position.y = hy;
      haze.renderOrder = 38;
      haze.userData.gfxName = 'ground-haze';
      scene.add(haze);
      hazeMeshes.push(haze);
    });
    // Dust motes drifting through the floodlight beams.
    var DUST = 900;
    var dPos = new Float32Array(DUST * 3), dSeed = new Float32Array(DUST);
    var drnd = seededRandom(777);
    for (var di = 0; di < DUST; di++) {
      var da = drnd() * Math.PI * 2, dr = Math.pow(drnd(), 0.7) * 55;
      dPos[di * 3] = Math.cos(da) * dr;
      dPos[di * 3 + 1] = 0.3 + drnd() * 14;
      dPos[di * 3 + 2] = Math.sin(da) * dr;
      dSeed[di] = drnd() * Math.PI * 2;
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));
    var dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      vertexShader: [
        'attribute float aSeed; uniform float uTime; uniform float uPixelRatio;',
        'varying float vTwinkle;',
        'void main(){ vec3 p = position;',
        ' p.x += sin(uTime * 0.12 + aSeed) * 1.4;',
        ' p.y += sin(uTime * 0.09 + aSeed * 1.7) * 0.7;',
        ' p.z += cos(uTime * 0.1 + aSeed) * 1.4;',
        ' vTwinkle = 0.45 + 0.55 * sin(uTime * 0.8 + aSeed * 3.0);',
        ' vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        ' gl_PointSize = (2.2 * uPixelRatio) * (18.0 / max(1.0, -mv.z));',
        ' gl_Position = projectionMatrix * mv; }'
      ].join('\n'),
      fragmentShader: [
        'varying float vTwinkle;',
        'void main(){ vec2 c = gl_PointCoord - 0.5;',
        ' float a = smoothstep(0.5, 0.05, length(c)) * 0.32 * vTwinkle;',
        ' gl_FragColor = vec4(vec3(1.0, 0.94, 0.8), a); }'
      ].join('\n')
    });
    dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.userData.gfxName = 'dust-motes';
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 39;
    scene.add(dustPoints);
  })();

  // Big screen in the stands (score text updated from game state).
  var screenCanvas = null, screenCtx = null, screenTex = null, screenText = '';
  (function buildScreen() {
    try {
      if (typeof document === 'undefined') throw new Error('no dom');
      screenCanvas = document.createElement('canvas');
      screenCanvas.width = 512; screenCanvas.height = 192;
      screenCtx = screenCanvas.getContext('2d');
      screenTex = new THREE.CanvasTexture(screenCanvas);
      if (THREE.SRGBColorSpace) screenTex.colorSpace = THREE.SRGBColorSpace;
    } catch (e) { screenTex = boardTexture('GULLY CLASH', '#051224', '#ffb703'); }
    var frame = new THREE.Mesh(
      new THREE.BoxGeometry(22.2, 9, 0.5),
      pbrMaterial({ color: 0x16263f, roughness: 0.45, metalness: 0.6, envMapIntensity: 1 }, PBR.metal, 0.3)
    );
    frame.position.set(0, 17.5, -97.4);
    scene.add(frame);
    screenMat = pbrMaterial({
      map: screenTex, emissive: 0xffffff, emissiveMap: screenTex,
      emissiveIntensity: 1.15, roughness: 0.18, envMapIntensity: 1.4
    }, PBR.vinyl, 0.15);
    var screen = new THREE.Mesh(new THREE.BoxGeometry(21, 7.8, 0.6), screenMat);
    screen.position.set(0, 17.5, -97);
    scene.add(screen);
    // Glass sheen over the big screen (clearcoat PBR, env reflection).
    var screenGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(21, 7.8),
      new THREE.MeshPhysicalMaterial({
        color: 0xbfd4ee, transparent: true, opacity: 0.13,
        roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08,
        envMapIntensity: 2.2, depthWrite: false
      }));
    screenGlass.position.set(0, 17.5, -96.65);
    screenGlass.userData.gfxName = 'screen-glass';
    scene.add(screenGlass);
    screenGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc966, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    screenGlow.scale.set(34, 15, 1);
    screenGlow.position.set(0, 17.5, -95.5);
    scene.add(screenGlow);
  })();
  function updateScreen(text, sub) {
    var key = text + '|' + (sub || '');
    if (!screenCtx || key === screenText) return;
    screenText = key;
    var c = screenCtx;
    c.fillStyle = '#051224'; c.fillRect(0, 0, 512, 192);
    c.strokeStyle = '#ffb703'; c.lineWidth = 6; c.strokeRect(6, 6, 500, 180);
    c.fillStyle = '#ffb703';
    c.font = '900 62px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 256, sub ? 74 : 96);
    if (sub) {
      c.fillStyle = '#ffffff';
      c.font = '700 40px "Segoe UI", system-ui, sans-serif';
      c.fillText(sub, 256, 140);
    }
    screenTex.needsUpdate = true;
  }

  /* ---------------- player builder ----------------
     Smooth capsule/sphere athlete with IK-placed limbs. Local space:
     origin at ground between feet, facing +Z. Pose state drives hip
     height, torso lean/twist, head, hand targets and foot targets;
     elbows/knees are solved with two-bone IK so joints bend naturally. */
  var SKIN_TONES = [0x8d5524, 0xa9713f, 0xc68642, 0xe0ac69, 0x6f4423, 0xb07a4a];
  var GEO = {
    upperArm: new THREE.CapsuleGeometry(0.062, 0.2, 4, 10),
    forearm: new THREE.CapsuleGeometry(0.052, 0.19, 4, 10),
    thigh: new THREE.CapsuleGeometry(0.088, 0.3, 4, 12),
    shin: new THREE.CapsuleGeometry(0.066, 0.3, 4, 12),
    hand: new THREE.SphereGeometry(0.055, 12, 10),
    glove: new THREE.SphereGeometry(0.085, 12, 10),
    head: new THREE.SphereGeometry(0.125, 20, 16),
    shoe: new THREE.CapsuleGeometry(0.055, 0.13, 4, 10),
    pad: new THREE.CapsuleGeometry(0.095, 0.34, 4, 12)
  };
  var LIMB_LEN = { upperArm: 0.3, forearm: 0.29, thigh: 0.44, shin: 0.44 };

  function stdMat(color, rough, maps) {
    return pbrMaterial(
      { color: color, roughness: rough == null ? 0.82 : rough },
      maps || PBR.fabric, 0.35);
  }

  function buildPlayer(opts) {
    opts = opts || {};
    var root = new THREE.Group();
    var mats = {
      jersey: stdMat(0x1b62c4, 0.72), pants: stdMat(0x0f3f80, 0.88), trim: stdMat(0xff9933, 0.65),
      helmet: new THREE.MeshPhysicalMaterial({
        color: 0x0f3f80, roughness: 0.22, metalness: 0.08,
        clearcoat: 0.9, clearcoatRoughness: 0.18, envMapIntensity: 1.6,
        roughnessMap: PBR.vinyl.roughnessMap, normalMap: PBR.vinyl.normalMap }),
      skin: stdMat(opts.skin || SKIN_TONES[1], 0.58, PBR.skin),
      hair: stdMat(0x1d130c, 0.92), pad: stdMat(0xf3eedd, 0.85, PBR.vinyl),
      glove: stdMat(0xf7f4ea, 0.8, PBR.leather), shoe: stdMat(0xf4f6f8, 0.45, PBR.vinyl),
      batWood: pbrMaterial({ map: batWoodTex, roughness: 0.58, envMapIntensity: 0.7 }, PBR.willow, 0.4),
      batGrip: stdMat(0x24262b, 0.95, PBR.leather)
    };
    mats.jersey.map = fabricTex;
    mats.pants.map = fabricTex;
    mats.shoe.envMapIntensity = 0.9;
    mats.trim.emissive = new THREE.Color(0x201104);
    function mesh(geo, mat, parent) {
      var m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      (parent || root).add(m);
      return m;
    }
    // Torso group pivots at the hips.
    var torso = new THREE.Group();
    root.add(torso);
    var chest = mesh(new THREE.CapsuleGeometry(0.205, 0.34, 6, 16), mats.jersey, torso);
    chest.position.y = 0.3;
    chest.scale.set(1.12, 1, 0.78);
    var hipsMesh = mesh(new THREE.SphereGeometry(0.185, 16, 12), mats.pants, torso);
    hipsMesh.position.y = 0.02;
    hipsMesh.scale.set(1.05, 0.78, 0.82);
    var stripe = mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 24), mats.trim, torso);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.1;
    stripe.scale.set(1.1, 0.8, 1);
    // Collar + chest V panel in trim so kits read at broadcast distance.
    var collar = mesh(new THREE.TorusGeometry(0.105, 0.03, 8, 20), mats.trim, torso);
    collar.rotation.x = Math.PI / 2 - 0.25;
    collar.position.set(0, 0.585, 0.015);
    var chestPanel = mesh(new THREE.CapsuleGeometry(0.055, 0.2, 4, 10), mats.trim, torso);
    chestPanel.position.set(0, 0.38, 0.155);
    chestPanel.rotation.x = 0.16;
    chestPanel.scale.set(1.5, 1, 0.45);
    // Back number (redrawn by setNumber when identity data arrives).
    var numberTex = null, numberCtx = null;
    function drawNumber(n) {
      if (!numberCtx) return;
      numberCtx.clearRect(0, 0, 128, 128);
      numberCtx.fillStyle = 'rgba(255,255,255,0.95)';
      numberCtx.font = '900 84px "Segoe UI", system-ui, sans-serif';
      numberCtx.textAlign = 'center'; numberCtx.textBaseline = 'middle';
      numberCtx.fillText(String(n), 64, 68);
      if (numberTex) numberTex.needsUpdate = true;
    }
    try {
      if (typeof document !== 'undefined' && opts.number) {
        var nc = document.createElement('canvas'); nc.width = nc.height = 128;
        numberCtx = nc.getContext('2d');
        numberTex = new THREE.CanvasTexture(nc);
        drawNumber(opts.number);
      }
    } catch (e) { numberTex = null; numberCtx = null; }
    if (numberTex) {
      var numPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.26, 0.26),
        new THREE.MeshBasicMaterial({ map: numberTex, transparent: true })
      );
      numPlane.position.set(0, 0.36, -0.175);
      numPlane.rotation.y = Math.PI;
      torso.add(numPlane);
    }
    // Head group at top of torso.
    var head = new THREE.Group();
    head.position.y = 0.66;
    torso.add(head);
    var skull = mesh(GEO.head, mats.skin, head);
    skull.position.y = 0.1;
    skull.scale.set(0.92, 1.05, 0.98);
    var neck = mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 10), mats.skin, head);
    neck.position.y = -0.02;
    if (opts.helmet) {
      var dome = mesh(new THREE.SphereGeometry(0.148, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), mats.helmet, head);
      dome.position.y = 0.115;
      dome.scale.set(0.98, 1, 1.05);
      var peak = mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.018, 20, 1, false, -Math.PI / 3, Math.PI * 0.66), mats.helmet, head);
      peak.position.set(0, 0.16, 0.045);
      peak.rotation.y = Math.PI; // open segment faces backward, peak forward
      // Grille: vertical + horizontal bars in front of the face.
      var grilleMat = stdMat(0xd7dee8, 0.28, PBR.metal);
      grilleMat.metalness = 0.85;
      grilleMat.envMapIntensity = 1.5;
      for (var gi = -2; gi <= 2; gi++) {
        var bar = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), grilleMat, head);
        bar.position.set(gi * 0.045, 0.02, 0.135 - Math.abs(gi) * 0.012);
        bar.rotation.x = 0.12;
      }
      [-0.04, 0.05].forEach(function (gy) {
        var hbar = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), grilleMat, head);
        hbar.position.set(0, gy, 0.14);
        hbar.rotation.z = Math.PI / 2;
      });
      // Tinted visor shield behind the grille (glossy PBR glass).
      var visor = new THREE.Mesh(
        new THREE.SphereGeometry(0.132, 16, 10, -0.7, 1.4, 1.05, 0.85),
        new THREE.MeshPhysicalMaterial({
          color: 0x2a3d55, transparent: true, opacity: 0.34,
          roughness: 0.05, metalness: 0, clearcoat: 1,
          clearcoatRoughness: 0.05, envMapIntensity: 2.4,
          side: THREE.DoubleSide, depthWrite: false }));
      visor.position.y = 0.1;
      visor.rotation.y = Math.PI / 2;
      visor.userData.gfxName = 'helmet-visor';
      head.add(visor);
      // Ear guards + chin strap.
      [-1, 1].forEach(function (side) {
        var ear = mesh(new THREE.SphereGeometry(0.055, 12, 10), mats.helmet, head);
        ear.position.set(side * 0.125, 0.03, 0.01);
        ear.scale.set(0.45, 1.15, 1);
      });
      var strap = mesh(new THREE.TorusGeometry(0.115, 0.012, 6, 20), mats.batGrip, head);
      strap.position.set(0, 0.015, 0.02);
      strap.rotation.x = Math.PI / 2 - 0.35;
    } else if (opts.cap) {
      var capDome = mesh(new THREE.SphereGeometry(0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.jersey, head);
      capDome.position.y = 0.12;
      var brim = mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.016, 20, 1, false, -Math.PI / 3.2, Math.PI * 0.62), mats.pants, head);
      brim.position.set(0, 0.155, 0.05);
      brim.rotation.y = Math.PI;
    } else {
      var hair = mesh(new THREE.SphereGeometry(0.132, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hair, head);
      hair.position.set(0, 0.115, -0.012);
      hair.scale.set(0.95, 1, 1);
    }
    // Limbs (placed by IK every frame).
    var parts = {
      upperArmL: mesh(GEO.upperArm, mats.jersey), upperArmR: mesh(GEO.upperArm, mats.jersey),
      forearmL: mesh(GEO.forearm, mats.skin), forearmR: mesh(GEO.forearm, mats.skin),
      handL: mesh(opts.gloves ? GEO.glove : GEO.hand, opts.gloves ? mats.glove : mats.skin),
      handR: mesh(opts.gloves ? GEO.glove : GEO.hand, opts.gloves ? mats.glove : mats.skin),
      thighL: mesh(GEO.thigh, mats.pants), thighR: mesh(GEO.thigh, mats.pants),
      shinL: mesh(GEO.shin, mats.pants), shinR: mesh(GEO.shin, mats.pants),
      shoeL: mesh(GEO.shoe, mats.shoe), shoeR: mesh(GEO.shoe, mats.shoe)
    };
    if (opts.gloves) {
      parts.handL.scale.set(1, 1.25, 1.15); parts.handR.scale.set(1, 1.25, 1.15);
      // Thumb + padded cuff on each glove (children ride the IK hand).
      [parts.handL, parts.handR].forEach(function (hand, hi) {
        var thumb = mesh(new THREE.SphereGeometry(0.038, 10, 8), mats.glove, hand);
        thumb.position.set(hi === 0 ? 0.075 : -0.075, -0.02, 0.045);
        thumb.scale.set(0.8, 1.3, 0.9);
        var cuff = mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.07, 12), mats.trim, hand);
        cuff.position.y = 0.085;
      });
    }
    var pads = null;
    if (opts.pads) {
      pads = { L: mesh(GEO.pad, mats.pad), R: mesh(GEO.pad, mats.pad) };
      pads.L.scale.set(1.05, 1, 0.72);
      pads.R.scale.set(1.05, 1, 0.72);
      // Pad straps + knee roll.
      [pads.L, pads.R].forEach(function (pad) {
        [-0.1, 0.14].forEach(function (sy) {
          var strap = mesh(new THREE.TorusGeometry(0.098, 0.014, 6, 18), mats.trim, pad);
          strap.rotation.x = Math.PI / 2;
          strap.position.y = sy;
          strap.scale.set(1, 0.72, 1);
        });
        var knee = mesh(new THREE.SphereGeometry(0.085, 12, 10), mats.pad, pad);
        knee.position.set(0, 0.24, 0.045);
        knee.scale.set(1.05, 0.75, 0.65);
      });
    }
    // Bat (only shown for batsmen; posed separately from the hands).
    var bat = new THREE.Group();
    var blade = mesh(new THREE.CapsuleGeometry(0.058, 0.5, 4, 10), mats.batWood, bat);
    blade.position.y = -0.42;
    blade.scale.set(1, 1, 0.42);
    var sticker = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.052), mats.trim, bat);
    sticker.position.set(0, -0.42, 0.004);
    var toeGuard = mesh(new THREE.CapsuleGeometry(0.06, 0.05, 4, 10), mats.batGrip, bat);
    toeGuard.position.y = -0.7;
    toeGuard.scale.set(1, 1, 0.45);
    var handle = mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.3, 10), mats.batGrip, bat);
    handle.position.y = -0.02;
    [-0.02].forEach(function (gy) { // grip ring
      var ring = mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 14), mats.trim, bat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = gy;
    });
    bat.visible = !!opts.bat;
    root.add(bat);

    var player = {
      root: root, torso: torso, head: head, parts: parts, pads: pads, bat: bat, mats: mats,
      home: V3(), homeRotY: 0, role: opts.role || '',
      pose: null, // smoothed current pose
      baseSkin: opts.skin || SKIN_TONES[1],
      baseNumber: opts.number || null,
      identity: { index: null, skin: opts.skin || SKIN_TONES[1], height: 1, build: 1,
        handedness: 'right', number: opts.number || null },
      setNumber: function (n) {
        if (n == null || n === player.identity.number) return;
        player.identity.number = n;
        drawNumber(n);
      },
      setTeam: function (team) {
        if (!team) return;
        mats.jersey.color.set(team.primary);
        mats.pants.color.set(team.dark);
        mats.trim.color.set(team.trim);
        mats.helmet.color.set(team.dark);
      }
    };
    scene.add(root);
    return player;
  }

  function blankPose() {
    return {
      hipY: 0.92, lean: 0.08, twist: 0, headPitch: 0.1, headYaw: 0,
      handL: V3(-0.3, 0.85, 0.12), handR: V3(0.3, 0.85, 0.12),
      footL: V3(-0.17, 0.05, 0.02), footR: V3(0.17, 0.05, -0.02),
      batPos: V3(0.1, 0.8, 0.35), batRotX: 0.15, batRotZ: 0.1, batRotY: 0
    };
  }
  function copyPose(dst, src) {
    dst.hipY = src.hipY; dst.lean = src.lean; dst.twist = src.twist;
    dst.headPitch = src.headPitch; dst.headYaw = src.headYaw;
    dst.handL.copy(src.handL); dst.handR.copy(src.handR);
    dst.footL.copy(src.footL); dst.footR.copy(src.footR);
    dst.batPos.copy(src.batPos);
    dst.batRotX = src.batRotX; dst.batRotZ = src.batRotZ; dst.batRotY = src.batRotY;
  }
  function lerpPose(dst, src, k) {
    dst.hipY = lerp(dst.hipY, src.hipY, k);
    dst.lean = lerp(dst.lean, src.lean, k);
    dst.twist = lerp(dst.twist, src.twist, k);
    dst.headPitch = lerp(dst.headPitch, src.headPitch, k);
    dst.headYaw = lerp(dst.headYaw, src.headYaw, k);
    dst.handL.lerp(src.handL, k); dst.handR.lerp(src.handR, k);
    dst.footL.lerp(src.footL, k); dst.footR.lerp(src.footR, k);
    dst.batPos.lerp(src.batPos, k);
    dst.batRotX = lerp(dst.batRotX, src.batRotX, k);
    dst.batRotZ = lerp(dst.batRotZ, src.batRotZ, k);
    dst.batRotY = lerp(dst.batRotY, src.batRotY, k);
  }

  // Place a capsule limb between two local points.
  function placeLimb(mesh, from, to, baseLen) {
    tmpA.addVectors(from, to).multiplyScalar(0.5);
    mesh.position.copy(tmpA);
    tmpB.subVectors(to, from);
    var len = Math.max(0.05, tmpB.length());
    mesh.scale.set(1, len / baseLen, 1);
    tmpB.normalize();
    mesh.quaternion.setFromUnitVectors(UP, tmpB);
  }
  // Two-bone IK: returns elbow/knee position in `out`.
  function solveJoint(origin, target, len1, len2, pole, out) {
    tmpC.subVectors(target, origin);
    var dist = clamp(tmpC.length(), 0.12, len1 + len2 - 0.015);
    tmpC.normalize();
    var cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    var sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    tmpD.copy(pole).addScaledVector(tmpC, -pole.dot(tmpC));
    if (tmpD.lengthSq() < 0.0001) tmpD.set(0, 0, -1);
    tmpD.normalize();
    out.copy(origin).addScaledVector(tmpC, cosA * len1).addScaledVector(tmpD, sinA * len1);
    return out;
  }
  var jointTmp = V3(), shoulderTmp = V3(), hipTmp = V3();
  var eulerTmp = new THREE.Euler(); // reused: no per-frame allocation

  function applyPose(player, pose) {
    var p = player.parts;
    player.torso.position.y = pose.hipY;
    player.torso.rotation.set(pose.lean, pose.twist, 0);
    player.head.rotation.set(pose.headPitch, pose.headYaw, 0);
    // Shoulder positions follow torso lean/twist.
    [-1, 1].forEach(function (side) {
      var isL = side < 0;
      shoulderTmp.set(side * 0.24, 0.52, 0);
      eulerTmp.set(pose.lean, pose.twist, 0);
      shoulderTmp.applyEuler(eulerTmp);
      shoulderTmp.y += pose.hipY;
      var hand = isL ? pose.handL : pose.handR;
      tmpE.set(side * 0.7, -0.35, -0.75); // elbow pole: out, down, back
      solveJoint(shoulderTmp, hand, LIMB_LEN.upperArm, LIMB_LEN.forearm, tmpE, jointTmp);
      placeLimb(isL ? p.upperArmL : p.upperArmR, shoulderTmp, jointTmp, LIMB_LEN.upperArm + 0.12);
      placeLimb(isL ? p.forearmL : p.forearmR, jointTmp, hand, LIMB_LEN.forearm + 0.1);
      (isL ? p.handL : p.handR).position.copy(hand);
    });
    [-1, 1].forEach(function (side) {
      var isL = side < 0;
      hipTmp.set(side * 0.11, pose.hipY, 0);
      var foot = isL ? pose.footL : pose.footR;
      tmpE.set(side * 0.12, 0.05, 1); // knee pole: forward
      solveJoint(hipTmp, foot, LIMB_LEN.thigh, LIMB_LEN.shin, tmpE, jointTmp);
      placeLimb(isL ? p.thighL : p.thighR, hipTmp, jointTmp, LIMB_LEN.thigh + 0.16);
      placeLimb(isL ? p.shinL : p.shinR, jointTmp, foot, LIMB_LEN.shin + 0.12);
      var shoe = isL ? p.shoeL : p.shoeR;
      shoe.position.set(foot.x, Math.max(0.045, foot.y), foot.z + 0.05);
      shoe.rotation.set(Math.PI / 2 - 0.12, 0, 0);
      if (player.pads) {
        var pad = isL ? player.pads.L : player.pads.R;
        tmpA.addVectors(jointTmp, foot).multiplyScalar(0.5);
        tmpA.z += 0.055;
        pad.position.copy(tmpA);
        tmpB.subVectors(foot, jointTmp).normalize();
        pad.quaternion.setFromUnitVectors(UP, tmpB);
      }
    });
    if (player.bat.visible) {
      player.bat.position.copy(pose.batPos);
      player.bat.rotation.set(pose.batRotX, pose.batRotY, pose.batRotZ);
    }
  }

  /* Pose generators. Each fills `pose` (reused object) for time t. */
  function runPose(pose, phase, opts) {
    opts = opts || {};
    var stride = opts.stride || 0.62;
    var lift = opts.lift || 0.34;
    var s = Math.sin(phase), c = Math.cos(phase);
    pose.hipY = (opts.hipY || 0.94) + Math.abs(c) * 0.055;
    pose.lean = opts.lean != null ? opts.lean : 0.3;
    pose.twist = s * 0.16;
    pose.headPitch = 0.16; pose.headYaw = 0;
    pose.footL.set(-0.14, 0.05 + Math.max(0, Math.sin(phase + Math.PI)) * lift, s * stride);
    pose.footR.set(0.14, 0.05 + Math.max(0, s) * lift, -s * stride);
    // Arms pump opposite the legs unless a hand is occupied.
    if (!opts.holdL) pose.handL.set(-0.27, 1.02 + c * 0.09, -s * 0.34);
    if (!opts.holdR) pose.handR.set(0.27, 1.02 - c * 0.09, s * 0.34);
    return pose;
  }
  function idlePose(pose, now, seed, crouch) {
    var sway = Math.sin(now * 0.0016 + seed * 2.3);
    var breathe = Math.sin(now * 0.0021 + seed) * 0.012;
    pose.hipY = 0.92 - (crouch || 0) * 0.16 + breathe;
    pose.lean = 0.1 + (crouch || 0) * 0.34;
    pose.twist = sway * 0.05;
    pose.headPitch = 0.12; pose.headYaw = sway * 0.14;
    var spread = 0.2 + (crouch || 0) * 0.14;
    pose.footL.set(-spread, 0.05, 0.06);
    pose.footR.set(spread, 0.05, -0.04);
    var handY = 0.82 - (crouch || 0) * 0.22;
    pose.handL.set(-0.13, handY, 0.3);
    pose.handR.set(0.13, handY, 0.3);
    return pose;
  }

  /* ---------------- stumps, ball, markers ---------------- */
  function buildStumps() {
    var group = new THREE.Group();
    var stumpMat = pbrMaterial({ color: 0xf2c14e, roughness: 0.42, envMapIntensity: 0.8, emissive: 0x442a00, emissiveIntensity: 0.35 }, PBR.willow, 0.3);
    var bandMat = stdMat(0xc0392b, 0.6);
    var stumpGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.71, 10);
    var stumps = [];
    [-0.108, 0, 0.108].forEach(function (x) {
      var stump = new THREE.Mesh(stumpGeo, stumpMat);
      stump.position.set(x, 0.355, 0);
      stump.castShadow = true;
      group.add(stump);
      stumps.push(stump);
      var band = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.07, 10), bandMat);
      band.position.set(x, 0.58, 0);
      group.add(band);
    });
    var bails = [];
    [-0.054, 0.054].forEach(function (x) {
      var bailMat = new THREE.MeshStandardMaterial({
        color: 0xf7ead0, roughness: 0.4,
        emissive: 0xff2233, emissiveIntensity: 0.25 });
      bailMats.push(bailMat);
      var bail = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 8), bailMat);
      bail.rotation.z = Math.PI / 2;
      bail.position.set(x, 0.725, 0);
      bail.castShadow = true;
      group.add(bail);
      bails.push({ mesh: bail, home: bail.position.clone(), vel: V3(), spin: 0, flying: false });
    });
    scene.add(group);
    return { group: group, stumps: stumps, bails: bails };
  }
  var stumpsFar = buildStumps();   // striker's end
  stumpsFar.group.position.set(0, 0, -10.06);
  var stumpsNear = buildStumps();  // bowler's end
  stumpsNear.group.position.set(0, 0, 10.06);

  var ball = (function buildBall() {
    var group = new THREE.Group();
    var body = new THREE.Mesh(
      new THREE.SphereGeometry(0.054, 24, 18),
      pbrMaterial({ map: ballTex, roughness: 0.34, envMapIntensity: 1.1 }, PBR.leather, 0.5)
    );
    body.castShadow = true;
    group.add(body);
    var seamMat = pbrMaterial({ color: 0xfff4dc, roughness: 0.5, envMapIntensity: 0.7 }, PBR.fabric, 0.3);
    [0, Math.PI / 2].forEach(function (rot) {
      var seam = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0038, 6, 36), seamMat);
      seam.rotation.y = rot;
      group.add(seam);
    });
    scene.add(group);
    return group;
  })();
  // Soft contact shadow blob: tracks the ball on the turf, shrinking
  // and fading with height (accurate enough to judge a catch/drop).
  var ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 24),
    new THREE.MeshBasicMaterial({ color: 0x06280f, transparent: true, opacity: 0.4, depthWrite: false })
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.035;
  scene.add(ballShadow);
  // Ball trail (fading line of recent positions, preallocated ring).
  var TRAIL_N = 26;
  var trailPositions = new Float32Array(TRAIL_N * 3);
  var trailColors = new Float32Array(TRAIL_N * 3);
  for (var tc = 0; tc < TRAIL_N; tc++) {
    var tf = tc / (TRAIL_N - 1);
    trailColors[tc * 3] = 0.25 + tf * 0.75;
    trailColors[tc * 3 + 1] = 0.08 + tf * 0.3;
    trailColors[tc * 3 + 2] = 0.06 + tf * 0.22;
  }
  var trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
  var trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  var trailRing = new Float32Array(TRAIL_N * 3);
  var trailHead = 0, trailCount = 0;
  function clearTrail() { trailHead = 0; trailCount = 0; trail.visible = false; }
  function updateTrail(pos, active) {
    if (active) {
      trailRing[trailHead * 3] = pos.x;
      trailRing[trailHead * 3 + 1] = pos.y;
      trailRing[trailHead * 3 + 2] = pos.z;
      trailHead = (trailHead + 1) % TRAIL_N;
      if (trailCount < TRAIL_N) trailCount++;
    } else if (trailCount > 0) {
      trailCount--;
    }
    for (var i = 0; i < TRAIL_N; i++) {
      var back = Math.min(i, Math.max(0, trailCount - 1));
      var src = ((trailHead - 1 - back) % TRAIL_N + TRAIL_N) % TRAIL_N;
      var dst = TRAIL_N - 1 - i;
      trailPositions[dst * 3] = trailCount ? trailRing[src * 3] : pos.x;
      trailPositions[dst * 3 + 1] = trailCount ? trailRing[src * 3 + 1] : pos.y;
      trailPositions[dst * 3 + 2] = trailCount ? trailRing[src * 3 + 2] : pos.z;
    }
    trailGeo.attributes.position.needsUpdate = true;
    trail.visible = trailCount > 2;
  }

  // Landing marker + timing ring.
  var landingMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.34, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  landingMarker.rotation.x = -Math.PI / 2;
  landingMarker.position.y = 0.04;
  scene.add(landingMarker);
  var timingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  scene.add(timingRing);
  // Bowler's aim marker (placement ring with crosshair) — shown while
  // the bowler is choosing where to put the ball.
  var aimMarker = new THREE.Group();
  var aimRing = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.42, 36),
    new THREE.MeshBasicMaterial({ color: 0xef476f, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
  );
  aimRing.rotation.x = -Math.PI / 2;
  aimMarker.add(aimRing);
  var aimCrossMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
  [[0.95, 0.07], [0.07, 0.95]].forEach(function (size) {
    var bar = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), aimCrossMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.y = 0.005;
    aimMarker.add(bar);
  });
  var aimDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.09, 20),
    new THREE.MeshBasicMaterial({ color: 0xef476f, transparent: true, opacity: 0.95, depthWrite: false })
  );
  aimDot.rotation.x = -Math.PI / 2;
  aimDot.position.y = 0.01;
  aimMarker.add(aimDot);
  aimMarker.position.y = 0.05;
  aimMarker.visible = false;
  scene.add(aimMarker);
  // Guard indicator under the striker: shows crease position; turns red
  // when he has moved across and exposed the stumps.
  var guardMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.44, 32),
    new THREE.MeshBasicMaterial({ color: 0x7ec8e3, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })
  );
  guardMarker.rotation.x = -Math.PI / 2;
  guardMarker.position.set(0.58, 0.045, -9.15);
  scene.add(guardMarker);
  // Highlight ring under the player-controlled fielder (v4 fielding).
  var fieldingRing = new THREE.Group();
  var fieldingRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.68, 40),
    new THREE.MeshBasicMaterial({ color: 0x2ee66b, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
  );
  fieldingRingMesh.rotation.x = -Math.PI / 2;
  fieldingRing.add(fieldingRingMesh);
  var fieldingBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.3, 2.6, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x2ee66b, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    })
  );
  fieldingBeam.position.y = 1.3;
  fieldingRing.add(fieldingBeam);
  fieldingRing.position.y = 0.05;
  fieldingRing.visible = false;
  scene.add(fieldingRing);

  /* ---------------- cast & field positions ---------------- */
  var POS = {
    striker: V3(0.58, 0, -9.15),
    nonStriker: V3(1.75, 0, 8.55),
    keeper: V3(0.3, 0, -12.7),
    slip: V3(-2.4, 0, -12.3),
    bowlerMark: V3(-0.45, 0, 17.6),
    bowlerCrease: V3(-0.38, 0, 10.35),
    umpire: V3(1.7, 0, 12.9)
  };
  // Field presets — mirror GCC.FIELD_PRESETS in state.js (test-checked).
  // [slip, then 7 fielders]; keeper stays behind the stumps.
  var FIELD_PRESETS = {
    'attacking': [[-2.3,-12.4],[-8.5,-11],[-17,-7],[-15,1],[-8,13],[8,13],[16,0],[4.5,-7.5]],
    'balanced': [[-2.4,-12.3],[-23,-8],[-19,1],[-9,15],[9,15],[19,1],[23,-8],[14,-21]],
    'defensive': [[-20,-30],[-40,-12],[-38,10],[-14,42],[14,42],[38,10],[40,-12],[20,-32]],
    'spin-trap': [[-2.2,-12.2],[2.6,-12.2],[-4.2,-6.2],[4.2,-6.8],[-16,0],[-8,14],[8,14],[17,0]],
    'pace-bounce': [[-2.4,-12.6],[-10,-11.5],[-22,-28],[-18,1],[-9,15],[9,15],[38,-10],[22,-30]],
    'death': [[-24,-30],[-42,-8],[-36,16],[-11,46],[11,46],[36,16],[40,-10],[18,-34]]
  };
  var FIELDER_HOMES = FIELD_PRESETS.balanced.slice(1).map(function (xz, i) {
    return { name: 'fielder' + i, pos: V3(xz[0], 0, xz[1]) };
  });
  var currentFieldId = 'balanced';
  function applyFieldPreset(id) {
    var positions = FIELD_PRESETS[id] || FIELD_PRESETS.balanced;
    currentFieldId = FIELD_PRESETS[id] ? id : 'balanced';
    slip.home.set(positions[0][0], 0, positions[0][1]);
    facePitch(slip);
    fielders.forEach(function (fielder, i) {
      var xz = positions[i + 1];
      fielder.home.set(xz[0], 0, xz[1]);
      facePitch(fielder);
    });
  }
  function facePitch(player) {
    player.homeRotY = Math.atan2(-player.home.x, -player.home.z);
    player.root.rotation.y = player.homeRotY;
  }
  function makeCastMember(opts, home, rotY) {
    var player = buildPlayer(opts);
    player.home.copy(home);
    player.root.position.copy(home);
    player.homeRotY = rotY || 0;
    player.root.rotation.y = player.homeRotY;
    player.pose = blankPose();
    player.targetPose = blankPose();
    return player;
  }
  var bowler = makeCastMember({ role: 'bowler', skin: SKIN_TONES[0], number: 7 }, POS.bowlerMark, Math.PI);
  var striker = makeCastMember({ role: 'striker', skin: SKIN_TONES[1], helmet: true, pads: true, gloves: true, bat: true, number: 18 }, POS.striker, 0);
  var nonStriker = makeCastMember({ role: 'nonStriker', skin: SKIN_TONES[3], helmet: true, pads: true, gloves: true, bat: true, number: 45 }, POS.nonStriker, Math.PI);
  var keeper = makeCastMember({ role: 'keeper', skin: SKIN_TONES[2], helmet: true, pads: true, gloves: true, number: 1 }, POS.keeper, 0);
  var slip = makeCastMember({ role: 'slip', skin: SKIN_TONES[4], cap: true, number: 10 }, POS.slip, 0);
  var umpire = makeCastMember({ role: 'umpire', skin: SKIN_TONES[5], cap: true }, POS.umpire, Math.PI);
  umpire.setTeam({ primary: '#e9edf2', dark: '#333a45', trim: '#ffb703' });
  var fielders = FIELDER_HOMES.map(function (f, i) {
    var player = makeCastMember(
      { role: f.name, skin: SKIN_TONES[i % SKIN_TONES.length], cap: true, number: 3 + i * 4 },
      f.pos, 0);
    facePitch(player);
    return player;
  });
  var cast = [bowler, striker, nonStriker, keeper, slip, umpire].concat(fielders);

  var appliedBatCode = '', appliedBowlCode = '';
  function applyTeams(state) {
    var bat = state.battingTeam, bowl = state.bowlingTeam;
    if (bat && bat.code !== appliedBatCode) {
      appliedBatCode = bat.code;
      striker.setTeam(bat); nonStriker.setTeam(bat);
    }
    if (bowl && bowl.code !== appliedBowlCode) {
      appliedBowlCode = bowl.code;
      bowler.setTeam(bowl); keeper.setTeam(bowl); slip.setTeam(bowl);
      fielders.forEach(function (f) { f.setTeam(bowl); });
    }
  }

  /* ---------------- player identity (v5, defensive) ----------------
     Optional state.players / battingPlayers / bowlingPlayers plus
     strikerIdx / nonStrikerIdx / bowlerIdx (or striker/bowler player
     objects, strikerHandedness) vary skin tone, height, build, jersey
     number and handedness deterministically by index. Generic only:
     no real players. Absent data restores the cast defaults. */
  var strikerHandedness = 'right', nonStrikerHandedness = 'right';
  function handednessOf(player, fallback) {
    var raw = player && (player.handedness || player.hand || player.battingHand ||
      player.batHand || player.style);
    if (raw == null) raw = fallback;
    if (raw == null) return null;
    var id = String(raw).toLowerCase();
    if (id === 'left' || id === 'l' || id === 'lhb' || id.indexOf('left') >= 0) return 'left';
    if (id === 'right' || id === 'r' || id === 'rhb' || id.indexOf('right') >= 0) return 'right';
    return null;
  }
  function playerListFor(state, batting) {
    var list = batting
      ? (state.battingPlayers || state.players)
      : (state.bowlingPlayers || state.players);
    if (!Array.isArray(list) || !list.length) return null;
    if (Array.isArray(list[0])) { // per-team lists
      var teamIdx = typeof state.batting === 'number' ? state.batting : 0;
      return list[batting ? teamIdx : 1 - teamIdx] || list[0];
    }
    return list;
  }
  function identityFor(state, role) {
    var idx = role === 'striker'
        ? (state.strikerIdx != null ? state.strikerIdx : state.strikerIndex)
      : role === 'nonStriker'
        ? (state.nonStrikerIdx != null ? state.nonStrikerIdx : state.nonStrikerIndex)
      : (state.bowlerIdx != null ? state.bowlerIdx : state.bowlerIndex);
    if (role === 'nonStriker' && idx == null && state.strikerIdx != null) {
      idx = state.strikerIdx + 1;
    }
    var direct = role === 'striker' ? (state.strikerPlayer || state.striker)
      : role === 'nonStriker' ? state.nonStrikerPlayer
      : (state.bowlerPlayer || state.bowler);
    var list = playerListFor(state, role !== 'bowler');
    var player = (direct && typeof direct === 'object') ? direct
      : (list && typeof idx === 'number') ? list[((idx % list.length) + list.length) % list.length]
      : null;
    var handFallback = role === 'striker'
      ? (state.strikerHandedness || state.batsmanHand || state.handedness)
      : role === 'nonStriker' ? state.nonStrikerHandedness : null;
    if (!player && typeof idx !== 'number' && handFallback == null) return null;
    var seed = typeof idx === 'number' ? Math.abs(Math.round(idx)) : 0;
    if (player && player.name) { // stable per generic player, not just slot
      var nameStr = String(player.name);
      for (var ni = 0; ni < nameStr.length; ni++) seed += nameStr.charCodeAt(ni) * (ni + 3);
    }
    var skin = player && (player.skinTone != null ? player.skinTone : player.skin);
    if (typeof skin === 'number' && skin >= 0 && skin < SKIN_TONES.length) {
      skin = SKIN_TONES[Math.round(skin)];
    }
    if (skin == null) skin = SKIN_TONES[seed % SKIN_TONES.length];
    var height = player && typeof player.height === 'number' ? player.height : null;
    height = height == null ? 0.96 + ((seed * 37) % 10) / 100
      : height > 1.3 ? clamp(height / 1.78, 0.9, 1.1) : clamp(height, 0.9, 1.1);
    var build = player && player.build;
    build = typeof build === 'number' ? clamp(build > 1.3 ? build / 80 : build, 0.88, 1.14)
      : build === 'slim' ? 0.92 : build === 'broad' || build === 'stocky' ? 1.1
      : build === 'athletic' ? 1.03
      : 0.94 + ((seed * 53) % 13) / 100;
    var number = player
      ? (player.number != null ? player.number
        : player.jerseyNumber != null ? player.jerseyNumber
        : player.jersey != null ? player.jersey
        : typeof idx === 'number' ? idx + 1 : null)
      : null;
    return {
      index: typeof idx === 'number' ? idx : null,
      skin: skin, height: height, build: build,
      handedness: handednessOf(player, handFallback) || 'right',
      number: number != null ? number : null
    };
  }
  function applyIdentity(player, ident) {
    var next = ident || {
      index: null, skin: player.baseSkin, height: 1, build: 1,
      handedness: 'right', number: player.baseNumber
    };
    var key = [next.index, next.skin, next.height.toFixed(3),
      next.build.toFixed(3), next.handedness, next.number].join('|');
    if (player._identityKey === key) return next;
    player._identityKey = key;
    player.identity = next;
    if (typeof next.skin === 'number') player.mats.skin.color.setHex(next.skin);
    else player.mats.skin.color.set(next.skin);
    player.root.scale.set(next.build, next.height, next.build);
    if (next.number != null) player.setNumber(next.number);
    return next;
  }
  function applyIdentities(state) {
    var sIdent = applyIdentity(strikerObj, identityFor(state, 'striker'));
    var nIdent = applyIdentity(nonStrikerObj, identityFor(state, 'nonStriker'));
    applyIdentity(bowler, identityFor(state, 'bowler'));
    strikerHandedness = sIdent.handedness;
    nonStrikerHandedness = nIdent.handedness;
  }
  function strikerBaseX(state) {
    return (strikerHandedness === 'left' ? -POS.striker.x : POS.striker.x) +
      (state.creaseX || 0);
  }
  // Mirror a generated pose for a left-hand batsman (swap + negate X).
  function mirrorPoseX(pose) {
    var swap = function (a, b) {
      var tx = a.x, ty = a.y, tz = a.z;
      a.set(-b.x, b.y, b.z); b.set(-tx, ty, tz);
    };
    swap(pose.handL, pose.handR);
    swap(pose.footL, pose.footR);
    pose.batPos.x = -pose.batPos.x;
    pose.twist = -pose.twist;
    pose.headYaw = -pose.headYaw;
    pose.batRotZ = -pose.batRotZ;
    pose.batRotY = -pose.batRotY;
    return pose;
  }

  /* ---------------- delivery & outcome geometry ----------------
     V5 variations: delivery may carry variation/variationId (or
     profile.variation) + power 0..1; otherwise mapped from id/type/
     length/slower. World X: - = off side, + = leg side (right-hand
     striker). Inswing/off-spin/googly/off-cutter move toward +X,
     outswing/leg-spin/leg-cutter toward -X. Swing shifts bounce +
     contact, spin/cutters turn/seam after the bounce to a shifted
     contact (the swing pose aims at pts.contact, so bat meets ball).
     Slower/power warp progress inside the SAME deliveryMs from the
     state profile, so contact timing is unchanged: slower lags
     mid-flight and loops, high power is ahead mid-flight. */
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
      'in-swing': 'inswing', 'out-swing': 'outswing', 'swing-in': 'inswing',
      'swing-out': 'outswing', 'offcutter': 'off-cutter', 'legcutter': 'leg-cutter',
      'cutter-off': 'off-cutter', 'cutter-leg': 'leg-cutter',
      'slower-ball': 'slower', 'change-up': 'slower', 'changeup': 'slower',
      'offbreak': 'off-spin', 'off-break': 'off-spin', 'offie': 'off-spin',
      'legbreak': 'leg-spin', 'leg-break': 'leg-spin', 'leggie': 'leg-spin',
      'wrong-un': 'googly', 'wrongun': 'googly', 'spin': 'off-spin',
      'fast': 'stock', 'pace': 'stock', 'seam': 'stock', 'stock-ball': 'stock',
      'stock-seam': 'stock'
    };
    if (alias[id]) return alias[id];
    return VARIATION_LABELS[id] ? id : null;
  }
  function variationOf(delivery) {
    var d = delivery || {};
    var profile = d.profile || d.deliveryProfile || {};
    var id = normalizeVariationId(d.variation) ||
      normalizeVariationId(d.variationId) ||
      normalizeVariationId(profile.variation) ||
      normalizeVariationId(profile.variationId) ||
      normalizeVariationId(d.spinType) ||
      normalizeVariationId(d.id) ||
      normalizeVariationId(profile.id) ||
      normalizeVariationId(d.type);
    if (!id) {
      id = d.slower ? 'slower'
        : d.length === 'yorker' ? 'yorker'
        : d.length === 'short' ? 'bouncer' : 'stock';
    }
    if (d.slower && id === 'stock') id = 'slower';
    var power = typeof d.power === 'number' ? d.power
      : typeof d.variationPower === 'number' ? d.variationPower
      : typeof profile.power === 'number' ? profile.power
      : id === 'slower' ? 0.35
      : id === 'off-spin' || id === 'leg-spin' || id === 'googly' ? 0.55
      : id === 'yorker' || id === 'bouncer' ? 0.8 : 0.7;
    power = clamp(power, 0, 1);
    return {
      id: id, power: power, label: VARIATION_LABELS[id],
      swing: id === 'inswing' ? 1 : id === 'outswing' ? -1 : 0,
      spin: id === 'off-spin' || id === 'googly' ? 1 : id === 'leg-spin' ? -1 : 0,
      seam: id === 'off-cutter' ? 1 : id === 'leg-cutter' ? -1 : 0,
      slower: id === 'slower' || !!d.slower
    };
  }
  var deliveryCache = { key: '', pts: null };
  function deliveryPoints(delivery) {
    var d = delivery || { line: 0, length: 'good', type: 'fast' };
    var info = variationOf(d);
    // Cached: called several times per frame; callers only read it.
    var cacheKey = [d.aimX, d.aimY, d.line, d.length, d.type,
      info.id, Math.round(info.power * 100), d.slower ? 1 : 0].join('|');
    if (deliveryCache.pts && deliveryCache.key === cacheKey) return deliveryCache.pts;
    var aimX = typeof d.aimX === 'number' ? d.aimX : (d.line || 0) * 0.27;
    var aimY = typeof d.aimY === 'number' ? d.aimY
      : d.length === 'yorker' ? 0.05 : d.length === 'full' ? 0.27
      : d.length === 'short' ? 0.84 : 0.52;
    if (info.id === 'yorker') aimY = Math.min(aimY, 0.06); // full, at the toes
    if (info.id === 'bouncer') aimY = Math.max(aimY, 0.82); // dug in short
    var bounceZ = lerp(-8.85, -1.9, clamp(aimY, 0, 1));
    var contactY = info.id === 'bouncer' ? 1.55
      : info.id === 'yorker' ? 0.15
      : aimY < 0.14 ? 0.16
      : aimY < 0.38 ? 0.42
      : aimY < 0.68 ? (info.spin ? 0.72 : 0.78)
      : 1.22;
    var swingShift = info.swing * (0.16 + info.power * 0.26);
    var turnShift = info.spin * (0.2 + info.power * 0.3) +
      info.seam * (0.1 + info.power * 0.16);
    deliveryCache.key = cacheKey;
    deliveryCache.pts = {
      release: V3(-0.38, 2.14, 9.3),
      bounce: V3(aimX + swingShift, 0.055, bounceZ),
      contact: V3(aimX * 1.04 + swingShift + turnShift, contactY, -9.02),
      bounceT: clamp(0.88 - aimY * 0.36, 0.5, 0.9),
      aimX: aimX, aimY: aimY, variation: info.id, power: info.power
    };
    return deliveryCache.pts;
  }
  function isWicketOutcome(out) {
    return !!(out && (out.wicket || out.dismissal === 'runout' ||
      out.dismissal === 'bowled' || out.dismissal === 'caught' || out.dismissal === 'lbw'));
  }
  var ballPos = V3(-0.4, 1, 17);
  var ballPrev = ballPos.clone();
  function deliveryBallAt(delivery, pts, t, out) {
    var info = variationOf(delivery);
    // Progress warp: same start/contact instants, different mid-flight.
    var warp = (info.power - 0.65) * 0.07;
    if (info.slower) warp -= 0.12;
    if (info.spin) warp -= 0.025;
    var tt = clamp(t + Math.sin(clamp(t, 0, 1) * Math.PI) * warp, 0, 1);
    if (tt < pts.bounceT) {
      var u = tt / pts.bounceT;
      out.lerpVectors(pts.release, pts.bounce, u);
      // Gravity arc; slower loops, spin dips flatter, yorker skids low.
      var arc = info.slower ? 0.52 : info.spin ? 0.08
        : info.id === 'yorker' ? 0.1 : 0.22;
      out.y += Math.sin(u * Math.PI) * arc - u * u * 0.1;
      // Late curve: path bulges away from the movement direction,
      // then swings/drifts back across to the shifted bounce point.
      out.x -= info.swing * (0.14 + info.power * 0.16) * Math.sin(u * Math.PI);
      out.x -= info.spin * 0.16 * Math.sin(u * Math.PI); // drift
      out.x -= info.seam * 0.06 * Math.sin(u * Math.PI);
    } else {
      var v = (tt - pts.bounceT) / (1 - pts.bounceT);
      out.lerpVectors(pts.bounce, pts.contact, v);
      var rise = info.id === 'bouncer' ? 0.38
        : info.id === 'yorker' ? 0.02
        : info.spin ? 0.17 : info.slower ? 0.18 : 0.1;
      out.y += Math.sin(v * Math.PI) * rise * (0.7 + info.power * 0.5);
      // Turn/seam reads as a late deviation toward the shifted contact.
      out.x -= (info.spin * 0.2 + info.seam * 0.1) * Math.sin(v * Math.PI);
      if (info.seam) out.x += Math.sin(v * Math.PI * 3) * 0.02; // seam wobble
    }
    return out;
  }
  function sampleDelivery(delivery, t) {
    var pts = deliveryPoints(delivery);
    var pos = deliveryBallAt(delivery, pts, t, V3());
    return { x: pos.x, y: pos.y, z: pos.z, bounceT: pts.bounceT,
      bounce: { x: pts.bounce.x, y: pts.bounce.y, z: pts.bounce.z },
      contact: { x: pts.contact.x, y: pts.contact.y, z: pts.contact.z } };
  }

  /* Outcome plan: where the ball goes, who chases it, whether the
     batsmen run. Computed once when the outcome phase begins so the
     animation always matches the scored result. */
  var outcomePlan = null;
  var SHOT_SECTORS = {
    'straight-drive': 0, 'cover-drive': -38, 'square-drive': -78, 'on-drive': 34,
    'flick': 72, 'sweep': 112, 'reverse-sweep': -118, 'dig-out': 4,
    'cut': -86, 'back-punch': -34, 'pull': 78, 'hook': 52,
    'fine-glance': 142, 'late-cut': -138, 'straight-punch': 2, 'back-sweep': -112,
    'defend': 8, 'leave': 180
  };
  function sectorTarget(sector, distance, y) {
    var rad = sector * Math.PI / 180;
    return V3(Math.sin(rad) * distance, y, -9.15 + Math.cos(rad) * distance);
  }
  function nearestFielderTo(point, includeSlip) {
    var pool = includeSlip ? [slip].concat(fielders) : fielders;
    var best = null, bestD = 1e9;
    pool.forEach(function (f) {
      var d = Math.hypot(f.home.x - point.x, f.home.z - point.z);
      if (d < bestD) { bestD = d; best = f; }
    });
    return best;
  }
  function planOutcome(state) {
    var out = state.outcome || {};
    var dir = state.shotDirection;
    var pts = deliveryPoints(state.delivery);
    var sector = typeof out.sector === 'number' ? out.sector
      : typeof state.sector === 'number' ? state.sector
      : SHOT_SECTORS[state.shotId] != null ? SHOT_SECTORS[state.shotId]
      : dir === 'leg' ? 72 : dir === 'off' ? -52 : 0;
    var plan = {
      from: pts.contact.clone(), target: V3(0, 0.9, -12.4), arc: 1.2,
      kind: 'keeper', chaser: null, runBetween: false, catchAt: null, sector: sector,
      throwTarget: null, runoutEnd: null, interactive: !!state.interactive, pickedUp: false
    };
    if (out.dismissal === 'runout') {
      // Ball goes to a fielder, who throws at the end the batsman is
      // running to on the attempted leg (runs = completed crossings).
      plan.kind = 'runout';
      plan.runBetween = true;
      plan.target = sectorTarget(sector, 29, 0.1);
      plan.chaser = nearestFielderTo(plan.target, false);
      plan.arc = state.shotLoft ? 4.2 : 1.5;
      var attemptedLeg = Math.max(0, out.runs || 0);
      plan.runoutEnd = attemptedLeg % 2 === 0 ? 'bowler' : 'striker';
      plan.throwTarget = plan.runoutEnd === 'striker'
        ? V3(0, 0.55, -10.06) : V3(0, 0.55, 10.06);
    } else if (state.interactive && !(out.runs >= 4) && !isWicketOutcome(out)) {
      // Decision window: ball rolls out to a fielder and holds there
      // while the batsmen hesitate; final outcome replans afterwards.
      plan.kind = 'runs';
      plan.runBetween = true;
      plan.target = sectorTarget(sector, 30, 0.1);
      plan.chaser = nearestFielderTo(plan.target, false);
      plan.arc = state.shotLoft ? 4.2 : 1.5;
    } else if (out.wicket && out.dismissal === 'bowled') {
      plan.kind = 'bowled';
      plan.target.set(0, 0.42, -10.06); plan.arc = 0.05;
    } else if (out.wicket && out.dismissal === 'lbw') {
      plan.kind = 'lbw';
      plan.target.set(0.48, 0.5, -9.0); plan.arc = 0.05;
    } else if (out.wicket && out.dismissal === 'caught') {
      plan.kind = 'caught';
      var catchPoint = sectorTarget(sector, state.shotLoft ? 36 : 19, 1.95);
      var catcher = nearestFielderTo(catchPoint, true);
      plan.chaser = catcher;
      plan.target.copy(catcher.home); plan.target.y = 1.95;
      plan.catchAt = plan.target.clone();
      plan.arc = state.shotLoft ? 11 : 6.5;
    } else if (out.runs === 6) {
      plan.kind = 'six';
      plan.target = sectorTarget(sector, 63, 7.5);
      plan.arc = 15;
    } else if (out.runs === 4) {
      plan.kind = 'four';
      plan.target = sectorTarget(sector, 61, 0.1);
      plan.arc = state.shotLoft ? 5.5 : 1.1;
      plan.chaser = nearestFielderTo(plan.target, false);
    } else if (out.extra === 'wide' || dir === 'leave' || !dir) {
      plan.kind = 'keeper';
      plan.target.set(pts.aimX * 1.7, 0.95, -12.35);
      plan.arc = 0.15;
    } else if (out.runs >= 1 && dir && dir !== 'defend') {
      plan.kind = 'runs';
      plan.runBetween = true;
      plan.target = sectorTarget(sector, 31, 0.1);
      plan.chaser = nearestFielderTo(plan.target, false);
      plan.arc = state.shotLoft ? 4.5 : 1.6;
    } else if (dir === 'defend') {
      plan.kind = 'defend';
      plan.target.set(1.6, 0.08, -6.4);
      plan.arc = 0.25;
      plan.runBetween = out.runs === 1;
      plan.chaser = nearestFielderTo(plan.target, false);
    } else {
      plan.kind = 'dot';
      plan.target = sectorTarget(sector, 14, 0.1);
      plan.arc = 0.8;
      plan.chaser = nearestFielderTo(plan.target, false);
    }
    return plan;
  }
  var returnFrom = V3(), returnTo = V3(0.3, 1, -12.4);
  function outcomeBallAt(state, t, out) {
    // t: 0..1 across the outcome window.
    var plan = outcomePlan;
    if (!plan) { out.copy(ballPos); return out; }
    if (state.interactive && plan.kind === 'runs') t = Math.min(t, 0.6); // hold with the fielder
    var flightEnd = plan.kind === 'six' ? 0.62 : plan.kind === 'caught' ? 0.58
      : plan.kind === 'runout' ? 0.42
      : plan.kind === 'bowled' || plan.kind === 'lbw' || plan.kind === 'keeper' ? 0.3
      : 0.52;
    if (t < flightEnd) {
      var u = t / flightEnd;
      var e = plan.kind === 'four' || plan.kind === 'runs' ? easeOut(u) : u;
      out.lerpVectors(plan.from, plan.target, e);
      out.y += Math.sin(u * Math.PI) * plan.arc * (plan.kind === 'six' ? 0.62 : 1);
      if ((plan.kind === 'four' || plan.kind === 'runs') && u > 0.55) {
        // Bounce and roll: height collapses to the turf after pitching.
        out.y = Math.max(0.055, out.y * Math.pow(1 - (u - 0.55) / 0.45, 1.6));
      }
      return out;
    }
    var v = (t - flightEnd) / (1 - flightEnd);
    if (plan.kind === 'runout') {
      // Pickup (hold), flat throw at the stumps, deflection away.
      if (t < 0.52) {
        out.copy(plan.target); out.y = 0.35 + (t - flightEnd) * 4; // scooped up
      } else if (t < 0.72) {
        var tw = (t - 0.52) / 0.2;
        out.lerpVectors(plan.target, plan.throwTarget, easeOut(tw));
        out.y = lerp(0.75, plan.throwTarget.y, tw) + Math.sin(tw * Math.PI) * 1.1;
      } else {
        var dw = clamp((t - 0.72) / 0.28, 0, 1);
        returnFrom.copy(plan.throwTarget);
        returnTo.set(plan.throwTarget.x + 1.6, 0.5, plan.throwTarget.z + (plan.runoutEnd === 'striker' ? -2.2 : 2.2));
        out.lerpVectors(returnFrom, returnTo, easeOut(dw));
        out.y = Math.max(0.055, plan.throwTarget.y + Math.sin(dw * Math.PI) * 0.7 - dw * 0.55);
      }
    } else if (plan.kind === 'bowled') {
      // Deflects off the stumps toward the keeper.
      returnFrom.set(0, 0.42, -10.06);
      returnTo.set(0.3, 1, -12.4);
      out.lerpVectors(returnFrom, returnTo, easeOut(v));
      out.y += Math.sin(v * Math.PI) * 0.5;
    } else if (plan.kind === 'lbw' || plan.kind === 'defend') {
      out.copy(plan.target);
      out.y = Math.max(0.055, plan.target.y * (1 - v * 2.2));
      if (v > 0.55 && plan.kind === 'defend') {
        var w = (v - 0.55) / 0.45;
        returnTo.set(0.3, 1, -12.4);
        out.lerpVectors(plan.target, returnTo, easeOut(w));
        out.y += Math.sin(w * Math.PI) * 1.6;
      }
    } else if ((plan.kind === 'runs' || plan.kind === 'dot') && v > 0.42) {
      // Fielder picks up and throws back to the keeper.
      var w2 = (v - 0.42) / 0.58;
      returnTo.set(0.3, 1, -12.4);
      out.lerpVectors(plan.target, returnTo, easeOut(w2));
      out.y = 0.4 + Math.sin(w2 * Math.PI) * 2.4;
    } else {
      out.copy(plan.target);
      if (plan.kind === 'six') out.y = Math.max(1.2, plan.target.y - v * 7);
      if (plan.kind === 'four') out.y = 0.08;
    }
    return out;
  }

  /* ---------------- choreography ---------------- */
  var strikerObj = striker, nonStrikerObj = nonStriker;
  var lastPhase = '', lastMatchKey = '', shake = 0, prevNow = 0, lastOutcomeSeq = -1;
  var outcomeHandled = false, swapPending = false;
  var cameraMode = 'broadcast';
  var camPos = V3(1.9, 5.0, 23), camTarget = V3(0.15, 1.05, -7.2), camFov = 38;
  /* v4 state: replay / interactive / fielding / manual running.
     viewState is a reused shallow copy of the controller state with
     a virtual timeline during replay, so every existing pose system
     re-animates in slow motion without wall-clock outcome timing. */
  var viewState = {};
  var replayInfo = { active: false, progress: 0, angle: 'side-on', virtualPhase: '', kind: null, blend: 0 };
  var replayCutPending = false, lastReplayKey = '';
  var interactiveActive = false;
  var controlledFielder = null, diveStart = -1e12, diveDirX = 0, diveDirZ = 1,
    diveQuality = 0.5, diveCount = 0, fieldingQuality = 0.5;
  var runState = { mode: 'none', frac: 0, total: 0, facing: 0 };
  /* V5 celebrations: derived from the existing outcome triggers
     (boundary -> batsman raises bat, wicket -> bowler/fielders,
     win flags -> whole side + crowd), plus an optional manual
     triggerCelebration(kind) for result screens. Interactive
     windows suppress it until the outcome resolves; replays
     re-celebrate on their virtual timeline. */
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
    var normalized = normalizeCelebrationKind(kind);
    manualCelebration.kind = normalized;
    manualCelebration.side = opts.side === 'bowling' ? 'bowling' : 'batting';
    manualCelebration.startedAt = null; // anchored on the next draw
    manualCelebration.durationMs = opts.durationMs || 3600;
    if (!normalized) {
      currentCelebration.kind = null;
      currentCelebration.side = null;
      currentCelebration.intensity = 0;
      currentCelebration.excitement = 0;
    }
    return getCelebration();
  }
  function getCelebration() {
    return {
      kind: currentCelebration.kind, side: currentCelebration.side,
      intensity: currentCelebration.intensity,
      excitement: currentCelebration.excitement
    };
  }
  function winSideOf(state) {
    var out = state.outcome || {};
    if (state.battingWon === true || out.battingWon === true ||
        state.winner === 'batting' || state.winnerSide === 'batting') return 'batting';
    if (state.bowlingWon === true || out.bowlingWon === true ||
        state.winner === 'bowling' || state.winnerSide === 'bowling') return 'bowling';
    return 'batting';
  }
  function celebrationFor(state, elapsed) {
    var kind = null, side = null, intensity = 0;
    var out = state.outcome || {};
    var isWin = state.phase === 'result' || state.phase === 'win' ||
      state.matchWon === true || state.win === true || out.win === true ||
      out.matchWon === true || normalizeCelebrationKind(state.celebration) === 'win' ||
      (state.celebrate === true && state.phase === 'idle') || // result screen
      (state.result && state.result.winner != null);
    if (manualCelebration.kind) {
      if (manualCelebration.startedAt == null) manualCelebration.startedAt = lastNow;
      var manualLeft = manualCelebration.durationMs -
        (lastNow - manualCelebration.startedAt);
      if (manualLeft > 0) {
        kind = manualCelebration.kind;
        side = manualCelebration.side;
        intensity = clamp(manualLeft / 900, 0.35, 1);
      } else manualCelebration.kind = null;
    }
    if (!kind && isWin && !state.interactive) {
      kind = 'win'; side = winSideOf(state); intensity = 1;
    } else if (state.phase === 'outcome' && !state.interactive) {
      var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
      var envelope = smooth(clamp((ot - 0.3) / 0.25, 0, 1)) *
        (ot > 0.88 ? lerp(1, 0.55, (ot - 0.88) / 0.12) : 1);
      if (out.runs >= 4) { kind = 'boundary'; side = 'batting'; intensity = envelope; }
      else if (isWicketOutcome(out)) { kind = 'wicket'; side = 'bowling'; intensity = envelope; }
    }
    currentCelebration.kind = kind;
    currentCelebration.side = side;
    currentCelebration.intensity = intensity;
    currentCelebration.excitement = kind
      ? clamp(0.45 + intensity * 0.55, 0, 1) : 0;
    return currentCelebration;
  }
  var planSignature = '', appliedSwapKey = null, outcomeKey = null;
  var ballVel = V3();
  var lastNow = 0;

  function angleLerp(a, b, k) {
    var d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * k;
  }
  function movePlayer(player, pos, rotY, dt, rate) {
    var k = 1 - Math.exp(-dt * (rate || 6));
    player.root.position.lerp(pos, k);
    player.root.rotation.y = angleLerp(player.root.rotation.y, rotY, k);
  }
  function setPose(player, dt, rate) {
    var k = 1 - Math.exp(-dt * (rate || 16));
    lerpPose(player.pose, player.targetPose, k);
    applyPose(player, player.pose);
  }

  function bowlerPose(state, now, elapsed, pose) {
    var phase = state.phase;
    if (currentCelebration.kind === 'win') {
      idlePose(pose, now, 0.7, 0);
      if (currentCelebration.side === 'bowling') {
        pose.handL.set(-0.4, 2.05, 0.22); pose.handR.set(0.4, 2.05, 0.22);
        pose.hipY += Math.abs(Math.sin(now * 0.012)) * 0.1;
        pose.lean = 0.04;
      } else { // hands on head, beaten
        pose.handL.set(-0.17, 1.62, 0.05); pose.handR.set(0.17, 1.62, 0.05);
        pose.headPitch = 0.45; pose.lean = 0.2;
      }
      return 0;
    }
    if (phase === 'runup') {
      var rt = clamp(elapsed / (state.runupMs || 1150), 0, 1);
      var runPhase = rt * Math.PI * 8.5;
      runPose(pose, runPhase, { stride: 0.72, lift: 0.42, lean: 0.34, holdR: true });
      // Gather + delivery stride in the last fifth.
      var gather = smooth((rt - 0.8) / 0.2);
      pose.hipY += Math.sin(gather * Math.PI) * 0.16 - gather * 0.08;
      pose.lean = lerp(pose.lean, 0.18, gather);
      pose.twist = lerp(pose.twist, -0.55, gather); // side-on at delivery
      // Bowling arm: pump, wind back, whip over the top to release.
      var armT = track(rt, [[0, 0], [0.55, 0.25], [0.8, 0.55], [0.93, 0.85], [1, 1]]);
      pose.handR.set(
        lerp(0.3, 0.12, armT),
        track(armT, [[0, 1.0], [0.4, 0.62], [0.7, 1.55], [0.88, 2.18], [1, 2.05]]),
        track(armT, [[0, 0.15], [0.4, -0.5], [0.7, -0.25], [0.88, 0.18], [1, 0.45]])
      );
      pose.handL.set(-0.34, lerp(1.05, 1.75, gather), lerp(0.1, 0.42, gather)); // front arm up
      if (gather > 0.4) { // braced front leg, back leg drives through
        pose.footL.set(-0.16, 0.05, 0.62);
        pose.footR.set(0.18, 0.3 * gather, -0.55);
      }
      return rt;
    }
    if (phase === 'delivery' || phase === 'outcome') {
      var ft = clamp(elapsed / 900, 0, 1);
      runPose(pose, Math.PI * 8.5 + ft * 5.5, { stride: 0.55 * (1 - ft * 0.5), lift: 0.3, lean: 0.42, holdR: true });
      pose.hipY = lerp(0.9, 0.96, ft);
      pose.twist = lerp(-0.55, 0.35, easeOut(ft));
      // Follow-through: arm sweeps down across the body.
      pose.handR.set(
        lerp(0.12, -0.42, easeOut(ft)),
        track(ft, [[0, 2.05], [0.35, 1.25], [0.7, 0.72], [1, 0.9]]),
        track(ft, [[0, 0.45], [0.5, 0.5], [1, 0.2]])
      );
      pose.handL.set(-0.34, lerp(1.75, 0.95, ft), 0.3);
      var out = state.outcome;
      if (phase === 'outcome' && currentCelebration.kind === 'boundary' &&
          elapsed > 650 && !state.interactive) {
        var deject = smooth((elapsed - 650) / 350);
        pose.handL.set(lerp(pose.handL.x, -0.17, deject), lerp(pose.handL.y, 1.62, deject), 0.05);
        pose.handR.set(lerp(pose.handR.x, 0.17, deject), lerp(pose.handR.y, 1.62, deject), 0.05);
        pose.headPitch = lerp(pose.headPitch, 0.45, deject);
        pose.lean = lerp(pose.lean, 0.18, deject);
      }
      var celebrateAt = out && out.dismissal === 'runout'
        ? (state.outcomeMs || 2400) * 0.74 : 500;
      if (phase === 'outcome' && isWicketOutcome(out) && elapsed > celebrateAt && !state.interactive) {
        // Appeal / celebration: both arms skyward with a little jump.
        var ap = smooth((elapsed - celebrateAt) / 350);
        pose.handL.set(lerp(pose.handL.x, -0.38, ap), lerp(pose.handL.y, 2.05, ap), 0.25);
        pose.handR.set(lerp(pose.handR.x, 0.38, ap), lerp(pose.handR.y, 2.05, ap), 0.25);
        pose.hipY += Math.abs(Math.sin(elapsed * 0.011)) * 0.09 * ap;
        pose.lean = lerp(pose.lean, 0.05, ap);
      }
      return 1;
    }
    // Idle at the mark: bounce the ball, glance at the field.
    idlePose(pose, now, 0.7, 0.08);
    var bounce = Math.abs(Math.sin(now * 0.006));
    pose.handR.set(0.3, 0.78 + bounce * 0.16, 0.22);
    pose.handL.set(-0.28, 0.92, 0.14);
    pose.headYaw = Math.sin(now * 0.0007) * 0.4;
    return 0;
  }

  /* Hands stay glued to the handle: top hand near the top of the grip,
     bottom hand below it, both derived from the bat's own transform. */
  var batAxisTmp = V3();
  function setBatHands(pose) {
    eulerTmp.set(pose.batRotX, pose.batRotY, pose.batRotZ);
    batAxisTmp.set(0, 1, 0).applyEuler(eulerTmp);
    pose.handL.copy(pose.batPos).addScaledVector(batAxisTmp, 0.05);
    pose.handR.copy(pose.batPos).addScaledVector(batAxisTmp, -0.13);
  }
  function strikerStance(pose, now, backlift) {
    // Side-on stance, knees bent, head over the front shoulder, bat
    // tapping behind the back foot, then trigger + high backlift with
    // cocked wrists as the bowler runs in.
    var tap = (Math.sin(now * 0.011) + 1) / 2; // 0..1 rhythmic tap
    pose.hipY = 0.84 - backlift * 0.02 + Math.sin(now * 0.004) * 0.01;
    pose.lean = 0.4 + backlift * 0.05;
    pose.twist = -0.58 - backlift * 0.28;
    pose.headPitch = 0.3;
    pose.headYaw = 0.55; // eyes on the bowler over the front shoulder
    pose.footL.set(-0.23, 0.05, 0.32 + backlift * 0.13); // front foot + trigger
    pose.footR.set(0.28, 0.05, -0.26 - backlift * 0.04); // back foot
    if (backlift < 0.55) {
      // Bat tap: toe kisses the turf behind the back foot.
      var tapAmt = tap * (1 - backlift / 0.55);
      pose.batPos.set(0.3, 0.78 - tapAmt * 0.1, 0.02 - tapAmt * 0.08);
      pose.batRotX = 0.62 - tapAmt * 0.34;
      pose.batRotZ = 0.12;
      pose.batRotY = -0.15;
    } else {
      var lift = (backlift - 0.55) / 0.45;
      pose.batPos.set(
        lerp(0.3, 0.2, lift),
        lerp(0.78, 1.24, lift),
        lerp(0.02, -0.22, lift));
      pose.batRotX = lerp(0.5, -1.55, lift); // blade up behind, wrists cocked
      pose.batRotZ = lerp(0.12, 0.42, lift);
      pose.batRotY = -0.2;
    }
    setBatHands(pose);
    return pose;
  }
  var swingA = blankPose(), swingB = blankPose(), swingC = blankPose();
  // Per-shot contact + follow-through character.
  var SHOT_ANIM = {
    'straight-drive': { rx: 0.25, rz: 0.05, foot: 'front', hip: 0.82, lean: 0.46, twist: -0.3, follow: [0.1, 1.62, 0.3, -2.15, 0.25], followTwist: 0.15 },
    'cover-drive':    { rx: 0.3, rz: 0.95, foot: 'front', hip: 0.8, lean: 0.48, twist: -0.62, follow: [-0.3, 1.55, 0.02, -0.8, 2.25], followTwist: -0.5 },
    'square-drive':   { rx: 0.18, rz: 1.35, foot: 'front', hip: 0.82, lean: 0.4, twist: -0.7, follow: [-0.42, 1.42, -0.12, -0.4, 2.45], followTwist: -0.75 },
    'on-drive':       { rx: 0.28, rz: -0.55, foot: 'front', hip: 0.82, lean: 0.44, twist: -0.1, follow: [0.32, 1.58, 0.18, -1.7, -0.7], followTwist: 0.45 },
    'flick':          { rx: 0.22, rz: -0.95, foot: 'front', hip: 0.84, lean: 0.34, twist: 0.3, follow: [0.36, 1.56, -0.08, -1.1, -2.05], followTwist: 0.8 },
    'sweep':          { rx: 0.4, rz: -1.4, foot: 'sweep', hip: 0.52, lean: 0.52, twist: 0.42, follow: [-0.32, 0.98, 0.08, -0.5, -2.85], followTwist: 0.9 },
    'reverse-sweep':  { rx: 0.42, rz: 1.5, foot: 'sweep', hip: 0.54, lean: 0.5, twist: -0.85, follow: [0.34, 1.0, 0.02, -0.6, 2.85], followTwist: -1.0 },
    'back-sweep':     { rx: 0.4, rz: 1.42, foot: 'sweep', hip: 0.56, lean: 0.48, twist: -0.8, follow: [0.3, 1.02, 0.0, -0.6, 2.8], followTwist: -0.95 },
    'dig-out':        { rx: 0.08, rz: 0.02, foot: 'front', hip: 0.74, lean: 0.56, twist: -0.28, follow: [0.08, 0.72, 0.5, 0.12, 0.05], followTwist: -0.25 },
    'cut':            { rx: -0.2, rz: 1.55, foot: 'back', hip: 0.88, lean: 0.22, twist: -0.78, follow: [-0.12, 1.58, -0.32, -0.5, 2.55], followTwist: -1.05 },
    'late-cut':       { rx: 0.3, rz: 1.42, foot: 'back', hip: 0.86, lean: 0.3, twist: -0.7, follow: [-0.3, 1.2, -0.4, 0.2, 2.3], followTwist: -0.9 },
    'back-punch':     { rx: 0.12, rz: 0.62, foot: 'back', hip: 0.88, lean: 0.34, twist: -0.55, follow: [-0.18, 1.5, 0.14, -1.5, 1.15], followTwist: -0.4 },
    'straight-punch': { rx: 0.14, rz: 0.04, foot: 'back', hip: 0.88, lean: 0.36, twist: -0.35, follow: [0.08, 1.56, 0.3, -2.0, 0.18], followTwist: 0.05 },
    'pull':           { rx: -0.18, rz: -1.6, foot: 'back', hip: 0.9, lean: 0.15, twist: 0.55, follow: [0.12, 1.66, -0.36, -0.6, -2.7], followTwist: 1.0 },
    'hook':           { rx: -0.28, rz: -1.78, foot: 'back', hip: 0.92, lean: 0.1, twist: 0.62, follow: [0.14, 1.72, -0.4, -0.7, -2.85], followTwist: 1.1 },
    'fine-glance':    { rx: 0.32, rz: -1.2, foot: 'back', hip: 0.86, lean: 0.36, twist: 0.25, follow: [0.42, 1.1, -0.3, -0.2, -2.2], followTwist: 0.6 },
    'defend':         { rx: 0.06, rz: 0.02, foot: 'front', hip: 0.78, lean: 0.54, twist: -0.22, follow: [0.08, 0.66, 0.52, 0.08, 0.02], followTwist: -0.2 }
  };
  function strikerSwingPose(state, now, pose) {
    var dir = state.shotDirection;
    var shotId = state.shotId || (state.outcome && state.outcome.shotId) || null;
    var loft = !!state.shotLoft;
    // Swing timeline anchored to ball contact: backlift -> accelerating
    // downswing -> contact exactly as the ball arrives -> follow-through.
    var contactAt = state.swingContactAt || ((state.swingStartedAt || now) + 190);
    var start = contactAt - 310;
    var s = clamp((now - start) / 640, 0, 1);
    var contactS = 310 / 640;
    strikerStance(swingA, now, 1); // full backlift
    copyPose(swingB, swingA);
    copyPose(swingC, swingA);

    if (dir === 'leave' || shotId === 'leave') {
      swingB.batPos.set(0.12, 1.44, 0.08);
      swingB.batRotX = -2.65; swingB.batRotZ = 0.08; swingB.batRotY = 0;
      swingB.footL.set(-0.2, 0.05, 0.08);
      swingB.hipY = 0.92; swingB.lean = 0.14; swingB.twist = -0.3;
      setBatHands(swingB);
      copyPose(swingC, swingB);
    } else {
      var anim = SHOT_ANIM[shotId] ||
        (dir === 'off' ? SHOT_ANIM['cover-drive']
          : dir === 'leg' ? SHOT_ANIM.flick
          : dir === 'defend' ? SHOT_ANIM.defend : SHOT_ANIM['straight-drive']);
      // Contact pose: blade centre passes through the actual ball
      // contact point for this delivery and crease position.
      var pts = deliveryPoints(state.delivery);
      var creaseX = state.creaseX || 0;
      // Mirrored pose space for a left-hander: negate so the bat
      // still meets the ball at its real contact point.
      var contactLocal = V3(
        (strikerHandedness === 'left' ? -1 : 1) *
          (pts.contact.x - strikerBaseX(state)),
        pts.contact.y,
        pts.contact.z - POS.striker.z);
      if (shotId === 'late-cut' || shotId === 'fine-glance') contactLocal.z -= 0.14;
      swingB.batRotX = anim.rx; swingB.batRotZ = anim.rz; swingB.batRotY = -0.08;
      eulerTmp.set(anim.rx, -0.08, anim.rz);
      batAxisTmp.set(0, 1, 0).applyEuler(eulerTmp);
      swingB.batPos.copy(contactLocal).addScaledVector(batAxisTmp, 0.42);
      swingB.hipY = anim.hip; swingB.lean = anim.lean; swingB.twist = anim.twist;
      if (anim.foot === 'front') {
        swingB.footL.set(-0.27 + pts.aimX * 0.22, 0.05, 0.7);
        swingB.footR.set(0.28, 0.06, -0.2);
      } else if (anim.foot === 'back') {
        swingB.footL.set(-0.3, 0.05, 0.16);
        swingB.footR.set(0.36, 0.05, -0.4);
      } else { // sweep: front knee down, back leg stretched
        swingB.footL.set(-0.36, 0.05, 0.44);
        swingB.footR.set(0.34, 0.05, -0.34);
      }
      setBatHands(swingB);
      // Follow-through: full shoulder rotation, bat finishing high
      // (or low and held for defence/dig-out), then hold the pose.
      var f = anim.follow;
      swingC.batPos.set(f[0], f[1] + (loft ? 0.18 : 0), f[2]);
      swingC.batRotX = f[3]; swingC.batRotZ = f[4]; swingC.batRotY = -0.05;
      swingC.hipY = anim.foot === 'sweep' ? 0.64 : 0.9;
      swingC.lean = loft ? Math.max(0.06, anim.lean - 0.22) : Math.max(0.14, anim.lean - 0.14);
      swingC.twist = anim.followTwist;
      swingC.footL.copy(swingB.footL);
      swingC.footR.copy(swingB.footR);
      if (anim.foot === 'front' && shotId !== 'defend' && shotId !== 'dig-out') {
        swingC.footR.set(0.3, 0.1, -0.34); // back heel lifts, weight transferred
      }
      setBatHands(swingC);
    }
    if (s < contactS) {
      var downK = Math.pow(s / contactS, 1.55); // accelerating downswing
      lerpPoseInto(pose, swingA, swingB, downK);
    } else {
      var followK = easeOut((s - contactS) / (1 - contactS));
      lerpPoseInto(pose, swingB, swingC, followK);
    }
    // Head still through contact, then watch the ball away.
    var sector = (state.outcome && typeof state.outcome.sector === 'number')
      ? state.outcome.sector : dir === 'leg' ? 70 : dir === 'off' ? -60 : 0;
    pose.headYaw = s < contactS ? 0.55
      : lerp(0.55, clamp(-sector / 130, -0.75, 0.85), easeOut((s - contactS) / (1 - contactS)));
    pose.headPitch = s < contactS ? 0.34 : lerp(0.34, loft ? -0.14 : 0.16, easeOut((s - contactS) / (1 - contactS)));
    return s;
  }
  function lerpPoseInto(dst, a, b, k) {
    copyPose(dst, a);
    lerpPose(dst, b, k);
  }

  function keeperPose(state, now, elapsed, pose) {
    var phase = state.phase;
    var line = state.delivery ? state.delivery.line : 0;
    if (phase === 'delivery') {
      var t = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
      var rise = smooth(t);
      pose.hipY = lerp(0.6, 0.84, rise);
      pose.lean = lerp(0.58, 0.34, rise);
      pose.twist = line * 0.1;
      pose.headPitch = 0.3; pose.headYaw = line * 0.12;
      pose.footL.set(-0.3, 0.05, 0.1); pose.footR.set(0.3, 0.05, 0.1);
      var gloveY = lerp(0.32, 0.92, rise);
      pose.handL.set(line * 0.16 - 0.09, gloveY, 0.42);
      pose.handR.set(line * 0.16 + 0.09, gloveY, 0.42);
      return;
    }
    if (phase === 'outcome') {
      var out = state.outcome || {};
      var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
      pose.hipY = 0.86; pose.lean = 0.3; pose.twist = 0;
      pose.headPitch = 0.15; pose.headYaw = 0;
      pose.footL.set(-0.26, 0.05, 0.08); pose.footR.set(0.26, 0.05, 0.08);
      var keeperCelebrateAt = out.dismissal === 'runout' ? (state.outcomeMs || 2400) * 0.74 : 450;
      if (out.dismissal === 'runout' && outcomePlan && outcomePlan.runoutEnd === 'striker' && ot > 0.45 && ot <= 0.74) {
        // Up to the stumps, gloves ready to take the throw / break them.
        pose.hipY = 0.8; pose.lean = 0.42;
        pose.handL.set(-0.14, 0.62, 0.52);
        pose.handR.set(0.14, 0.62, 0.52);
        pose.headPitch = 0.25;
      } else if (isWicketOutcome(out) && elapsed > keeperCelebrateAt && !state.interactive) { // appeal
        var ap = smooth((elapsed - keeperCelebrateAt) / 320);
        pose.handL.set(lerp(-0.1, -0.36, ap), lerp(0.95, 2.0, ap), 0.3);
        pose.handR.set(lerp(0.1, 0.36, ap), lerp(0.95, 2.0, ap), 0.3);
        pose.hipY += Math.abs(Math.sin(elapsed * 0.012)) * 0.08 * ap;
      } else if (currentCelebration.kind === 'boundary' && elapsed > 650) {
        pose.handL.set(-0.17, 1.6, 0.08); pose.handR.set(0.17, 1.6, 0.08);
        pose.headPitch = 0.42;
      } else if (Math.abs(line) === 2 && ot < 0.55) { // full-stretch dive
        var dv = Math.sin(clamp(ot / 0.55, 0, 1) * Math.PI);
        pose.hipY = 0.86 - dv * 0.38;
        pose.lean = 0.3 + dv * 0.25;
        pose.handL.set(line * 0.34 - 0.08, 0.95, 0.45);
        pose.handR.set(line * 0.34 + 0.08, 0.95, 0.45);
      } else { // gloves together, ball taken / throw return received
        pose.handL.set(-0.09, 0.98, 0.42);
        pose.handR.set(0.09, 0.98, 0.42);
      }
      return;
    }
    if (currentCelebration.kind === 'win') {
      pose.hipY = 0.9; pose.lean = 0.08; pose.twist = 0;
      pose.headPitch = currentCelebration.side === 'bowling' ? -0.1 : 0.45;
      pose.footL.set(-0.24, 0.05, 0.06); pose.footR.set(0.24, 0.05, 0.06);
      if (currentCelebration.side === 'bowling') {
        pose.handL.set(-0.38, 2.0, 0.25); pose.handR.set(0.38, 2.0, 0.25);
        pose.hipY += Math.abs(Math.sin(now * 0.012)) * 0.08;
      } else {
        pose.handL.set(-0.17, 1.6, 0.08); pose.handR.set(0.17, 1.6, 0.08);
      }
      return;
    }
    // Idle crouch, gloves low, small bounce on the toes.
    var bob = Math.sin(now * 0.005) * 0.02;
    pose.hipY = 0.6 + bob; pose.lean = 0.58; pose.twist = 0;
    pose.headPitch = 0.28; pose.headYaw = Math.sin(now * 0.0009) * 0.2;
    pose.footL.set(-0.32, 0.05, 0.1); pose.footR.set(0.32, 0.05, 0.1);
    pose.handL.set(-0.1, 0.3 + bob, 0.4);
    pose.handR.set(0.1, 0.3 + bob, 0.4);
  }

  function fielderPose(player, state, now, elapsed, pose, seed) {
    var out = state.outcome;
    if (currentCelebration.kind === 'win') {
      idlePose(pose, now, seed, 0);
      if (currentCelebration.side === 'bowling') {
        pose.handL.set(-0.4, 2.0, 0.2); pose.handR.set(0.4, 2.0, 0.2);
        pose.hipY += Math.abs(Math.sin(now * 0.012 + seed * 2)) * 0.1;
      } else { // applaud the winners, heads a little down
        var clap = Math.sin(now * 0.02 + seed * 3) * 0.07;
        pose.handL.set(-0.08 - clap, 1.25, 0.38);
        pose.handR.set(0.08 + clap, 1.25, 0.38);
        pose.headPitch = 0.3;
      }
      return;
    }
    if (state.phase === 'outcome' && out && !state.interactive) {
      var celebrateAt = out.dismissal === 'runout' ? (state.outcomeMs || 2400) * 0.74 : 500;
      if (isWicketOutcome(out) && elapsed > celebrateAt) { // celebrate
        idlePose(pose, now, seed, 0);
        var ap = smooth((elapsed - celebrateAt) / 350);
        pose.handL.set(lerp(-0.13, -0.4, ap), lerp(0.82, 2.0, ap), 0.2);
        pose.handR.set(lerp(0.13, 0.4, ap), lerp(0.82, 2.0, ap), 0.2);
        pose.hipY += Math.abs(Math.sin(now * 0.012 + seed * 2)) * 0.1 * ap;
        return;
      }
      if (out.runs >= 4 && elapsed > 700) { // hands on heads
        idlePose(pose, now, seed, 0.15);
        pose.handL.set(-0.17, 1.62, 0.05);
        pose.handR.set(0.17, 1.62, 0.05);
        pose.headPitch = 0.42;
        return;
      }
    }
    var ready = state.phase === 'runup' || state.phase === 'delivery' ? 0.55 : 0.12;
    idlePose(pose, now, seed, ready);
  }

  function umpirePose(state, elapsed, pose) {
    pose.hipY = 0.93; pose.lean = 0.05; pose.twist = 0;
    pose.headPitch = 0.1; pose.headYaw = 0;
    pose.footL.set(-0.16, 0.05, 0.02); pose.footR.set(0.16, 0.05, 0.02);
    pose.handL.set(-0.26, 0.85, -0.12); // hands behind back
    pose.handR.set(0.26, 0.85, -0.12);
    if (state.phase !== 'outcome' || !state.outcome || state.interactive) return;
    var out = state.outcome;
    // Run-out finger only once the throw has broken the stumps.
    var signalAt = out.dismissal === 'runout' ? (state.outcomeMs || 2400) * 0.74 : 650;
    if (elapsed < signalAt) return;
    var s = smooth((elapsed - signalAt) / 380);
    if (out.dismissal === 'runout' || (isWicketOutcome(out) && out.runs < 4)) { // the finger
      pose.handR.set(lerp(0.26, 0.3, s), lerp(0.85, 2.1, s), 0.18);
      pose.headPitch = 0.02;
    } else if (out.runs === 6) { // both arms up
      pose.handL.set(lerp(-0.26, -0.34, s), lerp(0.85, 2.08, s), 0.1);
      pose.handR.set(lerp(0.26, 0.34, s), lerp(0.85, 2.08, s), 0.1);
    } else if (out.runs === 4) { // wave one arm across the chest
      var wave = Math.sin(elapsed * 0.012) * 0.3;
      pose.handR.set(lerp(0.26, 0.55 + wave, s), lerp(0.85, 1.42, s), 0.3);
    } else if (out.extra === 'wide') { // both arms horizontal
      pose.handL.set(lerp(-0.26, -0.82, s), lerp(0.85, 1.45, s), 0.1);
      pose.handR.set(lerp(0.26, 0.82, s), lerp(0.85, 1.45, s), 0.1);
    } else if (out.extra === 'noball') { // one arm horizontal (free hit follows)
      pose.handR.set(lerp(0.26, 0.82, s), lerp(0.85, 1.45, s), 0.1);
    } else if (out.wicket) { // the finger
      pose.handR.set(lerp(0.26, 0.3, s), lerp(0.85, 2.1, s), 0.18);
      pose.headPitch = 0.02;
    }
  }

  function nonStrikerIdle(pose, now, backingUp) {
    pose.hipY = 0.9; pose.lean = 0.22; pose.twist = 0.3;
    pose.headPitch = 0.2; pose.headYaw = -0.35;
    pose.footL.set(-0.2, 0.05, 0.14); pose.footR.set(0.22, 0.05, -0.1);
    // Leaning on the bat, ready to back up.
    pose.handL.set(0.12, 0.92, 0.34);
    pose.handR.set(0.24, 0.86, 0.32);
    pose.batPos.set(0.18, 0.9, 0.36);
    pose.batRotX = 0.1; pose.batRotZ = 0.06; pose.batRotY = 0;
    if (backingUp > 0) {
      pose.lean = lerp(pose.lean, 0.4, backingUp);
      pose.footL.z += backingUp * 0.3;
    }
    return pose;
  }

  var desiredPos = V3(), desiredPos2 = V3();
  function updateCast(state, now, dt) {
    var phase = state.phase;
    var elapsed = now - (state.phaseStart || now);
    var out = state.outcome;
    var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
    celebrationFor(state, elapsed);

    /* Bowler position: mark -> crease -> follow-through -> walk back. */
    if (phase === 'runup') {
      var rt = clamp(elapsed / (state.runupMs || 1150), 0, 1);
      // Short run-up (bowler already ran in during the release meter):
      // start from the delivery stride instead of teleporting to the mark.
      var runFrom = (state.runupMs || 1150) < 600
        ? tmpA.set(POS.bowlerCrease.x, 0, POS.bowlerCrease.z + 2.4) : POS.bowlerMark;
      desiredPos.lerpVectors(runFrom, POS.bowlerCrease, Math.pow(rt, 1.25));
      desiredPos.y = Math.sin(smooth((rt - 0.8) / 0.2) * Math.PI) * 0.14; // gather jump
      movePlayer(bowler, desiredPos, Math.PI, dt, 30);
    } else if (phase === 'delivery' || phase === 'outcome') {
      var ft = clamp(elapsed / 1600, 0, 1);
      desiredPos.set(POS.bowlerCrease.x, 0, lerp(POS.bowlerCrease.z, 7.4, easeOut(ft)));
      var bowlerFace = Math.PI;
      if (phase === 'outcome' && outcomePlan && outcomePlan.kind === 'runout' &&
          outcomePlan.runoutEnd === 'bowler' && ot > 0.4) {
        // Get back to the stumps to take the throw and break them.
        desiredPos.set(0.55, 0, 10.75);
        bowlerFace = Math.PI;
      } else if (phase === 'outcome' && ot > 0.72 && !isWicketOutcome(out) && !state.interactive) {
        desiredPos.lerp(POS.bowlerMark, smooth((ot - 0.72) / 0.28)); // walk back
      }
      movePlayer(bowler, desiredPos, bowlerFace, dt, phase === 'outcome' && ot > 0.72 ? 2.2 : 14);
    } else {
      movePlayer(bowler, POS.bowlerMark, Math.PI, dt, 3.2);
    }
    bowlerPose(state, now, elapsed, bowler.targetPose);
    setPose(bowler, dt, phase === 'runup' ? 26 : 15);

    /* Batsmen: normal running, interactive hesitation, manual
       extra-run attempts / turn-backs, and run-outs (short of the
       crease when the throw hits). `total` counts crossings from the
       striker's end; frac 0 = striker end, 1 = bowler end. */
    var isRunout = !!(out && out.dismissal === 'runout');
    var running = phase === 'outcome' && outcomePlan && outcomePlan.runBetween && out &&
      (state.interactive || isRunout || (out.runs >= 1 && out.runs <= 3));
    if (running) {
      var runs = clamp(out.runs || 0, 0, 3);
      var rp = clamp((ot - 0.16) / 0.76, 0, 1);
      var total, mode = 'run', hesitate = 0, shortOfCrease = false;
      if (state.interactive) {
        // Ease to mid-pitch and hover, ready to go or get back.
        mode = 'hesitate';
        var hesT = smooth(clamp(elapsed / 1300, 0, 1));
        hesitate = hesT;
        var startTotal = runs; // completed crossings before the window
        var midTotal = Math.floor(startTotal) + 0.5;
        if (midTotal < startTotal) midTotal += 1;
        total = lerp(startTotal, midTotal, hesT) + Math.sin(now * 0.004) * 0.012 * hesT;
      } else if (isRunout) {
        mode = 'runout';
        // Sprint the attempted leg but only reach ~74% of it when the
        // throw breaks the stumps at ot=0.72, then stop / walk off.
        var legP = clamp((ot - 0.14) / 0.58, 0, 1);
        total = runs + easeOut(legP) * 0.74;
        shortOfCrease = ot >= 0.7;
      } else if (state.runAttempt === false) {
        mode = 'turn-back';
        // Completed runs, a hopeful start on the extra, then sent back.
        var doneP = clamp(rp / 0.6, 0, 1);
        var excursion = rp <= 0.6 ? 0 : Math.sin(clamp((rp - 0.6) / 0.4, 0, 1) * Math.PI) * 0.42;
        total = doneP * runs + excursion;
      } else if (state.runAttempt === true) {
        mode = 'extra-run';
        total = clamp((ot - 0.13) / 0.68, 0, 1) * runs; // committed, quicker
      } else {
        total = rp * runs;
      }
      var leg = Math.floor(Math.min(total, 3.9999));
      var legT = total - leg;
      var easedLeg = legT < 0.12 ? smooth(legT / 0.12) * 0.12
        : legT > 0.88 ? 0.88 + smooth((legT - 0.88) / 0.12) * 0.12 : legT;
      var frac = (leg % 2 === 0) ? easedLeg : 1 - easedLeg;
      // Facing: direction of travel on this leg (turn-back flips).
      var facing = (leg % 2 === 0) ? 0 : Math.PI;
      if (mode === 'turn-back' && rp > 0.8) facing = facing === 0 ? Math.PI : 0;
      if (mode === 'run' && rp >= 1) facing = runs % 2 === 1 ? 0 : Math.PI;
      if (mode === 'extra-run' && total >= runs) facing = runs % 2 === 1 ? 0 : Math.PI;
      runState.mode = mode; runState.frac = frac; runState.total = total; runState.facing = facing;
      var runPhase = now * (mode === 'extra-run' || mode === 'runout' ? 0.019 : 0.016);
      desiredPos.set(-0.85, 0, lerp(POS.striker.z, POS.nonStriker.z, frac));
      desiredPos2.set(0.95, 0, lerp(POS.nonStriker.z, POS.striker.z, frac));
      if (isRunout && ot > 0.84) {
        // Head down, walk off toward the pavilion side from where he
        // was stranded; partner stays at his end.
        var offT = smooth((ot - 0.84) / 0.16);
        desiredPos.x = lerp(desiredPos.x, -8.5, offT);
        facing = Math.atan2(-8.5 - desiredPos.x, -4);
      }
      movePlayer(strikerObj, desiredPos, facing, dt, 30);
      movePlayer(nonStrikerObj, desiredPos2, facing === 0 ? Math.PI : 0, dt, 30);
      if (mode === 'hesitate' && hesitate > 0.85) {
        // Ready crouch mid-pitch, bat grounded, watching the fielder.
        [strikerObj, nonStrikerObj].forEach(function (bat, bi) {
          var pose = bat.targetPose;
          pose.hipY = 0.78 + Math.abs(Math.sin(now * 0.006 + bi * 2)) * 0.035;
          pose.lean = 0.42; pose.twist = bi ? -0.25 : 0.25;
          pose.headPitch = 0.18; pose.headYaw = bi ? 0.5 : -0.5;
          pose.footL.set(-0.24, 0.05, 0.3); pose.footR.set(0.24, 0.05, -0.26);
          pose.handR.set(0.3, 0.52, 0.48); // bat grounded ahead
          pose.handL.set(-0.24, 0.85, 0.18);
          pose.batPos.copy(pose.handR);
          pose.batRotX = 0.22; pose.batRotZ = 0.08;
        });
      } else if (shortOfCrease && ot <= 0.84) {
        // Full-stretch dive for the crease that comes up short.
        runPose(strikerObj.targetPose, runPhase, { stride: 0.85, lift: 0.42, lean: 0.55, holdR: true });
        strikerObj.targetPose.hipY = 0.62;
        strikerObj.targetPose.lean = 0.85;
        strikerObj.targetPose.headPitch = 0.5;
        strikerObj.targetPose.handR.set(0.28, 0.34, 0.72); // bat stretched out, short
        strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
        strikerObj.targetPose.batRotX = 0.12; strikerObj.targetPose.batRotZ = 0.05;
        runPose(nonStrikerObj.targetPose, runPhase + 1.7, { stride: 0.6, lift: 0.3, lean: 0.3, holdR: true });
        nonStrikerObj.targetPose.handR.set(0.34, 0.82, -0.15);
        nonStrikerObj.targetPose.batPos.copy(nonStrikerObj.targetPose.handR);
        nonStrikerObj.targetPose.batRotX = 1.25;
      } else {
        runPose(strikerObj.targetPose, runPhase, { stride: 0.78, lift: 0.4, lean: 0.36, holdR: true });
        strikerObj.targetPose.handR.set(0.34, 0.82, -0.15); // bat carried in right hand
        strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
        strikerObj.targetPose.batRotX = 1.25; strikerObj.targetPose.batRotZ = 0.15;
        if ((legT > 0.86 && rp < 1 && mode === 'run') ||
            (mode === 'extra-run' && legT > 0.82 && total < runs)) { // ground the bat
          strikerObj.targetPose.lean = 0.62;
          strikerObj.targetPose.batRotX = 0.25;
          strikerObj.targetPose.handR.set(0.3, 0.55, 0.45);
          strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
        }
        if (isRunout && ot > 0.84) strikerObj.targetPose.headPitch = 0.55;
        runPose(nonStrikerObj.targetPose, runPhase + 1.7, { stride: 0.78, lift: 0.4, lean: 0.36, holdR: true });
        nonStrikerObj.targetPose.handR.set(0.34, 0.82, -0.15);
        nonStrikerObj.targetPose.batPos.copy(nonStrikerObj.targetPose.handR);
        nonStrikerObj.targetPose.batRotX = 1.25; nonStrikerObj.targetPose.batRotZ = 0.15;
      }
      setPose(strikerObj, dt, 24);
      setPose(nonStrikerObj, dt, 24);
    } else {
      // Striker at the crease (or walking off / in / celebrating).
      if (phase === 'outcome' && isWicketOutcome(out) && !state.interactive && ot > 0.3) {
        var walkT = smooth((ot - 0.3) / 0.7);
        desiredPos.set(lerp(POS.striker.x, -7.5, walkT), 0, lerp(POS.striker.z, -19, walkT));
        movePlayer(strikerObj, desiredPos, Math.atan2(-8, -10), dt, 5);
        runPose(strikerObj.targetPose, now * 0.007, { stride: 0.42, lift: 0.14, lean: 0.3, holdR: true });
        strikerObj.targetPose.headPitch = 0.55; // head down
        strikerObj.targetPose.handR.set(0.32, 0.7, -0.2);
        strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
        strikerObj.targetPose.batRotX = 0.7; // bat dragging
      } else if (phase === 'idle' && state.prevWicket && elapsed < 1900) {
        var inT = easeOut(elapsed / 1900);
        desiredPos.set(lerp(-8.5, POS.striker.x, inT), 0, lerp(-20, POS.striker.z, inT));
        movePlayer(strikerObj, desiredPos, Math.atan2(POS.striker.x + 8.5, POS.striker.z + 20), dt, 8);
        runPose(strikerObj.targetPose, now * 0.009, { stride: 0.5, lift: 0.2, lean: 0.24, holdR: true });
        strikerObj.targetPose.handR.set(0.32, 0.84, 0.1);
        strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
        strikerObj.targetPose.batRotX = 1.1;
        if (inT > 0.92) strikerStance(strikerObj.targetPose, now, 0);
      } else {
        desiredPos.set(strikerBaseX(state), 0, POS.striker.z);
        movePlayer(strikerObj, desiredPos, 0, dt, phase === 'idle' ? 6 : 22);
        if (phase === 'runup') {
          var rt2 = clamp(elapsed / (state.runupMs || 1150), 0, 1);
          strikerStance(strikerObj.targetPose, now, smooth(rt2) * 0.75);
          strikerObj.targetPose.footL.z += smooth(rt2) * 0.14; // trigger movement
        } else if (phase === 'delivery') {
          if (state.swingStartedAt && state.shotDirection) {
            strikerSwingPose(state, now, strikerObj.targetPose);
          } else {
            var dt01 = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
            strikerStance(strikerObj.targetPose, now, 0.75 + dt01 * 0.25);
          }
        } else if (phase === 'outcome') {
          if (state.shotDirection) {
            strikerSwingPose(state, now, strikerObj.targetPose);
            if (out && out.runs >= 4 && ot > 0.45) { // raise the bat to the crowd
              var cel = smooth((ot - 0.45) / 0.3);
              strikerObj.targetPose.handR.set(lerp(strikerObj.targetPose.handR.x, 0.42, cel),
                lerp(strikerObj.targetPose.handR.y, 2.05, cel), 0.2);
              strikerObj.targetPose.handL.set(lerp(strikerObj.targetPose.handL.x, -0.42, cel),
                lerp(strikerObj.targetPose.handL.y, 1.95, cel), 0.18);
              strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
              strikerObj.targetPose.batRotX = lerp(strikerObj.targetPose.batRotX, -2.9, cel);
              strikerObj.targetPose.batRotZ = lerp(strikerObj.targetPose.batRotZ, -0.15, cel);
              strikerObj.targetPose.headPitch = lerp(strikerObj.targetPose.headPitch, -0.15, cel);
              strikerObj.targetPose.hipY += Math.abs(Math.sin(now * 0.012)) * 0.06 * cel;
            }
          } else {
            strikerStance(strikerObj.targetPose, now, 0.25);
            strikerObj.targetPose.headYaw = 0.7; // watch it through to the keeper
          }
        } else {
          strikerStance(strikerObj.targetPose, now, 0);
        }
        if (currentCelebration.kind === 'win') {
          if (currentCelebration.side === 'batting') {
            // Bat held high to the crowd, free arm up, little jumps.
            strikerObj.targetPose.handR.set(0.42, 2.08, 0.2);
            strikerObj.targetPose.handL.set(-0.44, 1.98, 0.16);
            strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
            strikerObj.targetPose.batRotX = -2.9;
            strikerObj.targetPose.batRotZ = -0.15;
            strikerObj.targetPose.hipY = 0.94 + Math.abs(Math.sin(now * 0.012)) * 0.09;
            strikerObj.targetPose.lean = 0.05;
            strikerObj.targetPose.headPitch = -0.18;
          } else {
            strikerObj.targetPose.headPitch = 0.55;
            strikerObj.targetPose.lean = 0.34;
          }
        }
        if (strikerHandedness === 'left') mirrorPoseX(strikerObj.targetPose);
      }
      setPose(strikerObj, dt, phase === 'delivery' || phase === 'outcome' ? 38 : 13);
      // Non-striker.
      var backing = phase === 'delivery' ? smooth(clamp(elapsed / (state.deliveryMs || 1100), 0, 1)) : 0;
      desiredPos2.copy(POS.nonStriker);
      desiredPos2.z -= backing * 0.85;
      movePlayer(nonStrikerObj, desiredPos2, Math.PI, dt, 8);
      nonStrikerIdle(nonStrikerObj.targetPose, now, backing);
      if ((phase === 'outcome' && out && out.runs >= 4 && ot > 0.45) ||
          (currentCelebration.kind === 'win' && currentCelebration.side === 'batting')) {
        nonStrikerObj.targetPose.handL.set(-0.42, 2.0, 0.15);
        nonStrikerObj.targetPose.handR.set(0.42, 2.05, 0.15); // bat up too
        nonStrikerObj.targetPose.batPos.copy(nonStrikerObj.targetPose.handR);
        nonStrikerObj.targetPose.batRotX = -2.9;
        nonStrikerObj.targetPose.hipY += Math.abs(Math.sin(now * 0.012 + 1.3)) * 0.08;
        nonStrikerObj.targetPose.headPitch = -0.12;
      }
      if (nonStrikerHandedness === 'left') mirrorPoseX(nonStrikerObj.targetPose);
      setPose(nonStrikerObj, dt, 14);
    }

    /* Keeper + slip. */
    var line = state.delivery ? state.delivery.line : 0;
    desiredPos.copy(POS.keeper);
    if (phase === 'delivery' || phase === 'outcome') {
      desiredPos.x += (typeof state.delivery.aimX === 'number' ? state.delivery.aimX * 1.55 : line * 0.42);
    }
    if (phase === 'outcome' && outcomePlan && outcomePlan.kind === 'runout' &&
        outcomePlan.runoutEnd === 'striker' && ot > 0.4) {
      desiredPos.set(0.45, 0, -10.85); // up to the stumps for the throw
    }
    movePlayer(keeper, desiredPos, 0, dt, 10);
    keeper.root.rotation.z = (phase === 'outcome' && Math.abs(line) === 2)
      ? -line * 0.32 * Math.sin(clamp(ot / 0.55, 0, 1) * Math.PI) : 0;
    keeperPose(state, now, elapsed, keeper.targetPose);
    setPose(keeper, dt, 20);
    movePlayer(slip, slip.home, slip.homeRotY, dt, 3.2);
    if (slip.root.position.distanceTo(slip.home) > 1.6 && phase !== 'delivery') {
      runPose(slip.targetPose, now * 0.011 + 4, { stride: 0.55, lift: 0.24, lean: 0.3 });
    } else {
      fielderPose(slip, state, now, elapsed, slip.targetPose, 3);
    }
    setPose(slip, dt, 14);

    /* Fielders: chase / catch / pickup / throw, else ready positions.
       During the interactive window the nearest fielder (the plan
       chaser) is player-controlled: dx/dz move him in world axes,
       dive lunges him, and a highlight ring marks him. */
    var fielding = state.fielding || null;
    var fieldingActive = !!(fielding && fielding.active && phase === 'outcome');
    fieldingQuality = fielding && typeof fielding.quality === 'number'
      ? clamp(fielding.quality, 0, 1) : 0.5;
    if (fieldingActive && !controlledFielder) {
      controlledFielder = (outcomePlan && outcomePlan.chaser) ||
        nearestFielderTo(ballPos, false);
    }
    if (!fieldingActive && now - diveStart > 750) controlledFielder = null;
    fielders.forEach(function (fielder, i) {
      var isControlled = fielder === controlledFielder && (fieldingActive || now - diveStart <= 750);
      var isChaser = phase === 'outcome' && outcomePlan && outcomePlan.chaser === fielder;
      if (isControlled) {
        var dx = fieldingActive ? clamp(fielding.dx || 0, -1, 1) : 0;
        var dz = fieldingActive ? clamp(fielding.dz || 0, -1, 1) : 0;
        var mag = Math.hypot(dx, dz);
        if (mag > 1) { dx /= mag; dz /= mag; mag = 1; }
        // Dive trigger: lunge toward input direction, else the ball.
        if (fieldingActive && fielding.dive && now - diveStart > 750) {
          diveStart = now; diveCount++;
          diveQuality = fieldingQuality;
          if (mag > 0.15) { diveDirX = dx / mag; diveDirZ = dz / mag; }
          else {
            var bdx = ballPos.x - fielder.root.position.x;
            var bdz = ballPos.z - fielder.root.position.z;
            var bl = Math.hypot(bdx, bdz) || 1;
            diveDirX = bdx / bl; diveDirZ = bdz / bl;
          }
        }
        var diveT = clamp((now - diveStart) / 700, 0, 1);
        var diving = now - diveStart <= 700;
        var speed = (6.2 + fieldingQuality * 2.6) * mag;
        fielder.root.position.x += dx * speed * dt;
        fielder.root.position.z += dz * speed * dt;
        if (diving) { // lunge, strongest mid-dive, scaled by quality
          var lunge = Math.sin(diveT * Math.PI) * (3.2 + diveQuality * 3.4);
          fielder.root.position.x += diveDirX * lunge * dt;
          fielder.root.position.z += diveDirZ * lunge * dt;
          fielder.root.position.y = Math.sin(diveT * Math.PI) * 0.22;
        } else {
          fielder.root.position.y = 0;
        }
        // Stay inside the rope.
        var eLen = Math.hypot(fielder.root.position.x / BOUNDARY_X,
          fielder.root.position.z / BOUNDARY_Z);
        if (eLen > 0.97) {
          fielder.root.position.x *= 0.97 / eLen;
          fielder.root.position.z *= 0.97 / eLen;
        }
        var faceBall = Math.atan2(ballPos.x - fielder.root.position.x,
          ballPos.z - fielder.root.position.z);
        var cFace = diving ? Math.atan2(diveDirX, diveDirZ)
          : mag > 0.15 ? Math.atan2(dx, dz) : faceBall;
        fielder.root.rotation.y = angleLerp(fielder.root.rotation.y, cFace,
          1 - Math.exp(-dt * 14));
        var distBall = Math.hypot(ballPos.x - fielder.root.position.x,
          ballPos.z - fielder.root.position.z);
        if (diving) {
          var pose = fielder.targetPose;
          pose.hipY = lerp(0.85, 0.34, Math.sin(diveT * Math.PI));
          pose.lean = 1.12; pose.twist = 0;
          pose.headPitch = -0.25; pose.headYaw = 0;
          pose.handL.set(-0.16, 0.42, 0.78); // both hands to the ball
          pose.handR.set(0.16, 0.42, 0.78);
          pose.footL.set(-0.18, 0.34, -0.62); // legs trailing
          pose.footR.set(0.2, 0.42, -0.7);
        } else if (outcomePlan && outcomePlan.kind === 'runout' && ot > 0.52 && ot < 0.78) {
          idlePose(fielder.targetPose, now, i, 0.1); // throw at the stumps
          var rThrowT = clamp((ot - 0.52) / 0.2, 0, 1);
          fielder.targetPose.handR.set(0.3, track(rThrowT, [[0, 0.5], [0.45, 2.0], [1, 0.8]]),
            track(rThrowT, [[0, 0.3], [0.45, -0.3], [1, 0.55]]));
          fielder.targetPose.twist = lerp(-0.5, 0.4, rThrowT);
          fielder.root.rotation.y = angleLerp(fielder.root.rotation.y,
            Math.atan2(outcomePlan.throwTarget.x - fielder.root.position.x,
              outcomePlan.throwTarget.z - fielder.root.position.z), 1 - Math.exp(-dt * 10));
        } else if (distBall < 1.5 && state.interactive && ot > 0.4) {
          idlePose(fielder.targetPose, now, i, 0.55); // picked up, holding
          fielder.targetPose.handL.set(-0.12, 0.78, 0.4);
          fielder.targetPose.handR.set(0.14, 0.82, 0.42);
          fielder.targetPose.lean = 0.34;
        } else if (mag > 0.15) {
          runPose(fielder.targetPose, now * 0.018 + i * 2, {
            stride: 0.55 + mag * 0.35, lift: 0.3 + mag * 0.18, lean: 0.42
          });
        } else {
          idlePose(fielder.targetPose, now, i, 0.62); // ready, on toes
          fielder.targetPose.handL.set(-0.16, 0.55, 0.38);
          fielder.targetPose.handR.set(0.16, 0.55, 0.38);
        }
        setPose(fielder, dt, 26);
        return;
      }
      if (fielder.root.position.y !== 0) fielder.root.position.y = 0;
      if (isChaser) {
        var plan = outcomePlan;
        var flightEnd = plan.kind === 'caught' ? 0.58 : plan.kind === 'runout' ? 0.42 : 0.52;
        var chaseT = smooth(clamp(ot / flightEnd, 0, 1));
        desiredPos.copy(plan.target);
        desiredPos.y = 0;
        if (plan.kind === 'four') { // cut it off at the rope, don't cross it
          var len = Math.hypot(desiredPos.x / BOUNDARY_X, desiredPos.z / BOUNDARY_Z);
          if (len > 0.96) { desiredPos.x *= 0.96 / len; desiredPos.z *= 0.96 / len; }
        }
        desiredPos.lerpVectors(fielder.home, desiredPos, chaseT);
        var moving = ot < flightEnd && chaseT < 0.98;
        var face = moving
          ? Math.atan2(plan.target.x - fielder.root.position.x, plan.target.z - fielder.root.position.z)
          : plan.kind === 'runout' && plan.throwTarget
            ? Math.atan2(plan.throwTarget.x - fielder.root.position.x, plan.throwTarget.z - fielder.root.position.z)
            : Math.atan2(-fielder.root.position.x, -fielder.root.position.z);
        movePlayer(fielder, desiredPos, face, dt, 26);
        if (plan.kind === 'caught' && ot > flightEnd - 0.14 && ot < flightEnd + 0.25) {
          idlePose(fielder.targetPose, now, i, 0);
          fielder.targetPose.handL.set(-0.1, 2.05, 0.3);
          fielder.targetPose.handR.set(0.1, 2.05, 0.3);
          fielder.targetPose.hipY += Math.sin(clamp((ot - flightEnd + 0.14) / 0.39, 0, 1) * Math.PI) * 0.22;
          fielder.targetPose.headPitch = -0.3;
        } else if (moving) {
          runPose(fielder.targetPose, now * 0.017 + i * 2, { stride: 0.8, lift: 0.42, lean: 0.4 });
          if (plan.kind === 'four' && ot > flightEnd - 0.12) {
            // Sliding stop at the rope.
            fielder.targetPose.hipY = 0.45;
            fielder.targetPose.lean = 0.95;
            fielder.targetPose.handR.set(0.2, 0.3, 0.7);
          }
        } else if (state.interactive && ot >= flightEnd) {
          // Picked up and holding during the decision window.
          var pickT = clamp((ot - flightEnd) / 0.14, 0, 1);
          idlePose(fielder.targetPose, now, i, lerp(0.85, 0.3, pickT));
          fielder.targetPose.handR.set(0.16, lerp(0.28, 0.85, pickT), 0.45);
          fielder.targetPose.handL.set(-0.14, lerp(0.4, 0.8, pickT), 0.4);
          fielder.targetPose.lean = lerp(0.85, 0.3, pickT);
        } else if (plan.kind === 'runout' && ot >= flightEnd && ot < 0.52) {
          idlePose(fielder.targetPose, now, i, 0.85); // scoop it up
          fielder.targetPose.handR.set(0.25, 0.28, 0.5);
          fielder.targetPose.lean = 0.85;
        } else if (plan.kind === 'runout' && ot >= 0.52 && ot < 0.8) {
          idlePose(fielder.targetPose, now, i, 0.1); // flat throw at the stumps
          var throwT2 = clamp((ot - 0.52) / 0.2, 0, 1);
          fielder.targetPose.handR.set(0.3, track(throwT2, [[0, 0.5], [0.45, 2.0], [1, 0.8]]),
            track(throwT2, [[0, 0.3], [0.45, -0.3], [1, 0.55]]));
          fielder.targetPose.twist = lerp(-0.5, 0.4, throwT2);
        } else if (ot >= flightEnd && ot < flightEnd + 0.22 && plan.kind !== 'caught') {
          idlePose(fielder.targetPose, now, i, 0.85); // bend to pick up
          fielder.targetPose.handR.set(0.25, 0.28, 0.5);
          fielder.targetPose.lean = 0.85;
        } else if (ot >= flightEnd + 0.22 && (plan.kind === 'runs' || plan.kind === 'dot') && !state.interactive) {
          idlePose(fielder.targetPose, now, i, 0.1); // throw back in
          var throwT = clamp((ot - flightEnd - 0.22) / 0.25, 0, 1);
          fielder.targetPose.handR.set(0.3, track(throwT, [[0, 0.5], [0.45, 2.0], [1, 0.8]]),
            track(throwT, [[0, 0.3], [0.45, -0.3], [1, 0.55]]));
          fielder.targetPose.twist = lerp(-0.5, 0.4, throwT);
        } else {
          fielderPose(fielder, state, now, elapsed, fielder.targetPose, i + 1);
        }
      } else {
        var distHome = fielder.root.position.distanceTo(fielder.home);
        if (distHome > 1.6 && phase !== 'delivery') {
          // Jogging to the new field position.
          var jogFace = Math.atan2(fielder.home.x - fielder.root.position.x,
            fielder.home.z - fielder.root.position.z);
          movePlayer(fielder, fielder.home, jogFace, dt, 2.6);
          runPose(fielder.targetPose, now * 0.011 + i * 2.1, { stride: 0.55, lift: 0.24, lean: 0.3 });
        } else {
          movePlayer(fielder, fielder.home, fielder.homeRotY, dt, phase === 'idle' ? 2.4 : 5);
          fielderPose(fielder, state, now, elapsed, fielder.targetPose, i + 1);
        }
      }
      setPose(fielder, dt, isChaser ? 24 : 13);
    });
    // Highlight ring follows the controlled fielder.
    if (controlledFielder && (fieldingActive || now - diveStart <= 750)) {
      fieldingRing.visible = true;
      fieldingRing.position.set(controlledFielder.root.position.x, 0.05,
        controlledFielder.root.position.z);
      var ringPulse = 1 + Math.sin(now * 0.012) * 0.12;
      fieldingRing.scale.set(ringPulse, 1, ringPulse);
      fieldingRingMesh.material.color.setHSL(0.02 + fieldingQuality * 0.31, 0.9, 0.55);
      fieldingBeam.material.color.copy(fieldingRingMesh.material.color);
    } else {
      fieldingRing.visible = false;
    }

    /* Umpire. */
    movePlayer(umpire, POS.umpire, Math.PI, dt, 4);
    umpirePose(state, elapsed, umpire.targetPose);
    setPose(umpire, dt, 12);
  }

  /* ---------------- camera ---------------- */
  var viewW = 1280, viewH = 720;
  var desiredCamPos = V3(), desiredCamTarget = V3();
  function updateCamera(state, now, dt) {
    var phase = state.phase;
    var elapsed = now - (state.phaseStart || now);
    var portrait = viewW < viewH;
    var reserve = state.reserveBottom || 0;
    var reserveLift = clamp(reserve / Math.max(1, viewH), 0, 0.45);
    var fov = portrait ? 60 : 47;
    if (replayInfo.active) {
      // Replay: a genuinely different angle per outcome, slow dolly,
      // tighter telephoto FOV. Angle chosen when the replay starts.
      var rp2 = replayInfo.progress;
      var dolly = Math.sin(rp2 * Math.PI);
      if (replayInfo.angle === 'stump-cam') {
        desiredCamPos.set(3.4, 1.7 + reserveLift, -16.8);
        desiredCamTarget.set(ballPos.x * 0.5, Math.max(0.7, ballPos.y), lerp(4, -9.4, rp2));
        fov = portrait ? 54 : 42;
      } else if (replayInfo.angle === 'high-wide') {
        desiredCamPos.set(-26 - dolly * 5, 15 + reserveLift * 3, 16 - dolly * 8);
        desiredCamTarget.copy(ballPos);
        desiredCamTarget.y = Math.max(0.8, ballPos.y * 0.85);
        desiredCamTarget.lerp(tmpA.set(0, 1, -6), phase === 'outcome' ? 0.25 : 0.55);
        fov = portrait ? 58 : 44;
      } else if (replayInfo.angle === 'side-tracking') {
        desiredCamPos.set(19, 5.2 + reserveLift * 2, clamp(ballPos.z * 0.55, -13, 10));
        desiredCamTarget.set(ballPos.x * 0.45, 1.0, ballPos.z * 0.8);
        fov = portrait ? 56 : 41;
      } else { // side-on
        desiredCamPos.set(portrait ? 31 : 25, 5.4 + reserveLift * 2, -2 + dolly * 5);
        desiredCamTarget.set(ballPos.x * 0.35, 1.05, lerp(-4, ballPos.z, 0.45));
        fov = portrait ? 57 : 40;
      }
    } else if (state.menuMode) {
      var ang = now * 0.000045;
      desiredCamPos.set(Math.sin(ang) * 44, 15, Math.cos(ang) * 44);
      desiredCamTarget.set(0, 1.2, 0);
      fov = portrait ? 58 : 46;
    } else if (cameraMode === 'batting') {
      desiredCamPos.set(1.6, 3.6 + reserveLift * 2, -17.5);
      desiredCamTarget.set(0, 1.1, 6);
      if (phase === 'delivery' || phase === 'outcome') {
        desiredCamTarget.lerp(ballPos, phase === 'outcome' ? 0.72 : 0.45);
      }
      fov = portrait ? 62 : 52;
    } else if (cameraMode === 'wide') {
      desiredCamPos.set(36, 17, 20);
      desiredCamTarget.set(0, 0.8, 0);
      if (phase === 'outcome') desiredCamTarget.lerp(ballPos, 0.55);
      fov = portrait ? 60 : 46;
    } else { // broadcast (default): batsman-prominent telephoto
      // Landscape-first: low, tight, offset behind the bowler so the
      // striker reads large centre-frame with the bowler as foreground
      // and the pitch running away between them. Portrait pulls back
      // and widens so the same framing stays playable one-handed.
      var baseZ = portrait ? 29 : 23;
      var baseY = (portrait ? 7.2 : 5.0) + reserveLift * 4;
      var baseX = portrait ? 1.4 : 1.9;
      fov = portrait ? 52 : 38;
      desiredCamPos.set(baseX, baseY, baseZ);
      desiredCamTarget.set(0.15, 1.05 + reserveLift * 1.2, -7.2);
      if (phase === 'runup') {
        var rt = clamp(elapsed / (state.runupMs || 1150), 0, 1);
        desiredCamPos.z = lerp(baseZ, baseZ - 3.4, easeInOut(rt)); // push in
        desiredCamPos.y = lerp(baseY, baseY - 0.8, easeInOut(rt));
        desiredCamTarget.set(0.15, 1.05, lerp(-5.2, -8.8, easeInOut(rt)));
        fov -= easeInOut(rt) * 2;
      } else if (phase === 'delivery') {
        var t = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
        desiredCamPos.set(1.55, baseY - 0.9, baseZ - 3.8);
        desiredCamTarget.set(ballPos.x * 0.65, lerp(1.1, ballPos.y, 0.6), lerp(-6.2, -9.2, t));
        fov = (portrait ? 50 : 36) - t * 2; // gentle zoom onto the batsman
      } else if (phase === 'outcome') {
        var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
        var out = state.outcome || {};
        if (state.interactive) {
          desiredCamPos.set(clamp(ballPos.x * 0.18, -9, 9), baseY - 0.6, baseZ - 3);
          desiredCamTarget.set(ballPos.x * 0.72, 0.9, clamp(ballPos.z, -13, 13));
          fov = portrait ? 52 : 40;
        } else if (out.dismissal === 'runout' && ot > 0.45) {
          var endZ = outcomePlan && outcomePlan.runoutEnd === 'bowler' ? 10.06 : -10.06;
          desiredCamPos.set(9.5, 4.8, endZ * 0.35);
          desiredCamTarget.set(0, 0.9, endZ);
          fov = portrait ? 52 : 40;
        } else if (isWicketOutcome(out)) { // closer celebratory angle
          desiredCamPos.set(6.8, 4.2, 2.5);
          desiredCamTarget.set(0, 1.2, -8.5);
          fov = portrait ? 52 : 40;
        } else if (out.runs >= 4) { // pan with the ball, back for the bat-raise
          desiredCamPos.set(clamp(ballPos.x * 0.22, -13, 13), baseY - 0.4, baseZ - 4.5);
          desiredCamTarget.copy(ballPos);
          desiredCamTarget.y = Math.max(0.7, ballPos.y);
          if (ot > 0.55) {
            var raiseBlend = smooth((ot - 0.55) / 0.2);
            desiredCamTarget.lerp(tmpA.set(0.15, 1.2, -9), raiseBlend);
            desiredCamPos.lerp(tmpB.set(baseX, baseY - 0.6, baseZ - 3), raiseBlend);
          }
          fov = portrait ? 52 : 40;
        } else {
          desiredCamPos.set(1.8, baseY - 0.8, baseZ - 3.5);
          desiredCamTarget.set(ballPos.x * 0.55, 1.0, clamp(ballPos.z, -12, 12));
        }
        if (ot > 0.8 && !state.interactive) { // glide back for the next ball
          var back = smooth((ot - 0.8) / 0.2);
          desiredCamPos.lerp(tmpA.set(baseX, baseY, baseZ), back);
          desiredCamTarget.lerp(tmpB.set(0.15, 1.05, -7.2), back);
        }
      } else { // idle between balls: slow drift, striker still prominent
        desiredCamPos.x = baseX + Math.sin(now * 0.00022) * 1.1;
        desiredCamPos.y = baseY + Math.sin(now * 0.00017) * 0.35;
      }
    }
    if (replayCutPending) { // hard cut to the replay angle, like TV
      camPos.copy(desiredCamPos);
      camTarget.copy(desiredCamTarget);
      camFov = fov;
      replayCutPending = false;
    }
    var posRate = replayInfo.active ? 2.1
      : state.interactive ? 2.4
      : phase === 'outcome' ? 3.4 : 2.6;
    var tgtRate = replayInfo.active ? 5.2
      : phase === 'delivery' || phase === 'outcome' ? 7.5 : 3.2;
    var posK = 1 - Math.exp(-dt * posRate);
    var tgtK = 1 - Math.exp(-dt * tgtRate);
    camPos.lerp(desiredCamPos, posK);
    camTarget.lerp(desiredCamTarget, tgtK);
    camFov = lerp(camFov, fov, 1 - Math.exp(-dt * 3.5));
    if (Math.abs(camera.fov - camFov) > 0.05) {
      camera.fov = camFov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(camPos);
    if (shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.22;
      camera.position.y += (Math.random() - 0.5) * shake * 0.16;
      shake *= Math.exp(-dt * 5.5);
    }
    camera.lookAt(camTarget);
    // Letterbox bars sized to the frustum at z=-1.15, faded by blend.
    var blend = replayInfo.blend;
    letterboxTop.visible = letterboxBottom.visible = blend > 0.03;
    if (letterboxTop.visible) {
      var halfH = Math.tan(camFov * Math.PI / 360) * 1.15;
      var barH = halfH * 0.16 * blend;
      letterboxTop.scale.set(halfH * camera.aspect * 1.05, barH / 0.16, 1);
      letterboxBottom.scale.copy(letterboxTop.scale);
      letterboxTop.position.y = halfH - barH / 2;
      letterboxBottom.position.y = -halfH + barH / 2;
      letterboxMat.opacity = 0.92 * blend;
    }
  }

  /* ---------------- main update ---------------- */
  /* ---------------- V6 planar reflection ----------------
     Real planar reflection of the scene across the pitch plane,
     rendered from a mirrored virtual camera with oblique near-plane
     clipping into a reduced-resolution target, then blended back
     as a polished-strip sheen (fresnel-weighted, mip-blurred,
     ripple-distorted) — deliberately subtle, never a mirror.
     Quality-gated: 512px every frame (High), 256px every 2nd frame
     (Medium), off (Low). The reflective surface and atmosphere
     layers are hidden during the reflection pass (no feedback). */
  (function buildReflector() {
    var rtSize = QUALITY[gfxTier].reflection || 512;
    var rt = new THREE.WebGLRenderTarget(rtSize, rtSize / 2, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true
    });
    var material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        tReflect: { value: rt.texture },
        uTextureMatrix: { value: new THREE.Matrix4() },
        uStrength: { value: 0.16 },
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(0xdfe9f5) }
      },
      vertexShader: [
        'uniform mat4 uTextureMatrix;',
        'varying vec4 vUvP; varying vec3 vWorld; varying vec3 vNormalW;',
        'void main(){',
        ' vec4 wp = modelMatrix * vec4(position, 1.0);',
        ' vWorld = wp.xyz;',
        ' vNormalW = normalize(mat3(modelMatrix) * normal);',
        ' vUvP = uTextureMatrix * vec4(position, 1.0);',
        ' gl_Position = projectionMatrix * viewMatrix * wp; }'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tReflect; uniform float uStrength;',
        'uniform float uTime; uniform vec3 uTint;',
        'varying vec4 vUvP; varying vec3 vWorld; varying vec3 vNormalW;',
        'void main(){',
        ' vec2 uv = vUvP.xy / max(0.0001, vUvP.w);',
        ' uv += vec2(sin(vWorld.z * 6.0 + uTime * 1.3),',
        '            cos(vWorld.x * 8.0 - uTime)) * 0.0016;',
        ' vec3 refl = texture2D(tReflect, uv, 1.6).rgb;',
        ' vec3 viewDir = normalize(cameraPosition - vWorld);',
        ' float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormalW)), 0.0), 2.0);',
        ' float edge = smoothstep(1.5, 1.1, abs(vWorld.x)) *',
        '              smoothstep(10.4, 8.6, abs(vWorld.z));',
        ' float a = uStrength * (0.3 + 0.7 * fresnel) * edge;',
        ' gl_FragColor = vec4(refl * uTint, a); }'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 20.5), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.042;
    mesh.renderOrder = 6;
    mesh.userData.gfxName = 'planar-reflection';
    mesh.visible = QUALITY[gfxTier].reflection > 0;
    scene.add(mesh);
    reflector = {
      mesh: mesh, material: material, rt: rt,
      virtualCamera: new THREE.PerspectiveCamera(),
      frame: 0, updates: 0,
      strengthByPitch: { flat: 0.16, green: 0.1, dusty: 0.06, hard: 0.3 }
    };
  })();
  var _refl = {
    reflectorPos: V3(), cameraPos: V3(), normal: V3(), view: V3(),
    lookAt: V3(), target: V3(), rotation: new THREE.Matrix4(),
    plane: new THREE.Plane(), clipPlane: new THREE.Vector4(),
    q: new THREE.Vector4(), textureMatrix: new THREE.Matrix4()
  };
  function updateReflection() {
    var q = QUALITY[gfxTier];
    if (!reflector || !q.reflection || !rendererCanPost) return false;
    reflector.frame++;
    if (q.reflectionEvery > 1 && reflector.frame % q.reflectionEvery !== 0) return false;
    var mesh = reflector.mesh, vc = reflector.virtualCamera;
    mesh.updateMatrixWorld();
    camera.updateMatrixWorld();
    _refl.reflectorPos.setFromMatrixPosition(mesh.matrixWorld);
    _refl.cameraPos.setFromMatrixPosition(camera.matrixWorld);
    _refl.rotation.extractRotation(mesh.matrixWorld);
    _refl.normal.set(0, 0, 1).applyMatrix4(_refl.rotation).normalize();
    _refl.view.subVectors(_refl.reflectorPos, _refl.cameraPos);
    if (_refl.view.dot(_refl.normal) > 0) return false; // camera below plane
    _refl.view.reflect(_refl.normal).negate().add(_refl.reflectorPos);
    _refl.rotation.extractRotation(camera.matrixWorld);
    _refl.lookAt.set(0, 0, -1).applyMatrix4(_refl.rotation).add(_refl.cameraPos);
    _refl.target.subVectors(_refl.reflectorPos, _refl.lookAt);
    _refl.target.reflect(_refl.normal).negate().add(_refl.reflectorPos);
    vc.position.copy(_refl.view);
    vc.up.set(0, 1, 0).applyMatrix4(_refl.rotation).reflect(_refl.normal);
    vc.lookAt(_refl.target);
    vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    // Texture matrix: bias * proj * viewInverse * model.
    _refl.textureMatrix.set(
      0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    _refl.textureMatrix.multiply(vc.projectionMatrix);
    _refl.textureMatrix.multiply(vc.matrixWorldInverse);
    _refl.textureMatrix.multiply(mesh.matrixWorld);
    reflector.material.uniforms.uTextureMatrix.value.copy(_refl.textureMatrix);
    // Oblique near-plane clipping at the pitch plane.
    _refl.plane.setFromNormalAndCoplanarPoint(_refl.normal, _refl.reflectorPos);
    _refl.plane.applyMatrix4(vc.matrixWorldInverse);
    _refl.clipPlane.set(_refl.plane.normal.x, _refl.plane.normal.y,
      _refl.plane.normal.z, _refl.plane.constant);
    var pm = vc.projectionMatrix;
    _refl.q.x = (Math.sign(_refl.clipPlane.x) + pm.elements[8]) / pm.elements[0];
    _refl.q.y = (Math.sign(_refl.clipPlane.y) + pm.elements[9]) / pm.elements[5];
    _refl.q.z = -1;
    _refl.q.w = (1 + pm.elements[10]) / pm.elements[14];
    _refl.clipPlane.multiplyScalar(2 / _refl.clipPlane.dot(_refl.q));
    pm.elements[2] = _refl.clipPlane.x;
    pm.elements[6] = _refl.clipPlane.y;
    pm.elements[10] = _refl.clipPlane.z + 1;
    pm.elements[14] = _refl.clipPlane.w;
    // Render the mirrored scene (surface + atmosphere hidden).
    var hidden = [];
    [mesh, dustPoints, confettiMesh, letterboxTop, letterboxBottom]
      .concat(shaftMeshes).concat(hazeMeshes).forEach(function (o) {
        if (o && o.visible) { o.visible = false; hidden.push(o); }
      });
    var prevTarget = renderer.getRenderTarget();
    var prevTone = renderer.toneMapping;
    if (composer && composer.enabled && THREE.NoToneMapping != null) {
      renderer.toneMapping = THREE.NoToneMapping;
    }
    renderer.setRenderTarget(reflector.rt);
    if (renderer.state && renderer.state.buffers && renderer.state.buffers.depth) {
      renderer.state.buffers.depth.setMask(true);
    }
    if (renderer.clear) renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevTarget);
    renderer.toneMapping = prevTone;
    hidden.forEach(function (o) { o.visible = true; });
    mesh.visible = QUALITY[gfxTier].reflection > 0;
    reflector.updates++;
    return true;
  }

  /* ---------------- V6 post pipeline ----------------
     Own minimal composer (no addons): scene -> HDR target,
     directional motion-blur pass (velocity from camera pan +
     ball screen motion; DOM UI is never blurred), then a final
     colour-grade pass (ACES, lift/gamma/gain, teal-shadow /
     warm-highlight split tone, saturation/contrast, vignette,
     subtle grain, FXAA-lite). Low tier bypasses it entirely and
     renders direct with renderer ACES + MSAA. */
  (function buildComposer() {
    var rtOpts = {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType, depthBuffer: true
    };
    var sceneRT = new THREE.WebGLRenderTarget(2, 2, rtOpts);
    var blurRT = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType, depthBuffer: false
    });
    var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var quadGeo = new THREE.BufferGeometry();
    quadGeo.setAttribute('position', new THREE.BufferAttribute(
      new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    quadGeo.setAttribute('uv', new THREE.BufferAttribute(
      new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    var quadVert = [
      'varying vec2 vUv;',
      'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
    ].join('\n');
    var blurMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uVelocity: { value: new THREE.Vector2(0, 0) },
        uStrength: { value: 0 },
        uTaps: { value: 9 }
      },
      vertexShader: quadVert,
      fragmentShader: [
        'uniform sampler2D tDiffuse; uniform vec2 uVelocity;',
        'uniform float uStrength; uniform int uTaps;',
        'varying vec2 vUv;',
        'void main(){',
        ' vec2 vel = uVelocity * uStrength;',
        ' vec3 sum = texture2D(tDiffuse, vUv).rgb;',
        ' float total = 1.0;',
        ' for (int i = 1; i < 9; i++) {',
        '   if (i >= uTaps) break;',
        '   float t = float(i) / 8.0 - 0.5;',
        '   float w = 1.0 - abs(t);',
        '   sum += texture2D(tDiffuse, vUv + vel * t).rgb * w;',
        '   sum += texture2D(tDiffuse, vUv - vel * t).rgb * w;',
        '   total += 2.0 * w;',
        ' }',
        ' gl_FragColor = vec4(sum / total, 1.0); }'
      ].join('\n')
    });
    var gradeMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(2, 2) },
        uExposure: { value: 1.12 },
        uLift: { value: new THREE.Vector3(0.012, 0.02, 0.045) },
        uGamma: { value: new THREE.Vector3(0.98, 1.0, 1.04) },
        uGain: { value: new THREE.Vector3(1.06, 1.0, 0.92) },
        uSaturation: { value: 1.14 },
        uContrast: { value: 1.06 },
        uVignette: { value: 0.32 },
        uGrain: { value: 0.018 }
      },
      vertexShader: quadVert,
      fragmentShader: [
        'uniform sampler2D tDiffuse; uniform float uTime;',
        'uniform vec2 uResolution; uniform float uExposure;',
        'uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain;',
        'uniform float uSaturation; uniform float uContrast;',
        'uniform float uVignette; uniform float uGrain;',
        'varying vec2 vUv;',
        'vec3 aces(vec3 x){',
        ' return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
        'float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
        'void main(){',
        ' vec2 texel = 1.0 / uResolution;',
        ' vec3 c = texture2D(tDiffuse, vUv).rgb;',
        // FXAA-lite: blend toward cross neighbours on luma edges.
        ' vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;',
        ' vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;',
        ' vec3 e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;',
        ' vec3 w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;',
        ' float edge = abs(luma(n) + luma(s) - 2.0 * luma(c)) +',
        '              abs(luma(e) + luma(w) - 2.0 * luma(c));',
        ' float fxaa = clamp(edge * 6.0, 0.0, 0.55);',
        ' c = mix(c, (n + s + e + w) * 0.25, fxaa);',
        // Lift / gamma / gain broadcast grade (linear space).
        ' c = pow(max(c * uGain + uLift, 0.0), uGamma);',
        ' float lum = luma(c);',
        ' c = mix(vec3(lum), c, uSaturation);',
        ' c = (c - 0.18) * uContrast + 0.18;',
        // Teal shadows, warm highlights.
        ' float shadowW = 1.0 - smoothstep(0.0, 0.45, lum);',
        ' float highW = smoothstep(0.55, 1.2, lum);',
        ' c += vec3(-0.012, 0.018, 0.035) * shadowW;',
        ' c += vec3(0.035, 0.012, -0.02) * highW;',
        ' c = aces(c * uExposure);',
        ' float vig = smoothstep(1.25, 0.45, length(vUv - 0.5) * 1.6);',
        ' c *= mix(1.0 - uVignette, 1.0, vig);',
        ' c += (hash(vUv * uResolution + fract(uTime) * 371.0) - 0.5) * uGrain;',
        ' c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));',
        ' gl_FragColor = vec4(c, 1.0); }'
      ].join('\n')
    });
    var blurQuad = new THREE.Mesh(quadGeo, blurMat);
    blurQuad.frustumCulled = false;
    var blurScene = new THREE.Scene();
    blurScene.add(blurQuad);
    var gradeQuad = new THREE.Mesh(quadGeo, gradeMat);
    gradeQuad.frustumCulled = false;
    var gradeScene = new THREE.Scene();
    gradeScene.add(gradeQuad);
    composer = {
      enabled: QUALITY[gfxTier].composer && rendererCanPost,
      sceneRT: sceneRT, blurRT: blurRT,
      blurMat: blurMat, gradeMat: gradeMat,
      blurScene: blurScene, gradeScene: gradeScene, quadCam: quadCam,
      velocity: new THREE.Vector2(0, 0), strength: 0,
      passes: ['scene', 'motion-blur', 'colour-grade'],
      lastPasses: [], width: 2, height: 2
    };
  })();
  function renderFrame() {
    if (!composer || !composer.enabled || !rendererCanPost) {
      renderer.render(scene, camera);
      if (composer) composer.lastPasses = ['direct'];
      return;
    }
    var prevTone = renderer.toneMapping;
    if (THREE.NoToneMapping != null) renderer.toneMapping = THREE.NoToneMapping;
    composer.lastPasses = [];
    renderer.setRenderTarget(composer.sceneRT);
    renderer.render(scene, camera);
    composer.lastPasses.push('scene');
    var srcRT = composer.sceneRT;
    if (composer.strength > 0.004 && QUALITY[gfxTier].blurTaps > 0) {
      composer.blurMat.uniforms.tDiffuse.value = composer.sceneRT.texture;
      composer.blurMat.uniforms.uVelocity.value.copy(composer.velocity);
      composer.blurMat.uniforms.uStrength.value = composer.strength;
      composer.blurMat.uniforms.uTaps.value = QUALITY[gfxTier].blurTaps;
      renderer.setRenderTarget(composer.blurRT);
      renderer.render(composer.blurScene, composer.quadCam);
      composer.lastPasses.push('motion-blur');
      srcRT = composer.blurRT;
    }
    composer.gradeMat.uniforms.tDiffuse.value = srcRT.texture;
    renderer.setRenderTarget(null);
    renderer.render(composer.gradeScene, composer.quadCam);
    composer.lastPasses.push('colour-grade');
    renderer.toneMapping = prevTone;
  }

  function resetBails() {
    [stumpsFar, stumpsNear].forEach(function (s) {
      s.bails.forEach(function (b) {
        b.flying = false;
        b.mesh.position.copy(b.home);
        b.mesh.rotation.set(0, 0, Math.PI / 2);
      });
      s.stumps.forEach(function (stump) { stump.rotation.z = 0; });
    });
  }
  function breakStumps(set, dirZ) {
    set.bails.forEach(function (b, i) {
      b.flying = true;
      b.vel.set((i === 0 ? -1 : 1) * (0.7 + Math.random() * 0.6),
        2.6 + Math.random(), dirZ * (2.2 + Math.random() * 1.4));
      b.spin = (i === 0 ? -1 : 1) * (7 + Math.random() * 5);
    });
    set.stumps[1].rotation.z = 0.16;
    set.stumps[2].rotation.z = 0.07;
  }
  function updateBails(state, now, dt) {
    var out = state.outcome;
    var elapsed = now - (state.phaseStart || now);
    var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
    if (state.phase === 'outcome' && out && !state.interactive && !outcomeHandled) {
      if (out.dismissal === 'bowled' && ot >= 0.27) {
        outcomeHandled = true;
        breakStumps(stumpsFar, -1);
      } else if (out.dismissal === 'runout' && ot >= 0.72 && outcomePlan) {
        outcomeHandled = true;
        if (outcomePlan.runoutEnd === 'striker') breakStumps(stumpsFar, -1);
        else breakStumps(stumpsNear, 1);
        shake = Math.max(shake, 0.45);
      }
    }
    [stumpsFar, stumpsNear].forEach(function (set) {
      set.bails.forEach(function (b) {
        if (!b.flying) return;
        b.vel.y -= 9.8 * dt;
        b.mesh.position.addScaledVector(b.vel, dt);
        b.mesh.rotation.x += b.spin * dt;
        if (b.mesh.position.y < 0.03) {
          b.mesh.position.y = 0.03;
          b.vel.set(0, 0, 0);
          b.flying = false;
        }
      });
    });
  }

  function outcomeSignature(state) {
    var out = state.outcome || {};
    return [out.runs, out.dismissal, out.extra, state.shotDirection,
      state.shotId, out.sector, state.sector].join('|');
  }
  function swapStrikers() {
    var tmp = strikerObj; strikerObj = nonStrikerObj; nonStrikerObj = tmp;
  }
  function applyPendingSwap() {
    if (!swapPending) return;
    swapStrikers();
    swapPending = false;
    appliedSwapKey = outcomeKey;
  }
  var blankTemplate = blankPose();
  function resetCastForReplay(state) {
    strikerObj.root.position.set(strikerBaseX(state), 0, POS.striker.z);
    strikerObj.root.rotation.set(0, 0, 0);
    nonStrikerObj.root.position.copy(POS.nonStriker);
    nonStrikerObj.root.rotation.set(0, Math.PI, 0);
    bowler.root.position.copy(POS.bowlerMark);
    bowler.root.rotation.set(0, Math.PI, 0);
    keeper.root.position.copy(POS.keeper);
    keeper.root.rotation.set(0, 0, 0);
    slip.root.position.copy(slip.home);
    slip.root.rotation.set(0, slip.homeRotY, 0);
    umpire.root.position.copy(POS.umpire);
    umpire.root.rotation.set(0, Math.PI, 0);
    fielders.forEach(function (f) {
      f.root.position.copy(f.home);
      f.root.rotation.set(0, f.homeRotY, 0);
    });
    cast.forEach(function (player) {
      copyPose(player.pose, blankTemplate);
      copyPose(player.targetPose, blankTemplate);
    });
    controlledFielder = null;
    fieldingRing.visible = false;
    clearTrail();
    resetBails();
    outcomeHandled = false;
    shake = 0;
  }
  function applyReplayLook(dt) {
    var target = replayInfo.active ? 1 : 0;
    replayInfo.blend += (target - replayInfo.blend) * (1 - Math.exp(-dt * 3.6));
    var b = replayInfo.blend;
    hemi.intensity = lerp(LIGHT_BASE.hemi, LIGHT_BASE.hemi * 0.72, b);
    sun.intensity = lerp(LIGHT_BASE.sun, LIGHT_BASE.sun * 0.88, b);
    fill.intensity = lerp(LIGHT_BASE.fill, LIGHT_BASE.fill * 1.25, b);
    rim.intensity = lerp(LIGHT_BASE.rim, LIGHT_BASE.rim * 1.35, b);
    pitchLight.intensity = lerp(LIGHT_BASE.pitch, LIGHT_BASE.pitch * 0.8, b);
    scene.fog.density = lerp(QUALITY[gfxTier].fog, QUALITY[gfxTier].fog * 1.45, b);
    scene.fog.color.lerpColors(fogBaseColor, fogReplayColor, b);
    if (renderer.toneMappingExposure != null) {
      renderer.toneMappingExposure = lerp(LIGHT_BASE.exposure, LIGHT_BASE.exposure * 0.9, b);
    }
  }

  function draw(state, now) {
    if (typeof document !== 'undefined' && document.hidden) { prevNow = now; return; }
    var rawFrameMs = prevNow ? (now - prevNow) : 16.7;
    var dt = prevNow ? clamp(rawFrameMs / 1000, 0.001, 0.05) : 0.016;
    prevNow = now;
    gfxWatchdog(rawFrameMs);
    lastNow = now;
    applyTeams(state);
    if (state.pitch !== undefined || state.pitchType !== undefined) setPitch(state);
    if (state.fieldPreset && state.fieldPreset !== currentFieldId) {
      applyFieldPreset(state.fieldPreset);
    }
    var isReplay = state.phase === 'replay' || state.replay === true;
    if (isReplay) updateScreen('REPLAY', state.scoreText || state.scoreSub || '');
    else if (state.scoreText) updateScreen(state.scoreText, state.scoreSub || '');

    if (state.matchKey && state.matchKey !== lastMatchKey) {
      lastMatchKey = state.matchKey;
      strikerObj = striker; nonStrikerObj = nonStriker;
      striker.root.position.copy(POS.striker);
      nonStriker.root.position.copy(POS.nonStriker);
      resetBails();
      outcomePlan = null;
      planSignature = '';
      swapPending = false;
      appliedSwapKey = null;
      controlledFielder = null;
    }

    /* Build the effective state. Replay re-animates run-up ->
       delivery -> outcome on a virtual slow-motion timeline driven
       by replay progress (elapsed / outcomeMs), never by the
       original wall-clock outcome timing. Interactive maps onto the
       outcome choreography with the ball held at the fielder. */
    var es = viewState;
    for (var key in es) delete es[key];
    for (var key2 in state) es[key2] = state[key2];
    var virtualNow = now;
    replayInfo.active = isReplay;
    if (isReplay) {
      var replayMs = state.outcomeMs || 5200;
      var replayElapsed = now - (state.phaseStart || now);
      var p = clamp(replayElapsed / replayMs, 0, 1);
      var epoch = state.phaseStart || now;
      var vPhase, segElapsed, segMs;
      if (p < 0.14) { vPhase = 'runup'; segMs = 800; segElapsed = (p / 0.14) * segMs; virtualNow = epoch + segElapsed; }
      else if (p < 0.42) { vPhase = 'delivery'; segMs = 1500; segElapsed = ((p - 0.14) / 0.28) * segMs; virtualNow = epoch + 800 + segElapsed; }
      else { vPhase = 'outcome'; segMs = 2900; segElapsed = ((p - 0.42) / 0.58) * segMs; virtualNow = epoch + 2300 + segElapsed; }
      es.phase = vPhase;
      es.phaseStart = virtualNow - segElapsed;
      es.runupMs = 800;
      es.deliveryMs = 1500;
      es.outcomeMs = 2900;
      es.swingContactAt = epoch + 2300;
      es.swingStartedAt = epoch + 2300 - 190;
      es.replay = true;
      es.interactive = false;
      es.fielding = null;
      es.showTimingRing = false;
      es.showAimMarker = false;
      es.showLandingMarker = false;
      if (!es.outcome) es.outcome = { runs: 0, wicket: false, dismissal: null, extra: null };
      replayInfo.progress = p;
      replayInfo.virtualPhase = vPhase;
    } else {
      replayInfo.progress = 0;
      replayInfo.virtualPhase = '';
      if (state.phase === 'interactive') {
        es.phase = 'outcome';
        es.interactive = true;
        if (!es.outcome) {
          es.outcome = { runs: state.runsCompleted || 0, wicket: false, dismissal: null, extra: null };
        }
        if (!es.outcomeMs) es.outcomeMs = 3200;
      }
    }
    interactiveActive = !isReplay && !!es.interactive && es.phase === 'outcome';

    /* Replay entry: reset the cast, replan, pick the replay angle,
       and undo an already-applied striker swap so the right batsman
       faces again (it is re-applied when the replay ends). */
    var replayKey = isReplay
      ? String(state.outcomeSeq != null ? state.outcomeSeq : '') + '|' + (state.phaseStart || '')
      : '';
    if (isReplay && replayKey !== lastReplayKey) {
      lastReplayKey = replayKey;
      replayCutPending = true;
      resetCastForReplay(state);
      if (appliedSwapKey !== null && appliedSwapKey === outcomeKey) {
        swapStrikers();
        swapPending = true;
        appliedSwapKey = null;
      }
      outcomePlan = planOutcome(es);
      planSignature = outcomeSignature(es);
      replayInfo.kind = outcomePlan.kind;
      replayInfo.angle = outcomePlan.kind === 'six' || outcomePlan.kind === 'caught' ||
          outcomePlan.kind === 'four' ? 'high-wide'
        : outcomePlan.kind === 'bowled' || outcomePlan.kind === 'lbw' ||
          outcomePlan.kind === 'keeper' ? 'stump-cam'
        : outcomePlan.kind === 'runout' ? 'side-tracking' : 'side-on';
    }
    if (!isReplay) lastReplayKey = '';
    if (isReplay && outcomePlan) replayInfo.kind = outcomePlan.kind;

    /* Outcome planning / replanning. A changed outcome core during
       the outcome window (e.g. interactive decision resolves to a
       run-out) replans in place; the striker swap is deferred until
       any replay of this ball has finished. */
    var seqChanged = state.outcomeSeq != null && state.outcomeSeq !== lastOutcomeSeq;
    var newOutcome = !isReplay && es.phase === 'outcome' &&
      (lastPhase !== 'outcome' || seqChanged);
    var sig = es.phase === 'outcome' ? outcomeSignature(es) : '';
    var sigChanged = !isReplay && es.phase === 'outcome' && !!outcomePlan &&
      lastPhase === 'outcome' && sig !== planSignature;
    if (newOutcome || sigChanged) {
      if (newOutcome && swapPending &&
          (seqChanged || lastPhase === 'idle' || lastPhase === 'runup' || lastPhase === 'delivery')) {
        applyPendingSwap(); // previous ball's crossing completes first
      }
      if (newOutcome) {
        lastOutcomeSeq = state.outcomeSeq != null ? state.outcomeSeq : lastOutcomeSeq + 1;
        outcomeKey = lastOutcomeSeq;
      }
      outcomePlan = planOutcome(es);
      planSignature = sig;
      outcomeHandled = false;
      resetBails();
      var out0 = es.outcome || {};
      if (!es.interactive && (out0.runs === 6 || isWicketOutcome(out0))) {
        shake = out0.runs === 6 ? 0.9 : 0.65;
      }
      swapPending = !!(outcomePlan.runBetween && (out0.runs || 0) % 2 === 1);
    }
    if (es.phase !== lastPhase) {
      if (lastPhase === 'outcome' && es.phase !== 'outcome' && !isReplay) {
        applyPendingSwap();
        resetBails();
      }
      if ((es.phase === 'idle' || es.phase === 'runup') && !isReplay) resetBails();
      if (es.phase !== 'outcome') runState.mode = 'none';
      lastPhase = es.phase;
    }

    applyIdentities(es);
    updateCast(es, virtualNow, dt);

    /* Ball position by (virtual) phase. */
    var phase = es.phase;
    var elapsed = virtualNow - (es.phaseStart || virtualNow);
    ballPrev.copy(ballPos);
    if (phase === 'delivery') {
      var pts = deliveryPoints(es.delivery);
      deliveryBallAt(es.delivery, pts, clamp(elapsed / (es.deliveryMs || 1100), 0, 1), ballPos);
    } else if (phase === 'outcome') {
      var otBall = clamp(elapsed / (es.outcomeMs || 2400), 0, 1);
      outcomeBallAt(es, otBall, ballPos);
      if (interactiveActive && outcomePlan && otBall > 0.5) {
        // Fielder picks up and holds; ball then rides in his hand.
        var holder = controlledFielder || outcomePlan.chaser;
        if (holder) {
          var holderDist = Math.hypot(holder.root.position.x - outcomePlan.target.x,
            holder.root.position.z - outcomePlan.target.z);
          if (holderDist < 1.7) outcomePlan.pickedUp = true;
          if (outcomePlan.pickedUp) {
            ballPos.set(
              holder.root.position.x + Math.sin(holder.root.rotation.y) * 0.45,
              0.88,
              holder.root.position.z + Math.cos(holder.root.rotation.y) * 0.45);
          }
        }
      }
    } else {
      // In the bowler's hand (idle bounce / run-up until release).
      tmpA.copy(bowler.pose.handR);
      bowler.root.updateMatrixWorld();
      ballPos.copy(bowler.root.localToWorld(tmpA));
      if (phase === 'idle' && Math.sin(virtualNow * 0.006) > 0.86) ballPos.y = 0.06;
    }
    ball.position.copy(ballPos);
    var ballSpeed = ballPos.distanceTo(ballPrev) / Math.max(dt, 0.001);
    ballVel.subVectors(ballPos, ballPrev).divideScalar(Math.max(dt, 0.001));
    var ballInfo = variationOf(es.delivery);
    var spinRate = ballInfo.slower ? 1.2 : ballInfo.spin ? 3.4 : 2.4;
    ball.rotation.x -= ballSpeed * dt * spinRate;
    ball.rotation.z += ballSpeed * dt * 0.7 *
      (ballInfo.spin || ballInfo.seam || ballInfo.swing || 1);
    // Contact shadow blob: tight + dark near the turf, wide + faint high.
    ballShadow.position.set(ballPos.x, 0.035, ballPos.z);
    var shadowScale = clamp(1.15 - ballPos.y * 0.07, 0.35, 1.15);
    ballShadow.scale.set(shadowScale, shadowScale, 1);
    ballShadow.material.opacity = clamp(0.46 - ballPos.y * 0.035, 0.08, 0.46);
    trail.material.opacity = clamp(0.25 + ballSpeed * 0.02, 0.25, 0.75);
    updateTrail(ballPos, phase === 'delivery' || phase === 'outcome');
    updateBails(es, virtualNow, dt);

    /* Bowler aim marker + striker guard indicator. */
    if (es.showAimMarker && es.aim) {
      var aimPts = deliveryPoints({ aimX: es.aim.x, aimY: es.aim.y, type: 'fast' });
      aimMarker.visible = true;
      aimMarker.position.set(aimPts.bounce.x, 0.05, aimPts.bounce.z);
      var aimPulse = 1 + Math.sin(now * 0.01) * 0.14;
      aimMarker.scale.set(aimPulse, 1, aimPulse);
      aimRing.material.color.set(
        es.aim.y < 0.14 ? 0xef476f : es.aim.y > 0.72 ? 0xffb703 : 0x2ec4b6);
    } else {
      aimMarker.visible = false;
    }
    guardMarker.position.set(strikerBaseX(es), 0.045, POS.striker.z);
    guardMarker.material.color.set((es.creaseX || 0) < -0.3 ? 0xef476f : 0x7ec8e3);
    guardMarker.material.opacity = es.menuMode || isReplay ? 0 : 0.75;

    /* Landing marker + timing ring. */
    var delivery = es.delivery;
    if (delivery && (phase === 'runup' || phase === 'delivery' || es.showLandingMarker) && !isReplay) {
      var dpts = deliveryPoints(delivery);
      landingMarker.position.set(dpts.bounce.x, 0.04, dpts.bounce.z);
      var pulse = 1 + Math.sin(now * 0.012) * 0.12;
      landingMarker.scale.set(pulse, pulse, 1);
      if (phase === 'delivery') {
        var bt = clamp(elapsed / (es.deliveryMs || 1100), 0, 1);
        landingMarker.material.opacity = bt < dpts.bounceT ? 0.85 : Math.max(0, 0.85 - (bt - dpts.bounceT) * 4);
      } else {
        landingMarker.material.opacity = 0.4 + Math.sin(now * 0.008) * 0.15;
      }
      landingMarker.material.color.set(
        delivery.length === 'yorker' ? 0xef476f
        : delivery.length === 'short' ? 0xffb703
        : delivery.length === 'full' ? 0x2ec4b6 : 0xffd166);
    } else {
      landingMarker.material.opacity = 0;
    }
    if (phase === 'delivery' && es.showTimingRing) {
      var cpts = deliveryPoints(delivery);
      var tt = clamp(elapsed / (es.deliveryMs || 1100), 0, 1);
      timingRing.position.copy(cpts.contact);
      timingRing.lookAt(camera.position);
      var ringScale = lerp(1.05, 0.085, easeInOut(tt));
      timingRing.scale.set(ringScale, ringScale, 1);
      timingRing.material.opacity = 0.92;
      timingRing.material.color.set(tt > 0.84 ? 0xffb703 : 0xffffff);
    } else {
      timingRing.material.opacity = 0;
    }

    /* V6 crowd wave (GPU), emissive lighting animation, atmosphere
       uniforms and confetti. Excitement drives all of them. */
    var excitement = clamp(es.excitement || 0, 0, 1);
    excitement = Math.max(excitement, currentCelebration.excitement);
    if (isReplay) excitement = Math.max(excitement, 0.45);
    var tSec = now / 1000;
    crowdUniforms.forEach(function (u) {
      u.uTime.value = tSec * (0.55 + excitement * 1.5);
      u.uAmp.value = 0.07 + excitement * 0.3;
    });
    grassUniforms.forEach(function (u) { u.uTime.value = tSec; u.uAmp.value = 1; });
    flagUniforms.forEach(function (u) {
      u.uTime.value = tSec * (1 + excitement); u.uAmp.value = 1;
    });
    for (var bi = 0; bi < boardMats.length; bi++) {
      boardMats[bi].emissiveIntensity =
        0.5 + 0.3 * (0.5 + 0.5 * Math.sin(now * 0.0035 + bi * 0.9)) +
        excitement * 0.55;
    }
    if (ledMat) {
      ledMat.emissiveIntensity = 0.85 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.004)) + excitement * 0.9;
      ledMat.emissive.setHSL(0.58 + 0.07 * Math.sin(now * 0.0006), 0.85, 0.55);
    }
    if (boundaryStripMat) {
      boundaryStripMat.emissiveIntensity =
        1 + 0.7 * (0.5 + 0.5 * Math.sin(now * 0.006)) + excitement * 1.6;
      boundaryStripMat.emissive.setHSL(
        0.1 + 0.45 * excitement + 0.03 * Math.sin(now * 0.001), 0.95, 0.55);
    }
    if (lampMatRef) lampMatRef.emissiveIntensity = 3 + excitement * 1.1;
    if (screenMat) screenMat.emissiveIntensity = 1.1 + excitement * 0.7;
    // LED bails flash when a wicket falls / bails are flying.
    var bailFlash = 0;
    [stumpsFar, stumpsNear].forEach(function (set) {
      set.bails.forEach(function (b) { if (b.flying) bailFlash = 1; });
    });
    if (es.outcome && isWicketOutcome(es.outcome) && phase === 'outcome') bailFlash = 1;
    bailMats.forEach(function (m) {
      m.emissiveIntensity = bailFlash
        ? 2.6 + 1.8 * Math.sin(now * 0.04) : 0.25;
    });
    for (var gi = 0; gi < towerGlows.length; gi++) {
      towerGlows[gi].material.opacity = 0.68 + 0.09 * Math.sin(now * 0.002 + gi * 1.7) + excitement * 0.12;
    }
    if (screenGlow) screenGlow.material.opacity = 0.16 + excitement * 0.3;
    shaftMats.forEach(function (m) { m.uniforms.uTime.value = tSec; });
    hazeMats.forEach(function (m) { m.uniforms.uTime.value = tSec; });
    if (dustPoints) dustPoints.material.uniforms.uTime.value = tSec;
    if (reflector) reflector.material.uniforms.uTime.value = tSec;
    if (composer) composer.gradeMat.uniforms.uTime.value = tSec;
    // Confetti rain during celebrations (instanced, deterministic).
    if (confettiMesh) {
      var showConfetti = excitement > 0.62 && QUALITY[gfxTier].confetti > 0;
      confettiMesh.visible = showConfetti;
      if (showConfetti) {
        var dummy = confettiMesh.userData.dummy ||
          (confettiMesh.userData.dummy = new THREE.Object3D());
        var seeds = confettiMesh.userData.seeds;
        for (var cfi = 0; cfi < confettiMesh.count; cfi++) {
          var seed = seeds[cfi];
          var fall = (seed.h + tSec * 0.09 * seed.spin) % 1;
          dummy.position.set(
            Math.cos(seed.a) * seed.r + Math.sin(tSec + seed.drift) * 1.6,
            16 - fall * 16,
            Math.sin(seed.a) * seed.r + Math.cos(tSec * 0.8 + seed.drift) * 1.6);
          dummy.rotation.set(tSec * seed.spin + seed.drift,
            tSec * seed.spin * 0.7, seed.a);
          dummy.updateMatrix();
          confettiMesh.setMatrixAt(cfi, dummy.matrix);
        }
        if (confettiMesh.instanceMatrix) confettiMesh.instanceMatrix.needsUpdate = true;
      }
    }

    applyReplayLook(dt);
    var prevCamX = camPos.x, prevCamY = camPos.y, prevCamZ = camPos.z;
    var prevTgtX = camTarget.x, prevTgtY = camTarget.y, prevTgtZ = camTarget.z;
    updateCamera(es, virtualNow, dt);
    /* Motion-blur velocity: camera pan (target swing) + ball screen
       motion. Replay slow-mo scales it right down. */
    if (composer) {
      var panX = (camTarget.x - prevTgtX) * 0.012 +
        (camPos.x - prevCamX) * 0.004;
      var panY = (camTarget.y - prevTgtY) * 0.012 +
        (camPos.y - prevCamY) * 0.004;
      tmpE.copy(ballPos).project(camera);
      var ballVelX = composer.prevBallNdc
        ? (tmpE.x - composer.prevBallNdc.x) * 0.5 : 0;
      var ballVelY = composer.prevBallNdc
        ? (tmpE.y - composer.prevBallNdc.y) * 0.5 : 0;
      composer.prevBallNdc = composer.prevBallNdc || { x: 0, y: 0 };
      composer.prevBallNdc.x = tmpE.x;
      composer.prevBallNdc.y = tmpE.y;
      var moving = phase === 'delivery' || phase === 'outcome';
      composer.velocity.set(
        clamp(panX + (moving ? ballVelX * 0.35 : 0), -0.06, 0.06),
        clamp(panY + (moving ? ballVelY * 0.35 : 0), -0.06, 0.06));
      var speed = Math.hypot(composer.velocity.x, composer.velocity.y);
      composer.strength = clamp(speed * 14, 0, 1) *
        QUALITY[gfxTier].blur * (isReplay ? 0.3 : 1);
      composer.ballSpeed = ballSpeed;
    }
    updateReflection();
    renderFrame();
  }

  function resize(w, h) {
    viewW = w; viewH = h;
    // Pixel-ratio cap by quality tier (tighter on large canvases).
    var dprCap = Math.min(QUALITY[gfxTier].dpr, w * h > 1600000 ? 1.5 : 1.75);
    var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, dprCap);
    if (renderer.setPixelRatio) renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    // Post + reflection targets track the drawing buffer.
    var bw = Math.max(2, Math.round(w * dpr)), bh = Math.max(2, Math.round(h * dpr));
    if (composer) {
      composer.width = bw; composer.height = bh;
      composer.sceneRT.setSize(bw, bh);
      composer.blurRT.setSize(Math.max(2, bw >> 1), Math.max(2, bh >> 1));
      composer.gradeMat.uniforms.uResolution.value.set(bw, bh);
    }
    if (reflector && QUALITY[gfxTier].reflection) {
      var rs = QUALITY[gfxTier].reflection;
      if (reflector.rt.width !== rs) reflector.rt.setSize(rs, rs / 2);
    }
    if (dustPoints) dustPoints.material.uniforms.uPixelRatio.value = dpr;
    if (dustPoints && dustPoints.geometry.setDrawRange) {
      dustPoints.geometry.setDrawRange(0, QUALITY[gfxTier].dust);
    }
  }
  // Apply the starting tier now that every system exists.
  applyQuality(gfxTier, 'init');
  function graphicsInfo() {
    var instanced = [], totalInstances = 0, visibleMeshes = 0, pbrCount = 0;
    scene.traverse(function (o) {
      if (o.isMesh && o.visible !== false) visibleMeshes++;
      if (o.isInstancedMesh) {
        instanced.push({ name: o.userData.gfxName || 'instanced',
          count: o.count, allocated: o.userData.allocated || o.count });
        totalInstances += o.count;
      }
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial &&
          o.material.roughnessMap && o.material.normalMap) pbrCount++;
    });
    return {
      quality: getQuality(),
      instanced: instanced,
      totalInstances: totalInstances,
      drawCallsEstimate: visibleMeshes,
      pbrMaterials: pbrCount,
      envApplied: envApplied,
      fog: { type: 'FogExp2', density: scene.fog ? scene.fog.density : 0 },
      shafts: shaftMeshes.length,
      hazeLayers: hazeMeshes.filter(function (m) { return m.visible; }).length,
      dust: dustPoints ? QUALITY[gfxTier].dust : 0,
      reflection: reflector ? {
        enabled: QUALITY[gfxTier].reflection > 0,
        size: QUALITY[gfxTier].reflection,
        every: QUALITY[gfxTier].reflectionEvery,
        updates: reflector.updates,
        strength: reflector.material.uniforms.uStrength.value
      } : null,
      composer: composer ? {
        enabled: composer.enabled, passes: composer.passes.slice(),
        lastPasses: composer.lastPasses.slice(),
        blurStrength: composer.strength,
        blurTaps: QUALITY[gfxTier].blurTaps,
        velocity: { x: composer.velocity.x, y: composer.velocity.y },
        grade: {
          saturation: composer.gradeMat.uniforms.uSaturation.value,
          contrast: composer.gradeMat.uniforms.uContrast.value,
          vignette: composer.gradeMat.uniforms.uVignette.value,
          grain: composer.gradeMat.uniforms.uGrain.value
        }
      } : null,
      emissive: {
        boards: boardMats.map(function (m) { return m.emissiveIntensity; }),
        led: ledMat ? ledMat.emissiveIntensity : 0,
        boundaryStrip: boundaryStripMat ? boundaryStripMat.emissiveIntensity : 0,
        lamps: lampMatRef ? lampMatRef.emissiveIntensity : 0,
        screen: screenMat ? screenMat.emissiveIntensity : 0,
        bails: bailMats.map(function (m) { return m.emissiveIntensity; })
      }
    };
  }

  return {
    draw: draw,
    resize: resize,
    setCameraMode: function (mode) {
      if (['broadcast', 'batting', 'wide'].indexOf(mode) >= 0) cameraMode = mode;
      return cameraMode;
    },
    cycleCamera: function () {
      var modes = ['broadcast', 'batting', 'wide'];
      cameraMode = modes[(modes.indexOf(cameraMode) + 1) % modes.length];
      return cameraMode;
    },
    getCameraMode: function () { return cameraMode; },
    setPitch: setPitch,
    getPitch: getPitch,
    setQuality: setQuality,
    getQuality: getQuality,
    graphicsInfo: graphicsInfo,
    triggerCelebration: triggerCelebration,
    getCelebration: getCelebration,
    variationOf: variationOf,
    dispose: function () {
      scene.traverse(function (o) {
        if (o.geometry && o.geometry.dispose) o.geometry.dispose();
        var mats = Array.isArray(o.material) ? o.material
          : o.material ? [o.material] : [];
        mats.forEach(function (m) {
          ['map', 'roughnessMap', 'normalMap', 'emissiveMap'].forEach(function (k) {
            if (m[k] && m[k].dispose) m[k].dispose();
          });
          if (m.dispose) m.dispose();
        });
      });
      if (composer) { composer.sceneRT.dispose(); composer.blurRT.dispose(); }
      if (reflector) reflector.rt.dispose();
      if (scene.environment && scene.environment.dispose) scene.environment.dispose();
      if (renderer.dispose) renderer.dispose();
    },
    _test: {
      scene: scene, camera: camera, renderer: renderer, cast: cast,
      ball: ball, bowler: bowler,
      getStriker: function () { return strikerObj; },
      getOutcomePlan: function () { return outcomePlan; },
      deliveryPoints: deliveryPoints, planOutcome: planOutcome,
      FIELD_PRESETS: FIELD_PRESETS, applyFieldPreset: applyFieldPreset,
      getFieldId: function () { return currentFieldId; },
      fielders: fielders, slip: slip, keeper: keeper, umpire: umpire,
      aimMarker: aimMarker, guardMarker: guardMarker,
      fieldingRing: fieldingRing, ballShadow: ballShadow,
      stumpsFar: stumpsFar, stumpsNear: stumpsNear,
      getBallPos: function () { return ballPos; },
      getReplay: function () {
        return {
          active: replayInfo.active, progress: replayInfo.progress,
          angle: replayInfo.angle, virtualPhase: replayInfo.virtualPhase,
          kind: replayInfo.kind, blend: replayInfo.blend
        };
      },
      getFielding: function () {
        return {
          controlled: controlledFielder,
          ringVisible: fieldingRing.visible,
          diving: lastNow - diveStart <= 700,
          diveCount: diveCount, quality: fieldingQuality
        };
      },
      getControlledFielder: function () { return controlledFielder; },
      getRunState: function () {
        return { mode: runState.mode, frac: runState.frac, total: runState.total, facing: runState.facing };
      },
      isInteractive: function () { return interactiveActive; },
      variationOf: variationOf,
      sampleDelivery: sampleDelivery,
      deliveryBallAt: deliveryBallAt,
      getPitch: getPitch, setPitch: setPitch,
      pitchMat: pitchMat, groundMat: groundMat, apronMat: apronMat,
      pitchCracks: pitchCracks, pitchSheen: pitchSheen,
      getCelebration: getCelebration,
      triggerCelebration: triggerCelebration,
      getCameraState: function () {
        return {
          mode: cameraMode, fov: camFov,
          pos: { x: camPos.x, y: camPos.y, z: camPos.z },
          target: { x: camTarget.x, y: camTarget.y, z: camTarget.z },
          portrait: viewW < viewH
        };
      },
      getIdentity: function (role) {
        var player = role === 'bowler' ? bowler
          : role === 'nonStriker' ? nonStrikerObj : strikerObj;
        return player.identity;
      },
      getStrikerHandedness: function () { return strikerHandedness; },
      graphics: graphicsInfo,
      setQuality: setQuality,
      getQuality: getQuality,
      QUALITY: QUALITY,
      reflector: reflector,
      composer: composer,
      crowdMesh: crowdMesh,
      confettiMesh: confettiMesh,
      shaftMeshes: shaftMeshes,
      hazeMeshes: hazeMeshes,
      dustPoints: dustPoints,
      boardMats: boardMats,
      bailMats: bailMats
    }
  };
}
