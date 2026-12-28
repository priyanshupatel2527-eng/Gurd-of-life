import { useEffect, useRef } from 'react';
import { auth } from '../lib/firebase.ts';

export interface RealtimeMessage {
  event: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export function useRealtime(onEvent: (msg: RealtimeMessage) => void, active: boolean) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!active) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retryTimer: number | null = null;

    const connect = async () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onopen = async () => {
        try {
          await auth.authStateReady();
          const token = await auth.currentUser?.getIdToken();
          if (token && ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'auth', token }));
          }
        } catch {
          // Unauthenticated socket still receives public availability events
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as RealtimeMessage;
          if (parsed?.event) handlerRef.current(parsed);
        } catch {
          // Ignore malformed event
        }
      };

      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (ws && ws.readyState === WebSocket.OPEN) ws.close();
    };
  }, [active]);
}
