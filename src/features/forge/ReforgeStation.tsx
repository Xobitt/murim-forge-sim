import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Crosshair,
  Infinity as InfinityIcon,
  Lock,
  RefreshCw,
  Sparkles,
  Square,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useGame } from '../../core/GameContext';
import {
  HERO_MAP,
  RARITY_META,
  ROLE_MAP,
  ROLES,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL_MAP,
  buildEquipmentCpMap,
  createEquipmentFilter,
  filterAndSortEquipment,
  getEquipmentRecommendationPure,
  getGachaReforgeCost,
  getHeroBuildProfile,
  getHeroRecommendedSubStatKeys,
  getItemPowerScore,
  getItemWeaponClass,
  getRoleRecommendedSubStatKeys,
  getSubStatGradeRange,
  getSubStatKeysForItem,
  groupEquipmentDisplayEntries,
  inferSubStatGrade,
  normalizeSubStatValue,
  validateAutoReforgeTargetPure,
  type EquipmentFilterState,
} from '../../core/engine';
import type {
  AutoReforgeMinGrade,
  AutoReforgeSummary,
  AutoReforgeTargetConfig,
  CraftedItem,
  GameState,
  HeroRoleId,
  SubStat,
  SubStatGrade,
} from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { OwnershipBadge } from '../../components/EquipmentMeta';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onToggleSubStatLock: (itemId: string, lineIndex: number) => void;
  onRollReforge: (
    itemId: string,
    maxRolls?: 1 | 10,
    preferredKeys?: SubStat['key'][],
  ) => { ok: true; rollsUsed: number; stoppedOnGrade: SubStatGrade | null } | { ok: false; error: string };
  onAutoReforge: (
    itemId: string,
    targetConfig: AutoReforgeTargetConfig,
    options?: { deferReactCommit?: boolean },
  ) => { ok: false; error: string } | { ok: true; summary: AutoReforgeSummary };
  onCommitReforgeState: () => void;
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

type RollLimitMode = 'unlimited' | 100 | 500;
type TargetRollMode = 'auto_lock_all' | 'stop_each_match';

interface LiveRollProgress {
  itemId: string;
  rollsUsed: number;
  lockedCount: number;
  lineCount: number;
  totalEssence: number;
  totalEnhanceStones: number;
  totalGold: number;
}

const CHUNK_ROLLS_PER_FRAME = 180;

function formatCostSpent(essence: number, stones: number, gold: number): string {
  const parts: string[] = [];
  if (essence > 0) parts.push(`${essence.toLocaleString('id-ID')} Essence`);
  if (stones > 0) parts.push(`${stones.toLocaleString('id-ID')} Batu+`);
  if (gold > 0) parts.push(`${gold.toLocaleString('id-ID')}g`);
  return parts.join(' + ') || '0';
}

/**
 * Dedicated Spacious Reforge Potential Station (v3.5.11):
 * - Left: Compact Equipment grid (React.memo ItemSlotTile preserved)
 * - Right (2-column spacious workspace):
 *   * Column A: Item card + 4 Large High-Contrast Sub-Stat Cards w/ Lock controls & Live Progress Banner
 *   * Column B: Manual 1x/10x controls + Clean Auto-Roll Target Panel (Role Preset, Spacious Stat Grid,
 *               4/4 Auto-Lock Mode default, Unlimited (∞) Time-Sliced Runner & Real-Time Stop button!)
 */
export const ReforgeStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onToggleSubStatLock,
  onRollReforge,
  onAutoReforge,
  onCommitReforgeState,
  onApplyReforge,
  onToast,
}) => {
  const { openStatGuide } = useGame();
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [targetRoleId, setTargetRoleId] = useState<HeroRoleId>('tank');
  const [targetKeys, setTargetKeys] = useState<SubStat['key'][]>([]);
  const [minGrade, setMinGrade] = useState<AutoReforgeMinGrade>('S');
  const [targetMode, setTargetMode] = useState<TargetRollMode>('auto_lock_all');
  const [rollLimit, setRollLimit] = useState<RollLimitMode>('unlimited');
  const [lastRollBanner, setLastRollBanner] = useState<string | null>(null);
  const [autoResult, setAutoResult] = useState<{ itemId: string; summary: AutoReforgeSummary } | null>(null);
  const [liveProgress, setLiveProgress] = useState<LiveRollProgress | null>(null);

  const rafIdRef = useRef<number | null>(null);
  const runningRef = useRef<boolean>(false);
  const cancelRequestedRef = useRef<boolean>(false);
  const activeRunItemIdRef = useRef<string | null>(null);

  const stopAutoRollLoop = useCallback(
    (commitNow = true) => {
      cancelRequestedRef.current = true;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (runningRef.current) {
        runningRef.current = false;
        activeRunItemIdRef.current = null;
        if (commitNow) onCommitReforgeState();
      }
    },
    [onCommitReforgeState],
  );

  useEffect(() => {
    return () => {
      stopAutoRollLoop(true);
    };
  }, [stopAutoRollLoop]);

  const lastHandledFocusIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedItemId || selectedItemId === lastHandledFocusIdRef.current) return;
    lastHandledFocusIdRef.current = selectedItemId;
    const it = state.inventory.find((i) => i.id === selectedItemId);
    if (it?.equippedBy) {
      setEquipFilter((prev) => (prev.status === 'free' ? { ...prev, status: 'all' } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItemId]);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;
  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const sortedItems = useMemo(
    () => filterAndSortEquipment(state.inventory, equipFilter, { cpMap, prioritizeEquipped: true }),
    [cpMap, equipFilter, state.inventory],
  );
  const displayEntries = useMemo(
    () => groupEquipmentDisplayEntries(sortedItems, equipFilter.stackDuplicates, cpMap),
    [cpMap, equipFilter.stackDuplicates, sortedItems],
  );
  const selected: CraftedItem | undefined =
    sortedItems.find((i) => i.id === selectedItemId) ?? displayEntries[0]?.item;

  const selectedWeaponClass = selected ? getItemWeaponClass(selected) : undefined;
  const selectedEquipRec = useMemo(
    () => (selected ? getEquipmentRecommendationPure(selected) : null),
    [selected],
  );
  const equippedHero = selected?.equippedBy ? HERO_MAP[selected.equippedBy] : undefined;
  const equippedHeroProfile = equippedHero ? getHeroBuildProfile(equippedHero.id) : undefined;
  const [useHeroPreset, setUseHeroPreset] = useState<boolean>(false);
  const slotPoolKeys = useMemo(
    () => (selected ? getSubStatKeysForItem(selected.slot, selectedWeaponClass) : []),
    [selected, selectedWeaponClass],
  );

  // Stop safely & reset Hero/Role preset whenever the user switches to a different Equipment item
  const lastAutoItemIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selected || selected.id === lastAutoItemIdRef.current) return;
    if (runningRef.current && activeRunItemIdRef.current !== selected.id) {
      stopAutoRollLoop(true);
      setLiveProgress(null);
    }
    lastAutoItemIdRef.current = selected.id;
    const defaultRole: HeroRoleId = equippedHero?.roleId ?? selectedEquipRec?.primaryRoleId ?? 'fighter';
    setTargetRoleId(defaultRole);
    if (equippedHero) {
      setUseHeroPreset(true);
      setTargetKeys(getHeroRecommendedSubStatKeys(equippedHero.id, selected.slot, selectedWeaponClass));
    } else {
      setUseHeroPreset(false);
      setTargetKeys(getRoleRecommendedSubStatKeys(defaultRole, selected.slot, selectedWeaponClass));
    }
    setAutoResult((prev) => (prev?.itemId === selected.id ? prev : null));
    setLastRollBanner(null);
  }, [equippedHero, selected, selectedEquipRec?.primaryRoleId, selectedWeaponClass, stopAutoRollLoop]);

  const handleSelectEquipment = useCallback(
    (id: string) => {
      if (runningRef.current && activeRunItemIdRef.current !== id) {
        stopAutoRollLoop(true);
        setLiveProgress(null);
        onToast('Auto-Roll dihentikan aman karena berpindah item.', 'amber');
      }
      onSelectItemId(id);
    },
    [onSelectItemId, onToast, stopAutoRollLoop],
  );

  const isHeroTargetActive = Boolean(equippedHero && useHeroPreset && targetRoleId === equippedHero.roleId);
  const roleRecKeys = useMemo(() => {
    if (!selected) return [];
    if (isHeroTargetActive && equippedHero) {
      return getHeroRecommendedSubStatKeys(equippedHero.id, selected.slot, selectedWeaponClass);
    }
    return getRoleRecommendedSubStatKeys(targetRoleId, selected.slot, selectedWeaponClass);
  }, [equippedHero, isHeroTargetActive, selected, selectedWeaponClass, targetRoleId]);
  const roleRecKeySet = useMemo(() => new Set(roleRecKeys), [roleRecKeys]);
  const activeRoleMeta = ROLE_MAP[targetRoleId] ?? ROLE_MAP.fighter;
  const activeRecLabel = isHeroTargetActive && equippedHero ? equippedHero.name : activeRoleMeta.name;

  const applyHeroPreset = () => {
    if (!selected || !equippedHero) return;
    setTargetRoleId(equippedHero.roleId);
    setUseHeroPreset(true);
    setTargetKeys(getHeroRecommendedSubStatKeys(equippedHero.id, selected.slot, selectedWeaponClass));
  };

  const applyRolePreset = (roleId: HeroRoleId) => {
    if (!selected) return;
    setTargetRoleId(roleId);
    setUseHeroPreset(false);
    setTargetKeys(getRoleRecommendedSubStatKeys(roleId, selected.slot, selectedWeaponClass));
  };

  const toggleTargetKey = (k: SubStat['key']) => {
    setTargetKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const isRunning = liveProgress !== null;

  const validation = useMemo(() => {
    if (!selected) return null;
    return validateAutoReforgeTargetPure(selected, {
      targetKeys,
      minMatchCount: 1,
      autoLockMatched: targetMode === 'auto_lock_all',
    });
  }, [selected, targetKeys, targetMode]);

  const startAutoRoll = () => {
    if (!selected || runningRef.current) return;
    const autoLockMatched = targetMode === 'auto_lock_all';
    const check = validateAutoReforgeTargetPure(selected, {
      targetKeys,
      minMatchCount: 1,
      autoLockMatched,
    });
    if (!check.valid) {
      onToast(check.error, 'crimson');
      return;
    }

    setLastRollBanner(null);
    setAutoResult(null);
    runningRef.current = true;
    cancelRequestedRef.current = false;
    activeRunItemIdRef.current = selected.id;

    const itemId = selected.id;
    const maxTotal = rollLimit === 'unlimited' ? Number.POSITIVE_INFINITY : rollLimit;
    let totalRolls = 0;
    let totalEssence = 0;
    let totalEnhanceStones = 0;
    let totalGold = 0;
    const newlyLockedAll = new Set<number>();
    let latestLockedCount = check.lockedIndices.length;
    const totalLines = check.lineCount;
    let latestSubStats: SubStat[] = selected.subStats ?? [];
    let lastCommitTs = performance.now();

    setLiveProgress({
      itemId,
      rollsUsed: 0,
      lockedCount: latestLockedCount,
      lineCount: totalLines,
      totalEssence: 0,
      totalEnhanceStones: 0,
      totalGold: 0,
    });

    const finalize = (
      matched: boolean,
      stopReason: AutoReforgeSummary['stopReason'],
      matchedLineIndices: number[],
    ) => {
      runningRef.current = false;
      activeRunItemIdRef.current = null;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      onCommitReforgeState();
      setLiveProgress(null);

      const summary: AutoReforgeSummary = {
        matched,
        stopReason,
        rollsUsed: totalRolls,
        totalEssence,
        totalEnhanceStones,
        totalGold,
        matchedLineIndices,
        finalSubStats: latestSubStats,
        lockedCount: latestLockedCount,
        lineCount: totalLines,
        newlyLockedIndices: Array.from(newlyLockedAll).sort((a, b) => a - b),
      };
      setAutoResult({ itemId, summary });

      const spent = formatCostSpent(totalEssence, totalEnhanceStones, totalGold);
      if (stopReason === 'all_slots_completed') {
        audioEngine.playGong('grand');
        onToast(
          `Sempurna! ${totalLines}/${totalLines} slot terkunci di Roll #${totalRolls.toLocaleString('id-ID')} (${spent})!`,
          'jade',
        );
      } else if (stopReason === 'target_matched') {
        audioEngine.playGong('grand');
        onToast(
          `Target cocok di Roll #${totalRolls.toLocaleString('id-ID')} (${spent})!`,
          'jade',
        );
      } else if (stopReason === 'stopped_by_user') {
        audioEngine.playAnvilClang(1);
        onToast(
          `Auto-Roll dihentikan di Roll #${totalRolls.toLocaleString('id-ID')} (${latestLockedCount}/${totalLines} terkunci · ${spent}).`,
          'amber',
        );
      } else if (stopReason === 'insufficient_resources') {
        audioEngine.playAnvilClang(1);
        onToast(
          `Bahan habis di Roll #${totalRolls.toLocaleString('id-ID')} (${latestLockedCount}/${totalLines} terkunci · ${spent}).`,
          'amber',
        );
      } else {
        audioEngine.playAnvilClang(1);
        onToast(
          `Batas ${totalRolls.toLocaleString('id-ID')} roll tercapai (${latestLockedCount}/${totalLines} terkunci · ${spent}).`,
          'amber',
        );
      }
    };

    const runChunk = () => {
      if (!runningRef.current || cancelRequestedRef.current) {
        finalize(
          newlyLockedAll.size > 0 && latestLockedCount >= totalLines,
          'stopped_by_user',
          Array.from(newlyLockedAll).sort((a, b) => a - b),
        );
        return;
      }

      const remaining = Number.isFinite(maxTotal) ? Math.max(0, maxTotal - totalRolls) : CHUNK_ROLLS_PER_FRAME;
      if (remaining <= 0) {
        finalize(false, 'max_rolls_reached', Array.from(newlyLockedAll).sort((a, b) => a - b));
        return;
      }

      const stepSize = Math.min(CHUNK_ROLLS_PER_FRAME, remaining);
      const res = onAutoReforge(
        itemId,
        {
          targetKeys,
          minGrade,
          minMatchCount: 1,
          maxRolls: stepSize,
          autoLockMatched,
        },
        { deferReactCommit: true },
      );

      if (!res.ok) {
        // First roll had zero resources or validation error
        if (totalRolls === 0) {
          runningRef.current = false;
          activeRunItemIdRef.current = null;
          setLiveProgress(null);
          onToast(res.error, 'crimson');
          return;
        }
        finalize(false, 'insufficient_resources', Array.from(newlyLockedAll).sort((a, b) => a - b));
        return;
      }

      const s = res.summary;
      totalRolls += s.rollsUsed;
      totalEssence += s.totalEssence;
      totalEnhanceStones += s.totalEnhanceStones;
      totalGold += s.totalGold;
      latestSubStats = s.finalSubStats;
      const prevLocked = latestLockedCount;
      latestLockedCount = s.lockedCount ?? latestSubStats.filter((l) => l.locked).length;
      (s.newlyLockedIndices ?? []).forEach((idx) => newlyLockedAll.add(idx));

      if (s.stopReason === 'all_slots_completed') {
        finalize(true, 'all_slots_completed', Array.from(newlyLockedAll).sort((a, b) => a - b));
        return;
      }
      if (s.stopReason === 'target_matched') {
        finalize(true, 'target_matched', s.matchedLineIndices);
        return;
      }
      if (s.stopReason === 'insufficient_resources') {
        finalize(false, 'insufficient_resources', Array.from(newlyLockedAll).sort((a, b) => a - b));
        return;
      }
      if (Number.isFinite(maxTotal) && totalRolls >= maxTotal) {
        finalize(false, 'max_rolls_reached', Array.from(newlyLockedAll).sort((a, b) => a - b));
        return;
      }

      const now = performance.now();
      if (latestLockedCount > prevLocked || now - lastCommitTs >= 90) {
        lastCommitTs = now;
        onCommitReforgeState();
        setLiveProgress({
          itemId,
          rollsUsed: totalRolls,
          lockedCount: latestLockedCount,
          lineCount: totalLines,
          totalEssence,
          totalEnhanceStones,
          totalGold,
        });
      }

      rafIdRef.current = window.requestAnimationFrame(runChunk);
    };

    rafIdRef.current = window.requestAnimationFrame(runChunk);
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 overflow-hidden md:grid-cols-[204px_1fr] lg:grid-cols-[240px_1fr] min-h-0">
      {/* Left: Square Equipment Grid */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-2 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-[11px] font-bold text-amber-200">Pilih Equipment</h3>
          <span className="text-[9px] text-zinc-400">{displayEntries.length}</span>
        </div>
        <EquipmentFilterBar
          compact
          value={equipFilter}
          onChange={setEquipFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
        />
        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {displayEntries.map((entry) => (
              <ItemSlotTile
                key={entry.item.id}
                item={entry.item}
                selected={selected?.id === entry.item.id || entry.stackedIds.includes(selected?.id ?? '')}
                onSelect={handleSelectEquipment}
                powerScore={entry.cp}
                stackCount={entry.stackCount}
              />
            ))}
            {displayEntries.length === 0 && (
              <div className="col-span-full py-8 text-center text-[10px] text-zinc-500">Tidak ada equipment cocok.</div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Spacious Reforge Workspace */}
      <section className="obsidian-glass murim-ornate relative flex flex-col gap-3 overflow-y-auto rounded-2xl border border-amber-500/35 p-3 sm:p-3.5 min-h-0">
        <AmbientParticles variant="altar" />

        {selected ? (() => {
          const lines = selected.subStats ?? [];
          const lockedCount = lines.filter((l) => l.locked).length;
          const cost = getGachaReforgeCost(Math.min(lockedCount, Math.max(0, lines.length - 1)));
          const activeAutoSummary = autoResult?.itemId === selected.id ? autoResult.summary : null;
          const matchedIndexSet = new Set(activeAutoSummary?.matchedLineIndices ?? []);
          const essenceOwned = state.consumables.reforgeCrystal ?? 0;
          const stonesOwned = state.materials.enhance_stone ?? 0;

          const runGacha = (count: 1 | 10) => {
            if (isRunning) return;
            setAutoResult(null);
            const res = onRollReforge(selected.id, count, targetKeys.length > 0 ? targetKeys : undefined);
            if (!res.ok) {
              onToast(res.error, 'crimson');
              return;
            }
            if (res.stoppedOnGrade === 'SSS') {
              audioEngine.playGong('grand');
              const msg = `GOD ROLL SSS! Berhenti di roll #${res.rollsUsed}!`;
              setLastRollBanner(msg);
              onToast(msg, 'amber');
            } else if (res.stoppedOnGrade === 'SS') {
              audioEngine.playGong('medium');
              const msg = `Grade SS ditemukan pada roll #${res.rollsUsed}!`;
              setLastRollBanner(msg);
              onToast(msg, 'jade');
            } else {
              audioEngine.playAnvilClang(1);
              setLastRollBanner(
                count === 10
                  ? `${res.rollsUsed}× roll selesai — kandidat terbaik siap dibandingkan!`
                  : 'Kandidat potensi baru siap dibandingkan!',
              );
            }
          };

          return (
            <div className="relative z-10 grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[1.05fr_1fr] min-h-0 items-start">
              {/* COLUMN A: Selected Item Card + 4 Large High-Contrast Sub-Stat Cards */}
              <div className="flex flex-col gap-2.5 min-w-0">
                {/* Item Header Card */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-500/35 bg-black/55 p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`rpg-slot flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 p-1.5 ${RARITY_META[selected.rarity].border}`}
                    >
                      <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="font-display text-sm sm:text-base font-bold text-[#f2ece1] leading-tight">
                          {selected.name} {selected.enhanceLevel > 0 ? `+${selected.enhanceLevel}` : ''}
                        </h2>
                        <OwnershipBadge item={selected} compact />
                      </div>
                      <div className="text-[10.5px] text-zinc-400">
                        <span style={{ color: RARITY_META[selected.rarity].color }} className="font-bold">
                          {RARITY_META[selected.rarity].label}
                        </span>
                        {' · '}T{selected.tier} {SLOT_LABELS[selected.slot]} · CP{' '}
                        <strong className="text-amber-300">{getItemPowerScore(selected).toLocaleString('id-ID')}</strong>
                      </div>
                      {selectedEquipRec && (
                        <div className="text-[10px] font-semibold text-sky-200">
                          {selectedEquipRec.isExclusiveWeapon ? (
                            <>
                              Senjata Role:{' '}
                              <span style={{ color: selectedEquipRec.primaryRoleColor }} className="font-bold">
                                {selectedEquipRec.shortLabel}
                              </span>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-950/50 px-1.5 py-0.2 text-[9.5px] font-bold text-sky-200">
                              {selectedEquipRec.shortLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStatGuide('crit')}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-950/45 px-2.5 text-[10.5px] font-bold text-sky-200 hover:border-sky-300"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Panduan Stat
                  </button>
                </div>

                {/* Live Rolling Status Strip */}
                {liveProgress && (
                  <div className="rounded-xl border border-amber-400/80 bg-amber-950/55 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 text-[11px] font-bold text-amber-100">
                      <div className="flex items-center gap-1.5">
                        <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-300" />
                        <span>
                          Sedang Roll... (#{liveProgress.rollsUsed.toLocaleString('id-ID')} • Terkunci {liveProgress.lockedCount}/{liveProgress.lineCount})
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-amber-200/90">
                        Terpakai: {formatCostSpent(liveProgress.totalEssence, liveProgress.totalEnhanceStones, liveProgress.totalGold)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        cancelRequestedRef.current = true;
                      }}
                      className="btn-murim-crimson inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-[11px] font-black"
                    >
                      <Square className="h-3 w-3 fill-current" /> Hentikan
                    </button>
                  </div>
                )}

                {/* Manual Roll Banner */}
                {lastRollBanner && selected.pendingReforge && (
                  <div className="rounded-xl border border-amber-400/60 bg-amber-950/45 px-3 py-2 text-[11px] font-bold text-amber-200">
                    {lastRollBanner}
                  </div>
                )}

                {/* Auto-Roll Completion Summary */}
                {activeAutoSummary && !selected.pendingReforge && !liveProgress && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-start justify-between gap-2 ${
                      activeAutoSummary.stopReason === 'all_slots_completed' || activeAutoSummary.matched
                        ? 'border-emerald-400/80 bg-emerald-950/50 text-emerald-100'
                        : 'border-amber-400/65 bg-amber-950/45 text-amber-100'
                    }`}
                  >
                    <div className="space-y-0.5 leading-snug">
                      <div>
                        {activeAutoSummary.stopReason === 'all_slots_completed'
                          ? `✦ Selesai! ${activeAutoSummary.lockedCount ?? lines.length}/${activeAutoSummary.lineCount ?? lines.length} Slot Terkunci di Roll #${activeAutoSummary.rollsUsed.toLocaleString('id-ID')}!`
                          : activeAutoSummary.stopReason === 'target_matched'
                            ? `✓ Target cocok di Roll #${activeAutoSummary.rollsUsed.toLocaleString('id-ID')}! Silakan kunci baris yang disorot.`
                            : activeAutoSummary.stopReason === 'stopped_by_user'
                              ? `Dihentikan pengguna di Roll #${activeAutoSummary.rollsUsed.toLocaleString('id-ID')} (${activeAutoSummary.lockedCount ?? lockedCount}/${lines.length} terkunci).`
                              : activeAutoSummary.stopReason === 'insufficient_resources'
                                ? `Berhenti di Roll #${activeAutoSummary.rollsUsed.toLocaleString('id-ID')} — bahan habis (${activeAutoSummary.lockedCount ?? lockedCount}/${lines.length} terkunci).`
                                : `Batas ${activeAutoSummary.rollsUsed.toLocaleString('id-ID')} roll selesai (${activeAutoSummary.lockedCount ?? lockedCount}/${lines.length} terkunci).`}
                      </div>
                      <div className="text-[10px] font-normal text-zinc-200">
                        Total terpakai:{' '}
                        <strong>
                          {formatCostSpent(
                            activeAutoSummary.totalEssence,
                            activeAutoSummary.totalEnhanceStones,
                            activeAutoSummary.totalGold,
                          )}
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoResult(null)}
                      className="shrink-0 text-zinc-400 hover:text-white"
                      title="Tutup ringkasan"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Pending Manual Reforge Compare OR 4 Spacious Sub-Stat Cards */}
                {selected.pendingReforge ? (
                  <div className="rounded-2xl border border-emerald-400/50 bg-black/60 p-3 space-y-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-zinc-800 bg-black/65 p-2.5 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">Stat Lama</div>
                        {lines.map((s, i) => {
                          const g = inferSubStatGrade(s, selected.tier);
                          const meta = SUBSTAT_GRADE_META[g];
                          return (
                            <div key={i} className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span className={`inline-flex min-w-[28px] justify-center rounded border px-1 py-0.5 text-[9px] font-black ${meta.badgeCls}`}>
                                  {meta.label}
                                </span>
                                <span className="truncate text-zinc-300">{s.label}</span>
                                {s.locked && <Lock className="h-3 w-3 text-amber-400 shrink-0" />}
                              </span>
                              <strong className="text-zinc-200 shrink-0">+{s.value}{s.suffix}</strong>
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/35 p-2.5 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-emerald-300">Hasil Gacha Baru</div>
                        {selected.pendingReforge.map((s, i) => {
                          const g = inferSubStatGrade(s, selected.tier);
                          const meta = SUBSTAT_GRADE_META[g];
                          return (
                            <div key={i} className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span className={`inline-flex min-w-[28px] justify-center rounded border px-1 py-0.5 text-[9px] font-black ${meta.badgeCls}`}>
                                  {meta.label}
                                </span>
                                <span className="truncate font-semibold text-emerald-100">{s.label}</span>
                                {s.locked && <Lock className="h-3 w-3 text-amber-400 shrink-0" />}
                              </span>
                              <strong className="text-emerald-200 shrink-0">+{s.value}{s.suffix}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyReforge(selected.id, false);
                          setLastRollBanner(null);
                        }}
                        className="btn-murim-obsidian inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                      >
                        <X className="h-3.5 w-3.5" /> Pertahankan Lama
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyReforge(selected.id, true);
                          setLastRollBanner(null);
                          onToast('Hasil Gacha baru diterapkan!', 'jade');
                        }}
                        className="btn-murim-jade inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                      >
                        <Check className="h-3.5 w-3.5" /> Pakai Hasil Baru
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-zinc-800/90 bg-black/55 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-amber-200 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                        Potensi Sub-Stat ({lines.length} Baris · {lockedCount}/{lines.length} Terkunci)
                      </span>
                      <span className="text-[10px] text-zinc-400">Maks 2× stat sama/item</span>
                    </div>

                    <div className="space-y-2">
                      {lines.length > 0 ? (
                        lines.map((s, i) => {
                          const g = inferSubStatGrade(s, selected.tier);
                          const meta = SUBSTAT_GRADE_META[g];
                          const val = normalizeSubStatValue(s, selected.tier);
                          const band = getSubStatGradeRange(s.key, selected.tier, g);
                          const isMaxBand = val >= band.max;
                          const disableLock = isRunning;
                          const isMatched = matchedIndexSet.has(i);
                          const isRoleIdeal = roleRecKeySet.has(s.key);
                          return (
                            <div
                              key={i}
                              className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                                isMatched
                                  ? 'border-emerald-400 bg-emerald-950/45'
                                  : s.locked
                                    ? 'border-amber-400/70 bg-amber-950/30'
                                    : 'border-zinc-800 bg-zinc-950/75'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <span
                                  className={`inline-flex min-w-[36px] shrink-0 justify-center rounded-lg border px-1.5 py-1 text-[10px] font-black ${meta.badgeCls}`}
                                >
                                  {meta.label}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="text-xs sm:text-sm font-bold text-zinc-100">{s.label}</span>
                                    <strong className="text-sm sm:text-base font-black" style={{ color: meta.color }}>
                                      +{val}{s.suffix}
                                    </strong>
                                    <span className="text-[9.5px] font-semibold text-zinc-400">
                                      ({g}: {band.min === band.max ? `${band.max}${s.suffix}` : `${band.min}–${band.max}${s.suffix}`}
                                      {isMaxBand ? ' · MAX' : ''})
                                    </span>
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                    {isMatched && (
                                      <span className="rounded border border-emerald-400/80 bg-emerald-500/25 px-1.5 py-0.2 text-[8.5px] font-black text-emerald-200">
                                        {s.locked ? 'AUTO-KUNCI ✓' : 'TARGET ✓'}
                                      </span>
                                    )}
                                    {isRoleIdeal && (
                                      <span
                                        className="rounded border px-1.5 py-0.2 text-[8.5px] font-bold"
                                        style={{
                                          borderColor: `${activeRoleMeta.color}66`,
                                          backgroundColor: `${activeRoleMeta.color}1a`,
                                          color: activeRoleMeta.color,
                                        }}
                                      >
                                        ★ Cocok {activeRecLabel}
                                      </span>
                                    )}
                                    {s.locked && !isMatched && (
                                      <span className="text-[8.5px] font-semibold text-amber-300/90">
                                        Terkunci (aman saat roll)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={disableLock}
                                onClick={() => onToggleSubStatLock(selected.id, i)}
                                title={
                                  s.locked
                                    ? 'Buka kunci baris ini'
                                    : 'Kunci baris ini agar aman dari roll ulang'
                                }
                                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-35 ${
                                  s.locked
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-300 hover:bg-amber-500/35'
                                    : isMatched
                                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40'
                                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-amber-400/60 hover:text-amber-200'
                                }`}
                              >
                                {s.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                              </button>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-4 text-center text-xs text-zinc-500">Belum ada baris sub-stat.</div>
                      )}
                    </div>

                    <div className="pt-1 text-[9.5px] text-zinc-500 flex flex-wrap items-center justify-between gap-1">
                      <span>Peluang Grade: B 42% · A 30% · S 17% · SS 8.5% · SSS 2.5% (pita nilai ketat, 0 tumpang tindih)</span>
                      <span>Gacha 10× berhenti di SSS atau SS incaran</span>
                    </div>
                  </div>
                )}
              </div>

              {/* COLUMN B: Manual Gacha Controls + Redesigned Auto-Roll Target Panel */}
              <div className="flex flex-col gap-2.5 min-w-0">
                {/* Saldo Bahan & Manual Gacha Bar */}
                <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display text-xs font-bold text-amber-200">
                        Biaya Per Roll ({cost.mult}× · {lockedCount} Terkunci)
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-zinc-300">
                        Utama: <strong className="text-emerald-300">{cost.essenceCost} Essence</strong>{' '}
                        <span className="text-zinc-500">(stok {essenceOwned.toLocaleString('id-ID')})</span>
                        {' · '}Alt:{' '}
                        <strong className="text-amber-200">
                          {cost.stoneCost} Batu+ &amp; {cost.goldCost.toLocaleString('id-ID')}g
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2 py-1 text-center">
                      <div className="text-[9px] text-zinc-400">Essence</div>
                      <strong className="text-emerald-300">{essenceOwned.toLocaleString('id-ID')}</strong>
                    </div>
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2 py-1 text-center">
                      <div className="text-[9px] text-zinc-400">Batu+</div>
                      <strong className="text-sky-300">{stonesOwned.toLocaleString('id-ID')}</strong>
                    </div>
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2 py-1 text-center">
                      <div className="text-[9px] text-zinc-400">Gold</div>
                      <strong className="text-amber-300">{state.gold.toLocaleString('id-ID')}g</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isRunning || lockedCount >= lines.length}
                      onClick={() => runGacha(1)}
                      className="btn-murim-obsidian inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-amber-200 disabled:opacity-35"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Gacha 1×
                    </button>
                    <button
                      type="button"
                      disabled={isRunning || lockedCount >= lines.length}
                      onClick={() => runGacha(10)}
                      className="btn-murim-gold inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-35"
                    >
                      <Zap className="h-3.5 w-3.5" /> Gacha 10×
                    </button>
                  </div>
                </div>

                {/* Clean Spacious Auto-Roll Target Panel */}
                <div className="rounded-2xl border border-emerald-500/40 bg-black/60 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-1.5">
                      <Crosshair className="h-4 w-4 text-emerald-400" />
                      Auto-Roll Target
                    </h3>
                    <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      {targetKeys.length} Stat Dipilih · {minGrade}{minGrade !== 'SSS' ? '+' : ''}
                    </span>
                  </div>

                  {/* 1) Quick Role/Hero Preset Bar */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {equippedHero && (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={applyHeroPreset}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-500/20 px-2.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
                      >
                        <Sparkles className="h-3 w-3" />
                        Preset {equippedHero.name} ({ROLE_MAP[equippedHero.roleId].name})
                      </button>
                    )}
                    <select
                      aria-label="Pilih Role Preset Auto-Roll"
                      disabled={isRunning}
                      value={targetRoleId}
                      onChange={(e) => {
                        setUseHeroPreset(false);
                        setTargetRoleId(e.target.value as HeroRoleId);
                      }}
                      className="min-h-[30px] rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-[10px] font-semibold text-zinc-200 outline-none disabled:opacity-40"
                    >
                      {ROLES.map((r) => (
                        <option key={r.id} value={r.id}>
                          Role: {r.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => applyRolePreset(targetRoleId)}
                      className="inline-flex min-h-[30px] items-center rounded-lg border border-sky-400/60 bg-sky-950/50 px-2.5 text-[10px] font-bold text-sky-200 hover:bg-sky-900/60 disabled:opacity-40"
                    >
                      Isi Rekomendasi
                    </button>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => setTargetKeys([])}
                      className="ml-auto text-[10px] font-semibold text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                    >
                      Bersihkan
                    </button>
                  </div>

                  {/* 2) Spacious Target Stat Pills Grid */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold text-zinc-400">
                      Pilih Stat Incaran (★ = opsi terbaik {activeRecLabel} di {SLOT_LABELS[selected.slot]}):
                    </div>
                    {isHeroTargetActive && equippedHeroProfile && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-950/25 px-2 py-1 text-[9.5px] text-amber-200/95 leading-snug">
                        <strong>Target {equippedHero?.name}:</strong> {equippedHeroProfile.statBreakpoints}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {slotPoolKeys.map((k) => {
                        const active = targetKeys.includes(k);
                        const isStar = roleRecKeySet.has(k);
                        const lbl = SUBSTAT_POOL_MAP[k]?.label ?? k;
                        return (
                          <button
                            key={k}
                            type="button"
                            disabled={isRunning}
                            onClick={() => toggleTargetKey(k)}
                            className={`inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors disabled:opacity-50 ${
                              active
                                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                                : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                            }`}
                          >
                            {isStar && <span className="text-amber-300 shrink-0">★</span>}
                            <span className="truncate">{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3) Compact Settings: Grade Minimal, Mode Target, Batas Roll */}
                  <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-zinc-950/65 p-2.5 text-[10.5px]">
                    {/* Grade Minimal */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-300 shrink-0">Grade Minimal</span>
                      <div className="grid grid-cols-4 gap-1 w-48 sm:w-56">
                        {(['A', 'S', 'SS', 'SSS'] as const).map((gr) => (
                          <button
                            key={gr}
                            type="button"
                            disabled={isRunning}
                            onClick={() => setMinGrade(gr)}
                            className={`min-h-[28px] rounded-lg border text-[10px] font-black transition-colors ${
                              minGrade === gr
                                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {gr}{gr !== 'SSS' ? '+' : ''}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Mode Target */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-300 shrink-0">Mode Target</span>
                      <div className="grid grid-cols-2 gap-1 flex-1 max-w-[260px]">
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => setTargetMode('auto_lock_all')}
                          className={`min-h-[30px] rounded-lg border px-1.5 text-[10px] font-bold transition-colors ${
                            targetMode === 'auto_lock_all'
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                              : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {lines.length}/{lines.length} Penuh (Auto-Kunci)
                        </button>
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => setTargetMode('stop_each_match')}
                          className={`min-h-[30px] rounded-lg border px-1.5 text-[10px] font-bold transition-colors ${
                            targetMode === 'stop_each_match'
                              ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                              : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Stop Tiap 1 Baris
                        </button>
                      </div>
                    </div>

                    {/* Batas Roll */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-300 shrink-0">Batas Roll</span>
                      <div className="grid grid-cols-3 gap-1 w-48 sm:w-56">
                        {(['unlimited', 100, 500] as const).map((lim) => (
                          <button
                            key={String(lim)}
                            type="button"
                            disabled={isRunning}
                            onClick={() => setRollLimit(lim)}
                            className={`inline-flex min-h-[28px] items-center justify-center gap-0.5 rounded-lg border text-[10px] font-bold transition-colors ${
                              rollLimit === lim
                                ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {lim === 'unlimited' ? (
                              <InfinityIcon className="h-3.5 w-3.5" aria-label="Tanpa Batas" />
                            ) : (
                              `${lim}×`
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Anti-Loop Validation Notice */}
                  {validation && !validation.valid && !isRunning && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-400/55 bg-amber-950/40 px-2.5 py-2 text-[10.5px] font-semibold text-amber-200 leading-snug">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                      <span>{validation.error}</span>
                    </div>
                  )}

                  {/* 4) Primary Start / Stop CTA */}
                  {isRunning ? (
                    <button
                      type="button"
                      onClick={() => {
                        cancelRequestedRef.current = true;
                      }}
                      className="btn-murim-crimson inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs sm:text-sm font-black"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      <span>Hentikan Roll (Stop)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!validation?.valid}
                      onClick={startAutoRoll}
                      className="btn-murim-jade inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs sm:text-sm font-black disabled:opacity-35"
                    >
                      <Crosshair className="h-4 w-4" />
                      <span>
                        Mulai Auto-Roll ({rollLimit === 'unlimited' ? '∞' : `${rollLimit}×`})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })() : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Pilih equipment di kiri untuk mulai Reforge Potensi.
          </div>
        )}
      </section>
    </div>
  );
};
