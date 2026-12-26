import { Bell, BellOff, ChevronRight, Moon, Sun, Users } from 'lucide-react';
import type { InningsHighlight, MatchScorecard, MatchSummary } from '../shared/types';
import type { ConnectionState } from '../hooks/useMatchSocket';
import { BallBadge } from './BallBadge';

interface ScoreboardHeroProps {
  match: MatchSummary;
  scorecard: MatchScorecard;
  connectionState: ConnectionState;
  activeClients: number;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
  onOpenScorecard: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  replayedNotice: string | null;
}

export function ScoreboardHero({
  match,
  scorecard,
  connectionState,
  activeClients,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  onOpenScorecard,
  theme,
  onToggleTheme,
  replayedNotice,
}: ScoreboardHeroProps) {
  const active = scorecard.activeInnings;
  const strikerStats = active.batters.find((b) => b.name === active.striker);
  const nonStrikerStats = active.batters.find((b) => b.name === active.nonStriker);
  const bowlerStats = active.bowlers.find((b) => b.name === active.currentBowler);

  const liveColor =
    connectionState === 'live'
      ? 'bg-[#E5484D]'
      : connectionState === 'reconnecting' || connectionState === 'connecting'
        ? 'bg-[#F5B731]'
        : 'bg-[#7F796C]';

  const liveLabel =
    connectionState === 'live'
      ? 'Live'
      : connectionState === 'reconnecting'
        ? 'Reconnecting'
        : connectionState === 'connecting'
          ? 'Connecting'
          : 'Offline cache';

  const latestHighlight: InningsHighlight | null =
    (scorecard.innings2.isComplete && match.innings2Summary) ||
    (scorecard.innings1.isComplete && match.innings1Summary) ||
    null;

  return (
    <section
      aria-label="Live scoreboard"
      className="scoreboard-surface rounded-2xl border border-[var(--border-amber)] p-5 sm:p-6"
    >
      {/* Top metadata line — clean unboxed text with separators */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <span className={`h-2 w-2 rounded-full ${liveColor}`} aria-hidden="true" />
              {liveLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{match.series}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{match.venue}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="hidden sm:inline-flex items-center gap-1 px-2 text-xs font-mono-num text-[var(--text-muted)]"
            title="Connected fans watching this match"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {Math.max(1, activeClients)}
          </span>
          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-label={wicketAlertsEnabled ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
            title={wicketAlertsEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
              wicketAlertsEnabled
                ? 'border-[var(--border-amber)] bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {wicketAlertsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenScorecard}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-amber)] transition-colors whitespace-nowrap"
          >
            Scorecard
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {replayedNotice && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-[var(--border-amber)] bg-[var(--accent-amber)]/10 px-3 py-1.5 text-xs text-[var(--accent-amber)]"
        >
          {replayedNotice}
        </div>
      )}

      {/* Main score display */}
      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-display text-lg font-extrabold text-white shadow-inner"
            style={{ backgroundColor: active.battingTeam.primaryColor }}
            aria-hidden="true"
          >
            {active.battingTeam.shortName}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--text-muted)]">
              Innings {active.innings} batting
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] truncate">
              {active.battingTeam.name}
            </h1>
            {active.innings === 2 && (
              <div className="mt-0.5 text-xs font-mono-num text-[var(--text-secondary)]">
                {scorecard.innings1.battingTeam.shortName} {scorecard.innings1.runs}/{scorecard.innings1.wickets}{' '}
                <span className="text-[var(--text-muted)]">({scorecard.innings1.overs} ov)</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-baseline gap-3 sm:flex-col sm:items-end sm:gap-0">
          <div
            className="font-display text-5xl sm:text-6xl font-extrabold leading-none tracking-tight text-[var(--accent-amber)] font-mono-num"
            aria-live="polite"
            data-testid="live-score"
          >
            {active.runs}/{active.wickets}
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono-num text-[var(--text-secondary)] mt-1">
            <span data-testid="live-overs">{active.overs} / {match.maxOvers}.0 ov</span>
            <span aria-hidden="true">·</span>
            <span>CRR {active.runRate.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Chase bar or Innings status strip */}
      {scorecard.resultText ? (
        <div className="mt-4 rounded-xl bg-[var(--accent-amber)] px-4 py-2.5 text-center text-sm font-bold text-[#12100C]">
          {scorecard.resultText} — new demo cycle starting shortly
        </div>
      ) : scorecard.target !== null && scorecard.runsNeeded !== null && scorecard.ballsRemaining !== null ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--accent-amber)] px-4 py-2.5 text-[#12100C]">
          <span className="text-sm font-bold font-mono-num">
            Need {scorecard.runsNeeded} runs from {scorecard.ballsRemaining} balls
          </span>
          <span className="text-xs font-semibold font-mono-num">
            Target {scorecard.target} · RRR {(scorecard.requiredRunRate ?? 0).toFixed(2)}
          </span>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-4 py-2 text-xs text-[var(--text-secondary)]">
          <span>
            Partnership:{' '}
            <strong className="font-mono-num text-[var(--text-primary)]">
              {scorecard.currentPartnership.runs} ({scorecard.currentPartnership.balls})
            </strong>
          </span>
          <span className="font-mono-num">
            Proj. score ({match.maxOvers} ov):{' '}
            <strong className="text-[var(--text-primary)]">
              {active.legalBalls > 0 ? Math.round(active.runRate * match.maxOvers) : '—'}
            </strong>
          </span>
        </div>
      )}

      {/* Active batters & bowler */}
      <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-2">
        <div className="space-y-2 text-sm">
          {strikerStats && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--text-primary)] truncate">
                {strikerStats.name}<span className="text-[var(--accent-amber)]">*</span>
              </span>
              <span className="font-mono-num text-xs text-[var(--text-secondary)] shrink-0">
                <strong className="text-sm text-[var(--text-primary)]">{strikerStats.runs}</strong> ({strikerStats.balls}) · SR {strikerStats.strikeRate.toFixed(0)}
              </span>
            </div>
          )}
          {nonStrikerStats && nonStrikerStats.name !== strikerStats?.name && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)] truncate">{nonStrikerStats.name}</span>
              <span className="font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                <strong className="text-sm text-[var(--text-secondary)]">{nonStrikerStats.runs}</strong> ({nonStrikerStats.balls}) · SR {nonStrikerStats.strikeRate.toFixed(0)}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between gap-2 sm:items-end sm:border-l sm:border-[var(--border-subtle)] sm:pl-4">
          {bowlerStats && (
            <div className="flex w-full items-center justify-between gap-2 text-sm">
              <span className="text-[var(--text-secondary)] truncate">
                Bowling: <strong className="text-[var(--text-primary)]">{bowlerStats.name}</strong>
              </span>
              <span className="font-mono-num text-xs text-[var(--text-secondary)] shrink-0">
                {bowlerStats.wickets}-{bowlerStats.runs} ({bowlerStats.overs})
              </span>
            </div>
          )}
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-[11px] font-medium tracking-wider text-[var(--text-muted)] shrink-0">
              This over
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {active.currentOverBalls.length === 0 ? (
                <span className="text-xs text-[var(--text-muted)]">Waiting for first ball</span>
              ) : (
                active.currentOverBalls.map((b) => (
                  <BallBadge
                    key={`${b.cycle}-${b.seq}`}
                    label={b.label}
                    isWicket={b.isWicket}
                    batterRuns={b.batterRuns}
                    extraType={b.extraType}
                    size="sm"
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* G2: AI Innings Summary & 3 Highlights */}
      {latestHighlight && (
        <div className="mt-5 rounded-xl border border-[var(--border-amber)] bg-[var(--bg-canvas)]/70 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-[var(--accent-amber)]">
              Innings {latestHighlight.innings} AI summary · {latestHighlight.teamName}
            </h2>
            <span className="font-mono-num text-xs text-[var(--text-secondary)] whitespace-nowrap shrink-0">
              {latestHighlight.scoreText}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-[var(--text-primary)]">{latestHighlight.summary}</p>
          <ul className="mt-2.5 space-y-1 text-xs text-[var(--text-secondary)]">
            {latestHighlight.highlights.map((line, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono-num text-[var(--accent-amber)]">{i + 1}.</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
