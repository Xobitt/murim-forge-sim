import React, { useMemo, useState } from 'react';
import {
  Gift,
  Lock,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  HEROES,
  HERO_MAP,
  RARITY_META,
  SLOT_LABELS,
  SLOT_ORDER,
  SQUAD_UNLOCK_CONFIG,
  canUnlockSquad,
  computeHeroStats,
  getHeroAwakeningInfo,
  getItemPowerScore,
} from '../../core/engine';
import type { SlotId, SquadId } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';

/** Dedicated Tab 3: Full management of 12 Heroes, 6 interactive gear slots & Awakening ★1–★5 */
export const HeroScreen: React.FC = () => {
  const g = useGame();
  const { state, repLv } = g;

  const [activeSquadId, setActiveSquadId] = useState<SquadId>(1);
  const [selectedHeroId, setSelectedHeroId] = useState<string>('kael');
  const [equipSlot, setEquipSlot] = useState<SlotId | null>(null);

  const squads = state.squads ?? [];
  const activeSquad = squads.find((s) => s.id === activeSquadId) ?? squads[0];
  const squadHeroes = HEROES.filter((h) => (h.squadId ?? 1) === activeSquadId);
  const busyHeroIds = useMemo(
    () => new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds)),
    [state.expeditions],
  );

  const selectedHero =
    squadHeroes.find((h) => h.id === selectedHeroId) ?? squadHeroes[0] ?? HEROES[0];
  const heroStats = computeHeroStats(state, selectedHero.id);
  const heroAwk = getHeroAwakeningInfo(state, selectedHero.id);
  const canAwaken = heroAwk.stars < 5 && heroAwk.shards >= heroAwk.costNext;
  const heroLoadout = state.heroLoadouts[selectedHero.id] ?? {};
  const equippedItemCount = SLOT_ORDER.filter((s) => !!heroLoadout[s]).length;
  const isSelectedBusy = busyHeroIds.has(selectedHero.id);

  const nextAwkMult = Math.min(5, heroAwk.stars + 1);
  const nextStatMultPct = Math.round((nextAwkMult - 1) * 22);
  const curStatMultPct = Math.round((heroAwk.stars - 1) * 22);

  const slotCandidates = useMemo(() => {
    if (!equipSlot) return [];
    return state.inventory
      .filter((it) => it.slot === equipSlot && (!it.equippedBy || it.equippedBy === selectedHero.id))
      .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a));
  }, [equipSlot, selectedHero.id, state.inventory]);

  const handleSelectSquad = (sid: SquadId) => {
    setActiveSquadId(sid);
    const firstHero = HEROES.find((h) => (h.squadId ?? 1) === sid);
    if (firstHero) setSelectedHeroId(firstHero.id);
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 md:grid-cols-[245px_1fr] lg:grid-cols-[285px_1fr] min-h-0 overflow-hidden">
      {/* Left: Squad Switcher + 4 Hero Roster Cards */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-2.5 min-h-0">
        <div className="grid grid-cols-3 gap-1 shrink-0">
          {([1, 2, 3] as SquadId[]).map((sid) => {
            const sq = squads.find((s) => s.id === sid);
            const unlocked = Boolean(sq?.unlocked);
            const active = activeSquadId === sid;
            return (
              <button
                key={sid}
                type="button"
                onClick={() => handleSelectSquad(sid)}
                className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1 text-[10px] font-bold transition-all ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : unlocked
                      ? 'btn-murim-obsidian text-zinc-300'
                      : 'border-zinc-800 bg-black/50 text-zinc-500'
                }`}
              >
                <span>Regu {sid}</span>
                {!unlocked && (
                  <span className="inline-flex items-center gap-0.5 text-[8px] text-rose-400">
                    <Lock className="h-2.5 w-2.5" /> Rep {SQUAD_UNLOCK_CONFIG[sid].reqRepLv}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {!activeSquad?.unlocked && activeSquadId !== 1 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-amber-500/40 bg-black/50 p-3 text-center">
            <Lock className="h-6 w-6 text-amber-400" />
            <div className="font-display text-xs font-bold text-amber-200">
              Regu {activeSquadId} Terkunci
            </div>
            <p className="text-[10px] text-zinc-300">
              Rep Lv.{SQUAD_UNLOCK_CONFIG[activeSquadId].reqRepLv} (saat ini Lv.{repLv}) atau Abyss Lt.{SQUAD_UNLOCK_CONFIG[activeSquadId].reqFloor}
            </p>
            <div className="text-[11px] font-bold text-amber-300">
              {SQUAD_UNLOCK_CONFIG[activeSquadId].goldCost.toLocaleString('id-ID')}g
            </div>
            <button
              type="button"
              disabled={!canUnlockSquad(state, activeSquadId as 2 | 3).ok}
              onClick={() => g.handleUnlockSquad(activeSquadId as 2 | 3)}
              className="btn-murim-gold min-h-[36px] w-full rounded-xl text-[11px] font-bold disabled:opacity-40"
            >
              Buka Regu {activeSquadId}
            </button>
          </div>
        ) : (
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 min-h-0">
            {squadHeroes.map((hero) => {
              const st = computeHeroStats(state, hero.id);
              const awk = getHeroAwakeningInfo(state, hero.id);
              const readyAwk = awk.stars < 5 && awk.shards >= awk.costNext;
              const isBusy = busyHeroIds.has(hero.id);
              const isActive = selectedHero.id === hero.id;
              return (
                <button
                  key={hero.id}
                  type="button"
                  onClick={() => setSelectedHeroId(hero.id)}
                  className={`relative flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-all ${
                    isActive
                      ? 'border-amber-400 bg-amber-950/40 shadow-[0_0_14px_rgba(245,158,11,0.22)]'
                      : 'border-zinc-800/90 bg-black/45 hover:border-amber-500/45'
                  }`}
                >
                  {readyAwk && (
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                  )}
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-amber-400/60 bg-black">
                    <img src={hero.portrait} alt={hero.name} className="h-full w-full object-cover object-top" />
                    {isBusy && (
                      <span className="absolute inset-x-0 bottom-0 bg-sky-600/90 text-center text-[7px] font-bold text-white">
                        MISI
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-xs font-bold text-[#f2ece1]">{hero.name}</div>
                    <div className="truncate text-[9px] text-zinc-400">{hero.role}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                      <span className="font-bold text-amber-300">CP {st.cp.toLocaleString('id-ID')}</span>
                      <span className="text-[9px] text-amber-400">{'★'.repeat(awk.stars)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => g.setModal('relic', true)}
          className="btn-murim-obsidian inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-xl text-[10px] font-bold text-purple-200"
        >
          <Gift className="h-3.5 w-3.5 text-purple-300" />
          Peti Relik ({state.relicChest.tickets} Tiket)
        </button>
      </aside>

      {/* Right: Hero Detail Stage (Portrait + 6 Gear Slots + Full Stats + Set Bonus + Awakening) */}
      <section className="obsidian-glass murim-ornate relative flex flex-col gap-2.5 overflow-y-auto rounded-2xl border border-amber-500/35 p-3 min-h-0">
        <AmbientParticles variant="altar" />

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col gap-3">
          {/* Top Row: Portrait + Info + 6 Interactive Equipment Slots */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.05fr_1fr]">
            {/* Portrait & Identity Card */}
            <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-black/50 p-3">
              <div className="relative h-28 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-black shadow-[0_0_24px_rgba(245,158,11,0.28)] sm:h-32 sm:w-28">
                <img
                  src={selectedHero.portrait}
                  alt={selectedHero.name}
                  className="h-full w-full object-cover object-top"
                />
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
                  <span className="rounded-md border border-amber-400/40 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                    Regu {selectedHero.squadId ?? 1}
                  </span>
                </div>
                <div className="text-[10px] text-zinc-400">
                  {selectedHero.title} · <strong className="text-zinc-200">{selectedHero.role}</strong>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-lg font-black text-amber-300 sm:text-xl">
                    CP {heroStats.cp.toLocaleString('id-ID')}
                  </span>
                  <span className="text-[10px] text-amber-400">{'★'.repeat(heroAwk.stars)}</span>
                </div>
                <div
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-semibold ${
                    heroAwk.passiveActive
                      ? 'border-emerald-500/45 bg-emerald-950/45 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Pasif: {heroAwk.passiveLabel} {!heroAwk.passiveActive && '(Buka ★2)'}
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

              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
                {SLOT_ORDER.map((slot) => {
                  const itemId = heroLoadout[slot];
                  const item = itemId ? state.inventory.find((i) => i.id === itemId) : undefined;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setEquipSlot(slot)}
                      title={`${SLOT_LABELS[slot]}${item ? `: ${item.name} (+${item.enhanceLevel})` : ' (Kosong)'}`}
                      className={`rpg-slot relative flex aspect-square flex-col items-center justify-center rounded-xl border p-1 transition-all ${
                        item
                          ? `${RARITY_META[item.rarity].border} ${getEnhanceGlowClass(item.enhanceLevel)} hover:scale-105`
                          : 'border-dashed border-zinc-700 hover:border-amber-400/70'
                      }`}
                    >
                      {item ? (
                        <>
                          <ItemIcon icon={item.icon} tint={item.tint} alt={item.name} className="h-[74%] w-[74%]" />
                          {item.enhanceLevel > 0 && (
                            <span className="absolute right-0.5 top-0.5 rounded bg-black/90 px-0.5 text-[7px] font-bold text-amber-300 border border-amber-500/40">
                              +{item.enhanceLevel}
                            </span>
                          )}
                          {(item.stars ?? 0) > 0 && (
                            <span
                              className={`absolute bottom-0.5 left-0.5 rounded px-0.5 text-[7px] font-bold ${
                                (item.stars ?? 0) >= 4 ? 'bg-rose-950/95 text-rose-200' : 'bg-black/90 text-amber-300'
                              }`}
                            >
                              ★{item.stars}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[8px] font-semibold uppercase text-zinc-500">
                          {SLOT_LABELS[slot].slice(0, 4)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-[9px] text-zinc-400 text-center">
                Ketuk slot untuk memasang, mengganti, atau melepas equipment
              </p>
            </div>
          </div>

          {/* Middle Row: 7 Full Stats & Active Set Bonuses */}
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[1.15fr_1fr]">
            <div className="rounded-2xl border border-zinc-800 bg-black/50 p-3 space-y-2">
              <div className="font-display text-xs font-bold text-amber-200">Stat Lengkap Hero</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <StatPill label="ATK" value={heroStats.atk.toLocaleString('id-ID')} color="#fb7185" />
                <StatPill label="DEF" value={heroStats.def.toLocaleString('id-ID')} color="#38bdf8" />
                <StatPill label="HP" value={heroStats.hp.toLocaleString('id-ID')} color="#34d399" />
                <StatPill label="CRIT" value={`${heroStats.crit}%`} color="#fbbf24" />
                <StatPill label="SPD" value={heroStats.spd.toLocaleString('id-ID')} color="#a78bfa" />
                <StatPill label="Boss DMG" value={`+${heroStats.bossDmg}%`} color="#f97316" />
                <StatPill label="Lifesteal" value={`${heroStats.lifesteal}%`} color="#f472b6" />
                <StatPill label="Drop+" value={`+${heroStats.rareDropPct}%`} color="#2dd4bf" />
              </div>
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
                <div className="py-3 text-center text-[10px] text-zinc-500">Belum ada set equipment terpasang.</div>
              )}
            </div>
          </div>

          {/* Bottom Row: Awakening ★1–★5 Panel */}
          <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-xs font-bold text-amber-200">
                    Awakening Bintang ({heroAwk.stars}/5)
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star
                        key={i}
                        className={`h-3 w-3 ${i < heroAwk.stars ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'}`}
                      />
                    ))}
                  </span>
                </div>
                {heroAwk.stars < 5 ? (
                  <>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-rose-400 transition-all duration-300"
                          style={{ width: `${Math.min(100, (heroAwk.shards / Math.max(1, heroAwk.costNext)) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-amber-200 shrink-0">
                        Shard: {heroAwk.shards}/{heroAwk.costNext}
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-300">
                      Bonus Stat Dasar: <strong>+{curStatMultPct}%</strong> →{' '}
                      <strong className="text-emerald-300">+{nextStatMultPct}%</strong>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] font-bold text-amber-300">
                    ★★★★★ Awakening Maksimum (+{curStatMultPct}% Stat Dasar)!
                  </div>
                )}
              </div>

              {heroAwk.stars < 5 && (
                <HoldRepeatButton
                  disabled={!canAwaken}
                  onAction={() => g.handleAwakenHero(selectedHero.id, { silent: false })}
                  className="btn-murim-gold inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 font-display text-xs font-bold disabled:opacity-40"
                >
                  <Star className="h-4 w-4 fill-current" />
                  <span>Awaken ke ★{heroAwk.stars + 1}</span>
                </HoldRepeatButton>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Square Grid Equipment Slot Picker Modal */}
      {equipSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
          <div className="obsidian-glass murim-ornate flex max-h-[85dvh] w-full max-w-lg flex-col rounded-2xl border border-amber-500/45 p-3.5 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-amber-200">
                Pilih {SLOT_LABELS[equipSlot]} — {HERO_MAP[selectedHero.id].name}
              </h3>
              <button
                type="button"
                onClick={() => setEquipSlot(null)}
                className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {heroLoadout[equipSlot] && (
              <button
                type="button"
                onClick={() => {
                  g.handleEquipItem(selectedHero.id, equipSlot, null);
                  setEquipSlot(null);
                }}
                className="btn-murim-obsidian mb-2 min-h-[36px] w-full rounded-xl text-xs font-bold text-rose-200"
              >
                Lepas Equipment Slot Ini
              </button>
            )}

            <div className="flex-1 overflow-y-auto pr-1 min-h-0">
              {slotCandidates.length > 0 ? (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {slotCandidates.map((it) => (
                    <ItemSlotTile
                      key={it.id}
                      item={it}
                      selected={heroLoadout[equipSlot] === it.id}
                      onClick={() => {
                        g.handleEquipItem(selectedHero.id, equipSlot, it.id);
                        setEquipSlot(null);
                      }}
                      badgeBottom={
                        <span className="rounded bg-black/90 px-1 text-[7px] font-bold text-amber-300">
                          CP {getItemPowerScore(it).toLocaleString('id-ID')}
                        </span>
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-zinc-500">
                  Tidak ada {SLOT_LABELS[equipSlot]} bebas di Tas. Tempa dulu di Bengkel!
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const StatPill: React.FC<{ label: string; value: string; color: string }> = ({ label, value, color }) => (
  <div className="rounded-xl border border-zinc-800 bg-black/55 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
    <span className="text-zinc-400 font-semibold">{label}</span>
    <strong style={{ color }}>{value}</strong>
  </div>
);
