import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCheck,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  Lock,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  DAILY_RAID_ROOMS,
  ENEMY_MAP,
  WEEKLY_RAID_MILESTONES,
  formatDurationCompact,
  getDailyRaidRemainingTickets,
  getDailyRaidTiers,
  getTotalDailyRaidRemainingTickets,
  getWeeklyRaidPhases,
} from '../../core/engine';
import { services } from '../../services';
import type { BattleSimReport, DailyRaidRoomId, HeroComputedStats, SquadId } from '../../core/types';
import { EnemyPortrait } from '../../components/EnemyPortrait';

interface Props {
  activeSquadId: SquadId;
  allHeroStats: Record<string, HeroComputedStats>;
  onOpenReport: (report: BattleSimReport) => void;
}

export const RaidPanel: React.FC<Props> = ({ activeSquadId, allHeroStats, onOpenReport }) => {
  const {
    state,
    totalRosterCp,
    handleRunDailyRaid,
    handleRunWeeklyRaidRelay,
    handleClaimWeeklyRaidMilestone,
    handleClaimAllWeeklyRaidMilestones,
  } = useGame();
  const { nowTs } = useTick();

  const [raidSubTab, setRaidSubTab] = useState<'daily' | 'weekly'>('daily');
  const [selectedTiers, setSelectedTiers] = useState<Record<DailyRaidRoomId, 1 | 2 | 3 | 4 | 5>>({
    gold_vault: 1,
    skill_library: 1,
    spirit_mine: 1,
  });

  const dailyKey = services.time.getDailyKey(nowTs);
  const dailyResetSec = Math.ceil(services.time.getMsUntilDailyReset(nowTs) / 1000);
  const weeklyResetSec = Math.ceil(services.time.getMsUntilWeeklyReset(nowTs) / 1000);
  const totalDailyTicketsLeft = getTotalDailyRaidRemainingTickets(state, dailyKey);

  const phases = useMemo(() => getWeeklyRaidPhases(totalRosterCp), [totalRosterCp]);
  const raids = state.raids;
  const weeklyClaimedSet = new Set(raids.claimedWeeklyMilestones ?? []);
  const claimableWeeklyMs = WEEKLY_RAID_MILESTONES.filter(
    (m) => raids.weeklyBestTotalDamage >= m.scoreThreshold && !weeklyClaimedSet.has(m.id),
  ).length;

  const unlockedSquads = state.squads.filter((s) => s.unlocked).length;

  return (
    <div className="space-y-2">
      {/* Sub-mode switcher: Raid Harian (6/6) | Raid Mingguan (Estafet 3 Regu) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 p-1.5">
        <div className="grid grid-cols-2 gap-1 flex-1 min-w-[220px]">
          <button
            type="button"
            onClick={() => setRaidSubTab('daily')}
            className={`min-h-[32px] rounded-lg border px-2 text-[11px] font-bold transition-all ${
              raidSubTab === 'daily'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Raid Harian ({totalDailyTicketsLeft}/6)
          </button>
          <button
            type="button"
            onClick={() => setRaidSubTab('weekly')}
            className={`relative min-h-[32px] rounded-lg border px-2 text-[11px] font-bold transition-all ${
              raidSubTab === 'weekly'
                ? 'border-purple-400 bg-purple-500/25 text-purple-200'
                : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Raid Mingguan (3 Regu)
            {claimableWeeklyMs > 0 && (
              <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                {claimableWeeklyMs}
              </span>
            )}
          </button>
        </div>

        <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold text-emerald-300">
          <Clock className="h-3 w-3" />
          Reset {formatDurationCompact(raidSubTab === 'daily' ? dailyResetSec : weeklyResetSec)}
        </span>
      </div>

      {/* SUB-TAB 1: DAILY SPECIALIST RAIDS (3 ROOMS × T1–T5 + SWEEP) */}
      {raidSubTab === 'daily' && (
        <div className="space-y-2">
          {DAILY_RAID_ROOMS.map((room) => {
            const tiers = getDailyRaidTiers(room.id);
            const tierVal = selectedTiers[room.id] ?? 1;
            const tierDef = tiers.find((t) => t.tier === tierVal) ?? tiers[0];
            const ticketsLeft = getDailyRaidRemainingTickets(state, room.id, dailyKey);
            const maxCleared = raids.dailyClearedMaxTier[room.id] ?? 0;
            const canSweep = ticketsLeft > 0 && maxCleared >= tierDef.tier;
            const bossDef = ENEMY_MAP[room.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;

            const rewardLabels: string[] = [];
            if (tierDef.gold) rewardLabels.push(`${tierDef.gold.toLocaleString('id-ID')}g`);
            if (tierDef.skillBooks) rewardLabels.push(`${tierDef.skillBooks} Kitab`);
            if (tierDef.abyssCoins) rewardLabels.push(`${tierDef.abyssCoins} Koin Abyss`);
            if (tierDef.stones) rewardLabels.push(`${tierDef.stones} Batu+`);
            if (tierDef.reforge) rewardLabels.push(`${tierDef.reforge} Reforge`);
            if (tierDef.gemTier) rewardLabels.push(`1 Batu T${tierDef.gemTier}`);

            return (
              <div
                key={room.id}
                className="obsidian-glass rounded-2xl border border-zinc-800/90 p-2.5 space-y-2"
                style={{ borderColor: `${room.accentColor}44` }}
              >
                <div className="flex items-start gap-2.5">
                  <EnemyPortrait
                    portraitKey={bossDef.portraitKey}
                    name={bossDef.name}
                    accentColor={room.accentColor}
                    caste={bossDef.caste}
                    size="md"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-display text-xs sm:text-sm font-bold" style={{ color: room.accentColor }}>
                          {room.name}
                        </h3>
                        <span className="rounded border border-orange-500/45 bg-orange-950/45 px-1.5 py-0.2 text-[8.5px] font-bold text-orange-200">
                          Serangan: {room.attackType === 'physical' ? 'Fisik' : room.attackType === 'magic' ? 'Qi' : 'Campuran'}
                        </span>
                        <span className="rounded border border-sky-400/50 bg-sky-950/45 px-1.5 py-0.2 text-[8.5px] font-bold text-sky-200">
                          Lemah: {room.weakness === 'magic' ? 'Qi' : room.weakness === 'physical' ? 'Fisik' : 'Seimbang'}
                        </span>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-black ${
                          ticketsLeft > 0
                            ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        Tiket {ticketsLeft}/{room.maxTicketsPerDay}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-snug">{room.subtitle}</p>

                    {/* T1-T5 Selector Pills */}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {tiers.map((t) => {
                        const cleared = maxCleared >= t.tier;
                        const active = tierVal === t.tier;
                        return (
                          <button
                            key={t.tier}
                            type="button"
                            onClick={() => setSelectedTiers((prev) => ({ ...prev, [room.id]: t.tier }))}
                            className={`inline-flex min-h-[26px] items-center gap-0.5 rounded-md border px-2 text-[10px] font-bold ${
                              active
                                ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                : cleared
                                  ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                                  : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
                            }`}
                          >
                            {cleared && <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />}
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                      <span className="ml-1 text-[9px] text-zinc-400">
                        Rek. CP: <strong className="text-zinc-200">{tierDef.recommendedCp.toLocaleString('id-ID')}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Reward Preview & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2">
                  <div className="text-[10px] text-zinc-300">
                    Hadiah {tierDef.label}: <strong className="text-amber-300">{rewardLabels.join(' · ')}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={ticketsLeft <= 0}
                      onClick={() => {
                        const res = handleRunDailyRaid(room.id, tierDef.tier, activeSquadId, false);
                        if (res.ok && res.report) onOpenReport(res.report);
                      }}
                      className="btn-murim-obsidian inline-flex min-h-[32px] items-center gap-1 rounded-lg border-amber-500/45 px-3 text-[11px] font-bold text-amber-200 disabled:opacity-35"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      Tantang (R{activeSquadId})
                    </button>
                    <button
                      type="button"
                      disabled={!canSweep}
                      title={
                        canSweep
                          ? 'Sapu Instan tanpa animasi tempur'
                          : `Menangkan T${tierDef.tier} 1× untuk membuka Sapu Instan`
                      }
                      onClick={() => handleRunDailyRaid(room.id, tierDef.tier, activeSquadId, true)}
                      className="btn-murim-jade inline-flex min-h-[32px] items-center gap-1 rounded-lg px-3 text-[11px] font-bold text-black disabled:opacity-35"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Sapu Instan
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 2: WEEKLY 3-SQUAD RELAY RAID */}
      {raidSubTab === 'weekly' && (
        <div className="space-y-2">
          {/* Colossal Weekly Boss Header */}
          <div className="obsidian-glass murim-ornate rounded-2xl border border-purple-500/45 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-display text-sm font-bold text-purple-200 flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-rose-400" />
                    Kaisar Gerhana Hampa — Estafet 3 Regu
                  </h3>
                  <span className="rounded border border-purple-400/50 bg-purple-950/60 px-1.5 py-0.2 text-[9px] font-bold text-purple-200">
                    Percobaan {raids.weeklyMaxAttempts - raids.weeklyAttemptsUsed}/{raids.weeklyMaxAttempts}
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400">
                  Total Skor = Damage Regu 1 + Regu 2 + Regu 3 (masing-masing 60d Unlimited HP). Regu aktif: {unlockedSquads}/3.
                </p>
              </div>
              <button
                type="button"
                disabled={raids.weeklyAttemptsUsed >= raids.weeklyMaxAttempts}
                onClick={handleRunWeeklyRaidRelay}
                className="btn-murim-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-black disabled:opacity-40"
              >
                <Swords className="h-4 w-4" />
                Mulai Estafet 3 Regu
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-black/55 px-3 py-2 text-xs">
              <div>
                <span className="text-[10px] text-zinc-400">Total Skor Terbaik Minggu Ini</span>
                <div className="font-display text-base font-black text-amber-300">
                  {raids.weeklyBestTotalDamage.toLocaleString('id-ID')} DMG
                </div>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-zinc-300">
                <span>F1: <strong className="text-amber-200">{(raids.weeklyPhaseBestDamage[1] ?? 0).toLocaleString('id-ID')}</strong></span>
                <span>·</span>
                <span>F2: <strong className="text-sky-200">{(raids.weeklyPhaseBestDamage[2] ?? 0).toLocaleString('id-ID')}</strong></span>
                <span>·</span>
                <span>F3: <strong className="text-rose-200">{(raids.weeklyPhaseBestDamage[3] ?? 0).toLocaleString('id-ID')}</strong></span>
              </div>
            </div>
          </div>

          {/* 3 Consecutive Phase Cards (Regu 1 / Regu 2 / Regu 3) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {phases.map((ph) => {
              const sq = state.squads.find((s) => s.id === ph.squadId);
              const unlocked = Boolean(sq?.unlocked);
              const sqCp = sq
                ? sq.heroIds.reduce((sum, hid) => sum + (allHeroStats[hid]?.cp ?? 0), 0)
                : 0;
              const bossDef = ENEMY_MAP[ph.bossEnemyId] ?? ENEMY_MAP.boss_sovereign_void;
              const bestDmg = raids.weeklyPhaseBestDamage[ph.phase] ?? 0;
              const report = raids.weeklyLastPhaseReports?.[ph.phase];

              return (
                <div
                  key={ph.phase}
                  className={`obsidian-glass flex flex-col justify-between gap-2 rounded-xl border p-2.5 ${
                    unlocked ? 'border-purple-500/40' : 'border-zinc-800 opacity-75'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <EnemyPortrait
                        portraitKey={bossDef.portraitKey}
                        name={ph.bossName}
                        accentColor={bossDef.accentColor}
                        caste="boss"
                        size="sm"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] font-bold text-amber-200 truncate">{ph.title}</div>
                        <div className="text-[9px] font-bold text-purple-300">
                          Regu {ph.squadId} · {unlocked ? `CP ${sqCp.toLocaleString('id-ID')}` : 'Terkunci'}
                        </div>
                      </div>
                    </div>
                    <p className="text-[9px] text-zinc-400 leading-snug">{ph.subtitle}</p>
                    <div className="flex flex-wrap gap-1 text-[8px] font-bold">
                      <span className="rounded border border-orange-500/45 bg-orange-950/45 px-1 py-0.2 text-orange-200">
                        Serangan: {ph.attackType === 'physical' ? 'Fisik' : ph.attackType === 'magic' ? 'Qi' : 'Campuran'}
                      </span>
                      <span className="rounded border border-emerald-400/55 bg-emerald-950/45 px-1 py-0.2 text-emerald-200">
                        Lemah: {ph.weakness === 'magic' ? 'Qi' : ph.weakness === 'physical' ? 'Fisik' : 'Seimbang'}
                      </span>
                      <span className="rounded border border-sky-500/40 bg-sky-950/50 px-1 py-0.2 text-sky-200">
                        Zirah {ph.resistances.dmgRed}%
                      </span>
                      <span className="rounded border border-rose-500/40 bg-rose-950/50 px-1 py-0.2 text-rose-200">
                        Anti-Heal {ph.resistances.antiHeal}%
                      </span>
                      <span className="rounded border border-amber-500/40 bg-amber-950/50 px-1 py-0.2 text-amber-200">
                        Anti-Crit {ph.resistances.critRes}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-1.5 text-[10px]">
                    {unlocked ? (
                      <>
                        <span className="font-bold text-emerald-300">
                          {bestDmg > 0 ? `${bestDmg.toLocaleString('id-ID')} DMG` : 'Belum diuji'}
                        </span>
                        {report && (
                          <button
                            type="button"
                            onClick={() => onOpenReport(report)}
                            className="inline-flex items-center gap-0.5 rounded-md border border-emerald-500/45 bg-emerald-950/50 px-2 py-0.5 text-[9px] font-bold text-emerald-200 hover:brightness-110"
                          >
                            <BarChart3 className="h-3 w-3" /> DPS
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[9px] text-zinc-500">
                        <Lock className="h-3 w-3" /> Buka Regu {ph.squadId} di sidebar kiri
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 5 Weekly Milestone Chests */}
          <div className="obsidian-glass rounded-2xl border border-amber-500/35 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-display font-bold text-amber-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                5 Peti Milestone Skor Mingguan (Total 420 Giok + 3 Segel ★)
              </div>
              <button
                type="button"
                disabled={claimableWeeklyMs <= 0}
                onClick={handleClaimAllWeeklyRaidMilestones}
                className="btn-murim-jade inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold text-black disabled:opacity-35"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Klaim Semua ({claimableWeeklyMs})
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-5">
              {WEEKLY_RAID_MILESTONES.map((ms) => {
                const claimed = weeklyClaimedSet.has(ms.id);
                const ready = !claimed && raids.weeklyBestTotalDamage >= ms.scoreThreshold;
                const threshShort =
                  ms.scoreThreshold >= 1_000_000
                    ? `${(ms.scoreThreshold / 1_000_000).toFixed(1).replace('.0', '')}M`
                    : `${Math.round(ms.scoreThreshold / 1000)}k`;

                return (
                  <button
                    key={ms.id}
                    type="button"
                    disabled={!ready}
                    title={ms.label}
                    onClick={() => handleClaimWeeklyRaidMilestone(ms.id)}
                    className={`flex flex-col items-center justify-between gap-1 rounded-xl border p-2 text-center transition-all ${
                      claimed
                        ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300'
                        : ready
                          ? 'border-amber-400 bg-amber-500/25 text-amber-100 hover:brightness-110 cursor-pointer'
                          : 'border-zinc-800 bg-zinc-950/70 text-zinc-400'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-black">
                      {claimed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Gift className={`h-3.5 w-3.5 ${ready ? 'text-amber-300' : 'text-zinc-500'}`} />
                      )}
                      <span>{threshShort}</span>
                    </div>
                    <div className="text-[9px] font-bold leading-tight">
                      {ms.jade} Giok
                      {ms.starSeal ? ` + ${ms.starSeal} Segel ★` : ''}
                      {ms.reforge ? ` + ${ms.reforge} Ref` : ''}
                    </div>
                    <span className="text-[8px] font-black uppercase">
                      {claimed ? 'Diklaim' : ready ? 'Klaim!' : 'Terkunci'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
