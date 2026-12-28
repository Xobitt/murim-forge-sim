import React, { useMemo, useState } from 'react';
import { Coins, Flame, Sparkles, Star, ArrowRight } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_META,
  ITEM_ICONS,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  getEnhanceInfo,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemPowerScore,
} from '../../core/engine';
import type { CraftedItem, GameState } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';
import {
  EquipmentBadgeRow,
  EquipmentFilterTabs,
  type EquipOwnershipFilter,
} from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onEnhance: (itemId: string, useStabilizer: boolean) => { success: boolean; level: number; milestone: boolean } | null;
  onGoAscension: (itemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const EnhanceStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onEnhance,
  onGoAscension,
  onToast,
}) => {
  const [useStabilizer, setUseStabilizer] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState<EquipOwnershipFilter>('all');
  const [strikeKey, setStrikeKey] = useState(0);
  const [lastResult, setLastResult] = useState<{ ok: boolean; text: string } | null>(null);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const sortedItems = useMemo(
    () =>
      state.inventory
        .filter((it) => (ownerFilter === 'all' ? true : ownerFilter === 'equipped' ? !!it.equippedBy : !it.equippedBy))
        .sort(
          (a, b) =>
            (b.equippedBy ? 1 : 0) - (a.equippedBy ? 1 : 0) ||
            getItemPowerScore(b) - getItemPowerScore(a),
        ),
    [ownerFilter, state.inventory],
  );

  const selected: CraftedItem | undefined =
    sortedItems.find((i) => i.id === selectedItemId) ?? sortedItems[0];

  const stars = selected?.stars ?? 0;
  const maxEnhance = selected ? getItemMaxEnhance(stars) : 15;
  const canUseStab = !!selected && selected.enhanceLevel >= 9 && (state.consumables.stabilizer ?? 0) > 0;
  const info = selected ? getEnhanceInfo(selected, useStabilizer && canUseStab) : null;

  const currentStats = selected ? getItemEffectiveStats(selected) : null;
  const currentCp = selected ? getItemPowerScore(selected) : 0;
  const previewItem: CraftedItem | null =
    selected && selected.enhanceLevel < maxEnhance
      ? { ...selected, enhanceLevel: selected.enhanceLevel + 1 }
      : null;
  const nextStats = previewItem ? getItemEffectiveStats(previewItem) : null;
  const nextCp = previewItem ? getItemPowerScore(previewItem) : currentCp;

  const bracketStart =
    selected && selected.enhanceLevel >= maxEnhance
      ? Math.max(0, maxEnhance - 15)
      : selected
        ? Math.floor(selected.enhanceLevel / 15) * 15
        : 0;

  // Synchronous Enhance action suitable for HoldRepeatButton (auto-halts on cap / empty mats)
  const doEnhanceOnce = (): boolean => {
    if (!selected) return false;
    const res = onEnhance(selected.id, useStabilizer && canUseStab);
    if (!res) {
      if (selected.enhanceLevel >= maxEnhance) {
        onToast(`Batas +${maxEnhance} tercapai!`, 'amber');
      } else {
        onToast('Gold atau Batu Penguatan tidak cukup!', 'crimson');
      }
      return false;
    }
    setStrikeKey((k) => k + 1);
    audioEngine.playEnhance(res.success, res.milestone);
    if (res.success) {
      setLastResult({ ok: true, text: res.milestone ? `TEROBOSAN +${res.level}!` : `Berhasil +${res.level}` });
      // Stop smoothly when reaching maxEnhance
      if (res.level >= maxEnhance) return false;
    } else {
      setLastResult({ ok: false, text: 'Gagal (+20% Pity)' });
    }
    return true;
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2.5 md:grid-cols-[260px_1fr] lg:grid-cols-[310px_1fr] min-h-0 overflow-hidden">
      {/* Left: Item Selector */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-2.5 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-xs font-bold text-amber-200">Pilih Equipment</h3>
          <span className="text-[10px] text-zinc-400">{sortedItems.length} item</span>
        </div>
        <EquipmentFilterTabs
          value={ownerFilter}
          onChange={setOwnerFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
        />
        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-0">
          {sortedItems.map((it) => {
            const active = selected?.id === it.id;
            const st = it.stars ?? 0;
            const cap = getItemMaxEnhance(st);
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => {
                  onSelectItemId(it.id);
                  setLastResult(null);
                }}
                className={`flex w-full items-start gap-2 rounded-xl border p-2 text-left transition-all ${
                  active
                    ? 'border-amber-400 bg-amber-950/35 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                    : 'border-zinc-800/90 bg-black/45 hover:border-amber-500/40'
                }`}
              >
                <div className={`relative h-10 w-10 shrink-0 rounded-lg border bg-black/65 p-0.5 ${RARITY_META[it.rarity].border}`}>
                  <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-full w-full" />
                  {it.enhanceLevel > 0 && (
                    <span className="absolute -right-1 -top-1 rounded bg-black/95 px-1 text-[8px] font-bold text-amber-300 border border-amber-500/50">
                      +{it.enhanceLevel}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#f2ece1]">
                    <span className="truncate">{it.name}</span>
                    <span className="shrink-0 text-[9px] text-zinc-400">{it.enhanceLevel}/{cap}</span>
                  </div>
                  <EquipmentBadgeRow item={it} />
                </div>
              </button>
            );
          })}
          {sortedItems.length === 0 && (
            <div className="py-10 text-center text-xs text-zinc-500">Belum ada equipment di Tas.</div>
          )}
        </div>
      </aside>

      {/* Right: Sculpted Enhancement Stage */}
      <section className="obsidian-glass murim-ornate flex flex-col justify-between gap-3 overflow-y-auto rounded-2xl border border-amber-500/35 p-3.5 min-h-0">
        {selected && info && currentStats ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  key={strikeKey}
                  className={`relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 bg-black/75 p-2 ${RARITY_META[selected.rarity].border} ${getEnhanceGlowClass(selected.enhanceLevel)} ${strikeKey > 0 ? 'strike-flash' : ''}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                  {selected.enhanceLevel > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 rounded-md bg-gradient-to-r from-amber-500 to-rose-500 px-1.5 py-0.5 text-[10px] font-black text-black shadow">
                      +{selected.enhanceLevel}
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="font-display text-base lg:text-xl font-bold text-[#f2ece1]">{selected.name}</h2>
                    {stars > 0 && (
                      <span className={`text-xs font-bold ${stars >= 4 ? 'text-rose-300' : 'text-amber-300'}`}>
                        {'★'.repeat(stars)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>{' '}
                    · {SLOT_LABELS[selected.slot]} · T{selected.tier}
                    {selected.equippedBy && <span className="ml-2 text-sky-300 font-semibold">[Dipakai Hero]</span>}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className="font-display font-bold text-amber-300">CP {currentCp.toLocaleString('id-ID')}</span>
                    {nextStats && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-950/60 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        <ArrowRight className="h-3 w-3" /> {nextCp.toLocaleString('id-ID')} (+{nextCp - currentCp})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {lastResult && (
                <div
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    lastResult.ok
                      ? 'border-emerald-400/60 bg-emerald-950/55 text-emerald-200'
                      : 'border-rose-500/60 bg-rose-950/55 text-rose-200'
                  }`}
                >
                  {lastResult.text}
                </div>
              )}
            </div>

            {/* 15-segment bracket progress bar */}
            <div className="space-y-1.5 rounded-xl border border-amber-500/25 bg-black/50 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-amber-200">
                <span className="inline-flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-orange-400" />
                  Penguatan ({selected.enhanceLevel}/{maxEnhance})
                </span>
                <span className="text-[10px] text-zinc-400">
                  {selected.enhanceLevel < 5 ? 'Aman 100%' : 'Anti-Pecah · Pity +20% saat gagal'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {Array.from({ length: 15 }, (_, idx) => {
                  const lv = bracketStart + idx + 1;
                  const active = selected.enhanceLevel >= lv;
                  const milestone = lv === 5 || lv === 10 || lv % 15 === 0;
                  return (
                    <div
                      key={lv}
                      className={`h-2.5 flex-1 rounded-sm transition-all ${
                        active
                          ? lv >= 15
                            ? 'bg-gradient-to-t from-rose-600 to-amber-400'
                            : lv >= 10
                              ? 'bg-emerald-400'
                              : lv >= 5
                                ? 'bg-amber-400'
                                : 'bg-sky-400'
                          : milestone
                            ? 'border border-amber-500/50 bg-amber-950/60'
                            : 'bg-zinc-900'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>+{bracketStart}</span>
                <span>Pity saat ini: <strong className="text-amber-300">+{selected.enhancePity ?? 0}%</strong></span>
                <span>+{bracketStart + 15}</span>
              </div>
            </div>

            {/* Before -> After Stat Table */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 rounded-xl border border-zinc-800/90 bg-black/45 p-2.5">
              {(['atk', 'def', 'hp', 'crit', 'spd', 'bossDmg', 'lifesteal'] as const)
                .filter((k) => currentStats[k] > 0 || (nextStats && nextStats[k] > 0))
                .map((k) => {
                  const cur = currentStats[k];
                  const nxt = nextStats ? nextStats[k] : cur;
                  const diff = nxt - cur;
                  const labelMap: Record<string, string> = {
                    atk: 'ATK',
                    def: 'DEF',
                    hp: 'HP',
                    crit: 'CRIT',
                    spd: 'SPD',
                    bossDmg: 'Boss DMG',
                    lifesteal: 'Lifesteal',
                  };
                  const suf = k === 'crit' || k === 'bossDmg' || k === 'lifesteal' ? '%' : '';
                  return (
                    <div key={k} className="flex items-center justify-between rounded-lg bg-zinc-950/80 border border-zinc-800/80 px-2.5 py-1.5 text-[11px]">
                      <span className="text-zinc-400 font-semibold">{labelMap[k]}</span>
                      <span className="font-bold text-zinc-100">
                        {cur}{suf}
                        {diff > 0 && <span className="ml-1 text-emerald-300">→ {nxt}{suf}</span>}
                      </span>
                    </div>
                  );
                })}
            </div>

            {/* Socketed gems quick preview */}
            {(selected.gems?.length ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                <span>Batu terpasang:</span>
                {selected.gems!.map((g) => (
                  <span key={g.id} className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-black/55 px-1.5 py-0.5 text-zinc-200">
                    <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-3.5 w-3.5 object-contain" />
                    {GEM_META[g.kind].name} T{g.tier}{(g.stars ?? 0) > 0 ? ` ★${g.stars}` : ''}
                  </span>
                ))}
              </div>
            )}

            {/* Action Area */}
            {selected.enhanceLevel < maxEnhance ? (
              <div className="space-y-2">
                {info.stabilizerAllowed && (
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-purple-500/40 bg-purple-950/25 px-3 py-2 text-xs text-purple-100">
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useStabilizer && canUseStab}
                        disabled={!canUseStab}
                        onChange={(e) => setUseStabilizer(e.target.checked)}
                        className="accent-purple-400 h-4 w-4"
                      />
                      <img src={ITEM_ICONS.stabilizer} alt="Stabilizer" className="h-6 w-6 object-contain" />
                      <span>Pakai Batu Stabilizer (+20% Peluang)</span>
                    </span>
                    <strong className="text-purple-200">Milik: {state.consumables.stabilizer ?? 0}</strong>
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/50 px-3 py-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                      <Coins className="h-4 w-4" />
                      {info.goldCost.toLocaleString('id-ID')}g
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-200">
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-4 w-4 object-contain" />
                      {info.stoneCost} / {state.materials.enhance_stone ?? 0}
                    </span>
                  </div>
                  <div className="text-right">
                    Peluang:{' '}
                    <strong className={info.effectiveChance >= 80 ? 'text-emerald-300' : info.effectiveChance >= 45 ? 'text-amber-300' : 'text-rose-300'}>
                      {info.effectiveChance}%
                    </strong>
                  </div>
                </div>

                <HoldRepeatButton
                  disabled={state.gold < info.goldCost || (state.materials.enhance_stone ?? 0) < info.stoneCost}
                  onAction={doEnhanceOnce}
                  repeatBadgePrefix="+"
                  className="btn-murim-gold inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl font-display text-sm font-bold disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Perkuat ke +{info.nextLevel} (Tahan utk Cepat)</span>
                </HoldRepeatButton>
              </div>
            ) : stars < 5 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/30 p-3 text-center">
                <div className="text-xs font-bold text-amber-200">
                  Batas +{maxEnhance} tercapai untuk ★{stars}! Naikkan Bintang di Altar Ascension untuk membuka +{maxEnhance + 15}.
                </div>
                <button
                  type="button"
                  onClick={() => onGoAscension(selected.id)}
                  className="btn-murim-crimson inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Buka Altar Ascension
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-400/60 bg-gradient-to-r from-rose-950/60 via-amber-950/60 to-rose-950/60 py-3 text-center font-display text-sm font-bold text-amber-200">
                ★★★★★ LEVEL PUNCAK +90 TERCAPAI!
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih equipment di kiri untuk mulai penguatan.</div>
        )}
      </section>
    </div>
  );
};
