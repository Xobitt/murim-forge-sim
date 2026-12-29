import type {
  ArtifactId,
  BattleHeroSummary,
  BattleSimReport,
  BattleTimelineEvent,
  DamageType,
  EnemyAttackType,
  EnemyResistances,
  GameState,
  GemFormationCombatBonus,
  HeroComputedStats,
  QiElement,
  QiReactionId,
  SquadId,
  TargetPattern,
} from '../types';
import { HERO_MAP } from './constants';
import { ARTIFACT_MAP, getSquadArtifact } from './progression';
import { COMBAT_EFFECTIVE_CAPS, computeDefMitigation, getHeroDamagePath, getRoleCombatProfile } from './roleStats';
import { evaluateSquadSynergiesPure } from './squads';
import {
  QI_REACTIONS,
  QI_REACTION_COOLDOWN_SEC,
  SKILL_KIT_MAP,
  getHeroSkillLevels,
  getSkillEffectiveValues,
  resolveQiReaction,
} from './skills';

/** Deterministic Mulberry32 PRNG so identical seed + inputs produce 100% identical BattleSimReport */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BattleWaveUnitSpec {
  name: string;
  hp: number;
  atk: number;
  pDef?: number;
  mDef?: number;
  pDefBias?: number;
  mDefBias?: number;
  attackType?: EnemyAttackType;
  shield?: number;
  isBoss?: boolean;
}

export interface BattleWaveSpec {
  label: string;
  enemyName: string;
  hp: number;
  atk: number;
  pDef?: number;
  mDef?: number;
  pDefBias?: number;
  mDefBias?: number;
  attackType?: EnemyAttackType;
  shield?: number;
  isBoss?: boolean;
  /** Optional multi-unit wave roster (each unit tracks independent HP/P.DEF/M.DEF/Shield/debuffs) */
  units?: BattleWaveUnitSpec[];
}

export interface BattleSimInput {
  mode: 'dungeon' | 'abyss' | 'boss' | 'raid';
  title: string;
  state: GameState;
  heroIds: string[];
  /** Explicit front-line slot Hero IDs (slots 0 & 1) from 4-slot squad formation */
  frontHeroIds?: string[];
  heroStatsMap: Record<string, HeroComputedStats>;
  formationName: string;
  formationHpPct: number;
  formationAtkPct: number;
  formationCritDmgPct: number;
  formationDmgRedPct: number;
  formationAntiHealResistPct: number;
  formationDmgTakenPenaltyPct: number;
  matchupMult: number;
  enemyResistances: EnemyResistances;
  waves: BattleWaveSpec[];
  useQiPill?: boolean;
  unlimitedHp?: boolean;
  barHp?: number;
  teamBossDmgBonusPct?: number;
  abyssBonusPct?: number;
  seed?: number;
  rng?: () => number;
  maxDurationSec?: number;
}

interface SimHero {
  heroId: string;
  name: string;
  roleId: ReturnType<typeof getHeroRole>;
  damagePath: 'physical' | 'magic';
  qiElement: QiElement;
  stars: number;
  isFrontLine: boolean;
  stats: HeroComputedStats;
  formationCombat: GemFormationCombatBonus;
  skillLevels: [number, number, number];
  maxHp: number;
  hp: number;
  shield: number;
  qi: number;
  s2Cd: number;
  actionTimer: number;
  actionInterval: number;
  spdOverflowCritDmg: number;
  healHoldCount: number;
  hotRegenUntil: number;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
  damageMitigated: number;
  shieldProvided: number;
  ultimatesCast: number;
  reactionsTriggered: number;
}

interface SimEnemyUnit {
  idx: number;
  name: string;
  isBoss: boolean;
  attackType: EnemyAttackType;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  pDef: number;
  mDef: number;
  aura: QiElement | null;
  pDefShredUntil: number;
  pDefShredPct: number;
  mDefShredUntil: number;
  mDefShredPct: number;
  armorBreakUntil: number;
  armorBreakPct: number;
  controllerVulnUntil: number;
  reactionArmorShredUntil: number;
  skyMirrorShatterUntil: number;
  furnaceBurnUntil: number;
  weakenUntil: number;
  slowUntil: number;
  bindUntil: number;
  silenceUntil: number;
  burnUntil: number;
  burnTickDmg: number;
  burnSourceHeroId: string | null;
  attackTimer: number;
  attackCount: number;
}

function getHeroRole(heroId: string) {
  return HERO_MAP[heroId]?.roleId ?? 'fighter';
}

function getHeroPAtk(s: HeroComputedStats): number {
  return s.pAtk ?? s.atk;
}

function getHeroMAtk(s: HeroComputedStats): number {
  return s.mAtk ?? s.atk;
}

function getHeroPDef(s: HeroComputedStats): number {
  return s.pDef ?? s.def;
}

function getHeroMDef(s: HeroComputedStats): number {
  return s.mDef ?? s.def;
}

/**
 * Pure Deterministic Multi-Unit Physical vs. Qi Battle Timeline Engine (v3.5.10, 0.5s step, max 60s):
 * - Physical (P.ATK vs P.DEF) vs Magic/Qi (M.ATK vs M.DEF) + Rare Non-Gacha True DMG
 * - Real Multi-Unit Enemy Waves with independent HP/P.DEF/M.DEF/Shield/debuffs
 * - Single / Cleave (100% + 58%×2) / AoE (100% all alive enemies) targeting
 * - Stone Seal Formation combat procs (3× Ruby True DMG, 3× Sapphire AoE/Qi, 3× Onyx ST/Basic,
 *   3× Jade Phys Mit, 3× Amethyst Magic Mit & Heal, 3× Topaz CC, + 6 Hybrid tactical seals)
 * - 18-Hero Archetypes (Mo Yan ST Magic Nuker, Yue Ying AoE Assassin, Long Di True Crusher,
 *   Tie Shan Anti-Phys vs Zhen Wu Anti-Qi, Qing Yun Dual-Shredder, Hua Ling Qi Battery, Mei Zhu Silence)
 */
export function runBattleSimulation(input: BattleSimInput): BattleSimReport {
  const rng = input.rng ?? createSeededRng(input.seed ?? 1337);
  const matchedSquad = (input.state.squads ?? []).find((sq) =>
    input.heroIds.some((hid) => sq.heroIds.includes(hid)),
  );
  const inferredSquadId = (matchedSquad?.id ?? HERO_MAP[input.heroIds[0]]?.squadId ?? 1) as SquadId;
  const squadArtifact = getSquadArtifact(input.state, inferredSquadId);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;
  const qiPillMult = input.useQiPill ? 1.25 : 1.0;
  const abyssMult = input.mode === 'abyss' && input.abyssBonusPct ? 1 + input.abyssBonusPct / 100 : 1.0;
  const teamBossMult = input.mode === 'boss' && input.teamBossDmgBonusPct ? 1 + input.teamBossDmgBonusPct / 100 : 1.0;

  const squadSynergyCombat = evaluateSquadSynergiesPure(input.heroIds).combatBonus;

  const frontSliceCount = matchedSquad?.slots && matchedSquad.slots.length >= 6 ? 3 : 2;
  const explicitFront = input.frontHeroIds
    ? new Set(input.frontHeroIds)
    : matchedSquad?.slots && matchedSquad.slots.length >= 2 && matchedSquad.slots.some((id) => id && input.heroIds.includes(id))
      ? new Set(matchedSquad.slots.slice(0, frontSliceCount).filter((id): id is string => Boolean(id)))
      : null;

  const squad: SimHero[] = input.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(input.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const heroPath = getHeroDamagePath(id);
      const baseSt = input.heroStatsMap[id];
      const offMult = (1 + input.formationAtkPct / 100) * qiPillMult * abyssMult;
      // Preserve synthetic caller overrides (e.g. `{ ...heroSt, def: 100 }` or `{ ...heroSt, atk: 5000 }`) cleanly!
      const rawPAtk = getHeroPAtk(baseSt);
      const rawMAtk = getHeroMAtk(baseSt);
      const expectedPrimaryAtk = heroPath === 'magic' ? rawMAtk : rawPAtk;
      const atkOverrideRatio =
        expectedPrimaryAtk > 0 && Math.abs(baseSt.atk - expectedPrimaryAtk) > 2
          ? baseSt.atk / expectedPrimaryAtk
          : 1;
      const basePAtk = Math.round(rawPAtk * atkOverrideRatio);
      const baseMAtk = Math.round(rawMAtk * atkOverrideRatio);

      const rawPDef = getHeroPDef(baseSt);
      const rawMDef = getHeroMDef(baseSt);
      const expectedAvgDef = Math.round((rawPDef + rawMDef) / 2);
      const defOverrideRatio =
        expectedAvgDef > 0 && Math.abs(baseSt.def - expectedAvgDef) > 2
          ? baseSt.def / expectedAvgDef
          : 1;
      const basePDef = Math.max(1, Math.round(rawPDef * defOverrideRatio));
      const baseMDef = Math.max(1, Math.round(rawMDef * defOverrideRatio));

      const pAtk = Math.round(basePAtk * offMult);
      const mAtk = Math.round(baseMAtk * offMult);
      const stats: HeroComputedStats = {
        ...baseSt,
        damagePath: heroPath,
        pAtk,
        mAtk,
        atk: heroPath === 'magic' ? mAtk : pAtk,
        pDef: basePDef,
        mDef: baseMDef,
        def: Math.round((basePDef + baseMDef) / 2),
        hp: Math.round(baseSt.hp * (1 + input.formationHpPct / 100) * qiPillMult * abyssMult),
        crit: Math.max(0, baseSt.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, baseSt.critDmg + input.formationCritDmgPct),
        dmgRed: Math.max(0, baseSt.dmgRed + input.formationDmgRedPct + (input.useQiPill ? 8 : 0)),
        eva: Math.max(0, baseSt.eva),
        lifesteal: Math.max(0, baseSt.lifesteal),
        armorPen: Math.max(0, baseSt.armorPen),
        acc: Math.max(100, baseSt.acc),
      };
      const maxHp = Math.max(200, stats.hp * 2);
      const startShield =
        squadSynergyCombat.startShieldPct > 0
          ? Math.round(maxHp * (squadSynergyCombat.startShieldPct / 100))
          : 0;
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      const spdOverflowCritDmg = stats.spd > 477 ? Math.min(25, Math.round((stats.spd - 477) * 0.08)) : 0;
      const isFrontLine = explicitFront
        ? explicitFront.has(id)
        : hero.roleId === 'tank' || hero.roleId === 'fighter';
      const mergedFormationCombat: GemFormationCombatBonus = {
        ...(baseSt.gemFormationCombat ?? {}),
        executeDmgPct: (baseSt.gemFormationCombat?.executeDmgPct ?? 0) + squadSynergyCombat.executeDmgPct,
        debuffedTargetDmgPct:
          (baseSt.gemFormationCombat?.debuffedTargetDmgPct ?? 0) + squadSynergyCombat.debuffedTargetDmgPct,
      };
      return {
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        damagePath: heroPath,
        qiElement: hero.qiElement,
        stars: Math.max(1, input.state.heroAwakening?.[id]?.stars ?? 1),
        isFrontLine,
        stats,
        formationCombat: mergedFormationCombat,
        skillLevels: getHeroSkillLevels(input.state, id),
        maxHp,
        hp: maxHp,
        shield: startShield,
        qi: 20,
        s2Cd: 0.5,
        actionTimer: 0.5,
        actionInterval,
        spdOverflowCritDmg,
        healHoldCount: 0,
        hotRegenUntil: -1,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        damageMitigated: 0,
        shieldProvided: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
      };
    });

  const avgSquadPrimaryAtk = Math.max(
    120,
    squad.reduce((sum, h) => sum + Math.max(h.stats.pAtk, h.stats.mAtk), 0) / Math.max(1, squad.length),
  );
  // Reference enemy DEF baseline so bias 1.0 gives ~38% mitigation, bias 4.0 gives ~70%+, bias 0.2 gives ~10%
  const defaultDefUnit = Math.max(140, Math.round(avgSquadPrimaryAtk * 0.52));

  const timeline: BattleTimelineEvent[] = [];
  const reactionBreakdown: Partial<Record<QiReactionId, number>> = {};
  let totalReactions = 0;
  let artifactTriggers = 0;
  let artifactTotalDamage = 0;
  let thunderWindowCountedUntil = -1;

  let waveIdx = 0;
  const activeWaves: BattleWaveSpec[] =
    input.waves.length > 0
      ? input.waves
      : [{ label: 'Boss', enemyName: input.title, hp: 50000, atk: 120, isBoss: true }];

  const isUnlimited = Boolean(input.unlimitedHp);
  const barHp = Math.max(10_000, Math.round(input.barHp ?? activeWaves[0].hp));
  let cumulativeUnlimitedDmg = 0;
  let barsBroken = 0;
  let maxEnragePhase = 0;
  let reactionCd = 0;
  let burstWindowUntil = -1;
  let burstWindowBonusPct = 0;

  let tauntHeroId: string | null = null;
  let tauntUntil = -1;
  let teamAtkBuffUntil = -1;
  let teamAtkBuffPct = 22;
  let teamCritBuffUntil = -1;
  let teamCritBuffPct = 25;
  let teamCritChanceBuffUntil = -1;
  let supportDmgBuffUntil = -1;
  let jadeBellAtkUntil = -1;
  let asuraEmpowerUntil = -1;
  let teamDebuffActiveUntil = -1;

  const spawnWaveUnits = (wave: BattleWaveSpec): SimEnemyUnit[] => {
    if (isUnlimited || !wave.units || wave.units.length === 0) {
      const pBias = wave.pDefBias ?? 1.0;
      const mBias = wave.mDefBias ?? 1.0;
      const hp = isUnlimited ? barHp : Math.max(100, Math.round(wave.hp));
      return [
        {
          idx: 0,
          name: wave.enemyName,
          isBoss: Boolean(wave.isBoss),
          attackType: wave.attackType ?? 'hybrid',
          maxHp: hp,
          hp,
          shield: wave.shield ?? 0,
          atk: Math.max(1, Math.round(wave.atk)),
          pDef: wave.pDef !== undefined ? Math.max(0, Math.round(wave.pDef)) : Math.round(defaultDefUnit * pBias),
          mDef: wave.mDef !== undefined ? Math.max(0, Math.round(wave.mDef)) : Math.round(defaultDefUnit * mBias),
          aura: null,
          pDefShredUntil: -1,
          pDefShredPct: 0,
          mDefShredUntil: -1,
          mDefShredPct: 0,
          armorBreakUntil: -1,
          armorBreakPct: 30,
          controllerVulnUntil: -1,
          reactionArmorShredUntil: -1,
          skyMirrorShatterUntil: -1,
          furnaceBurnUntil: -1,
          weakenUntil: -1,
          slowUntil: -1,
          bindUntil: -1,
          silenceUntil: -1,
          burnUntil: -1,
          burnTickDmg: 0,
          burnSourceHeroId: null,
          attackTimer: 1.5,
          attackCount: 0,
        },
      ];
    }

    return wave.units.map((u, idx) => {
      const pBias = u.pDefBias ?? wave.pDefBias ?? 1.0;
      const mBias = u.mDefBias ?? wave.mDefBias ?? 1.0;
      const hp = Math.max(100, Math.round(u.hp));
      return {
        idx,
        name: u.name,
        isBoss: Boolean(u.isBoss),
        attackType: u.attackType ?? wave.attackType ?? 'hybrid',
        maxHp: hp,
        hp,
        shield: u.shield ?? 0,
        atk: Math.max(1, Math.round(u.atk)),
        pDef: u.pDef !== undefined ? Math.max(0, Math.round(u.pDef)) : Math.round(defaultDefUnit * pBias),
        mDef: u.mDef !== undefined ? Math.max(0, Math.round(u.mDef)) : Math.round(defaultDefUnit * mBias),
        aura: null,
        pDefShredUntil: -1,
        pDefShredPct: 0,
        mDefShredUntil: -1,
        mDefShredPct: 0,
        armorBreakUntil: -1,
        armorBreakPct: 30,
        controllerVulnUntil: -1,
        reactionArmorShredUntil: -1,
        skyMirrorShatterUntil: -1,
        furnaceBurnUntil: -1,
        weakenUntil: -1,
        slowUntil: -1,
        bindUntil: -1,
        silenceUntil: -1,
        burnUntil: -1,
        burnTickDmg: 0,
        burnSourceHeroId: null,
        attackTimer: 2.0 + idx * 0.5, // Staggered multi-enemy cadence prevents synchronized instant wipe!
        attackCount: 0,
      };
    });
  };

  let waveUnits: SimEnemyUnit[] = spawnWaveUnits(activeWaves[0]);

  const applySupportHeal = (healer: SimHero, target: SimHero, rawHeal: number, cleanse = false, enemyAntiHeal = 0) => {
    const profile = getRoleCombatProfile(healer.roleId);
    const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
    const effAntiHeal = Math.max(
      0,
      Math.round(enemyAntiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100)),
    );
    const sealHealBoost = (healer.formationCombat.healShieldPct ?? 0) / 100;
    const healMult = Math.max(
      0.15,
      1 +
        (healer.stats.healingPowerPct ?? 0) / 100 +
        sealHealBoost +
        (target.stats.healingReceivedPct ?? 0) / 100 -
        effAntiHeal / 100,
    );
    const total = Math.max(1, Math.round(rawHeal * healMult));
    const missing = Math.max(0, target.maxHp - target.hp);
    const directHeal = Math.min(missing, total);
    target.hp += directHeal;
    let effectiveRecord = directHeal;

    const overflow = Math.max(0, total - directHeal);
    if (cleanse && overflow > 0 && profile.overhealShieldCapPct > 0) {
      const maxAdded = Math.round(target.maxHp * (profile.overhealShieldCapPct / 100));
      const combinedCap = Math.round(target.maxHp * 0.42);
      const addedShield = Math.max(0, Math.min(overflow, maxAdded, combinedCap - target.shield));
      if (addedShield > 0) {
        target.shield += addedShield;
        effectiveRecord += addedShield;
        healer.shieldProvided += addedShield;
      }
    }
    if (cleanse) {
      teamDebuffActiveUntil = -1;
    }
    // Segel Tabib Abadi: extra Qi to healed ally!
    const qiFromSeal = healer.formationCombat.healAllyQiBonus ?? 0;
    if (qiFromSeal > 0 && target.hp > 0) {
      target.qi = Math.min(100, target.qi + qiFromSeal);
    }
    healer.totalHeal += effectiveRecord;
  };

  timeline.push({
    timeSec: 0,
    kind: 'wave',
    actorName: activeWaves[0].enemyName,
    text: `${activeWaves[0].label}: ${activeWaves[0].enemyName}${waveUnits.length > 1 ? ` (${waveUnits.length} musuh)` : ''} menghadang regu [${input.formationName}]!`,
  });

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 56) timeline.push(ev);
  };

  let victory = false;
  let endTime = maxTime;

  const advanceWaveIfCleared = (atTime: number) => {
    if (isUnlimited || victory) return;
    if (waveUnits.some((u) => u.hp > 0)) return;
    if (input.mode === 'boss' || waveIdx + 1 >= activeWaves.length) {
      victory = true;
      endTime = atTime;
    } else {
      waveIdx += 1;
      const nextW = activeWaves[waveIdx];
      waveUnits = spawnWaveUnits(nextW);
      pushEvent({
        timeSec: atTime,
        kind: 'wave',
        actorName: nextW.enemyName,
        text: `${nextW.label}: ${nextW.enemyName}${waveUnits.length > 1 ? ` (${waveUnits.length} musuh)` : ''} memasuki arena!`,
      });
    }
  };

  const applyDamageToUnit = (unit: SimEnemyUnit, dmg: number, atTime: number) => {
    if (!isUnlimited && (victory || unit.hp <= 0)) return;
    let rem = Math.max(1, Math.round(dmg));
    if (unit.shield > 0) {
      const abs = Math.min(unit.shield, rem);
      unit.shield -= abs;
      rem -= abs;
    }
    if (isUnlimited) {
      cumulativeUnlimitedDmg += rem;
      const newBars = Math.floor(cumulativeUnlimitedDmg / barHp);
      if (newBars > barsBroken) {
        barsBroken = newBars;
        maxEnragePhase = barsBroken;
        if (barsBroken <= 10 || barsBroken % 5 === 0) {
          pushEvent({
            timeSec: atTime,
            kind: 'wave',
            actorName: unit.name,
            text: `Bar Pecah #${barsBroken}! ${unit.name} memasuki Fase Murka ×${maxEnragePhase} (+${maxEnragePhase * 15}% ATK, +${maxEnragePhase * 8}% Counter-Stat)!`,
          });
        }
      }
      unit.hp = barHp - (cumulativeUnlimitedDmg % barHp);
      if (unit.hp <= 0) unit.hp = barHp;
    } else {
      unit.hp = Math.max(0, unit.hp - rem);
    }
  };

  const pickTargetsForPattern = (pattern: TargetPattern): { unit: SimEnemyUnit; mult: number }[] => {
    const alive = waveUnits.filter((u) => isUnlimited || u.hp > 0);
    if (alive.length === 0) return [];
    const primary = alive.find((u) => u.isBoss) ?? alive[0];
    if (pattern === 'aoe') {
      return alive.map((u) => ({ unit: u, mult: 1.0 }));
    }
    if (pattern === 'cleave') {
      const others = alive.filter((u) => u !== primary).slice(0, 2);
      return [{ unit: primary, mult: 1.0 }, ...others.map((u) => ({ unit: u, mult: 0.58 }))];
    }
    return [{ unit: primary, mult: 1.0 }];
  };

  for (let t = dt; t <= maxTime + 1e-6; t = Math.round((t + dt) * 10) / 10) {
    const aliveHeroes = squad.filter((h) => h.hp > 0);
    if (aliveHeroes.length === 0) {
      victory = false;
      endTime = t;
      break;
    }

    const aliveUnits = waveUnits.filter((u) => isUnlimited || u.hp > 0);
    if (aliveUnits.length === 0) {
      advanceWaveIfCleared(t);
      if (victory) break;
      continue;
    }

    reactionCd = Math.max(0, reactionCd - dt);

    const cappedEnrage = Math.min(30, maxEnragePhase);
    const enrageCounterMult = isUnlimited ? 1 + cappedEnrage * 0.08 : 1;
    const activeRes: EnemyResistances = isUnlimited
      ? {
          critRes: Math.round(input.enemyResistances.critRes * enrageCounterMult + cappedEnrage * 3),
          antiHeal: Math.round(input.enemyResistances.antiHeal * enrageCounterMult + cappedEnrage * 2),
          dmgRed: Math.round(input.enemyResistances.dmgRed * enrageCounterMult + cappedEnrage * 2),
          eva: Math.round(input.enemyResistances.eva * enrageCounterMult + cappedEnrage * 2),
          armorPen: Math.round((input.enemyResistances.armorPen ?? 0) * enrageCounterMult + cappedEnrage * 2),
          acc: Math.round((input.enemyResistances.acc ?? 0) * enrageCounterMult + cappedEnrage * 1.5),
        }
      : input.enemyResistances;

    // Every 1.0s: Passive HP Regen + Hua Ling HoT Regen + Burn DoT per enemy unit!
    if (Math.abs((t * 10) % 10) < 0.01) {
      const asuraCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
      const effAntiHealSec = Math.max(
        0,
        Math.round(activeRes.antiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraCut) / 100)),
      );
      aliveHeroes.forEach((h) => {
        const hotBonus = h.hotRegenUntil >= t ? 2.2 : 0;
        const rawRegen = (h.stats.hpRegenPct ?? 0) + hotBonus;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct + (hotBonus > 0 ? 2.2 : 0), Math.max(0, rawRegen - effAntiHealSec * 0.04));
        if (effRegen <= 0) return;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });

      for (const unit of waveUnits) {
        if ((!isUnlimited && unit.hp <= 0) || unit.burnUntil < t || unit.burnTickDmg <= 0) continue;
        const dot = Math.max(1, Math.round(unit.burnTickDmg));
        applyDamageToUnit(unit, dot, t);
        const burnCredit = squad.find((h) => h.heroId === unit.burnSourceHeroId) ?? aliveHeroes[0];
        if (burnCredit) burnCredit.totalDamage += dot;
      }
      advanceWaveIfCleared(t);
    }
    if (victory) break;

    // Active Squad Artifact Battle Effects (v3.5.10 multi-unit AoE aware!)
    if (squadArtifact && !victory && waveUnits.some((u) => isUnlimited || u.hp > 0)) {
      const artId = squadArtifact.def.id;
      const artLv = squadArtifact.level;
      const liveNow = waveUnits.filter((u) => isUnlimited || u.hp > 0);
      if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
        const teamTotalAtk = aliveHeroes.reduce((s, h) => s + Math.max(h.stats.pAtk, h.stats.mAtk), 0);
        const avgCritMult =
          aliveHeroes.reduce((s, h) => {
            const c = Math.min(100, Math.max(0, h.stats.crit - activeRes.critRes)) / 100;
            return s + (1 + c * Math.max(0.5, (h.stats.critDmg - 100) / 100));
          }, 0) / aliveHeroes.length;
        const hasBoss = liveNow.some((u) => u.isBoss);
        const avgBossPct = hasBoss
          ? aliveHeroes.reduce((s, h) => s + h.stats.bossDmg, 0) / aliveHeroes.length
          : 0;
        const avgFinalMult =
          (aliveHeroes.reduce((s, h) => s + (1 + (h.stats.finalDmgPct ?? 0) / 100), 0) / aliveHeroes.length) *
          input.matchupMult *
          teamBossMult;
        const perUnitDmg = Math.max(
          1,
          Math.round(teamTotalAtk * (1.85 + artLv * 0.28) * avgCritMult * (1 + avgBossPct / 100) * avgFinalMult),
        );
        let sumFire = 0;
        liveNow.forEach((u) => {
          u.furnaceBurnUntil = Math.max(u.furnaceBurnUntil, t + 5);
          applyDamageToUnit(u, perUnitDmg, t);
          sumFire += perUnitDmg;
        });
        const topAtkHero = [...aliveHeroes].sort((a, b) => Math.max(b.stats.pAtk, b.stats.mAtk) - Math.max(a.stats.pAtk, a.stats.mAtk))[0];
        if (topAtkHero) topAtkHero.totalDamage += sumFire;
        else artifactTotalDamage += sumFire;
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          damage: sumFire,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menyemburkan api AoE (${sumFire.toLocaleString('id-ID')} DMG + Bakar 5d)!`,
        });
        advanceWaveIfCleared(t);
      } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
        jadeBellAtkUntil = Math.max(jadeBellAtkUntil, t + 6);
        aliveHeroes.forEach((ally) => {
          ally.qi = Math.min(100, ally.qi + 15);
          const cap = Math.round(ally.maxHp * 0.5);
          const addSh = Math.round(ally.maxHp * (0.14 + artLv * 0.015));
          ally.shield = Math.min(cap, Math.max(ally.shield, addSh));
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} membangkitkan Perisai Tim, +15 Qi & +10% P/M.ATK (6d)!`,
        });
      } else if (artId === 'sky_mirror' && t > 0 && Math.abs((t - 5) % 15) < 0.01) {
        liveNow.forEach((u) => {
          u.skyMirrorShatterUntil = Math.max(u.skyMirrorShatterUntil, t + 8);
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} memicu Retak Cermin (-18% Zirah/DEF & +12% Final DMG, 8d)!`,
        });
      } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
        asuraEmpowerUntil = Math.max(asuraEmpowerUntil, t + 6);
        aliveHeroes.forEach((ally) => {
          const healRecvMult = 1 + (ally.stats.healingReceivedPct ?? 0) / 100;
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.11 + artLv * 0.013) * healRecvMult));
          ally.totalHeal += ally.hp - before;
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menekan Anti-Heal, memulihkan regu & +10% Final DMG (6d)!`,
        });
      }
    }
    if (victory) break;

    // Heroes act on their SPD cadence
    for (const hero of aliveHeroes) {
      hero.s2Cd = Math.max(0, hero.s2Cd - dt);
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      if (victory) break;
      const curAliveUnits = waveUnits.filter((u) => isUnlimited || u.hp > 0);
      if (curAliveUnits.length === 0) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) {
        const isHealUlt = kit.skills[2].effect === 'team_heal';
        const minHpRatio = Math.min(...aliveHeroes.map((h) => h.hp / h.maxHp));
        if (isHealUlt && minHpRatio > 0.88 && hero.healHoldCount < 2) {
          hero.healHoldCount += 1;
          slotIdx = hero.s2Cd <= 0 ? 1 : 0;
        } else {
          slotIdx = 2;
          hero.healHoldCount = 0;
        }
      } else if (hero.s2Cd <= 0) {
        slotIdx = 1;
      }

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      const eff =
        slotIdx === 1 && hero.stars >= 3
          ? {
              multPct: Math.round(baseEff.multPct * 1.15),
              cooldownSec: Math.max(2, baseEff.cooldownSec - 1),
              effectValue: Math.round(baseEff.effectValue * 1.25),
            }
          : slotIdx === 2 && hero.stars >= 5
            ? {
                multPct: Math.round(baseEff.multPct * 1.25),
                cooldownSec: baseEff.cooldownSec,
                effectValue: Math.round(baseEff.effectValue * 1.25),
              }
            : baseEff;

      if (slotIdx === 2) {
        hero.qi = 0;
        hero.ultimatesCast += 1;
      } else {
        if (slotIdx === 1) hero.s2Cd = eff.cooldownSec;
        const qiGainBonus = Math.min(120, Math.max(0, hero.stats.qiGainPct ?? 0)) / 100;
        const qiGain = Math.round(skill.qiGain * (1 + qiGainBonus));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);
      const damageType: DamageType = skill.damageType === 'true' ? 'true' : hero.damagePath;
      const targetPattern: TargetPattern =
        skill.targetPattern ?? (skill.effect === 'aoe_sweep' ? 'aoe' : 'single');
      const targets = pickTargetsForPattern(targetPattern);
      if (targets.length === 0) break;

      // Tank Taunt
      if (hero.roleId === 'tank' && hero.isFrontLine && (slotIdx === 1 || (hero.heroId === 'zhen_wu' && slotIdx === 0))) {
        tauntHeroId = hero.heroId;
        tauntUntil = Math.max(tauntUntil, t + 4.5);
      }

      // Team Utility Effects (Support / Tank / Buffs / Hua Ling Qi Battery & HoT)
      if (skill.effect === 'team_heal') {
        aliveHeroes.forEach((ally) => {
          const healBase = Math.round(
            (ally.maxHp * 0.65 + hero.maxHp * 0.35) * (eff.effectValue / 100) + (hero.stats.spi ?? 0) * 3.0,
          );
          applySupportHeal(hero, ally, healBase, true, activeRes.antiHeal);
          if (hero.heroId === 'hua_ling' && slotIdx === 2) {
            ally.hotRegenUntil = Math.max(ally.hotRegenUntil, t + 5);
          }
        });
        if (skill.qiBattery && skill.qiBattery > 0) {
          aliveHeroes.forEach((ally) => {
            if (ally.heroId !== hero.heroId) {
              ally.qi = Math.min(100, ally.qi + skill.qiBattery!);
            }
          });
        }
        if (roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
        if (hero.heroId === 'bing_xin' && slotIdx === 2) {
          teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
          teamCritBuffPct = Math.max(teamCritBuffPct, 32);
        }
      } else if (skill.effect === 'team_shield') {
        const vitShieldBonus = hero.roleId === 'tank' ? (hero.stats.vit ?? 0) * 3.5 : 0;
        const sealShieldBoost = 1 + (hero.formationCombat.healShieldPct ?? 0) / 100;
        const shieldBase = Math.round(
          (hero.maxHp * (eff.effectValue / 100) + vitShieldBonus + (hero.stats.spi ?? 0) * 2.5) *
            (1 + (hero.stats.healingPowerPct ?? 0) / 100) *
            sealShieldBoost,
        );
        const capPct = hero.roleId === 'support' ? 0.24 : hero.roleId === 'tank' ? 0.3 : 0.2;
        const combinedCapPct = 0.42;
        aliveHeroes.forEach((ally) => {
          const allyRecvMult =
            hero.roleId === 'support' ? 1 + (ally.stats.healingReceivedPct ?? 0) * 0.65 / 100 : 1.0;
          const ownCap = Math.round(ally.maxHp * capPct * (hero.roleId === 'support' ? Math.min(1.35, allyRecvMult) : 1));
          const combinedCap = Math.round(ally.maxHp * combinedCapPct);
          const before = ally.shield;
          const targetShield = Math.min(
            combinedCap,
            Math.max(before, Math.min(ownCap, Math.round(shieldBase * allyRecvMult))),
          );
          ally.shield = targetShield;
          const granted = Math.max(0, ally.shield - before);
          hero.shieldProvided += granted;
          if (hero.roleId === 'support') {
            hero.totalHeal += granted;
          }
        });
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'atk_buff') {
        teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 6);
        teamAtkBuffPct = Math.max(teamAtkBuffPct, Math.min(45, eff.effectValue || 22));
        if (hero.heroId === 'bing_xin') {
          teamCritChanceBuffUntil = Math.max(teamCritChanceBuffUntil, t + 6);
        }
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'crit_buff') {
        teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
        teamCritBuffPct = Math.max(teamCritBuffPct, Math.min(50, eff.effectValue || 25));
      } else if (skill.effect === 'burst_window') {
        burstWindowUntil = Math.max(burstWindowUntil, t + 5);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, Math.min(40, eff.effectValue || 20));
      }

      // Support S1 Basic Attack channels Qi Mend to most injured ally
      if (hero.roleId === 'support' && slotIdx === 0) {
        const lowest = [...aliveHeroes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (lowest) {
          const mendBase = Math.round(lowest.maxHp * 0.032 + hero.maxHp * 0.02 + (hero.stats.spi ?? 0) * 1.4);
          applySupportHeal(hero, lowest, mendBase, false, activeRes.antiHeal);
        }
      }

      // Base offensive stat strictly routed by DamageType & explicit skill.scalingStat (P.ATK / M.ATK / P.DEF / M.DEF / P.DEF+M.DEF / SPI)
      const heroPrimaryOffStat = damageType === 'magic' ? hero.stats.mAtk : hero.stats.pAtk;
      const baseStatVal =
        skill.scalingStat === 'def'
          ? (hero.heroId === 'zhen_wu' ? hero.stats.mDef : hero.heroId === 'tie_shan' ? hero.stats.pDef : hero.stats.def) * 1.15 +
            heroPrimaryOffStat * 0.4
          : skill.scalingStat === 'spi'
            ? (hero.stats.spi ?? 0) * 1.2 + hero.stats.mAtk * 0.45 + hero.stats.hp * 0.14
            : skill.scalingStat === 'hp'
              ? hero.stats.hp * 0.28 + hero.stats.mAtk * 0.45
              : heroPrimaryOffStat;

      const sealSkillBonus = slotIdx >= 1 ? (hero.formationCombat.skillUltDmgPct ?? 0) : 0;
      const skillDmgBonus = slotIdx >= 1 ? 1 + ((hero.stats.skillDmgPct ?? 0) + sealSkillBonus) / 100 : 1.0;
      const basicSingleSealBonus =
        (targetPattern === 'single' || slotIdx === 0) ? (hero.formationCombat.singleAndBasicPct ?? 0) : 0;
      const aoeSealBonus = targetPattern === 'aoe' ? (hero.formationCombat.aoeAndReactionPct ?? 0) : 0;

      const skillBucketBase = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;
      const atkBuffPct =
        (teamAtkBuffUntil >= t ? teamAtkBuffPct : 0) +
        (supportDmgBuffUntil >= t ? 25 : 0) +
        (jadeBellAtkUntil >= t ? 10 : 0);
      const berserkPct = hero.heroId === 'lei_gang' && hero.hp / hero.maxHp < 0.6 ? 25 : 0;

      const ccAmpPct = hero.formationCombat.ccDebuffAmpPct ?? 0;
      const suYanReactAmp = hero.heroId === 'su_yan' ? 1.2 : 1.0;

      let totalHitDmgThisAction = 0;
      let triggeredReactionThisAction: QiReactionId | null = null;
      let boundNameThisAction: string | null = null;
      let boundDurThisAction = 0;

      // Apply skill hit & debuffs across every targeted unit in the wave!
      for (const { unit, mult: targetPatternMult } of targets) {
        if (!isUnlimited && unit.hp <= 0) continue;

        // Per-unit debuffs (Dual Shred, Armor Break, Silence, Slow, Bind, Anti-Heal)
        const shredDur = 7 + ((hero.stats.effectAccPct ?? 0) >= 35 ? 2 : 0) + (ccAmpPct >= 6 ? 1 : 0);
        if (skill.dualShred) {
          const shredVal = Math.min(55, eff.effectValue || 38);
          unit.pDefShredUntil = Math.max(unit.pDefShredUntil, t + shredDur);
          unit.pDefShredPct = Math.max(unit.pDefShredPct, shredVal);
          unit.mDefShredUntil = Math.max(unit.mDefShredUntil, t + shredDur);
          unit.mDefShredPct = Math.max(unit.mDefShredPct, shredVal);
          unit.armorBreakUntil = Math.max(unit.armorBreakUntil, t + shredDur);
          unit.armorBreakPct = Math.max(unit.armorBreakPct, shredVal);
          if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + shredDur);
        } else if (skill.effect === 'armor_break') {
          const shredVal = Math.min(55, eff.effectValue || 32);
          unit.armorBreakUntil = Math.max(unit.armorBreakUntil, t + shredDur);
          unit.armorBreakPct = Math.max(unit.armorBreakPct, shredVal);
          if (damageType === 'magic') {
            unit.mDefShredUntil = Math.max(unit.mDefShredUntil, t + shredDur);
            unit.mDefShredPct = Math.max(unit.mDefShredPct, shredVal);
          } else {
            unit.pDefShredUntil = Math.max(unit.pDefShredUntil, t + shredDur);
            unit.pDefShredPct = Math.max(unit.pDefShredPct, shredVal);
          }
          if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + shredDur);
          if (hero.heroId === 'mei_zhu') {
            unit.slowUntil = Math.max(unit.slowUntil, t + 6);
          }
        } else if (skill.effect === 'anti_heal') {
          unit.weakenUntil = Math.max(unit.weakenUntil, t + 6);
          if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + 7);
        } else if (skill.effect === 'burst_window' && hero.roleId === 'controller') {
          unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + 7);
        } else if (skill.effect === 'bind') {
          const effAcc = (hero.stats.effectAccPct ?? 0) + ccAmpPct * 2;
          const bossControlRes = unit.isBoss ? Math.min(45, Math.round(activeRes.critRes * 0.75)) : 0;
          const bindChance = Math.max(40, Math.min(100, 62 + effAcc - bossControlRes));
          if (rng() * 100 <= bindChance) {
            const scaledBase = Math.max(1.5, Math.min(3.5, (eff.effectValue || skill.effectValue || 2) * 0.85));
            const bindDur = scaledBase + (effAcc >= 65 ? 1.0 : effAcc >= 30 ? 0.5 : 0);
            unit.bindUntil = Math.max(unit.bindUntil, t + bindDur);
            unit.armorBreakUntil = Math.max(unit.armorBreakUntil, t + 7);
            if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + 7);
            unit.attackTimer = Math.max(unit.attackTimer, 1.5);
            burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
            burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
            if (!boundNameThisAction) {
              boundNameThisAction = unit.name;
              boundDurThisAction = bindDur;
            }
          }
        }

        // Mei Zhu Silence disrupts Boss AoE Shockwaves!
        if (skill.silenceSec && skill.silenceSec > 0) {
          unit.silenceUntil = Math.max(unit.silenceUntil, t + skill.silenceSec);
          unit.slowUntil = Math.max(unit.slowUntil, t + skill.silenceSec + 2);
          unit.attackTimer = Math.max(unit.attackTimer, 1.5);
        }

        // Long Di S2 also grants team ATK buff
        if (hero.heroId === 'long_di' && slotIdx === 1) {
          teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 6);
          teamAtkBuffPct = Math.max(teamAtkBuffPct, 24);
        }

        // Qi Element & Reaction (2.5s global cooldown, triggers on primary or first eligible unit)
        let reactionMult = 1.0;
        let reactionPulseCoef = 0;
        let triggeredReaction: QiReactionId | null = null;
        if (skill.appliesQi) {
          const react = reactionCd <= 0 ? resolveQiReaction(unit.aura, hero.qiElement) : null;
          if (react) {
            triggeredReaction = react;
            triggeredReactionThisAction = react;
            unit.aura = null;
            reactionCd = QI_REACTION_COOLDOWN_SEC;
            hero.reactionsTriggered += 1;
            totalReactions += 1;
            reactionBreakdown[react] = (reactionBreakdown[react] ?? 0) + 1;
            const rDef = QI_REACTIONS[react];
            const sealReactMult =
              1 + ((hero.formationCombat.aoeAndReactionPct ?? 0) + squadSynergyCombat.reactionDmgPct) / 100;
            reactionMult = rDef.damageMult * roleProfile.reactionBonusMult * suYanReactAmp * sealReactMult;

            if (react === 'uap_meleleh') {
              unit.shield = 0;
              reactionPulseCoef = 2.2;
            } else if (react === 'pecah_zirah') {
              unit.reactionArmorShredUntil = Math.max(unit.reactionArmorShredUntil, t + 8);
              reactionPulseCoef = 1.6;
            } else if (react === 'guntur_murka') {
              unit.bindUntil = Math.max(unit.bindUntil, t + 2);
              burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
              burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
              reactionPulseCoef = 1.8;
            } else if (react === 'api_neraka') {
              unit.burnUntil = Math.max(unit.burnUntil, t + 6);
              unit.weakenUntil = Math.max(unit.weakenUntil, t + 6);
              unit.burnSourceHeroId = hero.heroId;
              reactionPulseCoef = 1.5;
            } else if (react === 'resonansi_giok') {
              reactionPulseCoef = 1.4;
              aliveHeroes.forEach((ally) => {
                ally.qi = Math.min(100, ally.qi + 20);
                const cap = Math.round(ally.maxHp * 0.5);
                const addSh = Math.round(ally.maxHp * 0.14);
                const before = ally.shield;
                ally.shield = Math.min(cap, before + Math.round(addSh * 0.75));
                hero.shieldProvided += Math.max(0, ally.shield - before);
              });
            }
          } else {
            unit.aura = hero.qiElement;
          }
        }

        // Su Yan S2/S3 AoE Burn DoT!
        if (hero.heroId === 'su_yan' && slotIdx >= 1) {
          unit.burnUntil = Math.max(unit.burnUntil, t + 5);
          unit.burnSourceHeroId = hero.heroId;
          unit.burnTickDmg = Math.max(unit.burnTickDmg, Math.round(hero.stats.mAtk * 0.95));
        }

        const bossPct = unit.isBoss ? hero.stats.bossDmg : 0;
        const unitHpRatio = unit.hp / Math.max(1, unit.maxHp);
        const roleExecPct =
          roleProfile.executeThreshold > 0 && unitHpRatio <= roleProfile.executeThreshold
            ? roleProfile.executeBonusPct
            : 0;
        const skillExecPct =
          skill.effect === 'execute' && unitHpRatio <= 0.45 ? (eff.effectValue || 30) : 0;
        const sealExecPct = unitHpRatio <= 0.4 ? (hero.formationCombat.executeDmgPct ?? 0) : 0;

        if (hero.heroId === 'lin_ying' && slotIdx === 2 && unitHpRatio <= 0.4) {
          hero.qi = Math.min(100, hero.qi + 35);
          hero.s2Cd = 0;
        }
        const aoeBonusPct = skill.effect === 'aoe_sweep' && !unit.isBoss ? (eff.effectValue || 25) : 0;
        const isUnitDebuffed =
          unit.armorBreakUntil >= t ||
          unit.pDefShredUntil >= t ||
          unit.mDefShredUntil >= t ||
          unit.bindUntil >= t ||
          unit.silenceUntil >= t ||
          unit.burnUntil >= t ||
          unit.weakenUntil >= t;
        const sealDebuffBonusPct = isUnitDebuffed ? (hero.formationCombat.debuffedTargetDmgPct ?? 0) : 0;

        const dmgPctBucket =
          1 +
          (atkBuffPct +
            bossPct +
            roleExecPct +
            skillExecPct +
            sealExecPct +
            aoeBonusPct +
            berserkPct +
            basicSingleSealBonus +
            aoeSealBonus +
            sealDebuffBonusPct) /
            100;

        // Bucket 3: Crit vs Enemy Anti-Crit
        const rawCritNow = hero.stats.crit + (teamCritChanceBuffUntil >= t ? 12 : 0);
        const netCrit = Math.max(0, rawCritNow - activeRes.critRes);
        const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
        const isCrit = rng() * 100 < critChance;
        const assassinOverflowCritDmg =
          hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
            ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
            : 0;
        const effCritDmg = Math.max(
          COMBAT_EFFECTIVE_CAPS.critDmgMin,
          hero.stats.critDmg +
            (teamCritBuffUntil >= t ? teamCritBuffPct : 0) +
            assassinOverflowCritDmg +
            hero.spdOverflowCritDmg,
        );
        const critBucket = isCrit ? effCritDmg / 100 : 1.0;

        // Bucket 4: Accuracy vs Evasion
        const hitChance = Math.max(30, Math.min(100, hero.stats.acc - activeRes.eva));
        const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

        // Bucket 5: PATH-AWARE P.DEF vs M.DEF Mitigation + Penetrasi + Shred!
        let brokenEnemyRed = activeRes.dmgRed;
        if (unit.armorBreakUntil >= t) {
          brokenEnemyRed = Math.max(0, Math.round(brokenEnemyRed * (1 - unit.armorBreakPct / 100) - 8));
        }
        if (unit.reactionArmorShredUntil >= t) {
          brokenEnemyRed = Math.max(0, brokenEnemyRed - 18);
        }
        if (unit.skyMirrorShatterUntil >= t) {
          brokenEnemyRed = Math.max(0, brokenEnemyRed - 18);
        }
        const effArmorPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
        const effEnemyRed = Math.max(0, brokenEnemyRed - effArmorPen);
        const shatterPct =
          effArmorPen > brokenEnemyRed ? Math.min(25, (effArmorPen - brokenEnemyRed) * 0.3) : 0;

        let defPenBucket = 1.0;
        if (damageType !== 'true') {
          let targetDefStat = damageType === 'magic' ? unit.mDef : unit.pDef;
          if (damageType === 'magic' && unit.mDefShredUntil >= t) {
            targetDefStat = Math.round(targetDefStat * (1 - unit.mDefShredPct / 100));
          } else if (damageType === 'physical' && unit.pDefShredUntil >= t) {
            targetDefStat = Math.round(targetDefStat * (1 - unit.pDefShredPct / 100));
          }
          if (unit.reactionArmorShredUntil >= t) {
            targetDefStat = Math.round(targetDefStat * 0.72);
          }
          if (unit.skyMirrorShatterUntil >= t) {
            targetDefStat = Math.round(targetDefStat * 0.82);
          }
          const defScaleK = Math.max(200, avgSquadPrimaryAtk * 0.72);
          // Penetration cuts target's P.DEF (for Physical) or M.DEF (for Magic/Qi) up to 32% (so Iron Brute P.DEF strongly favors Magic!)
          const defMit = computeDefMitigation(targetDefStat, defScaleK, effArmorPen * 0.32);
          // Baseline normalization around bias=1.0 (defaultDefUnit) so balanced enemies keep exact PvE pacing (~1.0x)
          // while high-P.DEF Brutes cut Physical ~50–60% & low-M.DEF lets Magic hit ~1.35x!
          const baselineMit = computeDefMitigation(defaultDefUnit, defScaleK, effArmorPen * 0.32);
          const defFactor = (1 - defMit) / Math.max(0.25, 1 - baselineMit);
          defPenBucket =
            Math.max(0.2, (1 - Math.min(65, effEnemyRed) / 100) * defFactor) * (1 + shatterPct / 100);
        }

        // Bucket 6: Reaksi Qi
        const reactionBucket = reactionMult;

        // Bucket 7: Final DMG
        const thunderExtraBurst =
          squadArtifact?.def.id === 'thunder_banner' && burstWindowUntil >= t
            ? Math.round(10 + (squadArtifact.level - 1) * 1.2)
            : 0;
        if (thunderExtraBurst > 0 && t > thunderWindowCountedUntil) {
          artifactTriggers += 1;
          thunderWindowCountedUntil = burstWindowUntil;
        }
        const burstPct =
          (burstWindowUntil >= t ? burstWindowBonusPct : 0) +
          thunderExtraBurst +
          (unit.controllerVulnUntil >= t ? 24 + ccAmpPct : 0) +
          (unit.skyMirrorShatterUntil >= t ? 12 : 0) +
          (unit.furnaceBurnUntil >= t ? 8 : 0) +
          (asuraEmpowerUntil >= t ? 10 : 0) +
          (unit.weakenUntil >= t && unit.isBoss ? 12 : 0);
        const finalDmgBucket =
          input.matchupMult *
          teamBossMult *
          (1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100);

        const avgTeamOff =
          aliveHeroes.reduce((s, h) => s + Math.max(h.stats.pAtk, h.stats.mAtk), 0) / aliveHeroes.length;
        const reactionPulseDmg =
          reactionPulseCoef > 0
            ? Math.round(
                avgTeamOff *
                  reactionPulseCoef *
                  roleProfile.reactionBonusMult *
                  suYanReactAmp *
                  (1 + (hero.formationCombat.aoeAndReactionPct ?? 0) / 100) *
                  (1 + bossPct / 100) *
                  defPenBucket *
                  finalDmgBucket,
              )
            : 0;
        if (triggeredReaction === 'api_neraka') {
          unit.burnTickDmg = Math.max(
            unit.burnTickDmg,
            Math.round(avgTeamOff * 0.85 * (1 + bossPct / 100) * defPenBucket * finalDmgBucket),
          );
        }

        const preMitCore =
          skillBucketBase * targetPatternMult * dmgPctBucket * critBucket * hitBucket * reactionBucket * finalDmgBucket;
        const normalDmg = Math.max(1, Math.round(preMitCore * defPenBucket) + reactionPulseDmg);

        // Rare Non-Gacha True DMG slice (bypasses P.DEF, M.DEF, & dmgRed completely!)
        const skillTruePct =
          skill.trueDmgPct && (skill.effect !== 'execute' || unitHpRatio <= 0.45) ? skill.trueDmgPct : 0;
        const sealTruePct = damageType === 'physical' ? (hero.formationCombat.trueDmgPhysPct ?? 0) : 0;
        const totalTruePct = Math.min(35, skillTruePct + sealTruePct);
        const trueDmgSlice = totalTruePct > 0 ? Math.max(1, Math.round(preMitCore * (totalTruePct / 100))) : 0;

        const hitTotal = normalDmg + trueDmgSlice;
        applyDamageToUnit(unit, hitTotal, t);
        hero.totalDamage += hitTotal;
        totalHitDmgThisAction += hitTotal;
      }

      // Lifesteal sustain from total damage dealt this action
      if (totalHitDmgThisAction > 0) {
        const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
        const effAntiHeal = Math.max(
          0,
          Math.round(
            activeRes.antiHeal *
              (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100),
          ),
        );
        const netLifesteal = Math.min(
          COMBAT_EFFECTIVE_CAPS.lifesteal,
          Math.max(0, hero.stats.lifesteal - effAntiHeal),
        );
        if (netLifesteal > 0) {
          const leach = Math.round((totalHitDmgThisAction * netLifesteal) / 340);
          const before = hero.hp;
          hero.hp = Math.min(hero.maxHp, hero.hp + leach);
          hero.totalHeal += hero.hp - before;
        }
      }

      if (boundNameThisAction) {
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: hero.name,
          text: `${hero.name} mengunci ${boundNameThisAction}${targetPattern === 'aoe' && targets.length > 1 ? ` & ${targets.length - 1} lainnya` : ''} (${boundDurThisAction.toFixed(1)}d Stun + Burst)!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      }
      if (triggeredReactionThisAction) {
        const rDef = QI_REACTIONS[triggeredReactionThisAction];
        pushEvent({
          timeSec: t,
          kind: 'reaction',
          actorName: hero.name,
          reactionId: triggeredReactionThisAction,
          damage: totalHitDmgThisAction,
          text: `[${rDef.name}!] ${hero.name} memicu ${rDef.elementsLabel} (${totalHitDmgThisAction.toLocaleString('id-ID')} DMG)!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      } else if (slotIdx === 2) {
        pushEvent({
          timeSec: t,
          kind: 'ultimate',
          actorName: hero.name,
          damage: totalHitDmgThisAction,
          text: `[ULT] ${hero.name} melepaskan ${skill.name}${skill.effect === 'team_heal' ? ' (Heal Regu!)' : ` (${totalHitDmgThisAction.toLocaleString('id-ID')} DMG${targets.length > 1 ? ` ×${targets.length}` : ''})`}`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      }

      advanceWaveIfCleared(t);
      if (victory) break;
    }

    if (victory) break;

    // Enemy retaliation across all alive enemy units (routed by enemy attackType vs Hero P.DEF / M.DEF!)
    const liveUnitsNow = waveUnits.filter((u) => isUnlimited || u.hp > 0);
    for (const unit of liveUnitsNow) {
      if (unit.bindUntil >= t) continue;
      unit.attackTimer -= dt;
      if (unit.attackTimer > 0) continue;

      const slowBonus = unit.slowUntil >= t ? 0.75 : 0;
      unit.attackTimer = (unit.isBoss ? 2.0 : 2.6) + slowBonus;
      unit.attackCount += 1;

      const enrageAtkMult = isUnlimited ? 1 + Math.min(30, maxEnragePhase) * 0.15 : 1;
      const exposureMult = 1 + input.formationDmgTakenPenaltyPct / 100;
      const enemyWeakenMult = unit.weakenUntil >= t ? 0.86 : 1.0;
      const enemyScaleK = Math.max(150, unit.atk * enrageAtkMult * 1.4);

      const dealEnemyHit = (target: SimHero, atkMult: number) => {
        const effEva = Math.min(
          COMBAT_EFFECTIVE_CAPS.eva,
          Math.max(0, target.stats.eva - (activeRes.acc ?? 0)),
        );
        const debuffMult = teamDebuffActiveUntil >= t ? 1.15 : 1.0;
        const preMit = Math.max(
          1,
          Math.round(unit.atk * atkMult * enrageAtkMult * exposureMult * debuffMult * enemyWeakenMult),
        );
        if (rng() * 100 < effEva * 0.65) {
          target.damageMitigated += preMit;
          return;
        }

        // Route defense strictly by enemy attackType: physical -> Hero P.DEF, magic -> Hero M.DEF, hybrid -> Avg!
        const relevantHeroDef =
          unit.attackType === 'physical'
            ? target.stats.pDef
            : unit.attackType === 'magic'
              ? target.stats.mDef
              : Math.round((target.stats.pDef + target.stats.mDef) / 2);

        const sealTypeMitPct =
          (target.formationCombat.allMitPct ?? 0) +
          (unit.attackType === 'physical'
            ? (target.formationCombat.physMitPct ?? 0)
            : unit.attackType === 'magic'
              ? (target.formationCombat.magicMitPct ?? 0)
              : Math.round(((target.formationCombat.physMitPct ?? 0) + (target.formationCombat.magicMitPct ?? 0)) / 2));

        const effRed = Math.min(
          COMBAT_EFFECTIVE_CAPS.dmgRed,
          Math.max(0, target.stats.dmgRed + sealTypeMitPct - (activeRes.armorPen ?? 0)),
        );
        const defMit = computeDefMitigation(relevantHeroDef, enemyScaleK, (activeRes.armorPen ?? 0) * 0.5);
        // Physical hits check full Block%; Magic hits check 45% Block (except Zhen Wu Anti-Qi Shield!)
        const rawBlock =
          unit.attackType === 'magic' && target.heroId !== 'zhen_wu'
            ? Math.round((target.stats.blockPct ?? 0) * 0.45)
            : (target.stats.blockPct ?? 0);
        const effBlock = Math.min(
          COMBAT_EFFECTIVE_CAPS.blockPct,
          Math.max(0, rawBlock - Math.round((activeRes.armorPen ?? 0) * 0.7)),
        );
        const didBlock = rng() * 100 < effBlock;
        const blockCut = didBlock ? 0.65 : 1.0;
        const postMit = Math.max(1, Math.round(preMit * (1 - effRed / 100) * (1 - defMit) * blockCut));

        const effectiveHit = Math.min(target.hp + target.shield, postMit);
        target.damageTaken += effectiveHit;
        let rem = effectiveHit;
        let absorbed = 0;
        if (target.shield > 0) {
          absorbed = Math.min(target.shield, rem);
          target.shield -= absorbed;
          rem -= absorbed;
          // Zhen Wu reflects True DMG scaled by M.DEF when blocking with his Anti-Qi Shield!
          if (target.heroId === 'zhen_wu' && absorbed > 0) {
            const reflectTrue = Math.max(1, Math.round(target.stats.mDef * 0.95));
            applyDamageToUnit(unit, reflectTrue, t);
            target.totalDamage += reflectTrue;
          }
        }
        target.damageMitigated += Math.max(0, preMit - postMit) + absorbed;
        target.hp = Math.max(0, target.hp - rem);

        if (target.hp > 0) {
          const hitQi = target.roleId === 'tank' ? (didBlock ? 18 : 14) : 6;
          target.qi = Math.min(100, target.qi + hitQi);
        }
      };

      const liveHeroesNow = squad.filter((h) => h.hp > 0);
      if (liveHeroesNow.length === 0) break;

      // Boss AoE Shockwave every 4th boss turn (DISRUPTED by Mei Zhu Silence!)
      if (unit.isBoss && unit.attackCount % 4 === 0 && unit.silenceUntil < t) {
        teamDebuffActiveUntil = Math.max(teamDebuffActiveUntil, t + 4);
        const guardTank = liveHeroesNow.find((h) => h.roleId === 'tank' && h.isFrontLine);
        if (guardTank && liveHeroesNow.length > 1) {
          const protectedAllies = liveHeroesNow.filter((h) => h !== guardTank);
          protectedAllies.forEach((ally) => dealEnemyHit(ally, 0.42 * 0.65));
          dealEnemyHit(guardTank, 0.42 + 0.42 * 0.35 * protectedAllies.length);
        } else {
          liveHeroesNow.forEach((hero) => dealEnemyHit(hero, 0.42));
        }
      } else {
        const weights = liveHeroesNow.map((h) => {
          if (tauntUntil >= t && tauntHeroId === h.heroId) return 26;
          let w = getRoleCombatProfile(h.roleId).aggroWeight;
          if (h.roleId === 'tank' && !h.isFrontLine) w = Math.max(1, w * 0.35);
          else if (h.roleId !== 'tank' && h.roleId !== 'fighter' && h.isFrontLine) w = w * 3.5;
          return w;
        });
        const totalWeight = weights.reduce((a, b) => a + b, 0);
        let roll = rng() * totalWeight;
        let target = liveHeroesNow[0];
        for (let i = 0; i < liveHeroesNow.length; i++) {
          roll -= weights[i];
          if (roll <= 0) {
            target = liveHeroesNow[i];
            break;
          }
        }
        if (target) dealEnemyHit(target, 1.0);
      }
    }
    advanceWaveIfCleared(t);
    if (victory) break;
  }

  const survived = squad.some((h) => h.hp > 0);
  if (isUnlimited) {
    victory = survived;
  }

  const totalDamage = squad.reduce((sum, h) => sum + h.totalDamage, 0) + artifactTotalDamage;
  const totalTeamMaxHp = Math.max(1, squad.reduce((sum, h) => sum + h.maxHp, 0));
  const totalTeamTank = Math.max(
    1,
    squad.reduce((sum, h) => sum + h.damageTaken + h.damageMitigated + h.shieldProvided, 0),
  );
  const heroSummaries: BattleHeroSummary[] = squad
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      damageMitigated: h.damageMitigated,
      shieldProvided: h.shieldProvided,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const scoreMvp = (h: BattleHeroSummary) =>
    h.totalDamage / Math.max(1, totalDamage) +
    ((h.totalHeal + (h.shieldProvided ?? 0)) / totalTeamMaxHp) * 0.35 +
    ((h.damageTaken + (h.damageMitigated ?? 0) + (h.shieldProvided ?? 0)) / totalTeamTank) * 0.25;
  const mvpHeroId =
    [...heroSummaries].sort((a, b) => scoreMvp(b) - scoreMvp(a))[0]?.heroId ?? input.heroIds[0] ?? 'kael';

  pushEvent({
    timeSec: endTime,
    kind: 'result',
    actorName: input.title,
    text:
      isUnlimited
        ? `${survived ? 'Bertahan penuh 60d' : `Regu tumbang di ${endTime.toFixed(1)}d`} — ${totalDamage.toLocaleString('id-ID')} DMG · ${barsBroken} Bar Pecah (Fase Murka ×${maxEnragePhase}) · ${totalReactions} Reaksi Qi!`
        : input.mode === 'boss'
          ? `Serangan selesai (${endTime.toFixed(1)}d) — Total ${totalDamage.toLocaleString('id-ID')} DMG · ${totalReactions} Reaksi Qi!`
          : victory
            ? `VICTORY dalam ${endTime.toFixed(1)}d — Total ${totalDamage.toLocaleString('id-ID')} DMG · ${totalReactions} Reaksi Qi!`
            : `DEFEAT (${endTime.toFixed(1)}d) — Total ${totalDamage.toLocaleString('id-ID')} DMG · Tingkatkan jurus/gear!`,
  });

  return {
    mode: input.mode,
    title: input.title,
    victory,
    durationSec: Number(endTime.toFixed(1)),
    totalDamage,
    mvpHeroId,
    formationName: input.formationName,
    reactionsTriggered: totalReactions,
    reactionBreakdown,
    unlimitedHp: isUnlimited || undefined,
    barsBroken: isUnlimited ? barsBroken : undefined,
    maxEnragePhase: isUnlimited ? maxEnragePhase : undefined,
    survived,
    artifactName: squadArtifact?.def.name,
    artifactTriggers: squadArtifact ? artifactTriggers : undefined,
    heroSummaries,
    timelineEvents: timeline,
  };
}

// ============================================================================
// DETERMINISTIC 4v4 HERO-VS-HERO ARENA SIMULATION (P.ATK/M.ATK & SINGLE/CLEAVE/AOE)
// ============================================================================

export interface PvpTeamSpec {
  name: string;
  heroIds: string[];
  frontHeroIds?: string[];
  heroStatsMap: Record<string, HeroComputedStats>;
  heroStars?: Record<string, number>;
  skillLevels: Record<string, [number, number, number]>;
  formationName: string;
  formationHpPct: number;
  formationAtkPct: number;
  formationCritDmgPct: number;
  formationDmgRedPct: number;
  formationAntiHealResistPct: number;
  formationDmgTakenPenaltyPct: number;
  artifactId: ArtifactId | null;
  artifactLevel: number;
  qiGainBonusPct?: number;
}

export interface PvpBattleSimInput {
  title: string;
  attacker: PvpTeamSpec;
  defender: PvpTeamSpec;
  seed?: number;
  maxDurationSec?: number;
}

interface PvpHero extends SimHero {
  side: 'atk' | 'def';
  aura: QiElement | null;
  armorBreakUntil: number;
  pDefShredUntil: number;
  mDefShredUntil: number;
  bindUntil: number;
  burnUntil: number;
  burnTickDmg: number;
  antiHealDebuffUntil: number;
}

interface PvpTeamRuntime {
  spec: PvpTeamSpec;
  heroes: PvpHero[];
  reactionCd: number;
  teamAtkBuffUntil: number;
  teamAtkBuffPct: number;
  teamCritBuffUntil: number;
  burstWindowUntil: number;
  burstWindowBonusPct: number;
  artifactTriggers: number;
  totalReactions: number;
  reactionBreakdown: Partial<Record<QiReactionId, number>>;
}

function buildPvpTeam(side: 'atk' | 'def', spec: PvpTeamSpec): PvpTeamRuntime {
  const synergyCombat = evaluateSquadSynergiesPure(spec.heroIds).combatBonus;
  const heroes: PvpHero[] = spec.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(spec.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const heroPath = getHeroDamagePath(id);
      const base = spec.heroStatsMap[id];
      const pAtk = Math.round(getHeroPAtk(base) * (1 + spec.formationAtkPct / 100));
      const mAtk = Math.round(getHeroMAtk(base) * (1 + spec.formationAtkPct / 100));
      const pDef = getHeroPDef(base);
      const mDef = getHeroMDef(base);
      const stats: HeroComputedStats = {
        ...base,
        damagePath: heroPath,
        pAtk,
        mAtk,
        atk: heroPath === 'magic' ? mAtk : pAtk,
        pDef,
        mDef,
        def: Math.round((pDef + mDef) / 2),
        hp: Math.round(base.hp * (1 + spec.formationHpPct / 100)),
        crit: Math.max(0, base.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, base.critDmg + spec.formationCritDmgPct),
        dmgRed: Math.max(0, base.dmgRed + spec.formationDmgRedPct),
        eva: Math.max(0, base.eva),
        lifesteal: Math.max(0, base.lifesteal),
      };
      const maxHp = Math.max(1200, Math.round(stats.hp * 6.0));
      const startShield =
        synergyCombat.startShieldPct > 0
          ? Math.round(maxHp * (synergyCombat.startShieldPct / 100))
          : 0;
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      const spdOverflowCritDmg = stats.spd > 477 ? Math.min(25, Math.round((stats.spd - 477) * 0.08)) : 0;
      const isFrontLine = spec.frontHeroIds
        ? spec.frontHeroIds.includes(id)
        : hero.roleId === 'tank' || hero.roleId === 'fighter';
      return {
        side,
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        damagePath: heroPath,
        qiElement: hero.qiElement,
        stars: Math.max(1, spec.heroStars?.[id] ?? 1),
        isFrontLine,
        stats,
        formationCombat: {
          ...(base.gemFormationCombat ?? {}),
          executeDmgPct: (base.gemFormationCombat?.executeDmgPct ?? 0) + synergyCombat.executeDmgPct,
          debuffedTargetDmgPct: (base.gemFormationCombat?.debuffedTargetDmgPct ?? 0) + synergyCombat.debuffedTargetDmgPct,
        },
        skillLevels: spec.skillLevels[id] ?? [1, 1, 1],
        maxHp,
        hp: maxHp,
        shield: startShield,
        qi: 20,
        s2Cd: 0.5,
        actionTimer: side === 'atk' ? 0.5 : 0.65,
        actionInterval,
        spdOverflowCritDmg,
        healHoldCount: 0,
        hotRegenUntil: -1,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        damageMitigated: 0,
        shieldProvided: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
        aura: null,
        armorBreakUntil: -1,
        pDefShredUntil: -1,
        mDefShredUntil: -1,
        bindUntil: -1,
        burnUntil: -1,
        burnTickDmg: 0,
        antiHealDebuffUntil: -1,
      };
    });

  return {
    spec,
    heroes,
    reactionCd: 0,
    teamAtkBuffUntil: -1,
    teamAtkBuffPct: 22,
    teamCritBuffUntil: -1,
    burstWindowUntil: -1,
    burstWindowBonusPct: 0,
    artifactTriggers: 0,
    totalReactions: 0,
    reactionBreakdown: {},
  };
}

/**
 * Pure deterministic 4v4 Hero-vs-Hero simulation for Murim Arena (v3.5.10 P/M Split + Single/Cleave/AoE).
 */
export function runPvpBattleSimulation(input: PvpBattleSimInput): BattleSimReport {
  const rng = createSeededRng(input.seed ?? 4242);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;

  const atkTeam = buildPvpTeam('atk', input.attacker);
  const defTeam = buildPvpTeam('def', input.defender);
  const timeline: BattleTimelineEvent[] = [];

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 56) timeline.push(ev);
  };

  pushEvent({
    timeSec: 0,
    kind: 'wave',
    actorName: input.defender.name,
    text: `Duel ${atkTeam.heroes.length}v${defTeam.heroes.length} dimulai: ${input.attacker.name} [${input.attacker.formationName}] vs ${input.defender.name} [${input.defender.formationName}]!`,
  });

  const pickTarget = (enemyTeam: PvpTeamRuntime, attackerRole: PvpHero['roleId']): PvpHero | null => {
    const alive = enemyTeam.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return null;
    if (attackerRole === 'assassin' && rng() < 0.55) {
      const back = alive.filter((h) => h.roleId !== 'tank' && h.roleId !== 'fighter');
      if (back.length > 0) return back[Math.floor(rng() * back.length)];
    }
    const front = alive.filter((h) => h.isFrontLine);
    const pool = front.length > 0 ? front : alive;
    return pool[Math.floor(rng() * pool.length)];
  };

  const applyHitToHero = (target: PvpHero, rawDmg: number, targetTeam: PvpTeamRuntime): number => {
    const exposureMult = 1 + targetTeam.spec.formationDmgTakenPenaltyPct / 100;
    const post = Math.max(1, Math.round(rawDmg * exposureMult));
    let dmg = Math.min(target.hp + target.shield, post);
    target.damageTaken += dmg;
    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
    }
    target.damageMitigated += absorbed;
    target.hp = Math.max(0, target.hp - dmg);
    if (target.hp > 0) {
      target.qi = Math.min(100, target.qi + (target.roleId === 'tank' ? 12 : 5));
    }
    return dmg;
  };

  const processArtifact = (team: PvpTeamRuntime, enemy: PvpTeamRuntime, t: number) => {
    const artId = team.spec.artifactId;
    if (!artId || team.spec.artifactLevel <= 0) return;
    const artDef = ARTIFACT_MAP[artId];
    const artLv = team.spec.artifactLevel;
    const alive = team.heroes.filter((h) => h.hp > 0);
    const aliveEnemies = enemy.heroes.filter((h) => h.hp > 0);
    if (!artDef || alive.length === 0 || aliveEnemies.length === 0) return;

    if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
      const avgAtk = alive.reduce((s, h) => s + Math.max(h.stats.pAtk, h.stats.mAtk), 0) / alive.length;
      const fireDmg = Math.max(1, Math.round(avgAtk * (1.2 + artLv * 0.2)));
      aliveEnemies.forEach((foe) => {
        applyHitToHero(foe, Math.round(fireDmg * 0.55), enemy);
      });
      alive[0].totalDamage += Math.round(fireDmg * 0.55 * aliveEnemies.length);
      team.artifactTriggers += 1;
      if (team === atkTeam) {
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: artDef.name,
          damage: Math.round(fireDmg * 0.55 * aliveEnemies.length),
          text: `[Pusaka] ${artDef.name} Lv.${artLv} menghanguskan seluruh regu lawan!`,
        });
      }
    } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
      alive.forEach((ally) => {
        ally.qi = Math.min(100, ally.qi + 15);
        ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * (0.12 + artLv * 0.012)));
      });
      team.artifactTriggers += 1;
      if (team === atkTeam) {
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: artDef.name,
          text: `[Pusaka] ${artDef.name} Lv.${artLv} memberi Perisai Tim & +15 Qi!`,
        });
      }
    } else if (artId === 'sky_mirror' && t > 0 && Math.abs((t - 5) % 15) < 0.01) {
      aliveEnemies.forEach((foe) => {
        foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 8);
        foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 8);
        foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 8);
      });
      team.artifactTriggers += 1;
    } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
      let healed = 0;
      alive.forEach((ally) => {
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.09 + artLv * 0.01)));
        healed += ally.hp - before;
      });
      alive[0].totalHeal += healed;
      team.artifactTriggers += 1;
    }
  };

  const processTeamTurn = (team: PvpTeamRuntime, enemy: PvpTeamRuntime, t: number) => {
    team.reactionCd = Math.max(0, team.reactionCd - dt);
    const alive = team.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return;

    if (Math.abs((t * 10) % 10) < 0.01) {
      alive.forEach((h) => {
        const rawRegen = h.stats.hpRegenPct ?? 0;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const antiCut = h.antiHealDebuffUntil >= t ? 0.5 : 1.0;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct, rawRegen) * antiCut;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });
      enemy.heroes.forEach((foe) => {
        if (foe.hp > 0 && foe.burnUntil >= t && foe.burnTickDmg > 0) {
          const dot = Math.max(1, Math.round(foe.burnTickDmg));
          applyHitToHero(foe, dot, enemy);
          alive[0].totalDamage += dot;
        }
      });
    }

    processArtifact(team, enemy, t);

    for (const hero of alive) {
      hero.s2Cd = Math.max(0, hero.s2Cd - dt);
      if (hero.bindUntil >= t) continue;
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      const primaryTarget = pickTarget(enemy, hero.roleId);
      if (!primaryTarget) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) slotIdx = 2;
      else if (hero.s2Cd <= 0) slotIdx = 1;

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      const eff =
        slotIdx === 1 && hero.stars >= 3
          ? {
              multPct: Math.round(baseEff.multPct * 1.15),
              cooldownSec: Math.max(2, baseEff.cooldownSec - 1),
              effectValue: Math.round(baseEff.effectValue * 1.25),
            }
          : slotIdx === 2 && hero.stars >= 5
            ? {
                multPct: Math.round(baseEff.multPct * 1.25),
                cooldownSec: baseEff.cooldownSec,
                effectValue: Math.round(baseEff.effectValue * 1.25),
              }
            : baseEff;

      if (slotIdx === 2) {
        hero.qi = 0;
        hero.ultimatesCast += 1;
      } else {
        if (slotIdx === 1) hero.s2Cd = eff.cooldownSec;
        const qiBonus = Math.min(120, Math.max(0, (team.spec.qiGainBonusPct ?? 0) + (hero.stats.qiGainPct ?? 0)));
        const qiGain = Math.round(skill.qiGain * (1 + qiBonus / 100));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);
      const damageType: DamageType = skill.damageType === 'true' ? 'true' : hero.damagePath;
      const targetPattern: TargetPattern =
        skill.targetPattern ?? (skill.effect === 'aoe_sweep' ? 'aoe' : 'single');

      if (skill.effect === 'team_heal') {
        const baseHeal = hero.maxHp * (eff.effectValue / 100) * 0.7 + (hero.stats.spi ?? 0) * 2.5;
        alive.forEach((ally) => {
          ally.antiHealDebuffUntil = -1;
          const healMult = Math.max(
            0.25,
            1 +
              (hero.stats.healingPowerPct ?? 0) / 100 +
              (hero.formationCombat.healShieldPct ?? 0) / 100 +
              (ally.stats.healingReceivedPct ?? 0) / 100,
          );
          const healAmt = Math.round(baseHeal * healMult);
          const missing = Math.max(0, ally.maxHp - ally.hp);
          const direct = Math.min(missing, healAmt);
          ally.hp += direct;
          let rec = direct;
          const over = Math.max(0, healAmt - direct);
          if (over > 0 && roleProfile.overhealShieldCapPct > 0) {
            const cap = Math.round(ally.maxHp * (roleProfile.overhealShieldCapPct / 100));
            const addSh = Math.max(0, Math.min(over, cap - ally.shield));
            ally.shield += addSh;
            rec += addSh;
          }
          hero.totalHeal += rec;
          if (skill.qiBattery && ally !== hero) ally.qi = Math.min(100, ally.qi + skill.qiBattery);
        });
      } else if (skill.effect === 'team_shield') {
        const shieldAmt = Math.round(
          hero.maxHp * (eff.effectValue / 100) * 0.65 * (1 + ((hero.stats.healingPowerPct ?? 0) + (hero.formationCombat.healShieldPct ?? 0)) / 100),
        );
        alive.forEach((ally) => {
          const before = ally.shield;
          ally.shield = Math.min(Math.round(ally.maxHp * 0.45), Math.max(ally.shield, shieldAmt));
          if (hero.roleId === 'support') hero.totalHeal += Math.max(0, ally.shield - before);
        });
      } else if (skill.effect === 'atk_buff') {
        team.teamAtkBuffUntil = Math.max(team.teamAtkBuffUntil, t + 6);
        team.teamAtkBuffPct = Math.max(team.teamAtkBuffPct, Math.min(45, eff.effectValue || 22));
      } else if (skill.effect === 'crit_buff') {
        team.teamCritBuffUntil = Math.max(team.teamCritBuffUntil, t + 6);
      } else if (skill.effect === 'burst_window') {
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 5);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, eff.effectValue || 20);
      }

      const aliveFoes = enemy.heroes.filter((f) => f.hp > 0);
      const targets: { foe: PvpHero; mult: number }[] =
        targetPattern === 'aoe'
          ? aliveFoes.map((f) => ({ foe: f, mult: 0.62 })) // Balanced 4v4 AoE spread so AoE shines without instant 1-shot
          : targetPattern === 'cleave'
            ? [
                { foe: primaryTarget, mult: 1.0 },
                ...aliveFoes.filter((f) => f !== primaryTarget).slice(0, 2).map((f) => ({ foe: f, mult: 0.5 })),
              ]
            : [{ foe: primaryTarget, mult: 1.0 }];

      const heroPrimaryOff = damageType === 'magic' ? hero.stats.mAtk : hero.stats.pAtk;
      const baseStatVal =
        skill.scalingStat === 'def'
          ? (hero.heroId === 'zhen_wu' ? hero.stats.mDef : hero.heroId === 'tie_shan' ? hero.stats.pDef : hero.stats.def) * 1.1 +
            heroPrimaryOff * 0.4
          : skill.scalingStat === 'spi'
            ? (hero.stats.spi ?? 0) * 1.15 + hero.stats.mAtk * 0.45 + hero.stats.hp * 0.14
            : skill.scalingStat === 'hp'
              ? hero.stats.hp * 0.28 + hero.stats.mAtk * 0.45
              : heroPrimaryOff;

      const skillDmgBonus = slotIdx >= 1 ? 1 + ((hero.stats.skillDmgPct ?? 0) + (hero.formationCombat.skillUltDmgPct ?? 0)) / 100 : 1.0;
      const skillBucket = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;
      const atkBuffPct = team.teamAtkBuffUntil >= t ? team.teamAtkBuffPct : 0;

      let totalHitDmg = 0;
      let triggeredReaction: QiReactionId | null = null;

      for (const { foe, mult: patMult } of targets) {
        if (foe.hp <= 0) continue;

        if (skill.dualShred) {
          foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 7);
          foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 7);
          foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 7);
        } else if (skill.effect === 'armor_break') {
          foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 7);
          if (damageType === 'magic') foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 7);
          else foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 7);
        } else if (skill.effect === 'bind') {
          foe.bindUntil = Math.max(foe.bindUntil, t + (skill.effectValue ?? 2));
          team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4);
          team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
        }

        let reactionMult = 1.0;
        if (skill.appliesQi) {
          const react = team.reactionCd <= 0 ? resolveQiReaction(foe.aura, hero.qiElement) : null;
          if (react) {
            triggeredReaction = react;
            foe.aura = null;
            team.reactionCd = QI_REACTION_COOLDOWN_SEC;
            hero.reactionsTriggered += 1;
            team.totalReactions += 1;
            team.reactionBreakdown[react] = (team.reactionBreakdown[react] ?? 0) + 1;
            reactionMult = QI_REACTIONS[react].damageMult;
            if (react === 'uap_meleleh') foe.shield = 0;
            else if (react === 'pecah_zirah') {
              foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 8);
              foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 8);
              foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 8);
            } else if (react === 'guntur_murka') {
              foe.bindUntil = Math.max(foe.bindUntil, t + 2);
              team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4.5);
              team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
            } else if (react === 'api_neraka') {
              foe.burnUntil = Math.max(foe.burnUntil, t + 6);
              foe.burnTickDmg = Math.max(foe.burnTickDmg, heroPrimaryOff * 0.55 * roleProfile.dmgCoef);
              foe.antiHealDebuffUntil = Math.max(foe.antiHealDebuffUntil, t + 6);
            } else if (react === 'resonansi_giok') {
              alive.forEach((ally) => {
                ally.qi = Math.min(100, ally.qi + 20);
                ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * 0.1));
              });
            }
          } else {
            foe.aura = hero.qiElement;
          }
        }

        const foeHpRatio = foe.hp / Math.max(1, foe.maxHp);
        const roleExec = roleProfile.executeThreshold > 0 && foeHpRatio <= roleProfile.executeThreshold ? roleProfile.executeBonusPct : 0;
        const execPct = (skill.effect === 'execute' && foeHpRatio <= 0.45 ? (eff.effectValue || 30) : 0) + roleExec;
        const dmgPctBucket = 1 + (atkBuffPct + execPct) / 100;

        const netCrit = Math.max(0, hero.stats.crit);
        const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
        const isCrit = rng() * 100 < critChance;
        const assassinOverflow =
          hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
            ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
            : 0;
        const effCritDmg = Math.max(
          COMBAT_EFFECTIVE_CAPS.critDmgMin,
          hero.stats.critDmg + (team.teamCritBuffUntil >= t ? 25 : 0) + assassinOverflow,
        );
        const critBucket = isCrit ? effCritDmg / 100 : 1.0;

        const effTargetEva = Math.min(COMBAT_EFFECTIVE_CAPS.eva, Math.max(0, foe.stats.eva - Math.max(0, hero.stats.acc - 100) * 0.5));
        const hitChance = Math.max(30, Math.min(100, 100 - effTargetEva * 0.7));
        const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

        const foeSealMit =
          (foe.formationCombat.allMitPct ?? 0) +
          (damageType === 'magic' ? (foe.formationCombat.magicMitPct ?? 0) : (foe.formationCombat.physMitPct ?? 0));
        const targetRed =
          foe.armorBreakUntil >= t
            ? Math.max(0, Math.round((foe.stats.dmgRed + foeSealMit) * 0.7 - 10))
            : foe.stats.dmgRed + foeSealMit;
        const effPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
        const effRed = Math.min(COMBAT_EFFECTIVE_CAPS.dmgRed, Math.max(0, targetRed - effPen * 0.4));

        const relevantFoeDef = damageType === 'magic' ? foe.stats.mDef : foe.stats.pDef;
        const isDefShred = damageType === 'magic' ? foe.mDefShredUntil >= t : foe.pDefShredUntil >= t;
        const brokenDef = relevantFoeDef * (isDefShred || foe.armorBreakUntil >= t ? 0.68 : 1);
        const defMit = damageType === 'true' ? 0 : computeDefMitigation(brokenDef, Math.max(200, heroPrimaryOff * 1.1), effPen);
        const defPenBucket = damageType === 'true' ? 1.0 : Math.max(0.22, (1 - effRed / 100) * (1 - defMit));

        const thunderExtraBurst =
          team.spec.artifactId === 'thunder_banner' && team.burstWindowUntil >= t
            ? 18 + Math.max(0, team.spec.artifactLevel - 1) * 2
            : 0;
        if (thunderExtraBurst > 0) team.artifactTriggers += 1;
        const burstPct = (team.burstWindowUntil >= t ? team.burstWindowBonusPct : 0) + thunderExtraBurst;
        const finalDmgBucket = 1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100;

        const pvpScaleDamp = 1 / (1 + Math.max(0, Math.log10(Math.max(1000, heroPrimaryOff) / 1000)) * 1.22);
        const preMitPvp =
          skillBucket *
          patMult *
          dmgPctBucket *
          critBucket *
          hitBucket *
          (reactionMult * roleProfile.reactionBonusMult) *
          finalDmgBucket *
          0.68 *
          pvpScaleDamp;
        const normalPvp = Math.max(1, Math.round(preMitPvp * defPenBucket));
        const truePct = Math.min(
          30,
          (skill.trueDmgPct ?? 0) + (damageType === 'physical' ? (hero.formationCombat.trueDmgPhysPct ?? 0) : 0),
        );
        const trueSlice = truePct > 0 ? Math.max(1, Math.round(preMitPvp * (truePct / 100))) : 0;
        const finalDamage = normalPvp + trueSlice;

        applyHitToHero(foe, finalDamage, enemy);
        hero.totalDamage += finalDamage;
        totalHitDmg += finalDamage;
      }

      const antiHealMult = hero.antiHealDebuffUntil >= t ? 0.5 : 1.0;
      const effLs = Math.min(COMBAT_EFFECTIVE_CAPS.lifesteal, hero.stats.lifesteal);
      if (effLs > 0 && totalHitDmg > 0) {
        const leach = Math.round(((totalHitDmg * effLs) / 300) * antiHealMult);
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + leach);
        hero.totalHeal += hero.hp - before;
      }

      if (team === atkTeam) {
        if (triggeredReaction) {
          const rDef = QI_REACTIONS[triggeredReaction];
          pushEvent({
            timeSec: t,
            kind: 'reaction',
            actorName: hero.name,
            reactionId: triggeredReaction,
            damage: totalHitDmg,
            text: `[${rDef.name}!] ${hero.name} menghantam ${primaryTarget.name} (${totalHitDmg.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        } else if (slotIdx === 2) {
          pushEvent({
            timeSec: t,
            kind: 'ultimate',
            actorName: hero.name,
            damage: totalHitDmg,
            text: `[ULT] ${hero.name} melancarkan ${skill.name} (${totalHitDmg.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        }
      }
    }
  };

  let endTime = maxTime;
  for (let t = dt; t <= maxTime + 1e-6; t = Math.round((t + dt) * 10) / 10) {
    processTeamTurn(atkTeam, defTeam, t);
    if (!defTeam.heroes.some((h) => h.hp > 0)) {
      endTime = t;
      break;
    }
    processTeamTurn(defTeam, atkTeam, t);
    if (!atkTeam.heroes.some((h) => h.hp > 0)) {
      endTime = t;
      break;
    }
  }

  const atkAlive = atkTeam.heroes.some((h) => h.hp > 0);
  const defAlive = defTeam.heroes.some((h) => h.hp > 0);
  const atkHpPct =
    atkTeam.heroes.reduce((s, h) => s + h.hp, 0) /
    Math.max(1, atkTeam.heroes.reduce((s, h) => s + h.maxHp, 0));
  const defHpPct =
    defTeam.heroes.reduce((s, h) => s + h.hp, 0) /
    Math.max(1, defTeam.heroes.reduce((s, h) => s + h.maxHp, 0));

  const atkTotalDmg = atkTeam.heroes.reduce((s, h) => s + h.totalDamage, 0);
  const defTotalDmg = defTeam.heroes.reduce((s, h) => s + h.totalDamage, 0);

  let victory: boolean;
  if (atkAlive && !defAlive) victory = true;
  else if (!atkAlive && defAlive) victory = false;
  else if (Math.abs(atkHpPct - defHpPct) > 0.001) victory = atkHpPct > defHpPct;
  else victory = atkTotalDmg >= defTotalDmg;

  const heroSummaries: BattleHeroSummary[] = atkTeam.heroes
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      damageMitigated: h.damageMitigated,
      shieldProvided: h.shieldProvided,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const mvpHeroId = heroSummaries[0]?.heroId ?? input.attacker.heroIds[0] ?? 'kael';
  const artDef = input.attacker.artifactId ? ARTIFACT_MAP[input.attacker.artifactId] : null;

  const vsTag = `${atkTeam.heroes.length}v${defTeam.heroes.length}`;
  pushEvent({
    timeSec: endTime,
    kind: 'result',
    actorName: input.title,
    text: victory
      ? `MENANG ${vsTag} (${endTime.toFixed(1)}d) — ${atkTotalDmg.toLocaleString('id-ID')} DMG (Sisa HP ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}%)!`
      : `KALAH ${vsTag} (${endTime.toFixed(1)}d) — ${atkTotalDmg.toLocaleString('id-ID')} DMG (Sisa HP ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}%).`,
  });

  return {
    mode: 'arena',
    title: input.title,
    victory,
    durationSec: Number(endTime.toFixed(1)),
    totalDamage: atkTotalDmg,
    mvpHeroId,
    formationName: input.attacker.formationName,
    reactionsTriggered: atkTeam.totalReactions,
    reactionBreakdown: atkTeam.reactionBreakdown,
    survived: atkAlive,
    artifactName: artDef?.name,
    artifactTriggers: artDef ? atkTeam.artifactTriggers : undefined,
    heroSummaries,
    timelineEvents: timeline,
  };
}
