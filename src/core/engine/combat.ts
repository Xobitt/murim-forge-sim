import type {
  ActiveExpedition,
  BattleSimReport,
  EnemyCaste,
  EnemyDef,
  EnemyResistances,
  ExpeditionLogEntry,
  GameState,
  HeroComputedStats,
  HeroRoleId,
  MaterialId,
  SetId,
  SpiritGem,
  SquadFormationResult,
  SquadId,
  WorldBossState,
} from '../types';
import {
  DUNGEON_MAP,
  ENEMY_ARCHETYPE_MAP,
  ENEMY_CASTE_META,
  ENEMY_MAP,
  EVENT_MAP,
  HEROES,
  HERO_MAP,
  MARKET_EVENTS,
  ROLE_MAP,
  SETS,
  SLOT_ORDER,
  getActiveBuffEffects,
  getActiveTitle,
  getAwakeningStatMultiplier,
  randInt,
  uid,
} from './constants';
import { GEM_KINDS, createGem, getItemEffectiveStats } from './enhance';
import { getCodexGlobalBonus, getHeroMeridianInfo, getHeroPillBonus, getSquadArtifact } from './progression';
import { runBattleSimulation } from './battleSim';

const HERO_ROLE_BONUSES: Record<
  string,
  { critDmg?: number; armorPen?: number; dmgRed?: number; acc?: number; eva?: number; bossDmg?: number }
> = {
  Vanguard: { dmgRed: 10, armorPen: 5 },
  Guardian: { dmgRed: 18, armorPen: 4 },
  Striker: { critDmg: 20, eva: 10, acc: 12 },
  Assassin: { critDmg: 28, eva: 14, acc: 16 },
  Phantom: { critDmg: 32, eva: 16, acc: 22 },
  Warlord: { armorPen: 12, bossDmg: 10, dmgRed: 6 },
  Sovereign: { armorPen: 18, bossDmg: 16, dmgRed: 10 },
  Lancer: { armorPen: 14, critDmg: 15, acc: 10 },
  Empress: { critDmg: 24, armorPen: 12, eva: 8 },
  Mystic: { acc: 18, dmgRed: 8, critDmg: 10 },
  Sage: { acc: 22, dmgRed: 10, armorPen: 8 },
  Archmage: { acc: 26, dmgRed: 12, critDmg: 16 },
};

/**
 * Rebalanced counter-stat resistance profiles aligned with v3.3.2 3-tier stat scaling:
 * - Dungeon T1-T2: 0% all (beginner-friendly)
 * - Dungeon T3: Anti-Crit 25%, Anti-Heal 15%, Zirah 15%, Hindaran 10%
 * - Dungeon T4: Anti-Crit 65%, Anti-Heal 40%, Zirah 30%, Hindaran 25%
 * - Dungeon T5: Anti-Crit 120%, Anti-Heal 75%, Zirah 50%, Hindaran 45%
 * - Abyss Floor 21+ & World Boss scale proportionally.
 */
export function getEnemyResistances(
  target:
    | { kind: 'dungeon'; tier: number }
    | { kind: 'abyss'; floor: number }
    | { kind: 'boss'; cycleId: number },
): EnemyResistances {
  if (target.kind === 'dungeon') {
    if (target.tier <= 2) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 };
    if (target.tier === 3) return { critRes: 25, antiHeal: 15, dmgRed: 15, eva: 10 };
    if (target.tier === 4) return { critRes: 65, antiHeal: 40, dmgRed: 30, eva: 25 };
    return { critRes: 120, antiHeal: 75, dmgRed: 50, eva: 45 };
  }
  if (target.kind === 'abyss') {
    if (target.floor <= 20) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 };
    const depth = target.floor - 20;
    const bossMult = target.floor % 10 === 0 ? 1.3 : target.floor % 5 === 0 ? 1.15 : 1.0;
    return {
      critRes: Math.round(Math.min(180, depth * 1.8 * bossMult)),
      antiHeal: Math.round(Math.min(120, depth * 1.15 * bossMult)),
      dmgRed: Math.round(Math.min(110, depth * 0.75 * bossMult)),
      eva: Math.round(Math.min(95, depth * 0.65 * bossMult)),
    };
  }
  const c = Math.max(1, target.cycleId);
  return {
    critRes: 20 + (c - 1) * 20,
    antiHeal: 12 + (c - 1) * 14,
    dmgRed: 10 + (c - 1) * 10,
    eva: 8 + (c - 1) * 8,
  };
}

export interface CounterStatCombatResult {
  netCrit: number;
  critChance: number;
  superCritBonusPct: number;
  effectiveEnemyDmgRed: number;
  armorShatterBonusPct: number;
  netHit: number;
  netLifesteal: number;
  combatMult: number;
  summaryLog: string;
}

/**
 * Evaluates 2+2 Squad Formation synergy / front-line exposure penalty for a party of Heroes:
 * - Exposed (0 front-line Tank/Fighter): +25% DMG taken penalty (0.85x effective CP).
 * - Blitz (3–4 DPS: Fighter/Assassin/Breaker & 0 Support/Controller): +25% CRIT DMG, -15% Raid Duration.
 * - Fortress (2+ Front-line & >=1 Support/Controller): +20% DMG Reduction, +25% Anti-Heal resistance.
 * - Balanced (>=1 Front + >=1 DPS + >=1 Support/Controller): +12% HP, +12% ATK, +10% DMG Reduction.
 */
export function evaluateSquadFormation(heroIds: string[]): SquadFormationResult {
  const heroes = heroIds.map((id) => HERO_MAP[id]).filter(Boolean);
  let frontCount = 0;
  let backCount = 0;
  let dpsCount = 0;
  let tacticalCount = 0;

  heroes.forEach((h) => {
    const role = ROLE_MAP[h.roleId];
    if (!role) return;
    if (role.position === 'front') frontCount += 1;
    else backCount += 1;
    if (h.roleId === 'fighter' || h.roleId === 'assassin' || h.roleId === 'breaker') dpsCount += 1;
    if (h.roleId === 'support' || h.roleId === 'controller') tacticalCount += 1;
  });

  if (heroes.length === 0) {
    return {
      id: 'standard',
      name: 'Regu Kosong',
      color: '#71717a',
      isPenalty: false,
      frontCount: 0,
      backCount: 0,
      dpsCount: 0,
      tacticalCount: 0,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1,
      bonusLabel: 'Pilih Hero untuk mengaktifkan Formasi',
    };
  }

  if (frontCount === 0) {
    return {
      id: 'exposed',
      name: 'Baris Belakang Terekspos',
      color: '#fb7185',
      isPenalty: true,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 25,
      cpMult: 0.85,
      bonusLabel: 'Penalti: +25% DMG diterima (0 Garis Depan!)',
    };
  }

  if (dpsCount >= 3 && tacticalCount === 0) {
    return {
      id: 'blitz',
      name: 'Formasi Serbu Kilat',
      color: '#f97316',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 25,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 15,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.09,
      bonusLabel: '+25% CRIT DMG · -15% Durasi Raid',
    };
  }

  if (frontCount >= 2 && tacticalCount >= 1) {
    return {
      id: 'fortress',
      name: 'Formasi Benteng Besi',
      color: '#38bdf8',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 20,
      antiHealResistPct: 25,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.1,
      bonusLabel: '+20% Reduksi DMG · +25% Tahan Anti-Heal',
    };
  }

  if (frontCount >= 1 && dpsCount >= 1 && tacticalCount >= 1) {
    return {
      id: 'balanced',
      name: 'Formasi Seimbang',
      color: '#34d399',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 12,
      atkPct: 12,
      critDmgPct: 0,
      dmgRedPct: 10,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.12,
      bonusLabel: '+12% HP · +12% ATK · +10% Reduksi DMG',
    };
  }

  return {
    id: 'standard',
    name: 'Formasi Standar',
    color: '#a1a1aa',
    isPenalty: false,
    frontCount,
    backCount,
    dpsCount,
    tacticalCount,
    hpPct: 0,
    atkPct: 0,
    critDmgPct: 0,
    dmgRedPct: 0,
    antiHealResistPct: 0,
    raidSpeedPct: 0,
    dmgTakenPenaltyPct: 0,
    cpMult: 1,
    bonusLabel: 'Susun Depan + DPS + Penopang untuk Formasi',
  };
}

/** Evaluates how well a squad's Roles counter the Archetypes present in an enemy wave/encounter */
export function evaluateRoleMatchup(
  heroIds: string[],
  enemyIds: string[],
): {
  matchupMult: number;
  recommendedRoles: HeroRoleId[];
  matchedRoles: HeroRoleId[];
  summary: string;
} {
  const squadRoles = new Set<HeroRoleId>(
    heroIds.map((id) => HERO_MAP[id]?.roleId).filter((r): r is HeroRoleId => Boolean(r)),
  );
  const roleScores = new Map<HeroRoleId, number>();
  enemyIds.forEach((eid) => {
    const enemy = ENEMY_MAP[eid];
    if (!enemy) return;
    const arch = ENEMY_ARCHETYPE_MAP[enemy.archetype];
    arch?.weakToRoles.forEach((r) => {
      roleScores.set(r, (roleScores.get(r) ?? 0) + 1);
    });
  });

  const recommendedRoles = Array.from(roleScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([r]) => r)
    .slice(0, 3);
  const matchedRoles = recommendedRoles.filter((r) => squadRoles.has(r));
  const bonusPct = Math.min(18, matchedRoles.length * 6);
  return {
    matchupMult: 1 + bonusPct / 100,
    recommendedRoles,
    matchedRoles,
    summary:
      matchedRoles.length > 0
        ? `Counter Role +${bonusPct}% (${matchedRoles.map((r) => ROLE_MAP[r].name).join(', ')})`
        : 'Tanpa Counter Role (+0%)',
  };
}

const ABYSS_BOSS_ROTATION = [
  'boss_crypt_iron',
  'boss_jade_pagoda',
  'boss_asura_abyss',
  'boss_dragon_sanctum',
  'boss_sovereign_void',
];

export interface AbyssFloorEncounter {
  floor: number;
  caste: EnemyCaste;
  casteLabel: string;
  leadEnemy: EnemyDef;
  escorts: { enemy: EnemyDef; count: number }[];
  recommendedRoles: HeroRoleId[];
  resistances: EnemyResistances;
}

/** Deterministic encounter generator for Infinite Abyss Tower (floor 1..∞) */
export function getAbyssFloorEncounter(floor: number): AbyssFloorEncounter {
  const f = Math.max(1, Math.floor(floor));
  const resistances = getEnemyResistances({ kind: 'abyss', floor: f });

  let caste: EnemyCaste;
  let leadEnemy: EnemyDef;
  const escorts: { enemy: EnemyDef; count: number }[] = [];

  if (f % 10 === 0) {
    caste = 'boss';
    const bossId = ABYSS_BOSS_ROTATION[Math.floor(f / 10 - 1) % ABYSS_BOSS_ROTATION.length];
    leadEnemy = ENEMY_MAP[bossId] ?? ENEMY_MAP.boss_asura_abyss;
    escorts.push(
      { enemy: ENEMY_MAP.mob_void_warden, count: 1 },
      { enemy: f % 20 === 0 ? ENEMY_MAP.mob_jade_golem : ENEMY_MAP.mob_blood_hexer, count: 2 },
    );
  } else if (f % 5 === 0) {
    caste = 'miniboss';
    leadEnemy = f >= 15 ? ENEMY_MAP.mob_void_warden : ENEMY_MAP.mob_jade_golem;
    escorts.push(
      { enemy: ENEMY_MAP.mob_blood_hexer, count: 1 },
      { enemy: ENEMY_MAP.mob_mist_assassin, count: 2 },
    );
  } else if (f % 2 === 0) {
    caste = 'elite';
    leadEnemy = f % 4 === 0 ? ENEMY_MAP.mob_jade_golem : ENEMY_MAP.mob_blood_hexer;
    escorts.push({ enemy: ENEMY_MAP.mob_iron_guard, count: 2 });
  } else {
    caste = 'minion';
    leadEnemy = f % 3 === 0 ? ENEMY_MAP.mob_mist_assassin : ENEMY_MAP.mob_iron_guard;
    escorts.push({
      enemy: leadEnemy.id === 'mob_iron_guard' ? ENEMY_MAP.mob_mist_assassin : ENEMY_MAP.mob_iron_guard,
      count: 2,
    });
  }

  const allEnemyIds = [leadEnemy.id, ...escorts.map((e) => e.enemy.id)];
  const { recommendedRoles } = evaluateRoleMatchup([], allEnemyIds);

  return {
    floor: f,
    caste,
    casteLabel: ENEMY_CASTE_META[caste].label,
    leadEnemy,
    escorts,
    recommendedRoles,
    resistances,
  };
}

/**
 * Evaluates all 4 RPG counter-stat pairs without capping raw hero stats at 100%:
 * 1) CRIT vs Anti-Crit (+ Crit DMG + Super Crit when netCrit > 100)
 * 2) Armor Pen vs Enemy DMG Reduction (+ Armor Shatter bonus when Pen > enemy dmgRed)
 * 3) Accuracy vs Enemy Evasion (clamped 25..100% hit rate)
 * 4) Lifesteal vs Anti-Heal (+ Squad DMG Reduction & Evasion sustain + Formation bonuses/penalties)
 */
export function evaluateSquadCounterStats(
  squadStats: HeroComputedStats[],
  enemy: EnemyResistances,
  formation?: SquadFormationResult,
): CounterStatCombatResult {
  const n = Math.max(1, squadStats.length);
  const avg = (pick: (s: HeroComputedStats) => number) =>
    squadStats.reduce((sum, s) => sum + pick(s), 0) / n;

  const avgCrit = avg((s) => s.crit);
  const avgCritDmg = avg((s) => s.critDmg) + (formation?.critDmgPct ?? 0);
  const avgArmorPen = avg((s) => s.armorPen);
  const avgDmgRed = avg((s) => s.dmgRed) + (formation?.dmgRedPct ?? 0);
  const avgAcc = avg((s) => s.acc);
  const avgEva = avg((s) => s.eva);
  const avgLifesteal = avg((s) => s.lifesteal);

  const netCrit = Math.max(0, Math.round(avgCrit - enemy.critRes));
  const critChance = Math.min(100, netCrit);
  const superCritBonusPct = netCrit > 100 ? Math.round((netCrit - 100) * 0.5) : 0;
  const critMult =
    1 + (critChance / 100) * (Math.max(0, avgCritDmg - 100) / 100) + superCritBonusPct / 100;

  const effectiveEnemyDmgRed = Math.max(0, Math.round(enemy.dmgRed - avgArmorPen));
  const armorShatterBonusPct =
    avgArmorPen > enemy.dmgRed ? Math.min(35, Math.round((avgArmorPen - enemy.dmgRed) * 0.35)) : 0;
  const penMult =
    Math.max(0.25, 1 - Math.min(75, effectiveEnemyDmgRed) / 100) * (1 + armorShatterBonusPct / 100);

  const netHit = Math.max(25, Math.min(100, Math.round(avgAcc - enemy.eva)));
  const hitMult = netHit / 100;

  const effectiveAntiHeal = Math.max(0, Math.round(enemy.antiHeal * (1 - (formation?.antiHealResistPct ?? 0) / 100)));
  const netLifesteal = Math.max(0, Math.round(avgLifesteal - effectiveAntiHeal));
  // Soft-cap effective combat dmgRed & eva at 75% so squads can never become 100% invincible
  const effectiveSquadDmgRed = Math.min(75, Math.max(0, avgDmgRed));
  const effectiveSquadEva = Math.min(75, Math.max(0, avgEva));
  const penaltyFactor = formation?.isPenalty ? 1 - formation.dmgTakenPenaltyPct / 100 : 1;
  const sustainMult =
    (1 +
      Math.min(0.65, netLifesteal / 110) +
      Math.min(0.55, effectiveSquadDmgRed / 135) +
      Math.min(0.42, effectiveSquadEva / 175)) *
    penaltyFactor;

  // Normalize slightly against early baseline (~1.08) so T1-T2 difficulty remains balanced
  const rawMult = critMult * penMult * hitMult * sustainMult;
  const hasResist = enemy.critRes > 0 || enemy.antiHeal > 0 || enemy.dmgRed > 0 || enemy.eva > 0;
  const combatMult = hasResist ? rawMult / 1.08 : Math.max(penaltyFactor * 0.85, rawMult / 1.08);

  const summaryLog = hasResist
    ? `Penembusan: Crit ${critChance}%${superCritBonusPct > 0 ? ` (+${superCritBonusPct}% Super)` : ''} · Hit ${netHit}% · Sisa Zirah ${effectiveEnemyDmgRed}% · Sustain +${netLifesteal}%`
    : `Serangan Bersih: Crit ${critChance}% (CritDMG ${Math.round(avgCritDmg)}%) · Hit ${netHit}%`;

  return {
    netCrit,
    critChance,
    superCritBonusPct,
    effectiveEnemyDmgRed,
    armorShatterBonusPct,
    netHit,
    netLifesteal,
    combatMult,
    summaryLog,
  };
}

export function getHeroAwakeningCost(stars: number): number {
  const table: Record<number, number> = { 1: 5, 2: 12, 3: 24, 4: 40 };
  return table[stars] ?? 999;
}

export function getHeroAwakeningInfo(state: GameState, heroId: string): {
  stars: number;
  shards: number;
  costNext: number;
  statMult: number;
  passiveLabel: string;
  passiveActive: boolean;
  raidSpeedPct: number;
  rareDropPct: number;
  abyssCpPct: number;
  bossDmgPct: number;
} {
  const entry = state.heroAwakening?.[heroId] ?? { stars: 1, shards: 0 };
  const stars = Math.max(1, Math.min(5, entry.stars));
  const statMult = getAwakeningStatMultiplier(stars);
  const active = stars >= 2;
  const bonusScale = stars >= 5 ? 2.0 : stars >= 4 ? 1.5 : stars >= 3 ? 1.25 : 1.0;

  const passiveMap: Record<string, { label: string; raidSpeedPct?: number; rareDropPct?: number; abyssCpPct?: number; bossDmgPct?: number }> = {
    kael: { label: `Durasi Raid -${active ? 12 + bonusScale * 3 : 15}%`, raidSpeedPct: active ? 12 + bonusScale * 3 : 0 },
    vex: { label: `Drop Langka +${active ? 15 + bonusScale * 5 : 20}%`, rareDropPct: active ? 15 + bonusScale * 5 : 0 },
    lyra: { label: `CP Menara +${active ? 10 + bonusScale * 5 : 15}%`, abyssCpPct: active ? 10 + bonusScale * 5 : 0 },
    aurelia: { label: `DMG World Boss +${active ? 14 + bonusScale * 6 : 20}%`, bossDmgPct: active ? 14 + bonusScale * 6 : 0 },
    shen_lei: { label: `DMG World Boss +${active ? 16 + bonusScale * 6 : 22}%`, bossDmgPct: active ? 16 + bonusScale * 6 : 0 },
    yue_ying: { label: `Drop Langka +${active ? 18 + bonusScale * 6 : 24}%`, rareDropPct: active ? 18 + bonusScale * 6 : 0 },
    qing_yun: { label: `Durasi Raid -${active ? 14 + bonusScale * 3 : 17}%`, raidSpeedPct: active ? 14 + bonusScale * 3 : 0 },
    tie_shan: { label: `CP Menara +${active ? 14 + bonusScale * 5 : 19}%`, abyssCpPct: active ? 14 + bonusScale * 5 : 0 },
    xue_ling: { label: `DMG World Boss +${active ? 22 + bonusScale * 8 : 30}%`, bossDmgPct: active ? 22 + bonusScale * 8 : 0 },
    mo_yan: { label: `Durasi Raid -${active ? 18 + bonusScale * 4 : 22}%`, raidSpeedPct: active ? 18 + bonusScale * 4 : 0 },
    bing_xin: { label: `Drop Langka +${active ? 24 + bonusScale * 8 : 32}%`, rareDropPct: active ? 24 + bonusScale * 8 : 0 },
    long_di: { label: `CP Menara +${active ? 20 + bonusScale * 7 : 27}%`, abyssCpPct: active ? 20 + bonusScale * 7 : 0 },
  };
  const p = passiveMap[heroId] ?? { label: '—' };
  return {
    stars,
    shards: entry.shards,
    costNext: getHeroAwakeningCost(stars),
    statMult,
    passiveLabel: p.label,
    passiveActive: active,
    raidSpeedPct: p.raidSpeedPct ?? 0,
    rareDropPct: p.rareDropPct ?? 0,
    abyssCpPct: p.abyssCpPct ?? 0,
    bossDmgPct: p.bossDmgPct ?? 0,
  };
}

export function computeHeroStats(state: GameState, heroId: string): HeroComputedStats {
  const hero = HERO_MAP[heroId];
  const awk = getHeroAwakeningInfo(state, heroId);
  const roleBonus = HERO_ROLE_BONUSES[hero.role] ?? {};
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = new Map(state.inventory.map((it) => [it.id, it]));

  const codexBonus = getCodexGlobalBonus(state);
  const meridianInfo = getHeroMeridianInfo(state, heroId);
  const pillBonus = getHeroPillBonus(state, heroId);
  const squadArt = getSquadArtifact(state, (hero.squadId ?? 1) as SquadId);
  const artStats = squadArt?.stats;

  // Raw (Base + Class Identity + Gear + Spirit Gems + Meridian + Permanent Pills) before Parallel Awakening & Set Bonus
  let rawAtk = hero.baseStats.atk + meridianInfo.bonus.atk + pillBonus.atk;
  let rawDef = hero.baseStats.def + meridianInfo.bonus.def + pillBonus.def;
  let rawHp = hero.baseStats.hp + meridianInfo.bonus.hp + pillBonus.hp;
  let rawCrit = hero.baseStats.crit + (artStats?.crit ?? 0);
  let rawSpd = hero.baseStats.spd + (artStats?.spd ?? 0);
  let rawCritDmgBonus =
    (roleBonus.critDmg ?? 0) +
    codexBonus.critDmgPct +
    meridianInfo.bonus.critDmg +
    pillBonus.critDmg +
    (artStats?.critDmg ?? 0);
  let rawArmorPen = (roleBonus.armorPen ?? 0) + codexBonus.armorPenPct + (artStats?.armorPen ?? 0);
  let rawDmgRed = (roleBonus.dmgRed ?? 0) + pillBonus.dmgRed + (artStats?.dmgRed ?? 0);
  let rawAccBonus = (roleBonus.acc ?? 0) + (artStats?.acc ?? 0);
  let rawEva = 5 + (roleBonus.eva ?? 0);
  let rawBossDmg = awk.bossDmgPct + (roleBonus.bossDmg ?? 0) + (artStats?.bossDmg ?? 0);
  let rawLifesteal = pillBonus.lifesteal + (artStats?.lifesteal ?? 0);

  const setCounts: Record<SetId, number> = {
    ironwolf: 0,
    jadesovereign: 0,
    crimsonasura: 0,
    celestialdragon: 0,
    voidphantom: 0,
    primordial: 0,
  };

  let gearAtkPct = 0;
  let gearDefPct = 0;
  let gearHpPct = 0;

  SLOT_ORDER.forEach((slot) => {
    const id = loadout[slot];
    if (!id) return;
    const item = itemById.get(id);
    if (!item) return;
    const s = getItemEffectiveStats(item);
    rawAtk += s.atk;
    rawDef += s.def;
    rawHp += s.hp;
    gearAtkPct += s.atkPct;
    gearDefPct += s.defPct;
    gearHpPct += s.hpPct;
    rawCrit += s.crit;
    rawSpd += s.spd;
    rawBossDmg += s.bossDmg;
    rawLifesteal += s.lifesteal;
    rawCritDmgBonus += s.critDmg;
    rawArmorPen += s.armorPen;
    rawDmgRed += s.dmgRed;
    rawAccBonus += s.acc;
    rawEva += s.eva;
    setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
  });

  let atkPct = gearAtkPct + codexBonus.atkPct + (artStats?.atkPct ?? 0);
  let defPct = gearDefPct + codexBonus.defPct;
  let hpPct = gearHpPct + codexBonus.hpPct + (artStats?.hpPct ?? 0);
  let spdPct = 0;
  let setCrit = 0;
  let setCritDmg = 0;
  let setBossDmg = 0;
  let setLifesteal = 0;
  let hpFlat = 0;
  let cpMultPct = 0;
  let expeditionSpeedPct = awk.raidSpeedPct;
  let rareDropPct = awk.rareDropPct;
  const activeSets: HeroComputedStats['activeSets'] = [];

  SETS.forEach((setDef) => {
    const count = setCounts[setDef.id] ?? 0;
    if (count <= 0) return;
    const unlockedBonuses = setDef.bonuses.filter((b) => count >= b.pieces);
    unlockedBonuses.forEach((b) => {
      if (b.allStatPct) {
        atkPct += b.allStatPct;
        defPct += b.allStatPct;
        hpPct += b.allStatPct;
        spdPct += b.allStatPct;
      }
      atkPct += b.atkPct ?? 0;
      defPct += b.defPct ?? 0;
      hpPct += b.hpPct ?? 0;
      hpFlat += b.hpFlat ?? 0;
      setCrit += b.critPct ?? 0;
      setCritDmg += b.critDmgPct ?? 0;
      spdPct += b.spdPct ?? 0;
      setBossDmg += b.bossDmgPct ?? 0;
      setLifesteal += b.lifestealPct ?? 0;
      expeditionSpeedPct += b.expeditionSpeedPct ?? 0;
      rareDropPct += b.rareDropPct ?? 0;
      cpMultPct += b.cpMultPct ?? 0;
    });
    activeSets.push({
      setId: setDef.id,
      name: setDef.name,
      count,
      color: setDef.color,
      unlockedBonuses,
    });
  });

  // 3-Tier Parallel Awakening Scaling (v3.3.2):
  // - Tier 1 (ATK, DEF, HP): full Parallel Awakening Multiplier (1.00x .. 2.20x) alongside Set & Gear %
  // - Tier 2 (Crit DMG): Awakening adds significant burst Crit DMG (+50% per star above ★1 -> +200% at ★5)
  //   while Boss DMG is NOT multiplied by 2.20x!
  // - Tier 3 (Rate & Utility): small flat/gentle per-star Awakening bonuses (★5: +15% CRIT, +10% Pen, +15% Acc, +10% SPD)
  const awkMult = awk.statMult;
  const awkSteps = Math.max(0, awk.stars - 1); // 0..4
  const atk = Math.round(rawAtk * awkMult * (1 + atkPct / 100));
  const def = Math.round(rawDef * awkMult * (1 + defPct / 100));
  const hp = Math.round((rawHp * awkMult + hpFlat) * (1 + hpPct / 100));
  const spd = Math.round(rawSpd * (1 + (spdPct + awkSteps * 2.5) / 100));
  const crit = Math.round(rawCrit + setCrit + awkSteps * 3.75);
  const critDmg = Math.round(150 + rawCritDmgBonus + setCritDmg + awkSteps * 50);
  const armorPen = Math.round(rawArmorPen + awkSteps * 2.5);
  const dmgRed = Math.round(rawDmgRed);
  const acc = Math.round(100 + rawAccBonus + awkSteps * 3.75);
  const eva = Math.round(rawEva);
  const bossDmg = Math.round(rawBossDmg + setBossDmg);
  const lifesteal = Math.round(rawLifesteal + setLifesteal);
  const finalDmgPct = codexBonus.finalDmgPct + meridianInfo.bonus.finalDmgPct;

  const titleCpPct = getActiveTitle(state)?.cpPct ?? 0;
  // Recalibrated balanced CP weights (Crit DMG, Pen, Acc, DmgRed, Eva, Final DMG contribute fairly alongside ATK/DEF/HP)
  const rawCp =
    atk * 3.1 +
    def * 2.4 +
    hp * 0.48 +
    Math.min(350, crit) * 16 +
    Math.max(0, critDmg - 150) * 9.5 +
    Math.min(200, armorPen) * 18 +
    Math.min(75, dmgRed) * 22 +
    Math.max(0, acc - 100) * 7 +
    Math.min(75, eva) * 18 +
    spd * 5.5 +
    Math.min(600, bossDmg) * 8 +
    Math.min(200, lifesteal) * 15;
  const cp = Math.round(rawCp * (1 + (titleCpPct + cpMultPct + finalDmgPct) / 100));

  const progressionTips = {
    codex: `Koleksi: +${codexBonus.atkPct}% ATK, +${codexBonus.hpPct}% HP, +${codexBonus.defPct}% DEF, +${codexBonus.critDmgPct}% CritDMG, +${codexBonus.armorPenPct}% Pen, +${codexBonus.finalDmgPct}% FinalDMG`,
    meridian: `Meridian (${meridianInfo.realmName}): +${meridianInfo.bonus.atk} ATK, +${meridianInfo.bonus.hp} HP, +${meridianInfo.bonus.def} DEF, +${meridianInfo.bonus.critDmg}% CritDMG, +${meridianInfo.bonus.finalDmgPct}% FinalDMG`,
    pills: `Pil Abadi: +${pillBonus.atk} ATK/+${pillBonus.critDmg}% CritDMG (${pillBonus.bladeCount}/30), +${pillBonus.hp} HP/+${pillBonus.lifesteal}% LS (${pillBonus.dragonCount}/30), +${pillBonus.def} DEF/+${pillBonus.dmgRed}% Red (${pillBonus.jadeCount}/30)`,
    artifact: squadArt
      ? `Pusaka Regu: ${squadArt.def.name} Lv.${squadArt.level} (${squadArt.def.battleEffectLabel})`
      : 'Pusaka Regu: Belum terpasang',
  };

  return {
    atk,
    def,
    hp,
    crit,
    critDmg,
    armorPen,
    dmgRed,
    acc,
    eva,
    spd,
    bossDmg,
    lifesteal,
    finalDmgPct,
    expeditionSpeedPct,
    rareDropPct,
    cp,
    progressionTips,
    activeSets,
  };
}

export function getTotalRosterCp(state: GameState): number {
  return HEROES.reduce((sum, h) => sum + computeHeroStats(state, h.id).cp, 0);
}

export function buildExpedition(
  state: GameState,
  dungeonId: string,
  heroIds: string[],
  useQiPill = false,
  squadId: SquadId = 1,
): ActiveExpedition {
  const dungeon = DUNGEON_MAP[dungeonId];
  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const formation = evaluateSquadFormation(heroIds);
  const waveEnemyIds = (dungeon.encounterWaves ?? []).flatMap((w) => w.enemies.map((e) => e.enemyId));
  const matchup = evaluateRoleMatchup(heroIds, waveEnemyIds);
  const teamCp = squadStats.reduce((sum, st) => sum + st.cp, 0);
  const speedBonus = squadStats.reduce((sum, st) => sum + st.expeditionSpeedPct, 0) + formation.raidSpeedPct;
  const counter = evaluateSquadCounterStats(
    squadStats,
    getEnemyResistances({ kind: 'dungeon', tier: dungeon.tier }),
    formation,
  );
  const effectiveCp = Math.round(
    teamCp * formation.cpMult * matchup.matchupMult * counter.combatMult * (useQiPill ? 1.2 : 1),
  );
  const ratio = effectiveCp / Math.max(1, dungeon.recommendedCp);
  const baseChance = ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53;
  const winChance = Math.max(20, Math.min(99, Math.round(baseChance + (useQiPill ? 25 : 0))));
  const speedMult = state.automation?.raidSpeed === 2 ? 0.5 : 1;
  const durationSec = Math.max(8, Math.round(dungeon.durationSec * (1 - Math.min(0.5, speedBonus / 100)) * speedMult));

  const logs: ExpeditionLogEntry[] = [
    {
      atProgress: 5,
      text: `Regu [${formation.name}] memasuki ${dungeon.name}${useQiPill ? ' [Pil Qi +20% CP]' : ''} · ${matchup.summary}.`,
      kind: 'info',
    },
    { atProgress: 28, text: dungeon.waves[0], kind: 'info' },
    { atProgress: 56, text: `${dungeon.waves[1]} (${counter.summaryLog})`, kind: 'crit' },
    { atProgress: 84, text: dungeon.waves[2], kind: 'boss' },
  ];

  return {
    id: uid('exp'),
    dungeonId,
    squadId,
    heroIds,
    teamCp: effectiveCp,
    winChance,
    startedAt: Date.now(),
    durationMs: durationSec * 1000,
    completed: false,
    usedQiPill: useQiPill,
    logs,
  };
}

export function resolveExpedition(state: GameState, exp: ActiveExpedition): ActiveExpedition {
  if (exp.completed) return exp;
  const dungeon = DUNGEON_MAP[exp.dungeonId];
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const buffs = getActiveBuffEffects(state);
  let rareDropPct = (event.rareDropBonusPct ?? 0) + (buffs.luckActive ? 30 : 0);
  exp.heroIds.forEach((hid) => {
    rareDropPct += computeHeroStats(state, hid).rareDropPct;
  });

  let won = Math.random() * 100 <= exp.winChance;
  if (!won && exp.usedQiPill && exp.winChance >= 60) won = true;

  // Deterministic battle timeline report for Dungeon encounter (lightweight <1ms)
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  exp.heroIds.forEach((hid) => {
    heroStatsMap[hid] = computeHeroStats(state, hid);
  });
  const formation = evaluateSquadFormation(exp.heroIds);
  const waveEnemyIds = (dungeon.encounterWaves ?? []).flatMap((w) => w.enemies.map((e) => e.enemyId));
  const matchup = evaluateRoleMatchup(exp.heroIds, waveEnemyIds);
  const bossDef = ENEMY_MAP[dungeon.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
  const waveBaseHp = Math.max(1200, dungeon.recommendedCp * 4.2);
  const battleReport = runBattleSimulation({
    mode: 'dungeon',
    title: dungeon.name,
    state,
    heroIds: exp.heroIds,
    heroStatsMap,
    formationName: formation.name,
    formationHpPct: formation.hpPct,
    formationAtkPct: formation.atkPct,
    formationCritDmgPct: formation.critDmgPct,
    formationDmgRedPct: formation.dmgRedPct,
    formationAntiHealResistPct: formation.antiHealResistPct,
    formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
    matchupMult: matchup.matchupMult,
    enemyResistances: getEnemyResistances({ kind: 'dungeon', tier: dungeon.tier }),
    waves: [
      { label: 'Gelombang 1', enemyName: 'Kroco Penjaga', hp: Math.round(waveBaseHp * 0.45), atk: Math.round(dungeon.recommendedCp * 0.08) },
      { label: 'Gelombang 2', enemyName: 'Pengawal Elit', hp: Math.round(waveBaseHp * 0.65), atk: Math.round(dungeon.recommendedCp * 0.11) },
      { label: 'Boss Lantai', enemyName: bossDef.name, hp: Math.round(waveBaseHp * 1.15), atk: Math.round(dungeon.recommendedCp * 0.14), shield: Math.round(waveBaseHp * 0.15), isBoss: true },
    ],
    useQiPill: exp.usedQiPill,
    seed: (exp.startedAt ^ (dungeon.tier * 9973)) >>> 0,
  });
  battleReport.victory = won;

  const rewardMult = (won ? 1 : 0.4) * buffs.lootMult;
  const rewardGold = Math.round(randInt(dungeon.goldMin, dungeon.goldMax) * rewardMult);
  const rewardMaterials: Partial<Record<MaterialId, number>> = {};

  dungeon.drops.forEach((d) => {
    const chance = Math.min(1, d.chance * (1 + rareDropPct / 100));
    if (won ? Math.random() <= chance : Math.random() <= chance * 0.45) {
      rewardMaterials[d.materialId] = Math.max(1, Math.round(randInt(d.min, d.max) * rewardMult));
    }
  });

  // Bonus Hero Shards, Spirit Gems (T2-T3 in T4, T3-T4 in T5!), Skill Books (T2-T5) & Relic Ticket
  const rewardShards: { heroId: string; amount: number }[] = [];
  const rewardGems: SpiritGem[] = [];
  let rewardTickets = 0;
  let rewardSkillBooks = 0;
  if (won) {
    const shardChance = Math.min(0.95, 0.35 + dungeon.tier * 0.14 + (buffs.luckActive ? 0.25 : 0));
    if (Math.random() <= shardChance) {
      const hid = exp.heroIds[randInt(0, exp.heroIds.length - 1)] ?? HEROES[0].id;
      rewardShards.push({ heroId: hid, amount: randInt(1, 1 + dungeon.tier) });
    }
    if (dungeon.tier >= 2) {
      const bookChance = Math.min(0.95, 0.28 + (dungeon.tier - 2) * 0.22 + (buffs.luckActive ? 0.2 : 0));
      if (Math.random() <= bookChance) {
        rewardSkillBooks = randInt(1, Math.max(1, dungeon.tier - 1));
      }
    }
    if (dungeon.tier >= 5) {
      const gemChance = Math.min(0.98, 0.65 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.42 ? 4 : 3));
      }
    } else if (dungeon.tier === 4) {
      const gemChance = Math.min(0.95, 0.55 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.45 ? 3 : 2));
      }
    } else {
      const gemChance = Math.min(0.9, 0.22 + dungeon.tier * 0.12 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], dungeon.tier >= 3 ? 2 : 1));
      }
    }
    if (Math.random() <= (buffs.luckActive ? 0.4 : 0.2)) {
      rewardTickets = 1;
    }
  }

  return {
    ...exp,
    completed: true,
    won,
    rewardGold,
    rewardMaterials,
    rewardShards,
    rewardGems,
    rewardTickets,
    rewardSkillBooks,
    battleReport,
    logs: [
      ...exp.logs,
      {
        atProgress: 100,
        text: won
          ? `Kemenangan! (${battleReport.reactionsTriggered} Reaksi Qi · ${battleReport.totalDamage.toLocaleString('id-ID')} DMG)${rewardSkillBooks > 0 ? ` +${rewardSkillBooks} Kitab Jurus!` : ''}`
          : `Mundur taktis. Tim hanya menyelamatkan sebagian rampasan.`,
        kind: 'loot',
      },
    ],
  };
}

export function getAbyssFloorInfo(floor: number): {
  floor: number;
  isBoss: boolean;
  enemyName: string;
  enemyCp: number;
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rewardStarSeal: number;
  rewardAbyssCoins: number;
  rareMat?: MaterialId;
  rareQty?: number;
} {
  const isBoss = floor % 5 === 0;
  const enemyCp = Math.round(500 * Math.pow(1.0725, floor - 1) * (isBoss ? 1.22 : 1));
  const bossNames = ['Raja Tulang Besi', 'Naga Giok Kelam', 'Panglima Bara', 'Kaisar Asura', 'Iblis Void'];
  const mobNames = ['Penjaga Abyss', 'Bayangan Menara', 'Roh Pedang Retak', 'Kultivator Sesat'];
  const enemyName = isBoss
    ? `${bossNames[Math.floor((floor / 5) - 1) % bossNames.length]} (Lt. ${floor})`
    : `${mobNames[floor % mobNames.length]} Lt. ${floor}`;
  return {
    floor,
    isBoss,
    enemyName,
    enemyCp,
    rewardGold: Math.round((75 + floor * 34) * (1 + floor * 0.038) * (isBoss ? 2.6 : 1)),
    rewardStones: isBoss ? 3 + Math.floor(floor / 10) : 1 + Math.floor(floor / 18),
    rewardReforge: isBoss ? 1 : 0,
    rewardStabilizer: isBoss && floor % 10 === 0 ? 1 : 0,
    rewardStarSeal: isBoss && floor % 10 === 0 ? 1 : 0,
    rewardAbyssCoins: isBoss ? 16 + Math.floor(floor / 2) : 5 + Math.floor(floor / 5),
    rareMat: isBoss ? (floor >= 15 ? 'phoenix_ingot' : floor >= 5 ? 'demon_core' : 'jade_crystal') : undefined,
    rareQty: isBoss ? 1 + Math.floor(floor / 20) : 0,
  };
}

export function runAbyssBattle(
  state: GameState,
  floor: number,
  heroIds: string[],
  useQiPill = false,
): {
  won: boolean;
  isFirstClear: boolean;
  logs: string[];
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rewardStarSeal: number;
  rareMat?: MaterialId;
  rareQty?: number;
  rewardShards: { heroId: string; amount: number }[];
  rewardTicket: number;
  rewardSkillBooks: number;
  rewardAbyssCoins: number;
  battleReport: BattleSimReport;
} {
  const info = getAbyssFloorInfo(floor);
  const encounter = getAbyssFloorEncounter(floor);
  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  heroIds.forEach((hid, idx) => {
    heroStatsMap[hid] = squadStats[idx];
  });
  const formation = evaluateSquadFormation(heroIds);
  const matchup = evaluateRoleMatchup(heroIds, [
    encounter.leadEnemy.id,
    ...encounter.escorts.map((e) => e.enemy.id),
  ]);
  let teamCp = 0;
  let teamBossDmg = 0;
  let abyssPassivePct = 0;
  heroIds.forEach((hid, idx) => {
    const s = squadStats[idx];
    const awk = getHeroAwakeningInfo(state, hid);
    teamCp += s.cp;
    teamBossDmg += s.bossDmg;
    abyssPassivePct += awk.abyssCpPct;
  });

  const counter = evaluateSquadCounterStats(squadStats, encounter.resistances, formation);
  const effectiveTeamCp = Math.round(
    teamCp *
      formation.cpMult *
      matchup.matchupMult *
      counter.combatMult *
      (1 + abyssPassivePct / 100) *
      (useQiPill ? 1.2 : 1) *
      (info.isBoss ? 1 + Math.min(0.8, teamBossDmg / 100) : 1),
  );
  const ratio = effectiveTeamCp / Math.max(1, info.enemyCp);
  const baseChance = ratio >= 1.1 ? 99 : ratio >= 0.9 ? 78 : ratio >= 0.7 ? 45 : 15;
  const winChance = Math.min(99, baseChance + (useQiPill ? 25 : 0));
  let won = Math.random() * 100 <= winChance;
  if (!won && useQiPill && winChance >= 65) won = true;
  const isFirstClear = won && floor > state.abyssTower.highestFloor;

  // Deterministic 0.5s battle timeline simulation for Abyss Floor encounter
  const escortWaveHp = Math.max(800, Math.round(info.enemyCp * 1.6));
  const leadWaveHp = Math.max(1600, Math.round(info.enemyCp * (info.isBoss ? 4.2 : 2.8)));
  const battleReport = runBattleSimulation({
    mode: 'abyss',
    title: `Menara Abyss Lt.${floor} — ${encounter.leadEnemy.name}`,
    state,
    heroIds,
    heroStatsMap,
    formationName: formation.name,
    formationHpPct: formation.hpPct,
    formationAtkPct: formation.atkPct,
    formationCritDmgPct: formation.critDmgPct,
    formationDmgRedPct: formation.dmgRedPct,
    formationAntiHealResistPct: formation.antiHealResistPct,
    formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
    matchupMult: matchup.matchupMult,
    enemyResistances: encounter.resistances,
    waves: [
      {
        label: 'Pengawal Lantai',
        enemyName: encounter.escorts.map((e) => `${e.enemy.name} ×${e.count}`).join(' & '),
        hp: escortWaveHp,
        atk: Math.round(info.enemyCp * 0.08),
      },
      {
        label: `${encounter.casteLabel} Lt.${floor}`,
        enemyName: encounter.leadEnemy.name,
        hp: leadWaveHp,
        atk: Math.round(info.enemyCp * (info.isBoss ? 0.14 : 0.1)),
        shield: info.isBoss ? Math.round(leadWaveHp * 0.18) : 0,
        isBoss: info.isBoss,
      },
    ],
    useQiPill,
    seed: ((floor * 2654435761) ^ Math.round(teamCp)) >>> 0,
  });
  battleReport.victory = won;

  const rewardShards: { heroId: string; amount: number }[] = [];
  if (won && (info.isBoss || isFirstClear)) {
    const hid = heroIds[randInt(0, heroIds.length - 1)] ?? HEROES[0].id;
    rewardShards.push({ heroId: hid, amount: info.isBoss ? 4 : 1 });
  }
  const rewardSkillBooks = won ? (isFirstClear && info.isBoss ? 3 : info.isBoss ? 2 : isFirstClear ? 1 : 0) : 0;

  const names = heroIds.map((h) => HERO_MAP[h].name).join(', ');
  const logs = [
    `[${encounter.casteLabel} · ${encounter.leadEnemy.name} Lt.${floor}] Regu [${formation.name}] (${names})${useQiPill ? ' [Pil Qi]' : ''} — CP ${effectiveTeamCp.toLocaleString('id-ID')} vs ${info.enemyCp.toLocaleString('id-ID')}.`,
    `Simulasi (${battleReport.durationSec}d): ${battleReport.totalDamage.toLocaleString('id-ID')} DMG · ${battleReport.reactionsTriggered} Reaksi Qi · ${matchup.summary}.`,
    `Ronde Akhir: ${counter.summaryLog}.`,
    won
      ? `VICTORY! ${encounter.leadEnemy.name} tumbang.${isFirstClear ? ' [FIRST CLEAR BONUS!]' : ''}${rewardSkillBooks > 0 ? ` +${rewardSkillBooks} Kitab Jurus` : ''}`
      : `DEFEAT! Regu dipaksa mundur dari Lantai ${floor}. Tingkatkan Jurus/Gear/Formasi atau gunakan Pil Qi!`,
  ];

  const mult = (isFirstClear ? 1.6 : won ? 0.55 : 0) * getActiveBuffEffects(state).lootMult;
  return {
    won,
    isFirstClear,
    logs,
    rewardGold: Math.round(info.rewardGold * mult),
    rewardStones: won ? Math.max(1, Math.round(info.rewardStones * (isFirstClear ? 1 : 0.5))) : 0,
    rewardReforge: isFirstClear ? info.rewardReforge : 0,
    rewardStabilizer: isFirstClear ? info.rewardStabilizer : 0,
    rewardStarSeal: isFirstClear ? info.rewardStarSeal : 0,
    rareMat: isFirstClear ? info.rareMat : undefined,
    rareQty: isFirstClear ? info.rareQty : 0,
    rewardShards,
    rewardTicket: isFirstClear && info.isBoss ? 1 : 0,
    rewardSkillBooks,
    rewardAbyssCoins: won ? Math.round(info.rewardAbyssCoins * (isFirstClear ? 1.5 : 1)) : 0,
    battleReport,
  };
}

/** Pure World Boss attack using deterministic 30s Battle Timeline Simulation + Formation & Qi Reactions */
export function calcWorldBossDamage(
  state: GameState,
  heroIds: string[],
  rng: () => number = Math.random,
): {
  damage: number;
  counter: CounterStatCombatResult;
  formation: SquadFormationResult;
  battleReport: BattleSimReport;
} {
  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  heroIds.forEach((hid, idx) => {
    heroStatsMap[hid] = squadStats[idx];
  });
  const formation = evaluateSquadFormation(heroIds);
  const matchup = evaluateRoleMatchup(heroIds, ['boss_tian_mo']);
  const enemyRes = getEnemyResistances({ kind: 'boss', cycleId: state.worldBoss.cycleId });
  const counter = evaluateSquadCounterStats(squadStats, enemyRes, formation);

  const battleReport = runBattleSimulation({
    mode: 'boss',
    title: `${state.worldBoss.name} (Siklus #${state.worldBoss.cycleId})`,
    state,
    heroIds,
    heroStatsMap,
    formationName: formation.name,
    formationHpPct: formation.hpPct,
    formationAtkPct: formation.atkPct,
    formationCritDmgPct: formation.critDmgPct,
    formationDmgRedPct: formation.dmgRedPct,
    formationAntiHealResistPct: formation.antiHealResistPct,
    formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
    matchupMult: matchup.matchupMult,
    enemyResistances: enemyRes,
    waves: [
      {
        label: 'World Boss',
        enemyName: state.worldBoss.name,
        hp: Math.max(100_000, state.worldBoss.currentHp),
        atk: Math.round(140 * (1 + (state.worldBoss.cycleId - 1) * 0.25)),
        shield: Math.round(state.worldBoss.maxHp * 0.02),
        isBoss: true,
      },
    ],
    rng,
    maxDurationSec: 30,
  });

  // Blend deterministic timeline damage with Hero Awakening World Boss passives
  let passiveBossMult = 0;
  heroIds.forEach((hid) => {
    passiveBossMult += getHeroAwakeningInfo(state, hid).bossDmgPct;
  });
  const totalDamage = Math.max(1, Math.round(battleReport.totalDamage * (1 + passiveBossMult / 100)));
  battleReport.totalDamage = totalDamage;
  return { damage: totalDamage, counter, formation, battleReport };
}

/** Controlled linear World Boss scaling (replaces runaway 1.45^cycle exponential curve) */
export function createInitialWorldBoss(cycleId = 1, scaleCp = 0): WorldBossState {
  const names = [
    { name: 'Tian Mo — Iblis Langit', title: 'Penguasa Gerhana Merah' },
    { name: 'Chi Yan — Naga Bara', title: 'Penjaga Tungku Abadi' },
    { name: 'Xue Wang — Raja Abyss', title: 'Pemakan Pedang Pusaka' },
  ];
  const pick = names[(cycleId - 1) % names.length];
  const cycleScale = 1 + Math.max(0, cycleId - 1) * 0.35;
  const maxHp = Math.max(5_000_000, Math.round(5_000_000 * cycleScale), Math.round(scaleCp * 80));
  const rivalScale = maxHp / 5_000_000;
  return {
    cycleId,
    name: pick.name,
    title: pick.title,
    maxHp,
    currentHp: Math.round(maxHp * 0.92),
    endsAt: Date.now() + 30 * 60 * 1000,
    attacksLeft: 3,
    maxAttacks: 3,
    playerDamage: 0,
    claimedCycle: false,
    rivalDamages: [
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: Math.round(185000 * rivalScale) },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: Math.round(124000 * rivalScale) },
      { name: 'Paviliun Giok', sect: 'Timur', damage: Math.round(82000 * rivalScale) },
      { name: 'Lembah Besi', sect: 'Barat', damage: Math.round(29000 * rivalScale) },
    ],
  };
}
