/* Gully Cricket Clash — audio.js
   All sound is synthesized with WebAudio: no audio files to load.
   Bat crack, crowd cheer/ooh, stumps, bounce, UI clicks. */
(function (global) {
  'use strict';
  var GCC = global.GCC || (global.GCC = {});

  var ctx = null;
  var master = null;
  var muted = false;

  function ensureCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
      return true;
    } catch (e) { return false; }
  }

  // Short burst of filtered noise — the building block for most effects.
  function noiseBurst(duration, filterType, freqFrom, freqTo, gainPeak, when) {
    if (!ensureCtx()) return;
    var t = ctx.currentTime + (when || 0);
    var bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqFrom, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t + duration);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t + Math.min(0.03, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t); src.stop(t + duration + 0.05);
  }

  function tone(freqFrom, freqTo, duration, type, gainPeak, when) {
    if (!ensureCtx()) return;
    var t = ctx.currentTime + (when || 0);
    var osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t + duration);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain); gain.connect(master);
    osc.start(t); osc.stop(t + duration + 0.05);
  }

  GCC.audio = {
    unlock: function () { ensureCtx(); },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.9;
    },
    isMuted: function () { return muted; },

    click: function () { tone(660, 520, 0.07, 'triangle', 0.12); },

    batHit: function (power) { // power 0..1
      var p = 0.35 + (power || 0.5) * 0.65;
      noiseBurst(0.09, 'bandpass', 2600, 900, 0.55 * p);
      tone(190, 90, 0.1, 'triangle', 0.32 * p);
    },
    bounce: function () {
      noiseBurst(0.06, 'lowpass', 700, 220, 0.22);
      tone(120, 70, 0.07, 'sine', 0.16);
    },
    stumps: function () {
      // Wooden clatter: a few short bright knocks.
      [0, 0.05, 0.11, 0.18].forEach(function (delay, i) {
        noiseBurst(0.05, 'bandpass', 3200 - i * 450, 1500, 0.34, delay);
        tone(880 - i * 140, 420, 0.06, 'square', 0.05, delay);
      });
    },
    cheer: function (big) {
      // Crowd swell: layered filtered noise with a slow attack.
      noiseBurst(big ? 2.2 : 1.3, 'bandpass', 900, 1400, big ? 0.34 : 0.2);
      noiseBurst(big ? 1.8 : 1.0, 'highpass', 2400, 3200, big ? 0.1 : 0.05, 0.08);
      if (big) tone(523, 784, 0.5, 'triangle', 0.06, 0.1);
    },
    ooh: function () {
      noiseBurst(0.9, 'bandpass', 1100, 650, 0.16);
      tone(392, 311, 0.55, 'sine', 0.05);
    },
    appeal: function () { // LBW shout
      tone(740, 980, 0.22, 'sawtooth', 0.045);
      tone(880, 1170, 0.3, 'sawtooth', 0.04, 0.12);
    },
    whistle: function () { tone(2200, 2300, 0.16, 'sine', 0.07); },

    // Pick the right sounds for a ball outcome.
    forOutcome: function (outcome) {
      if (!outcome) return;
      if (outcome.wicket) {
        if (outcome.dismissal === 'bowled') this.stumps();
        if (outcome.dismissal === 'lbw') this.appeal();
        this.cheer(false);
      } else if (outcome.runs === 6) {
        this.cheer(true);
      } else if (outcome.runs === 4) {
        this.cheer(false);
      } else if (outcome.extra) {
        this.ooh();
      }
    }
  };
})(window);
