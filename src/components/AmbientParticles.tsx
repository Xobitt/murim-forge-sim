import React from 'react';

const EMBER_SPECS = [
  { left: '8%', bottom: '6%', size: 3, dur: '6.5s', delay: '0s', bg: '#fbbf24' },
  { left: '19%', bottom: '12%', size: 4, dur: '8.2s', delay: '1.1s', bg: '#fb923c' },
  { left: '31%', bottom: '4%', size: 2, dur: '5.8s', delay: '2.4s', bg: '#fde68a' },
  { left: '46%', bottom: '10%', size: 3, dur: '7.6s', delay: '0.7s', bg: '#f97316' },
  { left: '61%', bottom: '8%', size: 3, dur: '6.9s', delay: '3.2s', bg: '#fbbf24' },
  { left: '74%', bottom: '14%', size: 4, dur: '8.8s', delay: '1.8s', bg: '#fb7185' },
  { left: '86%', bottom: '6%', size: 2, dur: '5.4s', delay: '0.4s', bg: '#fde047' },
  { left: '93%', bottom: '18%', size: 3, dur: '7.2s', delay: '2.9s', bg: '#f59e0b' },
];

const ALTAR_SPECS = [
  { left: '14%', bottom: '12%', size: 3, dur: '7.4s', delay: '0.2s', bg: '#fbbf24' },
  { left: '26%', bottom: '20%', size: 4, dur: '9.1s', delay: '1.4s', bg: '#fb7185' },
  { left: '40%', bottom: '8%', size: 3, dur: '6.8s', delay: '2.6s', bg: '#c084fc' },
  { left: '54%', bottom: '16%', size: 4, dur: '8.0s', delay: '0.9s', bg: '#fbbf24' },
  { left: '68%', bottom: '10%', size: 3, dur: '7.7s', delay: '3.1s', bg: '#f43f5e' },
  { left: '82%', bottom: '22%', size: 3, dur: '8.5s', delay: '1.9s', bg: '#fde68a' },
];

const LANTERN_SPECS = [
  { left: '12%', top: '12%', size: 150, dur: '10s', delay: '0s', bg: 'radial-gradient(circle, rgba(251, 191, 36, 0.28) 0%, rgba(251, 191, 36, 0.08) 45%, transparent 72%)' },
  { left: '76%', top: '16%', size: 170, dur: '12s', delay: '2s', bg: 'radial-gradient(circle, rgba(249, 115, 22, 0.24) 0%, rgba(249, 115, 22, 0.06) 45%, transparent 72%)' },
  { left: '42%', bottom: '8%', size: 190, dur: '11s', delay: '1s', bg: 'radial-gradient(circle, rgba(253, 224, 71, 0.18) 0%, rgba(253, 224, 71, 0.04) 45%, transparent 72%)' },
];

/** Lightweight pure-CSS ambient particles (pointer-events: none, Android WebView friendly) */
export const AmbientParticles: React.FC<{ variant: 'embers' | 'lantern' | 'altar' }> = React.memo(({ variant }) => {
  if (variant === 'lantern') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-[1]">
        {LANTERN_SPECS.map((s, i) => (
          <span
            key={i}
            className="ambient-mist"
            style={{
              left: s.left,
              top: s.top,
              bottom: s.bottom,
              width: s.size,
              height: s.size,
              background: s.bg,
              ['--dur' as string]: s.dur,
              ['--delay' as string]: s.delay,
            }}
          />
        ))}
      </div>
    );
  }

  const list = variant === 'altar' ? ALTAR_SPECS : EMBER_SPECS;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-[1]">
      {list.map((s, i) => (
        <span
          key={i}
          className="ambient-ember"
          style={{
            left: s.left,
            bottom: s.bottom,
            width: s.size,
            height: s.size,
            backgroundColor: s.bg,
            ['--dur' as string]: s.dur,
            ['--delay' as string]: s.delay,
          }}
        />
      ))}
    </div>
  );
});
