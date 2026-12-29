import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Coins, Gem, Layers, RefreshCw, Shield, ShieldCheck, Star, X, Zap } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_META,
  ITEM_ICONS,
  MATERIAL_MAP,
  RARITY_META,
  buildEquipmentCpMap,
  createEquipmentFilter,
  createGemFilter,
  estimateBatchAscendItems,
  filterAndSortEquipment,
  filterAndSortGems,
  getEligibleAscensionSacrifices,
  getEligibleGemAscensionSacrifices,
  getGemAscensionInfo,
  getGemStatLabel,
  getItemAscensionInfo,
  getItemMaxEnhance,
  getItemPowerScore,
  getStarStatMultiplier,
  getTotalEnhanceStonesInvested,
  groupEquipmentDisplayEntries,
  type EquipmentFilterState,
  type GemFilterState,
} from '../../core/engine';
import type { BatchAscensionSummary, CraftedItem, GameState, GemKind, RarityId, SpiritGem } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { GemFilterBar } from '../../components/GemFilterBar';
import { ItemIcon, getRaritySlotClass, getTierBadgeClass } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { OwnershipBadge } from '../../components/EquipmentMeta';

const ASCENSION_FILTER_BASELINE: EquipmentFilterState = createEquipmentFilter({
  sortBy: 'stars',
  stackDuplicates: true,
});

interface Props {
  state: GameState;
  initialItemId: string | null;
  initialGemId: string | null;
  onAscendItem: (
    itemId: string,
    sacrificeIds: string[],
    useStarSeal?: boolean,
  ) =>
    | { ok: false; error: string }
    | {
        ok: true;
        success: boolean;
        itemName: string;
        nextStars: number;
        destroyedCount: number;
        protectedBySeal: boolean;
        refundedStones: number;
      };
  onAscendGem: (
    gemId: string,
    sacrificeIds: string[],
    useStarSeal?: boolean,
  ) =>
    | { ok: false; error: string }
    | {
        ok: true;
        success: boolean;
        kind: GemKind;
        nextStars: number;
        destroyedCount: number;
        protectedBySeal: boolean;
      };
  onBatchAscendItems: (opts: {
    mode: 'group' | 'all_star0';
    blueprintId?: string;
    rarity?: RarityId;
    stars?: number;
    maxAttempts: number | 'max';
    useStarSeal?: boolean;
  }) => { ok: false; error: string } | { ok: true; summary: BatchAscensionSummary };
  onBatchAscendGems: (opts: {
    kind: GemKind;
    stars: number;
    maxAttempts: number | 'max';
    useStarSeal?: boolean;
  }) => { ok: false; error: string } | { ok: true; summary: BatchAscensionSummary };
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const AscensionAltar: React.FC<Props> = ({
  state,
  initialItemId,
  initialGemId,
  onAscendItem,
  onAscendGem,
  onBatchAscendItems,
  onBatchAscendGems,
  onToast,
}) => {
  const [mode, setMode] = useState<'equipment' | 'gem'>(initialGemId && !initialItemId ? 'gem' : 'equipment');
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(ASCENSION_FILTER_BASELINE);
  const [gemFilter, setGemFilter] = useState<GemFilterState>(() => createGemFilter());
  const [gemStarFilter, setGemStarFilter] = useState<'all' | 0 | 1 | 2 | 3 | 4>('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(initialItemId ?? state.inventory[0]?.id ?? null);
  const [selectedFodderId, setSelectedFodderId] = useState<string | null>(null);
  const [fodderPickerOpen, setFodderPickerOpen] = useState(false);
  const [selectedGemId, setSelectedGemId] = useState<string | null>(initialGemId);
  const [useStarSeal, setUseStarSeal] = useState(false);
  const [fxKey, setFxKey] = useState(0);
  const [drama, setDrama] = useState<{ kind: 'ascend' | 'protected' | 'shatter'; title: string; subtitle: string } | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchAscensionSummary | null>(null);

  const starSealCount = state.consumables.starSeal ?? 0;
  const effectiveUseSeal = useStarSeal && starSealCount > 0;

  useEffect(() => {
    if (initialGemId) {
      setMode('gem');
      setSelectedGemId(initialGemId);
    }
  }, [initialGemId]);

  const lastHandledInitialIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!initialItemId || initialItemId === lastHandledInitialIdRef.current) return;
    lastHandledInitialIdRef.current = initialItemId;
    setMode('equipment');
    setSelectedItemId(initialItemId);
    const it = state.inventory.find((i) => i.id === initialItemId);
    if (it?.equippedBy) {
      setEquipFilter((prev) => (prev.status === 'free' ? { ...prev, status: 'all' } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialItemId]);

  useEffect(() => {
    setSelectedFodderId(null);
  }, [selectedItemId]);

  useEffect(() => {
    if (!drama) return;
    const t = window.setTimeout(() => setDrama(null), 4000);
    return () => window.clearTimeout(t);
  }, [drama]);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  // O(N) precomputed CP & eligible fodder count map (eliminates O(N^2 log N) scan inside .map()!)
  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const fodderCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of state.inventory) {
      if (it.locked || it.equippedBy) continue;
      const st = Math.max(0, Math.min(5, Math.floor(it.stars ?? 0)));
      const key = `${it.blueprintId}|${it.rarity}|${st}`;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [state.inventory]);

  const equipSorted = useMemo(
    () => filterAndSortEquipment(state.inventory, equipFilter, { cpMap, prioritizeEquipped: true }),
    [cpMap, equipFilter, state.inventory],
  );
  const equipEntries = useMemo(
    () => groupEquipmentDisplayEntries(equipSorted, equipFilter.stackDuplicates, cpMap),
    [cpMap, equipFilter.stackDuplicates, equipSorted],
  );
  const mainItem: CraftedItem | undefined =
    equipSorted.find((i) => i.id === selectedItemId) ?? equipEntries[0]?.item;
  const itemInfo = mainItem ? getItemAscensionInfo(mainItem) : null;
  const eligibleItemFodders = useMemo(
    () => (mainItem ? getEligibleAscensionSacrifices(state.inventory, mainItem) : []),
    [mainItem, state.inventory],
  );
  const chosenItemFodder = eligibleItemFodders.find((f) => f.id === selectedFodderId) ?? eligibleItemFodders[0] ?? null;
  const estRefundStones =
    mainItem && mainItem.enhanceLevel > 0
      ? Math.max(1, Math.round(getTotalEnhanceStonesInvested(mainItem) * 0.65))
      : 0;

  const groupBatchEst = useMemo(
    () =>
      mainItem && itemInfo && !itemInfo.maxed
        ? estimateBatchAscendItems(state, {
            mode: 'group',
            blueprintId: mainItem.blueprintId,
            rarity: mainItem.rarity,
            stars: itemInfo.currentStars,
            maxAttempts: 'max',
            useStarSeal: effectiveUseSeal,
          })
        : { pairsAvailable: 0, plannedAttempts: 0, estGold: 0, estStones: 0, estSeals: 0 },
    [effectiveUseSeal, itemInfo, mainItem, state],
  );

  const allStar0BatchEst = useMemo(
    () =>
      estimateBatchAscendItems(state, {
        mode: 'all_star0',
        maxAttempts: 'max',
        useStarSeal: effectiveUseSeal,
      }),
    [effectiveUseSeal, state],
  );

  const t5Gems = useMemo(
    () =>
      state.gems
        .filter((g) => g.tier === 5)
        .filter((g) => (gemStarFilter === 'all' ? true : Math.floor(g.stars ?? 0) === gemStarFilter)),
    [gemStarFilter, state.gems],
  );
  const t5Stacks = useMemo(
    () => filterAndSortGems(t5Gems, { ...gemFilter, tier: 5 }),
    [gemFilter, t5Gems],
  );
  const mainGem: SpiritGem | undefined =
    t5Gems.find((g) => g.id === selectedGemId) ??
    (t5Stacks[0] ? t5Gems.find((g) => g.id === t5Stacks[0].sampleId) : undefined);
  const gemInfo = mainGem ? getGemAscensionInfo(mainGem) : null;
  const eligibleGemFodders = useMemo(
    () => (mainGem ? getEligibleGemAscensionSacrifices(state.gems, mainGem) : []),
    [mainGem, state.gems],
  );
  const gemBatchPairs = mainGem && gemInfo && !gemInfo.maxed ? Math.floor((eligibleGemFodders.length + 1) / 2) : 0;

  const runBatchEquipment = (batchMode: 'group' | 'all_star0', maxAttempts: number | 'max') => {
    const res = onBatchAscendItems({
      mode: batchMode,
      blueprintId: mainItem?.blueprintId,
      rarity: mainItem?.rarity,
      stars: itemInfo?.currentStars,
      maxAttempts,
      useStarSeal: effectiveUseSeal,
    });
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setBatchSummary(res.summary);
    setFxKey((k) => k + 1);
    onToast(`${res.summary.label}: ${res.summary.resultsSummary}`, res.summary.successes > 0 ? 'jade' : 'amber');
  };

  const runBatchGem = (maxAttempts: number | 'max') => {
    if (!mainGem || !gemInfo || gemInfo.maxed) return;
    const res = onBatchAscendGems({
      kind: mainGem.kind,
      stars: gemInfo.currentStars,
      maxAttempts,
      useStarSeal: effectiveUseSeal,
    });
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setBatchSummary(res.summary);
    setFxKey((k) => k + 1);
    onToast(`${res.summary.label}: ${res.summary.resultsSummary}`, res.summary.successes > 0 ? 'jade' : 'amber');
  };

  const handleAscendEquipment = () => {
    if (!mainItem || !itemInfo || itemInfo.maxed || !chosenItemFodder) return;
    const res = onAscendItem(mainItem.id, [chosenItemFodder.id], effectiveUseSeal);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setSelectedFodderId(null);
    setFxKey((k) => k + 1);
    if (res.success) {
      audioEngine.playGong('grand');
      setDrama({
        kind: 'ascend',
        title: `ASCENSION SUKSES! ${'★'.repeat(res.nextStars)}`,
        subtitle: `${res.itemName} kini ${'★'.repeat(res.nextStars)}! Cap Enhance → +${getItemMaxEnhance(res.nextStars)}.`,
      });
      onToast(`${res.itemName} naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else if (res.protectedBySeal) {
      audioEngine.playAnvilClang(1);
      setDrama({
        kind: 'protected',
        title: 'TERLINDUNGI SEGEL BINTANG!',
        subtitle: `Ascension gagal, namun ${res.itemName} SELAMAT! Tumbal & 1 Segel terpakai.`,
      });
      onToast(`${res.itemName} diselamatkan oleh Segel Pelindung Bintang!`, 'amber');
    } else {
      audioEngine.playShatter();
      setSelectedItemId(null);
      const refundNote = res.refundedStones > 0 ? ` Refund: +${res.refundedStones} Batu+ (65%)!` : '';
      setDrama({
        kind: 'shatter',
        title: 'HANCUR PERMANEN!',
        subtitle: `${res.itemName} + tumbal ★${itemInfo.requiredFodderStars} pecah.${refundNote}`,
      });
      onToast(`Ascension gagal! ${res.itemName} hancur.${refundNote}`, 'crimson');
    }
  };

  const handleAscendT5Gem = () => {
    if (!mainGem || !gemInfo || gemInfo.maxed || eligibleGemFodders.length < 1) return;
    const res = onAscendGem(mainGem.id, [eligibleGemFodders[0].id], effectiveUseSeal);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setFxKey((k) => k + 1);
    const meta = GEM_META[res.kind];
    if (res.success) {
      audioEngine.playGong('grand');
      setDrama({
        kind: 'ascend',
        title: `BATU T5 BANGKIT ${'★'.repeat(res.nextStars)}!`,
        subtitle: `${meta.name} T5 meningkat → ${getGemStatLabel(res.kind, 5, res.nextStars)}.`,
      });
      onToast(`${meta.name} T5 naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else if (res.protectedBySeal) {
      audioEngine.playAnvilClang(1);
      setDrama({
        kind: 'protected',
        title: 'BATU T5 TERLINDUNGI!',
        subtitle: `${meta.name} T5 utama SELAMAT berkat Segel Pelindung Bintang!`,
      });
      onToast(`${meta.name} T5 diselamatkan oleh Segel Pelindung Bintang!`, 'amber');
    } else {
      audioEngine.playShatter();
      setSelectedGemId(null);
      setDrama({
        kind: 'shatter',
        title: 'BATU T5 PECAH!',
        subtitle: `2× ${meta.name} T5 ★${gemInfo.requiredFodderStars} hancur permanen.`,
      });
      onToast(`Ascension gagal! 2× ${meta.name} T5 PECAH PERMANEN!`, 'crimson');
    }
  };

  return (
    <div
      className={`tab-enter relative grid h-full grid-cols-1 gap-2 overflow-hidden rounded-2xl border border-amber-500/35 p-2 md:grid-cols-[215px_1fr] lg:grid-cols-[265px_1fr] min-h-0 ${
        drama?.kind === 'shatter' ? 'shatter-shake' : ''
      }`}
    >
      <img
        src="/assets/bg/bg_altar.webp"
        alt="Altar Ascension"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0a090d]/82 via-[#0a090d]/50 to-[#1a0b12]/78" />
      <AmbientParticles variant="altar" />

      {/* Crimson crack overlay flash on shatter */}
      {drama?.kind === 'shatter' && (
        <div
          key={`crack_${fxKey}`}
          className="crack-flash pointer-events-none absolute inset-0 z-30 bg-[radial-gradient(circle,rgba(244,63,94,0.38),transparent_68%)]"
        />
      )}

      {/* Dramatic Result Banner */}
      {drama && (
        <button
          type="button"
          onClick={() => setDrama(null)}
          className={`absolute left-1/2 top-3 z-40 w-[min(90vw,460px)] -translate-x-1/2 rounded-2xl border-2 px-4 py-2 text-center shadow-2xl backdrop-blur-md ${
            drama.kind === 'shatter'
              ? 'border-rose-500 bg-rose-950/95 text-rose-100 shadow-[0_0_32px_rgba(244,63,94,0.75)]'
              : drama.kind === 'protected'
                ? 'border-sky-400 bg-sky-950/95 text-sky-100 shadow-[0_0_28px_rgba(56,189,248,0.65)]'
                : 'border-amber-400 bg-amber-950/92 text-amber-100 shadow-[0_0_32px_rgba(251,191,36,0.7)]'
          }`}
        >
          <div className="font-display text-sm font-black tracking-wide">{drama.title}</div>
          <div className="text-[11px] opacity-95">{drama.subtitle}</div>
        </button>
      )}

      {/* Left: Square Icon-First Selector */}
      <aside className="relative z-10 obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/35 p-2 min-h-0">
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setMode('equipment')}
            className={`min-h-[30px] rounded-lg border text-[10px] font-bold inline-flex items-center justify-center gap-1 ${
              mode === 'equipment'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            <Shield className="h-3 w-3" /> Equipment
          </button>
          <button
            type="button"
            onClick={() => setMode('gem')}
            className={`min-h-[30px] rounded-lg border text-[10px] font-bold inline-flex items-center justify-center gap-1 ${
              mode === 'gem'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            <Gem className="h-3 w-3" /> Batu T5
          </button>
        </div>

        {mode === 'equipment' ? (
          <EquipmentFilterBar
            compact
            value={equipFilter}
            onChange={setEquipFilter}
            baseline={ASCENSION_FILTER_BASELINE}
            totalCount={state.inventory.length}
            equippedCount={equippedCount}
            freeCount={freeCount}
          />
        ) : (
          <div className="space-y-1 shrink-0">
            <GemFilterBar compact hideTierFilter value={gemFilter} onChange={setGemFilter} />
            <div className="grid grid-cols-6 gap-1">
              {(['all', 0, 1, 2, 3, 4] as const).map((st) => {
                const active = gemStarFilter === st;
                return (
                  <button
                    key={String(st)}
                    type="button"
                    onClick={() => setGemStarFilter(st)}
                    className={`min-h-[22px] rounded-md border text-[8.5px] font-bold transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                        : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-amber-500/40'
                    }`}
                  >
                    {st === 'all' ? 'All' : `★${st}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {mode === 'equipment'
              ? equipEntries.map((entry) => {
                  const it = entry.item;
                  const st = Math.max(0, Math.min(5, Math.floor(it.stars ?? 0)));
                  const key = `${it.blueprintId}|${it.rarity}|${st}`;
                  const selfFree = !it.locked && !it.equippedBy ? 1 : 0;
                  const avail = Math.max(0, (fodderCountMap.get(key) ?? 0) - selfFree);
                  return (
                    <ItemSlotTile
                      key={it.id}
                      item={it}
                      selected={mainItem?.id === it.id || entry.stackedIds.includes(mainItem?.id ?? '')}
                      onSelect={setSelectedItemId}
                      powerScore={entry.cp}
                      stackCount={entry.stackCount}
                      badgeText={avail > 0 ? `Tmb:${avail}` : undefined}
                      badgeTone="emerald"
                    />
                  );
                })
              : t5Stacks.map((st) => {
                  const meta = GEM_META[st.kind];
                  const active = mainGem && mainGem.kind === st.kind && (mainGem.stars ?? 0) === st.stars;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      title={`${meta.name} T5 ★${st.stars} (×${st.count})`}
                      onClick={() => setSelectedGemId(st.sampleId)}
                      className={`rpg-slot relative flex aspect-square w-full flex-col items-center justify-center rounded-xl border border-purple-400/80 p-1 ${
                        active ? 'ring-2 ring-amber-400 border-amber-300' : 'hover:border-amber-400'
                      }`}
                    >
                      <span className="absolute left-1 top-0.5 text-[8px] font-bold text-amber-300">★{st.stars}</span>
                      <img src={meta.icon} alt={meta.name} className="h-[68%] w-[68%] object-contain" />
                      <span className="absolute bottom-0.5 right-1 rounded bg-black/90 px-1 text-[8px] font-bold text-zinc-100">
                        ×{st.count}
                      </span>
                    </button>
                  );
                })}

            {mode === 'equipment' && equipEntries.length === 0 && (
              <div className="col-span-full py-8 text-center text-xs text-zinc-500">Tidak ada equipment cocok.</div>
            )}
            {mode === 'gem' && t5Stacks.length === 0 && (
              <div className="col-span-full py-8 text-center text-xs text-zinc-500">Belum ada Batu T5 cocok.</div>
            )}
          </div>
        </div>
      </aside>

      {/* Right: Ceremonial Ascension Pedestal */}
      <section className="relative z-10 obsidian-glass murim-ornate altar-glow flex flex-col justify-between gap-2 overflow-y-auto rounded-2xl border border-amber-400/50 p-3 min-h-0">
        {/* Batch Ascension Result Summary Card */}
        {batchSummary && (
          <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 px-3 py-2 text-[10px] text-emerald-100 space-y-1 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs font-bold text-amber-200 flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-emerald-300" />
                Ringkasan {batchSummary.label}
              </span>
              <button
                type="button"
                onClick={() => setBatchSummary(null)}
                className="rounded px-1.5 py-0.5 text-[9px] font-bold text-zinc-300 hover:bg-black/40"
              >
                Tutup
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-semibold">
              <span className="text-zinc-200">Percobaan: <strong>{batchSummary.attempts}×</strong></span>
              <span className="text-emerald-300">Sukses: <strong>{batchSummary.successes}</strong></span>
              <span className="text-rose-300">Gagal/Pecah: <strong>{batchSummary.failures}</strong></span>
              {batchSummary.sealsUsed > 0 && (
                <span className="text-sky-300">Segel Terpakai: <strong>{batchSummary.sealsUsed}</strong></span>
              )}
              <span className="text-amber-300">Gold: -{batchSummary.goldSpent.toLocaleString('id-ID')}g</span>
              {batchSummary.stonesSpent > 0 && (
                <span className="text-zinc-200">Batu+: -{batchSummary.stonesSpent}</span>
              )}
              {batchSummary.refundedStones > 0 && (
                <span className="text-amber-200">Refund: +{batchSummary.refundedStones} Batu+</span>
              )}
            </div>
            {batchSummary.stoppedReason && (
              <div className="text-[9px] font-bold text-amber-300">⚠ {batchSummary.stoppedReason}</div>
            )}
          </div>
        )}

        {mode === 'equipment' && mainItem && itemInfo ? (
          <>
            <div className="text-center">
              <span className="rounded-full border border-amber-400/50 bg-amber-950/60 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-amber-300">
                Altar Ascension · Piramida Bintang Sama
              </span>
              <h2 className="mt-1 flex flex-wrap items-center justify-center gap-1.5 font-display text-sm lg:text-base font-bold text-[#f2ece1]">
                <span>{mainItem.name} {mainItem.enhanceLevel > 0 ? `+${mainItem.enhanceLevel}` : ''}</span>
                <OwnershipBadge item={mainItem} compact />
              </h2>
            </div>

            {/* Pedestal Row */}
            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-2xl border border-amber-500/30 bg-black/55 p-2.5">
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="relative flex h-20 w-20 lg:h-24 lg:w-24 items-center justify-center">
                  <div className="rune-spin pointer-events-none absolute inset-0 rounded-full border border-dashed border-amber-400/55" />
                  {drama?.kind === 'ascend' && (
                    <span key={`b_${fxKey}`} className="ascend-burst pointer-events-none absolute inset-2 rounded-full border-2 border-amber-300" />
                  )}
                  <div className={`rpg-slot relative flex h-14 w-14 lg:h-16 lg:w-16 items-center justify-center rounded-2xl border-2 p-1.5 ${RARITY_META[mainItem.rarity].border}`}>
                    <ItemIcon icon={mainItem.icon} tint={mainItem.tint} alt={mainItem.name} className="h-full w-full" />
                    <span className="absolute -bottom-1.5 rounded bg-black/95 border border-amber-400/70 px-1 text-[8px] font-bold text-amber-300">
                      ★{itemInfo.currentStars}
                    </span>
                  </div>
                </div>
                <span className="text-[9px] font-bold text-zinc-200">Utama · +{Math.round((getStarStatMultiplier(itemInfo.currentStars) - 1) * 100)}%</span>
              </div>

              <span className="font-display text-lg font-bold text-amber-400">+</span>

              <div className="flex flex-col items-center gap-1 text-center">
                <div
                  className={`rpg-slot relative flex h-14 w-14 lg:h-16 lg:w-16 items-center justify-center rounded-2xl border-2 border-dashed p-1.5 ${
                    chosenItemFodder ? RARITY_META[chosenItemFodder.rarity].border : 'border-rose-500/55'
                  }`}
                >
                  {chosenItemFodder ? (
                    <>
                      <ItemIcon icon={chosenItemFodder.icon} tint={chosenItemFodder.tint} alt={chosenItemFodder.name} className="h-full w-full opacity-90" />
                      <span className="absolute -bottom-1.5 rounded bg-black/95 border border-emerald-400/70 px-1 text-[8px] font-bold text-emerald-300">
                        ★{itemInfo.requiredFodderStars}
                      </span>
                    </>
                  ) : (
                    <span className="text-[8px] font-bold text-rose-300 leading-tight px-1">
                      ★{itemInfo.requiredFodderStars}
                    </span>
                  )}
                </div>
                <span className={`text-[9px] font-bold ${eligibleItemFodders.length > 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                  Tumbal {eligibleItemFodders.length}/1
                </span>
              </div>

              <span className="font-display text-lg font-bold text-amber-400">→</span>

              <div className="flex flex-col items-center gap-1 text-center">
                <div className={`rpg-slot relative flex h-14 w-14 lg:h-16 lg:w-16 items-center justify-center overflow-hidden rounded-2xl border p-1.5 ${getRaritySlotClass(mainItem.rarity)}`}>
                  <ItemIcon icon={mainItem.icon} tint={mainItem.tint} alt={mainItem.name} className="h-full w-full" />
                  <span className={`absolute left-1 top-1 rounded border px-0.5 text-[7px] font-black ${getTierBadgeClass(mainItem.tier)}`}>
                    T{mainItem.tier}
                  </span>
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-gradient-to-r from-amber-500 to-rose-500 px-1 text-[8px] font-black text-black">
                    {itemInfo.maxed ? 'MAX' : `★${itemInfo.nextStars}`}
                  </span>
                </div>
                <span className="text-[9px] font-bold text-emerald-300">
                  {itemInfo.maxed ? 'Cap +90' : `Cap +${getItemMaxEnhance(itemInfo.nextStars)}`}
                </span>
              </div>
            </div>

            {!itemInfo.maxed && (
              <>
                {eligibleItemFodders.length > 0 && (
                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => setFodderPickerOpen(true)}
                      className="btn-murim-obsidian inline-flex min-h-[32px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-bold text-amber-200"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Ganti Tumbal ({eligibleItemFodders.length} tersedia)
                      {chosenItemFodder && (
                        <span className="text-zinc-400">
                          · CP {getItemPowerScore(chosenItemFodder).toLocaleString('id-ID')}
                        </span>
                      )}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-1.5 text-center text-xs">
                  <div>
                    <div className="text-[8px] text-zinc-400 uppercase">Peluang</div>
                    <div className="font-display text-base font-black text-amber-300">{itemInfo.chance}%</div>
                  </div>
                  <div>
                    <div className="text-[8px] text-zinc-400 uppercase">Gold</div>
                    <div className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold ${state.gold >= itemInfo.goldCost ? 'text-amber-200' : 'text-rose-400'}`}>
                      <Coins className="h-3 w-3" />
                      {itemInfo.goldCost.toLocaleString('id-ID')}g
                    </div>
                  </div>
                  <div>
                    <div className="text-[8px] text-zinc-400 uppercase">Batu+</div>
                    <div className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold ${(state.materials.enhance_stone ?? 0) >= itemInfo.stoneCost ? 'text-zinc-100' : 'text-rose-400'}`}>
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-3.5 w-3.5 object-contain" />
                      {state.materials.enhance_stone ?? 0}/{itemInfo.stoneCost}
                    </div>
                  </div>
                </div>

                {/* Star Protection Seal Optional Checkbox */}
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-950/35 px-3 py-1.5 text-[11px] text-amber-100">
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={effectiveUseSeal}
                      disabled={starSealCount <= 0}
                      onChange={(e) => setUseStarSeal(e.target.checked)}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <img src={ITEM_ICONS.star_seal} alt="Segel Bintang" className="icon-star-seal-tint h-5 w-5 object-contain" />
                    <span>Gunakan <strong>1 Segel Pelindung Bintang</strong></span>
                  </span>
                  <strong className={starSealCount > 0 ? 'text-amber-300' : 'text-zinc-500'}>Milik: {starSealCount}</strong>
                </label>

                {effectiveUseSeal ? (
                  <div className="flex items-start gap-2 rounded-xl border border-sky-400/65 bg-sky-950/55 px-3 py-1.5 text-[10px] font-semibold text-sky-100">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                    <span>
                      <strong>Segel Aktif:</strong> Jika gagal, item utama <strong>TIDAK HANCUR</strong> (tetap aman di Hero/Tas). Hanya tumbal, Gold, Batu+ &amp; 1 Segel yang terpakai.
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/80 bg-rose-950/75 px-3 py-1.5 text-[10px] font-semibold text-rose-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>
                      Syarat: <strong>{mainItem.name} [{RARITY_META[mainItem.rarity].label}] ★{itemInfo.requiredFodderStars}</strong> (blueprint, rarity &amp; bintang sama).
                      Tanpa Segel, gagal = <strong>HANCUR PERMANEN!</strong>
                      {estRefundStones > 0 && (
                        <span className="text-amber-200"> (Refund 65%: +{estRefundStones} Batu+ dikembalikan.)</span>
                      )}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    !chosenItemFodder ||
                    state.gold < itemInfo.goldCost ||
                    (state.materials.enhance_stone ?? 0) < itemInfo.stoneCost
                  }
                  onClick={handleAscendEquipment}
                  className="btn-murim-crimson inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs lg:text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Ascend ke ★{itemInfo.nextStars} ({itemInfo.chance}%){effectiveUseSeal ? ' · Dilindungi Segel' : ''}
                </button>

                {/* Batch Equipment Ascension Bar (strictly excludes equipped / locked / +1+ items) */}
                <div className="rounded-xl border border-amber-500/30 bg-black/55 p-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                    <span className="font-bold text-amber-200 inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-amber-400" />
                      Batch Ascension (Aman: item dipakai/terkunci/+1+ dikecualikan)
                    </span>
                    <span className="text-zinc-400">
                      Grup: <strong className="text-emerald-300">{groupBatchEst.pairsAvailable} pasang</strong>
                      {groupBatchEst.pairsAvailable > 0 && (
                        <>
                          {' '}· Est. {groupBatchEst.estGold.toLocaleString('id-ID')}g, {groupBatchEst.estStones} Batu+
                          {effectiveUseSeal ? `, ${groupBatchEst.estSeals} Segel` : ''}
                        </>
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    <button
                      type="button"
                      disabled={groupBatchEst.pairsAvailable < 1}
                      onClick={() => runBatchEquipment('group', 5)}
                      className="btn-murim-obsidian min-h-[32px] rounded-lg text-[10px] font-bold text-amber-200 disabled:opacity-35"
                    >
                      Batch 5×
                    </button>
                    <button
                      type="button"
                      disabled={groupBatchEst.pairsAvailable < 1}
                      onClick={() => runBatchEquipment('group', 10)}
                      className="btn-murim-obsidian min-h-[32px] rounded-lg text-[10px] font-bold text-amber-200 disabled:opacity-35"
                    >
                      Batch 10×
                    </button>
                    <button
                      type="button"
                      disabled={groupBatchEst.pairsAvailable < 1}
                      onClick={() => runBatchEquipment('group', 'max')}
                      className="btn-murim-gold min-h-[32px] rounded-lg text-[10px] font-bold disabled:opacity-35"
                    >
                      Batch Max ({groupBatchEst.pairsAvailable}×)
                    </button>
                    <button
                      type="button"
                      disabled={allStar0BatchEst.pairsAvailable < 1}
                      title={`Est. ${allStar0BatchEst.estGold.toLocaleString('id-ID')}g · ${allStar0BatchEst.estStones} Batu+`}
                      onClick={() => runBatchEquipment('all_star0', 'max')}
                      className="btn-murim-jade min-h-[32px] rounded-lg text-[10px] font-bold disabled:opacity-35"
                    >
                      Massal ★0→★1 ({allStar0BatchEst.pairsAvailable}×)
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        ) : mode === 'gem' && mainGem && gemInfo ? (
          <>
            <div className="text-center">
              <span className="rounded-full border border-purple-400/50 bg-purple-950/60 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-purple-200">
                Altar Ascension Batu Roh T5
              </span>
              <h2 className="mt-1 font-display text-base font-bold" style={{ color: GEM_META[mainGem.kind].color }}>
                {GEM_META[mainGem.kind].name} T5 ★{gemInfo.currentStars}
              </h2>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-2xl border border-purple-500/35 bg-black/55 p-3">
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="rpg-slot relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-purple-400/80 p-2">
                  <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain" />
                  <span className="absolute -bottom-1.5 rounded bg-black/95 border border-amber-400 px-1 text-[8px] font-bold text-amber-300">
                    ★{gemInfo.currentStars}
                  </span>
                </div>
                <span className="text-[9px] text-zinc-300">{getGemStatLabel(mainGem.kind, 5, gemInfo.currentStars)}</span>
              </div>
              <span className="font-display text-lg font-bold text-purple-300">+</span>
              <div className="flex flex-col items-center gap-1 text-center">
                <div className={`rpg-slot relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-dashed p-2 ${eligibleGemFodders.length > 0 ? 'border-emerald-400' : 'border-rose-500/60'}`}>
                  {eligibleGemFodders.length > 0 ? (
                    <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain opacity-90" />
                  ) : (
                    <span className="text-[8px] font-bold text-rose-300">★{gemInfo.requiredFodderStars}</span>
                  )}
                </div>
                <span className={eligibleGemFodders.length > 0 ? 'text-[9px] text-emerald-300 font-bold' : 'text-[9px] text-rose-400'}>
                  Tumbal {eligibleGemFodders.length}/1
                </span>
              </div>
              <span className="font-display text-lg font-bold text-purple-300">→</span>
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="rpg-slot rpg-slot-star5 relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-amber-400 p-2">
                  <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain" />
                  <span className="absolute -bottom-1.5 rounded bg-gradient-to-r from-amber-500 to-purple-500 px-1 text-[8px] font-black text-white">
                    {gemInfo.maxed ? 'MAX' : `★${gemInfo.nextStars}`}
                  </span>
                </div>
                <span className="text-[9px] text-emerald-300 font-bold">
                  {getGemStatLabel(mainGem.kind, 5, gemInfo.maxed ? 5 : gemInfo.nextStars)}
                </span>
              </div>
            </div>

            {!gemInfo.maxed && (
              <>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-1.5 text-center text-xs">
                  <div>
                    <div className="text-[8px] text-zinc-400 uppercase">Peluang</div>
                    <div className="font-display text-base font-black text-purple-300">{gemInfo.chance}%</div>
                  </div>
                  <div>
                    <div className="text-[8px] text-zinc-400 uppercase">Gold</div>
                    <div className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold ${state.gold >= gemInfo.goldCost ? 'text-amber-200' : 'text-rose-400'}`}>
                      <Coins className="h-3 w-3" />
                      {gemInfo.goldCost.toLocaleString('id-ID')}g
                    </div>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-950/35 px-3 py-1.5 text-[11px] text-amber-100">
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={effectiveUseSeal}
                      disabled={starSealCount <= 0}
                      onChange={(e) => setUseStarSeal(e.target.checked)}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <img src={ITEM_ICONS.star_seal} alt="Segel Bintang" className="icon-star-seal-tint h-5 w-5 object-contain" />
                    <span>Gunakan <strong>1 Segel Pelindung Bintang</strong></span>
                  </span>
                  <strong className={starSealCount > 0 ? 'text-amber-300' : 'text-zinc-500'}>Milik: {starSealCount}</strong>
                </label>

                {effectiveUseSeal ? (
                  <div className="flex items-start gap-2 rounded-xl border border-sky-400/65 bg-sky-950/55 px-3 py-1.5 text-[10px] font-semibold text-sky-100">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                    <span><strong>Segel Aktif:</strong> Batu T5 utama aman jika gagal; tumbal &amp; 1 Segel terpakai.</span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/80 bg-rose-950/75 px-3 py-1.5 text-[10px] font-semibold text-rose-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>Wajib tumbal <strong>{GEM_META[mainGem.kind].name} T5 ★{gemInfo.requiredFodderStars}</strong>. Tanpa Segel, gagal = <strong>kedua batu pecah permanen!</strong></span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={eligibleGemFodders.length < 1 || state.gold < gemInfo.goldCost}
                  onClick={handleAscendT5Gem}
                  className="btn-murim-crimson inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-sm font-bold disabled:opacity-40"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Ascend Batu T5 ke ★{gemInfo.nextStars} ({gemInfo.chance}%)
                </button>

                {/* Batch T5 Gem Ascension Bar */}
                <div className="rounded-xl border border-purple-500/35 bg-black/55 p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[9px]">
                    <span className="font-bold text-purple-200 inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-purple-300" /> Batch Batu T5 ★{gemInfo.currentStars}
                    </span>
                    <span className="text-zinc-400">
                      {gemBatchPairs} pasang · Est. {(gemBatchPairs * gemInfo.goldCost).toLocaleString('id-ID')}g
                      {effectiveUseSeal ? ` · ${gemBatchPairs} Segel` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={gemBatchPairs < 1}
                      onClick={() => runBatchGem(5)}
                      className="btn-murim-obsidian min-h-[30px] rounded-lg text-[10px] font-bold text-purple-200 disabled:opacity-35"
                    >
                      Batch 5×
                    </button>
                    <button
                      type="button"
                      disabled={gemBatchPairs < 1}
                      onClick={() => runBatchGem(10)}
                      className="btn-murim-obsidian min-h-[30px] rounded-lg text-[10px] font-bold text-purple-200 disabled:opacity-35"
                    >
                      Batch 10×
                    </button>
                    <button
                      type="button"
                      disabled={gemBatchPairs < 1}
                      onClick={() => runBatchGem('max')}
                      className="btn-murim-gold min-h-[30px] rounded-lg text-[10px] font-bold disabled:opacity-35"
                    >
                      Batch Max ({gemBatchPairs}×)
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-400">
            {mode === 'gem' ? 'Belum ada Batu Roh T5 di Tas.' : 'Pilih equipment untuk di-Ascend.'}
          </div>
        )}
      </section>

      {/* Square Grid Manual Fodder Picker Modal */}
      {fodderPickerOpen && mainItem && itemInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-sm">
          <div className="obsidian-glass murim-ornate flex max-h-[82dvh] w-full max-w-lg flex-col rounded-2xl border border-amber-500/45 p-3.5 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-200">
                  Pilih Tumbal ★{itemInfo.requiredFodderStars}
                </h3>
                <p className="text-[10px] text-zinc-400">
                  {mainItem.name} [{RARITY_META[mainItem.rarity].label}] · {eligibleItemFodders.length} tersedia
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFodderPickerOpen(false)}
                className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto pr-1 min-h-0">
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {eligibleItemFodders.map((f) => (
                  <ItemSlotTile
                    key={f.id}
                    item={f}
                    selected={chosenItemFodder?.id === f.id}
                    onClick={() => {
                      setSelectedFodderId(f.id);
                      setFodderPickerOpen(false);
                    }}
                    badgeBottom={
                      <span className="rounded bg-black/90 px-1 text-[7px] font-bold text-amber-300">
                        CP {getItemPowerScore(f).toLocaleString('id-ID')}
                      </span>
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
