import React, { useEffect, useState } from 'react';
import { Coins, FlaskConical, Shield, Sparkles, X } from 'lucide-react';
import { MATERIAL_MAP, POTIONS, canAffordMaterials } from '../../core/engine';
import type { BuffPotionId, GameState, MaterialId, PotionId } from '../../core/types';

interface Props {
  state: GameState;
  onUsePotion: (id: BuffPotionId) => void;
  onCraftPotion: (id: PotionId) => void;
  onBuyPotion: (id: PotionId) => void;
  onToggleAutoRestock: () => void;
  onToggleAutoQi: () => void;
  onClose: () => void;
}

export const AlchemyModal: React.FC<Props> = ({
  state,
  onUsePotion,
  onCraftPotion,
  onBuyPotion,
  onToggleAutoRestock,
  onToggleAutoQi,
  onClose,
}) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="obsidian-glass flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-base font-bold text-amber-200">Alkimia & Ramuan Murim</h2>
              <p className="text-[10px] text-zinc-400">Racik, beli, atau minum ramuan buff untuk Tempa, Toko & Raid</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-black/40 px-4 py-2 text-[11px]">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onToggleAutoQi}
              className={`min-h-[30px] rounded-lg border px-2.5 font-bold ${
                state.automation.autoPotionQi
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
              }`}
            >
              Auto Pil Qi: {state.automation.autoPotionQi ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={onToggleAutoRestock}
              className={`min-h-[30px] rounded-lg border px-2.5 font-bold ${
                state.automation.autoRestockPotions
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
              }`}
            >
              Auto-Restock (Gold ≥1.000g): {state.automation.autoRestockPotions ? 'ON' : 'OFF'}
            </button>
          </div>
          <span className="font-bold text-amber-300 inline-flex items-center gap-1">
            <Coins className="h-3.5 w-3.5" />
            {state.gold.toLocaleString('id-ID')}g
          </span>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2 min-h-0 content-start">
          {POTIONS.map((p) => {
            const owned =
              p.id === 'stabilizer'
                ? state.consumables.stabilizer ?? 0
                : state.potions[p.id] ?? 0;
            const canCraft = canAffordMaterials(state.materials, p.craftMaterials);
            const activeUntil = p.kind === 'buff' ? (state.activeBuffs[p.id as BuffPotionId] ?? 0) : 0;
            const remSec = Math.max(0, Math.ceil((activeUntil - now) / 1000));
            const remLabel = `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')}`;

            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-2 rounded-xl border bg-black/50 p-3"
                style={{ borderColor: `${p.color}55` }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                        style={{ borderColor: `${p.color}80`, backgroundColor: `${p.color}22`, color: p.color }}
                      >
                        {p.kind === 'enhance' ? (
                          <Shield className="h-4 w-4" />
                        ) : p.kind === 'buff' ? (
                          <Sparkles className="h-4 w-4" />
                        ) : (
                          <FlaskConical className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-[#f2ece1]">{p.name}</div>
                        <div className="text-[10px]" style={{ color: p.color }}>
                          Stok: <strong>{owned}</strong>
                          {remSec > 0 && <span className="ml-2 text-emerald-300">Aktif {remLabel}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[10px] text-zinc-300 leading-snug">{p.effectLabel}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(Object.entries(p.craftMaterials) as [MaterialId, number][]).map(([mid, qty]) => {
                      const have = state.materials[mid] ?? 0;
                      return (
                        <span
                          key={mid}
                          className={`inline-flex items-center gap-0.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] ${
                            have >= qty ? 'text-zinc-200' : 'text-rose-400'
                          }`}
                        >
                          <img src={MATERIAL_MAP[mid].icon} alt={mid} className="h-3 w-3 object-contain" />
                          {qty}/{have}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={!canCraft}
                    onClick={() => onCraftPotion(p.id)}
                    className="min-h-[34px] rounded-lg border border-emerald-500/45 bg-emerald-950/40 text-[10px] font-bold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-40"
                  >
                    Racik
                  </button>
                  <button
                    type="button"
                    disabled={state.gold < p.buyPrice}
                    onClick={() => onBuyPotion(p.id)}
                    className="min-h-[34px] rounded-lg border border-amber-500/45 bg-amber-950/40 text-[10px] font-bold text-amber-200 hover:bg-amber-900/60 disabled:opacity-40"
                  >
                    {p.buyPrice}g
                  </button>
                  {p.kind === 'buff' ? (
                    <button
                      type="button"
                      disabled={owned <= 0}
                      onClick={() => onUsePotion(p.id as BuffPotionId)}
                      className="min-h-[34px] rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-[10px] font-bold text-black hover:brightness-110 disabled:opacity-40"
                    >
                      Minum
                    </button>
                  ) : (
                    <div className="flex items-center justify-center rounded-lg bg-zinc-900/70 text-[9px] text-zinc-400">
                      Otomatis
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
