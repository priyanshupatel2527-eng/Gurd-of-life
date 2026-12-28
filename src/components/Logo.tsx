interface LogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export function GuardLogo({ variant = 'light', compact = false }: LogoProps) {
  const textColor = variant === 'light' ? 'text-white' : 'text-[#0B1426]';
  const shieldFill = variant === 'light' ? '#13223D' : '#0B1426';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={compact ? 28 : 32}
        height={compact ? 28 : 32}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M20 3L6 8.6V18.8C6 27.6 11.9 35.1 20 37.5C28.1 35.1 34 27.6 34 18.8V8.6L20 3Z"
          fill={shieldFill}
          stroke="#C9A227"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M20 9.5L11.5 12.9V18.7C11.5 24.3 15.1 29.2 20 31.1C24.9 29.2 28.5 24.3 28.5 18.7V12.9L20 9.5Z"
          stroke="#DFBC4F"
          strokeWidth="1"
          strokeOpacity="0.45"
        />
        <path
          d="M20 14L20 26M15.5 18.5H24.5"
          stroke="#DFBC4F"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`font-display font-bold tracking-[0.06em] whitespace-nowrap shrink-0 ${
          compact ? 'text-sm' : 'text-[15px]'
        } ${textColor}`}
      >
        GUARD OF LIFE
      </span>
    </span>
  );
}
