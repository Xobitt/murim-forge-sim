import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Coins, Flame, Gem, Plus, ShieldCheck, Sparkles, Star, X } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_META,
  ITEM_ICONS,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  buildEquipmentCpMap,
  createEquipmentFilter,
  filterAndSortEquipment,
  getEnhanceInfo,
  getEnhanceTransferPreview,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemMaxSockets,
  getItemPowerScore,
  groupEquipmentDisplayEntries,
  type EquipmentFilterState,
} from '../../core/engine';
import type { CraftedItem, GameState, TransferEnhancePreview } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import {
  ItemIcon,
  getEnhanceBadgeClass,
  getRaritySlotClass,
  getTierBadgeClass,
} from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { OwnershipBadge } from '../../components/EquipmentMeta';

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
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [strikeKey, setStrikeKey] = useState(0);
  const [floatPop, setFloatPop] = useState<{ key: number; ok: boolean; text: string } | null>(null);

  // 2-Pedestal Empty-Start Transfer Level state
  const [donorItemId, setDonorItemId] = useState<string | null>(null);
  const [targetItemId, setTargetItemId] = useState<string | null>(null);
  const [activeTransferSlot, setActiveTransferSlot] = useState<'donor' | 'target'>('donor');
  const [transferMode, setTransferMode] = useState<'transfer' | 'swap'>('transfer');
  const [moveGems, setMoveGems] = useState(true);
  const [useScroll, setUseScroll] = useState(true);
  const [lastTransferNote, setLastTransferNote] = useState<string | null>(null);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const lastHandledFocusIdRef = useRef<string | null>(null);

  // [B9] One-shot auto-reset ONLY when a new equipped selectedItemId arrives (e.g. Hero Gear Inspector),
  // NEVER re-triggered when the user manually switches equipFilter.status to 'free' / 'equipped'!
  useEffect(() => {
    if (!selectedItemId || selectedItemId === lastHandledFocusIdRef.current) return;
    lastHandledFocusIdRef.current = selectedItemId;
    const it = state.inventory.find((i) => i.id === selectedItemId);
    if (it?.equippedBy) {
      setEquipFilter((prev) => (prev.status === 'free' ? { ...prev, status: 'all' } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItemId]);

  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const enhanceSortedItems = useMemo(
    () => filterAndSortEquipment(state.inventory, equipFilter, { cpMap, prioritizeEquipped: true }),
    [cpMap, equipFilter, state.inventory],
  );

  const donorItem: CraftedItem | undefined = useMemo(
    () => (donorItemId ? state.inventory.find((i) => i.id === donorItemId) : undefined),
    [donorItemId, state.inventory],
  );
  const targetItem: CraftedItem | undefined = useMemo(
    () => (targetItemId ? state.inventory.find((i) => i.id === targetItemId) : undefined),
    [state.inventory, targetItemId],
  );

  // Smart single sidebar list adapts strictly to active transfer pedestal while preserving unified filters
  const sidebarEntries = useMemo(() => {
    if (stationMode === 'enhance') {
      return groupEquipmentDisplayEntries(enhanceSortedItems, equipFilter.stackDuplicates, cpMap);
    }
    if (activeTransferSlot === 'donor') {
      const donorPool = state.inventory.filter((it) => (it.enhanceLevel ?? 0) >= 1);
      const sorted = filterAndSortEquipment(
        donorPool,
        { ...equipFilter, sortBy: equipFilter.sortBy === 'cp' ? 'enhance' : equipFilter.sortBy },
        { cpMap },
      );
      return groupEquipmentDisplayEntries(sorted, false, cpMap);
    }
    if (!donorItem) return [];
    const targetPool = state.inventory.filter((it) => it.slot === donorItem.slot && it.id !== donorItem.id);
    const sorted = filterAndSortEquipment(targetPool, { ...equipFilter, slot: 'all' }, { cpMap });
    return groupEquipmentDisplayEntries(sorted, equipFilter.stackDuplicates, cpMap);
  }, [activeTransferSlot, cpMap, donorItem, enhanceSortedItems, equipFilter, state.inventory, stationMode]);

  const selected: CraftedItem | undefined =
    enhanceSortedItems.find((i) => i.id === selectedItemId) ?? enhanceSortedItems[0];

  const effectiveScroll = useScroll && (state.transferScrolls ?? 0) > 0;
  const activeTransferMode: 'transfer' | 'swap' =
    donorItem && targetItem && targetItem.enhanceLevel > 0 ? transferMode : 'transfer';
  const transferPreview = useMemo(
    () =>
      donorItem && targetItem
        ? getEnhanceTransferPreview(donorItem, targetItem, {
            mode: activeTransferMode,
            moveGems,
            useScroll: effectiveScroll,
          })
        : null,
    [activeTransferMode, donorItem, effectiveScroll, moveGems, targetItem],
  );

  // Estimated CP before -> after for both pedestals once filled (including moved/swapped Spirit Gems)
  const donorCpBefore = donorItem ? getItemPowerScore(donorItem) : 0;
  const targetCpBefore = targetItem ? getItemPowerScore(targetItem) : 0;
  const { donorCpAfter, targetCpAfter } = useMemo(() => {
    if (!donorItem || !targetItem || !transferPreview?.valid) {
      return { donorCpAfter: donorCpBefore, targetCpAfter: targetCpBefore };
    }
    let donorNewGems = donorItem.gems ?? [];
    let targetNewGems = targetItem.gems ?? [];
    if (moveGems) {
      const donorCap = getItemMaxSockets(donorItem.rarity, donorItem.tier);
      const targetCap = getItemMaxSockets(targetItem.rarity, targetItem.tier);
      if (activeTransferMode === 'swap') {
        donorNewGems = (targetItem.gems ?? []).slice(0, donorCap);
        targetNewGems = (donorItem.gems ?? []).slice(0, targetCap);
      } else {
        const freeSlots = Math.max(0, targetCap - targetNewGems.length);
        const moved = donorNewGems.slice(0, freeSlots);
        donorNewGems = [];
        targetNewGems = [...targetNewGems, ...moved];
      }
    }
    return {
      donorCpAfter: getItemPowerScore({
        ...donorItem,
        enhanceLevel: transferPreview.donorNewLevel,
        gems: donorNewGems,
      }),
      targetCpAfter: getItemPowerScore({
        ...targetItem,
        enhanceLevel: transferPreview.targetNewLevel,
        gems: targetNewGems,
      }),
    };
  }, [activeTransferMode, donorCpBefore, donorItem, moveGems, targetCpBefore, targetItem, transferPreview]);

  const enterTransferMode = () => {
    setStationMode('transfer');
    setDonorItemId(null);
    setTargetItemId(null);
    setActiveTransferSlot('donor');
    setLastTransferNote(null);
  };

  const pickContextRef = useRef({ stationMode, activeTransferSlot, targetItem, inventory: state.inventory, onSelectItemId });
  pickContextRef.current = { stationMode, activeTransferSlot, targetItem, inventory: state.inventory, onSelectItemId };

  const handleSidebarPickById = useCallback((id: string) => {
    const ctx = pickContextRef.current;
    if (ctx.stationMode === 'enhance') {
      ctx.onSelectItemId(id);
      setFloatPop(null);
      return;
    }
    const it = ctx.inventory.find((x) => x.id === id);
    if (!it) return;
    if (ctx.activeTransferSlot === 'donor') {
      setDonorItemId(it.id);
      if (ctx.targetItem && (ctx.targetItem.slot !== it.slot || ctx.targetItem.id === it.id)) {
        setTargetItemId(null);
      }
      setActiveTransferSlot('target');
    } else {
      setTargetItemId(it.id);
    }
  }, []);

  const handleSwapPedestals = () => {
    if (!donorItem || !targetItem) return;
    setDonorItemId(targetItem.id);
    setTargetItemId(donorItem.id);
  };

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
      {/* Left: Single Smart Icon-First Square Grid */}
      <aside
        className={`obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border p-2 min-h-0 transition-colors ${
          stationMode === 'transfer'
            ? activeTransferSlot === 'donor'
              ? 'border-amber-400/70'
              : 'border-emerald-400/70'
            : 'border-amber-500/30'
        }`}
      >
        <div className="flex items-center justify-between gap-1 px-0.5">
          <h3
            className={`font-display text-[11px] font-bold truncate ${
              stationMode === 'transfer'
                ? activeTransferSlot === 'donor'
                  ? 'text-amber-200'
                  : 'text-emerald-200'
                : 'text-amber-200'
            }`}
          >
            {stationMode === 'enhance'
              ? 'Pilih Equipment'
              : activeTransferSlot === 'donor'
                ? 'Pilih Donor (+1+)'
                : donorItem
                  ? `Pilih Penerima (${SLOT_LABELS[donorItem.slot]})`
                  : 'Pilih Donor Dulu'}
          </h3>
          <span className="text-[9px] text-zinc-400 shrink-0">{sidebarEntries.length}</span>
        </div>
        <EquipmentFilterBar
          compact
          value={equipFilter}
          onChange={setEquipFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
          hideSlotFilter={stationMode === 'transfer' && activeTransferSlot === 'target'}
          hideStackToggle={stationMode === 'transfer' && activeTransferSlot === 'donor'}
        />
        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {sidebarEntries.map((entry) => {
              const it = entry.item;
              const isSelected =
                stationMode === 'enhance'
                  ? selected?.id === it.id || entry.stackedIds.includes(selected?.id ?? '')
                  : activeTransferSlot === 'donor'
                    ? donorItem?.id === it.id
                    : targetItem?.id === it.id;
              return (
                <ItemSlotTile
                  key={it.id}
                  item={it}
                  selected={isSelected}
                  onSelect={handleSidebarPickById}
                  powerScore={entry.cp}
                  stackCount={entry.stackCount}
                />
              );
            })}
            {sidebarEntries.length === 0 && (
              <div className="col-span-full py-10 px-2 text-center text-[11px] text-zinc-500 leading-snug">
                {stationMode === 'enhance'
                  ? 'Belum ada equipment.'
                  : activeTransferSlot === 'donor'
                    ? 'Belum ada equipment berlevel +1 ke atas untuk dijadikan Donor.'
                    : !donorItem
                      ? 'Ketuk Slot Donor di kiri panggung dan pilih equipment +1+ terlebih dahulu.'
                      : `Tidak ada ${SLOT_LABELS[donorItem.slot]} lain untuk dijadikan Penerima.`}
              </div>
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
              onClick={enterTransferMode}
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
          <div className="flex flex-1 flex-col justify-start gap-2.5">
            {lastTransferNote && (
              <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-100">
                {lastTransferNote}
              </div>
            )}

            <div className="rounded-2xl border border-sky-500/35 bg-black/55 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-sky-200">
                    Altar Pewarisan Level (Non-Destruktif · 0% Gagal)
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    Donor <strong>TIDAK hancur</strong>! Ketuk slot di bawah lalu pilih item dari daftar kiri. Kelebihan cap bintang di-refund 80% Batu+.
                  </p>
                </div>
                {donorItem && targetItem && targetItem.enhanceLevel > 0 && (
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
                      Tukar Level
                    </button>
                  </div>
                )}
              </div>

              {/* 2 Interactive Empty-Start Pedestals + Center Swap Button */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                {/* Left Pedestal: DONOR */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTransferSlot('donor')}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveTransferSlot('donor')}
                  className={`relative flex min-h-[118px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2.5 text-center transition-all ${
                    activeTransferSlot === 'donor'
                      ? 'border-amber-400 bg-amber-950/35 shadow-[0_0_18px_rgba(251,191,36,0.28)]'
                      : 'border-zinc-700/80 bg-black/60 hover:border-amber-400/60'
                  }`}
                >
                  {donorItem && (
                    <button
                      type="button"
                      aria-label="Kosongkan Donor"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDonorItemId(null);
                        setTargetItemId(null);
                        setActiveTransferSlot('donor');
                      }}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-700 bg-black/85 text-zinc-300 hover:border-rose-400 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {donorItem ? (
                    <>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[8px] font-black uppercase text-amber-300">
                        Donor (Utuh)
                      </span>
                      <div className={`rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[donorItem.rarity].border}`}>
                        <ItemIcon icon={donorItem.icon} tint={donorItem.tint} alt={donorItem.name} className="h-full w-full" />
                        <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-amber-300">
                          +{donorItem.enhanceLevel}
                        </span>
                      </div>
                      <div className="w-full truncate text-[11px] font-bold text-[#f2ece1]">{donorItem.name}</div>
                      <div className="text-[9px] text-zinc-400">
                        {SLOT_LABELS[donorItem.slot]} · ★{donorItem.stars ?? 0} · CP {donorCpBefore.toLocaleString('id-ID')}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-amber-400/65 bg-amber-950/30 text-amber-300">
                        <Plus className="h-5 w-5" />
                      </div>
                      <div className="text-[11px] font-bold text-amber-200">+ Pilih Donor (+1 ke atas)</div>
                      <div className="text-[9px] text-zinc-400">Ketuk lalu pilih item di daftar kiri</div>
                    </>
                  )}
                </div>

                {/* Center Direction / Swap Control */}
                <div className="flex flex-col items-center justify-center gap-1.5">
                  {donorItem && targetItem ? (
                    <button
                      type="button"
                      onClick={handleSwapPedestals}
                      title="Tukar posisi Donor & Penerima"
                      className="btn-murim-obsidian flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/70 text-sky-200 hover:border-amber-400"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-black/60 text-zinc-500">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  )}
                  <span className="text-[8px] font-bold uppercase text-sky-300">
                    {donorItem && targetItem ? '⇄ Tukar' : 'Wariskan'}
                  </span>
                </div>

                {/* Right Pedestal: TARGET / PENERIMA */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTransferSlot('target')}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveTransferSlot('target')}
                  className={`relative flex min-h-[118px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2.5 text-center transition-all ${
                    activeTransferSlot === 'target'
                      ? 'border-emerald-400 bg-emerald-950/35 shadow-[0_0_18px_rgba(52,211,153,0.28)]'
                      : 'border-zinc-700/80 bg-black/60 hover:border-emerald-400/60'
                  }`}
                >
                  {targetItem && (
                    <button
                      type="button"
                      aria-label="Kosongkan Penerima"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTargetItemId(null);
                        setActiveTransferSlot('target');
                      }}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-700 bg-black/85 text-zinc-300 hover:border-rose-400 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {targetItem ? (
                    <>
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[8px] font-black uppercase text-emerald-300">
                        Penerima ({SLOT_LABELS[targetItem.slot]})
                      </span>
                      <div className={`rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[targetItem.rarity].border}`}>
                        <ItemIcon icon={targetItem.icon} tint={targetItem.tint} alt={targetItem.name} className="h-full w-full" />
                        <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-emerald-300">
                          +{targetItem.enhanceLevel}
                        </span>
                      </div>
                      <div className="w-full truncate text-[11px] font-bold text-[#f2ece1]">{targetItem.name}</div>
                      <div className="text-[9px] text-zinc-400">
                        Cap +{getItemMaxEnhance(targetItem.stars ?? 0)} · ★{targetItem.stars ?? 0} · CP {targetCpBefore.toLocaleString('id-ID')}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-emerald-400/65 bg-emerald-950/30 text-emerald-300">
                        <Plus className="h-5 w-5" />
                      </div>
                      <div className="text-[11px] font-bold text-emerald-200">
                        + Pilih Penerima {donorItem ? `(${SLOT_LABELS[donorItem.slot]})` : '(Slot Sama)'}
                      </div>
                      <div className="text-[9px] text-zinc-400">
                        {donorItem ? 'Pilih dari daftar kiri' : 'Isi Slot Donor terlebih dahulu'}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Before -> After Preview & Controls (Active ONLY when both pedestals are filled) */}
              {donorItem && targetItem ? (
                <div className="space-y-2 border-t border-zinc-800/90 pt-2.5">
                  {transferPreview?.valid ? (
                    <>
                      {/* Before -> After Level & Estimated CP Delta for both items */}
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <div className="rounded-xl border border-amber-500/30 bg-black/60 px-2.5 py-2 text-[10px]">
                          <div className="font-bold text-amber-300 truncate">{donorItem.name} (Donor)</div>
                          <div className="mt-0.5 flex items-center justify-between text-zinc-300">
                            <span>Level: +{transferPreview.donorOldLevel} → <strong className="text-sky-300">+{transferPreview.donorNewLevel}</strong></span>
                            <span className="font-bold text-zinc-300">
                              CP {donorCpBefore.toLocaleString('id-ID')} →{' '}
                              <span className={donorCpAfter >= donorCpBefore ? 'text-emerald-300' : 'text-amber-300'}>
                                {donorCpAfter.toLocaleString('id-ID')}
                              </span>
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-emerald-500/35 bg-black/60 px-2.5 py-2 text-[10px]">
                          <div className="font-bold text-emerald-300 truncate">{targetItem.name} (Penerima)</div>
                          <div className="mt-0.5 flex items-center justify-between text-zinc-300">
                            <span>Level: +{transferPreview.targetOldLevel} → <strong className="text-emerald-300">+{transferPreview.targetNewLevel}</strong></span>
                            <span className="font-bold text-zinc-300">
                              CP {targetCpBefore.toLocaleString('id-ID')} →{' '}
                              <span className={targetCpAfter >= targetCpBefore ? 'text-emerald-300' : 'text-rose-300'}>
                                {targetCpAfter.toLocaleString('id-ID')}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Refund 80% Cap Overflow Banner */}
                      {transferPreview.refundedStones > 0 && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-950/45 px-3 py-1.5 text-[10px] text-amber-100">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                          <span>
                            Level Donor melebihi batas bintang Penerima (+{transferPreview.targetCap}). Selisih level dikembalikan{' '}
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
                            <span>Ikut Pindahkan Batu Roh ({donorItem.gems?.length ?? 0})</span>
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
                        ) : (
                          <span className="inline-flex items-center gap-2 font-bold">
                            <span className={state.gold >= transferPreview.goldCost ? 'text-amber-300' : 'text-rose-400'}>
                              {transferPreview.goldCost.toLocaleString('id-ID')}g
                            </span>
                            <span className={(state.materials.enhance_stone ?? 0) >= transferPreview.stoneCost ? 'text-zinc-200' : 'text-rose-400'}>
                              +{transferPreview.stoneCost} Batu+
                            </span>
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={
                          !effectiveScroll &&
                          (state.gold < transferPreview.goldCost ||
                            (state.materials.enhance_stone ?? 0) < transferPreview.stoneCost)
                        }
                        onClick={() => {
                          const res = onTransferEnhance({
                            donorId: donorItem.id,
                            targetId: targetItem.id,
                            mode: activeTransferMode,
                            moveGems,
                            useScroll: effectiveScroll,
                          });
                          if (res.ok) {
                            setLastTransferNote(
                              `${donorItem.name} (+${res.preview.donorOldLevel} → +${res.preview.donorNewLevel}) · ${targetItem.name} (+${res.preview.targetOldLevel} → +${res.preview.targetNewLevel})${
                                res.preview.refundedStones > 0 ? ` · Refund +${res.preview.refundedStones} Batu+` : ''
                              }`,
                            );
                            setDonorItemId(null);
                            setTargetItemId(null);
                            setActiveTransferSlot('donor');
                          }
                        }}
                        className="btn-murim-jade inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs sm:text-sm font-bold disabled:opacity-40"
                      >
                        <ArrowLeftRight className="h-4 w-4" />
                        <span>
                          {activeTransferMode === 'swap' ? 'Tukar' : 'Transfer'} Level (+{transferPreview.donorOldLevel} → +{transferPreview.targetNewLevel})
                        </span>
                      </button>
                    </>
                  ) : (
                    <div className="rounded-xl border border-rose-500/45 bg-rose-950/35 px-3 py-2 text-center text-[11px] font-semibold text-rose-200">
                      {transferPreview?.error ?? 'Donor harus memiliki level +1 ke atas (atau tekan ⇄ Tukar).'}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-black/40 px-3 py-4 text-center text-[11px] text-zinc-400">
                  Isi kedua altar (<strong className="text-amber-300">Donor</strong> &amp;{' '}
                  <strong className="text-emerald-300">Penerima</strong>) untuk melihat pratinjau perubahan Level, estimasi CP, dan refund 80% Batu Penguatan.
                </div>
              )}
            </div>
          </div>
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
                  className={`rpg-slot relative flex h-20 w-20 lg:h-24 lg:w-24 items-center justify-center overflow-hidden rounded-2xl border p-2 ${getRaritySlotClass(selected.rarity)} ${strikeKey > 0 ? (floatPop?.ok ? 'strike-flash' : 'shatter-shake') : ''}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                  <span className={`absolute bottom-1 left-1 rounded border px-1 text-[8px] font-black ${getTierBadgeClass(selected.tier)}`}>
                    T{selected.tier}
                  </span>
                  {selected.enhanceLevel > 0 && (
                    <span className={`absolute right-1 top-1 rounded border px-1.5 py-0.5 text-[10px] font-black ${getEnhanceBadgeClass(selected.enhanceLevel)}`}>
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
