import { useMemo, useState } from 'react';
import type { BallEvent } from '../shared/types';
import { BallBadge } from './BallBadge';

interface BallByBallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

type FeedFilter = 'all' | 'boundaries' | 'wickets';

export function BallByBallFeed({ balls, loading }: BallByBallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const visibleBalls = useMemo(() => {
    const rev = [...balls].sort((a, b) => b.seq - a.seq);
    if (filter === 'boundaries') {
      return rev.filter((b) => b.batterRuns === 4 || b.batterRuns === 6);
    }
    if (filter === 'wickets') {
      return rev.filter((b) => b.isWicket);
    }
    return rev;
  }, [balls, filter]);

  return (
    <section
      aria-label="Ball by ball commentary feed"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)]">
            Ball by ball
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {balls.length} {balls.length === 1 ? 'delivery' : 'deliveries'} recorded · AI commentary updates asynchronously
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1" role="tablist">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'boundaries', label: 'Boundaries' },
              { id: 'wickets', label: 'Wickets' },
            ] as Array<{ id: FeedFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`min-h-[32px] rounded-md px-3 text-xs font-medium transition-colors ${
                filter === f.id
                  ? 'bg-[var(--accent-amber)] text-[#12100C]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface-elevated)]" />
          ))}
        </div>
      ) : visibleBalls.length === 0 ? (
        <div className="py-10 text-center text-sm text-[var(--text-muted)]">
          {filter === 'all'
            ? 'Waiting for the first delivery to be bowled.'
            : `No ${filter} recorded yet in this match.`}
        </div>
      ) : (
        <ul className="feed-scroll mt-2 max-h-[460px] divide-y divide-[var(--border-subtle)] overflow-y-auto pr-1">
          {visibleBalls.slice(0, 40).map((ball) => (
            <li
              key={`${ball.cycle}-${ball.seq}`}
              className="animate-ball-in flex items-start gap-3 py-3.5"
              data-seq={ball.seq}
            >
              <span className="mt-1.5 w-8 shrink-0 font-mono-num text-xs text-[var(--text-muted)]">
                {ball.displayOver}
              </span>
              <BallBadge
                label={ball.label}
                isWicket={ball.isWicket}
                batterRuns={ball.batterRuns}
                extraType={ball.extraType}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {ball.bowler} to {ball.striker}
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    Inn {ball.innings} · Seq {ball.seq}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {ball.commentary}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
