import { useState } from 'react';
import type { MatchScorecard } from '../shared/types';

interface FullScorecardViewProps {
  scorecard: MatchScorecard;
}

export function FullScorecardView({ scorecard }: FullScorecardViewProps) {
  const [tab, setTab] = useState<1 | 2>(scorecard.activeInnings.innings);
  const inn = tab === 1 ? scorecard.innings1 : scorecard.innings2;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">Full scorecard</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Computed directly from sequenced ball deliveries (legal balls only for overs).
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 1}
            onClick={() => setTab(1)}
            className={`min-h-[38px] rounded-md px-4 text-xs font-semibold transition-colors ${
              tab === 1 ? 'bg-[var(--accent-amber)] text-[#12100C]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {scorecard.innings1.battingTeam.shortName} · {scorecard.innings1.runs}/{scorecard.innings1.wickets}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 2}
            onClick={() => setTab(2)}
            className={`min-h-[38px] rounded-md px-4 text-xs font-semibold transition-colors ${
              tab === 2 ? 'bg-[var(--accent-amber)] text-[#12100C]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {scorecard.innings2.battingTeam.shortName} · {scorecard.innings2.runs}/{scorecard.innings2.wickets}
          </button>
        </div>
      </div>

      {/* Batting Table */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-baseline justify-between gap-2 px-5 py-3.5 border-b border-[var(--border-subtle)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {inn.battingTeam.name} batting
          </h3>
          <span className="font-mono-num text-sm font-bold text-[var(--accent-amber)]">
            {inn.runs}/{inn.wickets} ({inn.overs} ov · CRR {inn.runRate.toFixed(2)})
          </span>
        </div>

        {inn.batters.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
            This innings has not started yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2.5 pl-5 font-medium">Batter</th>
                  <th className="py-2.5 px-3 font-medium text-right">R</th>
                  <th className="py-2.5 px-3 font-medium text-right">B</th>
                  <th className="py-2.5 px-3 font-medium text-right">4s</th>
                  <th className="py-2.5 px-3 font-medium text-right">6s</th>
                  <th className="py-2.5 pr-5 font-medium text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {inn.batters.map((b) => (
                  <tr key={b.name}>
                    <td className="py-3 pl-5">
                      <div className="font-medium text-[var(--text-primary)]">{b.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{b.dismissal}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-bold text-[var(--text-primary)]">{b.runs}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{b.balls}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{b.fours}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{b.sixes}</td>
                    <td className="py-3 pr-5 text-right font-mono-num text-[var(--text-secondary)]">{b.strikeRate.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/45 px-5 py-2.5 text-xs text-[var(--text-secondary)]">
          <span>
            Extras: <strong className="font-mono-num text-[var(--text-primary)]">{inn.extras.total}</strong> (w {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
          </span>
          <span className="font-mono-num">
            Total: <strong className="text-[var(--text-primary)]">{inn.runs}/{inn.wickets}</strong> ({inn.overs} overs)
          </span>
        </div>
      </section>

      {/* Bowling Table */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {inn.bowlingTeam.name} bowling
          </h3>
        </div>

        {inn.bowlers.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
            No overs bowled yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2.5 pl-5 font-medium">Bowler</th>
                  <th className="py-2.5 px-3 font-medium text-right">O</th>
                  <th className="py-2.5 px-3 font-medium text-right">M</th>
                  <th className="py-2.5 px-3 font-medium text-right">R</th>
                  <th className="py-2.5 px-3 font-medium text-right">W</th>
                  <th className="py-2.5 pr-5 font-medium text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {inn.bowlers.map((bw) => (
                  <tr key={bw.name}>
                    <td className="py-3 pl-5 font-medium text-[var(--text-primary)]">{bw.name}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{bw.overs}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{bw.maidens}</td>
                    <td className="py-3 px-3 text-right font-mono-num text-[var(--text-secondary)]">{bw.runs}</td>
                    <td className="py-3 px-3 text-right font-mono-num font-bold text-[var(--accent-amber)]">{bw.wickets}</td>
                    <td className="py-3 pr-5 text-right font-mono-num text-[var(--text-secondary)]">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Fall of wickets */}
      {inn.fallOfWickets.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Fall of wickets</h3>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--text-secondary)]">
            {inn.fallOfWickets.map((f) => (
              <span key={f.wicketNumber} className="font-mono-num">
                <strong className="text-[var(--text-primary)]">{f.wicketNumber}-{f.score}</strong> ({f.batter}, {f.over} ov)
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
