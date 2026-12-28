import React, { useEffect, useState } from 'react';
import { Swords, Shield, Sparkles, Clock, CheckCircle2, X, Wand2 } from 'lucide-react';
import { audioEngine } from '../game/audio';
import {
  DUNGEON_MAP,
  DUNGEONS,
  HERO_MAP,
  HEROES,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  SLOT_ORDER,
  computeHeroStats,
  getItemPowerScore,
} from '../game/engine';
import type { GameState, MaterialId, SlotId } from '../types';
import { ItemIcon, getEnhanceGlowClass } from './ItemCard';

interface Props {
  state: GameState;
  onEquipItem: (heroId: string, slot: SlotId, itemId: string | null) => void;
  onAutoEquipHero: (heroId: string) => void;
  onStartExpedition: (dungeonId: string, heroIds: string[]) => void;
  onClaimExpedition: (expeditionId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const ExpeditionTab: React.FC<Props> = ({
  state,
  onEquipItem,
  onAutoEquipHero,
  onStartExpedition,
  onClaimExpedition,
  onToast,
}) => {
  const [selectedParty, setSelectedParty] = useState<string[]>(['kael', 'vex']);
  const [equipModal, setEquipModal] = useState<{ heroId: string; slot: SlotId } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const busyHeroIds = new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds));

  const toggleHero = (heroId: string) => {
    if (busyHeroIds.has(heroId)) return;
    setSelectedParty((prev) =>
      prev.includes(heroId) ? prev.filter((id) => id !== heroId) : prev.length < 4 ? [...prev, heroId] : prev,
    );
  };

  const partyCp = selectedParty
    .filter((id) => !busyHeroIds.has(id))
    .reduce((sum, id) => sum + computeHeroStats(state, id).cp, 0);

  const handleLaunch = (dungeonId: string) => {
    const valid = selectedParty.filter((id) => !busyHeroIds.has(id));
    if (valid.length === 0) {
      onToast('Pilih minimal 1 Hero yang tidak sedang ekspedisi!', 'crimson');
      return;
    }
    audioEngine.playGong('medium');
    onStartExpedition(dungeonId, valid);
    onToast(`Ekspedisi ${DUNGEON_MAP[dungeonId].name} dimulai!`, 'jade');
  };

  const modalItems = equipModal
    ? state.inventory
        .filter((it) => it.slot === equipModal.slot && (!it.equippedBy || it.equippedBy === equipModal.heroId))
        .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a))
    : [];

  return (
    <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[1.25fr_0.9fr] min-h-0">
      {/* Left: 4 Heroes & 6-Slot Gear */}
      <section className="obsidian-glass flex flex-col rounded-2xl border border-amber-500/20 p-3 min-h-0 overflow-hidden">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-amber-300">Regu Hero (6 Slot & Set Bonus)</h2>
            <p className="text-[11px] text-zinc-400">Klik Hero untuk memilih regu · Klik slot untuk ganti equipment</p>
          </div>
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-3 py-1 text-xs font-bold text-amber-200">
            CP Regu: {partyCp}
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 min-h-0 content-start">
          {HEROES.map((hero) => {
            const stats = computeHeroStats(state, hero.id);
            const loadout = state.heroLoadouts[hero.id] ?? {};
            const isBusy = busyHeroIds.has(hero.id);
            const isSelected = selectedParty.includes(hero.id) && !isBusy;

            return (
              <div
                key={hero.id}
                className={`flex flex-col rounded-2xl border p-3 transition-all ${
                  isBusy
                    ? 'border-sky-500/45 bg-sky-950/20'
                    : isSelected
                      ? 'border-amber-400/80 bg-amber-950/25 shadow-lg'
                      : 'border-zinc-800 bg-black/45 hover:border-zinc-600'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => toggleHero(hero.id)}
                    className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-amber-500/50 bg-black"
                  >
                    <img src={hero.portrait} alt={hero.name} className="h-full w-full object-cover" />
                    {isSelected && (
                      <span className="absolute bottom-0 inset-x-0 bg-amber-500/90 text-center text-[9px] font-bold text-black">
                        REGU
                      </span>
                    )}
                    {isBusy && (
                      <span className="absolute bottom-0 inset-x-0 bg-sky-600/90 text-center text-[9px] font-bold text-white">
                        MISI
                      </span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => toggleHero(hero.id)}
                        className="font-display text-sm font-bold text-[#f2ece1] hover:text-amber-300"
                      >
                        {hero.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAutoEquipHero(hero.id);
                          onToast(`${hero.name} dilengkapi item terbaik!`, 'jade');
                        }}
                        title="Auto-Equip terbaik"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-900/60"
                      >
                        <Wand2 className="h-3 w-3" />
                        Auto
                      </button>
                    </div>
                    <div className="text-[10px] text-zinc-400">{hero.title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-bold text-amber-300">CP {stats.cp}</span>
                      <span className="text-zinc-400">ATK {stats.atk}</span>
                      <span className="text-zinc-400">DEF {stats.def}</span>
                      <span className="text-zinc-400">HP {stats.hp}</span>
                    </div>
                  </div>
                </div>

                {/* Active Set Badges */}
                {stats.activeSets.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {stats.activeSets.map((s) => (
                      <span
                        key={s.setId}
                        className="rounded-md border px-1.5 py-0.5 text-[9px] font-bold"
                        style={{
                          color: s.color,
                          borderColor: `${s.color}66`,
                          backgroundColor: `${s.color}18`,
                        }}
                      >
                        {s.name} ({s.count}/6)
                        {s.unlockedBonuses.length > 0 ? ` · ${s.unlockedBonuses[s.unlockedBonuses.length - 1].pieces}pc!` : ''}
                      </span>
                    ))}
                  </div>
                )}

                {/* 6 Equipment Slots */}
                <div className="mt-2.5 grid grid-cols-6 gap-1">
                  {SLOT_ORDER.map((slot) => {
                    const itemId = loadout[slot];
                    const item = itemId ? state.inventory.find((i) => i.id === itemId) : undefined;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setEquipModal({ heroId: hero.id, slot })}
                        title={item ? `${item.name} (+${item.enhanceLevel})` : `Pasang ${SLOT_LABELS[slot]}`}
                        className={`relative flex aspect-square items-center justify-center rounded-lg border p-1 transition-all ${
                          item
                            ? `${RARITY_META[item.rarity].border} ${RARITY_META[item.rarity].bg} ${getEnhanceGlowClass(item.enhanceLevel)}`
                            : 'border-dashed border-zinc-700 bg-black/40 hover:border-amber-500/50'
                        }`}
                      >
                        {item ? (
                          <>
                            <ItemIcon icon={item.icon} tint={item.tint} alt={item.name} className="h-full w-full" />
                            {item.enhanceLevel > 0 && (
                              <span className="absolute -right-0.5 -top-0.5 rounded bg-black/85 px-0.5 text-[8px] font-bold text-amber-300">
                                +{item.enhanceLevel}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[8px] uppercase text-zinc-500">{SLOT_LABELS[slot].slice(0, 3)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Right: 3 Dungeons & Live Expeditions */}
      <aside className="flex flex-col gap-3 min-h-0 overflow-y-auto pr-1">
        {/* Active / Completed Expeditions */}
        {state.expeditions.length > 0 && (
          <div className="obsidian-glass rounded-2xl border border-sky-500/35 p-3 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-sky-300 flex items-center gap-1.5">
              <Swords className="h-4 w-4" />
              Ekspedisi Berjalan ({state.expeditions.length})
            </h3>
            {state.expeditions.map((exp) => {
              const dungeon = DUNGEON_MAP[exp.dungeonId];
              const progress = exp.completed
                ? 100
                : Math.min(100, Math.max(0, ((now - exp.startedAt) / exp.durationMs) * 100));
              const remainingSec = Math.max(0, Math.ceil((exp.startedAt + exp.durationMs - now) / 1000));
              const visibleLogs = exp.logs.filter((l) => progress >= l.atProgress);

              return (
                <div key={exp.id} className="rounded-xl border border-zinc-700/80 bg-black/50 p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold" style={{ color: dungeon.accentColor }}>
                      {dungeon.name}
                    </span>
                    <span className="text-[11px] text-zinc-300 inline-flex items-center gap-1">
                      {exp.completed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-sky-300" />
                      )}
                      {exp.completed ? 'Selesai!' : `${remainingSec}d`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className="h-full transition-all duration-200"
                      style={{
                        width: `${progress}%`,
                        background: `linear-gradient(90deg, ${dungeon.accentColor}, #fbbf24)`,
                      }}
                    />
                  </div>
                  {/* Live 2D Combat Log */}
                  <div className="mt-2 max-h-24 space-y-0.5 overflow-y-auto rounded-lg bg-black/60 p-2 text-[10px]">
                    {visibleLogs.map((l, i) => (
                      <div
                        key={i}
                        className={
                          l.kind === 'boss'
                            ? 'text-rose-300 font-semibold'
                            : l.kind === 'loot'
                              ? 'text-amber-300 font-bold'
                              : l.kind === 'crit'
                                ? 'text-emerald-300'
                                : 'text-zinc-300'
                        }
                      >
                        • {l.text}
                      </div>
                    ))}
                  </div>
                  {exp.completed && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playCoins();
                        onClaimExpedition(exp.id);
                      }}
                      className="mt-2 w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 py-1.5 text-xs font-bold text-black hover:brightness-110"
                    >
                      Klaim Hadiah ({exp.rewardGold}g + Material)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3 Dungeon Cards */}
        <div className="space-y-2.5">
          {DUNGEONS.map((d) => {
            const ratio = partyCp / Math.max(1, d.recommendedCp);
            const winChance =
              partyCp <= 0
                ? 0
                : Math.max(20, Math.min(99, Math.round(ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53)));

            return (
              <div
                key={d.id}
                className="obsidian-glass rounded-2xl border p-3.5 transition-all"
                style={{ borderColor: `${d.accentColor}55` }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-bold" style={{ color: d.accentColor }}>
                        {d.name}
                      </h3>
                      <span className="rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-bold text-zinc-300">
                        Tier {d.tier}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">{d.subtitle}</p>
                  </div>
                  <div className="text-right text-[11px]">
                    <div className="text-zinc-300">{d.durationSec} detik</div>
                    <div className="text-amber-300 font-semibold">CP {d.recommendedCp}</div>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {d.drops.map((dr) => {
                    const mat = MATERIAL_MAP[dr.materialId as MaterialId];
                    return (
                      <span
                        key={dr.materialId}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/50 px-1.5 py-0.5 text-[10px] text-zinc-200"
                      >
                        <img src={mat.icon} alt={mat.shortName} className="h-3.5 w-3.5 object-contain" />
                        {dr.min}-{dr.max}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="text-[11px]">
                    <Shield className="inline h-3.5 w-3.5 mr-1 text-zinc-400" />
                    Peluang Menang:{' '}
                    <strong className={winChance >= 75 ? 'text-emerald-300' : winChance >= 50 ? 'text-amber-300' : 'text-rose-400'}>
                      {winChance}%
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunch(d.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold text-black shadow-lg hover:brightness-110"
                    style={{ background: `linear-gradient(90deg, ${d.accentColor}, #f59e0b)` }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Kirim Tim
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Slot Equipment Picker Modal */}
      {equipModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-md rounded-2xl border border-amber-500/40 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-amber-300">
                Pasang {SLOT_LABELS[equipModal.slot]} — {HERO_MAP[equipModal.heroId].name}
              </h3>
              <button
                type="button"
                onClick={() => setEquipModal(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  onEquipItem(equipModal.heroId, equipModal.slot, null);
                  setEquipModal(null);
                }}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900/60 py-2 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Lepas Equipment Slot Ini
              </button>
              {modalItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    onEquipItem(equipModal.heroId, equipModal.slot, it.id);
                    setEquipModal(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-all hover:bg-zinc-800/80 ${RARITY_META[it.rarity].border} ${RARITY_META[it.rarity].bg}`}
                >
                  <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-10 w-10 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-[#f2ece1]">
                      {it.name} {it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : ''}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      <span style={{ color: RARITY_META[it.rarity].color }}>{RARITY_META[it.rarity].label}</span> · CP{' '}
                      <strong className="text-amber-300">{getItemPowerScore(it)}</strong>
                    </div>
                  </div>
                </button>
              ))}
              {modalItems.length === 0 && (
                <div className="py-6 text-center text-xs text-zinc-500">
                  Belum ada {SLOT_LABELS[equipModal.slot]} tersedia. Tempa dulu di Bengkel!
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
