import type {
  ArenaLeaderboardEntry,
  ArenaLeagueDef,
  ArenaLeagueId,
  ArenaMatchLog,
  ArenaOpponent,
  ArtifactId,
  BattleSimReport,
  GameState,
  HeroComputedStats,
  SquadId,
} from '../types';
import { HEROES, HERO_MAP, getReputationLevel, getTodayKey, getWeekKey } from './constants';
import { createSeededRng, runPvpBattleSimulation } from './battleSim';
import { buildSquadSnapshotPure, computeHeroStats, evaluateSquadFormation } from './combat';
import { getSquadArtifact } from './progression';
import { computeRoleNormalizedCp, getHeroDamagePath, getRoleCombatProfile } from './roleStats';
import { incrementQuestProgressPure } from './quests';
import { getHeroSkillLevels } from './skills';

export const ARENA_DAILY_FREE_TICKETS = 5;
export const ARENA_EXTRA_TICKET_JADE_COST = 20;
export const ARENA_EXTRA_TICKET_DAILY_MAX = 5;

export const ARENA_LEAGUES: ArenaLeagueDef[] = [
  {
    id: 'bronze',
    name: 'Perunggu',
    minRating: 0,
    color: '#d97706',
    badgeCls: 'border-amber-700/70 bg-amber-950/60 text-amber-300',
    dailyJade: 20,
    dailyCoins: 40,
  },
  {
    id: 'silver',
    name: 'Perak',
    minRating: 1100,
    color: '#cbd5e1',
    badgeCls: 'border-slate-400/70 bg-slate-900/70 text-slate-200',
    dailyJade: 35,
    dailyCoins: 65,
  },
  {
    id: 'gold',
    name: 'Emas',
    minRating: 1300,
    color: '#fbbf24',
    badgeCls: 'border-amber-400/80 bg-amber-950/70 text-amber-200',
    dailyJade: 55,
    dailyCoins: 95,
  },
  {
    id: 'jade',
    name: 'Giok',
    minRating: 1550,
    color: '#34d399',
    badgeCls: 'border-emerald-400/80 bg-emerald-950/70 text-emerald-200',
    dailyJade: 75,
    dailyCoins: 125,
  },
  {
    id: 'grandmaster',
    name: 'Grandmaster',
    minRating: 1850,
    color: '#c084fc',
    badgeCls: 'border-purple-400/85 bg-purple-950/75 text-purple-200',
    dailyJade: 95,
    dailyCoins: 150,
  },
  {
    id: 'emperor',
    name: 'Kaisar Murim',
    minRating: 2200,
    color: '#fb7185',
    badgeCls: 'border-rose-400/90 bg-rose-950/80 text-rose-100',
    dailyJade: 120,
    dailyCoins: 180,
  },
];

export function getArenaLeague(rating: number): ArenaLeagueDef {
  let active = ARENA_LEAGUES[0];
  for (const l of ARENA_LEAGUES) {
    if (rating >= l.minRating) active = l;
  }
  return active;
}

export function getNextArenaLeague(rating: number): ArenaLeagueDef | null {
  return ARENA_LEAGUES.find((l) => l.minRating > rating) ?? null;
}

export function createDefaultArenaState(dailyKey = getTodayKey()): GameState['arena'] {
  return {
    rating: 1000,
    highestRating: 1000,
    wins: 0,
    losses: 0,
    ticketsLeft: ARENA_DAILY_FREE_TICKETS,
    maxTickets: ARENA_DAILY_FREE_TICKETS,
    lastDailyKey: dailyKey,
    extraTicketsBoughtToday: 0,
    dailyRewardClaimedDate: null,
    attackSquadId: 1,
    defenseSquadId: 1,
    refreshSeed: 1,
    history: [],
  };
}

export function ensureArenaResetPure(state: GameState, dailyKey = getTodayKey()): GameState {
  const cur = state.arena ?? createDefaultArenaState(dailyKey);
  if (cur.lastDailyKey === dailyKey) return state;
  return {
    ...state,
    arena: {
      ...cur,
      ticketsLeft: Math.max(cur.ticketsLeft, ARENA_DAILY_FREE_TICKETS),
      maxTickets: ARENA_DAILY_FREE_TICKETS,
      lastDailyKey: dailyKey,
      extraTicketsBoughtToday: 0,
      refreshSeed: cur.refreshSeed + 1,
    },
  };
}

const RIVAL_SECT_NAMES = [
  'Sekte Pedang Kunlun',
  'Paviliun Giok Utara',
  'Klan Naga Hitam',
  'Aliran Guntur Langit',
  'Istana Bulan Sabit',
  'Benteng Besi Asura',
  'Lembah Awan Merah',
  'Pagoda Bayangan Hampa',
  'Perguruan Bara Abadi',
  'Kaisar Pedang Barat',
  'Sekte Embun Suci',
  'Ordo Bintang Gelap',
];

const ARTIFACT_POOL: ArtifactId[] = [
  'furnace_dragon',
  'jade_bell',
  'sky_mirror',
  'thunder_banner',
  'asura_chalice',
];

function synthesizeRivalHeroStats(heroId: string, targetHeroCp: number, rng: () => number): HeroComputedStats {
  const def = HERO_MAP[heroId] ?? HEROES[0];
  const profile = getRoleCombatProfile(def.roleId);
  const baseCp = Math.max(100, def.baseStats.atk * 2.6 + def.baseStats.def * 2.2 + def.baseStats.hp * 0.4);
  const scale = Math.max(0.65, targetHeroCp / baseCp);
  const jitter = 0.94 + rng() * 0.12;
  const mult = scale * jitter;
  const logCp = Math.log10(Math.max(10, targetHeroCp));

  const atk = Math.max(25, Math.round(def.baseStats.atk * mult));
  const defStat = Math.max(15, Math.round(def.baseStats.def * mult * profile.defMult));
  const hp = Math.max(180, Math.round(def.baseStats.hp * mult * profile.hpMult));
  const vit = Math.round((defStat * 0.55 + hp * 0.05) * profile.attrWeights.vit);
  const str = Math.round(atk * profile.attrWeights.str * 0.7);
  const agi = Math.round(atk * profile.attrWeights.agi * 0.7);
  const intStat = Math.round(atk * profile.attrWeights.int * 0.7);
  const spi = Math.round(atk * profile.attrWeights.spi * 0.7);
  const spd = Math.round(def.baseStats.spd + Math.min(55, logCp * 9));

  // v3.5.7 Fair Arena Rival Synthesis (NO artificial applyStatHardCaps clamp so Jade-Emperor rivals match uncapped players!)
  const crit = Math.round(def.baseStats.crit + profile.baseCrit + Math.min(95, logCp * 14));
  const critDmg = Math.round(155 + profile.baseCritDmg + Math.min(340, logCp * 52));
  const armorPen = Math.round(profile.baseArmorPen + Math.min(60, logCp * 9));
  const dmgRed = Math.round(profile.baseDmgRed + Math.min(52, logCp * 8));
  const acc = Math.round(100 + profile.baseAcc + Math.min(50, logCp * 8));
  const eva = Math.round(3 + profile.baseEva + Math.min(32, logCp * 5));
  const lifesteal = Math.round(profile.baseLifesteal + Math.min(12, logCp * 1.8));
  const bossDmg = Math.round(10 + profile.baseBossDmg);
  const skillDmgPct = Math.round(profile.baseSkillDmg + Math.min(95, logCp * 14));
  const healingPowerPct = Math.round(profile.baseHealingPower + Math.min(110, logCp * 16));
  const healingReceivedPct = def.roleId === 'tank' ? Math.round(12 + Math.min(30, logCp * 5)) : def.roleId === 'support' ? 8 : 4;
  const hpRegenPct = def.roleId === 'tank' ? Math.min(3.5, Math.round((0.6 + logCp * 0.35) * 10) / 10) : def.roleId === 'fighter' ? 0.8 : 0;
  const effectAccPct = Math.round(profile.baseEffectAcc + Math.min(55, logCp * 9));
  const qiGainPct = Math.round(profile.baseQiGain + Math.min(35, logCp * 5));
  const blockPct = Math.round(profile.baseBlockPct + (def.roleId === 'tank' ? Math.min(38, logCp * 6) : 0));

  const heroPath = getHeroDamagePath(heroId);
  const pAtk = heroPath === 'physical' ? atk : Math.round(atk * 0.55);
  const mAtk = heroPath === 'magic' ? atk : Math.round(atk * 0.55);
  const tankBias = def.roleId === 'tank' ? 1.05 : 1.0;
  const pDef = Math.max(15, Math.round(defStat * tankBias));
  const mDef = Math.max(15, Math.round(defStat * tankBias));

  const cp = computeRoleNormalizedCp(
    {
      atk,
      pAtk,
      mAtk,
      def: defStat,
      pDef,
      mDef,
      hp,
      vit,
      str,
      agi,
      int: intStat,
      spi,
      crit,
      critDmg,
      armorPen,
      dmgRed,
      blockPct,
      acc,
      eva,
      spd,
      bossDmg,
      lifesteal,
      skillDmgPct,
      healingPowerPct,
      healingReceivedPct,
      hpRegenPct,
      effectAccPct,
      qiGainPct,
    },
    def.roleId,
    0,
    heroPath,
  );

  return {
    damagePath: heroPath,
    atk,
    pAtk,
    mAtk,
    def: defStat,
    pDef,
    mDef,
    hp,
    vit,
    str,
    agi,
    int: intStat,
    spi,
    crit,
    critDmg,
    armorPen,
    dmgRed,
    acc,
    eva,
    spd,
    lifesteal,
    bossDmg,
    skillDmgPct,
    healingPowerPct,
    healingReceivedPct,
    hpRegenPct,
    effectAccPct,
    qiGainPct,
    blockPct,
    expeditionSpeedPct: 0,
    rareDropPct: 0,
    finalDmgPct: 0,
    cp,
    activeSets: [],
  };
}

/** Pure deterministic opponent generator around player rating & squad CP (3 rival 6-Hero 3+3 squads) */
export function generateArenaOpponentsPure(
  rating: number,
  playerSquadCp: number,
  seed: number,
): ArenaOpponent[] {
  const rng = createSeededRng((Math.floor(rating) * 31 + Math.floor(seed) * 997 + 17) >>> 0);
  const baseCp = Math.max(1400, playerSquadCp || 1800);
  const tiers = [
    { ratingOffset: -35, cpMult: 0.84, winDelta: 22, loseDelta: -10 },
    { ratingOffset: 25, cpMult: 0.99, winDelta: 26, loseDelta: -10 },
    { ratingOffset: 95, cpMult: 1.15, winDelta: 30, loseDelta: -10 },
  ];

  const allIds = HEROES.map((h) => h.id);
  const frontPool = HEROES.filter((h) => h.roleId === 'tank' || h.roleId === 'fighter').map((h) => h.id);
  const backPool = HEROES.filter((h) => h.roleId !== 'tank' && h.roleId !== 'fighter').map((h) => h.id);

  return tiers.map((tier, idx) => {
    const oppRating = Math.max(900, Math.round(rating + tier.ratingOffset + (rng() * 24 - 12)));
    const league = getArenaLeague(oppRating);
    const sectName = RIVAL_SECT_NAMES[Math.floor(rng() * RIVAL_SECT_NAMES.length)];

    // Pick balanced 3 Front + 3 Back 6-Hero rival squad (Arena 6v6!)
    const chosen: string[] = [];
    const pickUnique = (pool: string[]) => {
      const candidates = pool.filter((id) => !chosen.includes(id));
      const src = candidates.length > 0 ? candidates : allIds.filter((id) => !chosen.includes(id));
      return src[Math.floor(rng() * src.length)] ?? allIds[0];
    };
    chosen.push(pickUnique(frontPool));
    chosen.push(pickUnique(frontPool));
    chosen.push(pickUnique(frontPool));
    chosen.push(pickUnique(backPool));
    chosen.push(pickUnique(backPool));
    chosen.push(pickUnique(backPool));

    const targetSquadCp = Math.max(1200, Math.round(baseCp * tier.cpMult * (0.97 + rng() * 0.06)));
    const perHeroCp = targetSquadCp / 6;
    const heroStatsMap: Record<string, HeroComputedStats> = {};
    const skillLevels: Record<string, [number, number, number]> = {};
    const skLv = Math.max(1, Math.min(10, 1 + Math.floor((oppRating - 950) / 160)));

    let actualCp = 0;
    chosen.forEach((hid) => {
      const st = synthesizeRivalHeroStats(hid, perHeroCp, rng);
      heroStatsMap[hid] = st;
      skillLevels[hid] = [skLv, skLv, skLv];
      actualCp += st.cp;
    });

    const artifactId = oppRating >= 1150 ? ARTIFACT_POOL[Math.floor(rng() * ARTIFACT_POOL.length)] : null;

    return {
      id: `opp_${seed}_${idx}_${oppRating}`,
      sectName,
      rating: oppRating,
      leagueId: league.id as ArenaLeagueId,
      squadCp: actualCp,
      heroIds: chosen,
      artifactId,
      heroStatsMap,
      skillLevels,
      estWinDelta: tier.winDelta,
      estLoseDelta: tier.loseDelta,
    };
  });
}

export function buildArenaLeaderboardPure(
  playerRating: number,
  playerName: string,
  playerCp: number,
): ArenaLeaderboardEntry[] {
  const fixedRivals: Omit<ArenaLeaderboardEntry, 'rank' | 'leagueId'>[] = [
    { name: 'Kaisar Langit Xiao', sect: 'Istana Bintang Abadi', rating: 2480, cp: 145_000 },
    { name: 'Tetua Pedang Bai', sect: 'Sekte Pedang Kunlun', rating: 2260, cp: 112_000 },
    { name: 'Nyonya Bulan Yan', sect: 'Istana Bulan Sabit', rating: 2040, cp: 84_000 },
    { name: 'Jenderal Besi Tie', sect: 'Benteng Besi Asura', rating: 1890, cp: 61_000 },
    { name: 'Tabib Giok Su', sect: 'Paviliun Giok Utara', rating: 1680, cp: 42_000 },
    { name: 'Bayangan Malam Wu', sect: 'Pagoda Bayangan Hampa', rating: 1560, cp: 30_000 },
    { name: 'Pendekar Guntur Lin', sect: 'Aliran Guntur Langit', rating: 1410, cp: 18_500 },
    { name: 'Empu Bara Fang', sect: 'Perguruan Bara Abadi', rating: 1320, cp: 12_000 },
    { name: 'Murid Naga Han', sect: 'Klan Naga Hitam', rating: 1180, cp: 6_500 },
    { name: 'Pengelana Embun Zhou', sect: 'Sekte Embun Suci', rating: 1050, cp: 3_200 },
  ];

  const entries: Omit<ArenaLeaderboardEntry, 'rank'>[] = [
    ...fixedRivals.map((r) => ({ ...r, leagueId: getArenaLeague(r.rating).id })),
    {
      name: playerName,
      sect: 'Bengkel Anda',
      rating: playerRating,
      leagueId: getArenaLeague(playerRating).id,
      cp: playerCp,
      isPlayer: true,
    },
  ];

  return entries
    .sort((a, b) => b.rating - a.rating || b.cp - a.cp)
    .map((e, idx) => ({ ...e, rank: idx + 1 }));
}

export function setArenaSquadPure(
  state: GameState,
  role: 'attack' | 'defense',
  squadId: SquadId,
): { ok: false; error: string } | { ok: true; state: GameState } {
  const sq = state.squads.find((s) => s.id === squadId);
  if (!sq || !sq.unlocked) {
    return { ok: false, error: `Regu ${squadId} belum terbuka!` };
  }
  const cur = state.arena ?? createDefaultArenaState();
  return {
    ok: true,
    state: {
      ...state,
      arena: {
        ...cur,
        ...(role === 'attack' ? { attackSquadId: squadId } : { defenseSquadId: squadId }),
      },
    },
  };
}

export function refreshArenaOpponentsPure(state: GameState, dailyKey = getTodayKey()): GameState {
  const synced = ensureArenaResetPure(state, dailyKey);
  return {
    ...synced,
    arena: {
      ...synced.arena,
      refreshSeed: synced.arena.refreshSeed + 1,
    },
  };
}

export function buyArenaTicketPure(
  state: GameState,
  dailyKey = getTodayKey(),
): { ok: false; error: string } | { ok: true; state: GameState } {
  const synced = ensureArenaResetPure(state, dailyKey);
  if (synced.arena.extraTicketsBoughtToday >= ARENA_EXTRA_TICKET_DAILY_MAX) {
    return {
      ok: false,
      error: `Batas beli tiket Arena harian tercapai (${ARENA_EXTRA_TICKET_DAILY_MAX}/${ARENA_EXTRA_TICKET_DAILY_MAX}).`,
    };
  }
  const jade = synced.jadeCurrency ?? 0;
  if (jade < ARENA_EXTRA_TICKET_JADE_COST) {
    return { ok: false, error: `Butuh ${ARENA_EXTRA_TICKET_JADE_COST} Giok Abadi (milik ${jade}).` };
  }
  return {
    ok: true,
    state: {
      ...synced,
      jadeCurrency: jade - ARENA_EXTRA_TICKET_JADE_COST,
      arena: {
        ...synced.arena,
        ticketsLeft: synced.arena.ticketsLeft + 1,
        extraTicketsBoughtToday: synced.arena.extraTicketsBoughtToday + 1,
      },
    },
  };
}

export function claimArenaDailySalaryPure(
  state: GameState,
  dailyKey = getTodayKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; league: ArenaLeagueDef; jadeGained: number; coinsGained: number } {
  const synced = ensureArenaResetPure(state, dailyKey);
  if (synced.arena.dailyRewardClaimedDate === dailyKey) {
    return { ok: false, error: 'Gaji Harian Liga Arena hari ini sudah diklaim.' };
  }
  const league = getArenaLeague(synced.arena.rating);
  return {
    ok: true,
    league,
    jadeGained: league.dailyJade,
    coinsGained: league.dailyCoins,
    state: {
      ...synced,
      jadeCurrency: (synced.jadeCurrency ?? 0) + league.dailyJade,
      arenaCoins: (synced.arenaCoins ?? 0) + league.dailyCoins,
      arena: {
        ...synced.arena,
        dailyRewardClaimedDate: dailyKey,
      },
    },
  };
}

export function fightArenaOpponentPure(
  state: GameState,
  opponent: ArenaOpponent,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
  seed = 7777,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      won: boolean;
      ratingDelta: number;
      coinsGained: number;
      goldGained: number;
      report: BattleSimReport;
    } {
  const synced = ensureArenaResetPure(state, dailyKey);
  if (synced.arena.ticketsLeft <= 0) {
    return { ok: false, error: 'Tiket Arena habis! Beli tiket (+20 Giok) atau tunggu reset 00:00.' };
  }

  const atkSquad =
    synced.squads.find((s) => s.id === synced.arena.attackSquadId && s.unlocked) ?? synced.squads[0];
  const snapshot = buildSquadSnapshotPure(synced, atkSquad.id);
  const atkHeroIds =
    snapshot.heroes.length > 0
      ? snapshot.heroes.map((h) => h.heroId)
      : atkSquad.heroIds.length > 0
        ? atkSquad.heroIds
        : ['kael', 'shen_lei', 'lyra', 'vex', 'aurelia', 'qing_yun'];
  const atkFrontIds =
    snapshot.slots.length >= 6
      ? snapshot.slots.slice(0, 3).filter((id): id is string => Boolean(id))
      : atkSquad.slots && atkSquad.slots.length >= 2
        ? atkSquad.slots.slice(0, 2).filter((id): id is string => Boolean(id))
        : undefined;
  const defFrontIds = opponent.heroIds.length >= 6 ? opponent.heroIds.slice(0, 3) : undefined;
  const atkForm = evaluateSquadFormation(atkHeroIds, atkFrontIds);
  const defForm = evaluateSquadFormation(opponent.heroIds, defFrontIds);

  const atkStatsMap: Record<string, HeroComputedStats> = {};
  const atkSkillLevels: Record<string, [number, number, number]> = {};
  const atkStars: Record<string, number> = {};
  atkHeroIds.forEach((hid) => {
    atkStatsMap[hid] = computeHeroStats(synced, hid);
    atkSkillLevels[hid] = getHeroSkillLevels(synced, hid);
    atkStars[hid] = Math.max(1, synced.heroAwakening?.[hid]?.stars ?? 1);
  });

  const atkArtifact = getSquadArtifact(synced, atkSquad.id);

  const report = runPvpBattleSimulation({
    title: `Arena ${atkHeroIds.length}v${opponent.heroIds.length}: ${synced.workshopName} vs ${opponent.sectName}`,
    attacker: {
      name: synced.workshopName,
      heroIds: atkHeroIds,
      frontHeroIds: atkFrontIds,
      heroStatsMap: atkStatsMap,
      heroStars: atkStars,
      skillLevels: atkSkillLevels,
      formationName: atkForm.name,
      formationHpPct: atkForm.hpPct,
      formationAtkPct: atkForm.atkPct,
      formationCritDmgPct: atkForm.critDmgPct,
      formationDmgRedPct: atkForm.dmgRedPct,
      formationAntiHealResistPct: atkForm.antiHealResistPct,
      formationDmgTakenPenaltyPct: atkForm.dmgTakenPenaltyPct,
      artifactId: atkArtifact?.def.id ?? null,
      artifactLevel: atkArtifact?.level ?? 0,
    },
    defender: {
      name: opponent.sectName,
      heroIds: opponent.heroIds,
      frontHeroIds: defFrontIds,
      heroStatsMap: opponent.heroStatsMap,
      skillLevels: opponent.skillLevels,
      formationName: defForm.name,
      formationHpPct: defForm.hpPct,
      formationAtkPct: defForm.atkPct,
      formationCritDmgPct: defForm.critDmgPct,
      formationDmgRedPct: defForm.dmgRedPct,
      formationAntiHealResistPct: defForm.antiHealResistPct,
      formationDmgTakenPenaltyPct: defForm.dmgTakenPenaltyPct,
      artifactId: opponent.artifactId,
      artifactLevel: opponent.artifactId ? Math.max(1, Math.min(8, Math.floor((opponent.rating - 950) / 180))) : 0,
    },
    seed,
  });

  const won = report.victory;
  const ratingDelta = won ? opponent.estWinDelta : opponent.estLoseDelta;
  const nextRating = Math.max(800, synced.arena.rating + ratingDelta);
  const leagueIdx = Math.max(0, ARENA_LEAGUES.findIndex((l) => l.id === getArenaLeague(nextRating).id));
  const coinsGained = won ? Math.min(45, 25 + leagueIdx * 4) : 10;
  const repLv = getReputationLevel(synced.reputation);
  const goldGained = won ? Math.round(450 * Math.pow(1.28, repLv - 1)) : Math.round(150 * Math.pow(1.22, repLv - 1));

  const logEntry: ArenaMatchLog = {
    id: `arena_${seed}_${synced.arena.wins + synced.arena.losses + 1}`,
    opponentName: opponent.sectName,
    won,
    ratingDelta,
    coinsGained,
    goldGained,
    at: Date.now(),
  };

  let nextState: GameState = {
    ...synced,
    gold: synced.gold + goldGained,
    arenaCoins: (synced.arenaCoins ?? 0) + coinsGained,
    lastBattleReport: report,
    arena: {
      ...synced.arena,
      rating: nextRating,
      highestRating: Math.max(synced.arena.highestRating, nextRating),
      wins: synced.arena.wins + (won ? 1 : 0),
      losses: synced.arena.losses + (won ? 0 : 1),
      ticketsLeft: Math.max(0, synced.arena.ticketsLeft - 1),
      refreshSeed: synced.arena.refreshSeed + 1,
      history: [logEntry, ...(synced.arena.history ?? []).slice(0, 14)],
    },
  };

  if (won) {
    nextState = incrementQuestProgressPure(nextState, 'arena_or_raid', 1, dailyKey, weeklyKey);
  }

  return {
    ok: true,
    state: nextState,
    won,
    ratingDelta,
    coinsGained,
    goldGained,
    report,
  };
}
