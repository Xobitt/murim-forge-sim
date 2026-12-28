import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  TowerControl,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  DUNGEON_MAP,
  DUNGEONS,
  HERO_MAP,
  HEROES,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  SLOT_ORDER,
  SQUAD_UNLOCK_CONFIG,
  canUnlockSquad,
  computeHeroStats,
  getAbyssFloorInfo,
  getHeroAwakeningInfo,
  getItemPowerScore,
  getReputationLevel,
} from '../../core/engine';
import { services } from '../../services';
import type { AutomationSettings, GameState, MaterialId, SlotId, SquadId, SquadState } from '../../core/types';
import { ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';

type ExpMode = 'dungeons' | 'abyss' | 'boss';

interface Props {
  state: GameState;
  onEquipItem: (heroId: string, slot: SlotId, itemId: string | null) => void;
  onAutoEquipHero: (heroId: string) => void;
  onAwakenHero: (heroId: string, opts?: { silent?: boolean }) => boolean;
  onStartExpedition: (dungeonId: string, heroIds: string[], squadId?: SquadId) => void;
  onClaimExpedition: (expeditionId: string) => void;
  onChallengeAbyss: (floor: number, heroIds: string[]) => void;
  onAttackBoss: (heroIds: string[]) => void;
  onClaimBossReward: () => void;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onPatchSquad: (squadId: SquadId, patch: Partial<SquadState>) => void;
  onUnlockSquad: (squadId: 2 | 3) => boolean;
  onOpenRelicChest: () => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const ExpeditionTab: React.FC<Props> = ({
  state,
  onEquipItem,
  onAutoEquipHero,
  onAwakenHero,
  onStartExpedition,
  onClaimExpedition,
  onChallengeAbyss,
  onAttackBoss,
  onClaimBossReward,
  onPatchAutomation,
  onPatchSquad,
  onUnlockSquad,
  onOpenRelicChest,
  onToast,
}) => {
  const [mode, setMode] = useState<ExpMode>('dungeons');
  const [activeSquadId, setActiveSquadId] = useState<SquadId>(1);
  const [equipModal, setEquipModal] = useState<{ heroId: string; slot: SlotId } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(id);
  }, []);

  const repLv = getReputationLevel(state.reputation);
  const squads = state.squads ?? [];
  const activeSquad = squads.find((s) => s.id === activeSquadId) ?? squads[0];
  const squadHeroes = HEROES.filter((h) => (h.squadId ?? 1) === activeSquadId);
  const selectedParty = activeSquad?.heroIds ?? squadHeroes.map((h) => h.id);
  const busyHeroIds = new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds));

  const toggleHero = (heroId: string) => {
    if (!activeSquad?.unlocked || busyHeroIds.has(heroId)) return;
    const next = selectedParty.includes(heroId)
      ? selectedParty.filter((id) => id !== heroId)
      : selectedParty.length < 4
        ? [...selectedParty, heroId]
        : selectedParty;
    onPatchSquad(activeSquadId, { heroIds: next });
  };

  const availableParty = selectedParty.filter((id) => !busyHeroIds.has(id));
  const partyCp = availableParty.reduce((sum, id) => sum + computeHeroStats(state, id).cp, 0);

  const handleLaunch = (dungeonId: string) => {
    if (!activeSquad?.unlocked) {
      onToast(`Buka Regu ${activeSquadId} terlebih dahulu!`, 'crimson');
      return;
    }
    if (availableParty.length === 0) {
      onToast(`Semua Hero Regu ${activeSquadId} sedang ekspedisi!`, 'crimson');
      return;
    }
    audioEngine.playGong('medium');
    onPatchSquad(activeSquadId, { autoRaidDungeonId: dungeonId });
    onStartExpedition(dungeonId, availableParty, activeSquadId);
    onToast(`Regu ${activeSquadId} berangkat ke ${DUNGEON_MAP[dungeonId].name}!`, 'jade');
  };

  const modalItems = equipModal
    ? state.inventory
        .filter((it) => it.slot === equipModal.slot && (!it.equippedBy || it.equippedBy === equipModal.heroId))
        .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a))
    : [];

  const abyssFloor = Math.max(1, state.abyssTower.currentFloor);
  const abyssInfo = getAbyssFloorInfo(abyssFloor);

  const boss = state.worldBoss;
  const bossPct = Math.max(0, Math.min(100, (boss.currentHp / Math.max(1, boss.maxHp)) * 100));
  const bossRemainSec = Math.max(0, Math.ceil((boss.endsAt - now) / 1000));
  const bossRemainLabel = `${Math.floor(bossRemainSec / 60)}m ${String(bossRemainSec % 60).padStart(2, '0')}d`;
  const bossRank = services.worldBoss.getPlayerRank(boss, state.workshopName);
  const bossReward = services.worldBoss.getTierReward(bossRank, boss.cycleId);
  const bossRankings = [
    ...boss.rivalDamages,
    { name: state.workshopName, sect: 'Anda', damage: boss.playerDamage, isPlayer: true },
  ].sort((a, b) => b.damage - a.damage);

  return (
    <div className="grid h-full grid-cols-1 gap-2.5 md:grid-cols-[1.12fr_1fr] min-h-0">
      {/* Left: Multi-Squad Tabs (Regu 1-3) + 4 Heroes per Squad */}
      <section className="obsidian-glass murim-ornate flex flex-col gap-2 rounded-2xl border border-amber-500/25 p-2.5 min-h-0 overflow-hidden">
        {/* 3 Independent Squad Selector Tabs */}
        <div className="grid grid-cols-3 gap-1.5 shrink-0">
          {([1, 2, 3] as SquadId[]).map((sid) => {
            const sq = squads.find((s) => s.id === sid);
            const cfg = SQUAD_UNLOCK_CONFIG[sid];
            const unlocked = Boolean(sq?.unlocked);
            const hasExp = state.expeditions.some((e) => !e.completed && (e.squadId ?? 1) === sid);
            const statusText = !unlocked
              ? `Rep Lv.${cfg.reqRepLv}`
              : sq?.autoRaid
                ? 'Auto-Raid'
                : hasExp
                  ? 'Ekspedisi'
                  : 'Siaga';
            const active = activeSquadId === sid;
            return (
              <button
                key={sid}
                type="button"
                onClick={() => setActiveSquadId(sid)}
                className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 text-[10px] font-bold transition-all ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : unlocked
                      ? 'btn-murim-obsidian text-zinc-300'
                      : 'border-zinc-800 bg-black/50 text-zinc-500'
                }`}
              >
                <span>Regu {sid}</span>
                <span
                  className={`text-[8px] font-semibold ${
                    !unlocked
                      ? 'text-rose-400'
                      : sq?.autoRaid
                        ? 'text-emerald-300'
                        : hasExp
                          ? 'text-sky-300'
                          : 'text-zinc-400'
                  }`}
                >
                  [{statusText}]
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
          <div>
            <h2 className="font-display text-xs lg:text-sm font-bold text-amber-300">
              Regu {activeSquadId} · 4 Hero &amp; Awakening
            </h2>
            <p className="hidden text-[9px] text-zinc-400 sm:block">3 regu berjalan paralel tanpa saling mengunci!</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenRelicChest}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-purple-400/50 bg-purple-950/45 px-2 text-[10px] font-bold text-purple-200 hover:bg-purple-900/60"
            >
              <Gift className="h-3 w-3" />
              Relik ({state.relicChest.tickets})
            </button>
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-2.5 py-1 text-[10px] font-bold text-amber-200">
              CP: {partyCp.toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        {!activeSquad?.unlocked && activeSquadId !== 1 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-amber-500/40 bg-black/55 p-4 text-center">
            <div className="font-display text-base font-bold text-amber-200">Regu {activeSquadId} Terkunci</div>
            <div className="text-xs text-zinc-300">
              Syarat: <strong>Reputasi Lv.{SQUAD_UNLOCK_CONFIG[activeSquadId].reqRepLv}</strong> (saat ini Lv.{repLv}){' '}
              atau <strong>Abyss Lt.{SQUAD_UNLOCK_CONFIG[activeSquadId].reqFloor}</strong> (rekor Lt.{state.abyssTower.highestFloor})
            </div>
            <div className="text-xs text-amber-300 font-bold">
              Biaya Buka: {SQUAD_UNLOCK_CONFIG[activeSquadId].goldCost.toLocaleString('id-ID')}g
            </div>
            <button
              type="button"
              disabled={!canUnlockSquad(state, activeSquadId as 2 | 3).ok}
              onClick={() => onUnlockSquad(activeSquadId as 2 | 3)}
              className="btn-murim-gold min-h-[42px] rounded-xl px-5 text-xs font-bold disabled:opacity-40"
            >
              Buka Regu {activeSquadId} &amp; 4 Hero Baru
            </button>
          </div>
        ) : (
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 min-h-0 content-start">
          {squadHeroes.map((hero) => {
            const stats = computeHeroStats(state, hero.id);
            const awk = getHeroAwakeningInfo(state, hero.id);
            const canAwaken = awk.stars < 5 && awk.shards >= awk.costNext;
            const loadout = state.heroLoadouts[hero.id] ?? {};
            const isBusy = busyHeroIds.has(hero.id);
            const isSelected = selectedParty.includes(hero.id) && !isBusy;

            return (
              <div
                key={hero.id}
                className={`flex flex-col rounded-2xl border p-2.5 transition-all ${
                  isBusy
                    ? 'border-sky-500/45 bg-sky-950/20'
                    : isSelected
                      ? 'border-amber-400/80 bg-amber-950/25 shadow-lg'
                      : 'border-zinc-800 bg-black/45 hover:border-zinc-600'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => toggleHero(hero.id)}
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-amber-500/50 bg-black"
                  >
                    <img src={hero.portrait} alt={hero.name} className="h-full w-full object-cover" />
                    {isSelected && (
                      <span className="absolute bottom-0 inset-x-0 bg-amber-500/90 text-center text-[8px] font-bold text-black">
                        REGU
                      </span>
                    )}
                    {isBusy && (
                      <span className="absolute bottom-0 inset-x-0 bg-sky-600/90 text-center text-[8px] font-bold text-white">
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
                        className="font-display text-xs lg:text-sm font-bold text-[#f2ece1] hover:text-amber-300"
                      >
                        {hero.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAutoEquipHero(hero.id);
                          onToast(`${hero.name} dilengkapi item terbaik!`, 'jade');
                        }}
                        className="inline-flex min-h-[24px] items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-950/45 px-1.5 text-[9px] font-semibold text-emerald-300"
                      >
                        <Wand2 className="h-2.5 w-2.5" /> Auto
                      </button>
                    </div>
                    {/* Stars & Awakening */}
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="inline-flex items-center text-amber-400">
                        {Array.from({ length: awk.stars }, (_, i) => (
                          <Star key={i} className="h-2.5 w-2.5 fill-amber-400" />
                        ))}
                      </span>
                      <span className="text-[9px] text-zinc-400">
                        {awk.stars >= 5 ? 'MAX' : `${awk.shards}/${awk.costNext}`}
                      </span>
                      {awk.stars < 5 && (
                        <HoldRepeatButton
                          disabled={!canAwaken}
                          onAction={() => onAwakenHero(hero.id, { silent: false })}
                          className={`ml-auto rounded px-1.5 py-0.2 text-[8px] font-bold ${
                            canAwaken
                              ? 'bg-amber-400 text-black animate-pulse'
                              : 'bg-zinc-800 text-zinc-500'
                          }`}
                        >
                          Awaken
                        </HoldRepeatButton>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-bold text-amber-300">CP {stats.cp}</span>
                      <span className={awk.passiveActive ? 'text-emerald-300 text-[9px]' : 'text-zinc-500 text-[9px]'}>
                        {awk.passiveActive ? '★ ' : '🔒 '}
                        {awk.passiveLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {stats.activeSets.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {stats.activeSets.map((s) => (
                      <span
                        key={s.setId}
                        className="rounded border px-1 py-0.2 text-[8px] font-bold"
                        style={{ color: s.color, borderColor: `${s.color}66`, backgroundColor: `${s.color}18` }}
                      >
                        {s.name} ({s.count}/6)
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-2 grid grid-cols-6 gap-1">
                  {SLOT_ORDER.map((slot) => {
                    const itemId = loadout[slot];
                    const item = itemId ? state.inventory.find((i) => i.id === itemId) : undefined;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setEquipModal({ heroId: hero.id, slot })}
                        className={`relative flex aspect-square items-center justify-center rounded-lg border p-0.5 ${
                          item
                            ? `${RARITY_META[item.rarity].border} ${RARITY_META[item.rarity].bg} ${getEnhanceGlowClass(item.enhanceLevel)}`
                            : 'border-dashed border-zinc-700 bg-black/40 hover:border-amber-500/50'
                        }`}
                      >
                        {item ? (
                          <>
                            <ItemIcon icon={item.icon} tint={item.tint} alt={item.name} className="h-full w-full" />
                            {item.enhanceLevel > 0 && (
                              <span className="absolute -right-0.5 -top-0.5 rounded bg-black/85 px-0.5 text-[7px] font-bold text-amber-300">
                                +{item.enhanceLevel}
                              </span>
                            )}
                            {(item.stars ?? 0) > 0 && (
                              <span
                                className={`absolute -bottom-0.5 -left-0.5 rounded px-0.5 text-[7px] font-bold leading-tight ${
                                  (item.stars ?? 0) >= 4 ? 'bg-rose-950/95 text-rose-200' : 'bg-black/90 text-amber-300'
                                }`}
                              >
                                ★{item.stars}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[7px] uppercase text-zinc-500">{SLOT_LABELS[slot].slice(0, 3)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>

      {/* Right: Mode Switcher (Dungeons | Abyss Tower | World Boss) */}
      <aside className="flex flex-col gap-2 min-h-0 overflow-hidden">
        <div className="grid grid-cols-3 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMode('dungeons')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'dungeons' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-zinc-800 bg-black/45 text-zinc-400'
            }`}
          >
            <Swords className="h-3.5 w-3.5" /> Dungeon
          </button>
          <button
            type="button"
            onClick={() => setMode('abyss')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'abyss' ? 'border-purple-400 bg-purple-500/20 text-purple-200' : 'border-zinc-800 bg-black/45 text-zinc-400'
            }`}
          >
            <TowerControl className="h-3.5 w-3.5" /> Abyss Lt.{abyssFloor}
          </button>
          <button
            type="button"
            onClick={() => setMode('boss')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'boss' ? 'border-rose-400 bg-rose-500/20 text-rose-200' : 'border-zinc-800 bg-black/45 text-zinc-400'
            }`}
          >
            <Skull className="h-3.5 w-3.5" /> Boss
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
          {/* Sub-mode 1: Standard Dungeons + Auto-Raid + Speed 1x/2x + Pil Qi */}
          {mode === 'dungeons' && (
            <>
              <div className="obsidian-glass flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-500/30 p-2 text-[10px]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!activeSquad?.unlocked}
                    onClick={() => onPatchSquad(activeSquadId, { autoRaid: !activeSquad?.autoRaid })}
                    className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 font-bold ${
                      activeSquad?.autoRaid ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200' : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <Bot className="h-3 w-3" /> Auto Regu {activeSquadId}: {activeSquad?.autoRaid ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatchAutomation({ raidSpeed: state.automation.raidSpeed === 1 ? 2 : 1 })}
                    className={`inline-flex min-h-[28px] items-center gap-0.5 rounded-lg border px-2 font-bold ${
                      state.automation.raidSpeed === 2 ? 'border-amber-400 bg-amber-500/25 text-amber-200' : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    <Zap className="h-3 w-3" /> {state.automation.raidSpeed}×
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatchAutomation({ autoPotionQi: !state.automation.autoPotionQi })}
                    className={`min-h-[28px] rounded-lg border px-2 font-bold ${
                      state.automation.autoPotionQi ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    Pil Qi ({state.potions.qi_pill ?? 0})
                  </button>
                </div>
                {state.raidSession.runs > 0 && (
                  <div className="text-[10px] font-semibold text-emerald-300">
                    Putaran #{state.raidSession.runs} • +{state.raidSession.totalGold}g • {state.raidSession.totalMats} mat
                  </div>
                )}
              </div>

              {state.expeditions.length > 0 && (
                <div className="obsidian-glass rounded-2xl border border-sky-500/35 p-2.5 space-y-2">
                  <h3 className="font-display text-xs font-bold text-sky-300 flex items-center gap-1">
                    <Swords className="h-3.5 w-3.5" /> Ekspedisi Berjalan ({state.expeditions.length})
                  </h3>
                  {state.expeditions.map((exp) => {
                    const dungeon = DUNGEON_MAP[exp.dungeonId];
                    const progress = exp.completed ? 100 : Math.min(100, Math.max(0, ((now - exp.startedAt) / exp.durationMs) * 100));
                    const remainingSec = Math.max(0, Math.ceil((exp.startedAt + exp.durationMs - now) / 1000));
                    const visibleLogs = exp.logs.filter((l) => progress >= l.atProgress);

                    return (
                      <div key={exp.id} className="rounded-xl border border-zinc-700/80 bg-black/50 p-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold" style={{ color: dungeon.accentColor }}>
                            [Regu {exp.squadId ?? 1}] {dungeon.name} {exp.usedQiPill ? '· [Qi]' : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-300">
                            {exp.completed ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Clock className="h-3.5 w-3.5 text-sky-300" />}
                            {exp.completed ? 'Selesai!' : `${remainingSec}d`}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                          <div className="h-full transition-all duration-200" style={{ width: `${progress}%`, background: `linear-gradient(90deg, ${dungeon.accentColor}, #fbbf24)` }} />
                        </div>
                        <div className="mt-1.5 max-h-16 space-y-0.5 overflow-y-auto rounded bg-black/60 p-1.5 text-[10px]">
                          {visibleLogs.map((l, i) => (
                            <div key={i} className={l.kind === 'boss' ? 'text-rose-300 font-semibold' : l.kind === 'loot' ? 'text-amber-300 font-bold' : l.kind === 'crit' ? 'text-emerald-300' : 'text-zinc-300'}>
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
                            className="mt-1.5 min-h-[38px] w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black"
                          >
                            Klaim ({exp.rewardGold}g + Loot)
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {DUNGEONS.map((d) => {
                const ratio = partyCp / Math.max(1, d.recommendedCp);
                const winChance =
                  partyCp <= 0 ? 0 : Math.max(20, Math.min(99, Math.round(ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53)));
                const dur = state.automation.raidSpeed === 2 ? Math.max(8, Math.round(d.durationSec * 0.5)) : d.durationSec;

                return (
                  <div key={d.id} className="obsidian-glass rounded-2xl border p-3" style={{ borderColor: `${d.accentColor}55` }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-display text-sm font-bold" style={{ color: d.accentColor }}>{d.name}</h3>
                          <span className="rounded bg-black/60 px-1.5 py-0.2 text-[9px] font-bold text-zinc-300">T{d.tier}</span>
                        </div>
                        <p className="text-[10px] text-zinc-400">{d.subtitle}</p>
                      </div>
                      <div className="text-right text-[10px]">
                        <div className="text-zinc-300">{dur}d</div>
                        <div className="font-semibold text-amber-300">CP {d.recommendedCp}</div>
                      </div>
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {d.drops.map((dr) => {
                        const mat = MATERIAL_MAP[dr.materialId as MaterialId];
                        return (
                          <span key={dr.materialId} className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-black/50 px-1.5 py-0.5 text-[9px] text-zinc-200">
                            <img src={mat.icon} alt={mat.shortName} className="h-3 w-3 object-contain" />
                            {dr.min}-{dr.max}
                          </span>
                        );
                      })}
                      <span className="rounded border border-purple-500/30 bg-purple-950/35 px-1.5 py-0.5 text-[9px] text-purple-200">
                        +Shard & Gem
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="text-[10px]">
                        <Shield className="inline h-3 w-3 mr-0.5 text-zinc-400" />
                        Menang:{' '}
                        <strong className={winChance >= 75 ? 'text-emerald-300' : winChance >= 50 ? 'text-amber-300' : 'text-rose-400'}>
                          {winChance}%
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLaunch(d.id)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold text-black hover:brightness-110"
                        style={{ background: `linear-gradient(90deg, ${d.accentColor}, #f59e0b)` }}
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Kirim Tim
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* Sub-mode 2: Endless Abyss Tower + Auto-Climb */}
          {mode === 'abyss' && (
            <div className="obsidian-glass rounded-2xl border border-purple-500/40 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-purple-200">Menara Abyss Tanpa Batas</h3>
                  <p className="text-[10px] text-zinc-400">
                    Rekor: <strong className="text-amber-300">Lt. {state.abyssTower.highestFloor}</strong> · Boss tiap kelipatan 5!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPatchAutomation({ autoClimbAbyss: !state.automation.autoClimbAbyss })}
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
                    state.automation.autoClimbAbyss
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <Bot className="h-3 w-3" /> Auto-Climb: {state.automation.autoClimbAbyss ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#f2ece1]">{abyssInfo.enemyName}</span>
                  <span className="font-bold text-rose-400">CP {abyssInfo.enemyCp.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>CP Regu: <strong className="text-amber-300">{partyCp.toLocaleString('id-ID')}</strong></span>
                  <span>
                    <strong className="text-emerald-300">{abyssInfo.rewardGold}g</strong> · {abyssInfo.rewardStones} Batu+
                    {abyssInfo.rewardReforge > 0 ? ' · 1 Reforge' : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={availableParty.length === 0}
                onClick={() => {
                  audioEngine.playGong(abyssInfo.isBoss ? 'grand' : 'medium');
                  onChallengeAbyss(abyssFloor, availableParty);
                }}
                className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-500 to-amber-500 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
              >
                <Flame className="inline h-4 w-4 mr-1" /> Tantang Lantai {abyssFloor}
              </button>

              {state.abyssTower.lastRunLog.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-black/60 p-2.5 text-[10px] space-y-1">
                  <div className="font-bold text-purple-300">Log Pertarungan Terakhir:</div>
                  {state.abyssTower.lastRunLog.map((line, i) => (
                    <div key={i} className={line.startsWith('VICTORY') ? 'text-emerald-300 font-bold' : line.startsWith('DEFEAT') ? 'text-rose-400 font-bold' : 'text-zinc-300'}>
                      • {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Sub-mode 3: World Boss */}
          {mode === 'boss' && (
            <div className="obsidian-glass rounded-2xl border border-rose-500/45 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                    World Boss · Siklus #{boss.cycleId}
                  </div>
                  <h3 className="font-display text-base font-bold text-rose-200">{boss.name}</h3>
                  <p className="text-[10px] text-zinc-400">{boss.title} · Sisa waktu: {bossRemainLabel}</p>
                </div>
                <span className="rounded-lg border border-amber-500/50 bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  Serangan: {boss.attacksLeft}/{boss.maxAttacks}
                </span>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[10px] font-bold">
                  <span className="text-rose-300">HP Boss</span>
                  <span className="text-zinc-200">
                    {boss.currentHp.toLocaleString('id-ID')} / {boss.maxHp.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-black/70 border border-rose-500/40">
                  <div className="h-full bg-gradient-to-r from-red-700 via-rose-500 to-orange-400 transition-all duration-300" style={{ width: `${bossPct}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={boss.attacksLeft <= 0 || boss.currentHp <= 0 || availableParty.length === 0}
                  onClick={() => {
                    audioEngine.playGong('grand');
                    onAttackBoss(availableParty);
                  }}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
                >
                  Serang Boss
                </button>
                <button
                  type="button"
                  disabled={boss.claimedCycle || boss.playerDamage <= 0}
                  onClick={() => {
                    audioEngine.playCoins();
                    onClaimBossReward();
                  }}
                  className="min-h-[44px] rounded-xl border border-emerald-400/60 bg-emerald-950/40 text-xs font-bold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-45"
                >
                  {boss.claimedCycle ? 'Hadiah Diklaim' : `Klaim ${bossReward.label}`}
                </button>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-black/55 p-2.5 space-y-1">
                <div className="flex justify-between text-[10px] font-bold text-amber-300 mb-1">
                  <span>Peringkat Kerusakan ({bossReward.label})</span>
                  <span>{bossReward.gold}g · {bossReward.demonCores} Inti</span>
                </div>
                {bossRankings.map((r, i) => (
                  <div
                    key={`${r.name}_${i}`}
                    className={`flex items-center justify-between rounded px-2 py-1 text-[10px] ${
                      r.isPlayer ? 'bg-emerald-950/50 text-emerald-200 font-bold border border-emerald-500/40' : 'text-zinc-300'
                    }`}
                  >
                    <span>#{i + 1} {r.name}</span>
                    <span className="font-mono text-amber-300">{r.damage.toLocaleString('id-ID')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Slot Picker Modal */}
      {equipModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-md rounded-2xl border border-amber-500/40 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-amber-300">
                Pasang {SLOT_LABELS[equipModal.slot]} — {HERO_MAP[equipModal.heroId].name}
              </h3>
              <button type="button" onClick={() => setEquipModal(null)} className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  onEquipItem(equipModal.heroId, equipModal.slot, null);
                  setEquipModal(null);
                }}
                className="min-h-[40px] w-full rounded-xl border border-zinc-700 bg-zinc-900/60 text-xs text-zinc-300 hover:bg-zinc-800"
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
                  className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left hover:bg-zinc-800/80 ${RARITY_META[it.rarity].border} ${RARITY_META[it.rarity].bg}`}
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
                <div className="py-6 text-center text-xs text-zinc-500">Belum ada {SLOT_LABELS[equipModal.slot]} tersedia.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
