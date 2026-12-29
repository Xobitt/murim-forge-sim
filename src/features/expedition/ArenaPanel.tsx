import React, { useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Coins,
  Gem,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  ARENA_EXTRA_TICKET_DAILY_MAX,
  ARENA_EXTRA_TICKET_JADE_COST,
  ARTIFACT_MAP,
  HERO_MAP,
  QI_ELEMENT_META,
  ROLE_MAP,
  evaluateSquadFormation,
  formatDurationCompact,
  getArenaLeague,
  getNextArenaLeague,
} from '../../core/engine';
import { services } from '../../services';
import type { BattleSimReport, HeroComputedStats, SquadId } from '../../core/types';

interface Props {
  allHeroStats: Record<string, HeroComputedStats>;
  onOpenReport: (report: BattleSimReport) => void;
}

export const ArenaPanel: React.FC<Props> = ({ allHeroStats, onOpenReport }) => {
  const {
    state,
    openItemInfo,
    handleFightArena,
    handleRefreshArenaOpponents,
    handleBuyArenaTicket,
    handleClaimArenaSalary,
    handleSetArenaSquad,
  } = useGame();
  const { nowTs } = useTick();
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  const arena = state.arena;
  const dailyKey = services.time.getDailyKey(nowTs);
  const resetSec = Math.ceil(services.time.getMsUntilDailyReset(nowTs) / 1000);
  const league = getArenaLeague(arena.rating);
  const nextLeague = getNextArenaLeague(arena.rating);
  const salaryClaimed = arena.dailyRewardClaimedDate === dailyKey;

  const atkSquad = state.squads.find((s) => s.id === arena.attackSquadId && s.unlocked) ?? state.squads[0];
  const atkCp = useMemo(() => {
    const raw = atkSquad.heroIds.reduce((sum, id) => sum + (allHeroStats[id]?.cp ?? 0), 0);
    return Math.round(raw * evaluateSquadFormation(atkSquad.heroIds).cpMult);
  }, [allHeroStats, atkSquad.heroIds]);

  const opponents = useMemo(
    () => services.arena.getOpponents(arena.rating, atkCp, arena.refreshSeed),
    [arena.rating, arena.refreshSeed, atkCp],
  );

  const leaderboard = useMemo(
    () => services.arena.getLeaderboard(arena.rating, state.workshopName, atkCp),
    [arena.rating, state.workshopName, atkCp],
  );

  const canBuyTicket =
    arena.extraTicketsBoughtToday < ARENA_EXTRA_TICKET_DAILY_MAX &&
    (state.jadeCurrency ?? 0) >= ARENA_EXTRA_TICKET_JADE_COST;

  return (
    <div className="space-y-2">
      {/* League & Tickets Header */}
      <div className="obsidian-glass murim-ornate rounded-2xl border border-amber-500/40 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${league.badgeCls}`}
            >
              <Trophy className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-display text-xs sm:text-sm font-bold text-amber-200">
                  Arena Murim 4v4
                </h3>
                <span className={`rounded-md border px-1.5 py-0.2 text-[9px] font-black ${league.badgeCls}`}>
                  Liga {league.name}
                </span>
                <span className="text-[11px] font-black text-amber-300">{arena.rating} Rating</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[9px] text-zinc-400">
                <span>
                  M/K: <strong className="text-emerald-300">{arena.wins}</strong>/
                  <strong className="text-rose-300">{arena.losses}</strong>
                </span>
                {nextLeague && (
                  <span>
                    Target {nextLeague.name}: <strong className="text-zinc-200">{nextLeague.minRating}</strong>
                  </span>
                )}
                <span className="inline-flex items-center gap-0.5 text-emerald-300">
                  <Clock className="h-2.5 w-2.5" /> Reset {formatDurationCompact(resetSec)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openItemInfo('arena_coin')}
              title="Ketuk untuk melihat sumber & kegunaan Koin Arena"
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-400/55 bg-amber-950/60 px-2 text-[10px] font-bold text-amber-200 hover:brightness-110"
            >
              <Coins className="h-3.5 w-3.5 text-amber-300" />
              <span>{(state.arenaCoins ?? 0).toLocaleString('id-ID')} Koin</span>
            </button>

            <div className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/50 pl-2 pr-1 text-[10px] font-bold text-sky-200">
              <span>Tiket: {arena.ticketsLeft}/{arena.maxTickets}</span>
              <button
                type="button"
                disabled={!canBuyTicket}
                onClick={handleBuyArenaTicket}
                title={`Beli +1 Tiket (${ARENA_EXTRA_TICKET_JADE_COST} Giok · ${arena.extraTicketsBoughtToday}/${ARENA_EXTRA_TICKET_DAILY_MAX})`}
                className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-400 text-black hover:brightness-110 disabled:opacity-35"
              >
                <Plus className="h-3 w-3 stroke-[3]" />
              </button>
            </div>

            <button
              type="button"
              disabled={salaryClaimed}
              onClick={handleClaimArenaSalary}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold ${
                salaryClaimed
                  ? 'border border-emerald-500/35 bg-emerald-950/40 text-emerald-300'
                  : 'btn-murim-gold text-black'
              }`}
            >
              <Gem className="h-3 w-3" />
              {salaryClaimed
                ? 'Gaji Diklaim'
                : `Klaim Gaji (+${league.dailyJade} Giok, +${league.dailyCoins} Koin)`}
            </button>
          </div>
        </div>

        {/* Attack / Defense Squad Selectors + Leaderboard Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2 text-[10px]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              <Swords className="h-3 w-3 text-rose-300" />
              <span className="text-zinc-400">Serang:</span>
              {([1, 2, 3] as SquadId[]).map((sid) => {
                const sq = state.squads.find((s) => s.id === sid);
                const unlocked = Boolean(sq?.unlocked);
                return (
                  <button
                    key={`atk_${sid}`}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSetArenaSquad('attack', sid)}
                    className={`rounded-md border px-2 py-0.5 font-bold ${
                      arena.attackSquadId === sid
                        ? 'border-rose-400 bg-rose-500/25 text-rose-100'
                        : unlocked
                          ? 'border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-zinc-500'
                          : 'border-zinc-800 bg-zinc-950/60 text-zinc-600'
                    }`}
                  >
                    R{sid}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <Shield className="h-3 w-3 text-sky-300" />
              <span className="text-zinc-400">Bertahan:</span>
              {([1, 2, 3] as SquadId[]).map((sid) => {
                const sq = state.squads.find((s) => s.id === sid);
                const unlocked = Boolean(sq?.unlocked);
                return (
                  <button
                    key={`def_${sid}`}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSetArenaSquad('defense', sid)}
                    className={`rounded-md border px-2 py-0.5 font-bold ${
                      arena.defenseSquadId === sid
                        ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                        : unlocked
                          ? 'border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-zinc-500'
                          : 'border-zinc-800 bg-zinc-950/60 text-zinc-600'
                    }`}
                  >
                    R{sid}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefreshArenaOpponents}
              className="btn-murim-obsidian inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold text-amber-200"
            >
              <RefreshCw className="h-3 w-3" /> Acak Lawan
            </button>
            <button
              type="button"
              onClick={() => setShowLeaderboard((v) => !v)}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
                showLeaderboard
                  ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                  : 'btn-murim-obsidian text-zinc-300'
              }`}
            >
              <Award className="h-3 w-3" /> {showLeaderboard ? 'Daftar Lawan' : 'Papan Liga'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content: 3 Rival Opponent Cards OR Compact League Leaderboard */}
      {!showLeaderboard ? (
        <div className="space-y-2">
          {opponents.map((opp) => {
            const oppLeague = getArenaLeague(opp.leagueId === 'emperor' ? 2200 : opp.rating);
            const oppForm = evaluateSquadFormation(opp.heroIds);
            const artDef = opp.artifactId ? ARTIFACT_MAP[opp.artifactId] : null;
            return (
              <div
                key={opp.id}
                className="obsidian-glass flex flex-col gap-2 rounded-2xl border border-zinc-800/90 p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-xs font-bold text-[#f2ece1]">{opp.sectName}</span>
                    <span className={`rounded border px-1.5 py-0.2 text-[8px] font-black ${oppLeague.badgeCls}`}>
                      {oppLeague.name} · {opp.rating}
                    </span>
                    <span className="rounded bg-black/60 border border-amber-500/35 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                      CP {opp.squadCp.toLocaleString('id-ID')}
                    </span>
                    <span className="text-[9px] text-zinc-400">{oppForm.name}</span>
                    {artDef && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-emerald-950/60 border border-emerald-500/35 px-1.5 py-0.2 text-[8px] font-bold text-emerald-200">
                        <Sparkles className="h-2.5 w-2.5" /> {artDef.name}
                      </span>
                    )}
                  </div>

                  {/* 4 Rival Heroes with Role & Qi Element accents */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {opp.heroIds.map((hid) => {
                      const h = HERO_MAP[hid];
                      if (!h) return null;
                      const qiMeta = QI_ELEMENT_META[h.qiElement];
                      const role = ROLE_MAP[h.roleId];
                      return (
                        <div
                          key={`${opp.id}_${hid}`}
                          className="flex items-center gap-1.5 rounded-lg border bg-black/60 pr-2 pl-1 py-0.5"
                          style={{ borderColor: `${qiMeta?.color ?? '#71717a'}66` }}
                        >
                          <img
                            src={h.portrait}
                            alt={h.name}
                            className="h-7 w-7 rounded-md object-cover object-top"
                          />
                          <div className="leading-tight">
                            <div className="text-[9px] font-bold text-zinc-100">{h.name}</div>
                            <div className="text-[8px]" style={{ color: role?.color ?? '#a1a1aa' }}>
                              {role?.name} · {qiMeta?.name}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-2 sm:flex-col sm:items-end">
                  <div className="text-[9px] font-bold">
                    <span className="text-emerald-300">Menang +{opp.estWinDelta}</span>
                    <span className="mx-1 text-zinc-600">·</span>
                    <span className="text-rose-300">Kalah {opp.estLoseDelta}</span>
                  </div>
                  <button
                    type="button"
                    disabled={arena.ticketsLeft <= 0}
                    onClick={() => {
                      const res = handleFightArena(opp);
                      if (res.ok) onOpenReport(res.report);
                    }}
                    className="btn-murim-gold inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-black disabled:opacity-40"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    Tantang 4v4
                  </button>
                </div>
              </div>
            );
          })}

          {arena.history.length > 0 && (
            <div className="rounded-xl border border-zinc-800/80 bg-black/45 p-2 space-y-1">
              <div className="text-[10px] font-bold text-zinc-400">Riwayat Duel Terakhir</div>
              <div className="flex flex-wrap gap-1.5">
                {arena.history.slice(0, 4).map((h) => (
                  <span
                    key={h.id}
                    className={`rounded-md border px-2 py-0.5 text-[9px] font-bold ${
                      h.won
                        ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                        : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                    }`}
                  >
                    {h.won ? 'MENANG' : 'KALAH'} vs {h.opponentName} ({h.ratingDelta > 0 ? `+${h.ratingDelta}` : h.ratingDelta}) · +{h.coinsGained} Koin
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="obsidian-glass rounded-2xl border border-purple-500/35 p-2.5 space-y-1.5">
          <div className="text-xs font-display font-bold text-purple-200">Papan Peringkat Liga Arena Murim</div>
          <div className="space-y-1">
            {leaderboard.map((row) => {
              const rLeague = getArenaLeague(row.rating);
              return (
                <div
                  key={`${row.rank}_${row.name}`}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    row.isPlayer
                      ? 'border-amber-400/75 bg-amber-950/35 text-amber-100'
                      : 'border-zinc-800/80 bg-black/45 text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 text-center font-black text-amber-300">#{row.rank}</span>
                    <div className="min-w-0">
                      <div className="truncate font-bold">{row.name}</div>
                      <div className="truncate text-[9px] text-zinc-400">{row.sect}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[10px]">
                    <span className={`rounded border px-1.5 py-0.2 text-[8px] font-black ${rLeague.badgeCls}`}>
                      {rLeague.name}
                    </span>
                    <span className="font-black text-amber-300">{row.rating}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
