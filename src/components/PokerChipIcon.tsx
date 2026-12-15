'use client';

interface PokerChipIconProps {
  variant?: 'gold' | 'emerald' | 'crimson';
  size?: number;
  className?: string;
}

export function PokerChipIcon({
  variant = 'gold',
  size = 18,
  className = '',
}: PokerChipIconProps) {
  const palette =
    variant === 'emerald'
      ? { outer: '#147A53', inner: '#083A27', spot: '#FDF4E3', ring: '#C92A42' }
      : variant === 'crimson'
        ? { outer: '#C92A42', inner: '#5E0D1B', spot: '#FDF4E3', ring: '#147A53' }
        : { outer: '#E59A24', inner: '#5C3408', spot: '#FDF4E3', ring: '#C92A42' };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10.5" fill={palette.outer} stroke="#19080B" strokeWidth="1.2" />
      <circle
        cx="12"
        cy="12"
        r="8.4"
        stroke={palette.spot}
        strokeWidth="2.2"
        strokeDasharray="2.5 3.4"
      />
      <circle
        cx="12"
        cy="12"
        r="8.4"
        stroke={palette.ring}
        strokeWidth="1.1"
        strokeDasharray="1.2 10.6"
        strokeDashoffset="2.8"
      />
      <circle cx="12" cy="12" r="5.3" fill={palette.inner} stroke={palette.spot} strokeWidth="0.9" />
      <circle cx="12" cy="12" r="2.1" fill={palette.spot} opacity="0.9" />
    </svg>
  );
}
