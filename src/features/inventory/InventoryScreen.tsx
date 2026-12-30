import React, { useMemo, useState } from 'react';
import {
  Backpack,
  Compass,
  Flame,
  FlaskConical,
  Gem,
  Info,
  Lock,
  Package,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  ALL_EQUIPMENT_STAT_META,
  EVENT_MAP,
  GEM_META,
  HEROES,
  ITEM_ICONS,
  MATERIAL_MAP,
  MATERIAL_SOURCES,
  MATERIALS,
  POTIONS,
  RARITY_META,
  ROLE_MAP,
  SET_MAP,
  SETS,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  buildEquipmentCpMap,
  canHeroEquipItem,
  createEquipmentFilter,
  createGemFilter,
  filterAndSortEquipment,
  filterAndSortGems,
  formatDurationCompact,
  getEquipmentRecommendationPure,
  getGemRecommendationPure,
  getGemStatLabel,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemPowerScore,
  getSalvageYield,
  groupEquipmentDisplayEntries,
  inferSubStatGrade,
  scoreItemForHeroPure,
  SUBSTAT_POOL_MAP,
  type EquipmentFilterState,
  type GemFilterState,
  type MaterialBagCategory,
} from '../../core/engine';
import type { BuffPotionId, BulkPercent, InventorySubTab, MaterialId, SafeBulkRarity, SetId } from '../../core/types';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { GemFilterBar } from '../../components/GemFilterBar';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import {
  ItemIcon,
  getEnhanceBadgeClass,
  getRaritySlotClass,
  getTierBadgeClass,
} from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { GearComparePanel } from '../../components/GearComparePanel';

const BAG_CATEGORY_PILLS: { id: MaterialBagCategory; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'forging', label: 'Bahan Tempa' },
  { id: 'enhance', label: 'Penguatan' },
  { id: 'hero', label: 'Progresi Hero' },
  { id: 'consumable', label: 'Ramuan' },
];

const FORGING_MAT_IDS = new Set<MaterialId>([
  'iron_ore',
  'jade_crystal',
  'demon_core',
  'phoenix_ingot',
  'dragon_scale',
  'celestial_essence',
  'blueprint_scroll',
]);

const RARITY_ORDER_INV: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

/** Clean Universal RPG Bag (4 Categories: Equipment | Batu Roh | Material | Ramuan & Item Lain) */
export const InventoryTab: React.FC = () => {
  const g = useGame();
  const { nowTs } = useTick();
  const { state } = g;

  const [subTab, setSubTab] = useState<InventorySubTab>('equipment');
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [setFilter, setSetFilter] = useState<'all' | SetId>('all');
  const [salvageMaxRarity, setSalvageMaxRarity] = useState<SafeBulkRarity>('rare');
  const [salvagePercent, setSalvagePercent] = useState<BulkPercent>(100);
  const [gemFilter, setGemFilter] = useState<GemFilterState>(() => createGemFilter());
  const [bagCat, setBagCat] = useState<MaterialBagCategory>('all');
  const [selectedId, setSelectedId] = useState<string | null>(state.inventory[0]?.id ?? null);
  const [compareHeroId, setCompareHeroId] = useState<string>('');
  const [showCompare, setShowCompare] = useState<boolean>(false);

  const event = EVENT_MAP[state.eventId];
  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const filteredEntries = useMemo(() => {
    const bySet =
      setFilter === 'all' ? state.inventory : state.inventory.filter((it) => it.setId === setFilter);
    const sorted = filterAndSortEquipment(bySet, equipFilter, { cpMap });
    return groupEquipmentDisplayEntries(
      sorted,
      equipFilter.stackDuplicates,
      cpMap,
      equipFilter.matchHeroId || undefined,
    );
  }, [cpMap, equipFilter, setFilter, state.inventory]);

  const invHeroMatchMap = useMemo(() => {
    const hid = equipFilter.matchHeroId;
    if (!hid) return null;
    const m = new Map<string, ReturnType<typeof scoreItemForHeroPure>>();
    for (const e of filteredEntries) {
      m.set(e.item.id, scoreItemForHeroPure(e.item, hid));
    }
    return m;
  }, [equipFilter.matchHeroId, filteredEntries]);

  const selected =
    state.inventory.find((i) => i.id === selectedId) ?? filteredEntries[0]?.item;
  const selectedStats = selected ? getItemEffectiveStats(selected) : null;
  const selectedSet = selected ? SET_MAP[selected.setId] : null;
  const salvageYield = selected ? getSalvageYield(selected, event) : null;

  const compatibleCompareHeroes = useMemo(() => {
    if (!selected) return [];
    return HEROES.filter((h) => canHeroEquipItem(h.id, selected));
  }, [selected]);

  const activeCompareHeroId = useMemo(() => {
    if (!selected || compatibleCompareHeroes.length === 0) return '';
    if (compareHeroId && compatibleCompareHeroes.some((h) => h.id === compareHeroId)) return compareHeroId;
    if (equipFilter.matchHeroId && compatibleCompareHeroes.some((h) => h.id === equipFilter.matchHeroId)) {
      return equipFilter.matchHeroId;
    }
    const wearing = compatibleCompareHeroes.find((h) => Boolean(state.heroLoadouts[h.id]?.[selected.slot]));
    return wearing?.id ?? compatibleCompareHeroes[0].id;
  }, [compareHeroId, compatibleCompareHeroes, equipFilter.matchHeroId, selected, state.heroLoadouts]);

  const compareHeroEquippedItem = useMemo(() => {
    if (!selected || !activeCompareHeroId) return null;
    const eqId = state.heroLoadouts[activeCompareHeroId]?.[selected.slot];
    if (!eqId || eqId === selected.id) return null;
    return state.inventory.find((i) => i.id === eqId) ?? null;
  }, [activeCompareHeroId, selected, state.heroLoadouts, state.inventory]);

  const stackedGems = useMemo(() => filterAndSortGems(state.gems, gemFilter), [gemFilter, state.gems]);

  const totalConsumables =
    Object.values(state.potions).reduce((a, b) => a + (b ?? 0), 0) +
    (state.consumables.stabilizer ?? 0) +
    (state.consumables.reforgeCrystal ?? 0) +
    (state.consumables.starSeal ?? 0) +
    state.relicChest.tickets;

  const categoryTabs: { id: InventorySubTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'equipment', label: 'Equipment', count: state.inventory.length, icon: <Backpack className="h-3.5 w-3.5" /> },
    { id: 'gems', label: 'Batu Roh', count: state.gems.length, icon: <Gem className="h-3.5 w-3.5" /> },
    { id: 'materials', label: 'Material', count: MATERIALS.length, icon: <Package className="h-3.5 w-3.5" /> },
    { id: 'consumables', label: 'Ramuan & Lain', count: totalConsumables, icon: <FlaskConical className="h-3.5 w-3.5" /> },
  ];

  const salvageEstimate = useMemo(() => {
    const maxRank = RARITY_ORDER_INV[salvageMaxRarity] ?? 2;
    const candidates = state.inventory.filter((i) => {
      if (i.locked || i.equippedBy) return false;
      if ((i.enhanceLevel ?? 0) !== 0 || (i.stars ?? 0) !== 0) return false;
      if ((i.gems?.length ?? 0) > 0) return false;
      if (i.rarity === 'mythic' || (RARITY_ORDER_INV[i.rarity] ?? 9) > maxRank) return false;
      if (setFilter !== 'all' && i.setId !== setFilter) return false;
      if (equipFilter.slot !== 'all' && i.slot !== equipFilter.slot) return false;
      return true;
    });
    if (candidates.length === 0) return { count: 0, ore: 0, stones: 0 };
    candidates.sort((a, b) => (cpMap.get(a.id) ?? 0) - (cpMap.get(b.id) ?? 0));
    const takeCount =
      salvagePercent >= 100 ? candidates.length : Math.max(1, Math.floor(candidates.length * (salvagePercent / 100)));
    const targets = candidates.slice(0, takeCount);
    let ore = 0;
    let stones = 0;
    for (let i = 0; i < targets.length; i++) {
      const y = getSalvageYield(targets[i], event);
      ore += y.iron_ore ?? 0;
      stones += y.enhance_stone ?? 0;
    }
    return { count: targets.length, ore, stones };
  }, [cpMap, equipFilter.slot, event, salvageMaxRarity, salvagePercent, setFilter, state.inventory]);

  const handleBulkSalvageClick = () => {
    g.handleBulkSalvage({
      maxRarity: salvageMaxRarity,
      percent: salvagePercent,
      setId: setFilter,
      slot: equipFilter.slot,
    });
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden min-h-0">
      {/* 4 Bag Category Tabs */}
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        {categoryTabs.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1.5 text-[10px] sm:text-xs font-bold transition-all ${
                active
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
              <span className="hidden sm:inline rounded-full bg-black/55 px-1.5 text-[9px] text-amber-200/90">
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category 1: Equipment (Clean Bag + "Bawa ke Bengkel" shortcuts) */}
      {subTab === 'equipment' && (
        <div className="tab-enter grid flex-1 grid-cols-1 gap-2.5 md:grid-cols-[1fr_290px] lg:grid-cols-[1fr_340px] min-h-0 overflow-hidden">
          <section className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/25 p-2.5 min-h-0">
            <EquipmentFilterBar
              value={equipFilter}
              onChange={setEquipFilter}
              totalCount={state.inventory.length}
              equippedCount={equippedCount}
              freeCount={freeCount}
              allowPriceSort
            />

            <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
              <span className="text-[10px] text-zinc-400">
                Menampilkan <strong className="text-amber-200">{filteredEntries.length}</strong> slot ({state.inventory.length} total item)
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <select
                  aria-label="Filter Set Equipment"
                  value={setFilter}
                  onChange={(e) => setSetFilter(e.target.value as 'all' | SetId)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200 outline-none"
                >
                  <option value="all">Semua Set</option>
                  {SETS.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  aria-label="Batas Rarity Lebur Massal"
                  value={salvageMaxRarity}
                  onChange={(e) => setSalvageMaxRarity(e.target.value as SafeBulkRarity)}
                  className="rounded-lg border border-rose-500/40 bg-zinc-950 px-1.5 py-1 text-[10px] font-bold text-rose-200 outline-none"
                >
                  <option value="common">≤ Common</option>
                  <option value="rare">≤ Rare</option>
                  <option value="epic">≤ Epic</option>
                  <option value="legendary">≤ Legendary</option>
                </select>
                <div className="inline-flex items-center rounded-lg border border-zinc-700 bg-black/70 p-0.5">
                  {([25, 50, 75, 100] as BulkPercent[]).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSalvagePercent(pct)}
                      className={`min-h-[22px] rounded px-1.5 text-[9px] font-bold transition-colors ${
                        salvagePercent === pct
                          ? 'bg-rose-500/35 text-rose-100'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={salvageEstimate.count === 0}
                  onClick={handleBulkSalvageClick}
                  title={
                    salvageEstimate.count > 0
                      ? `Lebur ${salvageEstimate.count} item (+0 ★0, CP terendah dulu) → est. +${salvageEstimate.ore.toLocaleString('id-ID')} Besi, +${salvageEstimate.stones.toLocaleString('id-ID')} Batu+`
                      : 'Tidak ada item (+0 ★0) yang memenuhi batas rarity & filter aktif'
                  }
                  className="inline-flex min-h-[26px] items-center gap-1 rounded-lg border border-rose-500/55 bg-rose-950/60 px-2 text-[10px] font-bold text-rose-100 hover:bg-rose-900/75 disabled:opacity-35"
                >
                  <Trash2 className="h-3 w-3" /> Lebur {salvageEstimate.count.toLocaleString('id-ID')} Item
                </button>
              </div>
            </div>

            {filteredEntries.length > 0 ? (
              <div className="flex-1 overflow-y-auto pr-1 min-h-0">
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                  {filteredEntries.map((entry) => {
                    const hm = invHeroMatchMap?.get(entry.item.id);
                    return (
                      <ItemSlotTile
                        key={entry.item.id}
                        item={entry.item}
                        selected={selected?.id === entry.item.id || entry.stackedIds.includes(selected?.id ?? '')}
                        onSelect={setSelectedId}
                        powerScore={entry.cp}
                        stackCount={entry.stackCount}
                        badgeText={
                          hm && hm.compatible
                            ? hm.shortBadge
                            : `CP ${entry.cp.toLocaleString('id-ID')}`
                        }
                        badgeTone={hm && hm.compatible && hm.matchedLines >= 3 ? 'emerald' : 'amber'}
                        dimmed={Boolean(hm && !hm.compatible)}
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
                Tas Equipment kosong untuk filter ini.
              </div>
            )}
          </section>

          {/* Clean Inspector + Workshop Shortcuts */}
          <aside className="obsidian-glass murim-ornate flex flex-col gap-2.5 overflow-y-auto rounded-2xl border border-amber-500/30 p-3 min-h-0">
            {selected && selectedStats && selectedSet ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`rpg-slot relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border p-1 ${getRaritySlotClass(selected.rarity)}`}
                    >
                      <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                      <span className={`absolute bottom-0.5 left-0.5 rounded border px-0.5 text-[6.5px] font-black ${getTierBadgeClass(selected.tier)}`}>
                        T{selected.tier}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold leading-tight" style={{ color: RARITY_META[selected.rarity].color }}>
                        {selected.name}
                        {selected.enhanceLevel > 0 && (
                          <span className={`ml-1.5 inline-block rounded border px-1 py-0 text-[10px] font-black align-middle ${getEnhanceBadgeClass(selected.enhanceLevel)}`}>
                            +{selected.enhanceLevel}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
                        <span className={`rounded border px-1 text-[8px] font-black ${getTierBadgeClass(selected.tier)}`}>
                          T{selected.tier}
                        </span>
                        <span className="font-bold" style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>
                        <span
                          className={`rounded border px-1 text-[8px] font-black ${
                            selected.qualityScore >= 95
                              ? 'border-amber-400/75 bg-amber-950/75 text-amber-200'
                              : 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                          }`}
                        >
                          Q{Math.round(selected.qualityScore ?? 0)}%
                        </span>
                        <span>· {SLOT_LABELS[selected.slot]}</span>
                        {(selected.stars ?? 0) > 0 && (
                          <span className={selected.stars >= 4 ? 'text-rose-300 font-bold' : 'text-amber-300 font-bold'}>
                            {'★'.repeat(selected.stars)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-amber-300">
                        CP {getItemPowerScore(selected).toLocaleString('id-ID')} · {selected.enhanceLevel}/{getItemMaxEnhance(selected.stars ?? 0)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => g.handleToggleLock(selected.id)}
                    className={`flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border ${
                      selected.locked
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-zinc-700 bg-black/55 text-zinc-400'
                    }`}
                  >
                    {selected.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </button>
                </div>

                {/* Identitas Equipment: Senjata Role Eksklusif vs Equipment Universal (v3.5.12a) */}
                {(() => {
                  const rec = getEquipmentRecommendationPure(selected);
                  return (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 px-2.5 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold uppercase tracking-wider text-sky-300">
                          {rec.isExclusiveWeapon ? 'Senjata Eksklusif Role (Adaptif Fisik/Qi)' : 'Equipment Universal'}
                        </span>
                        <span className="font-bold" style={{ color: rec.primaryRoleColor }}>
                          {rec.isExclusiveWeapon ? rec.primaryRoleName : 'Semua Pendekar'}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-200 leading-snug">
                        {rec.isExclusiveWeapon ? (
                          <>
                            Pengguna: <strong className="text-amber-200">{rec.heroNames.join(', ')}</strong>
                          </>
                        ) : (
                          <>
                            Arah Build Saat Ini: <strong className="text-sky-200">{rec.buildDirectionLabel ?? 'Serba Guna'}</strong>
                          </>
                        )}
                      </div>
                      {rec.recommendedSubStats.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[8.5px] text-zinc-400">Stat ideal:</span>
                          {rec.recommendedSubStats.slice(0, 4).map((k) => (
                            <span
                              key={k}
                              className="rounded border border-sky-400/35 bg-black/55 px-1.5 py-0.2 text-[8.5px] font-semibold text-sky-200"
                            >
                              ★ {SUBSTAT_POOL_MAP[k]?.label ?? k}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Complete Effective Stats (ALL 26 RPG Stats — zero hidden!) */}
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-black/50 p-2 text-[10.5px]">
                  {ALL_EQUIPMENT_STAT_META.filter(({ key }) => (selectedStats[key] ?? 0) > 0).map(
                    ({ key, label, suffix }) => (
                      <StatRow
                        key={key}
                        label={label}
                        value={`+${(selectedStats[key] ?? 0).toLocaleString('id-ID')}${suffix}`}
                        accent={
                          key === 'atkPct' ||
                          key === 'critDmg' ||
                          key === 'armorPen' ||
                          key === 'skillDmgPct' ||
                          key === 'healingPowerPct' ||
                          key === 'lifesteal' ||
                          key === 'bossDmg'
                        }
                      />
                    ),
                  )}
                </div>

                {/* Compare With Hero's Equipped Gear (v3.6.3c) */}
                {compatibleCompareHeroes.length > 0 && (
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/15 p-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowCompare((v) => !v)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-200 hover:text-sky-100"
                      >
                        <Scale className="h-3.5 w-3.5 text-sky-300" />
                        <span>{showCompare ? 'Tutup Perbandingan Gear ▴' : 'Bandingkan dgn Gear Hero ▾'}</span>
                      </button>
                      <select
                        aria-label="Pilih Hero Pembanding"
                        value={activeCompareHeroId}
                        onChange={(e) => {
                          setCompareHeroId(e.target.value);
                          setShowCompare(true);
                        }}
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200 outline-none"
                      >
                        {compatibleCompareHeroes.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({ROLE_MAP[h.roleId]?.name ?? h.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    {showCompare && activeCompareHeroId && (
                      compareHeroEquippedItem ? (
                        <GearComparePanel
                          leftItem={compareHeroEquippedItem}
                          rightItem={selected}
                          leftLabel={`Dipakai ${HEROES.find((h) => h.id === activeCompareHeroId)?.name ?? 'Hero'}`}
                          rightLabel="Item Tas Ini"
                          heroId={activeCompareHeroId}
                          compact
                        />
                      ) : (
                        <div className="rounded-lg border border-zinc-800 bg-black/55 px-2.5 py-1.5 text-[9.5px] text-zinc-300">
                          {selected.equippedBy === activeCompareHeroId
                            ? 'Item ini sudah terpasang pada Hero tersebut.'
                            : `${HEROES.find((h) => h.id === activeCompareHeroId)?.name ?? 'Hero'} belum memakai ${SLOT_LABELS[selected.slot]} — skor cocok: ${scoreItemForHeroPure(selected, activeCompareHeroId).verdictLabel}.`}
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Gacha Potential Sub-Stats (B–SSS) */}
                {(selected.subStats?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selected.subStats.map((s, idx) => {
                      const gr = inferSubStatGrade(s, selected.tier);
                      const meta = SUBSTAT_GRADE_META[gr];
                      return (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-black/60 px-1.5 py-0.5 text-[9px] text-zinc-200"
                        >
                          <span className={`rounded border px-1 text-[7px] font-black ${meta.badgeCls}`}>
                            {meta.label}
                          </span>
                          <span>{s.label}</span>
                          <strong style={{ color: meta.color }}>+{s.value}{s.suffix}</strong>
                          {s.locked && <Lock className="h-2.5 w-2.5 text-amber-400" />}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Bawa ke Bengkel Shortcuts */}
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-2.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Bawa ke Bengkel Tempa
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => g.openWorkshopForItem('enhance', selected.id)}
                      className="btn-murim-gold inline-flex min-h-[38px] flex-col items-center justify-center rounded-lg px-1 text-[9px] font-bold"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      Perkuat
                    </button>
                    <button
                      type="button"
                      onClick={() => g.openWorkshopForItem('ascension', selected.id)}
                      className="btn-murim-crimson inline-flex min-h-[38px] flex-col items-center justify-center rounded-lg px-1 text-[9px] font-bold"
                    >
                      <Star className="h-3.5 w-3.5" />
                      Ascension
                    </button>
                    <button
                      type="button"
                      onClick={() => g.openWorkshopForItem('reforge', selected.id)}
                      className="btn-murim-obsidian inline-flex min-h-[38px] flex-col items-center justify-center rounded-lg border border-amber-400/60 px-1 text-[9px] font-bold text-amber-200"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Reforge
                    </button>
                    <button
                      type="button"
                      onClick={() => g.openWorkshopForItem('socket', selected.id)}
                      className="btn-murim-jade inline-flex min-h-[38px] flex-col items-center justify-center rounded-lg px-1 text-[9px] font-bold"
                    >
                      <Gem className="h-3.5 w-3.5" />
                      Socket
                    </button>
                  </div>
                </div>

                {/* Socketed Gems */}
                {(selected.gems?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selected.gems!.map((gm) => (
                      <span
                        key={gm.id}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/35 px-1.5 py-0.5 text-[10px] text-emerald-200"
                      >
                        <img src={GEM_META[gm.kind].icon} alt={gm.kind} className="h-3.5 w-3.5 object-contain" />
                        {GEM_META[gm.kind].name} T{gm.tier}{(gm.stars ?? 0) > 0 ? ` ★${gm.stars}` : ''}
                      </span>
                    ))}
                  </div>
                )}

                {/* Set Bonuses */}
                <div className="rounded-xl border border-zinc-800 bg-black/45 p-2">
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-bold" style={{ color: selectedSet.color }}>
                    <ShieldCheck className="h-3.5 w-3.5" /> Set {selectedSet.name}
                  </div>
                  <div className="space-y-0.5 text-[10px]">
                    {selectedSet.bonuses.map((b) => (
                      <div key={b.pieces} className="flex items-center gap-1.5 text-zinc-300">
                        <span className="rounded bg-zinc-800 px-1 py-0.2 font-bold text-amber-300">{b.pieces}pc</span>
                        <span>{b.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {!selected.locked && !selected.equippedBy && salvageYield && (
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playQuench();
                      g.handleSalvageOne(selected.id);
                      setSelectedId(null);
                    }}
                    className="flex min-h-[36px] items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/50"
                  >
                    <span className="inline-flex items-center gap-1"><Trash2 className="h-3.5 w-3.5" /> Lebur</span>
                    <span className="text-[10px] text-zinc-300">
                      {(Object.entries(salvageYield) as [MaterialId, number][])
                        .map(([k, v]) => `+${v} ${MATERIAL_MAP[k].shortName}`)
                        .join(' · ')}
                    </span>
                  </button>
                )}
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih item di Tas.</div>
            )}
          </aside>
        </div>
      )}

      {/* Category 2: Batu Roh */}
      {subTab === 'gems' && (
        <section className="tab-enter obsidian-glass murim-ornate flex flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl border border-emerald-500/30 p-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-emerald-200">Koleksi Batu Roh ({state.gems.length})</h3>
              <p className="text-[10px] text-zinc-400">Dikelompokkan berdasarkan Jenis, Tier, dan Bintang.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                g.setForgeSubTab('socket');
                g.setActiveTab('forge');
              }}
              className="btn-murim-jade inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-xs font-bold"
            >
              <Gem className="h-3.5 w-3.5" /> Buka Meja Socket &amp; Fuse
            </button>
          </div>
          <GemFilterBar value={gemFilter} onChange={setGemFilter} />
          <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-5 min-h-0 content-start">
            {stackedGems.map((st) => {
              const meta = GEM_META[st.kind];
              return (
                <div key={st.key} className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="relative h-12 w-12 shrink-0 rounded-xl border border-zinc-700 bg-black/70 p-1">
                      <img src={meta.icon} alt={meta.name} className="h-full w-full object-contain" />
                      <span className="absolute -left-1 -top-1 rounded bg-black px-1 text-[8px] font-bold text-amber-200 border border-zinc-700">
                        T{st.tier}
                      </span>
                      {st.stars > 0 && (
                        <span className="absolute -right-1 -top-1 rounded bg-rose-950 px-1 text-[8px] font-bold text-amber-300 border border-amber-400/70">
                          ★{st.stars}
                        </span>
                      )}
                      <span className="absolute -bottom-1 -right-1 rounded bg-black px-1 text-[8px] font-bold text-zinc-200 border border-zinc-600">
                        ×{st.count}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs" style={{ color: meta.color }}>{meta.name}</div>
                      <div className="text-[10px] text-zinc-300">{getGemStatLabel(st.kind, st.tier, st.stars)}</div>
                      <div className="mt-0.5 text-[9px] text-sky-300 leading-tight">
                        Cocok: {getGemRecommendationPure(st.kind).shortLabel}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => g.openWorkshopForGem('socket', st.sampleId)}
                      className="btn-murim-obsidian flex-1 min-h-[28px] rounded-lg text-[9px] font-bold"
                    >
                      Pasang/Fuse
                    </button>
                    {st.tier === 5 && (
                      <button
                        type="button"
                        onClick={() => g.openWorkshopForGem('ascension', st.sampleId)}
                        className="btn-murim-crimson flex-1 min-h-[28px] rounded-lg text-[9px] font-bold"
                      >
                        Ascend ★
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {stackedGems.length === 0 && (
              <div className="col-span-full py-10 text-center text-xs text-zinc-500">
                Belum ada Batu Roh di Tas. Dapatkan dari Dungeon, Paviliun Gacha, atau Peti Suplai!
              </div>
            )}
          </div>
        </section>
      )}

      {/* Category 3: Material */}
      {subTab === 'materials' && (
        <section className="tab-enter obsidian-glass murim-ornate flex flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl border border-amber-500/30 p-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-amber-200">Gudang Material Tempa</h3>
              <p className="text-[10px] text-zinc-400">Ketuk kartu atau ikon material untuk melihat Panduan Kegunaan &amp; Lokasi Mendapatkan.</p>
            </div>
            <button
              type="button"
              onClick={() => g.openAlchemy()}
              className="btn-murim-jade inline-flex min-h-[32px] items-center gap-1 rounded-xl px-2.5 text-[10px] font-bold"
            >
              <FlaskConical className="h-3.5 w-3.5" /> Transmutasi Material
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 shrink-0">
            {BAG_CATEGORY_PILLS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setBagCat(cat.id);
                  if (cat.id === 'hero' || cat.id === 'consumable') setSubTab('consumables');
                }}
                className={`min-h-[24px] rounded-lg border px-2 text-[9px] font-bold transition-colors ${
                  bagCat === cat.id
                    ? 'border-amber-400 bg-amber-500/22 text-amber-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-1 min-h-0">
            {(bagCat === 'all' || bagCat === 'forging') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                  Bahan Tempa &amp; Cetak Biru
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {MATERIALS.filter((m) => FORGING_MAT_IDS.has(m.id)).map((mat) => {
                    const qty = state.materials[mat.id] ?? 0;
                    const src = MATERIAL_SOURCES[mat.id];
                    const rMeta = RARITY_META[mat.rarity];
                    return (
                      <div
                        key={mat.id}
                        className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 transition-colors hover:border-amber-400/75 ${rMeta.bg} ${rMeta.border}`}
                      >
                        <button
                          type="button"
                          onClick={() => g.openItemInfo(mat.id)}
                          className="flex items-start gap-3 text-left group"
                        >
                          <div className="relative h-14 w-14 shrink-0 rounded-xl border border-zinc-700/80 bg-black/70 p-1.5 group-hover:border-amber-400">
                            <img src={mat.icon} alt={mat.name} className="h-full w-full object-contain" />
                            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-black/90 text-amber-300">
                              <Info className="h-2.5 w-2.5" />
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-display text-xs font-bold text-[#f2ece1] group-hover:text-amber-200">{mat.name}</span>
                              <span className="rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-amber-300 border border-amber-500/30">
                                ×{qty.toLocaleString('id-ID')}
                              </span>
                            </div>
                            <p className="mt-1 text-[10px] text-zinc-300 leading-snug">{mat.description}</p>
                            <div className="mt-1 text-[9px] text-emerald-300/90">Sumber: {src.source}</div>
                          </div>
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => g.openItemInfo(mat.id)}
                            className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold text-amber-200"
                          >
                            <Info className="h-3.5 w-3.5 text-amber-300" /> Panduan Sumber
                          </button>
                          <button
                            type="button"
                            onClick={() => g.setActiveTab(src.targetTab)}
                            className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                          >
                            {src.targetTab === 'shop' ? <ShoppingBag className="h-3.5 w-3.5 text-amber-300" /> : <Compass className="h-3.5 w-3.5 text-emerald-300" />}
                            {src.targetTab === 'shop' ? 'Beli di Toko' : 'Cari di Ekspedisi'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(bagCat === 'all' || bagCat === 'enhance') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-orange-300/90">
                  Material Penguatan &amp; Ascension
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {MATERIALS.filter((m) => !FORGING_MAT_IDS.has(m.id)).map((mat) => {
                    const qty = state.materials[mat.id] ?? 0;
                    const src = MATERIAL_SOURCES[mat.id];
                    const rMeta = RARITY_META[mat.rarity];
                    return (
                      <div
                        key={mat.id}
                        className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 transition-colors hover:border-amber-400/75 ${rMeta.bg} ${rMeta.border}`}
                      >
                        <button
                          type="button"
                          onClick={() => g.openItemInfo(mat.id)}
                          className="flex items-start gap-3 text-left group"
                        >
                          <div className="relative h-14 w-14 shrink-0 rounded-xl border border-zinc-700/80 bg-black/70 p-1.5 group-hover:border-amber-400">
                            <img src={mat.icon} alt={mat.name} className="h-full w-full object-contain" />
                            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-black/90 text-amber-300">
                              <Info className="h-2.5 w-2.5" />
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-display text-xs font-bold text-[#f2ece1] group-hover:text-amber-200">{mat.name}</span>
                              <span className="rounded-md bg-black/70 px-2 py-0.5 text-xs font-bold text-amber-300 border border-amber-500/30">
                                ×{qty.toLocaleString('id-ID')}
                              </span>
                            </div>
                            <p className="mt-1 text-[10px] text-zinc-300 leading-snug">{mat.description}</p>
                            <div className="mt-1 text-[9px] text-emerald-300/90">Sumber: {src.source}</div>
                          </div>
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => g.openItemInfo(mat.id)}
                            className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold text-amber-200"
                          >
                            <Info className="h-3.5 w-3.5 text-amber-300" /> Panduan Sumber
                          </button>
                          <button
                            type="button"
                            onClick={() => g.setActiveTab(src.targetTab)}
                            className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                          >
                            {src.targetTab === 'shop' ? <ShoppingBag className="h-3.5 w-3.5 text-amber-300" /> : <Compass className="h-3.5 w-3.5 text-emerald-300" />}
                            {src.targetTab === 'shop' ? 'Beli di Toko' : 'Cari di Ekspedisi'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Category 4: Ramuan & Item Lain */}
      {subTab === 'consumables' && (
        <section className="tab-enter obsidian-glass murim-ornate flex flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl border border-purple-500/35 p-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-amber-200">Ramuan, Segel &amp; Item Konsumsi</h3>
              <p className="text-[10px] text-zinc-400">Minum Elixir langsung (dukung tekan-tahan) atau kelola Tiket Suplai &amp; Hero Shard.</p>
            </div>
            <button
              type="button"
              onClick={() => g.openAlchemy()}
              className="btn-murim-gold inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-xs font-bold"
            >
              <FlaskConical className="h-3.5 w-3.5" /> Buka Stasiun Alkimia
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 shrink-0">
            {BAG_CATEGORY_PILLS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setBagCat(cat.id);
                  if (cat.id === 'forging') setSubTab('materials');
                }}
                className={`min-h-[24px] rounded-lg border px-2 text-[9px] font-bold transition-colors ${
                  bagCat === cat.id
                    ? 'border-purple-400 bg-purple-500/22 text-purple-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-1 min-h-0">
            {/* Group 1: Ramuan (Elixir & Pil Qi) */}
            {(bagCat === 'all' || bagCat === 'consumable') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300/90">
                  Ramuan &amp; Elixir Alkimia
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {POTIONS.filter((p) => p.id !== 'stabilizer').map((p) => {
                    const owned = state.potions[p.id as Exclude<typeof p.id, 'stabilizer'>] ?? 0;
                    const remSec = p.kind === 'buff' ? Math.max(0, Math.ceil(((state.activeBuffs[p.id as BuffPotionId] ?? 0) - nowTs) / 1000)) : 0;
                    return (
                      <div key={p.id} className="flex flex-col justify-between gap-2 rounded-2xl border bg-black/55 p-3" style={{ borderColor: `${p.color}55` }}>
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => g.openItemInfo(p.id)}
                            title="Ketuk untuk Panduan Sumber & Kegunaan"
                            className="relative h-12 w-12 shrink-0 rounded-xl border bg-black/75 p-1 hover:border-amber-400"
                            style={{ borderColor: `${p.color}66` }}
                          >
                            <img src={p.icon} alt={p.name} className="h-full w-full object-contain" />
                            <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                              <Info className="h-2 w-2" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-[#f2ece1] truncate">{p.name}</span>
                              <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold" style={{ color: p.color }}>×{owned}</span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-zinc-300 leading-snug">{p.effectLabel}</p>
                            {remSec > 0 && (
                              <div className="mt-1 text-[10px] font-bold text-emerald-300">
                                Aktif: {formatDurationCompact(remSec)}
                              </div>
                            )}
                          </div>
                        </div>
                        {p.kind === 'buff' ? (
                          <HoldRepeatButton
                            disabled={owned <= 0}
                            onAction={() => g.handleUsePotion(p.id as BuffPotionId, { silent: true })}
                            className="btn-murim-gold min-h-[34px] w-full rounded-lg text-[10px] font-bold disabled:opacity-40"
                          >
                            Minum (Tahan)
                          </HoldRepeatButton>
                        ) : (
                          <button
                            type="button"
                            onClick={() => g.setActiveTab('expedition')}
                            className="btn-murim-obsidian min-h-[32px] w-full rounded-lg text-[10px] font-bold"
                          >
                            Otomatis di Raid
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Group 2: Penguatan (Stabilizer, Segel Bintang, Reforge Essence, Gulungan Pewarisan) */}
            {(bagCat === 'all' || bagCat === 'enhance') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                  Item Penguatan, Ascension &amp; Reforge
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {POTIONS.filter((p) => p.id === 'stabilizer').map((p) => {
                    const owned = state.consumables.stabilizer ?? 0;
                    return (
                      <div key={p.id} className="flex flex-col justify-between gap-2 rounded-2xl border bg-black/55 p-3" style={{ borderColor: `${p.color}55` }}>
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => g.openItemInfo(p.id)}
                            title="Ketuk untuk Panduan Sumber & Kegunaan"
                            className="relative h-12 w-12 shrink-0 rounded-xl border bg-black/75 p-1 hover:border-amber-400"
                            style={{ borderColor: `${p.color}66` }}
                          >
                            <img src={p.icon} alt={p.name} className="h-full w-full object-contain" />
                            <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                              <Info className="h-2 w-2" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-[#f2ece1] truncate">{p.name}</span>
                              <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold" style={{ color: p.color }}>×{owned}</span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-zinc-300 leading-snug">{p.effectLabel}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => (g.setForgeSubTab('enhance'), g.setActiveTab('forge'))}
                          className="btn-murim-obsidian min-h-[32px] w-full rounded-lg text-[10px] font-bold"
                        >
                          Pakai di Penguatan
                        </button>
                      </div>
                    );
                  })}

                  {/* Segel Pelindung Bintang */}
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-amber-400/55 bg-amber-950/25 p-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => g.openItemInfo('star_seal')}
                        title="Panduan Sumber & Kegunaan"
                        className="rpg-slot relative h-12 w-12 shrink-0 rounded-xl border border-amber-400/70 p-1 hover:border-amber-300"
                      >
                        <img src={ITEM_ICONS.star_seal} alt="Segel Pelindung Bintang" className="icon-star-seal-tint h-full w-full object-contain" />
                        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                          <Info className="h-2 w-2" />
                        </span>
                      </button>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-amber-200">Segel Pelindung Bintang</span>
                          <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold text-amber-300">
                            ×{state.consumables.starSeal ?? 0}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-300">Melindungi item/batu T5 utama dari kehancuran saat gagal Ascension.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => (g.setForgeSubTab('ascension'), g.setActiveTab('forge'))}
                      className="btn-murim-gold min-h-[32px] w-full rounded-lg text-[10px] font-bold"
                    >
                      Pakai di Altar Ascension
                    </button>
                  </div>

                  {/* Reforge Essence */}
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-emerald-500/45 bg-black/55 p-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => g.openItemInfo('reforge_essence')}
                        title="Panduan Sumber & Kegunaan"
                        className="relative h-12 w-12 shrink-0 rounded-xl border border-emerald-500/50 bg-black/75 p-1 hover:border-amber-400"
                      >
                        <img src={MATERIAL_MAP.jade_crystal.icon} alt="Reforge Essence" className="h-full w-full object-contain" />
                        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                          <Info className="h-2 w-2" />
                        </span>
                      </button>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-200">Reforge Essence</span>
                          <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold text-emerald-300">
                            ×{state.consumables.reforgeCrystal ?? 0}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-300">Acak ulang sub-stat equipment di Tab Reforge Potensi.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => (g.setForgeSubTab('reforge'), g.setActiveTab('forge'))}
                      className="btn-murim-jade min-h-[32px] w-full rounded-lg text-[10px] font-bold"
                    >
                      Buka Reforge Potensi
                    </button>
                  </div>

                  {/* Gulungan Pewarisan */}
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-indigo-500/45 bg-black/55 p-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => g.openItemInfo('transfer_scroll')}
                        title="Panduan Sumber & Kegunaan"
                        className="relative h-12 w-12 shrink-0 rounded-xl border border-indigo-500/50 bg-black/75 p-1 hover:border-amber-400"
                      >
                        <img src={ITEM_ICONS.transfer_scroll} alt="Gulungan Pewarisan" className="h-full w-full object-contain" />
                        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                          <Info className="h-2 w-2" />
                        </span>
                      </button>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-indigo-200">Gulungan Pewarisan</span>
                          <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold text-indigo-300">
                            ×{state.transferScrolls ?? 0}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-300">Transfer Level +90 gratis tanpa Gold/Batu+ &amp; 0% gagal.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => (g.setForgeSubTab('enhance'), g.setActiveTab('forge'))}
                      className="btn-murim-obsidian min-h-[32px] w-full rounded-lg text-[10px] font-bold text-indigo-200"
                    >
                      Buka Transfer Level
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Group 3: Progresi Hero (Kitab Jurus, Tiket Peti Suplai, 12 Hero Shards) */}
            {(bagCat === 'all' || bagCat === 'hero') && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300/90">
                  Progresi Hero, Kitab Jurus &amp; Relik
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {/* Kitab Jurus Murim */}
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-sky-500/45 bg-black/55 p-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => g.openItemInfo('skill_book')}
                        title="Panduan Sumber & Kegunaan"
                        className="relative h-12 w-12 shrink-0 rounded-xl border border-sky-500/50 bg-black/75 p-1 hover:border-amber-400"
                      >
                        <img src={ITEM_ICONS.skill_book} alt="Kitab Jurus Murim" className="h-full w-full object-contain" />
                        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                          <Info className="h-2 w-2" />
                        </span>
                      </button>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-200">Kitab Jurus Murim</span>
                          <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold text-sky-300">
                            ×{(state.skillBooks ?? 0).toLocaleString('id-ID')}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-300">Naikkan level Jurus S1–S3 Hero hingga Lv.10.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => g.setActiveTab('heroes')}
                      className="btn-murim-obsidian min-h-[32px] w-full rounded-lg text-[10px] font-bold text-sky-200"
                    >
                      Upgrade Jurus Hero
                    </button>
                  </div>

                  {/* Relic Chest Ticket */}
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-purple-500/50 bg-black/55 p-3">
                    <div className="flex items-start gap-2.5">
                      <div className="h-12 w-12 shrink-0 rounded-xl border border-purple-400/60 bg-black/75 p-1">
                        <img src={ITEM_ICONS.relic_chest} alt="Tiket Relik" className="h-full w-full object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-purple-200">Tiket Peti Suplai</span>
                          <span className="rounded bg-black/70 px-1.5 text-[10px] font-bold text-purple-300">
                            ×{state.relicChest.tickets}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-zinc-300">Pity Jackpot: {state.relicChest.pity}/10 tarik.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => g.setModal('relic', true)}
                      className="btn-murim-obsidian min-h-[32px] w-full rounded-lg text-[10px] font-bold text-purple-200"
                    >
                      Buka Peti Suplai
                    </button>
                  </div>

                  {/* Hero Shards */}
                  {HEROES.map((hero) => {
                    const entry = state.heroAwakening[hero.id] ?? { stars: 1, shards: 0 };
                    return (
                      <div key={hero.id} className="flex items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-black/55 p-3">
                        <img src={hero.portrait} alt={hero.name} className="h-11 w-11 shrink-0 rounded-xl border border-amber-400/50 object-cover bg-black" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#f2ece1] truncate">Shard {hero.name}</div>
                          <div className="text-[10px] text-amber-300">★{entry.stars} · Milik: <strong>{entry.shards}</strong></div>
                        </div>
                        <button
                          type="button"
                          onClick={() => g.setActiveTab('heroes')}
                          className="btn-murim-obsidian rounded-lg px-2 py-1 text-[9px] font-bold"
                        >
                          Awaken
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

const StatRow: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="flex items-center justify-between rounded bg-zinc-950/75 px-1.5 py-0.5">
    <span className="text-zinc-400">{label}</span>
    <span className={`font-bold ${accent ? 'text-emerald-300' : 'text-zinc-100'}`}>{value}</span>
  </div>
);
