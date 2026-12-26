import { useEffect, useRef, useState } from 'react';
import type {
  BallEvent,
  ChatMessage,
  InningsHighlight,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  ServerWsMessage,
} from '../shared/types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface UseMatchSocketOptions {
  matchId: string;
  initialSeq: number;
  enabled: boolean;
  onBall: (ball: BallEvent, summary: MatchSummary, replayed: boolean) => void;
  onCommentaryUpdate: (seq: number, commentary: string, status: 'ready' | 'fallback') => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboard: (
    entries: LeaderboardEntry[],
    scoredOver?: { innings: 1 | 2; over: number; runs: number; bucket: PredictionBucket }
  ) => void;
  onInningsSummary: (summary: InningsHighlight) => void;
  onMatchReset: (summary: MatchSummary) => void;
  onPresence: (count: number) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const { matchId, enabled } = options;
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [lastReplayedCount, setLastReplayedCount] = useState<number>(0);

  const lastSeqRef = useRef<number>(options.initialSeq);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    lastSeqRef.current = Math.max(lastSeqRef.current, options.initialSeq);
  }, [options.initialSeq]);

  useEffect(() => {
    lastSeqRef.current = 0;
  }, [matchId]);

  useEffect(() => {
    if (!enabled) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      ws = new WebSocket(url);

      ws.onopen = () => {
        attempt = 0;
        setConnectionState('live');
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerWsMessage;
          if (msg.type === 'welcome') {
            if (msg.replayed > 0) setLastReplayedCount(msg.replayed);
            callbacksRef.current.onPresence(msg.activeClients);
          } else if (msg.type === 'ball') {
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
            }
            callbacksRef.current.onBall(msg.ball, msg.scorecard, Boolean(msg.replayed));
          } else if (msg.type === 'replay_complete') {
            lastSeqRef.current = Math.max(lastSeqRef.current, msg.lastSeq);
            if (msg.replayedCount > 0) {
              setLastReplayedCount(msg.replayedCount);
            }
          } else if (msg.type === 'commentary_update') {
            callbacksRef.current.onCommentaryUpdate(msg.seq, msg.commentary, msg.status);
          } else if (msg.type === 'chat') {
            callbacksRef.current.onChat(msg.message);
          } else if (msg.type === 'leaderboard') {
            callbacksRef.current.onLeaderboard(msg.entries, msg.scoredOver);
          } else if (msg.type === 'innings_summary') {
            callbacksRef.current.onInningsSummary(msg.summary);
          } else if (msg.type === 'match_reset') {
            lastSeqRef.current = 0;
            callbacksRef.current.onMatchReset(msg.scorecard);
          } else if (msg.type === 'presence') {
            callbacksRef.current.onPresence(msg.activeClients);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unmounted) return;
        attempt += 1;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(8000, 800 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      attempt = 1;
      connect();
    };
    const handleOffline = () => setConnectionState('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      unmounted = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId, enabled]);

  return { connectionState, lastReplayedCount, lastSeqRef };
}
