import React, { useMemo, useState } from 'react';
import { Flame, Lock, Unlock, Trash2, Sparkles, ShieldCheck, Coins } from 'lucide-react';
import { audioEngine } from '../game/audio';
import {
  EVENT_MAP,
  MATERIAL_MAP,
  RARITY_META,
  SET_MAP,
  SETS,
  SLOT_LABELS,
  getEnhanceInfo,
  getItemEffectiveStats,
  getItemPowerScore,
  getSalvageYield,
} from '../game/engine';
import type { GameState, MaterialId, RarityId, SetId } from '../types';
import { ItemCard, ItemIcon, getEnhanceGlowClass } from './ItemCard';

interface Props {
  state: GameState;
  onToggleLock: (itemId: string) => void;
  onEnhance: (itemId: string) => { success: boolean; level: number; milestone: boolean } | null;
  onSalvageOne: (itemId: string) => void;
  onAutoSalvage: () => { count: number };
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const InventoryTab: React.FC<Props> = ({
  state,
  onToggleLock,
  onEnhance,
  onSalvageOne,
  onAutoSalvage,
  onToast,
}) => {
  const [rarityFilter, setRarityFilter] = useState<'all' | RarityId>('all');
  const [setFilter, setSetFilter] = useState<'all' | SetId>('all');
  const [selectedId, setSelectedId] = useState<string | null>(state.inventory[0]?.id ?? null);

  const event = EVENT_MAP[state.eventId];

  const filtered = useMemo(
    () =>
      state.inventory
        .filter((it) => (rarityFilter === 'all' ? true : it.rarity === rarityFilter))
        .filter((it) => (setFilter === 'all' ? true : it.setId === setFilter))
        .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a)),
    [rarityFilter, setFilter, state.inventory],
  );

  const selected = filtered.find((i) => i.id === selectedId) ?? state.inventory.find((i) => i.id === selectedId) ?? filtered[0];

  const handleEnhance = () => {
    if (!selected || selected.enhanceLevel >= 15) return;
    const info = getEnhanceInfo(selected);
    if (state.gold < info.goldCost) {
      onToast('Gold tidak cukup untuk penguatan!', 'crimson');
      return;
    }
    if ((state.materials.enhance_stone ?? 0) < info.stoneCost) {
      onToast('Batu Penguatan tidak cukup!', 'crimson');
      return;
    }
    const res = onEnhance(selected.id);
    if (!res) return;
    audioEngine.playEnhance(res.success, res.milestone);
    if (res.success) {
      onToast(
        res.milestone
          ? `TEROBOSAN! ${selected.name} mencapai +${res.level}!`
          : `Berhasil! ${selected.name} naik ke +${res.level}.`,
        res.milestone ? 'amber' : 'jade',
      );
    } else {
      onToast(`Penguatan gagal (+20% Pity ditambahkan, item aman).`, 'crimson');
    }
  };

  const handleAutoSalvage = () => {
    const res = onAutoSalvage();
    if (res.count === 0) {
      onToast('Tidak ada item Common/Rare bebas untuk dilebur.', 'amber');
    } else {
      audioEngine.playQuench();
      onToast(`Berhasil melebur ${res.count} item menjadi Ore & Batu Penguatan!`, 'jade');
    }
  };

  const selectedStats = selected ? getItemEffectiveStats(selected) : null;
  const enhanceInfo = selected ? getEnhanceInfo(selected) : null;
  const selectedSet = selected ? SET_MAP[selected.setId] : null;
  const salvageYield = selected ? getSalvageYield(selected, event) : null;

  return (
    <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[1fr_360px] min-h-0">
      {/* Left: Filters + Item Grid */}
      <section className="obsidian-glass flex flex-col rounded-2xl border border-amber-500/20 p-3 min-h-0 overflow-hidden">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'common', 'rare', 'epic', 'legendary', 'mythic'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRarityFilter(r)}
                className={`rounded-lg border px-2 py-1 text-[10px] font-semibold uppercase transition-all ${
                  rarityFilter === r
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700/70 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {r === 'all' ? `Semua (${state.inventory.length})` : r}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={setFilter}
              onChange={(e) => setSetFilter(e.target.value as 'all' | SetId)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-400"
            >
              <option value="all">Semua Set</option>
              {SETS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAutoSalvage}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Auto-Salvage (C/R)
            </button>
          </div>
        </div>

        {/* Grid */}
        {filtered.length > 0 ? (
          <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 min-h-0 content-start">
            {filtered.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                selected={selected?.id === item.id}
                onClick={() => setSelectedId(item.id)}
                footer={
                  <div className="mt-1 text-[10px] font-semibold text-zinc-400">
                    CP <span className="text-amber-300">{getItemPowerScore(item)}</span>
                  </div>
                }
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
            Inventori kosong untuk filter ini.
          </div>
        )}
      </section>

      {/* Right: Inspector, Enhancement (+15) & Set Bonus */}
      <aside className="obsidian-glass flex flex-col gap-3 rounded-2xl border border-amber-500/25 p-4 min-h-0 overflow-y-auto">
        {selected && selectedStats && enhanceInfo && selectedSet ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div
                  className={`relative h-16 w-16 shrink-0 rounded-xl border-2 bg-black/60 p-1.5 ${RARITY_META[selected.rarity].border} ${getEnhanceGlowClass(selected.enhanceLevel)}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                </div>
                <div>
                  <div className="font-display text-base font-bold text-[#f2ece1]">
                    {selected.name}
                    {selected.enhanceLevel > 0 && (
                      <span className="ml-1.5 text-amber-300">+{selected.enhanceLevel}</span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-400">
                    <span style={{ color: RARITY_META[selected.rarity].color }}>
                      {RARITY_META[selected.rarity].label}
                    </span>{' '}
                    · {SLOT_LABELS[selected.slot]} · Tier {selected.tier}
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-amber-300">
                    Combat Power: {getItemPowerScore(selected)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleLock(selected.id)}
                title={selected.locked ? 'Buka kunci item' : 'Kunci item'}
                className={`rounded-lg border p-2 transition-all ${
                  selected.locked
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-700 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {selected.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
            </div>

            {/* Stats box */}
            <div className="rounded-xl border border-zinc-800 bg-black/45 p-3">
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Statistik Aktif
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {selectedStats.atk > 0 && <StatRow label="ATK" value={`+${selectedStats.atk}`} />}
                {selectedStats.def > 0 && <StatRow label="DEF" value={`+${selectedStats.def}`} />}
                {selectedStats.hp > 0 && <StatRow label="HP" value={`+${selectedStats.hp}`} />}
                {selectedStats.crit > 0 && <StatRow label="CRIT" value={`+${selectedStats.crit}%`} />}
                {selectedStats.spd > 0 && <StatRow label="SPD" value={`+${selectedStats.spd}`} />}
                {selectedStats.bossDmg > 0 && <StatRow label="Boss DMG" value={`+${selectedStats.bossDmg}%`} accent />}
                {selectedStats.lifesteal > 0 && <StatRow label="Lifesteal" value={`+${selectedStats.lifesteal}%`} accent />}
              </div>
            </div>

            {/* Enhancement +0 to +15 */}
            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-amber-950/25 to-black/50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Flame className="h-4 w-4" />
                  Penguatan ({selected.enhanceLevel}/15)
                </span>
                <span className="text-[10px] text-zinc-400">
                  {selected.enhanceLevel < 5 ? 'Aman 100%' : 'Tidak pernah pecah'}
                </span>
              </div>

              {/* Milestone pips */}
              <div className="mb-2.5 flex items-center gap-1">
                {Array.from({ length: 15 }, (_, idx) => {
                  const lv = idx + 1;
                  const active = selected.enhanceLevel >= lv;
                  const milestone = lv === 5 || lv === 10 || lv === 15;
                  return (
                    <div
                      key={lv}
                      className={`h-2 flex-1 rounded-sm ${
                        active
                          ? lv >= 15
                            ? 'bg-rose-400'
                            : lv >= 10
                              ? 'bg-emerald-400'
                              : lv >= 5
                                ? 'bg-amber-400'
                                : 'bg-sky-400'
                          : milestone
                            ? 'bg-amber-900/60 border border-amber-500/40'
                            : 'bg-zinc-800'
                      }`}
                    />
                  );
                })}
              </div>

              {selected.enhanceLevel < 15 ? (
                <>
                  <div className="mb-2 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-black/50 px-2 py-1.5">
                      <span className="text-zinc-400">Peluang: </span>
                      <strong className={enhanceInfo.effectiveChance >= 80 ? 'text-emerald-300' : 'text-amber-300'}>
                        {enhanceInfo.effectiveChance}%
                      </strong>
                      {selected.enhancePity > 0 && (
                        <span className="ml-1 text-[10px] text-sky-300">(+{selected.enhancePity}% pity)</span>
                      )}
                    </div>
                    <div className="rounded-lg bg-black/50 px-2 py-1.5 text-right">
                      {enhanceInfo.isMilestone ? (
                        <span className="font-bold text-amber-300">★ Milestone +{enhanceInfo.nextLevel}</span>
                      ) : (
                        <span className="text-zinc-300">+{selected.enhanceLevel} → +{enhanceInfo.nextLevel}</span>
                      )}
                    </div>
                  </div>
                  <div className="mb-2.5 flex items-center justify-between text-xs text-zinc-200">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-amber-400" />
                      {enhanceInfo.goldCost}g
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-4 w-4" />
                      {enhanceInfo.stoneCost} ({state.materials.enhance_stone ?? 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnhance}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 py-2.5 text-xs font-bold text-black hover:brightness-110 shadow-lg"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Perkuat ke +{enhanceInfo.nextLevel}
                  </button>
                </>
              ) : (
                <div className="rounded-lg bg-rose-950/50 border border-amber-400/50 py-2 text-center text-xs font-bold text-amber-200">
                  ★ LEVEL PUNCAK +15 TERCAPAI!
                </div>
              )}
            </div>

            {/* Set Bonus 2-4-6 */}
            <div className="rounded-xl border border-zinc-800 bg-black/45 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold" style={{ color: selectedSet.color }}>
                <ShieldCheck className="h-4 w-4" />
                Set {selectedSet.name} ({selectedSet.tierLabel})
              </div>
              <div className="space-y-1 text-[11px]">
                {selectedSet.bonuses.map((b) => (
                  <div key={b.pieces} className="flex items-center gap-2 text-zinc-300">
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-bold text-amber-300">
                      {b.pieces}pc
                    </span>
                    <span>{b.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Salvage button */}
            {!selected.locked && !selected.equippedBy && salvageYield && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playQuench();
                  onSalvageOne(selected.id);
                  setSelectedId(null);
                }}
                className="flex items-center justify-between rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/40"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Trash2 className="h-3.5 w-3.5" />
                  Lebur Item
                </span>
                <span className="text-[10px] text-zinc-300">
                  {(Object.entries(salvageYield) as [MaterialId, number][])
                    .map(([k, v]) => `+${v} ${MATERIAL_MAP[k].shortName}`)
                    .join(' · ')}
                </span>
              </button>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Pilih item untuk melihat detail & penguatan.
          </div>
        )}
      </aside>
    </div>
  );
};

const StatRow: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="flex items-center justify-between rounded bg-zinc-900/60 px-2 py-1">
    <span className="text-zinc-400">{label}</span>
    <span className={`font-bold ${accent ? 'text-emerald-300' : 'text-zinc-100'}`}>{value}</span>
  </div>
);
