/**
 * Shared authenticated STOMP-over-WebSocket client for Admin dispatch views.
 * Handles Bearer token header, bounded exponential backoff with jitter,
 * STOMP keepalive heartbeats, tab-visibility pause/resume, and clean DISCONNECT.
 */

export function connectAdminDispatchStomp({
  getUrl,
  getToken,
  subscriptionId = 'sub-dispatch',
  destination = '/topic/dispatch',
  onEvent,
  createSocket = (url) => new WebSocket(url),
  debounceMs = 1500,
  heartbeatMs = 10000,
} = {}) {
  let cancelled = false;
  let socket = null;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let debounceTimer = null;
  let attempt = 0;

  const clearTimers = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const closeCurrentSocket = () => {
    const active = socket;
    socket = null;
    if (!active) return;
    try {
      if (active.readyState === 1) {
        active.send('DISCONNECT\n\n\0');
      }
      active.close();
    } catch {
      // ignore close errors during teardown
    }
  };

  const isDocumentHidden = () =>
    typeof document !== 'undefined' && Boolean(document.hidden);

  const scheduleReconnect = () => {
    if (cancelled || reconnectTimer || isDocumentHidden()) return;
    const base = Math.min(30000, 2000 * Math.pow(1.5, attempt));
    const jitter = Math.round(base * (0.85 + Math.random() * 0.3));
    attempt = Math.min(attempt + 1, 10);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectSocket();
    }, jitter);
  };

  const connectSocket = () => {
    if (cancelled || isDocumentHidden()) return;
    const token = typeof getToken === 'function' ? getToken() : null;
    if (!token) return;

    const wsUrl = typeof getUrl === 'function' ? getUrl('/ws') : '/ws';
    try {
      const nextSocket = createSocket(wsUrl);
      socket = nextSocket;

      nextSocket.onopen = () => {
        if (cancelled || socket !== nextSocket) return;
        nextSocket.send(
          `CONNECT\naccept-version:1.2,1.1,1.0\nheart-beat:${heartbeatMs},${heartbeatMs}\nAuthorization:Bearer ${token}\n\n\0`
        );
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (nextSocket.readyState === 1) {
            try {
              nextSocket.send('\n');
            } catch {
              // ignored; onclose will recover
            }
          }
        }, heartbeatMs);
      };

      nextSocket.onmessage = (event) => {
        if (cancelled || socket !== nextSocket) return;
        const raw = typeof event.data === 'string' ? event.data : '';
        if (!raw || raw === '\n' || raw === '\r\n') return;
        const frames = raw.split('\0').filter(Boolean);
        for (const frame of frames) {
          if (frame.startsWith('CONNECTED')) {
            attempt = 0;
            nextSocket.send(`SUBSCRIBE\nid:${subscriptionId}\ndestination:${destination}\n\n\0`);
          } else if (frame.startsWith('ERROR')) {
            console.warn(`Admin dispatch STOMP error frame received (${subscriptionId})`);
          } else if (frame.includes(destination)) {
            if (!debounceTimer && typeof onEvent === 'function') {
              debounceTimer = setTimeout(() => {
                debounceTimer = null;
                if (!cancelled && !isDocumentHidden()) {
                  onEvent();
                }
              }, debounceMs);
            }
          }
        }
      };

      nextSocket.onerror = () => {
        // Closed handler triggers bounded reconnect while REST poll maintains freshness
      };

      nextSocket.onclose = () => {
        if (socket === nextSocket) {
          socket = null;
        }
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        scheduleReconnect();
      };
    } catch (err) {
      console.warn('WebSocket init exception:', err?.message || err);
      scheduleReconnect();
    }
  };

  const onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      clearTimers();
      closeCurrentSocket();
    } else if (!socket && !cancelled) {
      attempt = 0;
      connectSocket();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  connectSocket();

  return () => {
    cancelled = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    clearTimers();
    closeCurrentSocket();
  };
}
