import React from 'react';
import { useGame } from '../core/GameContext';

export const ToastStack: React.FC = () => {
  const { toasts } = useGame();
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-1.5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`whitespace-nowrap rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-xl backdrop-blur-md ${
            t.tone === 'jade'
              ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-100'
              : t.tone === 'crimson'
                ? 'border-rose-400/60 bg-rose-950/90 text-rose-100'
                : 'border-amber-400/60 bg-amber-950/90 text-amber-100'
          }`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
};
