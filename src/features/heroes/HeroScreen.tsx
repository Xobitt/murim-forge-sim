import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Flame,
  Gem,
  Gift,
  Hammer,
  Info,
  Layers,
  Lock,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  AWAKENING_STAT_MULTIPLIERS,
  FACTIONS,
  GEM_FORMATION_MAP,
  GEM_META,
  HEROES,
  HERO_MAP,
  INNER_ART_MAP,
  ITEM_ICONS,
  MAX_HERO_STARS,
  MAX_SKILL_LEVEL,
  QI_ELEMENT_META,
  QI_REACTIONS,
  RARITY_META,
  ROLE_MAP,
  ROLES,
  SET_MAP,
  SKILL_KIT_MAP,
  SLOT_LABELS,
  SLOT_ORDER,
  SQUAD_UNLOCK_CONFIG,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL_MAP,
  WEAPON_CLASS_META,
  buildEquipmentCpMap,
  canHeroEquipItem,
  computeAllHeroStats,
  computeHeroStats,
  computeStatOverflowBonuses,
  createEquipmentFilter,
  evaluateSquadFormation,
  evaluateSquadSynergiesPure,
  filterAndSortEquipment,
  findHeroSquadAssignment,
  getAwakeningStatMultiplier,
  getEquipmentRecommendationPure,
  getGemStatLabel,
  getHeroAwakeningInfo,
  getHeroBuildProfile,
  getHeroEquippedInnerArt,
  getHeroRequiredWeaponClass,
  getHeroSkillLevels,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemPowerScore,
  getRoleCombatProfile,
  getSkillEffectiveValues,
  getSkillScaleLabel,
  getSkillUpgradeCost,
  getSquadFrontHeroIds,
  groupEquipmentDisplayEntries,
  inferSubStatGrade,
  scoreItemForHeroPure,
  shouldOfferEquipInheritance,
  type EquipInheritanceSuggestion,
  type EquipmentFilterState,
  type EquipmentSortBy,
} from '../../core/engine';
import type { CraftedItem, HeroDamageType, HeroDef, HeroFactionId, HeroRoleId, QiReactionId, RarityId, SlotId, SquadId } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { FormationBadge, RoleBadge } from '../../components/EnemyPortrait';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import {
  ItemIcon,
  getEnhanceBadgeClass,
  getRaritySlotClass,
  getTierBadgeClass,
} from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { GearComparePanel } from '../../components/GearComparePanel';
import { HeroArtifactLegionPanel, HeroMeridianPillPanel } from './HeroProgressionPanels';
import { EquipInheritModal } from './EquipInheritModal';
import { InnerArtSlotPanel } from './InnerArtSlotPanel';
import {
  HeroFactionBadge,
  HeroPathBadge,
  HeroRarityBadge,
  HeroStarBadge,
  SquadSlotEditor,
  getHeroRarityFrameClass,
} from './SquadSlotEditor';

/** Dedicated Tab 3: Full management of 18 Heroes, 1 Main Squad × 6 Free Slots + 3 Presets, 6 gear slots & 10-Star Awakening */
export const HeroScreen: React.FC = () => {
  const g = useGame();
  const { state } = g;

  const activeSquadId: SquadId = 1;
  const [rosterView, setRosterView] = useState<'squad' | 'all'>('squad');
  const [rosterGroupBy, setRosterGroupBy] = useState<'all' | 'role' | 'faction'>('all');
  const [rosterRoleFilter, setRosterRoleFilter] = useState<HeroRoleId | 'all'>('all');
  const [rosterFactionFilter, setRosterFactionFilter] = useState<HeroFactionId | 'all'>('all');
  const [rosterPathFilter, setRosterPathFilter] = useState<HeroDamageType | 'all'>('all');
  const [selectedHeroId, setSelectedHeroId] = useState<string>('kael');
  const [detailTab, setDetailTab] = useState<'gear' | 'skills' | 'meridian' | 'artifact'>('gear');
  const [equipSlot, setEquipSlot] = useState<SlotId | null>(null);
  const [inspectedCandidateId, setInspectedCandidateId] = useState<string | null>(null);
  const [pendingEquipInherit, setPendingEquipInherit] = useState<{
    heroId: string;
    heroName: string;
    slot: SlotId;
    donorItem: CraftedItem;
    candidateItem: CraftedItem;
    suggestion: EquipInheritanceSuggestion;
  } | null>(null);

  useEffect(() => {
    setInspectedCandidateId(null);
    if (!equipSlot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEquipSlot(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [equipSlot, selectedHeroId]);

  const squads = state.squads ?? [];
  const activeSquad = squads[0];
  const squadHeroIds = activeSquad?.heroIds ?? SQUAD_UNLOCK_CONFIG[1].defaultHeroIds;
  const squadFrontIds = useMemo(
    () => (activeSquad ? getSquadFrontHeroIds(activeSquad) : []),
    [activeSquad],
  );
  const squadHeroes = useMemo(
    () => squadHeroIds.map((id) => HERO_MAP[id]).filter(Boolean),
    [squadHeroIds],
  );
  const displayedHeroes = useMemo(() => {
    if (rosterView === 'squad') return squadHeroes;
    return HEROES.filter((h) => {
      if (rosterRoleFilter !== 'all' && h.roleId !== rosterRoleFilter) return false;
      if (rosterFactionFilter !== 'all' && h.faction !== rosterFactionFilter) return false;
      if (rosterPathFilter !== 'all' && h.damageType !== rosterPathFilter) return false;
      return true;
    });
  }, [rosterFactionFilter, rosterPathFilter, rosterRoleFilter, rosterView, squadHeroes]);

  const groupedSidebarHeroes = useMemo((): { key: string; title: string; color: string; heroes: HeroDef[] }[] => {
    if (rosterView === 'squad' || rosterGroupBy === 'all') {
      return [{ key: 'flat', title: '', color: '#fbbf24', heroes: displayedHeroes }];
    }
    if (rosterGroupBy === 'role') {
      return ROLES.map((r) => ({
        key: r.id,
        title: r.name,
        color: r.color,
        heroes: displayedHeroes.filter((h) => h.roleId === r.id),
      })).filter((sec) => sec.heroes.length > 0);
    }
    return FACTIONS.map((f) => ({
      key: f.id,
      title: f.shortName,
      color: f.color,
      heroes: displayedHeroes.filter((h) => h.faction === f.id),
    })).filter((sec) => sec.heroes.length > 0);
  }, [displayedHeroes, rosterGroupBy, rosterView]);

  const squadFormation = useMemo(
    () => evaluateSquadFormation(squadHeroIds, squadFrontIds),
    [squadFrontIds, squadHeroIds],
  );
  const squadSynergies = useMemo(
    () => evaluateSquadSynergiesPure(squadHeroIds),
    [squadHeroIds],
  );
  const busyHeroIds = useMemo(
    () => new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds)),
    [state.expeditions],
  );

  const allHeroStats = useMemo(
    () => computeAllHeroStats(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.inventory,
      state.heroLoadouts,
      state.heroAwakening,
      state.squads,
      state.heroMeridians,
      state.heroPillsConsumed,
      state.innerArts,
      state.artifacts,
      state.sect,
      state.codex,
      state.clearedDungeons,
      state.abyssTower.highestFloor,
      state.activeTitleId,
    ],
  );

  const selectedHero = HERO_MAP[selectedHeroId] ?? squadHeroes[0] ?? HEROES[0];
  const selectedAssignment = findHeroSquadAssignment(squads, selectedHero.id);
  const heroStats = allHeroStats[selectedHero.id] ?? computeHeroStats(state, selectedHero.id);
  const heroOverflow = computeStatOverflowBonuses(
    heroStats.effectAccPct,
    heroStats.qiGainPct,
    selectedHero.roleId,
  );
  const assassinCritOverflowCd =
    selectedHero.roleId === 'assassin' && heroStats.crit > 100
      ? Math.min(50, Math.round((heroStats.crit - 100) * 0.5))
      : 0;
  const spdOverflowCd =
    heroStats.spd > 477 ? Math.min(25, Math.round((heroStats.spd - 477) * 0.08)) : 0;
  const heroRoleProfile = getRoleCombatProfile(selectedHero.roleId);
  const reqWeaponMeta = WEAPON_CLASS_META[getHeroRequiredWeaponClass(selectedHero.id)];
  const heroAwk = getHeroAwakeningInfo(state, selectedHero.id);
  const heroSkillKit = SKILL_KIT_MAP[selectedHero.id];
  const heroSkillLevels = getHeroSkillLevels(state, selectedHero.id);
  const heroQiMeta = QI_ELEMENT_META[selectedHero.qiElement ?? 'bara'];
  const canAwaken = heroAwk.stars < MAX_HERO_STARS && heroAwk.shards >= heroAwk.costNext;
  const heroLoadout = state.heroLoadouts[selectedHero.id] ?? {};
  const equippedItemCount = SLOT_ORDER.filter((s) => !!heroLoadout[s]).length;
  const isSelectedBusy = busyHeroIds.has(selectedHero.id);

  // Real parallel CP preview for next Awakening star (★0 -> ★10)
  const nextStarLevel = Math.min(MAX_HERO_STARS, heroAwk.stars + 1);
  const curAwkMult = getAwakeningStatMultiplier(heroAwk.stars);
  const nextAwkMult = getAwakeningStatMultiplier(nextStarLevel);
  const nextStarCp = useMemo(() => {
    if (heroAwk.stars >= MAX_HERO_STARS) return heroStats.cp;
    const previewState = {
      ...state,
      heroAwakening: {
        ...state.heroAwakening,
        [selectedHero.id]: { stars: nextStarLevel, shards: heroAwk.shards },
      },
    };
    return computeHeroStats(previewState, selectedHero.id).cp;
  }, [heroAwk.shards, heroAwk.stars, heroStats.cp, nextStarLevel, selectedHero.id, state]);

  const [gearFilter, setGearFilter] = useState<EquipmentFilterState>(() =>
    createEquipmentFilter({ stackDuplicates: true }),
  );
  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const equippedSlotItem: CraftedItem | null = useMemo(() => {
    if (!equipSlot) return null;
    const id = heroLoadout[equipSlot];
    return id ? state.inventory.find((i) => i.id === id) ?? null : null;
  }, [equipSlot, heroLoadout, state.inventory]);

  const equippedSlotCp = equippedSlotItem ? (cpMap.get(equippedSlotItem.id) ?? getItemPowerScore(equippedSlotItem)) : 0;

  const slotCandidateEntries = useMemo(() => {
    if (!equipSlot) return [];
    const pool = state.inventory.filter(
      (it) => it.slot === equipSlot && !it.equippedBy && canHeroEquipItem(selectedHero.id, it),
    );
    const sorted = filterAndSortEquipment(
      pool,
      { ...gearFilter, slot: 'all', status: 'all', matchHeroId: selectedHero.id },
      { cpMap, matchHeroId: selectedHero.id },
    );
    return groupEquipmentDisplayEntries(sorted, gearFilter.stackDuplicates, cpMap, selectedHero.id);
  }, [cpMap, equipSlot, gearFilter, selectedHero.id, state.inventory]);

  const candidateMatchMap = useMemo(() => {
    const m = new Map<string, ReturnType<typeof scoreItemForHeroPure>>();
    for (const e of slotCandidateEntries) {
      m.set(e.item.id, scoreItemForHeroPure(e.item, selectedHero.id));
    }
    return m;
  }, [selectedHero.id, slotCandidateEntries]);

  const inspectedCandidate: CraftedItem | null = useMemo(() => {
    if (!inspectedCandidateId) return null;
    return slotCandidateEntries.find((e) => e.item.id === inspectedCandidateId)?.item ?? null;
  }, [inspectedCandidateId, slotCandidateEntries]);

  const handleQuickEquip = useCallback(
    (itemId: string) => {
      if (!equipSlot) return;
      const candidate = state.inventory.find((i) => i.id === itemId);
      const suggestion = shouldOfferEquipInheritance(equippedSlotItem, candidate);
      if (equippedSlotItem && candidate && suggestion) {
        setPendingEquipInherit({
          heroId: selectedHero.id,
          heroName: selectedHero.name,
          slot: equipSlot,
          donorItem: equippedSlotItem,
          candidateItem: candidate,
          suggestion,
        });
        return;
      }
      g.handleEquipItem(selectedHero.id, equipSlot, itemId);
      setEquipSlot(null);
    },
    [equipSlot, equippedSlotItem, g, selectedHero.id, selectedHero.name, state.inventory],
  );

  const handleCandidateClick = useCallback(
    (itemId: string) => {
      if (equippedSlotItem) {
        // Click once to compare side-by-side; click again on already-selected item to equip/inherit immediately!
        if (inspectedCandidateId === itemId) {
          handleQuickEquip(itemId);
        } else {
          setInspectedCandidateId(itemId);
        }
        return;
      }
      handleQuickEquip(itemId);
    },
    [equippedSlotItem, handleQuickEquip, inspectedCandidateId],
  );

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 md:grid-cols-[245px_1fr] lg:grid-cols-[290px_1fr] min-h-0 overflow-hidden">
      {/* Left: Main 6-Slot Squad vs All 18 Heroes Roster (with Grouping + Path/Faction Filters) */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-2.5 min-h-0">
        {/* 1-Click Paviliun Gacha Shortcut */}
        <button
          type="button"
          onClick={() => g.setModal('gacha', true)}
          className="btn-murim-obsidian flex items-center justify-between gap-1.5 rounded-xl border border-amber-400/55 bg-amber-950/35 px-2.5 py-1.5 text-[10px] font-bold text-amber-200 hover:border-amber-300 shrink-0"
        >
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            Paviliun Gacha
          </span>
          <span className="rounded bg-black/70 px-1.5 py-0.2 text-[9px] text-amber-300">
            {state.heroSeals ?? 0} Segel
          </span>
        </button>

        {/* Toggle Main Squad (6) vs All 18 Heroes Roster */}
        <div className="grid grid-cols-2 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setRosterView('squad')}
            className={`rounded-lg border py-1.5 text-[10px] font-bold ${
              rosterView === 'squad'
                ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            Regu Utama ({squadHeroes.length}/6)
          </button>
          <button
            type="button"
            onClick={() => setRosterView('all')}
            className={`rounded-lg border py-1.5 text-[10px] font-bold ${
              rosterView === 'all'
                ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            Semua ({HEROES.length})
          </button>
        </div>

        {rosterView === 'all' && (
          <div className="space-y-1 shrink-0">
            {/* Grouping + Path row */}
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="inline-flex rounded-md border border-zinc-800 bg-black/55 p-0.5 text-[8px] font-bold">
                {(
                  [
                    ['all', 'Semua'],
                    ['role', 'Role'],
                    ['faction', 'Faksi'],
                  ] as ['all' | 'role' | 'faction', string][]
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRosterGroupBy(m)}
                    className={`rounded px-1.5 py-0.5 ${
                      rosterGroupBy === m ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="inline-flex gap-0.5 text-[8px] font-bold">
                {(
                  [
                    ['all', 'All'],
                    ['physical', 'Fisik'],
                    ['qi', 'Qi'],
                  ] as [HeroDamageType | 'all', string][]
                ).map(([p, lbl]) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setRosterPathFilter(p)}
                    className={`rounded border px-1.5 py-0.5 ${
                      rosterPathFilter === p
                        ? p === 'qi'
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : p === 'physical'
                            ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                            : 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Role filter pills */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setRosterRoleFilter('all')}
                className={`rounded border px-1.5 py-0.5 text-[8px] font-bold ${
                  rosterRoleFilter === 'all'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400'
                }`}
              >
                Semua
              </button>
              {ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRosterRoleFilter(r.id)}
                  className={`rounded border px-1.5 py-0.5 text-[8px] font-bold ${
                    rosterRoleFilter === r.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>

            {/* 3 Faction filter pills */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setRosterFactionFilter('all')}
                className={`rounded border px-1.5 py-0.5 text-[8px] font-bold ${
                  rosterFactionFilter === 'all'
                    ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400'
                }`}
              >
                3 Faksi
              </button>
              {FACTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRosterFactionFilter(f.id)}
                  className={`rounded border px-1.5 py-0.5 text-[8px] font-bold ${
                    rosterFactionFilter === f.id ? f.badgeCls : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  {f.shortName}
                </button>
              ))}
            </div>
          </div>
        )}

        {rosterView === 'squad' && (
          squadFormation.isPenalty ? (
            <FormationBadge formation={squadFormation} showDetail />
          ) : (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-2 py-1.5 space-y-1 text-[9px] shrink-0">
              <div className="flex items-center justify-between gap-1 font-bold text-amber-200">
                <span>Sinergi Regu 6-Slot</span>
                <span className="text-[8.5px] text-emerald-300">
                  Depan {squadFormation.frontCount} · Belakang {squadFormation.backCount}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {squadSynergies.roleSynergies.map((rs) => (
                  <span
                    key={rs.id}
                    title={rs.effectLabel}
                    className="rounded border px-1.5 py-0.2 text-[8px] font-bold"
                    style={{ borderColor: `${rs.color}77`, color: rs.color, backgroundColor: `${rs.color}18` }}
                  >
                    {rs.name}
                  </span>
                ))}
                {squadSynergies.factionSynergies.map((fs) => (
                  <span
                    key={fs.factionId}
                    title={fs.effectLabel}
                    className="rounded border px-1.5 py-0.2 text-[8px] font-bold"
                    style={{ borderColor: `${fs.color}77`, color: fs.color, backgroundColor: `${fs.color}18` }}
                  >
                    {fs.shortName} {fs.tier}/6
                  </span>
                ))}
                {squadSynergies.roleSynergies.length === 0 && squadSynergies.factionSynergies.length === 0 && (
                  <span className="text-[8.5px] text-zinc-400">
                    Pasang 6 Role berbeda atau 2/4/6 Faksi sama untuk mengaktifkan Sinergi.
                  </span>
                )}
              </div>
            </div>
          )
        )}
        <div className="flex-1 space-y-2 overflow-y-auto pr-0.5 min-h-0">
          {groupedSidebarHeroes.map((sec) => (
            <div key={sec.key} className="space-y-1.5">
              {sec.title && (
                <div
                  className="sticky top-0 z-10 rounded bg-zinc-950/95 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider border-b border-zinc-800"
                  style={{ color: sec.color }}
                >
                  {sec.title} ({sec.heroes.length})
                </div>
              )}
              {sec.heroes.map((hero) => {
                const st = allHeroStats[hero.id] ?? computeHeroStats(state, hero.id);
                const awk = getHeroAwakeningInfo(state, hero.id);
                const readyAwk = awk.stars < MAX_HERO_STARS && awk.shards >= awk.costNext;
                const isBusy = busyHeroIds.has(hero.id);
                const isActive = selectedHero.id === hero.id;
                const assign = findHeroSquadAssignment(squads, hero.id);
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => setSelectedHeroId(hero.id)}
                    className={`relative flex w-full items-center gap-2 rounded-xl border p-2 text-left transition-all ${
                      isActive
                        ? 'border-amber-400 bg-amber-950/40'
                        : awk.isLocked
                          ? 'border-zinc-800/80 bg-black/40 opacity-75 hover:border-amber-500/45'
                          : 'border-zinc-800/90 bg-black/45 hover:border-amber-500/45'
                    }`}
                  >
                    {readyAwk && (
                      <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-400" />
                    )}
                    <div
                      className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 bg-black ${getHeroRarityFrameClass(hero.rarityTier)}`}
                    >
                      <img
                        src={hero.portrait}
                        alt={hero.name}
                        className={`h-full w-full object-cover object-top ${awk.isLocked ? 'grayscale opacity-55' : ''}`}
                      />
                      <span
                        className={`absolute left-0 top-0 rounded-br px-1 text-[6.5px] font-black tracking-wider ${
                          (hero.rarityTier ?? 'SSR') === 'SSR'
                            ? 'bg-amber-500 text-zinc-950'
                            : 'bg-purple-600 text-white'
                        }`}
                      >
                        {hero.rarityTier ?? 'SSR'}
                      </span>
                      {isBusy && (
                        <span className="absolute inset-x-0 bottom-0 bg-sky-600/90 text-center text-[7px] font-bold text-white">
                          RAID
                        </span>
                      )}
                      {awk.isLocked && (
                        <span className="absolute inset-x-0 bottom-0 bg-zinc-900/90 text-center text-[7px] font-bold text-amber-300">
                          {awk.shards}/30
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="truncate font-display text-xs font-bold text-[#f2ece1]">{hero.name}</span>
                          <HeroRarityBadge rarityTier={hero.rarityTier} compact />
                        </div>
                        {rosterView === 'all' && (
                          <span className="shrink-0 rounded bg-zinc-900 px-1 py-0.2 text-[8px] font-bold text-zinc-400">
                            {awk.isLocked ? 'Terkunci' : assign ? `S${assign.slotIndex + 1}` : 'Cadangan'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-0.5">
                        <RoleBadge roleId={hero.roleId} compact />
                        <HeroPathBadge damageType={hero.damageType} compact />
                        <HeroFactionBadge factionId={hero.faction} compact />
                      </div>
                      <div className="mt-0.5 truncate text-[8px] text-sky-200/85 font-semibold">
                        {hero.specialtyTag}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                        <span className="font-bold text-amber-300">
                          {awk.isLocked ? `Rekrut ${awk.shards}/30` : `CP ${st.cp.toLocaleString('id-ID')}`}
                        </span>
                        <HeroStarBadge stars={awk.stars} compact />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => g.setModal('codex', true)}
            className="btn-murim-obsidian relative inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl text-[10px] font-bold text-amber-200"
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-300" />
            <span>Koleksi</span>
            {g.codexSummary.claimableCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[8px] font-black text-white">
                {g.codexSummary.claimableCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => g.setModal('relic', true)}
            className="btn-murim-obsidian inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl text-[10px] font-bold text-purple-200"
          >
            <Gift className="h-3.5 w-3.5 text-purple-300" />
            <span>Relik ({state.relicChest.tickets})</span>
          </button>
        </div>
      </aside>

      {/* Right: Hero Detail Stage */}
      <section className="obsidian-glass murim-ornate relative flex flex-col gap-2.5 overflow-y-auto rounded-2xl border border-amber-500/35 p-3 min-h-0">
        <AmbientParticles variant="altar" />

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col gap-2.5">
          {/* Free 4-Slot Tactical Squad Editor + 3 Presets */}
          <SquadSlotEditor
            state={state}
            activeSquadId={activeSquadId}
            selectedHeroId={selectedHero.id}
            allHeroStats={allHeroStats}
            onSelectHero={setSelectedHeroId}
            onSetSlot={g.handleSetSquadSlot}
            onSavePreset={g.handleSaveSquadPreset}
            onApplyPreset={g.handleApplySquadPreset}
          />

          {/* Top Row: Portrait + 6 Interactive Equipment Slots */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[1.05fr_1fr]">
            {/* Portrait & Identity Card */}
            <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-black/50 p-3">
              <div
                className={`relative h-24 w-20 shrink-0 overflow-hidden rounded-2xl border-2 bg-black sm:h-28 sm:w-24 ${getHeroRarityFrameClass(selectedHero.rarityTier)}`}
              >
                <img
                  src={selectedHero.portrait}
                  alt={selectedHero.name}
                  className="h-full w-full object-cover object-top"
                />
                <span
                  className={`absolute left-0 top-0 rounded-br-lg px-1.5 py-0.5 text-[8.5px] font-black tracking-wider ${
                    (selectedHero.rarityTier ?? 'SSR') === 'SSR'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'bg-purple-600 text-white'
                  }`}
                >
                  {selectedHero.rarityTier ?? 'SSR'}
                </span>
                {isSelectedBusy && (
                  <span className="absolute inset-x-0 bottom-0 bg-sky-600/90 py-0.5 text-center text-[8px] font-bold text-white">
                    SEDANG MISI
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="font-display text-base font-bold text-amber-200 sm:text-lg">
                    {selectedHero.name}
                  </h2>
                  <HeroRarityBadge rarityTier={selectedHero.rarityTier} />
                  <RoleBadge roleId={selectedHero.roleId} showPosition />
                  <HeroPathBadge damageType={selectedHero.damageType} />
                  <HeroFactionBadge factionId={selectedHero.faction} />
                  <span
                    title={heroQiMeta.desc}
                    className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${heroQiMeta.bgCls}`}
                  >
                    Qi {heroQiMeta.name}
                  </span>
                  <span className="rounded-md border border-amber-400/40 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                    {heroAwk.isLocked
                      ? 'Terkunci (★0)'
                      : selectedAssignment
                        ? `Regu Utama · Slot ${selectedAssignment.slotIndex + 1}`
                        : 'Cadangan'}
                  </span>
                </div>
                <div className="text-[10px] text-zinc-400">
                  {selectedHero.title} · <strong className="text-sky-200">{selectedHero.specialtyTag}</strong>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
                  <span className="rounded border border-zinc-700/80 bg-zinc-900/80 px-1.5 py-0.5 text-zinc-200">
                    Atribut: <strong className="text-amber-300">{heroRoleProfile.primaryStatsLabel}</strong>
                  </span>
                  <span
                    className="rounded border px-1.5 py-0.5 font-bold"
                    style={{
                      borderColor: `${reqWeaponMeta.color}66`,
                      color: reqWeaponMeta.color,
                      backgroundColor: `${reqWeaponMeta.color}16`,
                    }}
                  >
                    Senjata Wajib: {reqWeaponMeta.name}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg font-black text-amber-300 sm:text-xl">
                    CP {heroStats.cp.toLocaleString('id-ID')}
                  </span>
                  <HeroStarBadge stars={heroAwk.stars} />
                  <span className="text-[10px] font-bold text-zinc-300">
                    (×{curAwkMult.toFixed(2)})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <div
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-semibold ${
                      heroAwk.passiveActive
                        ? 'border-emerald-500/45 bg-emerald-950/45 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
                    }`}
                  >
                    <Sparkles className="h-3 w-3 shrink-0" />
                    Pasif: {heroAwk.passiveLabel} {!heroAwk.passiveActive && '(★2)'}
                  </div>
                  {heroAwk.squadAuraActive && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/45 px-2 py-0.5 text-[9px] font-semibold text-amber-200">
                      <Award className="h-3 w-3 shrink-0" />
                      {heroAwk.squadAuraLabel}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 6 Interactive Equipment Slots */}
            <div className="rounded-2xl border border-amber-500/30 bg-black/50 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 font-display text-xs font-bold text-amber-200">
                  <Shield className="h-3.5 w-3.5" /> Gear ({equippedItemCount}/6)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      g.handleAutoEquipHero(selectedHero.id);
                      g.pushToast(`${selectedHero.name} dilengkapi gear terbaik!`, 'jade');
                    }}
                    className="btn-murim-jade inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold"
                  >
                    <Wand2 className="h-3 w-3" /> Auto-Equip
                  </button>
                  <button
                    type="button"
                    disabled={equippedItemCount === 0}
                    onClick={() => {
                      g.handleUnequipAllHero(selectedHero.id);
                      g.pushToast(`Seluruh gear ${selectedHero.name} dilepas.`, 'amber');
                    }}
                    className="btn-murim-obsidian inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-rose-200 disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" /> Lepas Semua
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {SLOT_ORDER.map((slot) => {
                  const itemId = heroLoadout[slot];
                  const item = itemId ? state.inventory.find((i) => i.id === itemId) : undefined;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setEquipSlot(slot)}
                      title={`${SLOT_LABELS[slot]}${item ? `: ${item.name} (+${item.enhanceLevel})` : ' (Kosong — ketuk untuk pasang)'}`}
                      className={`rpg-slot relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-xl border p-1 transition-all ${
                        item
                          ? `${getRaritySlotClass(item.rarity)} hover:scale-105`
                          : 'border-dashed border-zinc-700 hover:border-amber-400/70'
                      }`}
                    >
                      {item ? (
                        <>
                          <ItemIcon icon={item.icon} tint={item.tint} alt={item.name} className="h-[68%] w-[68%]" />
                          <span className={`absolute bottom-0.5 left-0.5 rounded border px-0.5 text-[6.5px] font-black leading-tight ${getTierBadgeClass(item.tier)}`}>
                            T{item.tier}
                          </span>
                          {item.enhanceLevel > 0 && (
                            <span className={`absolute right-0.5 top-0.5 rounded border px-0.5 text-[7px] font-black leading-tight ${getEnhanceBadgeClass(item.enhanceLevel)}`}>
                              +{item.enhanceLevel}
                            </span>
                          )}
                          {(item.stars ?? 0) > 0 && (
                            <span
                              className={`absolute bottom-0.5 right-0.5 rounded px-0.5 text-[7px] font-bold ${
                                (item.stars ?? 0) >= 4 ? 'bg-rose-950/95 text-rose-200' : 'bg-black/90 text-amber-300'
                              }`}
                            >
                              ★{item.stars}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="px-0.5 text-center text-[9px] font-semibold text-zinc-400 leading-tight">
                          {SLOT_LABELS[slot]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-[9px] text-zinc-400 text-center">
                Ketuk slot untuk Inspeksi, Upgrade langsung ke Bengkel, Ganti, atau Lepas
              </p>
            </div>
          </div>

          {/* Slot #7: Adaptive Modular Passive — Kitab Seni Dalam (Nei Gong T1-T5) */}
          <InnerArtSlotPanel
            state={state}
            heroId={selectedHero.id}
            onEquipInnerArt={g.handleEquipInnerArt}
            onEquipBestInnerArt={g.handleEquipBestInnerArt}
            onUnequipInnerArt={g.handleUnequipInnerArt}
            onUpgradeInnerArt={g.handleUpgradeInnerArt}
            onOpenWorkshopRelic={() => {
              g.setForgeSubTab('socket');
              g.setActiveTab('forge');
            }}
          />

          {/* Clean 4-Tab Sub-Panel Switcher: Awakening | Jurus (S1–S4) | Kultivasi & Pil | Pusaka Regu */}
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => setDetailTab('gear')}
              className={`inline-flex min-h-[36px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold transition-all ${
                detailTab === 'gear'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <Shield className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Awakening</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('skills')}
              className={`inline-flex min-h-[36px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold transition-all ${
                detailTab === 'skills'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Jurus (S1–S4)</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('meridian')}
              className={`inline-flex min-h-[36px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold transition-all ${
                detailTab === 'meridian'
                  ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Kultivasi &amp; Pil</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('artifact')}
              className={`inline-flex min-h-[36px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold transition-all ${
                detailTab === 'artifact'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              <Award className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Pusaka Regu</span>
            </button>
          </div>

          {detailTab === 'gear' && (
            <>
          {/* Middle Row: Grouped RPG Stats (Serangan vs Pertahanan & Utilitas) + Active Set Bonuses */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[1.35fr_0.95fr]">
            <div className="rounded-2xl border border-zinc-800 bg-black/50 p-3 space-y-2.5">
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 font-display text-[11px] font-bold text-rose-300">
                  <span className="inline-flex items-center gap-1">
                    <Swords className="h-3.5 w-3.5" /> 5 Atribut Induk &amp; Stat Serangan
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-semibold text-amber-300/90">
                      Koef. DMG: ×{heroRoleProfile.dmgCoef.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => g.openStatGuide(heroRoleProfile.primaryAttr, selectedHero.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/45 px-2 py-0.5 text-[9px] font-bold text-amber-200 hover:border-amber-300"
                    >
                      <BookOpen className="h-3 w-3" /> Panduan Stat &amp; Build
                    </button>
                  </div>
                </div>
                <div className="mb-1.5 grid grid-cols-5 gap-1">
                  <StatPill
                    compact
                    label="VIT"
                    value={heroStats.vit.toLocaleString('id-ID')}
                    color="#38bdf8"
                    tip="Daya Tahan (Utama Pelindung): menambah HP, DEF, Blokir% & Perisai Tim. Klik untuk panduan lengkap."
                    onClick={() => g.openStatGuide('vit', selectedHero.id)}
                  />
                  <StatPill
                    compact
                    label="STR"
                    value={heroStats.str.toLocaleString('id-ID')}
                    color="#f97316"
                    tip="Tenaga (Utama Pejuang): menambah ATK Fisik & HP. Klik untuk panduan lengkap."
                    onClick={() => g.openStatGuide('str', selectedHero.id)}
                  />
                  <StatPill
                    compact
                    label="AGI"
                    value={heroStats.agi.toLocaleString('id-ID')}
                    color="#c084fc"
                    tip="Kelincahan (Utama Pembunuh): menambah ATK, CRIT, SPD & Hindaran. Klik untuk panduan lengkap."
                    onClick={() => g.openStatGuide('agi', selectedHero.id)}
                  />
                  <StatPill
                    compact
                    label="INT"
                    value={heroStats.int.toLocaleString('id-ID')}
                    color="#fb7185"
                    tip="Daya Qi (Utama Penghancur/Pengendali): menambah ATK Qi, Skill DMG% & Akurasi Efek%. Klik untuk panduan lengkap."
                    onClick={() => g.openStatGuide('int', selectedHero.id)}
                  />
                  <StatPill
                    compact
                    label="SPI"
                    value={heroStats.spi.toLocaleString('id-ID')}
                    color="#34d399"
                    tip="Daya Roh (Utama Tabib): menambah Healing Power%, Overheal Perisai & Isi Qi%. Klik untuk panduan lengkap."
                    onClick={() => g.openStatGuide('spi', selectedHero.id)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  <StatPill
                    label={heroStats.damagePath === 'physical' ? 'P.ATK ★' : 'P.ATK (0 CP)'}
                    value={(heroStats.pAtk ?? heroStats.atk).toLocaleString('id-ID')}
                    color={heroStats.damagePath === 'physical' ? '#fb923c' : '#71717a'}
                    dimmed={heroStats.damagePath !== 'physical'}
                    tip={
                      heroStats.damagePath === 'physical'
                        ? 'JALUR UTAMA HERO (Fisik): dipakai seluruh jurus serangan & dihitung penuh ke CP.'
                        : 'NON-JALUR (0 CP): Hero ini memakai Jalur Qi (M.ATK). Angka P.ATK muncul karena gear adaptif, tetapi bernilai 0 CP & tidak dipakai jurus.'
                    }
                    onClick={() => g.openStatGuide('pAtk', selectedHero.id)}
                  />
                  <StatPill
                    label={heroStats.damagePath === 'magic' ? 'M.ATK ★' : 'M.ATK (0 CP)'}
                    value={(heroStats.mAtk ?? heroStats.atk).toLocaleString('id-ID')}
                    color={heroStats.damagePath === 'magic' ? '#38bdf8' : '#71717a'}
                    dimmed={heroStats.damagePath !== 'magic'}
                    tip={
                      heroStats.damagePath === 'magic'
                        ? 'JALUR UTAMA HERO (Qi/Magic): dipakai seluruh jurus serangan & dihitung penuh ke CP.'
                        : 'NON-JALUR (0 CP): Hero ini memakai Jalur Fisik (P.ATK). Angka M.ATK muncul karena gear adaptif, tetapi bernilai 0 CP & tidak dipakai jurus.'
                    }
                    onClick={() => g.openStatGuide('mAtk', selectedHero.id)}
                  />
                  <StatPill
                    label="CRIT"
                    value={`${heroStats.crit}%`}
                    subTag={
                      assassinCritOverflowCd > 0
                        ? `+${assassinCritOverflowCd}% CD`
                        : heroStats.crit > 100
                          ? 'Ef ≤100%'
                          : undefined
                    }
                    subTagTone={assassinCritOverflowCd > 0 ? 'emerald' : 'neutral'}
                    color="#fbbf24"
                    tip={
                      assassinCritOverflowCd > 0
                        ? `Raw CRIT ${heroStats.crit}% (peluang akhir maks 100% setelah potong Anti-Crit musuh). Pasif Pembunuh AKTIF: kelebihan CRIT dikonversi menjadi +${assassinCritOverflowCd}% Crit DMG di pertarungan (maks +50% di kelebihan +100% CRIT bersih)!`
                        : 'Raw CRIT (boleh >100%): dikurangi Anti-Crit musuh dulu, lalu peluang akhir dibatasi maks 100% di battle (kelebihan Pembunuh dikonversi ke Crit DMG).'
                    }
                    onClick={() => g.openStatGuide('crit', selectedHero.id)}
                  />
                  <StatPill
                    label="CRIT DMG"
                    value={`${heroStats.critDmg}%`}
                    color="#f97316"
                    tip="Pengali damage kritis tanpa cap mati di battle (CP soft-cap 500%). Klik untuk detail sumber."
                    onClick={() => g.openStatGuide('critDmg', selectedHero.id)}
                  />
                  <StatPill label="Skill DMG" value={`+${heroStats.skillDmgPct}%`} color="#f43f5e" tip="Memperkuat damage Jurus Aktif (S2) & Ultimate (S3)." onClick={() => g.openStatGuide('skillDmgPct', selectedHero.id)} />
                  <StatPill
                    label="Penetrasi"
                    value={`${heroStats.armorPen}%`}
                    subTag={heroStats.armorPen > 85 ? 'Ef ≤85%' : undefined}
                    color="#fb923c"
                    tip="Raw Penetrasi (boleh >85%): menembus Zirah musuh dulu sebagai bantalan, lalu penetrasi DEF efektif maks 85% di battle."
                    onClick={() => g.openStatGuide('armorPen', selectedHero.id)}
                  />
                  <StatPill
                    label="Akurasi Efek"
                    value={`+${heroStats.effectAccPct}%`}
                    subTag={
                      heroOverflow.effAccOverflow > 0
                        ? `+${heroOverflow.effAccToSkillDmg}% Sk`
                        : undefined
                    }
                    subTagTone={heroOverflow.effAccOverflow > 0 ? 'emerald' : 'neutral'}
                    color="#2dd4bf"
                    tip={
                      heroOverflow.effAccOverflow > 0
                        ? `Akurasi Efek efektif maks +120% (4 tingkat: 30/60/90/120%) untuk daya & durasi Debuff/CC. Katup Resonansi Segel AKTIF (+${heroOverflow.effAccOverflow}% berlebih → +${heroOverflow.effAccToSkillDmg}% Skill DMG & +${heroOverflow.effAccToArmorPen}% Penetrasi Zirah, maks di +240%).`
                        : 'Akurasi Efek (efektif maks +120% dalam 4 tingkat: 30/60/90/120%): memperkuat daya & durasi Retak Zirah, Vulnerability, Freeze, Silence, & Curi Qi. Kelebihan >120% otomatis dikonversi menjadi +Skill DMG & +Penetrasi!'
                    }
                    onClick={() => g.openStatGuide('effectAccPct', selectedHero.id)}
                  />
                  <StatPill label="Akurasi" value={`${heroStats.acc}%`} color="#38bdf8" tip="Raw Akurasi (boleh >100%): dikurangi Hindaran musuh dulu agar peluang kena tetap 100%." onClick={() => g.openStatGuide('acc', selectedHero.id)} />
                  <StatPill label="Boss DMG" value={`+${heroStats.bossDmg}%`} subTag="Non-CP" color="#e879f9" tip={`Stat Situasional (0 CP): bonus damage khusus melawan Boss (Dungeon, Abyss, Raid, World Boss).\n${heroStats.progressionTips?.artifact ?? ''}`} onClick={() => g.openStatGuide('bossDmg', selectedHero.id)} />
                  <StatPill
                    label="Final DMG"
                    value={`+${heroStats.finalDmgPct}%`}
                    color="#fde047"
                    tip={`Pengali Akhir di battleSim (termasuk ke CP).\n${heroStats.progressionTips?.codex ?? ''}\n${heroStats.progressionTips?.meridian ?? ''}`}
                    onClick={() => g.openStatGuide('pAtk', selectedHero.id)}
                  />
                </div>
              </div>

              {heroStats.progressionTips && (
                <div className="rounded-lg border border-zinc-800/80 bg-black/45 px-2 py-1 text-[9px] text-zinc-400 space-y-0.5">
                  <div className="truncate" title={heroStats.progressionTips.codex}>• {heroStats.progressionTips.codex}</div>
                  <div className="truncate" title={heroStats.progressionTips.meridian}>• {heroStats.progressionTips.meridian}</div>
                  <div className="truncate" title={heroStats.progressionTips.artifact}>• {heroStats.progressionTips.artifact}</div>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center gap-1 font-display text-[11px] font-bold text-emerald-300">
                  <Shield className="h-3.5 w-3.5" /> Pertahanan, Pemulihan &amp; Utilitas
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  <StatPill label="HP" value={heroStats.hp.toLocaleString('id-ID')} color="#34d399" tip={`Daya tahan nyawa total (Skala Role ×${heroRoleProfile.hpMult.toFixed(2)}).`} onClick={() => g.openStatGuide('hp', selectedHero.id)} />
                  <StatPill label="P.DEF" value={(heroStats.pDef ?? heroStats.def).toLocaleString('id-ID')} color="#60a5fa" tip="Zirah Fisik — menahan serangan Fisik musuh (semua Pelindung punya P.DEF & M.DEF seimbang)." onClick={() => g.openStatGuide('pDef', selectedHero.id)} />
                  <StatPill label="M.DEF" value={(heroStats.mDef ?? heroStats.def).toLocaleString('id-ID')} color="#c084fc" tip="Ketahanan Qi / Magic — menahan serangan Qi musuh (semua Pelindung punya P.DEF & M.DEF seimbang)." onClick={() => g.openStatGuide('mDef', selectedHero.id)} />
                  <StatPill
                    label="Reduksi"
                    value={`${heroStats.dmgRed}%`}
                    subTag={heroStats.dmgRed > 75 ? 'Ef ≤75%' : undefined}
                    color="#22d3ee"
                    tip="Raw Reduksi DMG — dikurangi Penetrasi Musuh dulu, lalu HARD CAP efektif 75% di battle agar tidak kebal mutlak (bantalan sehat s/d ~115%)."
                    onClick={() => g.openStatGuide('dmgRed', selectedHero.id)}
                  />
                  <StatPill
                    label="Blokir"
                    value={`${heroStats.blockPct}%`}
                    subTag={heroStats.blockPct > 65 ? 'Ef ≤65%' : undefined}
                    color="#38bdf8"
                    tip="Raw Blokir — dikurangi 0,7× Penetrasi Musuh dulu, lalu HARD CAP efektif 65% di battle (-35% dmg masuk)."
                    onClick={() => g.openStatGuide('blockPct', selectedHero.id)}
                  />
                  <StatPill
                    label="Hindaran"
                    value={`${heroStats.eva}%`}
                    subTag={heroStats.eva > 60 ? 'Ef ≤60%' : undefined}
                    color="#c084fc"
                    tip="Raw Hindaran — dikurangi Akurasi Musuh dulu, lalu HARD CAP efektif 60% di battle."
                    onClick={() => g.openStatGuide('eva', selectedHero.id)}
                  />
                  <StatPill
                    label="Lifesteal"
                    value={`${heroStats.lifesteal}%`}
                    subTag={heroStats.lifesteal > 25 ? 'Ef ≤25%' : undefined}
                    color="#f472b6"
                    tip="Raw Lifesteal — dikurangi Anti-Heal Musuh dulu, lalu HARD CAP efektif 25% di battle."
                    onClick={() => g.openStatGuide('lifesteal', selectedHero.id)}
                  />
                  <StatPill label="Healing+" value={`+${heroStats.healingPowerPct}%`} color="#10b981" tip="Memperkuat Heal Tabib & Perisai Overheal (hingga 35% Max HP)." onClick={() => g.openStatGuide('healingPowerPct', selectedHero.id)} />
                  <StatPill label="Heal Masuk" value={`+${heroStats.healingReceivedPct}%`} color="#34d399" tip="Pemulihan Diterima: memperbesar Heal & Perisai Overheal yang masuk sekaligus melawan Anti-Heal musuh." onClick={() => g.openStatGuide('healingReceivedPct', selectedHero.id)} />
                  <StatPill label="Regen HP" value={`+${heroStats.hpRegenPct}%/d`} subTag={heroStats.hpRegenPct > 6 ? 'Ef ≤6%' : undefined} color="#4ade80" tip="Regen HP pasif per detik (% Max HP, efektif maks 6%/d) tanpa bergantung pada Lifesteal." onClick={() => g.openStatGuide('hpRegenPct', selectedHero.id)} />
                  <StatPill
                    label="Isi Qi+"
                    value={`+${heroStats.qiGainPct}%`}
                    subTag={
                      heroOverflow.qiGainOverflow > 0
                        ? selectedHero.roleId === 'support'
                          ? `+${heroOverflow.qiGainToHealingPower}% Hl`
                          : `+${heroOverflow.qiGainToSkillDmg}% Sk`
                        : undefined
                    }
                    subTagTone={heroOverflow.qiGainOverflow > 0 ? 'emerald' : 'neutral'}
                    color="#38bdf8"
                    tip={
                      heroOverflow.qiGainOverflow > 0
                        ? `Pengisian Bar Qi efektif maks +120% di battleSim. Katup Aliran Qi Berlebih AKTIF (+${heroOverflow.qiGainOverflow}% berlebih → ${
                            selectedHero.roleId === 'support'
                              ? `+${heroOverflow.qiGainToHealingPower}% Healing Power`
                              : `+${heroOverflow.qiGainToSkillDmg}% Skill DMG`
                          }, maks di +220%).`
                        : 'Mempercepat pengisian Bar Qi untuk melepaskan Ultimate (S3) — efektif maks +120% di battleSim; kelebihan >120% otomatis dikonversi menjadi +Healing Power (Tabib) atau +Skill DMG (Role lain).'
                    }
                    onClick={() => g.openStatGuide('qiGainPct', selectedHero.id)}
                  />
                  <StatPill
                    label="SPD"
                    value={heroStats.spd.toLocaleString('id-ID')}
                    subTag={spdOverflowCd > 0 ? `+${spdOverflowCd}% CD` : undefined}
                    subTagTone={spdOverflowCd > 0 ? 'emerald' : 'neutral'}
                    color="#a78bfa"
                    tip={
                      spdOverflowCd > 0
                        ? `Kecepatan giliran serangan tercepat (interval 1,0d). Katup Overflow SPD >477 AKTIF: memberi +${spdOverflowCd}% Crit DMG di pertarungan (maks +25% di SPD 790)!`
                        : 'Kecepatan giliran serangan di battleSim (interval tercepat 1,0 detik; kelebihan SPD >477 memberi bonus Crit DMG hingga +25%).'
                    }
                    onClick={() => g.openStatGuide('spd', selectedHero.id)}
                  />
                  <StatPill label="Drop+" value={`+${heroStats.rareDropPct}%`} subTag="Non-CP" color="#2dd4bf" tip="Stat Utilitas (0 CP): meningkatkan peluang drop langka dari Dungeon." onClick={() => g.openStatGuide('builds', selectedHero.id)} />
                </div>
              </div>

              {/* Special Combat Modifiers (Active in PvE & PvP 6v6 — Stone Seals, Squad Synergy, Inner Art, & Battle Overflows!) */}
              {(() => {
                const gf = heroStats.gemFormationCombat ?? {};
                const sqC = selectedAssignment ? squadSynergies.combatBonus : null;
                const trueDmg = gf.trueDmgAdaptivePct ?? gf.trueDmgPhysPct ?? 0;
                const execSealSyn = (gf.executeDmgPct ?? 0) + (sqC?.executeDmgPct ?? 0);
                const singleBasic = gf.singleAndBasicPct ?? 0;
                const aoeReact = gf.aoeAndReactionPct ?? 0;
                const skillUlt = gf.skillUltDmgPct ?? 0;
                const vsDebuff = (gf.debuffedTargetDmgPct ?? 0) + (sqC?.debuffedTargetDmgPct ?? 0);
                const reactSyn = sqC?.reactionDmgPct ?? 0;
                const allMit = gf.allMitPct ?? 0;
                const healShield = gf.healShieldPct ?? 0;
                const ccAmp = gf.ccDebuffAmpPct ?? 0;
                const healQi = gf.healAllyQiBonus ?? 0;
                const startShield = sqC?.startShieldPct ?? 0;
                const roleExec =
                  heroRoleProfile.executeThreshold > 0 ? heroRoleProfile.executeBonusPct : 0;

                const specialPills: {
                  label: string;
                  value: string;
                  subTag?: string;
                  color: string;
                  tip: string;
                }[] = [];

                if (trueDmg > 0) {
                  specialPills.push({
                    label: 'True DMG',
                    value: `+${trueDmg}%`,
                    subTag: trueDmg >= 20 ? 'Maks 20%' : 'Cap 20%',
                    color: '#fb7185',
                    tip: 'True DMG Adaptif (Segel Pembantai · Fisik & Qi): porsi damage murni yang menembus 100% DEF & Reduksi DMG musuh di PvE & PvP (maks 20% = 4× Segel Pembantai).',
                  });
                }
                if (execSealSyn > 0 || roleExec > 0) {
                  const totalExec = execSealSyn + roleExec;
                  specialPills.push({
                    label: 'Eksekusi',
                    value: `+${totalExec}%`,
                    subTag: '<40% HP',
                    color: '#f43f5e',
                    tip: `Bonus damage eksekusi target sekarat (Segel/Sinergi +${execSealSyn}% di HP ≤40%${roleExec > 0 ? `, Pasif Role +${roleExec}% di HP ≤${Math.round(heroRoleProfile.executeThreshold * 100)}%` : ''}) — aktif di PvE & PvP.`,
                  });
                }
                if (singleBasic > 0) {
                  specialPills.push({
                    label: 'Tunggal/Basic',
                    value: `+${singleBasic}%`,
                    color: '#e2e8f0',
                    tip: 'Bonus DMG untuk serangan Target Tunggal & Jurus Dasar S1 (dari Segel Kilat Bayangan) — aktif di PvE & PvP.',
                  });
                }
                if (aoeReact > 0) {
                  specialPills.push({
                    label: 'AoE & Reaksi',
                    value: `+${aoeReact}%`,
                    color: '#38bdf8',
                    tip: 'Bonus DMG untuk serangan AoE/Cleave & Reaksi Aliran Qi (dari Segel Badai Qi) — aktif di PvE & PvP.',
                  });
                }
                if (skillUlt > 0) {
                  specialPills.push({
                    label: 'Skill & Ult',
                    value: `+${skillUlt}%`,
                    color: '#0ea5e9',
                    tip: 'Bonus tambahan DMG Jurus S2 & Ultimate S3 (dari Segel Aliran Deras / Resonansi Qi Bebas) — aktif di PvE & PvP.',
                  });
                }
                if (vsDebuff > 0) {
                  specialPills.push({
                    label: 'vs Debuff',
                    value: `+${vsDebuff}%`,
                    color: '#eab308',
                    tip: 'Bonus DMG terhadap musuh yang terkena Debuff/Retak Zirah/Bakar/Bind (Segel Pemutus Mantra + Sinergi Ordo Gerhana) — aktif di PvE & PvP.',
                  });
                }
                if (reactSyn > 0) {
                  specialPills.push({
                    label: 'Reaksi Qi+',
                    value: `+${reactSyn}%`,
                    color: '#fb923c',
                    tip: 'Bonus pengali Reaksi Aliran Qi dari Sinergi Regu (Badai Qi / Naga Kaisar) — aktif di PvE & PvP.',
                  });
                }
                if (allMit > 0) {
                  specialPills.push({
                    label: 'Mitigasi Segel',
                    value: `+${allMit}%`,
                    subTag: allMit >= 22 ? 'Maks 22%' : 'Cap 22%',
                    color: '#34d399',
                    tip: 'Mitigasi tambahan semua jenis serangan dari Formasi Segel Batu (Jade / Amethyst / Keseimbangan / Resonansi Bebas, maks 22%) — aktif di PvE & PvP.',
                  });
                }
                if (healShield > 0) {
                  specialPills.push({
                    label: 'Heal/Perisai',
                    value: `+${healShield}%`,
                    color: '#c084fc',
                    tip: 'Penguat tambahan kekuatan Heal & Perisai Tim dari Segel Roh Suci — aktif di PvE & PvP.',
                  });
                }
                if (ccAmp > 0) {
                  specialPills.push({
                    label: 'Amp CC/Debuff',
                    value: `+${ccAmp}%`,
                    color: '#fbbf24',
                    tip: 'Memperkuat durasi & nilai efek CC/Debuff (dari Segel Pengendali Takdir) — aktif di PvE & PvP.',
                  });
                }
                if (healQi > 0) {
                  specialPills.push({
                    label: '+Qi saat Heal',
                    value: `+${healQi}`,
                    subTag: healQi >= 16 ? 'Maks 16' : 'Cap 16',
                    color: '#a855f7',
                    tip: 'Memberikan tambahan Bar Qi kepada sekutu setiap kali menyembuhkan (dari Segel Tabib Abadi, maks +16 Qi) — aktif di PvE & PvP.',
                  });
                }
                if (startShield > 0) {
                  specialPills.push({
                    label: 'Perisai Awal',
                    value: `+${startShield}%`,
                    subTag: 'HP',
                    color: '#2dd4bf',
                    tip: 'Perisai otomatis di awal pertarungan dari Sinergi Faksi Paviliun Giok Abadi — aktif di PvE & PvP.',
                  });
                }
                if (assassinCritOverflowCd + spdOverflowCd > 0) {
                  specialPills.push({
                    label: 'Overflow CD',
                    value: `+${assassinCritOverflowCd + spdOverflowCd}%`,
                    subTag: 'Battle',
                    color: '#4ade80',
                    tip: `Bonus Crit DMG dinamis saat bertarung: ${assassinCritOverflowCd > 0 ? `CRIT Pembunuh +${assassinCritOverflowCd}%` : ''}${assassinCritOverflowCd > 0 && spdOverflowCd > 0 ? ' + ' : ''}${spdOverflowCd > 0 ? `SPD >477 +${spdOverflowCd}%` : ''}.`,
                  });
                }

                if (specialPills.length === 0 && !heroStats.innerArtPassive) return null;

                return (
                  <div className="border-t border-zinc-800/80 pt-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-display text-[11px] font-bold text-rose-200">
                        <Sparkles className="h-3.5 w-3.5 text-rose-300" />
                        Efek Tempur Khusus (Non-CP · Aktif PvE &amp; PvP)
                      </span>
                      <span className="text-[8.5px] text-zinc-400">Segel Batu · Sinergi · Overflow · Kitab</span>
                    </div>
                    {specialPills.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {specialPills.map((sp) => (
                          <StatPill
                            key={sp.label}
                            label={sp.label}
                            value={sp.value}
                            subTag={sp.subTag}
                            subTagTone={sp.subTag === 'Battle' ? 'emerald' : 'neutral'}
                            color={sp.color}
                            tip={sp.tip}
                            onClick={() => g.openStatGuide('builds', selectedHero.id)}
                          />
                        ))}
                      </div>
                    )}
                    {heroStats.innerArtPassive && (
                      <div className="rounded-lg border border-purple-500/35 bg-purple-950/25 px-2 py-1 text-[9.5px] text-purple-100">
                        <strong className="text-purple-200">✦ Pasif Kitab ({heroStats.innerArtPassive.name}):</strong>{' '}
                        {heroStats.innerArtPassive.resolvedDesc}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-black/50 p-3 space-y-1.5">
              <div className="font-display text-xs font-bold text-emerald-200">Bonus Set Aktif (2/4/6)</div>
              {heroStats.activeSets.length > 0 ? (
                <div className="space-y-1">
                  {heroStats.activeSets.map((s) => (
                    <div
                      key={s.setId}
                      className="rounded-lg border px-2 py-1 text-[10px]"
                      style={{ borderColor: `${s.color}55`, backgroundColor: `${s.color}14` }}
                    >
                      <div className="flex items-center justify-between font-bold" style={{ color: s.color }}>
                        <span>{s.name}</span>
                        <span>{s.count}/6 bagian</span>
                      </div>
                      {s.unlockedBonuses.length > 0 ? (
                        <div className="text-[9px] text-zinc-200">
                          {s.unlockedBonuses.map((b) => `${b.pieces}pc: ${b.label}`).join(' · ')}
                        </div>
                      ) : (
                        <div className="text-[9px] text-zinc-500">Pasang minimal 2 bagian untuk membuka bonus.</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-4 text-center text-[10px] text-zinc-500">Belum ada set equipment terpasang.</div>
              )}

              {/* Active Stone Seal Formations (3-socket gear synergies) */}
              <div className="border-t border-zinc-800/80 pt-2 space-y-1">
                <div className="font-display text-xs font-bold text-purple-200">
                  ✦ Formasi Segel Batu ({heroStats.activeGemFormations?.reduce((s, f) => s + f.count, 0) ?? 0})
                </div>
                {heroStats.activeGemFormations && heroStats.activeGemFormations.length > 0 ? (
                  <div className="space-y-1">
                    {heroStats.activeGemFormations.map((fm) => (
                      <div
                        key={fm.id}
                        className="rounded-lg border px-2 py-1 text-[9.5px]"
                        style={{ borderColor: `${fm.color}66`, backgroundColor: `${fm.color}16` }}
                      >
                        <div className="flex items-center justify-between font-bold" style={{ color: fm.color }}>
                          <span>✦ {fm.name}</span>
                          {fm.count > 1 && <span>×{fm.count}</span>}
                        </div>
                        <div className="text-[8.5px] text-zinc-200">{fm.effectLabel}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[9.5px] text-zinc-500">
                    Pasang 3 Batu Roh pada gear T4–T5 di <strong>Socket &amp; Relik</strong> untuk mengaktifkan Formasi Segel.
                  </div>
                )}
              </div>

              {/* Per-Hero Skill-Aligned Build Recommendation Card (v3.6.2c) */}
              {(() => {
                const profile = getHeroBuildProfile(selectedHero.id);
                if (!profile) return null;
                const bestArt = INNER_ART_MAP[profile.bestInnerArtId];
                const equippedArt = getHeroEquippedInnerArt(state, selectedHero.id);
                const hasBestArt = equippedArt?.bookId === profile.bestInnerArtId;
                const activeFmIds = new Set((heroStats.activeGemFormations ?? []).map((f) => f.id));
                return (
                  <div className="border-t border-zinc-800/80 pt-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold text-amber-200">
                        ★ Rekomendasi Build {selectedHero.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => g.openStatGuide('builds', selectedHero.id)}
                        className="text-[9px] font-bold text-sky-300 hover:text-sky-200"
                      >
                        18 Hero &amp; Regu →
                      </button>
                    </div>
                    <div className="text-[9.5px] text-zinc-300 leading-snug">{profile.archetypeSummary}</div>
                    {profile.adaptiveNote && (
                      <div className="rounded-md border border-cyan-500/40 bg-cyan-950/35 px-1.5 py-1 text-[9px] font-semibold text-cyan-200">
                        {profile.adaptiveNote}
                      </div>
                    )}
                    <div className="rounded-md border border-zinc-800 bg-black/55 px-1.5 py-1 text-[9px] text-amber-200/95">
                      <strong>Target:</strong> {profile.statBreakpoints}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-[8.5px] font-bold uppercase text-zinc-400">Prioritas Sub-Stat</div>
                      <div className="flex flex-wrap gap-1">
                        {profile.subStatPriority.slice(0, 6).map((k) => (
                          <span
                            key={k}
                            className="rounded border border-amber-500/35 bg-amber-950/30 px-1.5 py-0.2 text-[8.5px] font-bold text-amber-200"
                          >
                            {SUBSTAT_POOL_MAP[k]?.label ?? k}
                          </span>
                        ))}
                      </div>
                    </div>
                    {bestArt && (
                      <div className="text-[9px] text-zinc-300 flex flex-wrap items-center gap-1">
                        <span className="text-zinc-400 font-semibold">Kitab Terbaik:</span>
                        <span className="font-bold" style={{ color: bestArt.color }}>
                          {bestArt.name}
                        </span>
                        {hasBestArt ? (
                          <span className="rounded border border-emerald-400/60 bg-emerald-950/50 px-1 py-0.2 text-[8px] font-black text-emerald-300">
                            ✓ Cocok
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => g.handleEquipBestInnerArt(selectedHero.id, profile.bestInnerArtId)}
                            className="rounded border border-amber-400/70 bg-amber-500/20 px-1.5 py-0.2 text-[8px] font-black text-amber-200 hover:bg-amber-500/35"
                          >
                            ⚡ Pasang
                          </button>
                        )}
                      </div>
                    )}
                    <div className="text-[9px] text-zinc-300 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[8.5px] font-bold uppercase text-zinc-400">Segel Batu Terbaik (Klik Pasang ke 6 Gear)</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {profile.bestGemFormationIds.map((fid) => {
                          const fm = GEM_FORMATION_MAP[fid];
                          if (!fm) return null;
                          const isOn = activeFmIds.has(fid);
                          return (
                            <button
                              key={fid}
                              type="button"
                              onClick={() => g.handleEquipGemFormationOnHero(selectedHero.id, fid)}
                              title={`Klik 1× pasang ${fm.name} (${fm.recipeLabel}) memakai batu Tier/★ tertinggi ke seluruh gear T4–T5 ${selectedHero.name}`}
                              className="rounded border px-1.5 py-0.5 text-[8.5px] font-bold transition-colors hover:brightness-125 cursor-pointer"
                              style={{
                                borderColor: isOn ? '#34d399' : `${fm.color}77`,
                                backgroundColor: isOn ? 'rgba(16,185,129,0.2)' : `${fm.color}18`,
                                color: isOn ? '#a7f3d0' : fm.color,
                              }}
                            >
                              {isOn ? '✓ ' : '⚡ '}{fm.name} ({fm.recipeLabel})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-[8.5px] font-bold uppercase text-zinc-400">Sinergi Rekan Terbaik</div>
                      <div className="flex flex-wrap gap-1">
                        {profile.synergyHeroIds.map((hid) => {
                          const ally = HERO_MAP[hid];
                          if (!ally) return null;
                          return (
                            <button
                              key={hid}
                              type="button"
                              onClick={() => setSelectedHeroId(hid)}
                              className="rounded border border-sky-500/40 bg-sky-950/35 px-1.5 py-0.2 text-[8.5px] font-bold text-sky-200 hover:border-sky-300"
                            >
                              {ally.name}
                            </button>
                          );
                        })}
                      </div>
                      <div className="text-[8.5px] text-zinc-400 leading-snug">{profile.synergyNote}</div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Parallel 10-Star Awakening Action Card (★1–★5 Gold + ★6–★10 Red Transcendence) */}
          <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-xs font-bold text-amber-200">
                    {heroAwk.isLocked
                      ? 'Rekrut Pendekar (★0 → ★1)'
                      : heroAwk.redStars > 0
                        ? `Transendensi Merah (★${heroAwk.stars}/${MAX_HERO_STARS})`
                        : `Awakening Emas (★${heroAwk.stars}/${MAX_HERO_STARS})`}
                  </span>
                  {/* 5 Gold Stars + 5 Ruby Red Stars */}
                  <span className="inline-flex items-center gap-0.5">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star
                        key={`g_${i}`}
                        className={`h-3 w-3 ${i < heroAwk.goldStars ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'}`}
                      />
                    ))}
                    <span className="mx-0.5 text-[9px] text-zinc-600">|</span>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star
                        key={`r_${i}`}
                        className={`h-3 w-3 ${i < heroAwk.redStars ? 'fill-rose-500 text-rose-400' : 'text-zinc-800'}`}
                      />
                    ))}
                  </span>
                  <span className="rounded bg-amber-950/60 border border-amber-500/35 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                    Pengali Stat ×{curAwkMult.toFixed(2)}
                  </span>
                </div>
                {heroAwk.stars < MAX_HERO_STARS ? (
                  <>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
                        <div
                          className={`h-full transition-all duration-300 ${
                            heroAwk.stars >= 5
                              ? 'bg-gradient-to-r from-rose-600 to-amber-400'
                              : 'bg-gradient-to-r from-amber-500 to-rose-400'
                          }`}
                          style={{ width: `${Math.min(100, (heroAwk.shards / Math.max(1, heroAwk.costNext)) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-amber-200 shrink-0">
                        Shard: {heroAwk.shards}/{heroAwk.costNext}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-zinc-300">
                      <span>
                        Pengali Stat: <strong>×{curAwkMult.toFixed(2)}</strong> →{' '}
                        <strong className="text-emerald-300">×{nextAwkMult.toFixed(2)} (+{Math.round((nextAwkMult - 1) * 100)}%)</strong>
                      </span>
                      <span className="text-amber-300 font-bold">
                        Estimasi CP: {heroStats.cp.toLocaleString('id-ID')} → {nextStarCp.toLocaleString('id-ID')} (+{Math.max(0, nextStarCp - heroStats.cp).toLocaleString('id-ID')})
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-rose-300">
                      ★★★★★ Transendensi Merah Puncak ★10 — ×2.60 (+160% Stat + Bonus Role Penuh)!
                    </div>
                    {heroAwk.shards > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/55 bg-amber-950/45 px-2.5 py-1.5 text-[10px]">
                        <span className="text-amber-100">
                          <strong className="text-amber-300">{heroAwk.shards} Over-Shard ★10</strong> siap dikonversi menjadi{' '}
                          <strong className="text-sky-300">Kitab Jurus (2:1)</strong> atau{' '}
                          <strong className="text-emerald-300">Shard Hero Lain (3:1)</strong>!
                        </span>
                        <button
                          type="button"
                          onClick={() => g.openAlchemy()}
                          className="btn-murim-gold inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
                        >
                          <Sparkles className="h-3 w-3" /> Konversi di Alkimia
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {heroAwk.stars < MAX_HERO_STARS && (
                <HoldRepeatButton
                  disabled={!canAwaken}
                  onAction={() => g.handleAwakenHero(selectedHero.id, { silent: false })}
                  className={`${
                    heroAwk.stars >= 5 ? 'btn-murim-crimson' : 'btn-murim-gold'
                  } inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 font-display text-xs font-bold disabled:opacity-40`}
                >
                  <Star className="h-4 w-4 fill-current" />
                  <span>
                    {heroAwk.isLocked
                      ? 'Rekrut ★1 (30 Shard)'
                      : heroAwk.stars >= 5
                        ? `Transendensi ★${heroAwk.stars + 1}`
                        : `Awaken ke ★${heroAwk.stars + 1}`}
                  </span>
                </HoldRepeatButton>
              )}
            </div>
          </div>

          {/* 10-Star Milestone Track: Row 1 Gold ★1–★5 (Mechanical) + Row 2 Red ★6–★10 (Transcendence) */}
          <div className="rounded-2xl border border-zinc-800/90 bg-black/45 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-display text-xs font-bold text-amber-200">
                Jalur Awakening ★1–★5 Emas &amp; ★6–★10 Transendensi Merah
              </span>
              <span className="text-[9px] text-rose-300 font-semibold">
                Bonus ★ Merah: {heroAwk.redStarBonusLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {[1, 2, 3, 4, 5].map((st) => {
                const mult = AWAKENING_STAT_MULTIPLIERS[st];
                const unlocked = heroAwk.stars >= st;
                const bonusPct = Math.round((mult - 1) * 100);
                return (
                  <div
                    key={st}
                    className={`rounded-xl border p-2 text-[10px] transition-all ${
                      unlocked
                        ? 'border-amber-400/60 bg-amber-950/30 text-amber-100'
                        : 'border-zinc-800 bg-black/50 text-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className={unlocked ? 'text-amber-300' : 'text-zinc-500'}>{'★'.repeat(st)}</span>
                      {unlocked ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Lock className="h-3 w-3 text-zinc-600" />
                      )}
                    </div>
                    <div className="mt-1 font-display text-xs font-black">
                      ×{mult.toFixed(2)} <span className="text-[9px] font-semibold">({bonusPct > 0 ? `+${bonusPct}%` : 'Dasar'})</span>
                    </div>
                    <div className="mt-0.5 text-[9px] leading-tight">
                      {st === 1
                        ? 'Siap Tempur (Bebas Regu)'
                        : st === 2
                          ? `Buka Pasif S4: ${heroAwk.passiveLabel}`
                          : st === 3
                            ? 'Evolusi S2 (-1d CD, +25% Efek)'
                            : st === 4
                              ? heroAwk.squadAuraLabel
                              : 'Evolusi S3 (+25% Ult, +15% Atribut)'}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {[6, 7, 8, 9, 10].map((st) => {
                const mult = AWAKENING_STAT_MULTIPLIERS[st];
                const unlocked = heroAwk.stars >= st;
                const bonusPct = Math.round((mult - 1) * 100);
                const redCount = st - 5;
                return (
                  <div
                    key={st}
                    className={`rounded-xl border p-2 text-[10px] transition-all ${
                      unlocked
                        ? 'border-rose-400/75 bg-rose-950/35 text-rose-100'
                        : 'border-zinc-800/80 bg-black/50 text-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className={unlocked ? 'text-rose-400' : 'text-zinc-500'}>{'★'.repeat(redCount)} ★{st}</span>
                      {unlocked ? (
                        <CheckCircle2 className="h-3 w-3 text-rose-400" />
                      ) : (
                        <Lock className="h-3 w-3 text-zinc-600" />
                      )}
                    </div>
                    <div className="mt-1 font-display text-xs font-black">
                      ×{mult.toFixed(2)} <span className="text-[9px] font-semibold">(+{bonusPct}%)</span>
                    </div>
                    <div className="mt-0.5 text-[9px] leading-tight">
                      Transendensi {redCount}/5 · Stat Role↑ (Tetap dalam Hard Cap)
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
            </>
          )}

          {/* SUB-PANEL 2: 4 JURUS (S1–S4) & ALIRAN QI */}
          {detailTab === 'skills' && heroSkillKit && (
            <div className="space-y-2.5">
              {/* Skill Books Header Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-500/35 bg-black/55 px-3 py-2">
                <div className="flex items-center gap-2">
                  <img
                    src={ITEM_ICONS.skill_book}
                    alt="Kitab Jurus"
                    className="h-9 w-9 rounded-xl border border-amber-400/50 bg-black/70 p-1 object-contain"
                  />
                  <div>
                    <div className="font-display text-xs font-bold text-amber-200">
                      Kitab Jurus Murim: <span className="text-sky-300">{(state.skillBooks ?? 0).toLocaleString('id-ID')}</span>
                    </div>
                    <div className="text-[9px] text-zinc-400">
                      Drop dari Dungeon T2–T5, Menara Abyss, Hadiah World Boss, &amp; Toko Giok Abadi. CD -1d di Lv.5 &amp; Lv.10!
                    </div>
                  </div>
                </div>
                <span className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${heroQiMeta.bgCls}`}>
                  Aliran Qi {heroQiMeta.name} · {heroQiMeta.desc}
                </span>
              </div>

              {/* 4 Skill Cards (S1, S2, S3, S4) */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {heroSkillKit.skills.map((sk, idx) => {
                  const isPassive = sk.slot === 's4';
                  const slotIndex = idx as 0 | 1 | 2;
                  const lv = isPassive ? heroAwk.stars : heroSkillLevels[slotIndex];
                  const baseEff = isPassive
                    ? { multPct: sk.baseMultPct, cooldownSec: 0, effectValue: sk.effectValue ?? 0 }
                    : getSkillEffectiveValues(sk, lv);
                  const isS2Evolved = sk.slot === 's2' && heroAwk.s2Evolved;
                  const isS3Evolved = sk.slot === 's3' && heroAwk.s3Evolved;
                  const eff = isS2Evolved
                    ? {
                        multPct: Math.round(baseEff.multPct * 1.15),
                        cooldownSec: Math.max(2, baseEff.cooldownSec - 1),
                        effectValue: Math.round(baseEff.effectValue * 1.25),
                      }
                    : isS3Evolved
                      ? {
                          multPct: Math.round(baseEff.multPct * 1.25),
                          cooldownSec: baseEff.cooldownSec,
                          effectValue: Math.round(baseEff.effectValue * 1.25),
                        }
                      : baseEff;
                  const cost = isPassive ? null : getSkillUpgradeCost(lv);
                  const canUpgrade =
                    !isPassive &&
                    cost !== null &&
                    !cost.maxed &&
                    (state.skillBooks ?? 0) >= cost.books &&
                    state.gold >= cost.gold;

                  const slotLabel =
                    sk.slot === 's1'
                      ? 'S1 • Jurus Dasar'
                      : sk.slot === 's2'
                        ? 'S2 • Jurus Aktif'
                        : sk.slot === 's3'
                          ? 'S3 • Pamungkas (100 Qi)'
                          : 'S4 • Pasif Kultivasi';
                  const slotCls =
                    sk.slot === 's1'
                      ? 'border-zinc-500/60 bg-zinc-900/80 text-zinc-200'
                      : sk.slot === 's2'
                        ? 'border-sky-400/60 bg-sky-950/70 text-sky-200'
                        : sk.slot === 's3'
                          ? 'border-amber-400/70 bg-amber-950/70 text-amber-200'
                          : 'border-emerald-400/60 bg-emerald-950/70 text-emerald-200';

                  return (
                    <div
                      key={`${selectedHero.id}_${sk.slot}`}
                      className="flex flex-col justify-between gap-2 rounded-2xl border border-zinc-800 bg-black/55 p-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className={`rounded border px-1.5 py-0.2 text-[8px] font-black uppercase ${slotCls}`}>
                                {slotLabel}
                              </span>
                              <span className={`rounded border px-1 py-0.2 text-[8px] font-bold ${heroQiMeta.bgCls}`}>
                                {heroQiMeta.name}
                              </span>
                              {(() => {
                                const dt = sk.damageType ?? heroRoleProfile.damagePath;
                                const tp = sk.targetPattern ?? (sk.effect === 'aoe_sweep' ? 'aoe' : 'single');
                                const dtBadge =
                                  dt === 'true'
                                    ? { label: 'Murni', cls: 'border-rose-400/75 bg-rose-950/70 text-rose-200' }
                                    : dt === 'magic'
                                      ? { label: 'Qi', cls: 'border-sky-400/70 bg-sky-950/70 text-sky-200' }
                                      : { label: 'Fisik', cls: 'border-orange-400/70 bg-orange-950/70 text-orange-200' };
                                const tpBadge =
                                  tp === 'aoe'
                                    ? { label: 'AoE', cls: 'border-purple-400/70 bg-purple-950/70 text-purple-200' }
                                    : tp === 'cleave'
                                      ? { label: 'Cleave', cls: 'border-amber-400/70 bg-amber-950/70 text-amber-200' }
                                      : { label: 'Tunggal', cls: 'border-zinc-500/70 bg-zinc-900/80 text-zinc-200' };
                                return (
                                  <>
                                    <span className={`rounded border px-1 py-0.2 text-[8px] font-bold ${dtBadge.cls}`}>
                                      {dtBadge.label}{sk.trueDmgPct ? '+Murni' : ''}
                                    </span>
                                    <span className={`rounded border px-1 py-0.2 text-[8px] font-bold ${tpBadge.cls}`}>
                                      {tpBadge.label}
                                    </span>
                                  </>
                                );
                              })()}
                              {isS2Evolved && (
                                <span className="rounded border border-amber-400/70 bg-amber-950/70 px-1 py-0.2 text-[8px] font-black text-amber-200">
                                  EVOLUSI ★3
                                </span>
                              )}
                              {isS3Evolved && (
                                <span className="rounded border border-rose-400/75 bg-rose-950/75 px-1 py-0.2 text-[8px] font-black text-rose-200">
                                  EVOLUSI ★5
                                </span>
                              )}
                            </div>
                            <h4 className="mt-1 font-display text-xs font-bold text-[#f2ece1] truncate">
                              {sk.name}
                            </h4>
                          </div>
                          <span className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-950/50 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
                            {isPassive ? `★${heroAwk.stars}` : `Lv.${lv}/${MAX_SKILL_LEVEL}`}
                          </span>
                        </div>

                        <p className="text-[10px] text-zinc-300 leading-snug">{sk.desc}</p>

                        <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
                          {eff.multPct > 0 && (
                            <span className="rounded border border-rose-500/35 bg-rose-950/40 px-1.5 py-0.5 font-bold text-rose-200">
                              Skala: {eff.multPct}% {getSkillScaleLabel(selectedHero.id, sk)}
                            </span>
                          )}
                          {sk.qiGain > 0 && (
                            <span className="rounded border border-emerald-500/35 bg-emerald-950/40 px-1.5 py-0.5 font-bold text-emerald-200">
                              +{sk.qiGain} Qi
                            </span>
                          )}
                          {sk.qiCost > 0 && (
                            <span className="rounded border border-amber-500/35 bg-amber-950/40 px-1.5 py-0.5 font-bold text-amber-200">
                              Biaya {sk.qiCost} Qi
                            </span>
                          )}
                          {sk.cooldownSec > 0 && (
                            <span className="rounded border border-sky-500/35 bg-sky-950/40 px-1.5 py-0.5 font-bold text-sky-200">
                              CD {eff.cooldownSec}d{eff.cooldownSec < sk.cooldownSec ? ` (asal ${sk.cooldownSec}d)` : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      {!isPassive && cost ? (
                        <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-2">
                          {cost.maxed ? (
                            <span className="text-[10px] font-bold text-amber-300">
                              ★ Jurus Puncak (Lv.10 MAX)
                            </span>
                          ) : (
                            <>
                              <div className="text-[9px] text-zinc-300">
                                Biaya:{' '}
                                <strong className={(state.skillBooks ?? 0) >= cost.books ? 'text-sky-300' : 'text-rose-400'}>
                                  {cost.books} Kitab
                                </strong>{' '}
                                ·{' '}
                                <strong className={state.gold >= cost.gold ? 'text-amber-300' : 'text-rose-400'}>
                                  {cost.gold.toLocaleString('id-ID')}g
                                </strong>
                              </div>
                              <HoldRepeatButton
                                disabled={!canUpgrade}
                                onAction={() => g.handleUpgradeHeroSkill(selectedHero.id, slotIndex, { silent: false })}
                                className="btn-murim-gold inline-flex min-h-[32px] items-center gap-1 rounded-lg px-3 text-[10px] font-bold disabled:opacity-40"
                              >
                                <Flame className="h-3 w-3" />
                                <span>Naik Lv.{lv + 1}</span>
                              </HoldRepeatButton>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="border-t border-zinc-800/80 pt-2 text-[9px] text-emerald-300">
                          {heroAwk.passiveActive
                            ? `Aktif (Awakening ★${heroAwk.stars}): ${heroAwk.passiveLabel}`
                            : `Terbuka otomatis saat Hero mencapai Awakening ★2`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 5 Qi Reactions Reference Strip */}
              <div className="rounded-2xl border border-purple-500/30 bg-black/50 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-purple-200 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-purple-300" /> 5 Reaksi Aliran Qi (Cooldown Reaksi 2,5d)
                  </span>
                  <span className="text-[9px] text-zinc-400">Aktif otomatis di Simulasi Pertarungan</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(Object.keys(QI_REACTIONS) as QiReactionId[]).map((rid) => {
                    const r = QI_REACTIONS[rid];
                    return (
                      <div
                        key={rid}
                        className="rounded-xl border border-zinc-800 bg-black/60 px-2 py-1.5 text-[9px]"
                      >
                        <div className="flex items-center justify-between font-bold" style={{ color: r.color }}>
                          <span>{r.name}</span>
                          <span className="text-[8px] text-zinc-400">{r.elementsLabel}</span>
                        </div>
                        <div className="mt-0.5 text-zinc-300 leading-tight">{r.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUB-PANEL 3: KULTIVASI MERIDIAN & PIL ABADI */}
          {detailTab === 'meridian' && (
            <HeroMeridianPillPanel
              state={state}
              heroId={selectedHero.id}
              heroName={selectedHero.name}
              onUpgradeMeridian={g.handleUpgradeMeridian}
              onConsumePill={g.handleConsumePermanentPill}
              onOpenAlchemy={g.openAlchemy}
            />
          )}

          {/* SUB-PANEL 4: PUSAKA REGU UTAMA */}
          {detailTab === 'artifact' && (
            <HeroArtifactLegionPanel
              state={state}
              activeSquadId={activeSquadId}
              onUpgradeArtifact={g.handleUpgradeArtifact}
              onEquipArtifact={g.handleEquipSquadArtifact}
            />
          )}
        </div>
      </section>

      {/* Hero Gear Slot Modal: 2-Column Inspector + Forge Shortcuts when equipped, clean picker when empty */}
      {equipSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3">
          <div
            className={`obsidian-glass murim-ornate flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-2xl border border-amber-500/50 p-3.5 shadow-2xl ${
              equippedSlotItem ? 'max-w-3xl' : 'max-w-lg'
            }`}
          >
            <div className="mb-2.5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-200">
                  {equippedSlotItem ? `Inspektor & Ganti ${SLOT_LABELS[equipSlot]}` : `Pilih ${SLOT_LABELS[equipSlot]}`} — {HERO_MAP[selectedHero.id].name}
                </h3>
                <p className="text-[9px] text-zinc-400">
                  {equipSlot === 'weapon' ? (
                    <>
                      Menampilkan khusus{' '}
                      <strong style={{ color: reqWeaponMeta.color }}>
                        {reqWeaponMeta.name} ({reqWeaponMeta.roleLabel})
                      </strong>{' '}
                      · Tekan Esc untuk menutup
                    </>
                  ) : (
                    'Tekan Esc atau tombol × untuk menutup'
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal gear"
                onClick={() => setEquipSlot(null)}
                className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {equippedSlotItem ? (
              <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-[1.08fr_1fr] md:overflow-hidden min-h-0">
                {/* Left Column: Equipped Item Inspector + Quick Actions + 3 Forge Shortcuts */}
                <div className="flex flex-col justify-between gap-2.5 overflow-y-auto rounded-2xl border border-amber-500/35 bg-black/55 p-3 min-h-0">
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`rpg-slot relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border p-1.5 ${getRaritySlotClass(equippedSlotItem.rarity)}`}
                      >
                        <ItemIcon icon={equippedSlotItem.icon} tint={equippedSlotItem.tint} alt={equippedSlotItem.name} className="h-full w-full" />
                        <span className={`absolute bottom-0.5 left-0.5 rounded border px-1 text-[7px] font-black ${getTierBadgeClass(equippedSlotItem.tier)}`}>
                          T{equippedSlotItem.tier}
                        </span>
                        {equippedSlotItem.enhanceLevel > 0 && (
                          <span className={`absolute right-0.5 top-0.5 rounded border px-1 text-[8px] font-black ${getEnhanceBadgeClass(equippedSlotItem.enhanceLevel)}`}>
                            +{equippedSlotItem.enhanceLevel}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-sm font-bold leading-tight" style={{ color: RARITY_META[equippedSlotItem.rarity].color }}>
                          {equippedSlotItem.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[9px]">
                          <span className={`rounded border px-1 text-[8px] font-black ${getTierBadgeClass(equippedSlotItem.tier)}`}>
                            T{equippedSlotItem.tier}
                          </span>
                          <span className="font-bold" style={{ color: RARITY_META[equippedSlotItem.rarity].color }}>
                            {RARITY_META[equippedSlotItem.rarity].label}
                          </span>
                          <span
                            className={`rounded border px-1 text-[8px] font-black ${
                              equippedSlotItem.qualityScore >= 95
                                ? 'border-amber-400/75 bg-amber-950/75 text-amber-200'
                                : 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                            }`}
                          >
                            Q{Math.round(equippedSlotItem.qualityScore ?? 0)}%
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-300">{SET_MAP[equippedSlotItem.setId]?.name}</span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-amber-300 font-bold">
                            ★{equippedSlotItem.stars ?? 0} (+{equippedSlotItem.enhanceLevel}/{getItemMaxEnhance(equippedSlotItem.stars ?? 0)})
                          </span>
                        </div>
                        {equippedSlotItem.slot === 'weapon' && (
                          <div className="mt-0.5 text-[9px] font-bold" style={{ color: reqWeaponMeta.color }}>
                            {reqWeaponMeta.name} · {reqWeaponMeta.roleLabel}
                          </div>
                        )}
                        <div className="mt-1 font-display text-xs font-black text-amber-300">
                          CP {equippedSlotCp.toLocaleString('id-ID')}
                        </div>
                        {(() => {
                          const rec = getEquipmentRecommendationPure(equippedSlotItem);
                          const isGoodFit = rec.roles.some((r) => r.roleId === selectedHero.roleId);
                          const heroRoleName = ROLE_MAP[selectedHero.roleId]?.name ?? selectedHero.roleId;
                          return (
                            <div
                              className={`mt-1 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                                isGoodFit
                                  ? 'border-emerald-400/50 bg-emerald-950/45 text-emerald-200'
                                  : 'border-amber-400/50 bg-amber-950/45 text-amber-200'
                              }`}
                            >
                              {isGoodFit
                                ? `✓ Sangat Cocok untuk ${selectedHero.name} (${heroRoleName})`
                                : `★ Lebih cocok untuk ${rec.primaryRoleName} (${rec.roles[0].heroNames.slice(0, 2).join(', ')})`}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* All Effective Stats */}
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-black/55 p-2 text-[10px]">
                      {(() => {
                        const es = getItemEffectiveStats(equippedSlotItem);
                        const rows: [string, string][] = [
                          ['VIT', es.vit ? `+${es.vit}` : ''],
                          ['VIT %', es.vitPct ? `+${es.vitPct}%` : ''],
                          ['STR', es.str ? `+${es.str}` : ''],
                          ['STR %', es.strPct ? `+${es.strPct}%` : ''],
                          ['AGI', es.agi ? `+${es.agi}` : ''],
                          ['AGI %', es.agiPct ? `+${es.agiPct}%` : ''],
                          ['INT', es.int ? `+${es.int}` : ''],
                          ['INT %', es.intPct ? `+${es.intPct}%` : ''],
                          ['SPI', es.spi ? `+${es.spi}` : ''],
                          ['SPI %', es.spiPct ? `+${es.spiPct}%` : ''],
                          ['ATK', es.atk ? `+${es.atk}` : ''],
                          ['ATK %', es.atkPct ? `+${es.atkPct}%` : ''],
                          ['DEF', es.def ? `+${es.def}` : ''],
                          ['DEF %', es.defPct ? `+${es.defPct}%` : ''],
                          ['HP', es.hp ? `+${es.hp}` : ''],
                          ['HP %', es.hpPct ? `+${es.hpPct}%` : ''],
                          ['CRIT', es.crit ? `+${es.crit}%` : ''],
                          ['Crit DMG', es.critDmg ? `+${es.critDmg}%` : ''],
                          ['Skill DMG', es.skillDmgPct ? `+${es.skillDmgPct}%` : ''],
                          ['Healing+', es.healingPowerPct ? `+${es.healingPowerPct}%` : ''],
                          ['Heal Masuk', es.healingReceivedPct ? `+${es.healingReceivedPct}%` : ''],
                          ['Regen HP/d', es.hpRegenPct ? `+${es.hpRegenPct}%` : ''],
                          ['Akurasi Efek', es.effectAccPct ? `+${es.effectAccPct}%` : ''],
                          ['Isi Qi+', es.qiGainPct ? `+${es.qiGainPct}%` : ''],
                          ['Penetrasi', es.armorPen ? `+${es.armorPen}%` : ''],
                          ['Reduksi', es.dmgRed ? `+${es.dmgRed}%` : ''],
                          ['Blokir', es.blockPct ? `+${es.blockPct}%` : ''],
                          ['Akurasi', es.acc ? `+${es.acc}%` : ''],
                          ['Hindaran', es.eva ? `+${es.eva}%` : ''],
                          ['Lifesteal', es.lifesteal ? `+${es.lifesteal}%` : ''],
                          ['Boss DMG', es.bossDmg ? `+${es.bossDmg}%` : ''],
                          ['SPD', es.spd ? `+${es.spd}` : ''],
                        ].filter((r) => r[1] !== '') as [string, string][];
                        return rows.map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between px-1">
                            <span className="text-zinc-400">{k}</span>
                            <strong className="text-zinc-100">{v}</strong>
                          </div>
                        ));
                      })()}
                    </div>

                    {/* Gacha Sub-Stat Potential Grades (B–SSS) */}
                    {(equippedSlotItem.subStats?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold uppercase text-amber-300">Potensi Sub-Stat</div>
                        <div className="flex flex-wrap gap-1">
                          {equippedSlotItem.subStats.map((s, i) => {
                            const gr = inferSubStatGrade(s, equippedSlotItem.tier);
                            const meta = SUBSTAT_GRADE_META[gr];
                            return (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-black/65 px-1.5 py-0.5 text-[9px] text-zinc-200"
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
                      </div>
                    )}

                    {/* Socketed Spirit Gems */}
                    {(equippedSlotItem.gems?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold uppercase text-purple-300">Batu Roh Terpasang</div>
                        <div className="flex flex-wrap gap-1.5">
                          {equippedSlotItem.gems!.map((gm) => (
                            <span
                              key={gm.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-purple-400/40 bg-purple-950/35 px-1.5 py-0.5 text-[9px] text-zinc-100"
                            >
                              <img src={GEM_META[gm.kind].icon} alt={gm.kind} className="h-3.5 w-3.5 object-contain" />
                              {GEM_META[gm.kind].name} T{gm.tier}
                              {(gm.stars ?? 0) > 0 ? ` ★${gm.stars}` : ''} ({getGemStatLabel(gm.kind, gm.tier, gm.stars)})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Quick Lock / Unequip + 3 Direct Forge Shortcuts */}
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => g.handleToggleLock(equippedSlotItem.id)}
                        className="btn-murim-obsidian inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl text-[10px] font-bold text-amber-200"
                      >
                        {equippedSlotItem.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                        {equippedSlotItem.locked ? 'Buka Kunci' : 'Kunci Item'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          g.handleEquipItem(selectedHero.id, equipSlot, null);
                          setEquipSlot(null);
                        }}
                        className="btn-murim-obsidian inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl text-[10px] font-bold text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Lepas
                      </button>
                    </div>

                    <div className="text-[9px] font-bold uppercase tracking-wider text-amber-300/90 pt-0.5">
                      Pintasan Upgrade Bengkel
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => {
                          const id = equippedSlotItem.id;
                          setEquipSlot(null);
                          g.openWorkshopForItem('enhance', id);
                        }}
                        className="btn-murim-gold inline-flex min-h-[36px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[9px] font-bold"
                      >
                        <Hammer className="h-3 w-3" />
                        <span>Perkuat (+90)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = equippedSlotItem.id;
                          setEquipSlot(null);
                          g.openWorkshopForItem('ascension', id);
                        }}
                        className="btn-murim-crimson inline-flex min-h-[36px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[9px] font-bold"
                      >
                        <Star className="h-3 w-3 fill-current" />
                        <span>Ascension (★)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = equippedSlotItem.id;
                          setEquipSlot(null);
                          g.openWorkshopForItem('reforge', id);
                        }}
                        className="btn-murim-obsidian inline-flex min-h-[36px] flex-col items-center justify-center gap-0.5 rounded-xl border border-amber-400/60 px-1.5 py-1 text-[9px] font-bold text-amber-200"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Reforge Potensi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = equippedSlotItem.id;
                          setEquipSlot(null);
                          g.openWorkshopForItem('socket', id);
                        }}
                        className="btn-murim-jade inline-flex min-h-[36px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[9px] font-bold"
                      >
                        <Gem className="h-3 w-3" />
                        <span>Socket &amp; Relik</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column: Replace Equipment Candidates with Compact Filter + CP Delta Badge */}
                <div className="flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-black/45 p-3 min-h-0">
                  <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px] font-bold text-zinc-200 shrink-0">
                    <span>
                      Ganti {SLOT_LABELS[equipSlot]} ({slotCandidateEntries.length})
                      {equipSlot === 'weapon' && (
                        <span className="ml-1 text-[9px] font-semibold" style={{ color: reqWeaponMeta.color }}>
                          · {reqWeaponMeta.name}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGearFilter((f) => ({ ...f, stackDuplicates: !f.stackDuplicates }))}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold ${
                        gearFilter.stackDuplicates
                          ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                          : 'border-zinc-700 bg-black/60 text-zinc-400'
                      }`}
                    >
                      <Layers className="h-2.5 w-2.5" /> Tumpuk +0
                    </button>
                  </div>
                  <div className="mb-2 grid grid-cols-3 gap-1 shrink-0">
                    <select
                      aria-label="Filter Tier Ganti Gear"
                      value={String(gearFilter.tier)}
                      onChange={(e) =>
                        setGearFilter((f) => ({
                          ...f,
                          tier: e.target.value === 'all' ? 'all' : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5),
                        }))
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[9px] text-zinc-200 outline-none"
                    >
                      <option value="all">Tier: All</option>
                      <option value="5">T5</option>
                      <option value="4">T4</option>
                      <option value="3">T3</option>
                      <option value="2">T2</option>
                      <option value="1">T1</option>
                    </select>
                    <select
                      aria-label="Filter Rarity Ganti Gear"
                      value={gearFilter.rarity}
                      onChange={(e) => setGearFilter((f) => ({ ...f, rarity: e.target.value as 'all' | RarityId }))}
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[9px] text-zinc-200 outline-none"
                    >
                      <option value="all">Rarity: All</option>
                      <option value="mythic">Mythic</option>
                      <option value="legendary">Legendary</option>
                      <option value="epic">Epic</option>
                      <option value="rare">Rare</option>
                      <option value="common">Common</option>
                    </select>
                    <select
                      aria-label="Urutkan Ganti Gear"
                      value={gearFilter.sortBy}
                      onChange={(e) =>
                        setGearFilter((f) => ({ ...f, sortBy: e.target.value as EquipmentSortBy }))
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[9px] text-zinc-200 outline-none"
                    >
                      <option value="cp">Urut: Selisih CP</option>
                      <option value="heroMatch">★ Urut: Cocok {selectedHero.name}</option>
                      <option value="quality">Urut: Kualitas</option>
                      <option value="enhance">Urut: Level+</option>
                      <option value="stars">Urut: Bintang</option>
                    </select>
                  </div>
                  <div className="mb-1 text-[9px] text-zinc-400 shrink-0">
                    Klik 1× item untuk <strong>bandingkan Stat Dasar &amp; Sub-Stat</strong> · Klik 2× atau tekan tombol di bawah untuk Pasang/Wariskan.
                  </div>
                  <div className="flex-1 overflow-y-auto pr-1 min-h-0 space-y-2">
                    {slotCandidateEntries.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {slotCandidateEntries.map((entry) => {
                          const delta = entry.cp - equippedSlotCp;
                          const hm = candidateMatchMap.get(entry.item.id);
                          const badge =
                            gearFilter.sortBy === 'heroMatch' && hm?.compatible
                              ? hm.shortBadge
                              : delta >= 0
                                ? `+${delta.toLocaleString('id-ID')}`
                                : delta.toLocaleString('id-ID');
                          return (
                            <ItemSlotTile
                              key={entry.item.id}
                              item={entry.item}
                              selected={inspectedCandidate?.id === entry.item.id}
                              onSelect={handleCandidateClick}
                              powerScore={entry.cp}
                              stackCount={entry.stackCount}
                              badgeText={badge}
                              badgeTone={
                                gearFilter.sortBy === 'heroMatch'
                                  ? (hm && hm.matchedLines >= 3 ? 'emerald' : 'amber')
                                  : delta >= 0
                                    ? 'emerald'
                                    : 'amber'
                              }
                            />
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-10 text-center text-xs text-zinc-500">
                        Tidak ada {SLOT_LABELS[equipSlot]} bebas cocok di Tas.
                      </div>
                    )}

                    {/* Instant Side-by-Side Comparison when user clicks a candidate item */}
                    {inspectedCandidate && (
                      <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                        <GearComparePanel
                          leftItem={equippedSlotItem}
                          rightItem={inspectedCandidate}
                          leftLabel="Terpasang"
                          rightLabel="Kandidat"
                          heroId={selectedHero.id}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => handleQuickEquip(inspectedCandidate.id)}
                          className="btn-murim-jade inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl font-display text-xs font-bold"
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          <span>
                            {shouldOfferEquipInheritance(equippedSlotItem, inspectedCandidate)
                              ? 'Pakai & Wariskan Progres Gear Ini'
                              : 'Pasang Gear Ini'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-hidden min-h-0">
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <select
                    aria-label="Filter Tier Pasang Gear"
                    value={String(gearFilter.tier)}
                    onChange={(e) =>
                      setGearFilter((f) => ({
                        ...f,
                        tier: e.target.value === 'all' ? 'all' : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5),
                      }))
                    }
                    className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200 outline-none"
                  >
                    <option value="all">Tier: All</option>
                    <option value="5">T5</option>
                    <option value="4">T4</option>
                    <option value="3">T3</option>
                    <option value="2">T2</option>
                    <option value="1">T1</option>
                  </select>
                  <select
                    aria-label="Filter Rarity Pasang Gear"
                    value={gearFilter.rarity}
                    onChange={(e) => setGearFilter((f) => ({ ...f, rarity: e.target.value as 'all' | RarityId }))}
                    className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200 outline-none"
                  >
                    <option value="all">Rarity: All</option>
                    <option value="mythic">Mythic</option>
                    <option value="legendary">Legendary</option>
                    <option value="epic">Epic</option>
                    <option value="rare">Rare</option>
                    <option value="common">Common</option>
                  </select>
                  <select
                    aria-label="Urutkan Pasang Gear"
                    value={gearFilter.sortBy}
                    onChange={(e) =>
                      setGearFilter((f) => ({ ...f, sortBy: e.target.value as EquipmentSortBy }))
                    }
                    className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200 outline-none"
                  >
                    <option value="cp">Urut: CP</option>
                    <option value="heroMatch">★ Urut: Cocok {selectedHero.name}</option>
                    <option value="quality">Urut: Kualitas</option>
                    <option value="enhance">Urut: Level+</option>
                    <option value="stars">Urut: Bintang</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setGearFilter((f) => ({ ...f, stackDuplicates: !f.stackDuplicates }))}
                    className={`ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold ${
                      gearFilter.stackDuplicates
                        ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-700 bg-black/60 text-zinc-400'
                    }`}
                  >
                    <Layers className="h-3 w-3" /> Tumpuk +0
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto pr-1 min-h-0">
                  {slotCandidateEntries.length > 0 ? (
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                      {slotCandidateEntries.map((entry) => {
                        const hm = candidateMatchMap.get(entry.item.id);
                        return (
                          <ItemSlotTile
                            key={entry.item.id}
                            item={entry.item}
                            onSelect={handleQuickEquip}
                            powerScore={entry.cp}
                            stackCount={entry.stackCount}
                            badgeText={
                              gearFilter.sortBy === 'heroMatch' && hm?.compatible
                                ? hm.shortBadge
                                : `CP ${entry.cp.toLocaleString('id-ID')}`
                            }
                            badgeTone={
                              gearFilter.sortBy === 'heroMatch' && hm && hm.matchedLines >= 3 ? 'emerald' : 'amber'
                            }
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-xs text-zinc-500">
                      Tidak ada {SLOT_LABELS[equipSlot]} bebas cocok di Tas. Tempa dulu di Bengkel!
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1-Click Hero Screen Gear Inheritance Shortcut Modal (v3.6.3) */}
      {pendingEquipInherit && (
        <EquipInheritModal
          state={state}
          heroName={pendingEquipInherit.heroName}
          donorItem={pendingEquipInherit.donorItem}
          candidateItem={pendingEquipInherit.candidateItem}
          suggestion={pendingEquipInherit.suggestion}
          onConfirmInherit={(opts) => {
            const res = g.handleEquipWithInheritance(
              pendingEquipInherit.heroId,
              pendingEquipInherit.slot,
              pendingEquipInherit.candidateItem.id,
              opts,
            );
            if (res.ok) {
              setPendingEquipInherit(null);
              setEquipSlot(null);
            }
          }}
          onEquipPlain={() => {
            g.handleEquipItem(
              pendingEquipInherit.heroId,
              pendingEquipInherit.slot,
              pendingEquipInherit.candidateItem.id,
            );
            setPendingEquipInherit(null);
            setEquipSlot(null);
          }}
          onClose={() => setPendingEquipInherit(null)}
        />
      )}
    </div>
  );
};

const StatPill: React.FC<{
  label: string;
  value: string;
  color: string;
  tip?: string;
  subTag?: string;
  subTagTone?: 'neutral' | 'emerald';
  dimmed?: boolean;
  compact?: boolean;
  onClick?: () => void;
}> = ({ label, value, color, tip, subTag, subTagTone = 'neutral', dimmed = false, compact = false, onClick }) => (
  <button
    type="button"
    title={tip}
    onClick={onClick}
    className={`group rounded-xl border border-zinc-800 bg-black/55 flex items-center justify-between gap-1 text-left transition-colors hover:border-amber-400/65 hover:bg-amber-950/20 cursor-pointer ${
      dimmed ? 'opacity-55' : ''
    } ${compact ? 'px-1.5 py-1 text-[9.5px]' : 'px-2 py-1.5 text-[10px]'}`}
  >
    <span className="inline-flex items-center gap-0.5 text-zinc-400 font-semibold min-w-0">
      <span className="truncate">{label}</span>
      {!compact && <Info className="h-2.5 w-2.5 shrink-0 opacity-45 group-hover:opacity-100 text-amber-300" />}
    </span>
    <span className="inline-flex items-center gap-1 shrink-0">
      {subTag && (
        <span
          className={`rounded border px-1 py-0.2 text-[7.5px] font-bold ${
            subTagTone === 'emerald'
              ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-300'
              : 'bg-zinc-900 border-zinc-700/80 text-zinc-400'
          }`}
        >
          {subTag}
        </span>
      )}
      <strong style={{ color }}>{value}</strong>
    </span>
  </button>
);
