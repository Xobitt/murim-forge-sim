import React from 'react';
import { useGame } from '../core/GameContext';

/** Positioned cleanly at bottom-right above BottomNav so it NEVER overlaps top sub-tabs or header */
export const ToastStack: React.FC = () => {
  const { toasts } = useGame();
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-16 right-3 z-50 flex max-w-[min(90vw,360px)] flex-col items-end gap-1.5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded-xl border px-3 py-1.5 text-[11px] font-semibold shadow-2xl backdrop-blur-md transition-all ${
            t.tone === 'jade'
              ? 'border-emerald-400/70 bg-emerald-950/92 text-emerald-100'
              : t.tone === 'crimson'
                ? 'border-rose-400/70 bg-rose-950/92 text-rose-100'
                : 'border-amber-400/70 bg-amber-950/92 text-amber-100'
          }`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
};
