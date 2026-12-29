import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ARTIFACT_MAP,
  HEROES,
  HERO_MAP,
  QI_ELEMENT_META,
  QI_REACTIONS,
  ROLES,
  SQUAD_PRESET_META,
  SQUAD_SLOT_LABELS,
  evaluateSquadFormation,
  findHeroSquadAssignment,
  getHeroAwakeningInfo,
  getSquadPossibleReactions,
  getSquadPresets,
  getSquadSlots,
  getSquadTacticalWarnings,
  isSquadOnActiveExpedition,
} from '../../core/engine';
import type {
  GameState,
  HeroComputedStats,
  HeroRoleId,
  QiElement,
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
const QI_ELEMENTS: QiElement[] = ['bara', 'embun', 'guntur', 'bayangan', 'langit'];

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
  const [qiFilter, setQiFilter] = useState<QiElement | 'all'>('all');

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
  const heroIds = activeSquad.heroIds;
  const squadBusy = isSquadOnActiveExpedition(state, activeSquadId);
  const formation = useMemo(() => evaluateSquadFormation(heroIds), [heroIds]);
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
      if (qiFilter !== 'all' && h.qiElement !== qiFilter) return false;
      return true;
    }).sort((a, b) => {
      const aUnlocked = (state.heroAwakening?.[a.id]?.stars ?? 0) >= 1 ? 1 : 0;
      const bUnlocked = (state.heroAwakening?.[b.id]?.stars ?? 0) >= 1 ? 1 : 0;
      if (aUnlocked !== bUnlocked) return bUnlocked - aUnlocked;
      return (allHeroStats[b.id]?.cp ?? 0) - (allHeroStats[a.id]?.cp ?? 0);
    });
  }, [allHeroStats, qiFilter, roleFilter, state.heroAwakening]);

  if (!activeSquad.unlocked) return null;

  return (
    <>
      <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-2.5 space-y-2">
        {/* Top Bar: Squad Title + CP + 3 Preset Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-display text-xs font-bold text-amber-200">
              <Users className="h-3.5 w-3.5 text-amber-400" />
              Formasi Bebas Regu {activeSquadId}
            </span>
            <span className="rounded-md border border-amber-500/40 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
              CP {totalSquadCp.toLocaleString('id-ID')}
            </span>
            <FormationBadge formation={formation} showDetail={false} />
            {squadBusy && (
              <span className="rounded-md border border-sky-400/60 bg-sky-950/70 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                Sedang Misi (Terkunci)
              </span>
            )}
          </div>

          {/* 3 Tactical Team Presets */}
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
                    disabled={squadBusy}
                    onClick={() => onApplyPreset(pid, activeSquadId)}
                    className="inline-flex min-h-[26px] items-center gap-1 px-2 text-[9px] font-bold transition-colors hover:bg-zinc-800 disabled:opacity-40"
                    style={{ color: meta.color }}
                  >
                    <Check className="h-2.5 w-2.5" />
                    {meta.shortName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSavePreset(pid, activeSquadId)}
                    title={`Simpan Regu ${activeSquadId} ke ${meta.name}`}
                    className="inline-flex min-h-[26px] items-center border-l border-zinc-800 px-1.5 text-zinc-400 hover:bg-amber-500/20 hover:text-amber-200"
                  >
                    <Bookmark className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4 Tactical Free Slots (2 Front + 2 Back) */}
        <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
          {slots.map((hid, idx) => {
            const hero = hid ? HERO_MAP[hid] : null;
            const st = hid ? allHeroStats[hid] : null;
            const awk = hid ? getHeroAwakeningInfo(state, hid) : null;
            const isFront = idx < 2;
            const isSelected = Boolean(hid && hid === selectedHeroId);

            if (!hero) {
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={squadBusy}
                  onClick={() => setEditingSlot(idx)}
                  className="flex min-h-[62px] flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-zinc-700 bg-black/40 p-1.5 text-zinc-400 transition-colors hover:border-amber-400/70 hover:text-amber-200 disabled:opacity-40"
                >
                  <span className="text-[8px] font-bold uppercase tracking-wider text-zinc-500">
                    {SQUAD_SLOT_LABELS[idx]}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold">
                    <Plus className="h-3 w-3" /> Pilih Hero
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
                      ? 'border-sky-500/30 bg-black/55 hover:border-amber-500/50'
                      : 'border-purple-500/30 bg-black/55 hover:border-amber-500/50'
                }`}
              >
                <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-amber-400/60 bg-black">
                  <img src={hero.portrait} alt={hero.name} className="h-full w-full object-cover object-top" />
                  <span
                    className={`absolute inset-x-0 bottom-0 text-center text-[6px] font-black uppercase ${
                      isFront ? 'bg-sky-900/90 text-sky-200' : 'bg-purple-900/90 text-purple-200'
                    }`}
                  >
                    {isFront ? `DPN ${idx + 1}` : `BLK ${idx - 1}`}
                  </span>
                </div>

                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-bold text-[#f2ece1]">{hero.name}</span>
                    <button
                      type="button"
                      disabled={squadBusy}
                      aria-label={`Ganti slot ${SQUAD_SLOT_LABELS[idx]}`}
                      title={`Ganti Hero di ${SQUAD_SLOT_LABELS[idx]}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingSlot(idx);
                      }}
                      className="rounded border border-zinc-700 bg-zinc-900/90 p-0.5 text-zinc-300 hover:border-amber-400 hover:text-amber-200 disabled:opacity-35"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    <RoleBadge roleId={hero.roleId} compact />
                    {awk && <HeroStarBadge stars={awk.stars} compact />}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[9px]">
                    <span className="font-bold text-amber-300">
                      {(st?.cp ?? 0).toLocaleString('id-ID')}
                    </span>
                    {heroIds.length > 1 && !squadBusy && (
                      <button
                        type="button"
                        aria-label={`Kosongkan ${SQUAD_SLOT_LABELS[idx]}`}
                        title="Kosongkan slot"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetSlot(activeSquadId, idx, null);
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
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

      {/* 18-Hero Tactical Picker Modal */}
      {editingSlot !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
          <div className="obsidian-glass murim-ornate flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 p-3.5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-200">
                  Pilih Pendekar — Regu {activeSquadId} ({SQUAD_SLOT_LABELS[editingSlot]})
                </h3>
                <p className="text-[10px] text-zinc-400">
                  Bebas kombinasikan 18 Hero (mis. 2 Penghancur / 2 Tabib). Hero dari regu lain yang siaga akan otomatis bertukar posisi.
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

            {/* Role & Qi Element Filters */}
            <div className="mb-2.5 space-y-1.5 shrink-0">
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                    roleFilter === 'all'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Semua Role (18)
                </button>
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRoleFilter(r.id)}
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                      roleFilter === r.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setQiFilter('all')}
                  className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold ${
                    qiFilter === 'all'
                      ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Semua Qi
                </button>
                {QI_ELEMENTS.map((el) => (
                  <button
                    key={el}
                    type="button"
                    onClick={() => setQiFilter(el)}
                    className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold ${
                      qiFilter === el
                        ? QI_ELEMENT_META[el].bgCls
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    Qi {QI_ELEMENT_META[el].name}
                  </button>
                ))}
              </div>
            </div>

            {/* 18-Hero Grid */}
            <div className="grid flex-1 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 min-h-0">
              {filteredPickerHeroes.map((h) => {
                const awk = getHeroAwakeningInfo(state, h.id);
                const st = allHeroStats[h.id];
                const assign = findHeroSquadAssignment(state.squads, h.id);
                const isHere = assign?.squadId === activeSquadId && assign?.slotIndex === editingSlot;
                const otherBusy = assign ? isSquadOnActiveExpedition(state, assign.squadId) : false;
                const disabled = awk.isLocked || otherBusy;

                return (
                  <button
                    key={h.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      const ok = onSetSlot(activeSquadId, editingSlot, h.id);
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
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-amber-400/50 bg-black">
                      <img
                        src={h.portrait}
                        alt={h.name}
                        className={`h-full w-full object-cover object-top ${awk.isLocked ? 'grayscale opacity-50' : ''}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-display text-xs font-bold text-[#f2ece1]">{h.name}</span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.2 text-[8px] font-bold ${
                            awk.isLocked
                              ? 'bg-zinc-900 text-zinc-400'
                              : assign
                                ? assign.squadId === activeSquadId
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : otherBusy
                                    ? 'bg-sky-950 text-sky-300'
                                    : 'bg-amber-950 text-amber-300'
                                : 'bg-zinc-900 text-zinc-300'
                          }`}
                        >
                          {awk.isLocked
                            ? `${awk.shards}/30`
                            : assign
                              ? otherBusy
                                ? `R${assign.squadId} MISI`
                                : `Regu ${assign.squadId}`
                              : 'Cadangan'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <RoleBadge roleId={h.roleId} compact />
                        <span className={`rounded border px-1 text-[8px] font-bold ${QI_ELEMENT_META[h.qiElement].bgCls}`}>
                          {QI_ELEMENT_META[h.qiElement].name}
                        </span>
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
        </div>
      )}
    </>
  );
};
