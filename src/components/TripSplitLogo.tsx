'use client';

export function TripSplitLogo({
  size = 'md',
  showWordmark = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}) {
  const iconDims =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {/* Split Map Pin Mark matching brand identity (Navy left + Coral right + diagonal split ring) */}
      <svg
        viewBox="0 0 100 116"
        className={`${iconDims} shrink-0`}
        aria-hidden="true"
      >
        <defs>
          <clipPath id="tripsplit-pin-left">
            <polygon points="0,0 64,0 32,116 0,116" />
          </clipPath>
          <clipPath id="tripsplit-pin-right">
            <polygon points="70,0 100,0 100,116 38,116" />
          </clipPath>
        </defs>

        {/* Left half of pin — Deep Navy */}
        <path
          d="M50 6 C25.7 6 6 25.7 6 50 C6 79.5 50 110 50 110 C50 110 94 79.5 94 50 C94 25.7 74.3 6 50 6 Z"
          className="fill-brand-navy dark:fill-slate-200"
          clipPath="url(#tripsplit-pin-left)"
        />

        {/* Right half of pin — Sunset Coral */}
        <path
          d="M50 6 C25.7 6 6 25.7 6 50 C6 79.5 50 110 50 110 C50 110 94 79.5 94 50 C94 25.7 74.3 6 50 6 Z"
          fill="#FF5A5F"
          clipPath="url(#tripsplit-pin-right)"
        />

        {/* Center white ring & diagonal slash */}
        <circle
          cx="50"
          cy="48"
          r="15.5"
          fill="none"
          className="stroke-white dark:stroke-slate-950"
          strokeWidth="6.5"
        />
        <line
          x1="67"
          y1="4"
          x2="35"
          y2="112"
          className="stroke-white dark:stroke-slate-950"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
      </svg>

      {showWordmark && (
        <span
          className={`${textSize} font-extrabold tracking-tight text-brand-navy dark:text-white`}
        >
          tripsplit
        </span>
      )}
    </div>
  );
}
