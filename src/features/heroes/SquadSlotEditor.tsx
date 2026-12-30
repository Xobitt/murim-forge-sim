import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ARTIFACT_MAP,
  FACTIONS,
  FACTION_MAP,
  HEROES,
  HERO_MAP,
  QI_ELEMENT_META,
  QI_REACTIONS,
  ROLES,
  SQUAD_PRESET_META,
  SQUAD_SLOT_LABELS,
  evaluateSquadFormation,
  evaluateSquadSynergiesPure,
  findHeroSquadAssignment,
  getHeroAwakeningInfo,
  getSquadFrontHeroIds,
  getSquadPossibleReactions,
  getSquadPresets,
  getSquadSlots,
  getSquadTacticalWarnings,
} from '../../core/engine';
import type {
  GameState,
  HeroComputedStats,
  HeroDamageType,
  HeroDef,
  HeroFactionId,
  HeroRarityTier,
  HeroRoleId,
  HeroTargetStyle,
  SquadId,
  SquadPresetId,
} from '../../core/types';
import { FormationBadge, RoleBadge } from '../../components/EnemyPortrait';

/** Reusable Gold (★1–★5) + Ruby Red Transcendence (★6–★10) star badge */
export const HeroStarBadge: React.FC<{ stars: number; compact?: boolean }> = ({ stars, compact }) => {
  if (stars <= 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900/90 px-1 py-0.2 text-[8px] font-bold text-zinc-400">
        <Lock className="h-2.5 w-2.5" /> ★0
      </span>
    );
  }
  const red = Math.max(0, stars - 5);
  if (red > 0) {
    return (
      <span
        title={`Transendensi Merah ★${stars}/10 (5 Emas + ${red} Merah)`}
        className={`inline-flex items-center gap-0.5 rounded border border-rose-400/75 bg-rose-950/75 px-1 font-black text-rose-300 ${
          compact ? 'text-[8px]' : 'text-[9px]'
        }`}
      >
        <span>{'★'.repeat(red)}</span>
        <span className="text-rose-200">★{stars}</span>
      </span>
    );
  }
  return (
    <span
      title={`Awakening Emas ★${stars}/10`}
      className={`inline-flex items-center font-bold text-amber-400 ${compact ? 'text-[9px]' : 'text-[10px]'}`}
    >
      {'★'.repeat(stars)}
    </span>
  );
};

/** Clear visual SSR (radiant gold-crimson) vs SR (imperial violet) badge */
export const HeroRarityBadge: React.FC<{ rarityTier?: HeroRarityTier; compact?: boolean }> = ({
  rarityTier,
  compact,
}) => {
  const isSSR = (rarityTier ?? 'SSR') === 'SSR';
  return (
    <span
      title={isSSR ? 'Pendekar SSR (Stat Dasar 100%)' : 'Pendekar SR (Stat Dasar 95%)'}
      className={`inline-flex shrink-0 items-center rounded border font-black tracking-wider ${
        compact ? 'px-1 py-0.2 text-[7.5px]' : 'px-1.5 py-0.5 text-[8.5px]'
      } ${
        isSSR
          ? 'border-amber-400/85 bg-gradient-to-r from-amber-500/30 via-orange-500/25 to-rose-500/30 text-amber-200'
          : 'border-purple-400/75 bg-purple-950/75 text-purple-200'
      }`}
    >
      {isSSR ? 'SSR' : 'SR'}
    </span>
  );
};

export function getHeroRarityFrameClass(rarityTier?: HeroRarityTier): string {
  return (rarityTier ?? 'SSR') === 'SSR'
    ? 'border-amber-400/85'
    : 'border-purple-400/80';
}

export const HeroPathBadge: React.FC<{ damageType: HeroDamageType; compact?: boolean }> = ({
  damageType,
  compact,
}) => (
  <span
    className={`rounded border font-bold ${compact ? 'px-1 py-0.2 text-[7.5px]' : 'px-1.5 py-0.5 text-[8.5px]'} ${
      damageType === 'qi'
        ? 'border-sky-400/55 bg-sky-950/60 text-sky-200'
        : 'border-orange-400/55 bg-orange-950/60 text-orange-200'
    }`}
  >
    {damageType === 'qi' ? 'Qi' : 'Fisik'}
  </span>
);

export const HeroFactionBadge: React.FC<{ factionId: HeroFactionId; compact?: boolean }> = ({
  factionId,
  compact,
}) => {
  const f = FACTION_MAP[factionId];
  if (!f) return null;
  return (
    <span
      className={`rounded border font-bold ${compact ? 'px-1 py-0.2 text-[7.5px]' : 'px-1.5 py-0.5 text-[8.5px]'} ${f.badgeCls}`}
    >
      {f.shortName}
    </span>
  );
};

const TARGET_LABEL: Record<HeroTargetStyle, string> = {
  single: 'Tunggal',
  cleave: 'Cleave',
  aoe: 'AoE',
  team: 'Tim',
};

type FunctionFilter = 'all' | 'aoe' | 'single' | 'heal_buff' | 'cc';
type GroupByMode = 'all' | 'role' | 'faction';

interface Props {
  state: GameState;
  activeSquadId: SquadId;
  selectedHeroId: string;
  allHeroStats: Record<string, HeroComputedStats>;
  onSelectHero: (heroId: string) => void;
  onSetSlot: (squadId: SquadId, slotIndex: number, heroId: string | null) => boolean;
  onSavePreset: (presetId: SquadPresetId, squadId: SquadId) => boolean;
  onApplyPreset: (presetId: SquadPresetId, squadId: SquadId) => boolean;
}

const PRESET_IDS: SquadPresetId[] = ['boss', 'abyss', 'arena'];

export const SquadSlotEditor: React.FC<Props> = ({
  state,
  activeSquadId,
  selectedHeroId,
  allHeroStats,
  onSelectHero,
  onSetSlot,
  onSavePreset,
  onApplyPreset,
}) => {
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [roleFilter, setRoleFilter] = useState<HeroRoleId | 'all'>('all');
  const [factionFilter, setFactionFilter] = useState<HeroFactionId | 'all'>('all');
  const [pathFilter, setPathFilter] = useState<HeroDamageType | 'all'>('all');
  const [funcFilter, setFuncFilter] = useState<FunctionFilter>('all');
  const [groupBy, setGroupBy] = useState<GroupByMode>('all');

  useEffect(() => {
    if (editingSlot === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingSlot(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingSlot]);

  const activeSquad = state.squads.find((s) => s.id === activeSquadId) ?? state.squads[0];
  const slots = useMemo(() => getSquadSlots(activeSquad), [activeSquad]);
  const frontIds = useMemo(() => getSquadFrontHeroIds(activeSquad), [activeSquad]);
  const heroIds = activeSquad.heroIds;
  const formation = useMemo(() => evaluateSquadFormation(heroIds, frontIds), [frontIds, heroIds]);
  const synergies = useMemo(() => evaluateSquadSynergiesPure(heroIds), [heroIds]);
  const reactions = useMemo(() => getSquadPossibleReactions(heroIds), [heroIds]);
  const warnings = useMemo(() => getSquadTacticalWarnings(heroIds), [heroIds]);
  const presets = useMemo(() => getSquadPresets(state), [state]);
  const totalSquadCp = useMemo(
    () => heroIds.reduce((sum, id) => sum + (allHeroStats[id]?.cp ?? 0), 0),
    [allHeroStats, heroIds],
  );

  const filteredPickerHeroes = useMemo(() => {
    return HEROES.filter((h) => {
      if (roleFilter !== 'all' && h.roleId !== roleFilter) return false;
      if (factionFilter !== 'all' && h.faction !== factionFilter) return false;
      if (pathFilter !== 'all' && h.damageType !== pathFilter) return false;
      if (funcFilter === 'aoe' && h.targetStyle !== 'aoe' && h.targetStyle !== 'cleave') return false;
      if (funcFilter === 'single' && h.targetStyle !== 'single') return false;
      if (funcFilter === 'heal_buff' && h.roleId !== 'support') return false;
      if (funcFilter === 'cc' && h.roleId !== 'controller') return false;
      return true;
    }).sort((a, b) => {
      const aUnlocked = (state.heroAwakening?.[a.id]?.stars ?? 0) >= 1 ? 1 : 0;
      const bUnlocked = (state.heroAwakening?.[b.id]?.stars ?? 0) >= 1 ? 1 : 0;
      if (aUnlocked !== bUnlocked) return bUnlocked - aUnlocked;
      return (allHeroStats[b.id]?.cp ?? 0) - (allHeroStats[a.id]?.cp ?? 0);
    });
  }, [allHeroStats, factionFilter, funcFilter, pathFilter, roleFilter, state.heroAwakening]);

  const groupedPickerSections = useMemo((): { key: string; title: string; color: string; heroes: HeroDef[] }[] => {
    if (groupBy === 'all') {
      return [{ key: 'all', title: '', color: '#fbbf24', heroes: filteredPickerHeroes }];
    }
    if (groupBy === 'role') {
      return ROLES.map((r) => ({
        key: r.id,
        title: r.name,
        color: r.color,
        heroes: filteredPickerHeroes.filter((h) => h.roleId === r.id),
      })).filter((g) => g.heroes.length > 0);
    }
    return FACTIONS.map((f) => ({
      key: f.id,
      title: `${f.name} — ${f.tagline}`,
      color: f.color,
      heroes: filteredPickerHeroes.filter((h) => h.faction === f.id),
    })).filter((g) => g.heroes.length > 0);
  }, [filteredPickerHeroes, groupBy]);

  if (!activeSquad?.unlocked) return null;

  return (
    <>
      <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-2.5 space-y-2">
        {/* Top Bar: Main 6-Slot Squad Title + CP + 3 Preset Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-display text-xs font-bold text-amber-200">
              <Users className="h-3.5 w-3.5 text-amber-400" />
              Regu Utama (6 Slot Bebas)
            </span>
            <span className="rounded-md border border-amber-500/40 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
              CP {totalSquadCp.toLocaleString('id-ID')}
            </span>
            <FormationBadge formation={formation} showDetail={false} />
          </div>

          {/* 3 Quick Tactical Presets */}
          <div className="flex flex-wrap items-center gap-1">
            {PRESET_IDS.map((pid) => {
              const meta = SQUAD_PRESET_META[pid];
              const preset = presets.find((p) => p.id === pid);
              const artName = preset?.artifactId ? ARTIFACT_MAP[preset.artifactId]?.name : 'Tanpa Pusaka';
              const heroNames = (preset?.slots ?? [])
                .map((id) => (id ? HERO_MAP[id]?.name : '—'))
                .join(', ');
              return (
                <div
                  key={pid}
                  className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-700/90 bg-zinc-950/90"
                  title={`${meta.name}: ${heroNames} · ${artName}`}
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(pid, activeSquad.id)}
                    className="inline-flex min-h-[26px] items-center gap-1 px-2 text-[9px] font-bold transition-colors hover:bg-zinc-800"
                    style={{ color: meta.color }}
                  >
                    <Check className="h-2.5 w-2.5" />
                    {meta.shortName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSavePreset(pid, activeSquad.id)}
                    title={`Simpan Regu Utama ke ${meta.name}`}
                    className="inline-flex min-h-[26px] items-center border-l border-zinc-800 px-1.5 text-zinc-400 hover:bg-amber-500/20 hover:text-amber-200"
                  >
                    <Bookmark className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6 Tactical Free Slots: Row 1 = 3 Depan, Row 2 = 3 Belakang */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {slots.map((hid, idx) => {
            const hero = hid ? HERO_MAP[hid] : null;
            const st = hid ? allHeroStats[hid] : null;
            const awk = hid ? getHeroAwakeningInfo(state, hid) : null;
            const isFront = idx < 3;
            const isSelected = Boolean(hid && hid === selectedHeroId);

            if (!hero) {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setEditingSlot(idx)}
                  className="flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-zinc-700 bg-black/40 p-1.5 text-zinc-400 transition-colors hover:border-amber-400/70 hover:text-amber-200"
                >
                  <span className="text-[8px] font-bold uppercase tracking-wider text-zinc-500">
                    {SQUAD_SLOT_LABELS[idx]}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold">
                    <Plus className="h-3 w-3" /> Pilih Pendekar
                  </span>
                </button>
              );
            }

            return (
              <div
                key={idx}
                onClick={() => onSelectHero(hero.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectHero(hero.id)}
                className={`relative flex items-center gap-1.5 rounded-xl border p-1.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-amber-400 bg-amber-950/35'
                    : isFront
                      ? 'border-sky-500/35 bg-black/55 hover:border-amber-500/50'
                      : 'border-purple-500/35 bg-black/55 hover:border-amber-500/50'
                }`}
              >
                <div
                  className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 bg-black ${getHeroRarityFrameClass(hero.rarityTier)}`}
                >
                  <img src={hero.portrait} alt={hero.name} className="h-full w-full object-cover object-top" />
                  <span
                    className={`absolute left-0 top-0 rounded-br px-1 text-[6px] font-black tracking-wider ${
                      (hero.rarityTier ?? 'SSR') === 'SSR'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-purple-600 text-white'
                    }`}
                  >
                    {hero.rarityTier ?? 'SSR'}
                  </span>
                  <span
                    className={`absolute inset-x-0 bottom-0 text-center text-[6px] font-black uppercase ${
                      isFront ? 'bg-sky-900/95 text-sky-200' : 'bg-purple-900/95 text-purple-200'
                    }`}
                  >
                    {isFront ? `DPN ${idx + 1}` : `BLK ${idx - 2}`}
                  </span>
                </div>

                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate text-[10px] font-bold text-[#f2ece1]">{hero.name}</span>
                      <HeroRarityBadge rarityTier={hero.rarityTier} compact />
                    </div>
                    <button
                      type="button"
                      aria-label={`Ganti slot ${SQUAD_SLOT_LABELS[idx]}`}
                      title={`Ganti Hero di ${SQUAD_SLOT_LABELS[idx]}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingSlot(idx);
                      }}
                      className="rounded border border-zinc-700 bg-zinc-900/90 p-0.5 text-zinc-300 hover:border-amber-400 hover:text-amber-200"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-0.5">
                    <RoleBadge roleId={hero.roleId} compact />
                    <HeroPathBadge damageType={hero.damageType} compact />
                    <HeroFactionBadge factionId={hero.faction} compact />
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[9px]">
                    <span className="font-bold text-amber-300">
                      {(st?.cp ?? 0).toLocaleString('id-ID')}
                    </span>
                    <div className="flex items-center gap-1">
                      {awk && <HeroStarBadge stars={awk.stars} compact />}
                      {heroIds.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Kosongkan ${SQUAD_SLOT_LABELS[idx]}`}
                          title="Kosongkan slot"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetSlot(activeSquad.id, idx, null);
                          }}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Role Synergies + 3-Faction Synergies Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-800/80 pt-1.5 text-[9px]">
          {synergies.roleSynergies.map((rs) => (
            <span
              key={rs.id}
              title={rs.effectLabel}
              className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-bold"
              style={{
                borderColor: `${rs.color}88`,
                backgroundColor: `${rs.color}18`,
                color: rs.color,
              }}
            >
              <Shield className="h-2.5 w-2.5 shrink-0" />
              <span>{rs.name}</span>
              <span className="hidden sm:inline font-normal text-zinc-200">({rs.effectLabel})</span>
            </span>
          ))}
          {synergies.factionSynergies.map((fs) => (
            <span
              key={fs.factionId}
              title={fs.effectLabel}
              className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-bold"
              style={{
                borderColor: `${fs.color}88`,
                backgroundColor: `${fs.color}1a`,
                color: fs.color,
              }}
            >
              <Layers className="h-2.5 w-2.5 shrink-0" />
              <span>
                {fs.shortName} ({fs.tier}/6)
              </span>
              <span className="hidden md:inline font-normal text-zinc-200">· {fs.effectLabel}</span>
            </span>
          ))}
          {synergies.roleSynergies.length === 0 && synergies.factionSynergies.length === 0 && (
            <span className="text-zinc-500">
              Pasang 6 Role berbeda (Harmoni Enam Jalan), 2+ Role sama, atau 2/4/6 Faksi sama untuk mengaktifkan Sinergi!
            </span>
          )}
        </div>

        {/* Bottom Strip: Possible Qi Reactions + Non-Blocking Tactical Warnings */}
        <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
          {reactions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Sparkles className="h-3 w-3 text-purple-300" />
              {reactions.map((rid) => (
                <span
                  key={rid}
                  className="rounded border border-purple-500/40 bg-purple-950/50 px-1.5 py-0.2 font-bold"
                  style={{ color: QI_REACTIONS[rid].color }}
                >
                  {QI_REACTIONS[rid].name}
                </span>
              ))}
            </div>
          )}
          {warnings.map((w, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/40 px-1.5 py-0.2 font-semibold text-amber-200"
            >
              <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-amber-400" />
              {w}
            </span>
          ))}
        </div>
      </div>

      {/* Redesigned 18-Hero Tactical Picker Modal (Filters + Grouping + Specialty Micro-Badges) */}
      {editingSlot !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
          <div className="obsidian-glass murim-ornate flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 p-3.5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-200">
                  Pilih Pendekar — Regu Utama ({SQUAD_SLOT_LABELS[editingSlot]})
                </h3>
                <p className="text-[10px] text-zinc-400">
                  Bebas kombinasikan 6 Slot (3 Depan + 3 Belakang) untuk memicu Sinergi Role &amp; Sinergi 3 Faksi Murim.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pemilih Hero"
                onClick={() => setEditingSlot(null)}
                className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Compact Filter + Grouping Controls */}
            <div className="mb-2.5 space-y-1.5 shrink-0">
              {/* Row 1: Grouping Toggle + Path + Function */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/60 p-0.5 text-[9px] font-bold">
                  <span className="px-1.5 text-zinc-400">Kelompok:</span>
                  {(
                    [
                      ['all', 'Semua'],
                      ['role', 'Per Role'],
                      ['faction', 'Per Faksi'],
                    ] as [GroupByMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setGroupBy(mode)}
                      className={`rounded-md px-2 py-0.5 transition-colors ${
                        groupBy === mode ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold">
                  {(
                    [
                      ['all', 'Semua Jalur'],
                      ['physical', 'Fisik'],
                      ['qi', 'Qi'],
                    ] as [HeroDamageType | 'all', string][]
                  ).map(([p, label]) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPathFilter(p)}
                      className={`rounded-md border px-2 py-0.5 ${
                        pathFilter === p
                          ? p === 'qi'
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : p === 'physical'
                              ? 'border-orange-400 bg-orange-500/20 text-orange-200'
                              : 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-zinc-800 bg-black/50 text-zinc-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}

                  <span className="mx-0.5 text-zinc-700">|</span>

                  {(
                    [
                      ['all', 'Semua Fungsi'],
                      ['aoe', 'AoE'],
                      ['single', 'Tunggal'],
                      ['heal_buff', 'Heal/Buff'],
                      ['cc', 'Kontrol'],
                    ] as [FunctionFilter, string][]
                  ).map(([fn, label]) => (
                    <button
                      key={fn}
                      type="button"
                      onClick={() => setFuncFilter(fn)}
                      className={`rounded-md border px-2 py-0.5 ${
                        funcFilter === fn
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-800 bg-black/50 text-zinc-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Role Filter + 3 Faction Filter */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                    roleFilter === 'all'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Semua Role
                </button>
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRoleFilter(r.id)}
                    className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                      roleFilter === r.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    {r.name}
                  </button>
                ))}
                <span className="mx-0.5 text-zinc-700">|</span>
                <button
                  type="button"
                  onClick={() => setFactionFilter('all')}
                  className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                    factionFilter === 'all'
                      ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Semua Faksi
                </button>
                {FACTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFactionFilter(f.id)}
                    className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                      factionFilter === f.id ? f.badgeCls : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    {f.shortName}
                  </button>
                ))}
              </div>
            </div>

            {/* Grouped / Flat 18-Hero Picker Grid */}
            <div className="flex-1 space-y-3 overflow-y-auto pr-1 min-h-0">
              {groupedPickerSections.length === 0 && (
                <div className="py-10 text-center text-xs text-zinc-500">
                  Tidak ada Pendekar cocok dengan kombinasi filter ini.
                </div>
              )}
              {groupedPickerSections.map((sec) => (
                <div key={sec.key} className="space-y-1.5">
                  {sec.title && (
                    <div
                      className="flex items-center justify-between border-b border-zinc-800 pb-1 text-[10px] font-black uppercase tracking-wider"
                      style={{ color: sec.color }}
                    >
                      <span>{sec.title}</span>
                      <span className="text-zinc-400">{sec.heroes.length} Pendekar</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                    {sec.heroes.map((h) => {
                      const awk = getHeroAwakeningInfo(state, h.id);
                      const st = allHeroStats[h.id];
                      const assign = findHeroSquadAssignment(state.squads, h.id);
                      const isHere = assign?.squadId === activeSquad.id && assign?.slotIndex === editingSlot;
                      const disabled = awk.isLocked;

                      return (
                        <button
                          key={h.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            const ok = onSetSlot(activeSquad.id, editingSlot, h.id);
                            if (ok) {
                              onSelectHero(h.id);
                              setEditingSlot(null);
                            }
                          }}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-colors ${
                            isHere
                              ? 'border-emerald-400 bg-emerald-950/35'
                              : disabled
                                ? 'border-zinc-800/80 bg-black/40 opacity-50 cursor-not-allowed'
                                : 'border-zinc-800 bg-black/55 hover:border-amber-400/75 hover:bg-amber-950/20'
                          }`}
                        >
                          <div
                            className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 bg-black ${getHeroRarityFrameClass(h.rarityTier)}`}
                          >
                            <img
                              src={h.portrait}
                              alt={h.name}
                              className={`h-full w-full object-cover object-top ${awk.isLocked ? 'grayscale opacity-50' : ''}`}
                            />
                            <span
                              className={`absolute left-0 top-0 rounded-br px-1 text-[6.5px] font-black tracking-wider ${
                                (h.rarityTier ?? 'SSR') === 'SSR'
                                  ? 'bg-amber-500 text-zinc-950'
                                  : 'bg-purple-600 text-white'
                              }`}
                            >
                              {h.rarityTier ?? 'SSR'}
                            </span>
                            <span className="absolute inset-x-0 bottom-0 bg-black/85 text-center text-[6.5px] font-bold text-zinc-200">
                              {TARGET_LABEL[h.targetStyle]}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="truncate font-display text-xs font-bold text-[#f2ece1]">{h.name}</span>
                                <HeroRarityBadge rarityTier={h.rarityTier} compact />
                              </div>
                              <span
                                className={`shrink-0 rounded px-1 py-0.2 text-[8px] font-bold ${
                                  awk.isLocked
                                    ? 'bg-zinc-900 text-zinc-400'
                                    : assign
                                      ? isHere
                                        ? 'bg-emerald-950 text-emerald-300'
                                        : 'bg-amber-950 text-amber-300'
                                      : 'bg-zinc-900 text-zinc-300'
                                }`}
                              >
                                {awk.isLocked
                                  ? `${awk.shards}/30`
                                  : assign
                                    ? `Slot ${assign.slotIndex + 1}`
                                    : 'Cadangan'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-0.5">
                              <RoleBadge roleId={h.roleId} compact />
                              <HeroPathBadge damageType={h.damageType} compact />
                              <HeroFactionBadge factionId={h.faction} compact />
                              <span className={`rounded border px-1 text-[7.5px] font-bold ${QI_ELEMENT_META[h.qiElement].bgCls}`}>
                                {QI_ELEMENT_META[h.qiElement].name}
                              </span>
                            </div>
                            <div className="truncate text-[8.5px] text-sky-200/90 font-semibold">
                              {h.specialtyTag}
                            </div>
                            <div className="flex items-center justify-between text-[9px]">
                              <span className="font-bold text-amber-300">
                                {awk.isLocked ? 'Terkunci (Rekrut di Tab Hero)' : `CP ${(st?.cp ?? 0).toLocaleString('id-ID')}`}
                              </span>
                              <HeroStarBadge stars={awk.stars} compact />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
