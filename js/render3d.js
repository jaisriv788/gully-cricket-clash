/* Gully Cricket Clash — render3d.js (v6 loader)
   Loads Three.js (pinned version, via the import map in index.html) and
   builds the 3D broadcast scene. If anything fails — CDN unreachable,
   no WebGL, context lost — the game silently keeps using the v1 2D
   canvas renderer, so it never breaks. */
import * as THREE from 'three';
import { createScene3D } from './scene3d.js';

window.GCC = window.GCC || {};

try {
  const canvas = document.getElementById('game3d');
  if (!canvas) throw new Error('3D canvas missing');
  let quality = 'auto';
  try {
    const stored = sessionStorage.getItem('gully-cricket-clash:graphics');
    if (['auto', 'high', 'medium', 'low'].indexOf(stored) >= 0) quality = stored;
  } catch (e) { /* sessionStorage unavailable: Auto */ }
  const api = createScene3D(THREE, canvas, { quality: quality });
  api.resize(window.innerWidth, window.innerHeight);
  window.GCC.render3d = api;
  document.body.classList.add('webgl-on');
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    window.GCC.render3d = null;
    window.GCC.render3dFailed = true;
    document.body.classList.remove('webgl-on');
  });
} catch (err) {
  window.GCC.render3d = null;
  window.GCC.render3dFailed = true;
  if (window.console && console.warn) {
    console.warn('3D renderer unavailable, using 2D fallback:', err && err.message);
  }
}
