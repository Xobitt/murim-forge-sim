import React from 'react';
import { useGame } from '../core/GameContext';
import { MATERIAL_SOURCES, MATERIALS } from '../core/engine';

/** Permanent 6-material bar visible across every screen (Desktop & Mobile Landscape) */
export const MaterialBar: React.FC = () => {
  const { state, pushToast } = useGame();

  return (
    <div className="flex h-7 shrink-0 items-center justify-between gap-1 border-b border-amber-500/15 bg-[#0e0c13]/95 px-2 sm:px-3 overflow-x-auto">
      <div className="grid w-full grid-cols-6 gap-1 sm:gap-2">
        {MATERIALS.map((mat) => {
          const qty = state.materials[mat.id] ?? 0;
          const src = MATERIAL_SOURCES[mat.id];
          return (
            <button
              key={mat.id}
              type="button"
              onClick={() => pushToast(`${mat.name}: ${qty} · ${src.source}`, 'amber')}
              title={`${mat.name} (${qty}) — ${src.source}`}
              className="inline-flex min-w-0 items-center justify-center gap-1 rounded-md border border-zinc-800/80 bg-black/45 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-bold hover:border-amber-500/50 transition-colors"
            >
              <img src={mat.icon} alt={mat.shortName} className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 object-contain" />
              <span className="hidden truncate text-[10px] font-medium text-zinc-400 md:inline">
                {mat.shortName}
              </span>
              <span className={qty > 0 ? 'text-zinc-100' : 'text-rose-400'}>{qty}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
