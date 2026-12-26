import { useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { MatchSummary, PublicUser } from '../shared/types';
import { api, ApiError } from '../utils/api';

interface MatchesViewProps {
  matches: MatchSummary[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
}

export function MatchesView({ matches, activeMatchId, onSelectMatch }: MatchesViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">Match centre</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Choose a match to subscribe to its live WebSocket feed.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {matches.map((m) => {
          const isSelected = m.id === activeMatchId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m.id)}
              className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors ${
                isSelected
                  ? 'border-[var(--accent-amber)] bg-[var(--bg-surface)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-amber)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={m.status === 'live' ? 'font-semibold text-[#E5484D]' : 'text-[var(--text-muted)]'}>
                    {m.status === 'live' ? 'Live now' : m.status === 'upcoming' ? 'Upcoming' : 'Completed'}
                  </span>
                  <span className="font-mono-num text-[var(--text-muted)]">{m.format}</span>
                </div>
                <h3 className="mt-2 font-display text-xl font-bold text-[var(--text-primary)]">
                  {m.title}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{m.venue}</p>
              </div>

              <div className="mt-5 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-3">
                <span className="font-mono-num text-lg font-bold text-[var(--accent-amber)]">
                  {m.legalBalls > 0 ? `${m.runs}/${m.wickets}` : 'Scheduled'}
                </span>
                <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                  {m.legalBalls > 0 ? `${m.overs} / ${m.maxOvers} ov` : `Match ID: ${m.id}`}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface AdminControlsViewProps {
  match: MatchSummary;
  user: PublicUser | null;
  token: string | null;
  onUpdated: () => void;
}

const OUTCOMES = [
  { code: '0', label: 'Dot' },
  { code: '1', label: '1 Run' },
  { code: '2', label: '2 Runs' },
  { code: '4', label: 'Four' },
  { code: '6', label: 'Six' },
  { code: 'W', label: 'Wicket' },
  { code: 'wd', label: 'Wide' },
  { code: 'nb', label: 'No-ball' },
];

export function AdminControlsView({ match, user, token, onUpdated }: AdminControlsViewProps) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user || user.role !== 'admin' || !token) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">Admin access required</h2>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Sign in with an admin account to control the live match ball simulator.
        </p>
      </div>
    );
  }

  const runAction = async (payload: { action?: 'ball' | 'pause' | 'resume' | 'reset'; outcome?: string }) => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.simulate(match.id, payload, token);
      if (payload.action === 'pause') setStatusMsg('Simulator paused.');
      else if (payload.action === 'resume') setStatusMsg('Simulator resumed (every ~2.8s).');
      else if (payload.action === 'reset') setStatusMsg('Match reset to a fresh cycle.');
      else setStatusMsg(`Delivered seq ${res.ball?.seq ?? ''}: ${res.ball?.label ?? ''} (${res.status}).`);
      onUpdated();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">Simulator controls</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Admin-only controls for {match.title} (POST /api/matches/{match.id}/simulate).
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Auto-loop status</div>
            <div className="font-display text-xl font-bold text-[var(--text-primary)]">
              {match.simulatorRunning ? 'Running automatically' : 'Paused'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {match.simulatorRunning ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'pause' })}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-amber)]"
              >
                <Pause className="h-4 w-4" />
                Pause loop
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'resume' })}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--accent-amber)] px-4 text-xs font-semibold text-[#12100C] hover:bg-[#FFC94A]"
              >
                <Play className="h-4 w-4" />
                Resume loop
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'reset' })}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-4 text-xs font-semibold text-[#FFB3B5] hover:bg-[#E5484D]/20"
            >
              <RotateCcw className="h-4 w-4" />
              Reset cycle
            </button>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-3">
            Deliver a specific ball immediately
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {OUTCOMES.map((o) => (
              <button
                key={o.code}
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'ball', outcome: o.code })}
                className={`min-h-[46px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                  o.code === 'W'
                    ? 'border-[#E5484D]/50 bg-[#E5484D]/15 text-[#FFB3B5] hover:bg-[#E5484D]/25'
                    : o.code === '6' || o.code === '4'
                      ? 'border-[var(--border-amber)] bg-[var(--accent-amber)]/15 text-[var(--accent-amber)] hover:bg-[var(--accent-amber)]/25'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-amber)]'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {statusMsg && (
          <div role="status" className="rounded-lg border border-[var(--border-amber)] bg-[var(--accent-amber)]/10 px-3.5 py-2.5 text-xs text-[var(--accent-amber)]">
            {statusMsg}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3.5 py-2.5 text-xs text-[#FFB3B5]">
            {error}
          </div>
        )}
      </section>
    </div>
  );
}
