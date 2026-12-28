import React from 'react';
import { useGame } from '../core/GameContext';
import { MATERIAL_SOURCES, MATERIALS } from '../core/engine';

/** Permanent 8-material bar cleanly fitting Desktop (1 row) & Mobile Landscape (scrollable compact strip) */
export const MaterialBar: React.FC = () => {
  const { state, pushToast } = useGame();

  return (
    <div className="flex min-h-[26px] shrink-0 items-center border-b border-amber-500/20 bg-[#0d0b12]/95 px-2 sm:px-3 overflow-x-auto">
      <div className="flex w-full min-w-max items-center justify-between gap-1 sm:grid sm:grid-cols-8 sm:gap-1.5 sm:min-w-0">
        {MATERIALS.map((mat) => {
          const qty = state.materials[mat.id] ?? 0;
          const src = MATERIAL_SOURCES[mat.id];
          return (
            <button
              key={mat.id}
              type="button"
              onClick={() => pushToast(`${mat.name}: ${qty} · ${src.source}`, 'amber')}
              title={`${mat.name} (${qty}) — ${src.source}`}
              className="inline-flex shrink-0 sm:min-w-0 items-center justify-center gap-1 rounded-md border border-zinc-800/80 bg-black/50 px-1.5 py-0.5 text-[10px] font-bold hover:border-amber-500/50 transition-colors"
            >
              <img src={mat.icon} alt={mat.shortName} className="h-3.5 w-3.5 shrink-0 object-contain" />
              <span className="hidden truncate text-[9px] font-medium text-zinc-400 lg:inline">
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
