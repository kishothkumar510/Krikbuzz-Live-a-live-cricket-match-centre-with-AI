import { useState } from 'react';
import type { MatchScorecard } from '../shared/types';

interface RunsPerOverChartProps {
  scorecard: MatchScorecard;
  maxOvers: number;
}

export function RunsPerOverChart({ scorecard, maxOvers }: RunsPerOverChartProps) {
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(scorecard.activeInnings.innings);

  const inningsData =
    selectedInnings === 2 && scorecard.innings2.legalBalls > 0
      ? scorecard.innings2
      : selectedInnings === 2 && scorecard.innings1.isComplete
        ? scorecard.innings2
        : scorecard.innings1;

  const displayCount = Math.min(maxOvers, Math.max(6, inningsData.oversList.length));
  const slots = Array.from({ length: displayCount }, (_, idx) => {
    const overNum = idx + 1;
    return inningsData.oversList.find((o) => o.over === overNum) ?? null;
  });

  const maxRuns = Math.max(16, ...slots.map((s) => s?.runs ?? 0));

  return (
    <section
      aria-label="Runs per over chart"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)]">
            Runs per over · Bowler
          </h2>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={selectedInnings === 1}
            onClick={() => setSelectedInnings(1)}
            className={`min-h-[30px] rounded-md px-3 text-xs font-semibold transition-colors ${
              selectedInnings === 1
                ? 'bg-[var(--accent-amber)] text-[#12100C]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {scorecard.innings1.battingTeam.shortName}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedInnings === 2}
            onClick={() => setSelectedInnings(2)}
            disabled={scorecard.innings2.legalBalls === 0 && !scorecard.innings1.isComplete}
            className={`min-h-[30px] rounded-md px-3 text-xs font-semibold transition-colors disabled:opacity-40 ${
              selectedInnings === 2
                ? 'bg-[var(--accent-amber)] text-[#12100C]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {scorecard.innings2.battingTeam.shortName}
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-6 gap-2.5 sm:gap-4 items-end">
        {slots.map((over, idx) => {
          const overNum = idx + 1;
          const heightPct = over ? Math.max(12, Math.round((over.runs / maxRuns) * 100)) : 4;
          const hasWicket = Boolean(over && over.wickets > 0);
          const bowlerSurname = over ? over.bowler.split(' ').slice(-1)[0] : '—';

          return (
            <div key={overNum} className="flex flex-col items-center gap-2">
              <div className="relative flex h-24 w-full items-end justify-center rounded-t-md bg-white/[0.025]">
                {over && (
                  <span
                    className="mb-1 text-xs font-mono-num font-bold text-[var(--text-primary)]"
                    style={{ position: 'absolute', bottom: `${heightPct}%` }}
                  >
                    {over.runs}
                  </span>
                )}
                <div
                  className={`w-full rounded-t-md transition-all duration-300 ${
                    !over
                      ? 'bg-[var(--border-subtle)]'
                      : hasWicket
                        ? 'bg-[#E5484D]'
                        : 'bg-[var(--accent-amber)]'
                  }`}
                  style={{ height: `${heightPct}%` }}
                  title={
                    over
                      ? `Over ${overNum}: ${over.runs} runs, ${over.wickets} wkt (${over.bowler})`
                      : `Over ${overNum}: not bowled yet`
                  }
                />
              </div>
              <div className="text-center leading-tight">
                <div className="text-[11px] font-mono-num text-[var(--text-muted)]">Ov {overNum}</div>
                <div className="text-xs font-medium text-[var(--text-secondary)] truncate max-w-[68px]">
                  {bowlerSurname}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-4 text-[11px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-amber)]" aria-hidden="true" />
          Runs over
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#E5484D]" aria-hidden="true" />
          Wicket taken in over
        </span>
      </div>
    </section>
  );
}
