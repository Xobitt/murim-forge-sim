import React, { useState } from 'react';
import { Coins, FlaskConical, Sparkles, X } from 'lucide-react';
import { useTick } from '../../core/TickContext';
import { MATERIAL_MAP, PERMANENT_PILLS, POTIONS, canAffordMaterials, formatDurationCompact } from '../../core/engine';
import type { BuffPotionId, GameState, MaterialId, PermanentPillId, PotionId } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';

interface Props {
  state: GameState;
  onUsePotion: (id: BuffPotionId, opts?: { silent?: boolean }) => boolean;
  onCraftPotion: (id: PotionId, opts?: { silent?: boolean }) => boolean;
  onBuyPotion: (id: PotionId, opts?: { silent?: boolean }) => boolean;
  onCraftPermanentPill: (id: PermanentPillId, opts?: { silent?: boolean }) => boolean;
  onToggleAutoRestock: () => void;
  onToggleAutoQi: () => void;
  onClose: () => void;
}

export const AlchemyModal: React.FC<Props> = ({
  state,
  onUsePotion,
  onCraftPotion,
  onBuyPotion,
  onCraftPermanentPill,
  onToggleAutoRestock,
  onToggleAutoQi,
  onClose,
}) => {
  const { nowTs: now } = useTick();
  const [subTab, setSubTab] = useState<'elixirs' | 'permanent'>('elixirs');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-sm">
      <div className="obsidian-glass murim-ornate flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-500/45 shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-base font-bold text-amber-200">Alkimia &amp; Ramuan Murim</h2>
              <p className="text-[10px] text-zinc-400">
                Tekan &amp; tahan <strong>Racik / Beli / Minum</strong> untuk aksi cepat!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-murim-obsidian flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 border-b border-zinc-800 bg-black/50 px-4 py-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('elixirs')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
              subTab === 'elixirs'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" /> Elixir &amp; Pil Qi
          </button>
          <button
            type="button"
            onClick={() => setSubTab('permanent')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
              subTab === 'permanent'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Pil Abadi (Permanen)
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-black/45 px-4 py-2 text-[11px]">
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
              Auto-Restock (≥1.000g): {state.automation.autoRestockPotions ? 'ON' : 'OFF'}
            </button>
          </div>
          <span className="inline-flex items-center gap-1 font-bold text-amber-300">
            <Coins className="h-3.5 w-3.5" />
            {state.gold.toLocaleString('id-ID')}g
          </span>
        </div>

        {subTab === 'permanent' ? (
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-0">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 text-[10px] text-emerald-100">
              <strong>Pil Abadi Permanen:</strong> Diracik dari bahan Dungeon + Gold, lalu diminumkan ke Hero di{' '}
              <strong>Tab Hero → Kultivasi &amp; Pil</strong> (maks 30 butir per jenis per Hero)!
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {PERMANENT_PILLS.map((pill) => {
                const stock = state.permanentPills?.[pill.id] ?? 0;
                const canCraft = state.gold >= pill.goldCost && canAffordMaterials(state.materials, pill.craftMaterials);
                return (
                  <div
                    key={pill.id}
                    className="flex flex-col justify-between gap-2.5 rounded-2xl border bg-black/55 p-3"
                    style={{ borderColor: `${pill.color}66` }}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border bg-black/75 p-1"
                          style={{ borderColor: `${pill.color}88` }}
                        >
                          <img src={pill.icon} alt={pill.name} className="h-full w-full object-contain drop-shadow" />
                        </div>
                        <div className="min-w-0 leading-tight">
                          <div className="text-xs font-bold text-[#f2ece1]">{pill.name}</div>
                          <div className="text-[10px] font-bold" style={{ color: pill.color }}>
                            Stok Tas: {stock}
                          </div>
                        </div>
                      </div>
                      <p className="text-[10px] text-zinc-300 leading-snug">{pill.desc}</p>
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`rounded border border-zinc-800 bg-black/65 px-1.5 py-0.5 text-[9px] font-bold ${
                            state.gold >= pill.goldCost ? 'text-amber-300' : 'text-rose-400'
                          }`}
                        >
                          {pill.goldCost}g
                        </span>
                        {(Object.entries(pill.craftMaterials) as [MaterialId, number][]).map(([mid, qty]) => {
                          const have = state.materials[mid] ?? 0;
                          return (
                            <span
                              key={mid}
                              className={`inline-flex items-center gap-0.5 rounded bg-black/65 border border-zinc-800 px-1.5 py-0.5 text-[9px] ${
                                have >= qty ? 'text-zinc-200' : 'text-rose-400'
                              }`}
                            >
                              <img src={MATERIAL_MAP[mid].icon} alt={mid} className="h-3 w-3 object-contain" />
                              {have}/{qty}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <HoldRepeatButton
                      disabled={!canCraft}
                      onAction={() => onCraftPermanentPill(pill.id, { silent: true })}
                      repeatBadgePrefix="+"
                      className="btn-murim-jade min-h-[36px] w-full rounded-xl text-[11px] font-bold disabled:opacity-40"
                    >
                      Racik Pil (Tahan)
                    </HoldRepeatButton>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="grid flex-1 grid-cols-1 content-start gap-2.5 overflow-y-auto p-3 sm:grid-cols-2 min-h-0">
          {POTIONS.map((p) => {
            const owned =
              p.id === 'stabilizer'
                ? state.consumables.stabilizer ?? 0
                : state.potions[p.id] ?? 0;
            const canCraft = canAffordMaterials(state.materials, p.craftMaterials);
            const activeUntil = p.kind === 'buff' ? (state.activeBuffs[p.id as BuffPotionId] ?? 0) : 0;
            const remSec = Math.max(0, Math.ceil((activeUntil - now) / 1000));

            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-2 rounded-2xl border bg-black/55 p-3"
                style={{ borderColor: `${p.color}55` }}
              >
                <div>
                  <div className="flex items-start gap-2.5">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border bg-black/75 p-1"
                      style={{ borderColor: `${p.color}75` }}
                    >
                      <img src={p.icon} alt={p.name} className="h-full w-full object-contain drop-shadow" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#f2ece1]">{p.name}</div>
                      <div className="text-[10px]" style={{ color: p.color }}>
                        Stok: <strong>{owned}</strong>
                        {remSec > 0 && (
                          <span className="ml-2 text-emerald-300 font-bold">
                            Aktif {formatDurationCompact(remSec)}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] leading-snug text-zinc-300">{p.effectLabel}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(Object.entries(p.craftMaterials) as [MaterialId, number][]).map(([mid, qty]) => {
                      const have = state.materials[mid] ?? 0;
                      return (
                        <span
                          key={mid}
                          className={`inline-flex items-center gap-0.5 rounded bg-black/65 border border-zinc-800 px-1.5 py-0.5 text-[9px] ${
                            have >= qty ? 'text-zinc-200' : 'text-rose-400'
                          }`}
                        >
                          <img src={MATERIAL_MAP[mid].icon} alt={mid} className="h-3 w-3 object-contain" />
                          {have}/{qty}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <HoldRepeatButton
                    disabled={!canCraft}
                    onAction={() => onCraftPotion(p.id, { silent: true })}
                    className="btn-murim-jade min-h-[34px] rounded-lg text-[10px] font-bold disabled:opacity-40"
                  >
                    Racik
                  </HoldRepeatButton>
                  <HoldRepeatButton
                    disabled={state.gold < p.buyPrice}
                    onAction={() => onBuyPotion(p.id, { silent: true })}
                    className="btn-murim-obsidian min-h-[34px] rounded-lg text-[10px] font-bold text-amber-200 disabled:opacity-40"
                  >
                    {p.buyPrice}g
                  </HoldRepeatButton>
                  {p.kind === 'buff' ? (
                    <HoldRepeatButton
                      disabled={owned <= 0}
                      onAction={() => onUsePotion(p.id as BuffPotionId, { silent: true })}
                      className="btn-murim-gold min-h-[34px] rounded-lg text-[10px] font-bold disabled:opacity-40"
                    >
                      Minum
                    </HoldRepeatButton>
                  ) : (
                    <div className="flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/75 text-[9px] text-zinc-400">
                      {p.id === 'stabilizer' ? 'Enhance' : 'Otomatis'}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </div>
  );
};
