import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, Gem, Info, Sparkles, Star, Trash2, Wand2 } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_FORMATIONS,
  GEM_KINDS,
  GEM_META,
  HERO_MAP,
  RARITY_META,
  SLOT_LABELS,
  buildEquipmentCpMap,
  createEquipmentFilter,
  createGemFilter,
  filterAndSortEquipment,
  filterAndSortGems,
  getEquipmentRecommendationPure,
  getGemStatLabel,
  getGemTransmuteGoldCost,
  getHeroBuildProfile,
  getItemGemFormationHints,
  getItemMaxSockets,
  getItemPowerScore,
  groupEquipmentDisplayEntries,
  previewGemFormationEquipPure,
  type EquipmentFilterState,
  type GemFilterState,
} from '../../core/engine';
import type {
  AutoFuseGemsSummary,
  BatchFuseGemResult,
  CraftedItem,
  GameState,
  GemExtractionSummary,
  GemFormationId,
  GemKind,
  GemTransmuteSummary,
  HeroRoleId,
  InnerArtExtractionSummary,
} from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { OwnershipBadge } from '../../components/EquipmentMeta';
import { GemDetailModal, type GemInspectorTarget } from '../../components/GemDetailModal';
import { GemFilterBar } from '../../components/GemFilterBar';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { InnerArtRelicPanel } from './InnerArtRelicPanel';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onEquipGemFormation: (itemId: string, formationId: GemFormationId) => boolean;
  onUnsocketAllGems: (itemId: string) => boolean;
  onBatchFuseGems: (kind: GemKind, tier: number, count: number | 'max') => BatchFuseGemResult;
  onAutoFuseAllGems: (maxTargetTier: 2 | 3 | 4 | 5) => AutoFuseGemsSummary;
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
  onUpgradeInnerArt: (artUid: string, payWith?: 'dust' | 'books') => boolean;
  onFuseInnerArt: (targetUid: string, fodderUid: string) => boolean;
  onFuseInnerArtBatch: (targetUid: string, count?: number | 'max') => boolean;
  onSalvageInnerArt: (artUid: string) => boolean;
  onSalvageBulkInnerArts: (maxTier: 1 | 2 | 3) => boolean;
  onExtractInnerArts: (
    count: 1 | 10,
    focusRole: HeroRoleId | 'all',
    currency: 'gold' | 'abyssCoins',
  ) => { ok: false; error: string } | { ok: true; summary: InnerArtExtractionSummary };
  onGoAscendGem: (gemId: string) => void;
  onOpenGacha?: () => void;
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
 * Dedicated Socket & Relic Station (v3.5.11):
 * - Modular Relic Category Header (Batu Roh active; ready for future Relic types without layout rewrites).
 * - 3-zone layout: Equipment Grid | 3-Socket Pedestal & 12 Stone Seal Formations | Laci Batu (Tas/Ekstraksi/Transmutasi).
 * - Clicking ANY gem (in Laci Batu OR socketed on the pedestal) opens the spacious zero-truncation GemDetailModal!
 */
export const SocketRelicStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onSocketGem,
  onUnsocketGem,
  onEquipGemFormation,
  onUnsocketAllGems,
  onBatchFuseGems,
  onAutoFuseAllGems,
  onExtractGems: _onExtractGems,
  onTransmuteGems,
  onUpgradeInnerArt,
  onFuseInnerArt,
  onFuseInnerArtBatch,
  onSalvageInnerArt,
  onSalvageBulkInnerArts,
  onExtractInnerArts,
  onGoAscendGem,
  onOpenGacha,
  onToast,
}) => {
  const [relicCategory, setRelicCategory] = useState<'spirit_gems' | 'inner_arts'>('spirit_gems');
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [gemFilter, setGemFilter] = useState<GemFilterState>(() => createGemFilter());
  const [drawerTab, setDrawerTab] = useState<'bag' | 'transmute'>('bag');
  const [showSealRecipes, setShowSealRecipes] = useState<boolean>(true);
  const [transmuteSourceKind, setTransmuteSourceKind] = useState<GemKind>('ruby');
  const [transmuteTier, setTransmuteTier] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [transmuteTargetKind, setTransmuteTargetKind] = useState<GemKind | 'random'>('amethyst');
  const [autoFuseTarget, setAutoFuseTarget] = useState<2 | 3 | 4 | 5>(4);
  const [fuseBanner, setFuseBanner] = useState<{ tone: 'jade' | 'amber' | 'crimson'; text: string } | null>(null);
  const [inspectedGem, setInspectedGem] = useState<GemInspectorTarget | null>(null);
  void _onExtractGems;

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
  const selectedEquipRec = useMemo(
    () => (selected ? getEquipmentRecommendationPure(selected) : null),
    [selected],
  );
  const ownerHero = selected?.equippedBy ? HERO_MAP[selected.equippedBy] : null;
  const ownerPreferredSeals = useMemo(() => {
    if (!ownerHero) return new Set<GemFormationId>();
    const profile = getHeroBuildProfile(ownerHero.id);
    return new Set<GemFormationId>(profile?.bestGemFormationIds ?? []);
  }, [ownerHero]);

  // 1-Click Recipe Previews across all 12 Named Formations (recommended Hero formations pinned first!)
  const recipeCards = useMemo(() => {
    if (!selected || maxSockets < 3) return [];
    const list = GEM_FORMATIONS.map((fm) => ({
      fm,
      isRecommended: ownerPreferredSeals.has(fm.id),
      preview: previewGemFormationEquipPure(selected, state.gems, fm.id),
    }));
    return list.sort((a, b) => {
      if (a.isRecommended !== b.isRecommended) return a.isRecommended ? -1 : 1;
      const rank = (s: string) => (s === 'upgrade' ? 3 : s === 'ready' ? 2 : s === 'already_best' ? 1 : 0);
      return rank(b.preview.status) - rank(a.preview.status);
    });
  }, [maxSockets, ownerPreferredSeals, selected, state.gems]);

  const stackedGems = useMemo(() => filterAndSortGems(state.gems, gemFilter), [gemFilter, state.gems]);

  // Keep inspected bag gem count live while modal is open (e.g. after fusing 1x inside the modal!)
  const liveInspectedGem = useMemo<GemInspectorTarget | null>(() => {
    if (!inspectedGem) return null;
    if (inspectedGem.source === 'socketed') {
      const stillSocketed = socketed.find((g) => g.id === inspectedGem.sampleId);
      if (!stillSocketed) return null;
      return inspectedGem;
    }
    const matchingStack = stackedGems.find(
      (s) => s.kind === inspectedGem.kind && s.tier === inspectedGem.tier && s.stars === inspectedGem.stars,
    );
    if (!matchingStack) return null;
    return {
      ...inspectedGem,
      sampleId: matchingStack.sampleId,
      count: matchingStack.count,
    };
  }, [inspectedGem, socketed, stackedGems]);

  const runBatchFuse = (kind: GemKind, tier: number, count: number | 'max') => {
    const res = onBatchFuseGems(kind, tier, count);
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

  const canSocketIntoSelected = !!selected && maxSockets > 0 && socketed.length < maxSockets;
  const socketDisabledReason = !selected
    ? 'Pilih Equipment Terlebih Dahulu'
    : maxSockets === 0
      ? 'Equipment Tanpa Lubang Socket (Butuh Epic+)'
      : 'Semua Slot Socket Penuh';

  return (
    <div className="tab-enter flex h-full flex-col gap-2 overflow-hidden min-h-0">
      {/* Modular Relic Sub-Category Strip (Batu Roh + Kitab Seni Dalam) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-black/55 px-2.5 py-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[9.5px] font-bold uppercase tracking-wider text-zinc-400">Relik:</span>
          <button
            type="button"
            onClick={() => setRelicCategory('spirit_gems')}
            className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2.5 text-[10px] font-bold transition-colors ${
              relicCategory === 'spirit_gems'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-black/40 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Gem className="h-3 w-3" /> Batu Roh (6 Warna)
          </button>
          <button
            type="button"
            onClick={() => setRelicCategory('inner_arts')}
            className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2.5 text-[10px] font-bold transition-colors ${
              relicCategory === 'inner_arts'
                ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                : 'border-zinc-800 bg-black/40 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <BookOpen className="h-3 w-3" /> Kitab Seni Dalam ({(state.innerArts ?? []).length})
          </button>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1 text-[9.5px] text-emerald-300/90">
          <Info className="h-3 w-3" />{' '}
          {relicCategory === 'spirit_gems'
            ? 'Klik batu mana pun di Laci atau Slot untuk melihat info lengkap & Formasi Segel'
            : 'Pasif Modular Adaptif (T1–T5) — pasang di Slot 7 layar Hero'}
        </span>
      </div>

      {relicCategory === 'inner_arts' ? (
        <InnerArtRelicPanel
          state={state}
          onUpgradeInnerArt={onUpgradeInnerArt}
          onFuseInnerArt={onFuseInnerArt}
          onFuseInnerArtBatch={onFuseInnerArtBatch}
          onSalvageInnerArt={onSalvageInnerArt}
          onSalvageBulkInnerArts={onSalvageBulkInnerArts}
          onExtractInnerArts={onExtractInnerArts}
          onOpenGacha={onOpenGacha}
        />
      ) : (
      <>
      {/* 3-Zone Main Socket & Relic Grid */}
      <div className="grid flex-1 grid-cols-1 gap-2 overflow-hidden md:grid-cols-[200px_1fr_252px] lg:grid-cols-[236px_1fr_296px] min-h-0">
        {/* Left: Square Equipment Grid */}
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

        {/* Center: Spacious 3-Socket Pedestal + 12 Stone Seal Formations */}
        <section className="obsidian-glass murim-ornate relative flex flex-col justify-between gap-3 overflow-y-auto rounded-2xl border border-emerald-500/35 p-3.5 min-h-0">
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
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 py-1">
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <h2 className="font-display text-sm sm:text-base font-bold text-[#f2ece1]">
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
                  <div className="rounded-full border border-sky-500/35 bg-sky-950/30 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                    {selectedEquipRec.isExclusiveWeapon ? 'Khusus: ' : 'Cocok: '}
                    <span style={{ color: selectedEquipRec.primaryRoleColor }} className="font-bold">
                      {selectedEquipRec.shortLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Pedestal with rotating rune ring */}
              <div className="relative my-1 flex h-32 w-32 sm:h-36 sm:w-36 items-center justify-center">
                <div
                  className="rune-spin pointer-events-none absolute inset-0 rounded-full border border-dashed opacity-55"
                  style={{ borderColor: RARITY_META[selected.rarity].color }}
                />
                <div
                  className="rune-spin-reverse pointer-events-none absolute inset-2.5 rounded-full border opacity-30"
                  style={{ borderColor: '#fbbf24' }}
                />
                <div
                  className={`rpg-slot relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-2xl border-2 p-2.5 ${RARITY_META[selected.rarity].border}`}
                >
                  <ItemIcon
                    icon={selected.icon}
                    tint={selected.tint}
                    alt={selected.name}
                    className="h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]"
                  />
                </div>
              </div>

              {/* Up to 3 Gold-Rimmed Round Socket Holes (Click to open full GemDetailModal!) */}
              <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
                {maxSockets > 0 ? (
                  Array.from({ length: maxSockets }, (_, idx) => {
                    const g = socketed[idx];
                    if (g) {
                      const meta = GEM_META[g.kind];
                      return (
                        <div key={g.id} className="flex flex-col items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedGem({
                                kind: g.kind,
                                tier: g.tier,
                                stars: g.stars ?? 0,
                                sampleId: g.id,
                                source: 'socketed',
                                socketedItemName: selected.name,
                              })
                            }
                            title={`Lihat detail ${meta.name} T${g.tier} atau lepas`}
                            className="rpg-slot group relative flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-400/90 transition-transform hover:scale-105"
                            style={{ boxShadow: `0 0 14px ${meta.color}55, inset 0 2px 8px rgba(0,0,0,0.9)` }}
                          >
                            <img src={meta.icon} alt={meta.name} className="h-10 w-10 object-contain" />
                            <span className="absolute -bottom-1 rounded bg-black/95 px-1.5 text-[8.5px] font-black text-amber-200 border border-amber-500/50">
                              T{g.tier}{(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}
                            </span>
                            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[9px] font-bold text-white border border-sky-300/70">
                              i
                            </span>
                          </button>
                          <span className="text-[9.5px] font-bold" style={{ color: meta.color }}>
                            {meta.name}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div key={`empty_${idx}`} className="flex flex-col items-center gap-1">
                        <div className="rpg-slot flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-dashed border-amber-400/55 text-center text-[9px] font-bold text-amber-300/70">
                          <Gem className="h-4 w-4 opacity-50" />
                          <span>Slot {idx + 1}</span>
                        </div>
                        <span className="text-[9px] text-zinc-500">Kosong</span>
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-700 bg-black/45 px-3.5 py-2 text-[10.5px] text-zinc-400">
                    Pilih item Epic+ untuk membuka lubang Socket (T4–T5 membuka 3 slot Formasi Segel!).
                  </div>
                )}
              </div>

              {maxSockets > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] text-zinc-400 text-center">
                  <span>Klik batu untuk detail/lepas · Klik resep di bawah untuk pasang 3× batu Tier tertinggi!</span>
                  {socketed.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onUnsocketAllGems(selected.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-950/40 px-2 py-0.5 text-[9.5px] font-bold text-rose-200 hover:bg-rose-900/60"
                    >
                      <Trash2 className="h-3 w-3" /> Lepas Semua ({socketed.length})
                    </button>
                  )}
                </div>
              )}

              {/* Live 1/3 -> 2/3 -> 3/3 Stone Seal Formation Banner + 1-Click 12-Recipe Drawer */}
              {maxSockets >= 3 && (
                <div className="w-full max-w-xl space-y-1.5">
                  {sealState.active ? (
                    <div
                      className="rounded-xl border px-3 py-2 text-center space-y-0.5"
                      style={{
                        borderColor: `${sealState.active.color}aa`,
                        backgroundColor: `${sealState.active.color}1e`,
                      }}
                    >
                      <div className="font-display text-xs font-black" style={{ color: sealState.active.color }}>
                        ✦ {sealState.active.kind === 'mixed' ? 'RESONANSI AKTIF' : 'FORMASI AKTIF'}: {sealState.active.name} ({sealState.active.recipeLabel})
                      </div>
                      <div className="text-[10.5px] font-semibold text-zinc-100">{sealState.active.effectLabel}</div>
                      {sealState.active.kind === 'mixed' && (
                        <div className="text-[9px] text-amber-200/90">
                          Bonus campuran aktif! Klik salah satu dari 12 Resep Utama di bawah untuk bonus lebih kuat &amp; efek tempur khusus.
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowSealRecipes((v) => !v)}
                        className="pt-0.5 text-[9.5px] font-bold text-amber-300 hover:underline"
                      >
                        {showSealRecipes ? 'Tutup 12 Resep Pasang Cepat ▴' : 'Buka 12 Resep Pasang Cepat ▾'}
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-800 bg-black/55 px-3 py-2 text-[10px] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-purple-200">
                          ✦ Formasi Segel Batu ({socketed.length}/3)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowSealRecipes((v) => !v)}
                          className="text-[9.5px] font-bold text-amber-300 hover:underline"
                        >
                          {showSealRecipes ? 'Tutup Resep ▴' : 'Buka 12 Resep ▾'}
                        </button>
                      </div>
                      {sealState.candidates.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {sealState.candidates.slice(0, 4).map((c) => {
                            const p = previewGemFormationEquipPure(selected, state.gems, c.formation.id);
                            return (
                              <button
                                key={c.formation.id}
                                type="button"
                                disabled={!p.canEquip}
                                onClick={() => onEquipGemFormation(selected.id, c.formation.id)}
                                title={
                                  p.canEquip
                                    ? `Klik 1× untuk langsung lengkapi ${c.formation.name} (${p.summaryLabel}) · ${c.formation.effectLabel}`
                                    : `${c.formation.effectLabel} (${p.summaryLabel})`
                                }
                                className={`rounded-md border px-2 py-0.5 text-[9.5px] transition-colors ${
                                  p.canEquip
                                    ? 'border-emerald-400/60 bg-emerald-950/40 text-zinc-100 hover:border-amber-400 cursor-pointer'
                                    : 'border-zinc-700/80 bg-zinc-950/90 text-zinc-400 opacity-70 cursor-not-allowed'
                                }`}
                              >
                                <strong style={{ color: c.formation.color }}>{c.formation.name}</strong>: butuh{' '}
                                {c.missingKinds.map((mk) => GEM_META[mk].name).join(' + ')}
                                {p.canEquip && <span className="ml-1 font-black text-emerald-300">⚡ Pasang</span>}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[10px] text-zinc-400">
                          Klik salah satu dari 12 resep di bawah untuk <strong>langsung pasang 3 batu Tier/★ tertinggi</strong> (3 batu acak tetap mendapat Resonansi Qi Bebas!).
                        </div>
                      )}
                    </div>
                  )}

                  {showSealRecipes && (
                    <div className="max-h-56 overflow-y-auto rounded-xl border border-purple-500/35 bg-black/80 p-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[9.5px]">
                      {recipeCards.map(({ fm, isRecommended, preview }) => {
                        const isBest = preview.status === 'already_best';
                        const isUpgrade = preview.status === 'upgrade';
                        const clickable = preview.canEquip;
                        return (
                          <button
                            key={fm.id}
                            type="button"
                            disabled={!clickable}
                            onClick={() => onEquipGemFormation(selected.id, fm.id)}
                            className={`rounded-lg border p-2 text-left space-y-1 transition-colors ${
                              isBest
                                ? 'border-emerald-400/75 bg-emerald-950/35 cursor-default'
                                : clickable
                                  ? isRecommended
                                    ? 'border-amber-400/70 bg-amber-950/25 hover:border-amber-300 hover:bg-amber-950/45 cursor-pointer'
                                    : 'border-zinc-700/90 bg-zinc-950/90 hover:border-emerald-400/80 hover:bg-emerald-950/25 cursor-pointer'
                                  : 'border-zinc-800/80 bg-zinc-950/55 opacity-55 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-bold">
                              <span className="truncate" style={{ color: fm.color }}>
                                ✦ {fm.name}
                              </span>
                              <span className="shrink-0 text-[8.5px] text-zinc-400">{fm.recipeLabel}</span>
                            </div>
                            <div className="text-[9px] text-zinc-300 leading-snug">{fm.effectLabel}</div>
                            <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                              {isRecommended && ownerHero ? (
                                <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1 py-0.2 text-[8px] font-black text-amber-200">
                                  ★ Cocok {ownerHero.name}
                                </span>
                              ) : (
                                <span className="text-[8px] text-zinc-500">
                                  {fm.kind === 'pure' ? 'Murni' : 'Hibrida'}
                                </span>
                              )}
                              {isBest ? (
                                <span className="inline-flex items-center gap-0.5 rounded border border-emerald-400/70 bg-emerald-950/80 px-1.5 py-0.2 text-[8px] font-black text-emerald-300">
                                  <Check className="h-2.5 w-2.5" /> Aktif ({preview.summaryLabel})
                                </span>
                              ) : isUpgrade ? (
                                <span className="inline-flex items-center gap-0.5 rounded border border-sky-400/80 bg-sky-950/80 px-1.5 py-0.2 text-[8px] font-black text-sky-200">
                                  <Wand2 className="h-2.5 w-2.5" /> Upgrade ({preview.summaryLabel})
                                </span>
                              ) : clickable ? (
                                <span className="inline-flex items-center gap-0.5 rounded border border-emerald-400/75 bg-emerald-500/20 px-1.5 py-0.2 text-[8px] font-black text-emerald-200">
                                  <Wand2 className="h-2.5 w-2.5" /> Pasang ({preview.summaryLabel})
                                </span>
                              ) : (
                                <span className="rounded border border-zinc-700 bg-black/70 px-1.5 py-0.2 text-[8px] font-bold text-zinc-400">
                                  {preview.summaryLabel}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Pilih equipment di kiri.
            </div>
          )}
        </section>

        {/* Right: Laci Batu Roh (Tas 6 Warna | Transmutasi 3->1 + Pintasan Paviliun Gacha Banner 3) */}
        <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2.5 min-h-0">
          {/* 2-Tab Switcher + Gacha Shortcut */}
          <div className="grid grid-cols-2 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerTab('bag')}
              className={`min-h-[28px] rounded-lg border text-[9.5px] font-bold ${
                drawerTab === 'bag'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Tas ({state.gems.length})
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('transmute')}
              className={`min-h-[28px] rounded-lg border text-[9.5px] font-bold ${
                drawerTab === 'transmute'
                  ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                  : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Transmutasi 3→1
            </button>
          </div>
          {onOpenGacha && (
            <button
              type="button"
              onClick={onOpenGacha}
              className="btn-murim-obsidian flex w-full shrink-0 items-center justify-between rounded-lg border border-sky-400/50 bg-sky-950/35 px-2.5 py-1 text-[9.5px] font-bold text-sky-200 hover:border-sky-300"
            >
              <span>Panggil Batu T3–T5 &amp; Inti Pusaka</span>
              <span className="text-amber-300">Paviliun Gacha →</span>
            </button>
          )}

          {drawerTab === 'transmute' && (() => {
            const availSource = state.gems.filter(
              (g) => g.kind === transmuteSourceKind && g.tier === transmuteTier && (g.stars ?? 0) === 0,
            ).length;
            const maxTransmute = Math.floor(availSource / 3);
            const goldCost1 = getGemTransmuteGoldCost(transmuteTier, 1);
            return (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5 min-h-0 text-[10px]">
                <div className="rounded-xl border border-purple-500/35 bg-black/55 p-2.5 space-y-2">
                  <div>
                    <div className="font-display text-xs font-bold text-purple-200">Transmutasi Batu (3 → 1)</div>
                    <p className="text-[9px] text-zinc-400">
                      Lebur 3 batu ★0 Tier sama menjadi 1 batu warna pilihan (atau acak non-sama) pada Tier yang sama!
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[9px] font-bold text-zinc-400">1. Tier Batu:</div>
                    <div className="grid grid-cols-5 gap-1">
                      {([1, 2, 3, 4, 5] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTransmuteTier(t)}
                          className={`min-h-[26px] rounded border text-[9.5px] font-bold ${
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
                    <div className="text-[9px] font-bold text-zinc-400">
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
                            className={`inline-flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 text-[9px] font-bold ${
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
                    <div className="text-[9px] font-bold text-zinc-400">3. Warna Tujuan (T{transmuteTier}):</div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setTransmuteTargetKind('random')}
                        className={`rounded-md border px-2 py-0.5 text-[9px] font-bold ${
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
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9px] font-bold ${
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
                      className="btn-murim-jade min-h-[36px] rounded-lg px-2 text-[9.5px] font-bold text-black disabled:opacity-35"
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
                      className="btn-murim-gold min-h-[36px] rounded-lg px-2 text-[9.5px] font-bold text-black disabled:opacity-35"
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
                      className={`min-h-[22px] rounded-md border text-[8.5px] font-bold transition-all ${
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
                    return (
                      <button
                        key={stack.key}
                        type="button"
                        title={`Klik untuk Detail & Aksi — ${meta.name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} (${getGemStatLabel(stack.kind, stack.tier, stack.stars)})`}
                        onClick={() =>
                          setInspectedGem({
                            kind: stack.kind,
                            tier: stack.tier,
                            stars: stack.stars,
                            sampleId: stack.sampleId,
                            count: stack.count,
                            source: 'bag',
                          })
                        }
                        className={`rpg-slot relative flex aspect-square w-full flex-col items-center justify-center rounded-xl border p-1 transition-colors hover:border-amber-300 ${GEM_TIER_BORDER[stack.tier] ?? 'border-zinc-700'}`}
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
                    <div className="col-span-full py-8 text-center text-[10px] text-zinc-500">
                      Tidak ada Batu Roh cocok.
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/90 bg-black/55 px-2.5 py-1.5 text-[9.5px] text-zinc-400 flex items-center justify-between gap-2 shrink-0">
                <span>Ketuk batu di atas untuk info lengkap, Pasang, Fuse, atau Ascend.</span>
                <Star className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Full-Detail Spirit Gem Modal (0 Truncation!) */}
      {liveInspectedGem && (
        <GemDetailModal
          target={liveInspectedGem}
          canSocket={canSocketIntoSelected}
          socketDisabledReason={socketDisabledReason}
          onSocket={
            selected && liveInspectedGem.source === 'bag'
              ? () => {
                  audioEngine.playAnvilClang(2);
                  onSocketGem(selected.id, liveInspectedGem.sampleId);
                  onToast(`${GEM_META[liveInspectedGem.kind].name} T${liveInspectedGem.tier} dipasang!`, 'jade');
                }
              : undefined
          }
          onUnsocket={
            selected && liveInspectedGem.source === 'socketed'
              ? () => {
                  onUnsocketGem(selected.id, liveInspectedGem.sampleId);
                  onToast(`${GEM_META[liveInspectedGem.kind].name} T${liveInspectedGem.tier} dilepas.`, 'amber');
                }
              : undefined
          }
          onBatchFuse={
            liveInspectedGem.source === 'bag'
              ? (cnt) => runBatchFuse(liveInspectedGem.kind, liveInspectedGem.tier, cnt)
              : undefined
          }
          onGoAscend={
            liveInspectedGem.tier === 5
              ? () => onGoAscendGem(liveInspectedGem.sampleId)
              : undefined
          }
          onClose={() => setInspectedGem(null)}
        />
      )}
      </>
      )}
    </div>
  );
};
