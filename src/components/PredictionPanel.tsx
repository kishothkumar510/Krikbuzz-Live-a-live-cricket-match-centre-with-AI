import { useState } from 'react';
import { Lock } from 'lucide-react';
import { getNextPredictableOver, PREDICTION_BUCKETS } from '../shared/cricket';
import type { MatchScorecard, PredictionBucket, PredictionRecord, PublicUser } from '../shared/types';
import { api, ApiError } from '../utils/api';

interface PredictionPanelProps {
  matchId: string;
  scorecard: MatchScorecard;
  maxOvers: number;
  user: PublicUser | null;
  token: string | null;
  predictions: PredictionRecord[];
  onPredictionCreated: (pred: PredictionRecord) => void;
  onRequireAuth: () => void;
}

const BUCKET_META: Record<PredictionBucket, { label: string; hint: string }> = {
  '0-5': { label: '0–5 runs', hint: 'Tight over / wicket' },
  '6-10': { label: '6–10 runs', hint: 'Balanced scoring' },
  '11+': { label: '11+ runs', hint: 'Big hitting over' },
};

export function PredictionPanel({
  matchId,
  scorecard,
  maxOvers,
  user,
  token,
  predictions,
  onPredictionCreated,
  onRequireAuth,
}: PredictionPanelProps) {
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const nextOver = getNextPredictableOver(scorecard, maxOvers);
  const existingForTarget = predictions.find(
    (p) => p.innings === nextOver.innings && p.over === nextOver.over && p.status === 'pending'
  );

  const handlePredict = async (bucket: PredictionBucket) => {
    setError(null);
    setSuccess(null);
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSubmitting(bucket);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: nextOver.innings, over: nextOver.over, bucket },
        token
      );
      onPredictionCreated(res.prediction);
      setSuccess(`Locked ${bucket} runs for Innings ${nextOver.innings}, Over ${nextOver.over}.`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not save prediction. Please try again.');
      }
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{nextOver.label}</h3>
          <span className="text-xs text-[var(--text-muted)]">
            {nextOver.isOpen ? 'Open' : 'Locked'}
          </span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Pick total runs in the next over before it starts. Exact hit scores 10 pts, adjacent bucket scores 3 pts.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2.5">
          {PREDICTION_BUCKETS.map((bucket) => {
            const isSelected = existingForTarget?.bucket === bucket;
            const disabled = !nextOver.isOpen || Boolean(existingForTarget) || submitting !== null;

            return (
              <button
                key={bucket}
                type="button"
                disabled={disabled}
                onClick={() => handlePredict(bucket)}
                className={`flex min-h-[52px] items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                  isSelected
                    ? 'border-[var(--accent-amber)] bg-[var(--accent-amber)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 text-[var(--text-primary)] hover:border-[var(--border-amber)] disabled:opacity-55 disabled:hover:border-[var(--border-subtle)]'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold font-mono-num">{BUCKET_META[bucket].label}</div>
                  <div className="text-xs text-[var(--text-muted)]">{BUCKET_META[bucket].hint}</div>
                </div>
                <span className="text-xs font-semibold text-[var(--accent-amber)]">
                  {isSelected
                    ? 'Picked'
                    : submitting === bucket
                      ? 'Saving...'
                      : !nextOver.isOpen
                        ? 'Locked'
                        : 'Select'}
                </span>
              </button>
            );
          })}
        </div>

        {!user && (
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Sign in to submit your pick and join the live leaderboard.
          </p>
        )}

        {existingForTarget && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--border-amber)] bg-[var(--accent-amber)]/10 px-3 py-2 text-xs text-[var(--accent-amber)]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Your pick for Over {nextOver.over}: <strong>{existingForTarget.bucket} runs</strong>. Scored automatically when the over ends.
            </span>
          </div>
        )}

        {success && !existingForTarget && (
          <div role="status" className="mt-3 rounded-lg border border-[var(--border-amber)] bg-[var(--accent-amber)]/10 px-3 py-2 text-xs text-[var(--accent-amber)]">
            {success}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-3 rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3 py-2 text-xs text-[#FFB3B5]">
            {error}
          </div>
        )}
      </div>

      {/* Recent picks */}
      <div className="border-t border-[var(--border-subtle)] pt-4">
        <h4 className="text-xs font-semibold text-[var(--text-secondary)]">Your recent picks</h4>
        {predictions.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            {user ? 'No predictions submitted for this match yet.' : 'Sign in to track your over picks.'}
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {predictions.slice(0, 6).map((pred) => (
              <li
                key={pred.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)]/45 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    Inn {pred.innings} · Ov {pred.over}
                  </span>
                  <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-secondary)]">Picked {pred.bucket}</span>
                </div>
                {pred.status === 'scored' ? (
                  <span
                    className={`font-mono-num font-semibold ${
                      (pred.points ?? 0) >= 10
                        ? 'text-[var(--accent-amber)]'
                        : (pred.points ?? 0) > 0
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    +{pred.points} pts ({pred.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-[var(--text-muted)]">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
