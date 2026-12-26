import type { LeaderboardEntry } from '../shared/types';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}

export function LeaderboardPanel({ entries, currentUserId }: LeaderboardPanelProps) {
  if (entries.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-[var(--text-muted)]">
        Leaderboard updates automatically as overs finish. Make a prediction to claim the top spot.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Live leaderboard</h3>
        <span className="text-[11px] text-[var(--text-muted)]">10 exact · 3 adjacent</span>
      </div>

      <table className="mt-2 w-full text-left text-xs">
        <thead>
          <tr className="text-[11px] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            <th className="py-2 font-medium w-8">#</th>
            <th className="py-2 font-medium">Fan</th>
            <th className="py-2 font-medium text-right">Exact</th>
            <th className="py-2 font-medium text-right">Pts</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {entries.map((row) => {
            const isMe = currentUserId && row.userId === currentUserId;
            return (
              <tr
                key={row.userId}
                className={isMe ? 'bg-[var(--accent-amber)]/10 text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}
              >
                <td className="py-2.5 font-mono-num font-semibold text-[var(--text-muted)]">
                  {row.rank}
                </td>
                <td className="py-2.5 font-medium text-[var(--text-primary)] truncate max-w-[140px]">
                  {row.userName}
                  {isMe && <span className="ml-1.5 text-[11px] text-[var(--accent-amber)]">(you)</span>}
                </td>
                <td className="py-2.5 text-right font-mono-num">{row.exactHits}</td>
                <td className="py-2.5 text-right font-mono-num font-bold text-[var(--accent-amber)]">
                  {row.points}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
