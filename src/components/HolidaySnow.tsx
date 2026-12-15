'use client';

const FLAKES = [
  { left: '8%', size: 10, duration: '12s', delay: '-2s' },
  { left: '21%', size: 11, duration: '14s', delay: '-6s' },
  { left: '34%', size: 9, duration: '11s', delay: '-4s' },
  { left: '48%', size: 11, duration: '15s', delay: '-9s' },
  { left: '62%', size: 10, duration: '13s', delay: '-3s' },
  { left: '76%', size: 11, duration: '11.5s', delay: '-7s' },
  { left: '89%', size: 9, duration: '14.5s', delay: '-5s' },
];

export function HolidaySnow() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {FLAKES.map((f, idx) => (
        <span
          key={idx}
          style={{
            left: f.left,
            width: `${Math.max(4, Math.round(f.size * 0.55))}px`,
            height: `${Math.max(4, Math.round(f.size * 0.55))}px`,
            animationDuration: f.duration,
            animationDelay: f.delay,
          }}
          className="snowflake-particle absolute -top-4 rounded-full bg-[#FDF4E3]/40"
        />
      ))}
    </div>
  );
}
