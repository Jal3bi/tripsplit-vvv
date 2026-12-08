'use client';

type BadgeTone = 'neutral' | 'coral' | 'orange' | 'emerald' | 'navy';

interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  coral: 'bg-rose-50 text-brand-coral dark:bg-rose-950/60 dark:text-rose-300',
  orange: 'bg-orange-50 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  emerald:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  navy: 'bg-indigo-50 text-brand-navy dark:bg-indigo-950/60 dark:text-indigo-300',
};

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
