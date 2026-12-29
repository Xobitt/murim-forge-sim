import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronUp, Crosshair, Gem, Lock, RefreshCw, Sparkles, Star, Unlock, X, Zap } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useGame } from '../../core/GameContext';
import {
  GEM_FORMATIONS,
  GEM_KINDS,
  GEM_META,
  HERO_MAP,
  RARITY_META,
  ROLE_MAP,
  ROLES,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL_MAP,
  buildEquipmentCpMap,
  createEquipmentFilter,
  createGemFilter,
  filterAndSortEquipment,
  filterAndSortGems,
  getEquipmentRecommendationPure,
  getGachaReforgeCost,
  getGemExtractionCost,
  getGemFuseSuccessRate,
  getGemRecommendationPure,
  getGemStatLabel,
  getGemTransmuteGoldCost,
  getItemGemFormationHints,
  getItemMaxSockets,
  getItemPowerScore,
  getItemWeaponClass,
  getRoleRecommendedSubStatKeys,
  getSubStatKeysForItem,
  groupEquipmentDisplayEntries,
  inferSubStatGrade,
  type EquipmentFilterState,
  type GemFilterState,
} from '../../core/engine';
import type {
  AutoFuseGemsSummary,
  AutoReforgeMinGrade,
  AutoReforgeSummary,
  AutoReforgeTargetConfig,
  BatchFuseGemResult,
  CraftedItem,
  GameState,
  GemExtractionSummary,
  GemKind,
  GemTransmuteSummary,
  HeroRoleId,
  SubStat,
  SubStatGrade,
} from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { GemFilterBar } from '../../components/GemFilterBar';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { OwnershipBadge } from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onFuseGems: (kind: GemKind, tier: number) => { ok: boolean; success: boolean; nextTier: number };
  onBatchFuseGems: (kind: GemKind, tier: number, count: number | 'max') => BatchFuseGemResult;
  onAutoFuseAllGems: (maxTargetTier: 2 | 3 | 4 | 5) => AutoFuseGemsSummary;
  onFuseAllGems: () => number;
  onExtractGems?: (
    count: 1 | 10,
    focusKind: GemKind | 'all',
    currency: 'gold' | 'abyssCoins',
  ) => { ok: false; error: string } | { ok: true; summary: GemExtractionSummary };
  onTransmuteGems?: (
    tier: number,
    sourceKind: GemKind,
    targetKind: GemKind | 'random',
    count?: number,
  ) => { ok: false; error: string } | { ok: true; summary: GemTransmuteSummary };
  onToggleSubStatLock: (itemId: string, lineIndex: number) => void;
  onRollReforge: (
    itemId: string,
    maxRolls?: 1 | 10,
  ) => { ok: true; rollsUsed: number; stoppedOnGrade: SubStatGrade | null } | { ok: false; error: string };
  onAutoReforge: (
    itemId: string,
    targetConfig: AutoReforgeTargetConfig,
  ) => { ok: false; error: string } | { ok: true; summary: AutoReforgeSummary };
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onGoAscendGem: (gemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

const GEM_TIER_BORDER: Record<number, string> = {
  1: 'border-slate-500/70',
  2: 'border-sky-400/80',
  3: 'border-purple-400/90 rpg-slot-epic',
  4: 'border-amber-400 rpg-slot-legendary',
  5: 'border-rose-400 rpg-slot-star5',
};

/**
 * Overhauled 3-zone Socket & Reforge Workshop:
 * - Left: Icon-first square Equipment grid + Semua|Dipakai|Bebas filter
 * - Center: Floating Equipment pedestal + 2 gold-rimmed round socket holes + compact Reforge card
 * - Right: Laci Batu Roh (stacked square gem grid) with SINGLE contextual action footer (no repeated green buttons!)
 */
export const SocketReforgeStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onSocketGem,
  onUnsocketGem,
  onBatchFuseGems,
  onAutoFuseAllGems,
  onExtractGems,
  onTransmuteGems,
  onToggleSubStatLock,
  onRollReforge,
  onAutoReforge,
  onApplyReforge,
  onGoAscendGem,
  onToast,
}) => {
  const { openStatGuide } = useGame();
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [gemFilter, setGemFilter] = useState<GemFilterState>(() => createGemFilter());
  const [selectedGemKey, setSelectedGemKey] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'bag' | 'extract' | 'transmute'>('bag');
  const [showSealRecipes, setShowSealRecipes] = useState<boolean>(false);
  const [extractFocus, setExtractFocus] = useState<GemKind | 'all'>('all');
  const [extractCurrency, setExtractCurrency] = useState<'gold' | 'abyssCoins'>('gold');
  const [lastExtraction, setLastExtraction] = useState<GemExtractionSummary | null>(null);
  const [transmuteSourceKind, setTransmuteSourceKind] = useState<GemKind>('ruby');
  const [transmuteTier, setTransmuteTier] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [transmuteTargetKind, setTransmuteTargetKind] = useState<GemKind | 'random'>('amethyst');
  const [autoFuseTarget, setAutoFuseTarget] = useState<2 | 3 | 4 | 5>(4);
  const [fuseBanner, setFuseBanner] = useState<{ tone: 'jade' | 'amber' | 'crimson'; text: string } | null>(null);
  const [lastRollBanner, setLastRollBanner] = useState<string | null>(null);
  const [autoPanelOpen, setAutoPanelOpen] = useState<boolean>(true);
  const [targetRoleId, setTargetRoleId] = useState<HeroRoleId>('tank');
  const [targetKeys, setTargetKeys] = useState<SubStat['key'][]>([]);
  const [minGrade, setMinGrade] = useState<AutoReforgeMinGrade>('S');
  const [minMatchCount, setMinMatchCount] = useState<number>(1);
  const [maxRolls, setMaxRolls] = useState<number>(100);
  const [autoResult, setAutoResult] = useState<{ itemId: string; summary: AutoReforgeSummary } | null>(null);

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
  const maxSockets = selected ? getItemMaxSockets(selected.rarity, selected.tier) : 0;
  const socketed = selected?.gems ?? [];
  const sealState = useMemo(() => getItemGemFormationHints(socketed), [socketed]);

  const selectedWeaponClass = selected ? getItemWeaponClass(selected) : undefined;
  const selectedEquipRec = useMemo(
    () => (selected ? getEquipmentRecommendationPure(selected) : null),
    [selected],
  );
  const equippedHero = selected?.equippedBy ? HERO_MAP[selected.equippedBy] : undefined;
  const slotPoolKeys = useMemo(
    () => (selected ? getSubStatKeysForItem(selected.slot, selectedWeaponClass) : []),
    [selected, selectedWeaponClass],
  );

  // Reset Auto-Gacha preset role & recommended target keys cleanly whenever switching to a different equipment item
  const lastAutoItemIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selected || selected.id === lastAutoItemIdRef.current) return;
    lastAutoItemIdRef.current = selected.id;
    const defaultRole: HeroRoleId = equippedHero?.roleId ?? selectedEquipRec?.primaryRoleId ?? 'fighter';
    setTargetRoleId(defaultRole);
    setTargetKeys(getRoleRecommendedSubStatKeys(defaultRole, selected.slot, selectedWeaponClass));
    setAutoResult((prev) => (prev?.itemId === selected.id ? prev : null));
  }, [equippedHero?.roleId, selected, selectedEquipRec?.primaryRoleId, selectedWeaponClass]);

  const roleRecKeys = useMemo(
    () => (selected ? getRoleRecommendedSubStatKeys(targetRoleId, selected.slot, selectedWeaponClass) : []),
    [selected, selectedWeaponClass, targetRoleId],
  );
  const roleRecKeySet = useMemo(() => new Set(roleRecKeys), [roleRecKeys]);
  const activeRoleMeta = ROLE_MAP[targetRoleId] ?? ROLE_MAP.fighter;

  const applyRolePreset = (roleId: HeroRoleId) => {
    if (!selected) return;
    setTargetRoleId(roleId);
    setTargetKeys(getRoleRecommendedSubStatKeys(roleId, selected.slot, selectedWeaponClass));
  };

  const toggleTargetKey = (k: SubStat['key']) => {
    setTargetKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const stackedGems = useMemo(() => filterAndSortGems(state.gems, gemFilter), [gemFilter, state.gems]);

  const activeGem = stackedGems.find((s) => s.key === selectedGemKey) ?? stackedGems[0] ?? null;
  const canSocketActive = !!selected && !!activeGem && maxSockets > 0 && socketed.length < maxSockets;
  const maxFuseForActive = activeGem && activeGem.tier < 5 && activeGem.stars === 0 ? Math.floor(activeGem.count / 3) : 0;
  const canFuseActive = maxFuseForActive >= 1;

  const runBatchFuse = (count: number | 'max') => {
    if (!activeGem) return;
    const res = onBatchFuseGems(activeGem.kind, activeGem.tier, count);
    if (res.attempts === 0) return;
    const gName = GEM_META[res.kind].name;
    if (res.successes > 0) {
      audioEngine.playGong(res.attempts >= 5 ? 'grand' : 'medium');
    } else {
      audioEngine.playShatter();
    }
    const text = `Fuse ${gName} T${res.fromTier}→T${res.nextTier}: ${res.attempts}× coba · ${res.successes} sukses${
      res.broken > 0 ? ` · ${res.broken} pecah` : ''
    }`;
    setFuseBanner({ tone: res.successes > 0 ? (res.broken > 0 ? 'amber' : 'jade') : 'crimson', text });
    onToast(text, res.successes > 0 ? 'jade' : 'crimson');
  };

  const runAutoFuse = () => {
    const res = onAutoFuseAllGems(autoFuseTarget);
    if (res.totalAttempts === 0) {
      onToast(`Tidak ada pasangan batu (< T${autoFuseTarget}) yang cukup untuk Auto-Fuse.`, 'amber');
      return;
    }
    if (res.totalSuccess > 0) audioEngine.playGong('grand');
    else audioEngine.playShatter();
    const tierNotes = [2, 3, 4, 5]
      .filter((t) => (res.gainedByTier[t] ?? 0) > 0)
      .map((t) => `+${res.gainedByTier[t]} T${t}`)
      .join(', ');
    const text = `Auto-Fuse → T${autoFuseTarget}: ${res.totalAttempts}× coba · ${res.totalSuccess} naik · ${res.totalBroken} pecah${
      tierNotes ? ` (${tierNotes})` : ''
    }`;
    setFuseBanner({ tone: res.totalSuccess > 0 ? 'jade' : 'crimson', text });
    onToast(text, res.totalSuccess > 0 ? 'jade' : 'crimson');
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 overflow-hidden md:grid-cols-[200px_1fr_240px] lg:grid-cols-[236px_1fr_280px] min-h-0">
      {/* Left: Square Icon-First Equipment Grid */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-[11px] font-bold text-emerald-200">Equipment</h3>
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
                onSelect={onSelectItemId}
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

      {/* Center: Item Pedestal + Round Socket Holes + Compact Reforge */}
      <section className="obsidian-glass murim-ornate relative flex flex-col justify-between gap-2.5 overflow-y-auto rounded-2xl border border-emerald-500/35 p-3 min-h-0">
        <AmbientParticles variant="altar" />

        {fuseBanner && (
          <button
            type="button"
            onClick={() => setFuseBanner(null)}
            className={`relative z-10 rounded-xl border px-3 py-1.5 text-center text-[11px] font-bold ${
              fuseBanner.tone === 'crimson'
                ? 'shatter-shake border-rose-500 bg-rose-950/90 text-rose-100'
                : fuseBanner.tone === 'amber'
                  ? 'border-amber-400 bg-amber-950/85 text-amber-100'
                  : 'border-emerald-400 bg-emerald-950/85 text-emerald-100'
            }`}
          >
            {fuseBanner.text}
          </button>
        )}

        {selected ? (
          <>
            {/* Equipment Stage & Pedestal */}
            <div className="relative z-10 flex flex-col items-center gap-2 pt-1">
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-center">
                <h2 className="font-display text-sm lg:text-base font-bold text-[#f2ece1]">
                  {selected.name} {selected.enhanceLevel > 0 ? `+${selected.enhanceLevel}` : ''}
                </h2>
                <OwnershipBadge item={selected} compact />
              </div>
              <div className="text-[10px] text-zinc-400">
                <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>
                {' · '}{SLOT_LABELS[selected.slot]} · CP{' '}
                <strong className="text-amber-300">{getItemPowerScore(selected).toLocaleString('id-ID')}</strong>
              </div>
              {selectedEquipRec && (
                <div className="rounded-full border border-sky-500/35 bg-sky-950/30 px-2.5 py-0.5 text-[9.5px] font-semibold text-sky-200 text-center">
                  {selectedEquipRec.isExclusiveWeapon ? 'Khusus: ' : 'Cocok: '}
                  <span style={{ color: selectedEquipRec.primaryRoleColor }} className="font-bold">
                    {selectedEquipRec.shortLabel}
                  </span>
                </div>
              )}

              {/* Pedestal with softly rotating rune ring */}
              <div className="relative my-1 flex h-28 w-28 lg:h-32 lg:w-32 items-center justify-center">
                <div
                  className="rune-spin pointer-events-none absolute inset-0 rounded-full border border-dashed opacity-55"
                  style={{ borderColor: RARITY_META[selected.rarity].color }}
                />
                <div
                  className="rune-spin-reverse pointer-events-none absolute inset-2 rounded-full border opacity-30"
                  style={{ borderColor: '#fbbf24' }}
                />
                <div className={`rpg-slot relative flex h-20 w-20 lg:h-24 lg:w-24 items-center justify-center rounded-2xl border-2 p-2 ${RARITY_META[selected.rarity].border}`}>
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]" />
                </div>
              </div>

              {/* Up to 3 Gold-Rimmed Round Socket Holes (T1–T2: 1, T3: 2, T4–T5: 3 -> Stone Seal Formations!) */}
              <div className="flex items-center justify-center gap-3.5 sm:gap-5">
                {maxSockets > 0 ? (
                  Array.from({ length: maxSockets }, (_, idx) => {
                    const g = socketed[idx];
                    if (g) {
                      const meta = GEM_META[g.kind];
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onUnsocketGem(selected.id, g.id);
                            onToast(`${meta.name} T${g.tier} dilepas.`, 'amber');
                          }}
                          title={`Lepas ${meta.name} T${g.tier} (${getGemStatLabel(g.kind, g.tier, g.stars ?? 0)})`}
                          className="rpg-slot group relative flex h-13 w-13 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border-2 border-amber-400/90 transition-transform hover:scale-105"
                          style={{ boxShadow: `0 0 14px ${meta.color}55, inset 0 2px 8px rgba(0,0,0,0.9)` }}
                        >
                          <img src={meta.icon} alt={meta.name} className="h-8 w-8 sm:h-9 sm:w-9 object-contain" />
                          <span className="absolute -bottom-1 rounded bg-black/95 px-1 text-[8px] font-bold text-amber-200 border border-amber-500/50">
                            T{g.tier}{(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}
                          </span>
                          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-bold text-white opacity-90 group-hover:opacity-100">
                            ×
                          </span>
                        </button>
                      );
                    }
                    return (
                      <div
                        key={`empty_${idx}`}
                        className="rpg-slot flex h-13 w-13 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border-2 border-dashed border-amber-400/55 text-center text-[8px] font-bold text-amber-300/70"
                      >
                        <Gem className="h-4 w-4 opacity-50" />
                        <span>Slot {idx + 1}</span>
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-700 bg-black/45 px-3 py-1.5 text-[10px] text-zinc-400">
                    Pilih item Epic+ untuk membuka lubang Socket (T4–T5 membuka 3 slot Formasi Segel!).
                  </div>
                )}
              </div>

              {/* Live 1/3 -> 2/3 -> 3/3 Stone Seal Formation Preview + Compact 12-Recipe Drawer */}
              {maxSockets >= 3 && (
                <div className="w-full max-w-md space-y-1">
                  {sealState.active ? (
                    <div
                      className="rounded-xl border px-2.5 py-1.5 text-center text-[10px]"
                      style={{
                        borderColor: `${sealState.active.color}aa`,
                        backgroundColor: `${sealState.active.color}1e`,
                      }}
                    >
                      <div className="font-display text-[11px] font-black" style={{ color: sealState.active.color }}>
                        ✦ FORMASI AKTIF: {sealState.active.name} ({sealState.active.recipeLabel})
                      </div>
                      <div className="text-[9.5px] font-semibold text-zinc-100">{sealState.active.effectLabel}</div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-800 bg-black/55 px-2.5 py-1.5 text-[9.5px] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-purple-200">
                          ✦ Formasi Segel Batu ({socketed.length}/3)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowSealRecipes((v) => !v)}
                          className="text-[9px] font-bold text-amber-300 hover:underline"
                        >
                          {showSealRecipes ? 'Tutup Resep' : 'Lihat 12 Resep ▾'}
                        </button>
                      </div>
                      {sealState.candidates.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {sealState.candidates.slice(0, 3).map((c) => (
                            <span
                              key={c.formation.id}
                              title={c.formation.effectLabel}
                              className="rounded-md border border-zinc-700/80 bg-zinc-950/90 px-1.5 py-0.5 text-[8.5px] text-zinc-200"
                            >
                              <strong style={{ color: c.formation.color }}>{c.formation.name}</strong>: butuh{' '}
                              {c.missingKinds.map((mk) => GEM_META[mk].name).join(' + ')}
                            </span>
                          ))}
                        </div>
                      ) : socketed.length === 3 ? (
                        <div className="text-[9px] text-zinc-400">
                          Kombinasi 3 batu belum membentuk Formasi Segel — lihat 12 resep untuk menyusun sinergi!
                        </div>
                      ) : (
                        <div className="text-[9px] text-zinc-400">
                          Pasang 3 batu sesuai resep (3 warna sama atau hibrida) untuk membuka bonus tempur!
                        </div>
                      )}
                    </div>
                  )}

                  {showSealRecipes && (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-purple-500/35 bg-black/80 p-2 grid grid-cols-1 gap-1 sm:grid-cols-2 text-[8.5px]">
                      {GEM_FORMATIONS.map((fm) => (
                        <div key={fm.id} className="rounded border border-zinc-800 bg-zinc-950/80 px-1.5 py-1">
                          <div className="flex items-center justify-between gap-1 font-bold">
                            <span style={{ color: fm.color }}>✦ {fm.name}</span>
                            <span className="text-zinc-400">{fm.recipeLabel}</span>
                          </div>
                          <div className="text-zinc-300 leading-tight">{fm.effectLabel}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {maxSockets > 0 && (
                <p className="text-[9px] text-zinc-400">
                  Ketuk batu terpasang untuk melepas · Pilih batu di Laci kanan untuk memasang
                </p>
              )}
            </div>

            {/* Gacha Stat & Potensi Equipment (B–SSS + Line Locking + 1× / 10× Auto-Stop) */}
            {(() => {
              const lines = selected.subStats ?? [];
              const lockedCount = lines.filter((l) => l.locked).length;
              const maxLocks = Math.max(0, lines.length - 1);
              const unlockedCount = Math.max(0, lines.length - lockedCount);
              const cost = getGachaReforgeCost(lockedCount);
              const activeAutoSummary = autoResult?.itemId === selected.id ? autoResult.summary : null;
              const matchedIndexSet = new Set(activeAutoSummary?.matchedLineIndices ?? []);
              const effectiveMinMatch = Math.max(1, Math.min(Math.max(1, unlockedCount), minMatchCount));

              const formatCostSpent = (s: AutoReforgeSummary) => {
                const parts: string[] = [];
                if (s.totalEssence > 0) parts.push(`${s.totalEssence.toLocaleString('id-ID')} Essence`);
                if (s.totalEnhanceStones > 0) parts.push(`${s.totalEnhanceStones.toLocaleString('id-ID')} Batu+`);
                if (s.totalGold > 0) parts.push(`${s.totalGold.toLocaleString('id-ID')}g`);
                return parts.join(' + ') || '0';
              };

              const runGacha = (count: 1 | 10) => {
                setAutoResult(null);
                const res = onRollReforge(selected.id, count);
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
                      ? `${res.rollsUsed}× roll selesai — hasil terbaik ditampilkan!`
                      : 'Kandidat potensi baru siap dibandingkan!',
                  );
                }
              };

              const runAutoTargetGacha = () => {
                setLastRollBanner(null);
                const res = onAutoReforge(selected.id, {
                  targetKeys,
                  minGrade,
                  minMatchCount: effectiveMinMatch,
                  maxRolls,
                });
                if (!res.ok) {
                  onToast(res.error, 'crimson');
                  return;
                }
                setAutoResult({ itemId: selected.id, summary: res.summary });
                const spent = formatCostSpent(res.summary);
                if (res.summary.matched) {
                  audioEngine.playGong('grand');
                  onToast(`Target cocok di Roll ke-${res.summary.rollsUsed}! Terpakai ${spent}.`, 'jade');
                } else {
                  audioEngine.playAnvilClang(1);
                  const reasonLabel =
                    res.summary.stopReason === 'insufficient_resources'
                      ? 'Resource habis'
                      : `Batas ${res.summary.rollsUsed} roll tercapai`;
                  onToast(`${reasonLabel} (${spent}) — roll terakhir disimpan.`, 'amber');
                }
              };

              return (
                <div className="relative z-10 rounded-xl border border-amber-500/35 bg-black/60 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-[11px] font-bold text-amber-200 flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-amber-400" />
                        Gacha Stat &amp; Potensi Equipment ({lines.length} Baris)
                      </h4>
                      <p className="text-[9px] text-zinc-400">
                        Biaya/roll ({cost.mult}×):{' '}
                        <strong className="text-emerald-300">{cost.essenceCost} Essence</strong>{' '}
                        (milik {state.consumables.reforgeCrystal ?? 0}) · Alt:{' '}
                        <strong className="text-amber-200">{cost.stoneCost} Batu+ &amp; {cost.goldCost}g</strong>
                        {lockedCount > 0 && <span className="ml-1 text-amber-300">· {lockedCount}/{maxLocks} dikunci</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openStatGuide('crit')}
                        title="Buka Panduan Stat, Sub-Stat SSS & Build 6 Role"
                        className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/45 px-2 text-[10px] font-bold text-sky-200 hover:border-sky-300"
                      >
                        <BookOpen className="h-3 w-3" /> Panduan Stat
                      </button>
                      <button
                        type="button"
                        onClick={() => runGacha(1)}
                        className="btn-murim-obsidian inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold text-amber-200"
                      >
                        <RefreshCw className="h-3 w-3" /> Gacha 1×
                      </button>
                      <button
                        type="button"
                        onClick={() => runGacha(10)}
                        title="Jalankan hingga 10 roll; berhenti otomatis jika muncul grade SS atau SSS baru!"
                        className="btn-murim-gold inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
                      >
                        <Zap className="h-3 w-3" /> Gacha Cepat 10×
                      </button>
                    </div>
                  </div>

                  {lastRollBanner && selected.pendingReforge && (
                    <div className="rounded-lg border border-amber-400/50 bg-amber-950/40 px-2.5 py-1 text-[10px] font-bold text-amber-200">
                      {lastRollBanner}
                    </div>
                  )}

                  {activeAutoSummary && !selected.pendingReforge && (
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold flex items-center justify-between gap-2 ${
                        activeAutoSummary.matched
                          ? 'border-emerald-400/75 bg-emerald-950/45 text-emerald-100'
                          : 'border-amber-400/60 bg-amber-950/40 text-amber-100'
                      }`}
                    >
                      <span>
                        {activeAutoSummary.matched
                          ? `Berhasil di Roll ke-${activeAutoSummary.rollsUsed}! Terpakai ${formatCostSpent(activeAutoSummary)} • Silakan kunci baris yang disorot.`
                          : activeAutoSummary.stopReason === 'insufficient_resources'
                            ? `Berhenti di Roll ke-${activeAutoSummary.rollsUsed} (resource habis · terpakai ${formatCostSpent(activeAutoSummary)}). Roll terakhir disimpan.`
                            : `Selesai ${activeAutoSummary.rollsUsed}× roll belum cocok (terpakai ${formatCostSpent(activeAutoSummary)}). Roll terakhir disimpan.`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAutoResult(null)}
                        className="shrink-0 text-zinc-400 hover:text-white"
                        title="Tutup banner"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {selected.pendingReforge ? (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[10px]">
                        <div className="rounded-lg border border-zinc-800 bg-black/65 p-2 space-y-1">
                          <div className="text-[9px] font-bold uppercase text-zinc-400">Stat Lama</div>
                          {lines.map((s, i) => {
                            const g = inferSubStatGrade(s, selected.tier);
                            const meta = SUBSTAT_GRADE_META[g];
                            return (
                              <div key={i} className="flex items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 min-w-0">
                                  <span className={`inline-flex min-w-[24px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                    {meta.label}
                                  </span>
                                  <span className="truncate text-zinc-300">{s.label}</span>
                                  {s.locked && <Lock className="h-2.5 w-2.5 text-amber-400 shrink-0" />}
                                </span>
                                <strong className="text-zinc-200 shrink-0">+{s.value}{s.suffix}</strong>
                              </div>
                            );
                          })}
                        </div>

                        <div className="rounded-lg border border-emerald-400/60 bg-emerald-950/35 p-2 space-y-1">
                          <div className="text-[9px] font-bold uppercase text-emerald-300">Hasil Gacha Baru</div>
                          {selected.pendingReforge.map((s, i) => {
                            const g = inferSubStatGrade(s, selected.tier);
                            const meta = SUBSTAT_GRADE_META[g];
                            return (
                              <div key={i} className="flex items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 min-w-0">
                                  <span className={`inline-flex min-w-[24px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                    {meta.label}
                                  </span>
                                  <span className="truncate font-semibold text-emerald-100">{s.label}</span>
                                  {s.locked && <Lock className="h-2.5 w-2.5 text-amber-400 shrink-0" />}
                                </span>
                                <strong className="text-emerald-200 shrink-0">+{s.value}{s.suffix}</strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyReforge(selected.id, false);
                            setLastRollBanner(null);
                          }}
                          className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                        >
                          <X className="h-3 w-3" /> Pertahankan Lama
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyReforge(selected.id, true);
                            setLastRollBanner(null);
                            onToast('Hasil Gacha baru diterapkan!', 'jade');
                          }}
                          className="btn-murim-jade inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                        >
                          <Check className="h-3 w-3" /> Pakai Hasil Baru
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {lines.length > 0 ? (
                        lines.map((s, i) => {
                          const g = inferSubStatGrade(s, selected.tier);
                          const meta = SUBSTAT_GRADE_META[g];
                          const disableLock = !s.locked && lockedCount >= maxLocks;
                          const isMatched = matchedIndexSet.has(i);
                          const isRoleIdeal = roleRecKeySet.has(s.key);
                          return (
                            <div
                              key={i}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-[10px] transition-colors ${
                                isMatched
                                  ? 'border-emerald-400 bg-emerald-950/45'
                                  : s.locked
                                    ? 'border-amber-400/60 bg-amber-950/30'
                                    : 'border-zinc-800 bg-black/60'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className={`inline-flex min-w-[26px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                  {meta.label}
                                </span>
                                <span className="truncate font-semibold text-zinc-200">{s.label}</span>
                                <strong style={{ color: meta.color }}>+{s.value}{s.suffix}</strong>
                                {isMatched && (
                                  <span className="rounded border border-emerald-400/80 bg-emerald-500/25 px-1 py-0.2 text-[7.5px] font-black text-emerald-200">
                                    TARGET ✓
                                  </span>
                                )}
                                {isRoleIdeal && (
                                  <span
                                    className="rounded border px-1 py-0.2 text-[7.5px] font-bold"
                                    style={{
                                      borderColor: `${activeRoleMeta.color}66`,
                                      backgroundColor: `${activeRoleMeta.color}1a`,
                                      color: activeRoleMeta.color,
                                    }}
                                  >
                                    ★ Cocok {activeRoleMeta.name}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={disableLock}
                                onClick={() => onToggleSubStatLock(selected.id, i)}
                                title={
                                  s.locked
                                    ? 'Buka kunci baris ini'
                                    : disableLock
                                      ? 'Minimal 1 baris harus terbuka untuk di-roll'
                                      : 'Kunci baris ini agar tidak berubah saat Gacha'
                                }
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-all disabled:opacity-30 ${
                                  s.locked
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-300'
                                    : isMatched
                                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40'
                                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-amber-400/60 hover:text-amber-200'
                                }`}
                              >
                                {s.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              </button>
                            </div>
                          );
                        })
                      ) : (
                        <span className="text-[10px] text-zinc-500">Belum ada sub-stat.</span>
                      )}

                      {/* Compact Collapsible Auto-Gacha Beruntun (Target Stop) */}
                      <div className="mt-1.5 rounded-xl border border-emerald-500/35 bg-black/55 p-2 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setAutoPanelOpen((v) => !v)}
                          className="flex w-full items-center justify-between gap-2 text-left"
                        >
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-200">
                            <Crosshair className="h-3.5 w-3.5 text-emerald-400" />
                            Auto-Gacha Beruntun (Target Stop)
                            <span className="rounded bg-emerald-950/80 px-1.5 py-0.2 text-[8.5px] text-emerald-300 border border-emerald-500/35">
                              {targetKeys.length} stat · {minGrade}+ · maks {maxRolls}×
                            </span>
                          </span>
                          {autoPanelOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                          )}
                        </button>

                        {autoPanelOpen && (
                          <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
                            {/* Role/Hero Quick Preset Bar */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {equippedHero && (
                                <button
                                  type="button"
                                  onClick={() => applyRolePreset(equippedHero.roleId)}
                                  className="inline-flex min-h-[24px] items-center gap-1 rounded-md border border-amber-400/70 bg-amber-500/20 px-2 text-[9px] font-bold text-amber-200 hover:bg-amber-500/30"
                                >
                                  <Sparkles className="h-2.5 w-2.5" />
                                  Preset {equippedHero.name} ({ROLE_MAP[equippedHero.roleId].name})
                                </button>
                              )}
                              <select
                                aria-label="Pilih Role Preset Auto-Gacha"
                                value={targetRoleId}
                                onChange={(e) => setTargetRoleId(e.target.value as HeroRoleId)}
                                className="min-h-[24px] rounded-md border border-zinc-700 bg-zinc-950 px-1.5 text-[9px] font-semibold text-zinc-200 outline-none"
                              >
                                {ROLES.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    Role: {r.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => applyRolePreset(targetRoleId)}
                                className="inline-flex min-h-[24px] items-center rounded-md border border-sky-400/60 bg-sky-950/50 px-2 text-[9px] font-bold text-sky-200 hover:bg-sky-900/60"
                              >
                                Isi Rekomendasi
                              </button>
                              <button
                                type="button"
                                onClick={() => setTargetKeys([])}
                                className="ml-auto text-[8.5px] text-zinc-400 hover:text-zinc-200"
                              >
                                Bersihkan
                              </button>
                            </div>

                            {/* Multi-select Target Stat Pills */}
                            <div className="flex flex-wrap gap-1">
                              {slotPoolKeys.map((k) => {
                                const active = targetKeys.includes(k);
                                const isStar = roleRecKeySet.has(k);
                                const lbl = SUBSTAT_POOL_MAP[k]?.label ?? k;
                                return (
                                  <button
                                    key={k}
                                    type="button"
                                    onClick={() => toggleTargetKey(k)}
                                    className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                                      active
                                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                                        : 'border-zinc-800 bg-black/60 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                                    }`}
                                  >
                                    {isStar && <span className="text-amber-300">★</span>}
                                    <span>{lbl}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* 1-Row Stop Controls: Grade Min + Cocok Min + Maks Roll */}
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-[9px]">
                              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/60 px-1.5 py-1">
                                <span className="text-zinc-400 shrink-0">Grade:</span>
                                <div className="flex flex-1 gap-0.5">
                                  {(['A', 'S', 'SS', 'SSS'] as const).map((gr) => (
                                    <button
                                      key={gr}
                                      type="button"
                                      onClick={() => setMinGrade(gr)}
                                      className={`flex-1 rounded py-0.5 text-[8.5px] font-black ${
                                        minGrade === gr
                                          ? 'bg-amber-500/30 text-amber-200 border border-amber-400/70'
                                          : 'text-zinc-400 hover:text-zinc-200'
                                      }`}
                                    >
                                      {gr}{gr !== 'SSS' ? '+' : ''}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/60 px-1.5 py-1">
                                <span className="text-zinc-400 shrink-0">Cocok:</span>
                                <div className="flex flex-1 gap-0.5">
                                  {([1, 2] as const).map((cnt) => (
                                    <button
                                      key={cnt}
                                      type="button"
                                      disabled={cnt > unlockedCount}
                                      onClick={() => setMinMatchCount(cnt)}
                                      className={`flex-1 rounded py-0.5 text-[8.5px] font-bold disabled:opacity-30 ${
                                        effectiveMinMatch === cnt
                                          ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/70'
                                          : 'text-zinc-400 hover:text-zinc-200'
                                      }`}
                                    >
                                      {cnt} Baris
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/60 px-1.5 py-1">
                                <span className="text-zinc-400 shrink-0">Maks:</span>
                                <div className="flex flex-1 gap-0.5">
                                  {([50, 100, 250, 500] as const).map((lim) => (
                                    <button
                                      key={lim}
                                      type="button"
                                      onClick={() => setMaxRolls(lim)}
                                      className={`flex-1 rounded py-0.5 text-[8.5px] font-bold ${
                                        maxRolls === lim
                                          ? 'bg-sky-500/30 text-sky-200 border border-sky-400/70'
                                          : 'text-zinc-400 hover:text-zinc-200'
                                      }`}
                                    >
                                      {lim}×
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={targetKeys.length === 0 || unlockedCount <= 0}
                              onClick={runAutoTargetGacha}
                              className="btn-murim-jade inline-flex min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg text-[10px] font-bold disabled:opacity-35"
                            >
                              <Crosshair className="h-3.5 w-3.5" />
                              Gacha Beruntun (Stop saat Dapat)
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="pt-0.5 text-[8px] text-zinc-500 flex items-center justify-between">
                        <span>Peluang: B 42% · A 30% · S 17% · SS 8.5% · SSS 2.5%</span>
                        <span>10× auto-stop di SS/SSS</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih equipment di kiri.</div>
        )}
      </section>

      {/* Right: Laci Batu Roh (Tas 6 Warna | Ekstraksi 1x/10x | Transmutasi 3->1) */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2.5 min-h-0">
        {/* 3-Tab Micro-Switcher */}
        <div className="grid grid-cols-3 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setDrawerTab('bag')}
            className={`min-h-[26px] rounded-lg border text-[9px] font-bold ${
              drawerTab === 'bag'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Tas ({state.gems.length})
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('extract')}
            className={`min-h-[26px] rounded-lg border text-[9px] font-bold ${
              drawerTab === 'extract'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Ekstraksi
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('transmute')}
            className={`min-h-[26px] rounded-lg border text-[9px] font-bold ${
              drawerTab === 'transmute'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Transmutasi
          </button>
        </div>

        {drawerTab === 'extract' && (
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5 min-h-0 text-[10px]">
            <div className="rounded-xl border border-amber-500/35 bg-black/55 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[11px] font-bold text-amber-200">Ekstraksi Batu Roh</span>
                <span className="text-[8.5px] text-zinc-400">6 Warna · T1–T5</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setExtractCurrency('gold')}
                  className={`min-h-[26px] rounded-md border text-[9px] font-bold ${
                    extractCurrency === 'gold'
                      ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Gold (T1–T5 · 10× T3+)
                </button>
                <button
                  type="button"
                  onClick={() => setExtractCurrency('abyssCoins')}
                  className={`min-h-[26px] rounded-md border text-[9px] font-bold ${
                    extractCurrency === 'abyssCoins'
                      ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Koin Abyss (T2–T5 · 10× T4+)
                </button>
              </div>
              <div className="text-[9px] text-zinc-300">
                Saldo:{' '}
                <strong className="text-amber-300">
                  {extractCurrency === 'gold'
                    ? `${state.gold.toLocaleString('id-ID')}g`
                    : `${(state.abyssCoins ?? 0).toLocaleString('id-ID')} Koin Abyss`}
                </strong>
              </div>

              <div className="space-y-1">
                <div className="text-[8.5px] font-bold text-zinc-400">Focus Rate-Up (50% peluang warna terpilih):</div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setExtractFocus('all')}
                    className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                      extractFocus === 'all'
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-black/60 text-zinc-400'
                    }`}
                  >
                    Semua (Acak)
                  </button>
                  {GEM_KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setExtractFocus(k)}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                        extractFocus === k
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-zinc-800 bg-black/60 text-zinc-400'
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: GEM_META[k].color }} />
                      {GEM_META[k].name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const res = onExtractGems?.(1, extractFocus, extractCurrency);
                    if (res && res.ok) {
                      setLastExtraction(res.summary);
                      const g = res.summary.gemsGained[0];
                      onToast(`Ekstraksi 1×: ${GEM_META[g.kind].name} T${g.tier}!`, 'jade');
                    }
                  }}
                  className="btn-murim-obsidian min-h-[36px] rounded-lg px-2 text-[9.5px] font-bold text-amber-200"
                >
                  Ekstrak 1× ({getGemExtractionCost(1, extractCurrency).toLocaleString('id-ID')}
                  {extractCurrency === 'gold' ? 'g' : ' KA'})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = onExtractGems?.(10, extractFocus, extractCurrency);
                    if (res && res.ok) {
                      setLastExtraction(res.summary);
                      onToast(`Ekstraksi 10× selesai! Tertinggi T${res.summary.highestTier}!`, 'jade');
                    }
                  }}
                  className="btn-murim-gold min-h-[36px] rounded-lg px-2 text-[9.5px] font-bold text-black"
                >
                  Ekstrak 10× ({getGemExtractionCost(10, extractCurrency).toLocaleString('id-ID')}
                  {extractCurrency === 'gold' ? 'g' : ' KA'})
                </button>
              </div>
            </div>

            {lastExtraction && (
              <div className="rounded-xl border border-emerald-500/40 bg-black/60 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[9.5px] font-bold text-emerald-200">
                  <span>Hasil Ekstraksi ({lastExtraction.count}×)</span>
                  <span className="text-amber-300">Tertinggi T{lastExtraction.highestTier}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {lastExtraction.gemsGained.map((g) => (
                    <div
                      key={g.id}
                      title={`${GEM_META[g.kind].name} T${g.tier} · ${getGemStatLabel(g.kind, g.tier, 0)}`}
                      className={`rpg-slot relative flex aspect-square flex-col items-center justify-center rounded-lg border p-0.5 ${GEM_TIER_BORDER[g.tier] ?? 'border-zinc-700'}`}
                    >
                      <span className="absolute left-0.5 top-0 text-[7px] font-black text-amber-200">T{g.tier}</span>
                      <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-7 w-7 object-contain" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {drawerTab === 'transmute' && (() => {
          const availSource = state.gems.filter(
            (g) => g.kind === transmuteSourceKind && g.tier === transmuteTier && (g.stars ?? 0) === 0,
          ).length;
          const maxTransmute = Math.floor(availSource / 3);
          const goldCost1 = getGemTransmuteGoldCost(transmuteTier, 1);
          return (
            <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5 min-h-0 text-[10px]">
              <div className="rounded-xl border border-purple-500/35 bg-black/55 p-2 space-y-2">
                <div>
                  <div className="font-display text-[11px] font-bold text-purple-200">Transmutasi Batu (3 → 1)</div>
                  <p className="text-[8.5px] text-zinc-400">
                    Lebur 3 batu ★0 Tier sama menjadi 1 batu warna pilihan (atau acak non-sama) pada Tier yang sama!
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-[8.5px] font-bold text-zinc-400">1. Tier Batu:</div>
                  <div className="grid grid-cols-5 gap-1">
                    {([1, 2, 3, 4, 5] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTransmuteTier(t)}
                        className={`min-h-[24px] rounded border text-[9px] font-bold ${
                          transmuteTier === t
                            ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                            : 'border-zinc-800 bg-black/50 text-zinc-400'
                        }`}
                      >
                        T{t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[8.5px] font-bold text-zinc-400">
                    2. Batu Sumber (milik {availSource}× T{transmuteTier} ★0):
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {GEM_KINDS.map((k) => {
                      const cnt = state.gems.filter((g) => g.kind === k && g.tier === transmuteTier && (g.stars ?? 0) === 0).length;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setTransmuteSourceKind(k);
                            if (transmuteTargetKind === k) {
                              setTransmuteTargetKind(GEM_KINDS.find((x) => x !== k) ?? 'random');
                            }
                          }}
                          className={`inline-flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 text-[8.5px] font-bold ${
                            transmuteSourceKind === k
                              ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                              : 'border-zinc-800 bg-black/60 text-zinc-400'
                          }`}
                        >
                          <span className="truncate" style={{ color: GEM_META[k].color }}>{GEM_META[k].name}</span>
                          <span className="text-zinc-300">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[8.5px] font-bold text-zinc-400">3. Warna Tujuan (T{transmuteTier}):</div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setTransmuteTargetKind('random')}
                      className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                        transmuteTargetKind === 'random'
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-800 bg-black/60 text-zinc-400'
                      }`}
                    >
                      Acak Lain
                    </button>
                    {GEM_KINDS.filter((k) => k !== transmuteSourceKind).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setTransmuteTargetKind(k)}
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                          transmuteTargetKind === k
                            ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                            : 'border-zinc-800 bg-black/60 text-zinc-400'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: GEM_META[k].color }} />
                        {GEM_META[k].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={maxTransmute < 1 || state.gold < goldCost1}
                    onClick={() => {
                      const res = onTransmuteGems?.(transmuteTier, transmuteSourceKind, transmuteTargetKind, 1);
                      if (res && res.ok) {
                        const out = res.summary.gemsCreated[0];
                        onToast(`Transmutasi berhasil: +1 ${GEM_META[out.kind].name} T${out.tier}!`, 'jade');
                      }
                    }}
                    className="btn-murim-jade min-h-[34px] rounded-lg px-2 text-[9.5px] font-bold text-black disabled:opacity-35"
                  >
                    Ubah 1× ({goldCost1.toLocaleString('id-ID')}g)
                  </button>
                  <button
                    type="button"
                    disabled={maxTransmute < 1 || state.gold < goldCost1}
                    onClick={() => {
                      const affordable = Math.min(maxTransmute, Math.floor(state.gold / Math.max(1, goldCost1)));
                      if (affordable < 1) return;
                      const res = onTransmuteGems?.(transmuteTier, transmuteSourceKind, transmuteTargetKind, affordable);
                      if (res && res.ok) {
                        onToast(`Transmutasi ${res.summary.gemsCreated.length}× T${res.summary.tier} selesai!`, 'jade');
                      }
                    }}
                    className="btn-murim-gold min-h-[34px] rounded-lg px-2 text-[9.5px] font-bold text-black disabled:opacity-35"
                  >
                    Max ({maxTransmute}×)
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {drawerTab === 'bag' && (
          <>
        <div className="space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 font-display text-[11px] font-bold text-emerald-200">
              <Gem className="h-3.5 w-3.5" /> Laci Batu ({state.gems.length})
            </span>
            <button
              type="button"
              onClick={runAutoFuse}
              title={`Gabungkan otomatis semua batu T1 berjenjang hingga T${autoFuseTarget}`}
              className="btn-murim-jade inline-flex min-h-[24px] items-center gap-1 rounded-md px-2 text-[9px] font-bold"
            >
              <Sparkles className="h-2.5 w-2.5" />
              Auto-Fuse → T{autoFuseTarget}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {([2, 3, 4, 5] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAutoFuseTarget(t)}
                className={`min-h-[22px] rounded-md border text-[8px] font-bold transition-all ${
                  autoFuseTarget === t
                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-emerald-500/40'
                }`}
              >
                ke T{t}{t === 2 ? ' ✓' : ''}
              </button>
            ))}
          </div>

          <GemFilterBar compact value={gemFilter} onChange={setGemFilter} />
        </div>

        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {stackedGems.map((stack) => {
              const meta = GEM_META[stack.kind];
              const isSel = activeGem?.key === stack.key;
              return (
                <button
                  key={stack.key}
                  type="button"
                  title={`${meta.name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} · ${getGemStatLabel(stack.kind, stack.tier, stack.stars)} (×${stack.count})`}
                  onClick={() => setSelectedGemKey(stack.key)}
                  className={`rpg-slot relative flex aspect-square w-full flex-col items-center justify-center rounded-xl border p-1 transition-colors ${GEM_TIER_BORDER[stack.tier] ?? 'border-zinc-700'} ${
                    isSel ? 'ring-2 ring-amber-400 border-amber-300 z-10' : 'hover:border-amber-400/75'
                  }`}
                >
                  <span className="pointer-events-none absolute left-1 top-0.5 text-[8px] font-black text-amber-200">
                    T{stack.tier}
                  </span>
                  {stack.stars > 0 && (
                    <span className="pointer-events-none absolute right-1 top-0.5 text-[8px] font-black text-rose-300">
                      ★{stack.stars}
                    </span>
                  )}
                  <img src={meta.icon} alt={meta.name} className="h-[68%] w-[68%] object-contain" />
                  <span className="pointer-events-none absolute bottom-0.5 right-1 rounded bg-black/85 px-1 text-[8px] font-bold text-zinc-100">
                    ×{stack.count}
                  </span>
                </button>
              );
            })}
            {stackedGems.length === 0 && (
              <div className="col-span-full py-8 text-center text-[10px] text-zinc-500">Tidak ada Batu Roh cocok.</div>
            )}
          </div>
        </div>

        {/* Single Contextual Action Bar for the Selected Gem */}
        {activeGem && (
          <div className="rounded-xl border border-zinc-800 bg-black/65 p-2 space-y-1.5 shrink-0">
            <div className="flex items-center gap-2">
              <img src={GEM_META[activeGem.kind].icon} alt={activeGem.kind} className="h-8 w-8 shrink-0 object-contain" />
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[11px] font-bold" style={{ color: GEM_META[activeGem.kind].color }}>
                  {GEM_META[activeGem.kind].name} T{activeGem.tier}
                  {activeGem.stars > 0 ? ` ★${activeGem.stars}` : ''} <span className="text-zinc-400">×{activeGem.count}</span>
                </div>
                <div className="truncate text-[9px] text-zinc-300">
                  {getGemStatLabel(activeGem.kind, activeGem.tier, activeGem.stars)}
                </div>
                <div className="truncate text-[8.5px] text-sky-300 font-semibold">
                  Cocok: {getGemRecommendationPure(activeGem.kind).shortLabel}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                disabled={!canSocketActive}
                onClick={() => {
                  if (!selected || !activeGem) return;
                  audioEngine.playAnvilClang(2);
                  onSocketGem(selected.id, activeGem.sampleId);
                  onToast(`${GEM_META[activeGem.kind].name} T${activeGem.tier} dipasang!`, 'jade');
                }}
                className="btn-murim-jade min-h-[34px] w-full rounded-lg text-[10px] font-bold disabled:opacity-35"
              >
                {maxSockets === 0 ? 'Item Tanpa Socket' : socketed.length >= maxSockets ? 'Socket Penuh' : 'Pasang ke Slot'}
              </button>

              {canFuseActive && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[8px] text-zinc-400">
                    <span>
                      Fuse → <strong className="text-amber-300">T{activeGem.tier + 1}</strong> ({getGemFuseSuccessRate(activeGem.tier)}%)
                    </span>
                    <span className={activeGem.tier === 1 ? 'text-emerald-300' : 'text-rose-300'}>
                      {activeGem.tier === 1 ? '100% Aman' : 'Risiko Pecah'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => runBatchFuse(1)}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold ${
                        activeGem.tier === 1
                          ? 'btn-murim-gold'
                          : 'border border-rose-500/60 bg-rose-950/75 text-rose-100 hover:bg-rose-900'
                      }`}
                    >
                      Fuse 1×
                    </button>
                    <button
                      type="button"
                      disabled={maxFuseForActive < 2}
                      onClick={() => runBatchFuse(10)}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold disabled:opacity-35 ${
                        activeGem.tier === 1
                          ? 'btn-murim-obsidian text-amber-200'
                          : 'border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900'
                      }`}
                    >
                      Fuse 10×
                    </button>
                    <button
                      type="button"
                      onClick={() => runBatchFuse('max')}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold ${
                        activeGem.tier === 1
                          ? 'btn-murim-jade'
                          : 'border border-amber-400/70 bg-rose-950/90 text-amber-200 hover:bg-rose-900'
                      }`}
                    >
                      Max ({maxFuseForActive}×)
                    </button>
                  </div>
                </div>
              )}

              {activeGem.tier === 5 && (
                <button
                  type="button"
                  onClick={() => onGoAscendGem(activeGem.sampleId)}
                  className="btn-murim-crimson inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                >
                  <Star className="h-3 w-3 fill-current" /> Ascend Batu T5
                </button>
              )}
            </div>
          </div>
        )}
          </>
        )}
      </aside>
    </div>
  );
};
