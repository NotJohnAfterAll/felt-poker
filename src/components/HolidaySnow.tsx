'use client';

const FLAKES = [
  { left: '6%', size: 10, duration: '11s', delay: '-2s' },
  { left: '14%', size: 8, duration: '14s', delay: '-6s' },
  { left: '22%', size: 12, duration: '10s', delay: '-4s' },
  { left: '31%', size: 9, duration: '15s', delay: '-9s' },
  { left: '40%', size: 11, duration: '12s', delay: '-1s' },
  { left: '49%', size: 8, duration: '16s', delay: '-7s' },
  { left: '58%', size: 12, duration: '11.5s', delay: '-3s' },
  { left: '66%', size: 9, duration: '13.5s', delay: '-10s' },
  { left: '74%', size: 11, duration: '10.5s', delay: '-5s' },
  { left: '83%', size: 8, duration: '15.5s', delay: '-8s' },
  { left: '91%', size: 10, duration: '12.5s', delay: '-2.5s' },
  { left: '96%', size: 9, duration: '14.5s', delay: '-11s' },
];

export function HolidaySnow() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      {FLAKES.map((f, idx) => (
        <span
          key={idx}
          style={{
            left: f.left,
            fontSize: `${f.size}px`,
            animationDuration: f.duration,
            animationDelay: f.delay,
          }}
          className="snowflake-particle absolute -top-6 select-none text-[#FDF4E3]/45"
        >
          ❄
        </span>
      ))}
    </div>
  );
}
