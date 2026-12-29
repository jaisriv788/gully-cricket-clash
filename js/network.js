/* Gully Cricket Clash — network.js
   Online play is peer-to-peer (WebRTC via PeerJS). There is no game
   backend: the free PeerJS cloud only introduces the two browsers
   (signalling handshake), then all game data flows directly between
   them and is never stored anywhere.
   The host's browser is authoritative for the match state. */
(function (global) {
  'use strict';
  var GCC = global.GCC || (global.GCC = {});

  var PREFIX = 'gully-cricket-clash-';
  var peer = null;
  var conn = null;
  var handlers = {};
  var sendQueue = [];
  var heartbeat = null;
  var destroyed = false;

  function emit(name, arg) {
    if (handlers[name]) {
      try { handlers[name](arg); } catch (e) { /* handler errors must not kill the socket */ }
    }
  }

  function friendlyError(err) {
    var type = (err && err.type) || 'unknown';
    var messages = {
      'peer-unavailable': 'Room not found. Check the code — your friend must create the room first and keep the tab open.',
      'unavailable-id': 'That room code is already in use. Try creating a new room.',
      'network': 'Network problem while connecting. Check your internet and try again.',
      'server-error': 'The connection service is unreachable right now. Try again in a minute.',
      'socket-error': 'Connection dropped. Check your internet and try again.',
      'socket-closed': 'Connection closed. Please try again.',
      'browser-incompatible': 'This browser does not support peer-to-peer play. Try Chrome, Edge, Firefox or Safari.',
      'timeout': 'Could not reach that room. Check the code and make sure your friend is waiting in the lobby.',
      'disconnected': 'Disconnected from the connection service. Check your internet.'
    };
    return { type: type, message: messages[type] || 'Connection problem (' + type + '). Please try again.' };
  }

  function wireConnection(connection) {
    conn = connection;
    conn.on('open', function () {
      while (sendQueue.length) {
        try { conn.send(sendQueue.shift()); } catch (e) { break; }
      }
      startHeartbeat();
      emit('onConnect');
    });
    conn.on('data', function (msg) {
      if (msg && msg.type === '__ping') { safeSend({ type: '__pong' }); return; }
      if (msg && msg.type === '__pong') return;
      emit('onData', msg);
    });
    conn.on('close', function () {
      stopHeartbeat();
      if (!destroyed) emit('onClose', 'Your opponent disconnected.');
    });
    conn.on('error', function (err) {
      emit('onError', friendlyError(err));
    });
  }

  function startHeartbeat() {
    stopHeartbeat();
    heartbeat = setInterval(function () { safeSend({ type: '__ping' }); }, 6000);
  }
  function stopHeartbeat() {
    if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
  }

  function safeSend(msg) {
    if (conn && conn.open) {
      try { conn.send(msg); return true; } catch (e) { return false; }
    }
    return false;
  }

  function cleanupPeer() {
    stopHeartbeat();
    if (conn) { try { conn.close(); } catch (e) {} conn = null; }
    if (peer) { try { peer.destroy(); } catch (e) {} peer = null; }
    sendQueue = [];
  }

  GCC.net = {
    available: function () { return typeof global.Peer !== 'undefined'; },

    makeCode: function () {
      var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no confusing 0/O/1/I/L
      var code = '';
      for (var i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
      return code;
    },

    normalizeCode: function (raw) {
      return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    },

    /* Host: claim the peer id derived from the room code and wait.
       Retries briefly on 'unavailable-id' so a refreshed host tab can
       reclaim its own code once the old registration expires. */
    createHost: function (code, h, attempt) {
      handlers = h || {};
      destroyed = false;
      attempt = attempt || 0;
      if (!this.available()) {
        emit('onError', { type: 'no-peerjs', message: 'Online play could not load (PeerJS CDN unreachable). Check your internet, or play vs Computer / Same Device.' });
        return;
      }
      cleanupPeer();
      var self = this;
      peer = new global.Peer(PREFIX + code.toLowerCase(), { debug: 0 });
      peer.on('open', function (id) { emit('onOpen', id); });
      peer.on('connection', function (connection) {
        if (conn && conn.open) {
          // Room already has two players.
          connection.on('open', function () {
            try { connection.send({ type: 'room-full' }); } catch (e) {}
            setTimeout(function () { try { connection.close(); } catch (e) {} }, 400);
          });
          return;
        }
        wireConnection(connection);
      });
      peer.on('disconnected', function () {
        if (!destroyed && peer && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) {}
        }
      });
      peer.on('error', function (err) {
        if (err && err.type === 'unavailable-id' && attempt < 6 && !destroyed) {
          setTimeout(function () { if (!destroyed) self.createHost(code, handlers, attempt + 1); }, 1600);
          emit('onStatus', 'Reclaiming your room code…');
          return;
        }
        if (!destroyed) emit('onError', friendlyError(err));
      });
    },

    /* Guest: get a random peer id, then connect to the host's code. */
    joinRoom: function (code, h) {
      handlers = h || {};
      destroyed = false;
      if (!this.available()) {
        emit('onError', { type: 'no-peerjs', message: 'Online play could not load (PeerJS CDN unreachable). Check your internet, or play vs Computer / Same Device.' });
        return;
      }
      cleanupPeer();
      peer = new global.Peer({ debug: 0 });
      var joinTimer = null;
      peer.on('open', function (id) {
        emit('onOpen', id);
        var connection = peer.connect(PREFIX + code.toLowerCase(), { reliable: true });
        wireConnection(connection);
        joinTimer = setTimeout(function () {
          if (!conn || !conn.open) emit('onError', friendlyError({ type: 'timeout' }));
        }, 14000);
        connection.on('open', function () { if (joinTimer) clearTimeout(joinTimer); });
      });
      peer.on('disconnected', function () {
        if (!destroyed && peer && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) {}
        }
      });
      peer.on('error', function (err) {
        if (joinTimer) clearTimeout(joinTimer);
        if (!destroyed) emit('onError', friendlyError(err));
      });
    },

    send: function (msg) {
      if (!safeSend(msg)) sendQueue.push(msg);
    },
    isConnected: function () { return !!(conn && conn.open); },
    myPeerId: function () { return peer ? peer.id : null; },

    close: function () {
      destroyed = true;
      cleanupPeer();
      handlers = {};
    }
  };
})(window);
