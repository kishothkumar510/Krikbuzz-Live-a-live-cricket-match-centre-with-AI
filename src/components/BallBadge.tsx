interface BallBadgeProps {
  label: string;
  isWicket?: boolean;
  batterRuns?: number;
  extraType?: string;
  size?: 'sm' | 'md';
}

export function BallBadge({ label, isWicket, batterRuns, extraType, size = 'md' }: BallBadgeProps) {
  const isWideLabel = label.length > 2;
  const dims =
    size === 'sm'
      ? `h-7 ${isWideLabel ? 'min-w-[28px] px-1.5 text-[10px]' : 'w-7 text-[11px]'}`
      : `h-8 ${isWideLabel ? 'min-w-[32px] px-1.5 text-[11px]' : 'w-8 text-xs'}`;

  let style = 'bg-[#2A2722] text-[#E6E0D4] border border-white/10';
  if (isWicket || label === 'W') {
    style = 'bg-[#E5484D] text-white border border-[#F26D71]/60';
  } else if (batterRuns === 6 || label === '6') {
    style = 'bg-[#F5B731] text-[#12100C] font-bold border border-[#FFD675]/60';
  } else if (batterRuns === 4 || label === '4') {
    style = 'bg-[#D99414] text-[#12100C] font-bold border border-[#F5B731]/50';
  } else if (extraType === 'wide' || extraType === 'noball' || label.includes('wd') || label.includes('nb')) {
    style = 'bg-[#26231D] text-[#F5B731] border border-[#F5B731]/35';
  } else if (label === '0') {
    style = 'bg-[#1D1B17] text-[#9A9386] border border-white/10';
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-mono-num font-semibold leading-none ${dims} ${style}`}
    >
      {label}
    </span>
  );
}
