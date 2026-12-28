import React from 'react';
import { X } from 'lucide-react';
import { useGame } from '../core/GameContext';
import { WORKSHOP_META, getUpgradeCost } from '../core/engine';
import type { WorkshopKey } from '../core/types';
import { HoldRepeatButton } from './HoldRepeatButton';

export const UpgradeModal: React.FC = () => {
  const { state, handleBuyUpgrade, setModal } = useGame();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="obsidian-glass w-full max-w-lg rounded-2xl border border-amber-500/40 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-amber-200">Upgrade Bengkel</h2>
            <p className="text-[11px] text-zinc-400">Tingkatkan kualitas tempa, harga toko, dan kecepatan idle.</p>
          </div>
          <button
            type="button"
            onClick={() => setModal('upgrades', false)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(WORKSHOP_META) as WorkshopKey[]).map((key) => {
            const meta = WORKSHOP_META[key];
            const lv = state.upgrades[key];
            const maxed = lv >= meta.maxLevel;
            const cost = getUpgradeCost(key, lv);
            return (
              <div key={key} className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-black/50 p-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-amber-300">{meta.name}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
                      Lv {lv}/{meta.maxLevel}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-zinc-400">{meta.desc}</p>
                </div>
                <HoldRepeatButton
                  disabled={maxed || state.gold < cost}
                  onAction={() => handleBuyUpgrade(key, { silent: true })}
                  className={`mt-2.5 min-h-[38px] w-full rounded-xl text-xs font-bold ${
                    maxed
                      ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                      : state.gold >= cost
                        ? 'btn-murim-gold'
                        : 'bg-zinc-800 text-zinc-500'
                  }`}
                >
                  {maxed ? 'Maksimal' : `Upgrade (${cost}g)`}
                </HoldRepeatButton>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
