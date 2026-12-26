import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchScorecard,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  moderated?: boolean;

  constructor(message: string, status: number, moderated?: boolean) {
    super(message);
    this.status = status;
    this.moderated = moderated;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, Boolean(data.moderated));
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string }>('/api/health'),

  adminStatus: () => request<{ configured: boolean }>('/api/auth/admin-status'),

  claimAdmin: (password: string, name?: string) =>
    request<{ token: string; user: PublicUser }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ password, name }),
    }),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => request<{ user: PublicUser }>('/api/auth/me', {}, token),

  listMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),

  getMatch: (matchId: string) =>
    request<{ match: MatchSummary; scorecard: MatchScorecard; activeClients: number }>(
      `/api/matches/${encodeURIComponent(matchId)}`
    ),

  getBallsSince: (matchId: string, since: number) =>
    request<{ matchId: string; since: number; lastSeq: number; balls: BallEvent[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    ),

  getLeaderboard: (matchId: string) =>
    request<{ matchId: string; leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    ),

  getMyPredictions: (matchId: string, token: string) =>
    request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {},
      token
    ),

  submitPrediction: (
    matchId: string,
    payload: { innings: 1 | 2; over: number; bucket: PredictionBucket },
    token: string
  ) =>
    request<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  getChat: (matchId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat`),

  sendChat: (matchId: string, text: string, token: string) =>
    request<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
      token
    ),

  askMatch: (matchId: string, question: string) =>
    request<{ answer: string; grounded: boolean; basedOnSeq: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    ),

  simulate: (
    matchId: string,
    payload: { action?: 'ball' | 'pause' | 'resume' | 'reset'; outcome?: string },
    token: string
  ) =>
    request<{ status: string; ball?: BallEvent; match?: MatchSummary }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),
};
