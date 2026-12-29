import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Coins, Flame, Gem, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_META,
  ITEM_ICONS,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  getEnhanceInfo,
  getEnhanceTransferPreview,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemPowerScore,
} from '../../core/engine';
import type { CraftedItem, GameState, TransferEnhancePreview } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import {
  EquipmentFilterTabs,
  OwnershipBadge,
  type EquipOwnershipFilter,
} from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onEnhance: (itemId: string, useStabilizer: boolean) => { success: boolean; level: number; milestone: boolean } | null;
  onTransferEnhance: (opts: {
    donorId: string;
    targetId: string;
    mode?: 'transfer' | 'swap';
    moveGems?: boolean;
    useScroll?: boolean;
  }) => { ok: false; error: string } | { ok: true; preview: TransferEnhancePreview };
  onGoAscension: (itemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const EnhanceStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onEnhance,
  onTransferEnhance,
  onGoAscension,
  onToast,
}) => {
  const [stationMode, setStationMode] = useState<'enhance' | 'transfer'>('enhance');
  const [useStabilizer, setUseStabilizer] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState<EquipOwnershipFilter>('all');
  const [strikeKey, setStrikeKey] = useState(0);
  const [floatPop, setFloatPop] = useState<{ key: number; ok: boolean; text: string } | null>(null);

  // Transfer Level state
  const [targetItemId, setTargetItemId] = useState<string | null>(null);
  const [transferMode, setTransferMode] = useState<'transfer' | 'swap'>('transfer');
  const [moveGems, setMoveGems] = useState(true);
  const [useScroll, setUseScroll] = useState(true);
  const [lastTransferNote, setLastTransferNote] = useState<string | null>(null);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const sortedItems = useMemo(
    () =>
      state.inventory
        .filter((it) => (ownerFilter === 'all' ? true : ownerFilter === 'equipped' ? !!it.equippedBy : !it.equippedBy))
        .sort(
          (a, b) =>
            (stationMode === 'transfer' ? (b.enhanceLevel ?? 0) - (a.enhanceLevel ?? 0) : 0) ||
            (b.equippedBy ? 1 : 0) - (a.equippedBy ? 1 : 0) ||
            getItemPowerScore(b) - getItemPowerScore(a),
        ),
    [ownerFilter, state.inventory, stationMode],
  );

  const selected: CraftedItem | undefined =
    sortedItems.find((i) => i.id === selectedItemId) ?? sortedItems[0];

  // Transfer Level target candidates (strictly same slot as Donor)
  const transferTargets = useMemo(() => {
    if (!selected) return [];
    return state.inventory
      .filter((it) => it.id !== selected.id && it.slot === selected.slot)
      .sort((a, b) => (b.tier ?? 1) - (a.tier ?? 1) || getItemPowerScore(b) - getItemPowerScore(a));
  }, [selected, state.inventory]);

  const targetItem: CraftedItem | undefined =
    transferTargets.find((t) => t.id === targetItemId) ?? transferTargets[0];

  const effectiveScroll = useScroll && (state.transferScrolls ?? 0) > 0;
  const activeTransferMode: 'transfer' | 'swap' =
    targetItem && targetItem.enhanceLevel > 0 ? transferMode : 'transfer';
  const transferPreview = useMemo(
    () =>
      selected && targetItem
        ? getEnhanceTransferPreview(selected, targetItem, {
            mode: activeTransferMode,
            moveGems,
            useScroll: effectiveScroll,
          })
        : null,
    [activeTransferMode, effectiveScroll, moveGems, selected, targetItem],
  );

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
  const cpDelta = nextCp - currentCp;

  const bracketStart =
    selected && selected.enhanceLevel >= maxEnhance
      ? Math.max(0, maxEnhance - 15)
      : selected
        ? Math.floor(selected.enhanceLevel / 15) * 15
        : 0;

  const doEnhanceOnce = (): boolean => {
    if (!selected) return false;
    const res = onEnhance(selected.id, useStabilizer && canUseStab);
    if (!res) {
      if (selected.enhanceLevel >= maxEnhance) onToast(`Batas +${maxEnhance} tercapai!`, 'amber');
      else onToast('Gold atau Batu Penguatan tidak cukup!', 'crimson');
      return false;
    }
    const nextK = Date.now() + Math.random();
    setStrikeKey((k) => k + 1);
    audioEngine.playEnhance(res.success, res.milestone);
    if (res.success) {
      setFloatPop({
        key: nextK,
        ok: true,
        text: res.milestone ? `TEROBOSAN +${res.level}! (+${cpDelta} CP)` : `+${res.level} (+${cpDelta} CP)`,
      });
      if (res.level >= maxEnhance) return false;
    } else {
      setFloatPop({ key: nextK, ok: false, text: 'Gagal (+20% Pity)' });
    }
    return true;
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 md:grid-cols-[210px_1fr] lg:grid-cols-[260px_1fr] min-h-0 overflow-hidden">
      {/* Left: Icon-First Square Grid */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-2 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-[11px] font-bold text-amber-200">
            {stationMode === 'transfer' ? 'Pilih Donor (+1+)' : 'Pilih Equipment'}
          </h3>
          <span className="text-[9px] text-zinc-400">{sortedItems.length}</span>
        </div>
        <EquipmentFilterTabs
          value={ownerFilter}
          onChange={setOwnerFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
        />
        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {sortedItems.map((it) => (
              <ItemSlotTile
                key={it.id}
                item={it}
                selected={selected?.id === it.id}
                onClick={() => {
                  onSelectItemId(it.id);
                  setFloatPop(null);
                }}
              />
            ))}
            {sortedItems.length === 0 && (
              <div className="col-span-full py-10 text-center text-xs text-zinc-500">Belum ada equipment.</div>
            )}
          </div>
        </div>
      </aside>

      {/* Right: Atmospheric Enhancement & Non-Destructive Level Transfer Stage */}
      <section className="obsidian-glass murim-ornate relative flex flex-col overflow-y-auto rounded-2xl border border-amber-500/35 p-3.5 min-h-0">
        <AmbientParticles variant="embers" />

        <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-2.5">
          {/* Sub-Mode Switcher: Perkuat (+90) | Transfer Level */}
          <div className="grid grid-cols-2 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setStationMode('enhance')}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
                stationMode === 'enhance'
                  ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Perkuat (+90)</span>
            </button>
            <button
              type="button"
              onClick={() => setStationMode('transfer')}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
                stationMode === 'transfer'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Transfer Level</span>
              <span className="rounded bg-black/75 border border-sky-400/40 px-1.5 text-[9px] text-sky-200">
                {state.transferScrolls ?? 0} Gulungan
              </span>
            </button>
          </div>

        {stationMode === 'transfer' ? (
          selected ? (
            <div className="flex flex-1 flex-col justify-start gap-2">
              {lastTransferNote && (
                <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-100">
                  {lastTransferNote}
                </div>
              )}

              <div className="rounded-2xl border border-sky-500/35 bg-black/55 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-sky-200">
                      Pewarisan Level Non-Destruktif (0% Risiko Gagal)
                    </h3>
                    <p className="text-[10px] text-zinc-400">
                      Donor <strong>TIDAK hancur</strong>! Wajib slot sama ({SLOT_LABELS[selected.slot]}). Kelebihan cap bintang di-refund 80% Batu+.
                    </p>
                  </div>
                  {targetItem && targetItem.enhanceLevel > 0 && (
                    <div className="inline-flex rounded-lg border border-zinc-700 bg-black/70 p-0.5 text-[9px] font-bold">
                      <button
                        type="button"
                        onClick={() => setTransferMode('transfer')}
                        className={`rounded-md px-2 py-1 ${activeTransferMode === 'transfer' ? 'bg-sky-500 text-black' : 'text-zinc-400'}`}
                      >
                        Transfer
                      </button>
                      <button
                        type="button"
                        onClick={() => setTransferMode('swap')}
                        className={`rounded-md px-2 py-1 ${activeTransferMode === 'swap' ? 'bg-amber-400 text-black' : 'text-zinc-400'}`}
                      >
                        Tukar (Swap)
                      </button>
                    </div>
                  )}
                </div>

                {/* Two-Way Donor ---> Target Visual Card */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-zinc-800 bg-black/60 p-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`rpg-slot relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[selected.rarity].border}`}>
                      <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                      <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-amber-300">
                        +{selected.enhanceLevel}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[8px] font-bold uppercase text-amber-300">Donor (Utuh)</div>
                      <div className="truncate text-xs font-bold text-[#f2ece1]">{selected.name}</div>
                      <div className="text-[10px] text-zinc-300">
                        +{selected.enhanceLevel} →{' '}
                        <strong className="text-sky-300">+{transferPreview?.donorNewLevel ?? 0}</strong>{' '}
                        <span className="text-[9px] text-zinc-500">(★{selected.stars ?? 0})</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-center text-sky-300">
                    {activeTransferMode === 'swap' ? (
                      <ArrowLeftRight className="h-5 w-5" />
                    ) : (
                      <ArrowRight className="h-5 w-5" />
                    )}
                    <span className="text-[8px] font-bold uppercase">
                      {activeTransferMode === 'swap' ? 'Tukar' : 'Wariskan'}
                    </span>
                  </div>

                  {targetItem ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`rpg-slot relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[targetItem.rarity].border}`}>
                        <ItemIcon icon={targetItem.icon} tint={targetItem.tint} alt={targetItem.name} className="h-full w-full" />
                        <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-emerald-300">
                          +{targetItem.enhanceLevel}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[8px] font-bold uppercase text-emerald-300">Target ({SLOT_LABELS[targetItem.slot]})</div>
                        <div className="truncate text-xs font-bold text-[#f2ece1]">{targetItem.name}</div>
                        <div className="text-[10px] text-zinc-300">
                          +{targetItem.enhanceLevel} →{' '}
                          <strong className="text-emerald-300">+{transferPreview?.targetNewLevel ?? targetItem.enhanceLevel}</strong>{' '}
                          <span className="text-[9px] text-zinc-500">(Cap +{getItemMaxEnhance(targetItem.stars ?? 0)})</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center text-[10px] text-zinc-500">
                      Tidak ada {SLOT_LABELS[selected.slot]} lain di Tas.
                    </div>
                  )}
                </div>

                {/* Same-Slot Target Picker Grid */}
                {transferTargets.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-zinc-300">
                      Pilih Equipment Target (Slot {SLOT_LABELS[selected.slot]} · {transferTargets.length} item):
                    </div>
                    <div className="grid max-h-28 grid-cols-5 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-7">
                      {transferTargets.map((t) => (
                        <ItemSlotTile
                          key={t.id}
                          item={t}
                          selected={targetItem?.id === t.id}
                          onClick={() => setTargetItemId(t.id)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Refund 80% Cap Overflow Banner */}
                {transferPreview?.valid && transferPreview.refundedStones > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-950/45 px-3 py-1.5 text-[10px] text-amber-100">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <span>
                      Level Donor melebihi batas bintang Target (+{transferPreview.targetCap}). Selisih level dikembalikan sebesar{' '}
                      <strong className="text-emerald-300">+{transferPreview.refundedStones} Batu Penguatan (Refund 80%)</strong> ke Tas!
                    </span>
                  </div>
                )}

                {/* Options: Move Spirit Gems & Use Transfer Scroll vs Gold */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-black/55 px-2.5 py-1.5 text-[10px] text-zinc-200">
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={moveGems}
                        onChange={(e) => setMoveGems(e.target.checked)}
                        className="h-3.5 w-3.5 accent-emerald-400"
                      />
                      <Gem className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Ikut Pindahkan Batu Roh ({selected.gems?.length ?? 0})</span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-black/55 px-2.5 py-1.5 text-[10px] text-zinc-200">
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={effectiveScroll}
                        disabled={(state.transferScrolls ?? 0) <= 0}
                        onChange={(e) => setUseScroll(e.target.checked)}
                        className="h-3.5 w-3.5 accent-sky-400"
                      />
                      <img src={ITEM_ICONS.transfer_scroll} alt="Gulungan" className="h-4 w-4 object-contain" />
                      <span>Pakai 1× Gulungan Pewarisan</span>
                    </span>
                    <strong className={(state.transferScrolls ?? 0) > 0 ? 'text-sky-300' : 'text-zinc-500'}>
                      {state.transferScrolls ?? 0}
                    </strong>
                  </label>
                </div>

                {/* Cost & Execute */}
                <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black/60 px-3 py-1.5 text-[11px]">
                  <span className="text-zinc-400">Biaya Pewarisan:</span>
                  {effectiveScroll ? (
                    <strong className="text-sky-300">1× Gulungan Pewarisan (Gratis Gold &amp; Batu+)</strong>
                  ) : transferPreview?.valid ? (
                    <span className="inline-flex items-center gap-2 font-bold">
                      <span className={state.gold >= transferPreview.goldCost ? 'text-amber-300' : 'text-rose-400'}>
                        {transferPreview.goldCost.toLocaleString('id-ID')}g
                      </span>
                      <span className={(state.materials.enhance_stone ?? 0) >= transferPreview.stoneCost ? 'text-zinc-200' : 'text-rose-400'}>
                        +{transferPreview.stoneCost} Batu+
                      </span>
                    </span>
                  ) : (
                    <span className="text-rose-300 text-[10px]">{transferPreview?.error ?? 'Pilih Donor +1+ dan Target sama slot'}</span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={
                    !targetItem ||
                    !transferPreview?.valid ||
                    (!effectiveScroll &&
                      (state.gold < transferPreview.goldCost ||
                        (state.materials.enhance_stone ?? 0) < transferPreview.stoneCost))
                  }
                  onClick={() => {
                    if (!selected || !targetItem) return;
                    const res = onTransferEnhance({
                      donorId: selected.id,
                      targetId: targetItem.id,
                      mode: activeTransferMode,
                      moveGems,
                      useScroll: effectiveScroll,
                    });
                    if (res.ok) {
                      setLastTransferNote(
                        `${selected.name} (+${res.preview.donorOldLevel} → +${res.preview.donorNewLevel}) · ${targetItem.name} (+${res.preview.targetOldLevel} → +${res.preview.targetNewLevel})${
                          res.preview.refundedStones > 0 ? ` · Refund +${res.preview.refundedStones} Batu+` : ''
                        }`,
                      );
                    }
                  }}
                  className="btn-murim-jade inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs sm:text-sm font-bold disabled:opacity-40"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  <span>
                    {transferPreview?.valid
                      ? `${activeTransferMode === 'swap' ? 'Tukar' : 'Transfer'} Level (+${transferPreview.donorOldLevel} → +${transferPreview.targetNewLevel})`
                      : 'Pilih Donor (+1+) & Target Sama Slot'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">Pilih equipment donor di kiri.</div>
          )
        ) : selected && info && currentStats ? (
          <>
            {/* Centerpiece Stage */}
            <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <h2 className="font-display text-base lg:text-lg font-bold text-[#f2ece1]">
                  {selected.name}
                </h2>
                {stars > 0 && (
                  <span className={`text-xs font-bold ${stars >= 4 ? 'text-rose-300' : 'text-amber-300'}`}>
                    {'★'.repeat(stars)}
                  </span>
                )}
                <OwnershipBadge item={selected} compact />
              </div>
              <div className="text-[10px] text-zinc-400">
                <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>
                {' · '}{SLOT_LABELS[selected.slot]} · T{selected.tier}
              </div>

              {/* Rotating Aura Ring + Item Pedestal + Floating Feedback */}
              <div className="relative my-1 flex h-28 w-28 lg:h-32 lg:w-32 items-center justify-center">
                <div
                  className="rune-spin pointer-events-none absolute inset-0 rounded-full border-2 border-dashed opacity-50"
                  style={{ borderColor: selected.enhanceLevel >= 15 ? '#fb7185' : selected.enhanceLevel >= 10 ? '#34d399' : '#fbbf24' }}
                />
                {strikeKey > 0 && floatPop?.ok && (
                  <span
                    key={`burst_${strikeKey}`}
                    className="ascend-burst pointer-events-none absolute inset-4 rounded-full border-2 border-amber-300/90"
                  />
                )}
                <div
                  key={strikeKey}
                  className={`rpg-slot relative flex h-20 w-20 lg:h-24 lg:w-24 items-center justify-center rounded-2xl border-2 p-2 ${RARITY_META[selected.rarity].border} ${getEnhanceGlowClass(selected.enhanceLevel)} ${strikeKey > 0 ? (floatPop?.ok ? 'strike-flash' : 'shatter-shake') : ''}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                  {selected.enhanceLevel > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 rounded-md bg-gradient-to-r from-amber-500 to-rose-500 px-1.5 py-0.5 text-[10px] font-black text-black shadow">
                      +{selected.enhanceLevel}
                    </span>
                  )}
                </div>

                {floatPop && (
                  <span
                    key={floatPop.key}
                    className={`float-feedback pointer-events-none absolute left-1/2 top-0 z-20 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-black shadow-xl ${
                      floatPop.ok
                        ? 'border-amber-300 bg-amber-950/95 text-amber-200'
                        : 'border-rose-400 bg-rose-950/95 text-rose-200'
                    }`}
                  >
                    {floatPop.text}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-display font-bold text-amber-300">CP {currentCp.toLocaleString('id-ID')}</span>
                {nextStats && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/65 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <ArrowRight className="h-3 w-3" /> {nextCp.toLocaleString('id-ID')} (+{cpDelta})
                  </span>
                )}
              </div>
            </div>

            {/* 15-segment bracket bar */}
            <div className="relative z-10 space-y-1 rounded-xl border border-amber-500/25 bg-black/50 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5 text-orange-400" />
                  Penguatan ({selected.enhanceLevel}/{maxEnhance})
                </span>
                <span className="text-[9px] text-zinc-400">
                  {selected.enhanceLevel < 5 ? 'Aman 100%' : `Pity +${selected.enhancePity ?? 0}%`}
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
                      className={`h-2 flex-1 rounded-sm transition-all ${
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
            </div>

            {/* Before -> After Stat Chips (All 15 Active RPG Stats) */}
            <div className="relative z-10 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {(
                [
                  { k: 'atk', label: 'ATK', suf: '' },
                  { k: 'atkPct', label: 'ATK %', suf: '%' },
                  { k: 'def', label: 'DEF', suf: '' },
                  { k: 'defPct', label: 'DEF %', suf: '%' },
                  { k: 'hp', label: 'HP', suf: '' },
                  { k: 'hpPct', label: 'HP %', suf: '%' },
                  { k: 'crit', label: 'CRIT', suf: '%' },
                  { k: 'critDmg', label: 'CRIT DMG', suf: '%' },
                  { k: 'armorPen', label: 'Penetrasi', suf: '%' },
                  { k: 'acc', label: 'Akurasi', suf: '%' },
                  { k: 'dmgRed', label: 'Reduksi', suf: '%' },
                  { k: 'eva', label: 'Hindaran', suf: '%' },
                  { k: 'lifesteal', label: 'Lifesteal', suf: '%' },
                  { k: 'bossDmg', label: 'Boss DMG', suf: '%' },
                  { k: 'spd', label: 'SPD', suf: '' },
                ] as const
              )
                .filter(({ k }) => currentStats[k] > 0 || (nextStats !== null && nextStats[k] > 0))
                .map(({ k, label, suf }) => {
                  const cur = currentStats[k];
                  const nxt = nextStats ? nextStats[k] : cur;
                  const diff = nxt - cur;
                  return (
                    <div key={k} className="flex items-center justify-between rounded-lg bg-black/55 border border-zinc-800/85 px-2.5 py-1 text-[10px]">
                      <span className="text-zinc-400 font-semibold">{label}</span>
                      <span className="font-bold text-zinc-100">
                        {cur.toLocaleString('id-ID')}{suf}
                        {diff > 0 && <span className="ml-1 text-emerald-300">→ {nxt.toLocaleString('id-ID')}{suf}</span>}
                      </span>
                    </div>
                  );
                })}
            </div>

            {(selected.gems?.length ?? 0) > 0 && (
              <div className="relative z-10 flex flex-wrap items-center justify-center gap-1 text-[9px] text-zinc-400">
                {selected.gems!.map((g) => (
                  <span key={g.id} className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-black/60 px-1.5 py-0.5 text-zinc-200">
                    <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-3 w-3 object-contain" />
                    {GEM_META[g.kind].name} T{g.tier}{(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}
                  </span>
                ))}
              </div>
            )}

            {/* Action Bar */}
            {selected.enhanceLevel < maxEnhance ? (
              <div className="relative z-10 space-y-1.5">
                {info.stabilizerAllowed && (
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-purple-500/40 bg-purple-950/25 px-3 py-1.5 text-[11px] text-purple-100">
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useStabilizer && canUseStab}
                        disabled={!canUseStab}
                        onChange={(e) => setUseStabilizer(e.target.checked)}
                        className="accent-purple-400 h-4 w-4"
                      />
                      <img src={ITEM_ICONS.stabilizer} alt="Stabilizer" className="h-5 w-5 object-contain" />
                      <span>Pakai Batu Stabilizer (+20%)</span>
                    </span>
                    <strong className="text-purple-200">Milik: {state.consumables.stabilizer ?? 0}</strong>
                  </label>
                )}

                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex items-center gap-1 font-bold ${state.gold >= info.goldCost ? 'text-amber-300' : 'text-rose-400'}`}>
                      <Coins className="h-3.5 w-3.5" />
                      {info.goldCost.toLocaleString('id-ID')}g
                    </span>
                    <span className={`inline-flex items-center gap-1 font-bold ${(state.materials.enhance_stone ?? 0) >= info.stoneCost ? 'text-zinc-100' : 'text-rose-400'}`}>
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-4 w-4 object-contain" />
                      {state.materials.enhance_stone ?? 0}/{info.stoneCost}
                    </span>
                  </div>
                  <strong className={info.effectiveChance >= 80 ? 'text-emerald-300' : info.effectiveChance >= 45 ? 'text-amber-300' : 'text-rose-300'}>
                    {info.effectiveChance}%
                  </strong>
                </div>

                <HoldRepeatButton
                  disabled={state.gold < info.goldCost || (state.materials.enhance_stone ?? 0) < info.stoneCost}
                  onAction={doEnhanceOnce}
                  repeatBadgePrefix="+"
                  className="btn-murim-gold inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-sm font-bold disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Perkuat ke +{info.nextLevel} (Tahan utk Cepat)</span>
                </HoldRepeatButton>
              </div>
            ) : stars < 5 ? (
              <div className="relative z-10 flex flex-col items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/35 p-3 text-center">
                <div className="text-[11px] font-bold text-amber-200">
                  Batas +{maxEnhance} tercapai untuk ★{stars}! Naikkan Bintang di Altar Ascension untuk membuka +{maxEnhance + 15}.
                </div>
                <button
                  type="button"
                  onClick={() => onGoAscension(selected.id)}
                  className="btn-murim-crimson inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Buka Altar Ascension
                </button>
              </div>
            ) : (
              <div className="relative z-10 rounded-xl border border-amber-400/60 bg-gradient-to-r from-rose-950/60 via-amber-950/60 to-rose-950/60 py-2.5 text-center font-display text-sm font-bold text-amber-200">
                ★★★★★ LEVEL PUNCAK +90 TERCAPAI!
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih equipment di kiri.</div>
        )}
        </div>
      </section>
    </div>
  );
};
