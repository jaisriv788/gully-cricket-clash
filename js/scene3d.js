/* Gully Cricket Clash — scene3d.js (v2)
   Real-time 3D broadcast scene built with Three.js: perspective stadium,
   jointed procedural players (run-up, delivery stride, shot swings,
   keeper takes, fielder chases, running between wickets), a damped
   broadcast camera that tracks the ball, and outcome-consistent ball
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
  scene.fog = new THREE.Fog(0x27355c, 105, 260);
  var camera = new THREE.PerspectiveCamera(47, 1.6, 0.1, 500);
  camera.position.set(2.4, 8, 29);

  var hemi = new THREE.HemisphereLight(0xbcd3ff, 0x2c5a34, 0.95);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffe3b3, 2.0);
  sun.position.set(34, 46, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 8; sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  var fill = new THREE.DirectionalLight(0x9fc0ff, 0.5);
  fill.position.set(-30, 26, -34);
  scene.add(fill);

  /* ---------------- procedural canvas textures ---------------- */
  function canvasTexture(w, h, draw) {
    try {
      if (typeof document === 'undefined') throw new Error('no dom');
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      var tex = new THREE.CanvasTexture(c);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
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
    for (var i = 0; i < 9000; i++) {
      c.fillStyle = 'rgba(' + (20 + rnd() * 60) + ',' + (110 + rnd() * 70) + ',' + (30 + rnd() * 40) + ',0.35)';
      c.fillRect(rnd() * w, rnd() * h, 2.2, 3.5);
    }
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
    for (var i = 0; i < 2600; i++) {
      c.fillStyle = 'rgba(150,115,55,' + (0.08 + rnd() * 0.16) + ')';
      c.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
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
      for (var i = 0; i < 2600; i++) {
        c.fillStyle = palette[Math.floor(rnd() * palette.length)];
        c.globalAlpha = 0.55 + rnd() * 0.45;
        c.beginPath();
        c.arc(rnd() * w, y0 + 6 + rnd() * (h / 3 - 12), 1.6 + rnd() * 1.8, 0, Math.PI * 2);
        c.fill();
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

  /* ---------------- stadium ---------------- */
  var BOUNDARY_X = 60, BOUNDARY_Z = 66;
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
    var ground = new THREE.Mesh(
      new THREE.CircleGeometry(74, 64),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(1, 1.1, 1);
    ground.receiveShadow = true;
    scene.add(ground);
    // Apron beyond the rope.
    var apron = new THREE.Mesh(
      new THREE.CircleGeometry(96, 48),
      new THREE.MeshStandardMaterial({ color: 0x256b33, roughness: 1 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.03;
    apron.scale.set(1, 1.1, 1);
    scene.add(apron);

    // Pitch strip.
    var pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(3.05, 20.6),
      new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.02;
    pitch.receiveShadow = true;
    scene.add(pitch);

    // Boundary rope (ellipse tube).
    var ropePts = [];
    for (var i = 0; i <= 96; i++) {
      var a = (i / 96) * Math.PI * 2;
      ropePts.push(V3(Math.cos(a) * BOUNDARY_X, 0.09, Math.sin(a) * BOUNDARY_Z));
    }
    var rope = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts, true), 128, 0.075, 6, true),
      new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.7 })
    );
    scene.add(rope);

    // Ad boards around the boundary.
    var boards = [
      ['GULLY CLASH', '#ffb703', '#3a2400'], ['PLAY FREE', '#118ab2', '#ffffff'],
      ['NO SIGN-UP', '#ef476f', '#ffffff'], ['ROOM CODE', '#06d6a0', '#04302b'],
      ['BAT · BOWL · BRAG', '#7b2cbf', '#ffffff'], ['GULLY CLASH', '#e63946', '#ffffff']
    ];
    var boardGeo = new THREE.BoxGeometry(13, 1.05, 0.25);
    for (var b = 0; b < 30; b++) {
      var ang = (b / 30) * Math.PI * 2;
      var spec = boards[b % boards.length];
      var board = new THREE.Mesh(boardGeo, new THREE.MeshStandardMaterial({
        map: boardTexture(spec[0], spec[1], spec[2]), roughness: 0.85
      }));
      board.position.set(Math.cos(ang) * (BOUNDARY_X + 3.2), 0.55, Math.sin(ang) * (BOUNDARY_Z + 3.2));
      board.lookAt(0, 0.55, 0);
      scene.add(board);
    }

    // Sightscreens at both ends.
    [-1, 1].forEach(function (s) {
      var screen = new THREE.Mesh(
        new THREE.BoxGeometry(15, 6.5, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.9 })
      );
      screen.position.set(0, 3.25, s * (BOUNDARY_Z + 7));
      scene.add(screen);
    });

    // Tiered stands: three stepped rings with crowd texture.
    var standMat = new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 1, side: THREE.BackSide });
    [[86, 7, 5.5], [94, 14, 6.5], [103, 21.5, 7.5]].forEach(function (tier) {
      var ring = new THREE.Mesh(
        new THREE.CylinderGeometry(tier[0], tier[0] - 3, tier[2], 56, 1, true), standMat);
      ring.position.y = tier[1];
      ring.scale.set(1, 1, 1.08);
      scene.add(ring);
      var fascia = new THREE.Mesh(
        new THREE.TorusGeometry(tier[0] - 3, 0.32, 6, 64),
        new THREE.MeshStandardMaterial({ color: 0x2b4a7a, roughness: 0.8 })
      );
      fascia.rotation.x = Math.PI / 2;
      fascia.position.y = tier[1] - tier[2] / 2;
      fascia.scale.set(1, 1.08, 1);
      scene.add(fascia);
    });
    // Roof ring.
    var roof = new THREE.Mesh(
      new THREE.CylinderGeometry(112, 104, 3.2, 56, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.85, side: THREE.DoubleSide })
    );
    roof.position.y = 27.5;
    roof.scale.set(1, 1, 1.08);
    scene.add(roof);

    // Floodlight towers.
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x3a4a63, roughness: 0.7, metalness: 0.4 });
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6c8, emissive: 0xffedb5, emissiveIntensity: 2.4 });
    [[-58, -62], [58, -62], [-58, 62], [58, 62]].forEach(function (pos) {
      var tower = new THREE.Group();
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 30, 8), poleMat);
      pole.position.y = 15;
      tower.add(pole);
      var head = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.4, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x22314d, roughness: 0.8 }));
      head.position.y = 30.5;
      tower.add(head);
      var lampGeo = new THREE.SphereGeometry(0.3, 10, 8);
      for (var r = 0; r < 3; r++) for (var col = 0; col < 6; col++) {
        var lamp = new THREE.Mesh(lampGeo, lampMat);
        lamp.position.set(-2.6 + col * 1.04, 29.6 + r * 0.95, 0.36);
        tower.add(lamp);
      }
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, transparent: true, opacity: 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.scale.set(24, 24, 1);
      glow.position.y = 30.5;
      tower.add(glow);
      tower.position.set(pos[0], 0, pos[1]);
      tower.lookAt(0, 0, 0);
      scene.add(tower);
    });
  })();

  // Animated crowd points in the stands (subtle Mexican-wave bob).
  var crowdPoints, crowdBase, crowdPhase;
  (function buildCrowd() {
    var COUNT = 2400;
    var positions = new Float32Array(COUNT * 3);
    var colors = new Float32Array(COUNT * 3);
    crowdBase = new Float32Array(COUNT);
    crowdPhase = new Float32Array(COUNT);
    var rnd = seededRandom(1234);
    var palette = [0xf4d35e, 0xee964b, 0xfaf0ca, 0x90e0a8, 0x7ec8e3, 0xf28482, 0xffffff, 0xcdb4db];
    var col = new THREE.Color();
    for (var i = 0; i < COUNT; i++) {
      var tier = Math.floor(rnd() * 3);
      var radius = [84, 92, 101][tier] + rnd() * 2.5;
      var ang = rnd() * Math.PI * 2;
      var y = [4.5, 11.5, 19][tier] + rnd() * 4.5;
      positions[i * 3] = Math.cos(ang) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(ang) * radius * 1.08;
      crowdBase[i] = y;
      crowdPhase[i] = ang * 3 + rnd() * 2;
      col.setHex(palette[Math.floor(rnd() * palette.length)]);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    crowdPoints = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.85, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.95
    }));
    scene.add(crowdPoints);
  })();

  // Big screen in the stands (score text updated from game state).
  var screenCanvas = null, screenCtx = null, screenTex = null, screenText = '';
  (function buildScreen() {
    try {
      if (typeof document === 'undefined') return;
      screenCanvas = document.createElement('canvas');
      screenCanvas.width = 512; screenCanvas.height = 192;
      screenCtx = screenCanvas.getContext('2d');
      screenTex = new THREE.CanvasTexture(screenCanvas);
      if (THREE.SRGBColorSpace) screenTex.colorSpace = THREE.SRGBColorSpace;
    } catch (e) { screenTex = boardTexture('GULLY CLASH', '#051224', '#ffb703'); }
    var screen = new THREE.Mesh(
      new THREE.BoxGeometry(21, 7.8, 0.6),
      new THREE.MeshStandardMaterial({ map: screenTex, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 0.55 })
    );
    screen.position.set(0, 17.5, -97);
    scene.add(screen);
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

  function stdMat(color, rough) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.82 : rough });
  }

  function buildPlayer(opts) {
    opts = opts || {};
    var root = new THREE.Group();
    var mats = {
      jersey: stdMat(0x1b62c4), pants: stdMat(0x0f3f80), trim: stdMat(0xff9933),
      helmet: stdMat(0x0f3f80, 0.45), skin: stdMat(opts.skin || SKIN_TONES[1], 0.65),
      hair: stdMat(0x1d130c, 0.9), pad: stdMat(0xf3eedd, 0.9),
      glove: stdMat(0xf7f4ea, 0.85), shoe: stdMat(0xf2f2f2, 0.6),
      batWood: stdMat(0xe6c98c, 0.75), batGrip: stdMat(0x2b2b2b, 0.9)
    };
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
    // Back number.
    var numberTex = null;
    try {
      if (typeof document !== 'undefined' && opts.number) {
        var nc = document.createElement('canvas'); nc.width = nc.height = 128;
        var nctx = nc.getContext('2d');
        nctx.clearRect(0, 0, 128, 128);
        nctx.fillStyle = 'rgba(255,255,255,0.95)';
        nctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
        nctx.textAlign = 'center'; nctx.textBaseline = 'middle';
        nctx.fillText(String(opts.number), 64, 68);
        numberTex = new THREE.CanvasTexture(nc);
      }
    } catch (e) { numberTex = null; }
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
      var grilleMat = stdMat(0xd7dee8, 0.35);
      grilleMat.metalness = 0.6;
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
    if (opts.gloves) { parts.handL.scale.set(1, 1.25, 1.15); parts.handR.scale.set(1, 1.25, 1.15); }
    var pads = null;
    if (opts.pads) {
      pads = { L: mesh(GEO.pad, mats.pad), R: mesh(GEO.pad, mats.pad) };
      pads.L.scale.set(1.05, 1, 0.72);
      pads.R.scale.set(1.05, 1, 0.72);
    }
    // Bat (only shown for batsmen; posed separately from the hands).
    var bat = new THREE.Group();
    var blade = mesh(new THREE.CapsuleGeometry(0.058, 0.5, 4, 10), mats.batWood, bat);
    blade.position.y = -0.42;
    blade.scale.set(1, 1, 0.42);
    var sticker = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.052), mats.trim, bat);
    sticker.position.set(0, -0.42, 0.004);
    var handle = mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.3, 10), mats.batGrip, bat);
    handle.position.y = -0.02;
    bat.visible = !!opts.bat;
    root.add(bat);

    var player = {
      root: root, torso: torso, head: head, parts: parts, pads: pads, bat: bat, mats: mats,
      home: V3(), homeRotY: 0, role: opts.role || '',
      pose: null, // smoothed current pose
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

  function applyPose(player, pose) {
    var p = player.parts;
    player.torso.position.y = pose.hipY;
    player.torso.rotation.set(pose.lean, pose.twist, 0);
    player.head.rotation.set(pose.headPitch, pose.headYaw, 0);
    // Shoulder positions follow torso lean/twist.
    [-1, 1].forEach(function (side) {
      var isL = side < 0;
      shoulderTmp.set(side * 0.24, 0.52, 0);
      shoulderTmp.applyEuler(new THREE.Euler(pose.lean, pose.twist, 0));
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
    var stumpMat = stdMat(0xf2c14e, 0.6);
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
      var bail = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 8), stdMat(0xf7ead0, 0.7));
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
      new THREE.SphereGeometry(0.052, 20, 16),
      new THREE.MeshStandardMaterial({ color: 0xb52a1e, roughness: 0.42 })
    );
    body.castShadow = true;
    group.add(body);
    var seamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    [0, Math.PI / 2].forEach(function (rot) {
      var seam = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.0045, 6, 32), seamMat);
      seam.rotation.y = rot;
      group.add(seam);
    });
    scene.add(group);
    return group;
  })();
  // Ball trail (fading line of recent positions).
  var TRAIL_N = 22;
  var trailPositions = new Float32Array(TRAIL_N * 3);
  var trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  var trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
    color: 0xff8a75, transparent: true, opacity: 0.55
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  var trailHistory = [];
  function updateTrail(pos, active) {
    if (active) {
      trailHistory.push(pos.x, pos.y, pos.z);
      while (trailHistory.length > TRAIL_N * 3) trailHistory.splice(0, 3);
    } else if (trailHistory.length) {
      trailHistory.splice(0, 3);
    }
    var n = trailHistory.length / 3;
    for (var i = 0; i < TRAIL_N; i++) {
      var src = Math.max(0, n - TRAIL_N + i);
      trailPositions[i * 3] = n ? trailHistory[src * 3] : pos.x;
      trailPositions[i * 3 + 1] = n ? trailHistory[src * 3 + 1] : pos.y;
      trailPositions[i * 3 + 2] = n ? trailHistory[src * 3 + 2] : pos.z;
    }
    trailGeo.attributes.position.needsUpdate = true;
    trail.visible = n > 2;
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

  /* ---------------- delivery & outcome geometry ---------------- */
  function deliveryPoints(delivery) {
    var d = delivery || { line: 0, length: 'good', type: 'fast' };
    var aimX = typeof d.aimX === 'number' ? d.aimX : (d.line || 0) * 0.27;
    var aimY = typeof d.aimY === 'number' ? d.aimY
      : d.length === 'yorker' ? 0.05 : d.length === 'full' ? 0.27
      : d.length === 'short' ? 0.84 : 0.52;
    var bounceZ = lerp(-8.85, -1.9, clamp(aimY, 0, 1));
    var contactY = d.type === 'bouncer' ? 1.52
      : aimY < 0.14 ? 0.16
      : aimY < 0.38 ? 0.42
      : aimY < 0.68 ? (d.type === 'spin' ? 0.68 : 0.78)
      : 1.22;
    return {
      release: V3(-0.38, 2.14, 9.3),
      bounce: V3(aimX, 0.055, bounceZ),
      contact: V3(aimX * 1.04, contactY, -9.02),
      bounceT: clamp(0.88 - aimY * 0.36, 0.5, 0.9),
      aimX: aimX, aimY: aimY
    };
  }
  var ballPos = V3(-0.4, 1, 17);
  var ballPrev = ballPos.clone();
  function deliveryBallAt(delivery, pts, t, out) {
    var d = delivery || { line: 0, type: 'fast' };
    if (t < pts.bounceT) {
      var u = t / pts.bounceT;
      out.lerpVectors(pts.release, pts.bounce, u);
      // Gravity arc: released high, dipping to the pitch.
      out.y += Math.sin(u * Math.PI) * 0.22 - u * u * 0.1;
      if (d.type === 'fast' && !d.slower) out.x += Math.sin(u * Math.PI) * 0.16; // swing
      if (d.slower) out.y += Math.sin(u * Math.PI) * 0.3; // loopier slower ball
    } else {
      var v = (t - pts.bounceT) / (1 - pts.bounceT);
      out.lerpVectors(pts.bounce, pts.contact, v);
      out.y += Math.sin(v * Math.PI) * (d.type === 'bouncer' ? 0.34 : 0.1);
      if (d.type === 'spin') out.x += v * v * 0.34 * (d.line >= 0 ? -1 : 1); // turn
      else out.x += v * 0.05 * (d.line >= 0 ? 1 : -1); // seam
    }
    return out;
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
      : SHOT_SECTORS[state.shotId] != null ? SHOT_SECTORS[state.shotId]
      : dir === 'leg' ? 72 : dir === 'off' ? -52 : 0;
    var plan = {
      from: pts.contact.clone(), target: V3(0, 0.9, -12.4), arc: 1.2,
      kind: 'keeper', chaser: null, runBetween: false, catchAt: null, sector: sector
    };
    if (out.wicket && out.dismissal === 'bowled') {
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
    var flightEnd = plan.kind === 'six' ? 0.62 : plan.kind === 'caught' ? 0.58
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
    if (plan.kind === 'bowled') {
      // Deflects off the stumps toward the keeper.
      returnFrom.set(0, 0.42, -10.06);
      out.lerpVectors(returnFrom, returnTo, easeOut(v));
      out.y += Math.sin(v * Math.PI) * 0.5;
    } else if (plan.kind === 'lbw' || plan.kind === 'defend') {
      out.copy(plan.target);
      out.y = Math.max(0.055, plan.target.y * (1 - v * 2.2));
      if (v > 0.55 && plan.kind === 'defend') {
        var w = (v - 0.55) / 0.45;
        out.lerpVectors(plan.target, returnTo, easeOut(w));
        out.y += Math.sin(w * Math.PI) * 1.6;
      }
    } else if ((plan.kind === 'runs' || plan.kind === 'dot') && v > 0.42) {
      // Fielder picks up and throws back to the keeper.
      var w2 = (v - 0.42) / 0.58;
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
  var camPos = V3(2.4, 8, 29), camTarget = V3(0, 1.2, -5), camFov = 47;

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
      if (phase === 'outcome' && out && out.wicket && elapsed > 500) {
        // Appeal / celebration: both arms skyward with a little jump.
        var ap = smooth((elapsed - 500) / 350);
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
    batAxisTmp.set(0, 1, 0).applyEuler(new THREE.Euler(pose.batRotX, pose.batRotY, pose.batRotZ));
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
      var contactLocal = V3(
        pts.contact.x - (POS.striker.x + creaseX),
        pts.contact.y,
        pts.contact.z - POS.striker.z);
      if (shotId === 'late-cut' || shotId === 'fine-glance') contactLocal.z -= 0.14;
      swingB.batRotX = anim.rx; swingB.batRotZ = anim.rz; swingB.batRotY = -0.08;
      batAxisTmp.set(0, 1, 0).applyEuler(new THREE.Euler(anim.rx, -0.08, anim.rz));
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
      if (out.wicket && elapsed > 450) { // appeal with the bowler
        var ap = smooth((elapsed - 450) / 320);
        pose.handL.set(lerp(-0.1, -0.36, ap), lerp(0.95, 2.0, ap), 0.3);
        pose.handR.set(lerp(0.1, 0.36, ap), lerp(0.95, 2.0, ap), 0.3);
        pose.hipY += Math.abs(Math.sin(elapsed * 0.012)) * 0.08 * ap;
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
    if (state.phase === 'outcome' && out) {
      if (out.wicket && elapsed > 500) { // celebrate
        idlePose(pose, now, seed, 0);
        var ap = smooth((elapsed - 500) / 350);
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
    if (state.phase !== 'outcome' || !state.outcome || elapsed < 650) return;
    var out = state.outcome;
    var s = smooth((elapsed - 650) / 380);
    if (out.runs === 6) { // both arms up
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
      if (phase === 'outcome' && ot > 0.72 && !(out && out.wicket)) {
        desiredPos.lerp(POS.bowlerMark, smooth((ot - 0.72) / 0.28)); // walk back
      }
      movePlayer(bowler, desiredPos, Math.PI, dt, phase === 'outcome' && ot > 0.72 ? 2.2 : 14);
    } else {
      movePlayer(bowler, POS.bowlerMark, Math.PI, dt, 3.2);
    }
    bowlerPose(state, now, elapsed, bowler.targetPose);
    setPose(bowler, dt, phase === 'runup' ? 26 : 15);

    /* Batsmen. */
    var running = phase === 'outcome' && outcomePlan && outcomePlan.runBetween && out && out.runs >= 1 && out.runs <= 3;
    if (running) {
      var runs = out.runs;
      var rp = clamp((ot - 0.16) / 0.76, 0, 1);
      var crossings = runs;
      var total = rp * crossings;
      var leg = Math.floor(Math.min(total, crossings - 0.0001));
      var legT = total - leg;
      var eased = legT < 0.12 ? smooth(legT / 0.12) * 0.12
        : legT > 0.88 ? 0.88 + smooth((legT - 0.88) / 0.12) * 0.12 : legT;
      var frac = (leg % 2 === 0) ? eased : 1 - eased; // 0 = striker end, 1 = bowler end
      var runPhase = now * 0.016;
      // Striker runs in the -X lane, non-striker in the +X lane.
      desiredPos.set(-0.85, 0, lerp(POS.striker.z, POS.nonStriker.z, frac));
      var facing = (leg % 2 === 0) ? 0 : Math.PI;
      if (rp >= 1) facing = crossings % 2 === 1 ? 0 : Math.PI;
      movePlayer(strikerObj, desiredPos, facing, dt, 30);
      runPose(strikerObj.targetPose, runPhase, { stride: 0.78, lift: 0.4, lean: 0.36, holdR: true });
      strikerObj.targetPose.handR.set(0.34, 0.82, -0.15); // bat carried in right hand
      strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
      strikerObj.targetPose.batRotX = 1.25; strikerObj.targetPose.batRotZ = 0.15;
      if (legT > 0.86 && rp < 1) { // ground the bat at the crease
        strikerObj.targetPose.lean = 0.62;
        strikerObj.targetPose.batRotX = 0.25;
        strikerObj.targetPose.handR.set(0.3, 0.55, 0.45);
        strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
      }
      setPose(strikerObj, dt, 24);
      desiredPos2.set(0.95, 0, lerp(POS.nonStriker.z, POS.striker.z, frac));
      movePlayer(nonStrikerObj, desiredPos2, facing === 0 ? Math.PI : 0, dt, 30);
      runPose(nonStrikerObj.targetPose, runPhase + 1.7, { stride: 0.78, lift: 0.4, lean: 0.36, holdR: true });
      nonStrikerObj.targetPose.handR.set(0.34, 0.82, -0.15);
      nonStrikerObj.targetPose.batPos.copy(nonStrikerObj.targetPose.handR);
      nonStrikerObj.targetPose.batRotX = 1.25; nonStrikerObj.targetPose.batRotZ = 0.15;
      setPose(nonStrikerObj, dt, 24);
    } else {
      // Striker at the crease (or walking off / in / celebrating).
      if (phase === 'outcome' && out && out.wicket && ot > 0.3) {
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
        desiredPos.set(POS.striker.x + (state.creaseX || 0), 0, POS.striker.z);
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
                lerp(strikerObj.targetPose.handR.y, 2.0, cel), 0.2);
              strikerObj.targetPose.batPos.copy(strikerObj.targetPose.handR);
              strikerObj.targetPose.batRotX = lerp(strikerObj.targetPose.batRotX, -2.9, cel);
              strikerObj.targetPose.headPitch = lerp(strikerObj.targetPose.headPitch, -0.15, cel);
            }
          } else {
            strikerStance(strikerObj.targetPose, now, 0.25);
            strikerObj.targetPose.headYaw = 0.7; // watch it through to the keeper
          }
        } else {
          strikerStance(strikerObj.targetPose, now, 0);
        }
      }
      setPose(strikerObj, dt, phase === 'delivery' || phase === 'outcome' ? 38 : 13);
      // Non-striker.
      var backing = phase === 'delivery' ? smooth(clamp(elapsed / (state.deliveryMs || 1100), 0, 1)) : 0;
      desiredPos2.copy(POS.nonStriker);
      desiredPos2.z -= backing * 0.85;
      movePlayer(nonStrikerObj, desiredPos2, Math.PI, dt, 8);
      nonStrikerIdle(nonStrikerObj.targetPose, now, backing);
      if (phase === 'outcome' && out && out.runs >= 4 && ot > 0.45) {
        nonStrikerObj.targetPose.handL.set(-0.4, 1.95, 0.15); // fist pump
        nonStrikerObj.targetPose.hipY += Math.abs(Math.sin(now * 0.012)) * 0.07;
      }
      setPose(nonStrikerObj, dt, 14);
    }

    /* Keeper + slip. */
    var line = state.delivery ? state.delivery.line : 0;
    desiredPos.copy(POS.keeper);
    if (phase === 'delivery' || phase === 'outcome') {
      desiredPos.x += (typeof state.delivery.aimX === 'number' ? state.delivery.aimX * 1.55 : line * 0.42);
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

    /* Fielders: chase / catch / pickup / throw, else ready positions. */
    fielders.forEach(function (fielder, i) {
      var isChaser = phase === 'outcome' && outcomePlan && outcomePlan.chaser === fielder;
      if (isChaser) {
        var plan = outcomePlan;
        var flightEnd = plan.kind === 'caught' ? 0.58 : 0.52;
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
        } else if (ot >= flightEnd && ot < flightEnd + 0.22 && plan.kind !== 'caught') {
          idlePose(fielder.targetPose, now, i, 0.85); // bend to pick up
          fielder.targetPose.handR.set(0.25, 0.28, 0.5);
          fielder.targetPose.lean = 0.85;
        } else if (ot >= flightEnd + 0.22 && (plan.kind === 'runs' || plan.kind === 'dot')) {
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
    if (state.menuMode) {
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
    } else { // broadcast: behind/above the bowler, tracking the ball
      var baseZ = portrait ? 36 : 28.5;
      var baseY = (portrait ? 10.5 : 8.2) + reserveLift * 5;
      desiredCamPos.set(2.3, baseY, baseZ);
      desiredCamTarget.set(0, 1.15 + reserveLift * 1.6, -5.5);
      if (phase === 'runup') {
        var rt = clamp(elapsed / (state.runupMs || 1150), 0, 1);
        desiredCamPos.z = lerp(baseZ, baseZ - 4.5, easeInOut(rt)); // push in
        desiredCamPos.y = lerp(baseY, baseY - 1.1, easeInOut(rt));
        desiredCamTarget.set(0, 1.1, lerp(-2, -8.6, easeInOut(rt)));
      } else if (phase === 'delivery') {
        var t = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
        desiredCamPos.set(1.7, baseY - 1.4, baseZ - 5.5);
        desiredCamTarget.set(ballPos.x * 0.7, lerp(1.2, ballPos.y, 0.65), lerp(-3, -9.2, t));
        fov = (portrait ? 58 : 45) - t * 4; // gentle zoom onto the batsman
      } else if (phase === 'outcome') {
        var ot = clamp(elapsed / (state.outcomeMs || 2400), 0, 1);
        var out = state.outcome || {};
        if (out.wicket) { // closer celebratory angle on the action
          desiredCamPos.set(7.5, 4.6, 6);
          desiredCamTarget.set(0, 1.2, -8.5);
          fov = portrait ? 56 : 44;
        } else if (out.runs >= 4) { // pan/tilt with the ball to the rope
          desiredCamPos.set(clamp(ballPos.x * 0.22, -13, 13), baseY - 0.6, baseZ - 6);
          desiredCamTarget.copy(ballPos);
          desiredCamTarget.y = Math.max(0.7, ballPos.y);
          fov = portrait ? 56 : 43;
        } else {
          desiredCamPos.set(2.0, baseY - 1.2, baseZ - 5);
          desiredCamTarget.set(ballPos.x * 0.55, 1.0, clamp(ballPos.z, -12, 12));
        }
        if (ot > 0.8) { // glide back for the next ball
          var back = smooth((ot - 0.8) / 0.2);
          desiredCamPos.lerp(tmpA.set(2.3, baseY, baseZ), back);
          desiredCamTarget.lerp(tmpB.set(0, 1.15, -5.5), back);
        }
      } else { // idle between balls: slow broadcast drift
        desiredCamPos.x = 2.3 + Math.sin(now * 0.00022) * 1.6;
        desiredCamPos.y = baseY + Math.sin(now * 0.00017) * 0.5;
      }
    }
    var posK = 1 - Math.exp(-dt * (phase === 'outcome' ? 3.4 : 2.6));
    var tgtK = 1 - Math.exp(-dt * (phase === 'delivery' || phase === 'outcome' ? 7.5 : 3.2));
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
  }

  /* ---------------- main update ---------------- */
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
  function updateBails(state, dt) {
    var out = state.outcome;
    if (state.phase === 'outcome' && out && out.wicket && out.dismissal === 'bowled' && !outcomeHandled) {
      outcomeHandled = true;
      stumpsFar.bails.forEach(function (b, i) {
        b.flying = true;
        b.vel.set((i === 0 ? -1 : 1) * (0.7 + Math.random() * 0.6), 2.6 + Math.random(), -2.4 - Math.random() * 1.4);
        b.spin = (i === 0 ? -1 : 1) * (7 + Math.random() * 5);
      });
      stumpsFar.stumps[1].rotation.z = 0.16;
      stumpsFar.stumps[2].rotation.z = 0.07;
    }
    stumpsFar.bails.forEach(function (b) {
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
  }

  function draw(state, now) {
    if (typeof document !== 'undefined' && document.hidden) { prevNow = now; return; }
    var dt = prevNow ? clamp((now - prevNow) / 1000, 0.001, 0.05) : 0.016;
    prevNow = now;
    applyTeams(state);
    if (state.fieldPreset && state.fieldPreset !== currentFieldId) {
      applyFieldPreset(state.fieldPreset);
    }
    if (state.scoreText) updateScreen(state.scoreText, state.scoreSub || '');

    if (state.matchKey && state.matchKey !== lastMatchKey) {
      lastMatchKey = state.matchKey;
      strikerObj = striker; nonStrikerObj = nonStriker;
      striker.root.position.copy(POS.striker);
      nonStriker.root.position.copy(POS.nonStriker);
      resetBails();
      outcomePlan = null;
    }
    var newOutcome = state.phase === 'outcome' &&
      (lastPhase !== 'outcome' || (state.outcomeSeq != null && state.outcomeSeq !== lastOutcomeSeq));
    if (state.phase !== lastPhase || newOutcome) {
      if (newOutcome) {
        if (swapPending) { // previous ball's crossing completes first
          var tmp0 = strikerObj; strikerObj = nonStrikerObj; nonStrikerObj = tmp0;
          swapPending = false;
        }
        lastOutcomeSeq = state.outcomeSeq != null ? state.outcomeSeq : lastOutcomeSeq + 1;
        outcomePlan = planOutcome(state);
        outcomeHandled = false;
        var out = state.outcome || {};
        if (out.runs === 6 || out.wicket) shake = out.runs === 6 ? 0.9 : 0.65;
        swapPending = !!(outcomePlan.runBetween && out.runs % 2 === 1);
      }
      if (lastPhase === 'outcome' && state.phase !== 'outcome') {
        if (swapPending) {
          var tmp = strikerObj; strikerObj = nonStrikerObj; nonStrikerObj = tmp;
          swapPending = false;
        }
        resetBails();
      }
      if (state.phase === 'idle' || state.phase === 'runup') resetBails();
      lastPhase = state.phase;
    }

    updateCast(state, now, dt);

    /* Ball position by phase. */
    var phase = state.phase;
    var elapsed = now - (state.phaseStart || now);
    ballPrev.copy(ballPos);
    if (phase === 'delivery') {
      var pts = deliveryPoints(state.delivery);
      deliveryBallAt(state.delivery, pts, clamp(elapsed / (state.deliveryMs || 1100), 0, 1), ballPos);
    } else if (phase === 'outcome') {
      outcomeBallAt(state, clamp(elapsed / (state.outcomeMs || 2400), 0, 1), ballPos);
    } else {
      // In the bowler's hand (idle bounce / run-up until release).
      tmpA.copy(bowler.pose.handR);
      bowler.root.updateMatrixWorld();
      ballPos.copy(bowler.root.localToWorld(tmpA));
      if (phase === 'idle' && Math.sin(now * 0.006) > 0.86) ballPos.y = 0.06; // bounce on the turf
    }
    ball.position.copy(ballPos);
    var ballSpeed = ballPos.distanceTo(ballPrev) / Math.max(dt, 0.001);
    ball.rotation.x -= ballSpeed * dt * 2.4;
    ball.rotation.z += ballSpeed * dt * 0.7;
    updateTrail(ballPos, phase === 'delivery' || phase === 'outcome');
    updateBails(state, dt);

    /* Bowler aim marker + striker guard indicator. */
    if (state.showAimMarker && state.aim) {
      var aimPts = deliveryPoints({ aimX: state.aim.x, aimY: state.aim.y, type: 'fast' });
      aimMarker.visible = true;
      aimMarker.position.set(aimPts.bounce.x, 0.05, aimPts.bounce.z);
      var aimPulse = 1 + Math.sin(now * 0.01) * 0.14;
      aimMarker.scale.set(aimPulse, 1, aimPulse);
      aimRing.material.color.set(
        state.aim.y < 0.14 ? 0xef476f : state.aim.y > 0.72 ? 0xffb703 : 0x2ec4b6);
    } else {
      aimMarker.visible = false;
    }
    guardMarker.position.set(POS.striker.x + (state.creaseX || 0), 0.045, POS.striker.z);
    guardMarker.material.color.set((state.creaseX || 0) < -0.3 ? 0xef476f : 0x7ec8e3);
    guardMarker.material.opacity = state.menuMode ? 0 : 0.75;

    /* Landing marker + timing ring. */
    var delivery = state.delivery;
    if (delivery && (phase === 'runup' || phase === 'delivery' || state.showLandingMarker)) {
      var dpts = deliveryPoints(delivery);
      landingMarker.position.set(dpts.bounce.x, 0.04, dpts.bounce.z);
      var pulse = 1 + Math.sin(now * 0.012) * 0.12;
      landingMarker.scale.set(pulse, pulse, 1);
      if (phase === 'delivery') {
        var bt = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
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
    if (phase === 'delivery' && state.showTimingRing) {
      var cpts = deliveryPoints(delivery);
      var tt = clamp(elapsed / (state.deliveryMs || 1100), 0, 1);
      timingRing.position.copy(cpts.contact);
      timingRing.lookAt(camera.position);
      var ringScale = lerp(1.05, 0.085, easeInOut(tt));
      timingRing.scale.set(ringScale, ringScale, 1);
      timingRing.material.opacity = 0.92;
      timingRing.material.color.set(tt > 0.84 ? 0xffb703 : 0xffffff);
    } else {
      timingRing.material.opacity = 0;
    }

    /* Crowd wave. */
    var excitement = state.excitement || 0;
    var posAttr = crowdPoints.geometry.attributes.position;
    var amp = 0.14 + excitement * 0.55;
    var waveSpeed = 0.0028 + excitement * 0.007;
    for (var i = 0; i < crowdBase.length; i++) {
      posAttr.array[i * 3 + 1] = crowdBase[i] + Math.sin(now * waveSpeed + crowdPhase[i]) * amp;
    }
    posAttr.needsUpdate = true;

    updateCamera(state, now, dt);
    renderer.render(scene, camera);
  }

  function resize(w, h) {
    viewW = w; viewH = h;
    var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    if (renderer.setPixelRatio) renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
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
    dispose: function () {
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
      fielders: fielders, slip: slip, keeper: keeper,
      aimMarker: aimMarker, guardMarker: guardMarker
    }
  };
}
