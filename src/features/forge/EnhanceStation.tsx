import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Coins, Flame, Lock, Sparkles, Star } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  ALL_EQUIPMENT_STAT_META,
  GEM_META,
  ITEM_ICONS,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  buildEquipmentCpMap,
  canInheritBaseMatch,
  createEquipmentFilter,
  filterAndSortEquipment,
  getEnhanceInfo,
  getGemStatLabel,
  getItemMaxEnhance,
  getItemPowerScore,
  getScaledBaseStatsOnly,
  groupEquipmentDisplayEntries,
  hasInheritableProgress,
  resolveItemGemFormation,
  scoreItemForHeroPure,
  type EquipmentFilterState,
} from '../../core/engine';
import type {
  CraftedItem,
  GameState,
  GearInheritanceOptions,
  GearInheritancePreview,
} from '../../core/types';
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
import { GearInheritancePanel } from './GearInheritancePanel';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onEnhance: (itemId: string, useStabilizer: boolean) => { success: boolean; level: number; milestone: boolean } | null;
  onInheritGear: (
    opts: GearInheritanceOptions,
  ) => { ok: false; error: string } | { ok: true; preview: GearInheritancePreview };
  onGoAscension: (itemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const EnhanceStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onEnhance,
  onInheritGear,
  onGoAscension,
  onToast,
}) => {
  const [stationMode, setStationMode] = useState<'enhance' | 'transfer'>('enhance');
  const [useStabilizer, setUseStabilizer] = useState(false);
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [strikeKey, setStrikeKey] = useState(0);
  const [floatPop, setFloatPop] = useState<{ key: number; ok: boolean; text: string } | null>(null);

  // 2-Pedestal Empty-Start Gear Inheritance state
  const [donorItemId, setDonorItemId] = useState<string | null>(null);
  const [targetItemId, setTargetItemId] = useState<string | null>(null);
  const [activeTransferSlot, setActiveTransferSlot] = useState<'donor' | 'target'>('donor');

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

  // Smart single sidebar list adapts strictly to active inheritance pedestal while preserving unified filters
  const sidebarEntries = useMemo(() => {
    const heroId = equipFilter.matchHeroId || undefined;
    if (stationMode === 'enhance') {
      return groupEquipmentDisplayEntries(enhanceSortedItems, equipFilter.stackDuplicates, cpMap, heroId);
    }
    if (activeTransferSlot === 'donor') {
      const donorPool = state.inventory.filter((it) => hasInheritableProgress(it));
      const sorted = filterAndSortEquipment(donorPool, equipFilter, { cpMap, prioritizeEquipped: true });
      return groupEquipmentDisplayEntries(sorted, false, cpMap, heroId);
    }
    if (!donorItem) return [];
    const targetPool = state.inventory.filter((it) => canInheritBaseMatch(donorItem, it));
    const sorted = filterAndSortEquipment(targetPool, { ...equipFilter, slot: 'all', weaponClass: 'all' }, { cpMap });
    return groupEquipmentDisplayEntries(sorted, equipFilter.stackDuplicates, cpMap, heroId);
  }, [activeTransferSlot, cpMap, donorItem, enhanceSortedItems, equipFilter, state.inventory, stationMode]);

  const heroMatchMap = useMemo(() => {
    const hid = equipFilter.matchHeroId;
    if (!hid) return null;
    const m = new Map<string, ReturnType<typeof scoreItemForHeroPure>>();
    for (const e of sidebarEntries) {
      m.set(e.item.id, scoreItemForHeroPure(e.item, hid));
    }
    return m;
  }, [equipFilter.matchHeroId, sidebarEntries]);

  const selected: CraftedItem | undefined =
    enhanceSortedItems.find((i) => i.id === selectedItemId) ?? enhanceSortedItems[0];

  const enterTransferMode = () => {
    setStationMode('transfer');
    setDonorItemId(null);
    setTargetItemId(null);
    setActiveTransferSlot('donor');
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
      if (ctx.targetItem && !canInheritBaseMatch(it, ctx.targetItem)) {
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

  const currentBaseStats = selected ? getScaledBaseStatsOnly(selected) : null;
  const currentCp = selected ? getItemPowerScore(selected) : 0;
  const previewItem: CraftedItem | null =
    selected && selected.enhanceLevel < maxEnhance
      ? { ...selected, enhanceLevel: selected.enhanceLevel + 1 }
      : null;
  const nextBaseStats = previewItem ? getScaledBaseStatsOnly(previewItem) : null;
  const nextCp = previewItem ? getItemPowerScore(previewItem) : currentCp;
  const cpDelta = nextCp - currentCp;
  const selectedSeal = selected ? resolveItemGemFormation(selected.gems) : null;
  const selectedFocusHeroId = equipFilter.matchHeroId || selected?.equippedBy || '';
  const selectedHeroMatch = useMemo(
    () => (selected && selectedFocusHeroId ? scoreItemForHeroPure(selected, selectedFocusHeroId) : null),
    [selected, selectedFocusHeroId],
  );
  const selectedMatchedSet = useMemo(
    () => new Set(selectedHeroMatch?.matchedLineIndices ?? []),
    [selectedHeroMatch],
  );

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
                ? 'Pilih Donor (Asal)'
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
              const hm = heroMatchMap?.get(it.id);
              return (
                <ItemSlotTile
                  key={it.id}
                  item={it}
                  selected={isSelected}
                  onSelect={handleSidebarPickById}
                  powerScore={entry.cp}
                  stackCount={entry.stackCount}
                  badgeText={hm && hm.compatible ? hm.shortBadge : undefined}
                  badgeTone={hm && hm.matchedLines >= 3 ? 'emerald' : 'amber'}
                  dimmed={Boolean(hm && !hm.compatible)}
                />
              );
            })}
            {sidebarEntries.length === 0 && (
              <div className="col-span-full py-10 px-2 text-center text-[11px] text-zinc-500 leading-snug">
                {stationMode === 'enhance'
                  ? 'Belum ada equipment.'
                  : activeTransferSlot === 'donor'
                    ? 'Belum ada equipment berprogres untuk dijadikan Donor.'
                    : !donorItem
                      ? 'Ketuk Slot Donor di kiri panggung lalu pilih equipment asal terlebih dahulu.'
                      : `Tidak ada ${SLOT_LABELS[donorItem.slot]} cocok lain untuk dijadikan Penerima.`}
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
              <span>Pewarisan Gear</span>
              <span className="rounded bg-black/75 border border-sky-400/40 px-1.5 text-[9px] text-sky-200">
                {state.transferScrolls ?? 0} Gulungan
              </span>
            </button>
          </div>

        {stationMode === 'transfer' ? (
          <GearInheritancePanel
            state={state}
            donorItem={donorItem}
            targetItem={targetItem}
            activeSlot={activeTransferSlot}
            onSelectActiveSlot={setActiveTransferSlot}
            onClearDonor={() => {
              setDonorItemId(null);
              setTargetItemId(null);
              setActiveTransferSlot('donor');
            }}
            onClearTarget={() => {
              setTargetItemId(null);
              setActiveTransferSlot('target');
            }}
            onSwapPedestals={handleSwapPedestals}
            onInheritGear={onInheritGear}
            matchHeroId={equipFilter.matchHeroId || undefined}
            onCompleteReset={() => {
              setDonorItemId(null);
              setTargetItemId(null);
              setActiveTransferSlot('donor');
            }}
          />
        ) : selected && info && currentBaseStats ? (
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
                {' · '}{SLOT_LABELS[selected.slot]} · T{selected.tier} ·{' '}
                <strong className={selected.qualityScore >= 95 ? 'text-amber-300' : 'text-emerald-300'}>
                  Kualitas {Math.round(selected.qualityScore ?? 0)}%
                </strong>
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
                {nextBaseStats && (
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

            {/* Block 1: Pure Scaled Base Stats (grows with +Enhance & ★Stars — ALL 26 RPG Stats!) */}
            <div className="relative z-10 space-y-1.5">
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-wider text-amber-200/90">
                <span>Stat Dasar Gear (Naik saat +Penguatan &amp; ★Bintang)</span>
                <span className="text-[8.5px] font-normal normal-case text-zinc-400">
                  Blueprint T{selected.tier} × {RARITY_META[selected.rarity].label} × Q{Math.round(selected.qualityScore ?? 0)}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {ALL_EQUIPMENT_STAT_META.filter(
                  ({ key }) => (currentBaseStats[key] ?? 0) > 0 || (nextBaseStats?.[key] ?? 0) > 0,
                ).map(({ key, label, suffix }) => {
                  const cur = currentBaseStats[key] ?? 0;
                  const nxt = nextBaseStats ? (nextBaseStats[key] ?? cur) : cur;
                  const diff = nxt - cur;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between rounded-lg bg-black/55 border border-amber-500/25 px-2.5 py-1 text-[10px]"
                    >
                      <span className="text-zinc-300 font-semibold">{label}</span>
                      <span className="font-bold text-zinc-100">
                        {cur.toLocaleString('id-ID')}{suffix}
                        {diff > 0 && (
                          <span className="ml-1 text-emerald-300">→ {nxt.toLocaleString('id-ID')}{suffix}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Block 2: 4 Sub-Stat Potential Lines (B–SSS, separate from Base Stats!) */}
            {(selected.subStats?.length ?? 0) > 0 && (
              <div className="relative z-10 space-y-1">
                <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-wider text-purple-300">
                  <span>Potensi Sub-Stat ({selected.subStats.length} Baris · Tetap saat +Penguatan)</span>
                  {selectedHeroMatch && selectedHeroMatch.compatible && (
                    <span className="rounded border border-amber-400/50 bg-amber-950/50 px-1.5 py-0.2 text-[8.5px] font-bold normal-case text-amber-200">
                      {selectedHeroMatch.heroName}: {selectedHeroMatch.verdictLabel}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {selected.subStats.map((s, idx) => {
                    const gr = s.grade ?? 'B';
                    const meta = SUBSTAT_GRADE_META[gr];
                    const isHeroHit = selectedMatchedSet.has(idx);
                    return (
                      <div
                        key={`${s.key}_${idx}`}
                        className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                          isHeroHit
                            ? 'border-amber-400/45 bg-amber-950/20 text-zinc-100'
                            : 'border-zinc-800 bg-black/55 text-zinc-300'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <span className={`rounded border px-1 text-[7.5px] font-black ${meta.badgeCls}`}>
                            {meta.label}
                          </span>
                          <span className="truncate font-semibold">{s.label}</span>
                          {isHeroHit && <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-400" />}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0 font-bold" style={{ color: meta.color }}>
                          +{s.value}{s.suffix}
                          {s.locked && <Lock className="h-2.5 w-2.5 text-amber-300" />}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Block 3: Socketed Spirit Gems & Active Stone Seal */}
            {(selected.gems?.length ?? 0) > 0 && (
              <div className="relative z-10 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                  <span>Batu Roh Terpasang ({selected.gems!.length})</span>
                  {selectedSeal && (
                    <span className="normal-case font-bold" style={{ color: selectedSeal.color }}>
                      ✦ {selectedSeal.name} ({selectedSeal.effectLabel})
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[9px] text-zinc-300">
                  {selected.gems!.map((g) => (
                    <span
                      key={g.id}
                      title={getGemStatLabel(g.kind, g.tier, g.stars)}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-black/60 px-1.5 py-0.5 text-zinc-200"
                    >
                      <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-3 w-3 object-contain" />
                      <strong>{GEM_META[g.kind].name} T{g.tier}{(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}</strong>
                      <span className="text-zinc-400">({getGemStatLabel(g.kind, g.tier, g.stars)})</span>
                    </span>
                  ))}
                </div>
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
