import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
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
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useTick } from '../../core/TickContext';
import {
  ABYSS_FLOOR_MILESTONES,
  DUNGEON_DIFFICULTIES,
  DUNGEON_DIFFICULTY_MAP,
  DUNGEON_MAP,
  DUNGEONS,
  ENEMY_ARCHETYPE_MAP,
  ENEMY_CASTE_META,
  ENEMY_MAP,
  HERO_MAP,
  ITEM_ICONS,
  MATERIAL_MAP,
  QI_REACTIONS,
  ROLE_MAP,
  SQUAD_UNLOCK_CONFIG,
  canUnlockSquad,
  computeAllHeroStats,
  evaluateRoleMatchup,
  evaluateSquadFormation,
  getAbyssDailySweepPreview,
  getAbyssFloorEncounter,
  getAbyssFloorInfo,
  getClaimableAbyssMilestones,
  getDungeonDifficultyUnlock,
  getDungeonEffectiveStats,
  getEnemyResistances,
  getReputationLevel,
  getSquadArtifact,
  getSquadPossibleReactions,
  getSquadTacticalWarnings,
  getWorldBossCycleProfile,
  getWorldBossMilestones,
} from '../../core/engine';
import { services } from '../../services';
import type {
  AutomationSettings,
  BattleSimReport,
  DungeonDifficulty,
  EnemyResistances,
  GameState,
  MaterialId,
  SquadId,
  SquadState,
} from '../../core/types';
import { BattleReportModal } from '../../components/BattleReportModal';
import { EnemyPortrait, FormationBadge, RoleBadge } from '../../components/EnemyPortrait';

const ArenaPanel = lazy(() => import('./ArenaPanel').then((m) => ({ default: m.ArenaPanel })));
const RaidPanel = lazy(() => import('./RaidPanel').then((m) => ({ default: m.RaidPanel })));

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

type ExpMode = 'dungeons' | 'abyss' | 'boss' | 'raids' | 'arena';

interface Props {
  state: GameState;
  onSetDungeonDifficulty: (difficulty: DungeonDifficulty) => void;
  onStartExpedition: (dungeonId: string, heroIds: string[], squadId?: SquadId, difficulty?: DungeonDifficulty) => void;
  onClaimExpedition: (expeditionId: string) => void;
  onClaimAllExpeditions: () => void;
  onChallengeAbyss: (floor: number, heroIds: string[]) => void;
  onClaimAbyssDailySweep: () => boolean;
  onClaimAbyssMilestone: (floor: number) => boolean;
  onClaimAllAbyssMilestones: () => boolean;
  onAttackBoss: (heroIds: string[]) => void;
  onClaimBossMilestone: (milestoneId: string) => boolean;
  onClaimAllBossMilestones: () => boolean;
  onClaimBossReward: () => void;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onPatchSquad: (squadId: SquadId, patch: Partial<SquadState>) => void;
  onUnlockSquad: (squadId: 2 | 3) => boolean;
  onOpenRelicChest: () => void;
  onOpenHeroes: () => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

/** Visual Overhauled Expedition Hub: 3 Squad Command + 4-Difficulty Dungeons + Abyss Sweep/Milestones + Unlimited HP World Boss */
export const ExpeditionTab: React.FC<Props> = ({
  state,
  onSetDungeonDifficulty,
  onStartExpedition,
  onClaimExpedition,
  onClaimAllExpeditions,
  onChallengeAbyss,
  onClaimAbyssDailySweep,
  onClaimAbyssMilestone,
  onClaimAllAbyssMilestones,
  onAttackBoss,
  onClaimBossMilestone,
  onClaimAllBossMilestones,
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
  const [customReport, setCustomReport] = useState<BattleSimReport | null>(null);

  const openBattleReport = (rep?: BattleSimReport | null) => {
    setCustomReport(rep ?? null);
    setShowReport(true);
  };

  const selectedDiff: DungeonDifficulty = state.selectedDungeonDifficulty ?? 'normal';
  const selectedDiffDef = DUNGEON_DIFFICULTY_MAP[selectedDiff] ?? DUNGEON_DIFFICULTY_MAP.normal;

  const repLv = getReputationLevel(state.reputation);
  const squads = state.squads ?? [];
  const activeSquad = squads.find((s) => s.id === activeSquadId) ?? squads[0];
  const selectedParty = activeSquad?.heroIds ?? SQUAD_UNLOCK_CONFIG[activeSquadId].defaultHeroIds;
  const activeFormation = evaluateSquadFormation(selectedParty);
  const busyHeroIds = new Set(state.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds));
  const completedExpsCount = state.expeditions.filter((e) => e.completed).length;

  // Precompute all 18 Hero stats ONCE per hero-state change (zero recompute on 1s useTick()!)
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
      state.artifacts,
      state.codex,
      state.clearedDungeons,
      state.abyssTower.highestFloor,
      state.activeTitleId,
    ],
  );

  // Always compute TRUE full squad CP (even while deployed!) so CP never falsely shows 0
  const squadFullCp = selectedParty.reduce((sum, id) => sum + (allHeroStats[id]?.cp ?? 0), 0);
  const squadEffectiveCp = Math.round(squadFullCp * activeFormation.cpMult);
  const availableParty = selectedParty.filter((id) => !busyHeroIds.has(id));
  const isSquadBusy = Boolean(activeSquad?.unlocked) && availableParty.length === 0;

  const handleLaunch = (dungeonId: string) => {
    if (!activeSquad?.unlocked) {
      onToast(`Buka Regu ${activeSquadId} terlebih dahulu!`, 'crimson');
      return;
    }
    const unlock = getDungeonDifficultyUnlock(state, dungeonId, selectedDiff);
    if (!unlock.unlocked) {
      onToast(
        `Menangkan ${DUNGEON_MAP[dungeonId].name} [${unlock.prevLabel}] ${unlock.reqClears}× dulu (${unlock.prevClears}/${unlock.reqClears})!`,
        'crimson',
      );
      return;
    }
    if (availableParty.length === 0) {
      onToast(`Regu ${activeSquadId} sedang menjalankan misi!`, 'amber');
      return;
    }
    audioEngine.playGong('medium');
    onPatchSquad(activeSquadId, { autoRaidDungeonId: dungeonId, autoRaidDifficulty: selectedDiff });
    onStartExpedition(dungeonId, availableParty, activeSquadId, selectedDiff);
    onToast(
      `Regu ${activeSquadId} [${activeFormation.name}] berangkat ke ${DUNGEON_MAP[dungeonId].name} [${selectedDiffDef.label}]!`,
      'jade',
    );
  };

  const abyssFloor = Math.max(1, state.abyssTower.currentFloor);
  const abyssInfo = getAbyssFloorInfo(abyssFloor);
  const abyssEncounter = getAbyssFloorEncounter(abyssFloor);
  const abyssLeadArch = ENEMY_ARCHETYPE_MAP[abyssEncounter.leadEnemy.archetype];
  const abyssSweep = getAbyssDailySweepPreview(state);
  const claimableAbyssMilestones = getClaimableAbyssMilestones(state);
  const claimedAbyssSet = new Set(state.claimedAbyssMilestones ?? []);
  const nextAbyssMilestone =
    claimableAbyssMilestones[0] ??
    ABYSS_FLOOR_MILESTONES.find((m) => !claimedAbyssSet.has(m.floor)) ??
    ABYSS_FLOOR_MILESTONES[ABYSS_FLOOR_MILESTONES.length - 1];

  const boss = state.worldBoss;
  const bossBarHp = Math.max(10_000, boss.barHp ?? Math.round(boss.maxHp / 10));
  const bossBestDmg = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0);
  const bossBarPct = Math.max(2, Math.min(100, (boss.currentHp / bossBarHp) * 100));
  const bossRemainSec = Math.max(0, Math.ceil((boss.endsAt - now) / 1000));
  const bossRemainLabel = `${Math.floor(bossRemainSec / 60)}m ${String(bossRemainSec % 60).padStart(2, '0')}d`;
  const bossRank = services.worldBoss.getPlayerRank(boss, state.workshopName);
  const bossReward = services.worldBoss.getTierReward(bossRank, boss.cycleId);
  const bossEnemy = ENEMY_MAP.boss_tian_mo;
  const bossMilestones = getWorldBossMilestones(boss);
  const claimedBossMsSet = new Set(boss.claimedMilestones ?? []);
  const claimableBossMsCount = bossMilestones.filter((m) => bossBestDmg >= m.threshold && !claimedBossMsSet.has(m.id)).length;
  const bossRankings = [
    ...boss.rivalDamages,
    { name: state.workshopName, sect: 'Anda', damage: bossBestDmg, isPlayer: true },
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
            <p className="text-[9px] text-zinc-400">Ubah 4 slot bebas &amp; Preset di Tab Hero</p>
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
              <span>Atur Regu &amp; Hero</span>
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
            const unlocked = Boolean(sq?.unlocked);
            const activeExp = state.expeditions.find((e) => !e.completed && (e.squadId ?? 1) === sid);
            const remSec = activeExp ? Math.max(0, Math.ceil((activeExp.startedAt + activeExp.durationMs - now) / 1000)) : 0;
            const sqParty = sq?.heroIds && sq.heroIds.length > 0 ? sq.heroIds : cfg.defaultHeroIds;
            const heroes = sqParty.map((id) => HERO_MAP[id]).filter(Boolean);
            const sqForm = evaluateSquadFormation(sqParty);
            const sqWarnings = getSquadTacticalWarnings(sqParty);
            const sqCp = sqParty.reduce((sum, id) => sum + (allHeroStats[id]?.cp ?? 0), 0);
            const sqArt = getSquadArtifact(state, sid);
            const sqReactions = getSquadPossibleReactions(sqParty);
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
                          setActiveSquadId(sid);
                        }}
                        title={`${h.name} (${role?.name} · ${role?.position === 'front' ? 'Depan' : 'Belakang'}) · CP ${(allHeroStats[h.id]?.cp ?? 0).toLocaleString('id-ID')}`}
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
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <FormationBadge formation={sqForm} showDetail={false} />
                      {sqWarnings.length > 0 && (
                        <span
                          title={sqWarnings.join(' · ')}
                          className="rounded-md border border-amber-500/45 bg-amber-950/45 px-1.5 py-0.5 text-[8px] font-bold text-amber-200"
                        >
                          ⚠ {sqWarnings.length === 2 ? 'No Tank/Tabib' : sqWarnings[0].includes('Pelindung') ? 'No Tank' : 'No Tabib'}
                        </span>
                      )}
                      {sqArt ? (
                        <span
                          title={`Pusaka Regu: ${sqArt.def.name} Lv.${sqArt.level} (${sqArt.def.battleEffectLabel})`}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-950/45 px-1.5 py-0.5 text-[8px] font-bold text-emerald-200"
                        >
                          <img src={sqArt.def.icon} alt={sqArt.def.name} className="h-3 w-3 object-contain" />
                          <span className="max-w-[92px] truncate">{sqArt.def.name}</span>
                          <span className="text-amber-300">Lv.{sqArt.level}</span>
                        </span>
                      ) : (
                        <span className="rounded-md border border-zinc-800 bg-black/50 px-1.5 py-0.5 text-[8px] text-zinc-500">
                          Tanpa Pusaka
                        </span>
                      )}
                    </div>
                    {sqReactions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {sqReactions.map((rid) => {
                          const rDef = QI_REACTIONS[rid];
                          return (
                            <span
                              key={rid}
                              title={`${rDef.elementsLabel}: ${rDef.desc}`}
                              className="rounded border px-1 py-0.2 text-[7px] font-bold"
                              style={{
                                borderColor: `${rDef.color}66`,
                                backgroundColor: `${rDef.color}18`,
                                color: rDef.color,
                              }}
                            >
                              {rDef.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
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

        {/* Compact 1-Row-Per-Squad Active Expeditions Box + Klaim Semua */}
        {state.expeditions.length > 0 && (
          <div className="mt-0.5 space-y-1.5 rounded-2xl border border-sky-500/35 bg-black/50 p-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[11px] font-bold text-sky-300 flex items-center gap-1">
                <Swords className="h-3.5 w-3.5" /> Ekspedisi Berjalan ({state.expeditions.length})
              </h3>
              {completedExpsCount > 0 && (
                <button
                  type="button"
                  onClick={onClaimAllExpeditions}
                  className="btn-murim-jade inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold"
                >
                  <CheckCircle2 className="h-3 w-3" /> Klaim Semua ({completedExpsCount})
                </button>
              )}
            </div>
            <div className="space-y-1">
              {state.expeditions.map((exp) => {
                const dungeon = DUNGEON_MAP[exp.dungeonId];
                const dDef = DUNGEON_DIFFICULTY_MAP[exp.difficulty ?? 'normal'];
                const progress = exp.completed ? 100 : Math.min(100, Math.max(0, ((now - exp.startedAt) / exp.durationMs) * 100));
                const remainingSec = Math.max(0, Math.ceil((exp.startedAt + exp.durationMs - now) / 1000));

                return (
                  <div
                    key={exp.id}
                    className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-black/65 px-2 py-1.5 text-[10px]"
                  >
                    <span className="shrink-0 rounded bg-zinc-900 border border-zinc-700 px-1 text-[8px] font-black text-amber-300">
                      R{exp.squadId ?? 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate font-bold" style={{ color: dungeon.accentColor }}>
                          {dungeon.name}
                        </span>
                        <span className={`shrink-0 rounded border px-1 text-[7px] font-bold ${dDef.badgeCls}`}>
                          {dDef.shortLabel}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                        <div
                          className="h-full transition-all duration-200"
                          style={{ width: `${progress}%`, background: `linear-gradient(90deg, ${dungeon.accentColor}, #fbbf24)` }}
                        />
                      </div>
                    </div>
                    {exp.completed ? (
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playCoins();
                          onClaimExpedition(exp.id);
                        }}
                        className="btn-murim-jade shrink-0 min-h-[26px] rounded-lg px-2 text-[9px] font-bold"
                      >
                        Klaim
                      </button>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[9px] text-sky-300">
                        <Clock className="h-3 w-3" /> {remainingSec}d
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Right: Mode Switcher (Dungeon | Abyss | World Boss | Raid | Arena) */}
      <aside className="flex flex-col gap-2 min-h-0 overflow-hidden">
        <div className="grid grid-cols-5 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMode('dungeons')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold ${
              mode === 'dungeons' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Swords className="h-3 w-3 shrink-0" /> <span className="truncate">Dungeon</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('abyss')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold ${
              mode === 'abyss' ? 'border-purple-400 bg-purple-500/20 text-purple-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <TowerControl className="h-3 w-3 shrink-0" /> <span className="truncate">Abyss</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('boss')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold ${
              mode === 'boss' ? 'border-rose-400 bg-rose-500/20 text-rose-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Skull className="h-3 w-3 shrink-0" /> <span className="truncate">Boss</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('raids')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold ${
              mode === 'raids' ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Flame className="h-3 w-3 shrink-0" /> <span className="truncate">Raid</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('arena')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] font-bold ${
              mode === 'arena' ? 'border-amber-300 bg-amber-500/25 text-amber-100' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Trophy className="h-3 w-3 shrink-0" /> <span className="truncate">Arena</span>
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
          {mode === 'raids' && (
            <Suspense fallback={<div className="p-4 text-center text-xs text-zinc-400">Memuat Ruang Raid...</div>}>
              <RaidPanel activeSquadId={activeSquadId} allHeroStats={allHeroStats} onOpenReport={openBattleReport} />
            </Suspense>
          )}
          {mode === 'arena' && (
            <Suspense fallback={<div className="p-4 text-center text-xs text-zinc-400">Memuat Arena Murim 4v4...</div>}>
              <ArenaPanel allHeroStats={allHeroStats} onOpenReport={openBattleReport} />
            </Suspense>
          )}
          {/* MODE 1: DUNGEON ENCOUNTER CARDS + 4 DIFFICULTIES */}
          {mode === 'dungeons' && (
            <>
              <div className="obsidian-glass flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-500/30 p-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={!activeSquad?.unlocked}
                    onClick={() =>
                      onPatchSquad(activeSquadId, {
                        autoRaid: !activeSquad?.autoRaid,
                        autoRaidDifficulty: selectedDiff,
                      })
                    }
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

              {/* 4-Tier Difficulty Selector Bar */}
              <div className="obsidian-glass rounded-xl border border-amber-500/30 p-2 space-y-1">
                <div className="grid grid-cols-4 gap-1">
                  {DUNGEON_DIFFICULTIES.map((df) => {
                    const active = selectedDiff === df.id;
                    const anyUnlocked = DUNGEONS.some((dn) => getDungeonDifficultyUnlock(state, dn.id, df.id).unlocked);
                    return (
                      <button
                        key={df.id}
                        type="button"
                        onClick={() => {
                          onSetDungeonDifficulty(df.id);
                          onPatchSquad(activeSquadId, { autoRaidDifficulty: df.id });
                        }}
                        className={`inline-flex min-h-[32px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-lg border px-1 text-[10px] font-bold transition-all ${
                          active ? df.badgeCls : 'btn-murim-obsidian text-zinc-400'
                        }`}
                      >
                        {!anyUnlocked && <Lock className="h-2.5 w-2.5 shrink-0 opacity-75" />}
                        <span className="truncate">{df.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 px-0.5 text-[9px]">
                  <span style={{ color: selectedDiffDef.color }} className="font-semibold">
                    [{selectedDiffDef.label}] {selectedDiffDef.desc}
                  </span>
                  <span className="text-zinc-400">Menang 3× tingkat sebelumnya untuk membuka</span>
                </div>
              </div>

              {DUNGEONS.map((d) => {
                const bossDef = ENEMY_MAP[d.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
                const dStats = getDungeonEffectiveStats(d, selectedDiff);
                const unlock = getDungeonDifficultyUnlock(state, d.id, selectedDiff);
                const waveEnemies = d.encounterWaves ?? [];
                const allEnemyIds = waveEnemies.flatMap((w) => w.enemies.map((e) => e.enemyId));
                const matchup = evaluateRoleMatchup(selectedParty, allEnemyIds);
                const effCp = Math.round(squadEffectiveCp * matchup.matchupMult);
                const ratio = effCp / Math.max(1, dStats.recommendedCp);
                const winChance =
                  squadFullCp <= 0 ? 0 : Math.max(15, Math.min(99, Math.round(ratio >= 1 ? 78 + (ratio - 1) * 32 : 20 + ratio * 58)));
                const durBase = Math.round(d.durationSec * (1 - activeFormation.raidSpeedPct / 100));
                const dur = state.automation.raidSpeed === 2 ? Math.max(8, Math.round(durBase * 0.5)) : Math.max(8, durBase);

                return (
                  <div
                    key={d.id}
                    className={`obsidian-glass murim-ornate relative overflow-hidden rounded-2xl border p-2.5 sm:p-3 ${
                      !unlock.unlocked ? 'opacity-80' : ''
                    }`}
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
                              <span className={`rounded border px-1.5 py-0.2 text-[8px] font-black ${selectedDiffDef.badgeCls}`}>
                                {selectedDiffDef.label}
                              </span>
                              <span className="rounded border border-orange-500/45 bg-orange-950/45 px-1.5 py-0.2 text-[8px] font-bold text-orange-200">
                                Serangan: {bossDef.attackType === 'physical' ? 'Fisik' : bossDef.attackType === 'magic' ? 'Qi' : 'Campuran'}
                              </span>
                              <span className="rounded border border-emerald-400/55 bg-emerald-950/45 px-1.5 py-0.2 text-[8px] font-bold text-emerald-200">
                                Lemah: {bossDef.weakness === 'magic' ? 'Qi' : bossDef.weakness === 'physical' ? 'Fisik' : 'Seimbang'}
                              </span>
                            </div>
                            <p className="text-[9px] text-zinc-400 truncate">{bossDef.name} · {d.subtitle}</p>
                          </div>
                          <div className="shrink-0 text-right text-[10px]">
                            <div className="text-zinc-300 font-semibold">{dur}d</div>
                            <div className="font-bold text-amber-300">CP {dStats.recommendedCp.toLocaleString('id-ID')}</div>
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

                        {/* Drops (scaled by selected difficulty) */}
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {d.drops.map((dr) => {
                            const mat = MATERIAL_MAP[dr.materialId as MaterialId];
                            const minScaled = Math.max(1, Math.round(dr.min * selectedDiffDef.matMult));
                            const maxScaled = Math.max(minScaled, Math.round(dr.max * selectedDiffDef.matMult));
                            return (
                              <span key={dr.materialId} className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-black/50 px-1.5 py-0.5 text-[9px] text-zinc-200">
                                <img src={mat.icon} alt={mat.shortName} className="h-3 w-3 object-contain" />
                                {minScaled}-{maxScaled}
                              </span>
                            );
                          })}
                          <span className="rounded border border-purple-500/30 bg-purple-950/35 px-1.5 py-0.5 text-[9px] text-purple-200">
                            +Gem{' '}
                            {selectedDiff === 'hell'
                              ? 'T4–5'
                              : selectedDiff === 'nightmare'
                                ? 'T3–4'
                                : d.tier >= 5
                                  ? 'T3–4'
                                  : d.tier === 4
                                    ? 'T2–3'
                                    : selectedDiff === 'hard'
                                      ? 'T2–3'
                                      : 'T1–2'}
                          </span>
                          {(d.tier >= 2 || selectedDiff !== 'normal') && (
                            <span className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-950/35 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                              <img src={ITEM_ICONS.skill_book} alt="Kitab Jurus" className="h-3 w-3 object-contain" />
                              +Kitab
                            </span>
                          )}
                          {selectedDiffDef.abyssCoinsBonus > 0 && (
                            <span className="rounded border border-purple-400/45 bg-purple-950/45 px-1.5 py-0.5 text-[9px] font-bold text-purple-200">
                              +{Math.round(selectedDiffDef.abyssCoinsBonus * (1 + (d.tier - 1) * 0.35))} Koin Abyss
                            </span>
                          )}
                          {selectedDiff === 'hell' && (
                            <span className="rounded border border-rose-400/50 bg-rose-950/45 px-1.5 py-0.5 text-[9px] font-bold text-rose-200">
                              +Reforge &amp; Gulungan
                            </span>
                          )}
                        </div>

                        <EnemyResistanceBadges res={dStats.resistances} />

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="text-[10px]">
                            {!unlock.unlocked ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-950/50 px-2 py-0.5 font-bold text-rose-200">
                                <Lock className="h-3 w-3" /> Menang {unlock.prevLabel}: {unlock.prevClears}/{unlock.reqClears}
                              </span>
                            ) : isSquadBusy ? (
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
                            disabled={!activeSquad?.unlocked || isSquadBusy || !unlock.unlocked}
                            onClick={() => handleLaunch(d.id)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
                            style={{ background: `linear-gradient(90deg, ${d.accentColor}, #f59e0b)` }}
                          >
                            {!unlock.unlocked ? (
                              <>
                                <Lock className="h-3.5 w-3.5" /> Terkunci
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-3.5 w-3.5" /> {isSquadBusy ? 'Sedang Misi' : 'Kirim Tim'}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* MODE 2: ABYSS TOWER VISUAL GUARDIAN STAGE + DAILY SWEEP + FLOOR MILESTONES */}
          {mode === 'abyss' && (
            <div className="obsidian-glass murim-ornate rounded-2xl border border-purple-500/45 p-3 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-purple-200">Menara Abyss Tanpa Batas</h3>
                  <p className="text-[10px] text-zinc-400">
                    Rekor: <strong className="text-amber-300">Lt. {state.abyssTower.highestFloor}</strong> · Koin Abyss:{' '}
                    <strong className="text-purple-200">{(state.abyssCoins ?? 0).toLocaleString('id-ID')}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!abyssSweep.canSweep}
                    onClick={onClaimAbyssDailySweep}
                    title={`Hadiah Sapu Harian (Lt.${abyssSweep.maxFloor}): +${abyssSweep.abyssCoins} Koin Abyss, +${abyssSweep.skillBooks} Kitab Jurus, +${abyssSweep.gold.toLocaleString('id-ID')}g`}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-[10px] font-bold transition-all ${
                      abyssSweep.canSweep
                        ? 'btn-murim-gold'
                        : 'border-zinc-700 bg-zinc-900/80 text-zinc-400 cursor-not-allowed'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    {abyssSweep.alreadyClaimed
                      ? 'Sapu Selesai (0/1)'
                      : abyssSweep.maxFloor < 1
                        ? 'Sapu Harian (Buka Lt.1)'
                        : `Sapu Harian (1/1 · +${abyssSweep.abyssCoins} Koin)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatchAutomation({ autoClimbAbyss: !state.automation.autoClimbAbyss })}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
                      state.automation.autoClimbAbyss
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <Bot className="h-3 w-3" /> Auto-Climb: {state.automation.autoClimbAbyss ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Next / Claimable Abyss Floor Milestone Strip (Lt. 25, 50, 75, 100, 125, 150, 200) */}
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-3 py-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1.5 font-bold text-amber-200">
                    <Trophy className="h-3.5 w-3.5 text-amber-300" />
                    <span>
                      Milestone Lantai {nextAbyssMilestone.floor} ({Math.min(state.abyssTower.highestFloor, nextAbyssMilestone.floor)}/{nextAbyssMilestone.floor})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] text-zinc-300">
                      +{nextAbyssMilestone.abyssCoins} Koin · +{nextAbyssMilestone.starSeal} Segel ★ · +{nextAbyssMilestone.skillBooks} Kitab · +{nextAbyssMilestone.transferScrolls} Gulungan
                    </span>
                    {claimableAbyssMilestones.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          claimableAbyssMilestones.length > 1
                            ? onClaimAllAbyssMilestones()
                            : onClaimAbyssMilestone(claimableAbyssMilestones[0].floor)
                        }
                        className="btn-murim-jade min-h-[26px] shrink-0 rounded-lg px-2.5 text-[9px] font-bold"
                      >
                        Klaim Milestone{claimableAbyssMilestones.length > 1 ? ` (${claimableAbyssMilestones.length})` : ` Lt.${claimableAbyssMilestones[0].floor}`}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {ABYSS_FLOOR_MILESTONES.map((m) => {
                    const isClaimed = claimedAbyssSet.has(m.floor);
                    const isReady = state.abyssTower.highestFloor >= m.floor && !isClaimed;
                    return (
                      <button
                        key={m.floor}
                        type="button"
                        disabled={!isReady}
                        onClick={() => isReady && onClaimAbyssMilestone(m.floor)}
                        className={`rounded-md border px-1.5 py-0.5 text-[8px] font-bold transition-all ${
                          isClaimed
                            ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                            : isReady
                              ? 'border-amber-300 bg-amber-400 text-black animate-pulse'
                              : 'border-zinc-800 bg-black/50 text-zinc-500'
                        }`}
                      >
                        {isClaimed ? `✓ Lt.${m.floor}` : isReady ? `Klaim Lt.${m.floor}` : `Lt.${m.floor}`}
                      </button>
                    );
                  })}
                </div>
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
                      <span className="rounded border border-orange-500/45 bg-orange-950/45 px-1.5 py-0.5 text-[8px] font-bold text-orange-200">
                        Serangan: {abyssEncounter.leadEnemy.attackType === 'physical' ? 'Fisik' : abyssEncounter.leadEnemy.attackType === 'magic' ? 'Qi' : 'Campuran'}
                      </span>
                      <span className="rounded border border-emerald-400/55 bg-emerald-950/45 px-1.5 py-0.5 text-[8px] font-bold text-emerald-200">
                        Lemah: {abyssEncounter.leadEnemy.weakness === 'magic' ? 'Qi' : abyssEncounter.leadEnemy.weakness === 'physical' ? 'Fisik' : 'Seimbang'}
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

          {/* MODE 3: WORLD BOSS UNLIMITED HP MULTI-BAR STAGE (OPSI A: 60d REKOR TERBAIK) */}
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
                    <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-rose-300">
                      World Boss · Unlimited HP (60d)
                    </span>
                    <span className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      Serangan: {boss.attacksLeft}/{boss.maxAttacks}
                    </span>
                  </div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-rose-100 leading-tight">
                    {boss.name}
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    {boss.title} · Sisa siklus: {bossRemainLabel} · <strong className="text-amber-300">Opsi A: Rekor Terbaik</strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="rounded-md border border-rose-400/60 bg-rose-950/65 px-2 py-0.5 text-[9px] font-black text-rose-200">
                      Fase Murka ×{boss.maxEnragePhase ?? 0}
                    </span>
                    <span className="rounded-md border border-amber-400/55 bg-amber-950/55 px-2 py-0.5 text-[9px] font-bold text-amber-200">
                      Rekor Terbaik: {bossBestDmg.toLocaleString('id-ID')} DMG
                    </span>
                    <span className="rounded-md border border-purple-400/50 bg-purple-950/50 px-2 py-0.5 text-[9px] font-bold text-purple-200">
                      Bar Pecah: {boss.barsBroken ?? 0}×
                    </span>
                    {(() => {
                      const wbProf = getWorldBossCycleProfile(boss.cycleId);
                      return (
                        <>
                          <span className="rounded-md border border-orange-400/55 bg-orange-950/55 px-2 py-0.5 text-[9px] font-bold text-orange-200">
                            Serangan: {wbProf.attackType === 'physical' ? 'Fisik' : wbProf.attackType === 'magic' ? 'Qi' : 'Campuran'}
                          </span>
                          <span className="rounded-md border border-emerald-400/55 bg-emerald-950/55 px-2 py-0.5 text-[9px] font-bold text-emerald-200">
                            Lemah: {wbProf.weakness === 'magic' ? 'Qi' : wbProf.weakness === 'physical' ? 'Fisik' : 'Seimbang'}
                          </span>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Layered Multi-Bar HP Visual */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
                  <span className="text-rose-300">Bar HP Berlapis (∞ · +12% ATK / +8% Res tiap Bar)</span>
                  <span className="text-zinc-200 font-mono">
                    {bossBarHp.toLocaleString('id-ID')} / Bar
                  </span>
                </div>
                <div className="relative h-4 overflow-hidden rounded-full bg-black/85 border border-rose-500/60 shadow-[0_0_14px_rgba(244,63,94,0.3)]">
                  <div className="absolute inset-0 bg-gradient-to-r from-purple-950/80 via-rose-950/80 to-amber-950/80" />
                  <div
                    className="relative h-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-400 transition-all duration-300"
                    style={{ width: `${bossBarPct}%` }}
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[9px] font-black text-white drop-shadow">
                    UNLIMITED HP · FASE MURKA ×{boss.maxEnragePhase ?? 0}
                  </span>
                </div>
                <EnemyResistanceBadges res={getEnemyResistances({ kind: 'boss', cycleId: boss.cycleId })} />
              </div>

              {/* Primary Boss Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={boss.attacksLeft <= 0 || isSquadBusy || !activeSquad?.unlocked}
                  onClick={() => {
                    audioEngine.playGong('grand');
                    onAttackBoss(availableParty);
                  }}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-bold text-black hover:brightness-110 disabled:opacity-45"
                >
                  {isSquadBusy ? 'Regu Sedang Misi' : `Serang 60d (Regu ${activeSquadId})`}
                </button>
                <button
                  type="button"
                  disabled={boss.claimedCycle || bossBestDmg <= 0}
                  onClick={() => {
                    audioEngine.playCoins();
                    onClaimBossReward();
                  }}
                  className="min-h-[44px] rounded-xl border border-emerald-400/60 bg-emerald-950/40 text-xs font-bold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-45"
                >
                  {boss.claimedCycle ? 'Hadiah Diklaim' : `Klaim ${bossReward.label}`}
                </button>
              </div>

              {/* 6-Tier Damage Milestone Bar (Guaranteed Cycle Rewards) */}
              <div className="rounded-xl border border-amber-500/40 bg-black/55 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-display text-[11px] font-bold text-amber-200">
                    <Award className="h-3.5 w-3.5 text-amber-300" /> Milestone Damage Siklus (6 Tingkat)
                  </span>
                  {claimableBossMsCount > 0 && (
                    <button
                      type="button"
                      onClick={onClaimAllBossMilestones}
                      className="btn-murim-gold min-h-[26px] rounded-lg px-2.5 text-[9px] font-bold"
                    >
                      Klaim Semua ({claimableBossMsCount})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
                  {bossMilestones.map((ms) => {
                    const claimed = claimedBossMsSet.has(ms.id);
                    const reached = bossBestDmg >= ms.threshold;
                    const ready = reached && !claimed;
                    return (
                      <button
                        key={ms.id}
                        type="button"
                        disabled={!ready}
                        onClick={() => ready && onClaimBossMilestone(ms.id)}
                        className={`flex flex-col items-center justify-between gap-0.5 rounded-xl border p-1.5 text-center transition-all ${
                          claimed
                            ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                            : ready
                              ? 'border-amber-300 bg-amber-500/25 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                              : 'border-zinc-800 bg-black/50 text-zinc-400'
                        }`}
                      >
                        <span className="font-mono text-[10px] font-black text-amber-300">{ms.label}</span>
                        <span className="text-[8px] leading-tight text-zinc-200">
                          {ms.bossMedals} Lencana · {ms.skillBooks} Kitab{ms.starSeal > 0 ? ` · ${ms.starSeal}★` : ''}
                        </span>
                        <span
                          className={`mt-0.5 rounded px-1.5 py-0.2 text-[8px] font-bold ${
                            claimed
                              ? 'bg-emerald-900/80 text-emerald-200'
                              : ready
                                ? 'bg-amber-400 text-black'
                                : 'bg-zinc-900 text-zinc-500'
                          }`}
                        >
                          {claimed ? 'Diklaim' : ready ? 'Klaim' : 'Terkunci'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Leaderboard + DPS Report Button */}
              <div className="rounded-xl border border-zinc-800 bg-black/55 p-2.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-amber-300 mb-1">
                  <span>Peringkat Rekor Terbaik ({bossReward.label})</span>
                  <div className="flex items-center gap-2">
                    <span>
                      {bossReward.gold}g · {bossReward.bossMedals} Lencana
                      {bossReward.skillBooks > 0 ? ` · ${bossReward.skillBooks} Kitab` : ''}
                      {bossReward.starSeal > 0 ? ` · ${bossReward.starSeal} Segel` : ''}
                    </span>
                    {state.lastBattleReport && (
                      <button
                        type="button"
                        onClick={() => setShowReport(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/60 px-2 py-0.5 text-[9px] font-bold text-sky-200 hover:bg-sky-900/70"
                      >
                        <BookOpen className="h-3 w-3" /> Laporan DPS &amp; Qi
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

      {showReport && (customReport ?? state.lastBattleReport) && (
        <BattleReportModal
          report={(customReport ?? state.lastBattleReport)!}
          onClose={() => {
            setShowReport(false);
            setCustomReport(null);
          }}
        />
      )}
    </div>
  );
};
