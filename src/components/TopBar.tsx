import type { PublicUser } from '../shared/types';

export type NavView = 'live' | 'scorecard' | 'matches' | 'admin';

interface TopBarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  user: PublicUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function TopBar({ activeView, onSelectView, user, onOpenAuth, onLogout }: TopBarProps) {
  const navItems: Array<{ id: NavView; label: string }> = [
    { id: 'live', label: 'Live' },
    { id: 'scorecard', label: 'Scorecard' },
    { id: 'matches', label: 'Matches' },
    ...(user?.role === 'admin' ? [{ id: 'admin' as NavView, label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('live')}
          className="font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-amber)] rounded"
        >
          Krikbuzz <span className="text-[var(--accent-amber)]">Live</span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-amber)] rounded ${
                  active
                    ? 'text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[var(--accent-amber)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              title={`Signed in as ${user.name} (${user.role}). Click to sign out.`}
              className="min-h-[38px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-amber)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-amber)]"
            >
              {user.name} · Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[38px] rounded-lg bg-[var(--accent-amber)] px-4 py-1.5 text-xs font-semibold text-[#12100C] hover:bg-[#FFC94A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-amber)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
