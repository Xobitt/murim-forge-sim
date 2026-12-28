import React from 'react';
import { useGame } from '../core/GameContext';
import { MATERIAL_MAP } from '../core/engine';
import type { MaterialId } from '../core/types';

export const OfflineRewardModal: React.FC = () => {
  const { offlineReward, handleClaimOfflineReward } = useGame();
  if (!offlineReward) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="obsidian-glass w-full max-w-sm rounded-2xl border border-emerald-400/50 p-5 text-center shadow-2xl">
        <h2 className="font-display text-lg font-bold text-emerald-300">Hadiah Idle Offline!</h2>
        <p className="mt-1 text-xs text-zinc-300">
          Murid bengkelmu bekerja selama {Math.round(offlineReward.secondsAway / 60)} menit.
        </p>
        <div className="my-3 rounded-xl bg-black/50 p-3 space-y-1.5 text-sm">
          <div className="font-bold text-amber-300">+{offlineReward.gold} Gold</div>
          {(Object.entries(offlineReward.materials) as [MaterialId, number][]).map(([k, v]) => (
            <div key={k} className="inline-flex items-center gap-1.5 mx-2 text-xs text-zinc-200">
              <img src={MATERIAL_MAP[k].icon} alt={MATERIAL_MAP[k].shortName} className="h-4 w-4" />+{v}{' '}
              {MATERIAL_MAP[k].shortName}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={handleClaimOfflineReward}
          className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black"
        >
          Klaim Semua
        </button>
      </div>
    </div>
  );
};
