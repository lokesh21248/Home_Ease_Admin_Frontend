import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_GATEWAY_URL } from '../src/config/gateway.js';
import { connectAdminDispatchStomp } from '../src/utils/dispatchWebSocket.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
}

test('getAdminWebSocketUrl routes production CDN hosts to TLS gateway instead of Vercel SPA fallback', async () => {
  const origWindow = globalThis.window;
  globalThis.window = {
    location: { protocol: 'https:', host: 'home-ease-admin-frontend.vercel.app' },
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage(),
    addEventListener: () => {},
  };
  try {
    const { getAdminWebSocketUrl } = await import('../src/api/adminApi.js?vercel=1');
    assert.equal(getAdminWebSocketUrl('/ws'), `${DEFAULT_GATEWAY_URL.replace(/^https:/, 'wss:')}/ws`);

    globalThis.window.location = { protocol: 'http:', host: 'localhost:5173' };
    assert.equal(getAdminWebSocketUrl('/ws'), 'ws://localhost:5173/ws');
  } finally {
    globalThis.window = origWindow;
  }
});

test('adminLogin performs a single login POST without duplicate /auth/login retry and invalidates booking cache on mutations', async () => {
  const origWindow = globalThis.window;
  const origFetch = globalThis.fetch;
  const origLocalStorage = globalThis.localStorage;
  const origSessionStorage = globalThis.sessionStorage;
  const storage = createMemoryStorage();
  const sessionStore = createMemoryStorage();
  globalThis.localStorage = storage;
  globalThis.sessionStorage = sessionStore;
  globalThis.window = {
    location: { protocol: 'https:', host: 'home-ease-admin-frontend.vercel.app' },
    localStorage: storage,
    sessionStorage: sessionStore,
    dispatchEvent: () => {},
    addEventListener: () => {},
  };

  let fetchCalls = [];
  let bookingFetchCount = 0;
  globalThis.fetch = async (url, opts = {}) => {
    fetchCalls.push({ url, method: opts.method || 'GET' });
    if (url.endsWith('/auth/login')) {
      return new Response(JSON.stringify({ message: 'Invalid credentials' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/bookings/b-1/assign')) {
      return new Response(JSON.stringify({ bookingId: 'b-1', status: 'ASSIGNED' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/bookings/b-1')) {
      bookingFetchCount += 1;
      return new Response(JSON.stringify({ bookingId: 'b-1', status: bookingFetchCount === 1 ? 'SEARCHING' : 'ASSIGNED' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const api = await import('../src/api/adminApi.js?cache=1');
    storage.setItem('homeease_admin_token', 'test-admin-jwt');

    await assert.rejects(api.adminLogin('admin@homeease.com', 'wrong-pass'), /HTTP 401/);
    const loginCalls = fetchCalls.filter((c) => c.url.endsWith('/auth/login'));
    assert.equal(loginCalls.length, 1, 'adminLogin must not hit /auth/login twice');

    const first = await api.getBookingById('b-1');
    const cached = await api.getBookingById('b-1');
    assert.equal(first.status, 'SEARCHING');
    assert.equal(cached.status, 'SEARCHING');
    assert.equal(bookingFetchCount, 1);

    await api.assignBookingWorker('b-1', 'w-1');
    const afterMutation = await api.getBookingById('b-1');
    assert.equal(afterMutation.status, 'ASSIGNED');
    assert.equal(bookingFetchCount, 2);
  } finally {
    globalThis.fetch = origFetch;
    globalThis.window = origWindow;
    globalThis.localStorage = origLocalStorage;
    globalThis.sessionStorage = origSessionStorage;
  }
});

test('connectAdminDispatchStomp authenticates CONNECT, avoids banned wildcards, handles visibility pause, and sends DISCONNECT', () => {
  const sentFrames = [];
  const sockets = [];
  const origDocument = globalThis.document;
  const listeners = new Map();
  globalThis.document = {
    hidden: false,
    addEventListener: (ev, cb) => listeners.set(ev, cb),
    removeEventListener: (ev) => listeners.delete(ev),
  };

  let closedCount = 0;
  try {
    const cleanup = connectAdminDispatchStomp({
      getUrl: () => 'wss://52-65-234-74.sslip.io/ws',
      getToken: () => 'jwt-token-xyz',
      subscriptionId: 'sub-dispatch',
      destination: '/topic/dispatch',
      createSocket: () => {
        const s = {
          readyState: 1,
          send: (frame) => sentFrames.push(frame),
          close: () => {
            closedCount += 1;
            s.readyState = 3;
          },
          onopen: null,
          onmessage: null,
          onerror: null,
          onclose: null,
        };
        sockets.push(s);
        return s;
      },
      heartbeatMs: 60000,
    });

    assert.equal(sockets.length, 1);
    sockets[0].onopen();
    assert.match(sentFrames[0], /Authorization:Bearer jwt-token-xyz/);

    sockets[0].onmessage({ data: 'CONNECTED\nversion:1.2\n\n\0' });
    assert.equal(
      sentFrames.some((f) => f.includes('destination:/topic/dispatch')),
      true
    );
    assert.equal(
      sentFrames.some((f) => f.includes('/topic/track/*')),
      false,
      'must never subscribe to rejected /topic/track/* wildcard'
    );

    // Pause when tab hidden, resume when visible
    globalThis.document.hidden = true;
    listeners.get('visibilitychange')();
    assert.equal(sentFrames.some((f) => f.startsWith('DISCONNECT')), true);
    assert.equal(closedCount, 1);

    globalThis.document.hidden = false;
    listeners.get('visibilitychange')();
    assert.equal(sockets.length, 2);

    cleanup();
    assert.equal(closedCount, 2);
  } finally {
    globalThis.document = origDocument;
  }
});

test('dispatch views do not subscribe to /topic/track/* wildcard and use connectAdminDispatchStomp', async () => {
  const dispatchView = await readFile(new URL('../src/views/Module06Dispatch.jsx', import.meta.url), 'utf8');
  const mgmtView = await readFile(new URL('../src/views/Module06DispatchManagement.jsx', import.meta.url), 'utf8');

  for (const src of [dispatchView, mgmtView]) {
    assert.equal(src.includes('/topic/track/*'), false);
    assert.equal(src.includes('connectAdminDispatchStomp'), true);
    assert.equal(src.includes('pollInFlightRef'), true);
  }
});
