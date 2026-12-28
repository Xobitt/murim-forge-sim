import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Gift,
  Lock,
  Shield,
  Skull,
  Sparkles,
  Swords,
  TowerControl,
  Users,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useTick } from '../../core/TickContext';
import {
  DUNGEON_MAP,
  DUNGEONS,
  ENEMY_ARCHETYPE_MAP,
  ENEMY_CASTE_META,
  ENEMY_MAP,
  HEROES,
  ITEM_ICONS,
  MATERIAL_MAP,
  ROLE_MAP,
  SQUAD_UNLOCK_CONFIG,
  canUnlockSquad,
  computeHeroStats,
  evaluateRoleMatchup,
  evaluateSquadFormation,
  getAbyssFloorEncounter,
  getAbyssFloorInfo,
  getEnemyResistances,
  getReputationLevel,
} from '../../core/engine';
import { services } from '../../services';
import type { AutomationSettings, EnemyResistances, GameState, MaterialId, SquadId, SquadState } from '../../core/types';
import { BattleReportModal } from '../../components/BattleReportModal';
import { EnemyPortrait, FormationBadge, RoleBadge } from '../../components/EnemyPortrait';

const EnemyResistanceBadges: React.FC<{ res: EnemyResistances }> = ({ res }) => {
  const tags: { label: string; color: string }[] = [];
  if (res.critRes > 0) tags.push({ label: `Anti-Crit ${res.critRes}%`, color: 'border-amber-500/45 bg-amber-950/45 text-amber-200' });
  if (res.antiHeal > 0) tags.push({ label: `Anti-Heal ${res.antiHeal}%`, color: 'border-rose-500/45 bg-rose-950/45 text-rose-200' });
  if (res.dmgRed > 0) tags.push({ label: `Zirah ${res.dmgRed}%`, color: 'border-sky-500/45 bg-sky-950/45 text-sky-200' });
  if (res.eva > 0) tags.push({ label: `Hindaran ${res.eva}%`, color: 'border-purple-500/45 bg-purple-950/45 text-purple-200' });
  if (tags.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t.label} className={`rounded border px-1.5 py-0.5 text-[8px] font-bold ${t.color}`}>
          {t.label}
        </span>
      ))}
    </div>
  );
};

type ExpMode = 'dungeons' | 'abyss' | 'boss';

interface Props {
  state: GameState;
  onStartExpedition: (dungeonId: string, heroIds: string[], squadId?: SquadId) => void;
  onClaimExpedition: (expeditionId: string) => void;
  onChallengeAbyss: (floor: number, heroIds: string[]) => void;
  onAttackBoss: (heroIds: string[]) => void;
  onClaimBossReward: () => void;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onPatchSquad: (squadId: SquadId, patch: Partial<SquadState>) => void;
  onUnlockSquad: (squadId: 2 | 3) => boolean;
  onOpenRelicChest: () => void;
  onOpenHeroes: () => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

/** Visual Overhauled Expedition Hub: 3 Squad Command + Boss/Wave Encounter Cards + Abyss & World Boss Stages */
export const ExpeditionTab: React.FC<Props> = ({
  state,
  onStartExpedition,
  onClaimExpedition,
  onChallengeAbyss,
  onAttackBoss,
  onClaimBossReward,
  onPatchAutomation,
  onPatchSquad,
  onUnlockSquad,
  onOpenRelicChest,
  onOpenHeroes,
  onToast,
}) => {
  const { nowTs: now } = useTick();
  const [mode, setMode] = useState<ExpMode>('dungeons');
  const [activeSquadId, setActiveSquadId] = useState<SquadId>(1);
  const [showReport, setShowReport] = useState(false);

  const repLv = getReputationLevel(state.reputation);
  const squads = state.squads ?? [];
  const activeSquad = squads.find((s) => s.id === activeSquadId) ?? squads[0];
  const squadHeroes = HEROES.filter((h) => (h.squadId ?? 1) === activeSquadId);
  const selectedParty = activeSquad?.heroIds ?? squadHeroes.map((h) => h.id);
  const activeFormation = evaluateSquadFormation(selectedParty);
  const busyHeroIds = new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds));

  // Always compute TRUE full squad CP (even while deployed!) so CP never falsely shows 0
  const squadFullCp = selectedParty.reduce((sum, id) => sum + computeHeroStats(state, id).cp, 0);
  const squadEffectiveCp = Math.round(squadFullCp * activeFormation.cpMult);
  const availableParty = selectedParty.filter((id) => !busyHeroIds.has(id));
  const isSquadBusy = Boolean(activeSquad?.unlocked) && availableParty.length === 0;

  const toggleHero = (heroId: string) => {
    if (!activeSquad?.unlocked || busyHeroIds.has(heroId)) return;
    const next = selectedParty.includes(heroId)
      ? selectedParty.filter((id) => id !== heroId)
      : selectedParty.length < 4
        ? [...selectedParty, heroId]
        : selectedParty;
    onPatchSquad(activeSquadId, { heroIds: next });
  };

  const handleLaunch = (dungeonId: string) => {
    if (!activeSquad?.unlocked) {
      onToast(`Buka Regu ${activeSquadId} terlebih dahulu!`, 'crimson');
      return;
    }
    if (availableParty.length === 0) {
      onToast(`Regu ${activeSquadId} sedang menjalankan misi!`, 'amber');
      return;
    }
    audioEngine.playGong('medium');
    onPatchSquad(activeSquadId, { autoRaidDungeonId: dungeonId });
    onStartExpedition(dungeonId, availableParty, activeSquadId);
    onToast(`Regu ${activeSquadId} [${activeFormation.name}] berangkat ke ${DUNGEON_MAP[dungeonId].name}!`, 'jade');
  };

  const abyssFloor = Math.max(1, state.abyssTower.currentFloor);
  const abyssInfo = getAbyssFloorInfo(abyssFloor);
  const abyssEncounter = getAbyssFloorEncounter(abyssFloor);
  const abyssLeadArch = ENEMY_ARCHETYPE_MAP[abyssEncounter.leadEnemy.archetype];

  const boss = state.worldBoss;
  const bossPct = Math.max(0, Math.min(100, (boss.currentHp / Math.max(1, boss.maxHp)) * 100));
  const bossRemainSec = Math.max(0, Math.ceil((boss.endsAt - now) / 1000));
  const bossRemainLabel = `${Math.floor(bossRemainSec / 60)}m ${String(bossRemainSec % 60).padStart(2, '0')}d`;
  const bossRank = services.worldBoss.getPlayerRank(boss, state.workshopName);
  const bossReward = services.worldBoss.getTierReward(bossRank, boss.cycleId);
  const bossEnemy = ENEMY_MAP.boss_tian_mo;
  const bossRankings = [
    ...boss.rivalDamages,
    { name: state.workshopName, sect: 'Anda', damage: boss.playerDamage, isPlayer: true },
  ].sort((a, b) => b.damage - a.damage);

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2.5 md:grid-cols-[0.88fr_1.22fr] min-h-0">
      {/* Left: 3 Squad Command Cards w/ Formation Badges + Active Expeditions */}
      <section className="obsidian-glass murim-ornate flex flex-col gap-2 rounded-2xl border border-amber-500/25 p-2.5 min-h-0 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
          <div>
            <h2 className="font-display text-xs lg:text-sm font-bold text-amber-300">
              Komando 3 Regu Paralel
            </h2>
            <p className="text-[9px] text-zinc-400">Ketuk avatar untuk mengatur formasi 2+2 regu</p>
          </div>
          <div className="flex items-center gap-1.5">
            {state.lastBattleReport && (
              <button
                type="button"
                onClick={() => setShowReport(true)}
                className="btn-murim-jade inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold"
              >
                <BarChart3 className="h-3 w-3" />
                <span>Laporan</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenHeroes}
              className="btn-murim-gold inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
            >
              <Users className="h-3 w-3" />
              <span>Atur Gear Hero</span>
              <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onOpenRelicChest}
              className="btn-murim-obsidian inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-purple-200"
            >
              <Gift className="h-3 w-3" /> {state.relicChest.tickets}
            </button>
          </div>
        </div>

        {/* 3 Compact Squad Summary Cards with Live Formation Badge */}
        <div className="space-y-2">
          {([1, 2, 3] as SquadId[]).map((sid) => {
            const sq = squads.find((s) => s.id === sid);
            const cfg = SQUAD_UNLOCK_CONFIG[sid];
            const heroes = HEROES.filter((h) => (h.squadId ?? 1) === sid);
            const unlocked = Boolean(sq?.unlocked);
            const activeExp = state.expeditions.find((e) => !e.completed && (e.squadId ?? 1) === sid);
            const remSec = activeExp ? Math.max(0, Math.ceil((activeExp.startedAt + activeExp.durationMs - now) / 1000)) : 0;
            const sqParty = sq?.heroIds ?? heroes.map((h) => h.id);
            const sqForm = evaluateSquadFormation(sqParty);
            const sqCp = sqParty.reduce((sum, id) => sum + computeHeroStats(state, id).cp, 0);
            const isSelected = activeSquadId === sid;

            const statusLabel = !unlocked
              ? `Terkunci • Rep Lv.${cfg.reqRepLv}`
              : sq?.autoRaid
                ? activeExp
                  ? `Auto-Raid • ${remSec}d`
                  : 'Auto-Raid • Siap'
                : activeExp
                  ? `Misi • ${remSec}d`
                  : 'Siaga';

            return (
              <div
                key={sid}
                onClick={() => setActiveSquadId(sid)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setActiveSquadId(sid)}
                className={`rounded-2xl border p-2.5 transition-all cursor-pointer space-y-1.5 ${
                  isSelected
                    ? 'border-amber-400 bg-amber-950/35 shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                    : unlocked
                      ? 'border-zinc-800 bg-black/45 hover:border-amber-500/45'
                      : 'border-zinc-800/70 bg-black/35 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xs font-bold text-[#f2ece1]">Regu {sid}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold border ${
                        !unlocked
                          ? 'border-rose-500/40 bg-rose-950/60 text-rose-300'
                          : sq?.autoRaid
                            ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-300'
                            : activeExp
                              ? 'border-sky-400/50 bg-sky-950/60 text-sky-300'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-amber-300">
                    CP {sqCp.toLocaleString('id-ID')}
                  </span>
                </div>

                {/* 4 Hero Mini Avatars with Role Color Rim */}
                <div className="flex items-center gap-2">
                  {heroes.map((h) => {
                    const inParty = sqParty.includes(h.id);
                    const busy = busyHeroIds.has(h.id);
                    const role = ROLE_MAP[h.roleId];
                    return (
                      <button
                        key={h.id}
                        type="button"
                        disabled={!unlocked || busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeSquadId !== sid) setActiveSquadId(sid);
                          else toggleHero(h.id);
                        }}
                        title={`${h.name} (${role?.name} · ${role?.position === 'front' ? 'Depan' : 'Belakang'}) · CP ${computeHeroStats(state, h.id).cp.toLocaleString('id-ID')}`}
                        className={`relative h-10 w-10 overflow-hidden rounded-full border-2 bg-black transition-transform hover:scale-105 ${
                          busy
                            ? 'border-sky-400'
                            : inParty && unlocked
                              ? ''
                              : 'border-zinc-700 opacity-45'
                        }`}
                        style={!busy && inParty && unlocked ? { borderColor: role?.color ?? '#fbbf24' } : undefined}
                      >
                        <img src={h.portrait} alt={h.name} className="h-full w-full object-cover object-top" />
                        <span
                          className="absolute inset-x-0 bottom-0 bg-black/80 text-center text-[6px] font-black uppercase"
                          style={{ color: role?.color ?? '#fbbf24' }}
                        >
                          {role?.position === 'front' ? 'DPN' : 'BLK'}
                        </span>
                      </button>
                    );
                  })}

                  {!unlocked && sid !== 1 && (
                    <button
                      type="button"
                      disabled={!canUnlockSquad(state, sid as 2 | 3).ok}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnlockSquad(sid as 2 | 3);
                      }}
                      className="btn-murim-gold ml-auto inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[9px] font-bold disabled:opacity-40"
                    >
                      <Lock className="h-3 w-3" /> {cfg.goldCost.toLocaleString('id-ID')}g
                    </button>
                  )}
                </div>

                {unlocked ? (
                  <FormationBadge formation={sqForm} showDetail={isSelected} />
                ) : (
                  sid !== 1 && (
                    <div className="text-[9px] text-zinc-400">
                      Syarat: Rep Lv.{cfg.reqRepLv} (kini Lv.{repLv}) atau Abyss Lt.{cfg.reqFloor} (kini Lt.{state.abyssTower.highestFloor})
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>

        {/* Active Expeditions Log */}
        {state.expeditions.length > 0 && (
          <div className="mt-1 space-y-1.5 rounded-2xl border border-sky-500/35 bg-black/45 p-2.5">
            <h3 className="font-display text-[11px] font-bold text-sky-300 flex items-center gap-1">
              <Swords className="h-3.5 w-3.5" /> Ekspedisi Berjalan ({state.expeditions.length})
            </h3>
            {state.expeditions.map((exp) => {
              const dungeon = DUNGEON_MAP[exp.dungeonId];
              const progress = exp.completed ? 100 : Math.min(100, Math.max(0, ((now - exp.startedAt) / exp.durationMs) * 100));
              const remainingSec = Math.max(0, Math.ceil((exp.startedAt + exp.durationMs - now) / 1000));
              const visibleLogs = exp.logs.filter((l) => progress >= l.atProgress);

              return (
                <div key={exp.id} className="rounded-xl border border-zinc-800 bg-black/60 p-2">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold" style={{ color: dungeon.accentColor }}>
                      [Regu {exp.squadId ?? 1}] {dungeon.name} {exp.usedQiPill ? '· [Qi]' : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-300">
                      {exp.completed ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <Clock className="h-3 w-3 text-sky-300" />}
                      {exp.completed ? 'Selesai!' : `${remainingSec}d`}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                    <div className="h-full transition-all duration-200" style={{ width: `${progress}%`, background: `linear-gradient(90deg, ${dungeon.accentColor}, #fbbf24)` }} />
                  </div>
                  <div className="mt-1 max-h-14 space-y-0.5 overflow-y-auto rounded bg-black/65 px-1.5 py-1 text-[9px]">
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
                      className="btn-murim-jade mt-1.5 min-h-[34px] w-full rounded-lg text-[10px] font-bold"
                    >
                      Klaim ({exp.rewardGold}g + Loot)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Right: Mode Switcher (Dungeon | Abyss Tower | World Boss) */}
      <aside className="flex flex-col gap-2 min-h-0 overflow-hidden">
        <div className="grid grid-cols-3 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMode('dungeons')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'dungeons' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Swords className="h-3.5 w-3.5" /> Dungeon
          </button>
          <button
            type="button"
            onClick={() => setMode('abyss')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'abyss' ? 'border-purple-400 bg-purple-500/20 text-purple-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <TowerControl className="h-3.5 w-3.5" /> Abyss Lt.{abyssFloor}
          </button>
          <button
            type="button"
            onClick={() => setMode('boss')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold ${
              mode === 'boss' ? 'border-rose-400 bg-rose-500/20 text-rose-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Skull className="h-3.5 w-3.5" /> Boss
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
          {/* MODE 1: DUNGEON ENCOUNTER CARDS */}
          {mode === 'dungeons' && (
            <>
              <div className="obsidian-glass flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-500/30 p-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1">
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

              {DUNGEONS.map((d) => {
                const bossDef = ENEMY_MAP[d.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
                const waveEnemies = d.encounterWaves ?? [];
                const allEnemyIds = waveEnemies.flatMap((w) => w.enemies.map((e) => e.enemyId));
                const matchup = evaluateRoleMatchup(selectedParty, allEnemyIds);
                const effCp = Math.round(squadEffectiveCp * matchup.matchupMult);
                const ratio = effCp / Math.max(1, d.recommendedCp);
                const winChance =
                  squadFullCp <= 0 ? 0 : Math.max(20, Math.min(99, Math.round(ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53)));
                const durBase = Math.round(d.durationSec * (1 - activeFormation.raidSpeedPct / 100));
                const dur = state.automation.raidSpeed === 2 ? Math.max(8, Math.round(durBase * 0.5)) : Math.max(8, durBase);

                return (
                  <div
                    key={d.id}
                    className="obsidian-glass murim-ornate relative overflow-hidden rounded-2xl border p-2.5 sm:p-3"
                    style={{
                      borderColor: `${d.accentColor}66`,
                      background: `linear-gradient(135deg, ${d.accentColor}12 0%, rgba(12,10,16,0.92) 55%)`,
                    }}
                  >
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      {/* Left: Boss Portrait with Tier Frame & Aura */}
                      <EnemyPortrait
                        portraitKey={bossDef.portraitKey}
                        name={bossDef.name}
                        accentColor={d.accentColor}
                        caste="boss"
                        tierBadge={`BOSS T${d.tier}`}
                        size="lg"
                      />

                      {/* Body: Title, Wave Preview Strip, Drops & Counter-Stats */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="font-display text-sm font-bold leading-tight truncate" style={{ color: d.accentColor }}>
                                {d.name}
                              </h3>
                              <span className="rounded bg-black/70 border border-zinc-700/70 px-1.5 py-0.2 text-[8px] font-bold text-zinc-300">
                                {bossDef.name}
                              </span>
                            </div>
                            <p className="text-[9px] text-zinc-400 truncate">{d.subtitle}</p>
                          </div>
                          <div className="shrink-0 text-right text-[10px]">
                            <div className="text-zinc-300 font-semibold">{dur}d</div>
                            <div className="font-bold text-amber-300">CP {d.recommendedCp.toLocaleString('id-ID')}</div>
                          </div>
                        </div>

                        {/* Wave Preview Strip: Kroco -> Elit -> Boss */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800/80 bg-black/45 px-2 py-1">
                          {waveEnemies.map((wave, wIdx) => (
                            <React.Fragment key={wave.label}>
                              {wIdx > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-zinc-600" />}
                              <div className="flex items-center gap-1">
                                {wave.enemies.map((we, eIdx) => {
                                  const eDef = ENEMY_MAP[we.enemyId];
                                  if (!eDef) return null;
                                  const caste = we.casteOverride ?? eDef.caste;
                                  const arch = ENEMY_ARCHETYPE_MAP[eDef.archetype];
                                  return (
                                    <div
                                      key={`${wIdx}_${eIdx}`}
                                      title={`${wave.label}: ${we.count}× ${eDef.name} (${ENEMY_CASTE_META[caste].label} · ${arch?.name})`}
                                      className="relative"
                                    >
                                      <EnemyPortrait
                                        portraitKey={eDef.portraitKey}
                                        name={eDef.name}
                                        accentColor={ENEMY_CASTE_META[caste].color}
                                        caste={caste}
                                        size="xs"
                                      />
                                      <span className="absolute -bottom-1 -right-1 rounded bg-black/95 border border-zinc-700 px-0.5 text-[7px] font-black text-zinc-100 leading-tight">
                                        ×{we.count}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </React.Fragment>
                          ))}
                          {matchup.recommendedRoles.length > 0 && (
                            <span className="ml-auto text-[8px] font-semibold text-emerald-300/90">
                              Efektif: {matchup.recommendedRoles.slice(0, 2).map((r) => ROLE_MAP[r].name).join(' • ')}
                            </span>
                          )}
                        </div>

                        {/* Drops */}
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
                            +Shard &amp; Gem{d.tier >= 5 ? ' T3–4' : d.tier === 4 ? ' T2–3' : ''}
                          </span>
                          {d.tier >= 2 && (
                            <span className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-950/35 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                              <img src={ITEM_ICONS.skill_book} alt="Kitab Jurus" className="h-3 w-3 object-contain" />
                              +Kitab Jurus
                            </span>
                          )}
                        </div>

                        <EnemyResistanceBadges res={getEnemyResistances({ kind: 'dungeon', tier: d.tier })} />

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="text-[10px]">
                            {isSquadBusy ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-950/60 px-2 py-0.5 font-bold text-sky-200">
                                <Clock className="h-3 w-3" /> Regu Sedang Misi
                              </span>
                            ) : (
                              <>
                                <Shield className="inline h-3 w-3 mr-0.5 text-zinc-400" />
                                Menang:{' '}
                                <strong className={winChance >= 75 ? 'text-emerald-300' : winChance >= 50 ? 'text-amber-300' : 'text-rose-400'}>
                                  {winChance}%
                                </strong>
                                {matchup.matchedRoles.length > 0 && (
                                  <span className="ml-1.5 text-[9px] text-emerald-300">
                                    (+{Math.min(18, matchup.matchedRoles.length * 6)}% Role)
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!activeSquad?.unlocked || isSquadBusy}
                            onClick={() => handleLaunch(d.id)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
                            style={{ background: `linear-gradient(90deg, ${d.accentColor}, #f59e0b)` }}
                          >
                            <Sparkles className="h-3.5 w-3.5" /> {isSquadBusy ? 'Sedang Misi' : 'Kirim Tim'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* MODE 2: ABYSS TOWER VISUAL GUARDIAN STAGE */}
          {mode === 'abyss' && (
            <div className="obsidian-glass murim-ornate rounded-2xl border border-purple-500/45 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-purple-200">Menara Abyss Tanpa Batas</h3>
                  <p className="text-[10px] text-zinc-400">
                    Rekor: <strong className="text-amber-300">Lt. {state.abyssTower.highestFloor}</strong> · Mini-Boss Lt.5 · Boss Lt.10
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

              {/* Floor Guardian Stage Card */}
              <div
                className="rounded-2xl border p-3 space-y-2"
                style={{
                  borderColor: `${ENEMY_CASTE_META[abyssEncounter.caste].color}66`,
                  background: `radial-gradient(circle at 18% 20%, ${abyssEncounter.leadEnemy.accentColor}22, rgba(10,9,13,0.92) 72%)`,
                }}
              >
                <div className="flex items-start gap-3">
                  <EnemyPortrait
                    portraitKey={abyssEncounter.leadEnemy.portraitKey}
                    name={abyssEncounter.leadEnemy.name}
                    accentColor={ENEMY_CASTE_META[abyssEncounter.caste].color}
                    caste={abyssEncounter.caste}
                    tierBadge={`${abyssEncounter.casteLabel} LT.${abyssFloor}`}
                    size="xl"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded border px-1.5 py-0.5 text-[8px] font-black uppercase ${ENEMY_CASTE_META[abyssEncounter.caste].badgeCls}`}>
                        {abyssEncounter.casteLabel} · Lantai {abyssFloor}
                      </span>
                      <span className="rounded border border-zinc-700 bg-black/60 px-1.5 py-0.5 text-[8px] font-semibold" style={{ color: abyssLeadArch?.color }}>
                        {abyssLeadArch?.name}
                      </span>
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-[#f2ece1] leading-tight">
                      {abyssEncounter.leadEnemy.name}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-rose-400">
                        CP Musuh: {abyssInfo.enemyCp.toLocaleString('id-ID')}
                      </span>
                      <span className="text-zinc-300">
                        Regu {activeSquadId}: <strong className="text-amber-300">{squadEffectiveCp.toLocaleString('id-ID')}</strong>
                      </span>
                    </div>

                    {/* Escorts */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[9px] text-zinc-400">Pengawal:</span>
                      {abyssEncounter.escorts.map((esc, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-black/60 px-1.5 py-0.5 text-[9px] text-zinc-200"
                        >
                          <EnemyPortrait
                            portraitKey={esc.enemy.portraitKey}
                            name={esc.enemy.name}
                            accentColor={esc.enemy.accentColor}
                            size="xs"
                          />
                          <span>{esc.enemy.name} ×{esc.count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Recommended Roles + Rewards + Counter-Stats */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-2 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[9px] text-zinc-400">Role Efektif:</span>
                    {abyssEncounter.recommendedRoles.map((r) => (
                      <RoleBadge key={r} roleId={r} compact />
                    ))}
                  </div>
                  <span className="text-zinc-300">
                    <strong className="text-emerald-300">{abyssInfo.rewardGold}g</strong> · {abyssInfo.rewardStones} Batu+
                    {abyssInfo.rewardReforge > 0 ? ' · 1 Reforge' : ''}
                    {abyssInfo.rewardStarSeal > 0 ? ' · 1 Segel ★' : ''}
                  </span>
                </div>
                <EnemyResistanceBadges res={abyssEncounter.resistances} />
              </div>

              <button
                type="button"
                disabled={!activeSquad?.unlocked || isSquadBusy}
                onClick={() => {
                  audioEngine.playGong(abyssInfo.isBoss ? 'grand' : 'medium');
                  onChallengeAbyss(abyssFloor, availableParty);
                }}
                className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-500 to-amber-500 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
              >
                <Flame className="inline h-4 w-4 mr-1" /> {isSquadBusy ? 'Regu Sedang Misi' : `Tantang Lantai ${abyssFloor} (${abyssEncounter.casteLabel})`}
              </button>

              {state.abyssTower.lastRunLog.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-black/60 p-2.5 text-[10px] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-purple-300">Log Pertarungan Terakhir:</span>
                    {state.lastBattleReport && (
                      <button
                        type="button"
                        onClick={() => setShowReport(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/50 px-2 py-0.5 text-[9px] font-bold text-sky-200 hover:bg-sky-900/60"
                      >
                        <BarChart3 className="h-3 w-3" /> Laporan &amp; Cuplikan DPS
                      </button>
                    )}
                  </div>
                  {state.abyssTower.lastRunLog.map((line, i) => (
                    <div key={i} className={line.startsWith('VICTORY') ? 'text-emerald-300 font-bold' : line.startsWith('DEFEAT') ? 'text-rose-400 font-bold' : 'text-zinc-300'}>
                      • {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODE 3: WORLD BOSS DRAMATIC STAGE */}
          {mode === 'boss' && (
            <div
              className="obsidian-glass murim-ornate rounded-2xl border border-rose-500/55 p-3 space-y-2.5"
              style={{
                background: 'radial-gradient(circle at 20% 15%, rgba(244,63,94,0.22), rgba(10,9,13,0.95) 70%)',
              }}
            >
              <div className="flex items-start gap-3">
                <EnemyPortrait
                  portraitKey={bossEnemy?.portraitKey ?? 'boss_tian_mo'}
                  name={boss.name}
                  accentColor="#f43f5e"
                  caste="boss"
                  tierBadge={`SIKLUS #${boss.cycleId}`}
                  size="xl"
                  className="shadow-[0_0_26px_rgba(244,63,94,0.5)]"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[9px] font-black uppercase tracking-wider text-rose-400">
                      World Boss · Penguasa Abyss
                    </span>
                    <span className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      Serangan: {boss.attacksLeft}/{boss.maxAttacks}
                    </span>
                  </div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-rose-100 leading-tight">
                    {boss.name}
                  </h3>
                  <p className="text-[10px] text-zinc-400">{boss.title} · Sisa waktu: {bossRemainLabel}</p>
                  <div className="pt-0.5">
                    <FormationBadge formation={activeFormation} showDetail />
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[10px] font-bold">
                  <span className="text-rose-300">HP Boss</span>
                  <span className="text-zinc-200">
                    {boss.currentHp.toLocaleString('id-ID')} / {boss.maxHp.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="h-3.5 overflow-hidden rounded-full bg-black/80 border border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.25)]">
                  <div className="h-full bg-gradient-to-r from-red-700 via-rose-500 to-orange-400 transition-all duration-300" style={{ width: `${bossPct}%` }} />
                </div>
                <EnemyResistanceBadges res={getEnemyResistances({ kind: 'boss', cycleId: boss.cycleId })} />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={boss.attacksLeft <= 0 || boss.currentHp <= 0 || isSquadBusy || !activeSquad?.unlocked}
                  onClick={() => {
                    audioEngine.playGong('grand');
                    onAttackBoss(availableParty);
                  }}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
                >
                  {isSquadBusy ? 'Regu Sedang Misi' : `Serang Boss (Regu ${activeSquadId})`}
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
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-amber-300 mb-1">
                  <span>Peringkat Kerusakan ({bossReward.label})</span>
                  <div className="flex items-center gap-2">
                    <span>
                      {bossReward.gold}g · {bossReward.demonCores} Inti
                      {bossReward.skillBooks > 0 ? ` · ${bossReward.skillBooks} Kitab` : ''}
                      {bossReward.starSeal > 0 ? ` · ${bossReward.starSeal} Segel` : ''}
                    </span>
                    {state.lastBattleReport && (
                      <button
                        type="button"
                        onClick={() => setShowReport(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/60 px-2 py-0.5 text-[9px] font-bold text-sky-200 hover:bg-sky-900/70"
                      >
                        <BookOpen className="h-3 w-3" /> Laporan DPS
                      </button>
                    )}
                  </div>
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

      {showReport && state.lastBattleReport && (
        <BattleReportModal report={state.lastBattleReport} onClose={() => setShowReport(false)} />
      )}
    </div>
  );
};
