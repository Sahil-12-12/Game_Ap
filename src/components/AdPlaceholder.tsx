import { Megaphone } from 'lucide-react';

export function AdPlaceholder({
  variant = 'banner',
}: {
  variant?: 'banner' | 'interstitial' | 'rewarded';
}) {
  const config = {
    banner: { label: 'Banner Ad', h: 'h-16', sub: '728×90' },
    interstitial: { label: 'Interstitial Ad', h: 'h-32', sub: 'Full-screen' },
    rewarded: { label: 'Rewarded Ad', h: 'h-20', sub: 'Watch to earn' },
  }[variant];

  return (
    <div
      className={`flex ${config.h} w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-300 bg-ink-50 text-ink-400 dark:border-ink-700 dark:bg-ink-900/50 dark:text-ink-500`}
      aria-label={`${config.label} placeholder`}
    >
      <Megaphone size={16} />
      <span className="text-xs font-semibold">{config.label}</span>
      <span className="text-[10px] opacity-70">· {config.sub}</span>
    </div>
  );
}
