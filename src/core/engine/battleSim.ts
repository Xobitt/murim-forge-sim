import type {
  ArtifactId,
  BattleHeroSummary,
  BattleSimMechanicsStats,
  BattleSimReport,
  BattleTimelineEvent,
  CombatReplayEvent,
  DamageType,
  EnemyAttackType,
  EnemyCombatBehavior,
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
  combatBehavior?: EnemyCombatBehavior;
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
  combatBehavior?: EnemyCombatBehavior;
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
  // v3.5.12b Data-driven active mechanic states (populated from skills.json!)
  aoeGuardPct: number;
  passiveThornsPct: number;
  thornsReflectPct: number;
  thornsUntil: number;
  undyingSec: number;
  undyingUsed: boolean;
  undyingUntil: number;
  berserkScaling: boolean;
  personalShieldBelowHpPct: number;
  personalShieldCdUntil: number;
  innerArtCdUntil: number;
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
  id: string;
  name: string;
  isBoss: boolean;
  attackType: EnemyAttackType;
  combatBehavior: EnemyCombatBehavior;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  pDef: number;
  mDef: number;
  qi: number;
  lastHitQiTick: number;
  shieldThresholdsTriggered: [boolean, boolean];
  nextShieldAt: number;
  selfBuffUntil: number;
  selfBuffAtkPct: number;
  selfBuffDefPct: number;
  nextSelfBuffAt: number;
  ccImmuneUntil: number;
  aura: QiElement | null;
  pDefShredUntil: number;
  pDefShredPct: number;
  mDefShredUntil: number;
  mDefShredPct: number;
  armorBreakUntil: number;
  armorBreakPct: number;
  vulnerabilityUntil: number;
  vulnerabilityPct: number;
  controllerVulnUntil: number;
  reactionArmorShredUntil: number;
  skyMirrorShatterUntil: number;
  furnaceBurnUntil: number;
  weakenUntil: number;
  weakenAtkPct: number;
  slowUntil: number;
  bindUntil: number;
  silenceUntil: number;
  burnUntil: number;
  burnStacks: number;
  burnTickDmg: number;
  burnSourceHeroId: string | null;
  attackTimer: number;
  attackCount: number;
}

function createEmptyMechanicsStats(): BattleSimMechanicsStats {
  return {
    bossUltsCast: 0,
    bossShieldsRaised: 0,
    bossBuffsCast: 0,
    dispelsTriggered: 0,
    shieldsShattered: 0,
    shieldPierceHits: 0,
    qiDrainedTotal: 0,
    burnsDetonated: 0,
    undyingProcs: 0,
    killResets: 0,
    ccImmunityBlocks: 0,
    innerArtProcs: 0,
  };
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
      const kitPassive = SKILL_KIT_MAP[id]?.skills[3];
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
        aoeGuardPct: kitPassive?.aoeGuardPct ?? 0,
        passiveThornsPct: kitPassive?.thornsReflectPct ?? 0,
        thornsReflectPct: kitPassive?.thornsReflectPct ?? 0,
        thornsUntil: -1,
        undyingSec: kitPassive?.undyingSec ?? 0,
        undyingUsed: false,
        undyingUntil: -1,
        berserkScaling: Boolean(kitPassive?.berserkScaling),
        personalShieldBelowHpPct: kitPassive?.personalShieldBelowHpPct ?? 0,
        personalShieldCdUntil: -1,
        innerArtCdUntil: -1,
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
  const replayEvents: CombatReplayEvent[] = [];
  const mechanicsStats = createEmptyMechanicsStats();
  const pushReplay = (ev: CombatReplayEvent) => {
    if (replayEvents.length < 120) replayEvents.push(ev);
  };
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
  let teamPenBuffUntil = -1;
  let teamPenBuffPct = 0;
  let supportDmgBuffUntil = -1;
  let jadeBellAtkUntil = -1;
  let asuraEmpowerUntil = -1;
  let teamDebuffActiveUntil = -1;

  const spawnWaveUnits = (wave: BattleWaveSpec, waveNum: number): SimEnemyUnit[] => {
    if (isUnlimited || !wave.units || wave.units.length === 0) {
      const pBias = wave.pDefBias ?? 1.0;
      const mBias = wave.mDefBias ?? 1.0;
      const hp = isUnlimited ? barHp : Math.max(100, Math.round(wave.hp));
      const behavior: EnemyCombatBehavior = wave.combatBehavior ?? (wave.isBoss ? 'boss_standard' : 'standard');
      const initShield =
        wave.shield !== undefined ? wave.shield : behavior === 'shield_minion' ? Math.round(hp * 0.12) : 0;
      return [
        {
          idx: 0,
          id: `w${waveNum}_u0`,
          name: wave.enemyName,
          isBoss: Boolean(wave.isBoss),
          attackType: wave.attackType ?? 'hybrid',
          combatBehavior: behavior,
          maxHp: hp,
          hp,
          shield: initShield,
          atk: Math.max(1, Math.round(wave.atk)),
          pDef: wave.pDef !== undefined ? Math.max(0, Math.round(wave.pDef)) : Math.round(defaultDefUnit * pBias),
          mDef: wave.mDef !== undefined ? Math.max(0, Math.round(wave.mDef)) : Math.round(defaultDefUnit * mBias),
          qi: wave.isBoss ? 25 : 0,
          lastHitQiTick: -1,
          shieldThresholdsTriggered: [false, false],
          nextShieldAt: 16,
          selfBuffUntil: -1,
          selfBuffAtkPct: 0,
          selfBuffDefPct: 0,
          nextSelfBuffAt: 6,
          ccImmuneUntil: -1,
          aura: null,
          pDefShredUntil: -1,
          pDefShredPct: 0,
          mDefShredUntil: -1,
          mDefShredPct: 0,
          armorBreakUntil: -1,
          armorBreakPct: 30,
          vulnerabilityUntil: -1,
          vulnerabilityPct: 0,
          controllerVulnUntil: -1,
          reactionArmorShredUntil: -1,
          skyMirrorShatterUntil: -1,
          furnaceBurnUntil: -1,
          weakenUntil: -1,
          weakenAtkPct: 14,
          slowUntil: -1,
          bindUntil: -1,
          silenceUntil: -1,
          burnUntil: -1,
          burnStacks: 0,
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
      const behavior: EnemyCombatBehavior = u.combatBehavior ?? (u.isBoss ? 'boss_standard' : 'standard');
      const initShield =
        u.shield !== undefined ? u.shield : behavior === 'shield_minion' ? Math.round(hp * 0.12) : 0;
      return {
        idx,
        id: `w${waveNum}_u${idx}`,
        name: u.name,
        isBoss: Boolean(u.isBoss),
        attackType: u.attackType ?? wave.attackType ?? 'hybrid',
        combatBehavior: behavior,
        maxHp: hp,
        hp,
        shield: initShield,
        atk: Math.max(1, Math.round(u.atk)),
        pDef: u.pDef !== undefined ? Math.max(0, Math.round(u.pDef)) : Math.round(defaultDefUnit * pBias),
        mDef: u.mDef !== undefined ? Math.max(0, Math.round(u.mDef)) : Math.round(defaultDefUnit * mBias),
        qi: u.isBoss ? 25 : 0,
        lastHitQiTick: -1,
        shieldThresholdsTriggered: [false, false],
        nextShieldAt: 16,
        selfBuffUntil: -1,
        selfBuffAtkPct: 0,
        selfBuffDefPct: 0,
        nextSelfBuffAt: 6,
        ccImmuneUntil: -1,
        aura: null,
        pDefShredUntil: -1,
        pDefShredPct: 0,
        mDefShredUntil: -1,
        mDefShredPct: 0,
        armorBreakUntil: -1,
        armorBreakPct: 30,
        vulnerabilityUntil: -1,
        vulnerabilityPct: 0,
        controllerVulnUntil: -1,
        reactionArmorShredUntil: -1,
        skyMirrorShatterUntil: -1,
        furnaceBurnUntil: -1,
        weakenUntil: -1,
        weakenAtkPct: 14,
        slowUntil: -1,
        bindUntil: -1,
        silenceUntil: -1,
        burnUntil: -1,
        burnStacks: 0,
        burnTickDmg: 0,
        burnSourceHeroId: null,
        attackTimer: 2.0 + idx * 0.5, // Staggered multi-enemy cadence prevents synchronized instant wipe!
        attackCount: 0,
      };
    });
  };

  let waveUnits: SimEnemyUnit[] = spawnWaveUnits(activeWaves[0], 0);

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
      const recvCapBoost = Math.min(1.4, 1 + (target.stats.healingReceivedPct ?? 0) * 0.5 / 100);
      const maxAdded = Math.round(target.maxHp * (profile.overhealShieldCapPct / 100) * recvCapBoost);
      const combinedCap = Math.round(target.maxHp * Math.min(0.56, 0.42 * recvCapBoost));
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
    if (timeline.length < 72) timeline.push(ev);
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
      waveUnits = spawnWaveUnits(nextW, waveIdx);
      pushEvent({
        timeSec: atTime,
        kind: 'wave',
        actorName: nextW.enemyName,
        text: `${nextW.label}: ${nextW.enemyName}${waveUnits.length > 1 ? ` (${waveUnits.length} musuh)` : ''} memasuki arena!`,
      });
    }
  };

  const applyDamageToUnit = (
    unit: SimEnemyUnit,
    dmg: number,
    atTime: number,
    shieldPiercePct = 0,
    actorId?: string,
  ) => {
    if (!isUnlimited && (victory || unit.hp <= 0)) return;
    const total = Math.max(1, Math.round(dmg));
    let remToHp = 0;
    let remToShield = total;
    if (unit.shield > 0 && shieldPiercePct > 0) {
      const pierceRatio = Math.min(0.8, shieldPiercePct / 100);
      remToHp = Math.max(1, Math.round(total * pierceRatio));
      remToShield = Math.max(0, total - remToHp);
      mechanicsStats.shieldPierceHits += 1;
      pushReplay({
        t: atTime,
        type: 'shield_pierce',
        actorId: actorId ?? 'squad',
        targetIds: [unit.id],
        value: remToHp,
        tag: `Pierce ${Math.round(pierceRatio * 100)}%`,
      });
    }
    if (unit.shield > 0 && remToShield > 0) {
      const abs = Math.min(unit.shield, remToShield);
      unit.shield -= abs;
      remToShield -= abs;
    }
    const finalHpDmg = remToHp + remToShield;
    if (isUnlimited) {
      cumulativeUnlimitedDmg += finalHpDmg;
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
      const wasAlive = unit.hp > 0;
      unit.hp = Math.max(0, unit.hp - finalHpDmg);
      // Finite Boss Phase Shields at <=70% and <=35% HP!
      if (unit.isBoss && unit.hp > 0) {
        const hpRatio = unit.hp / Math.max(1, unit.maxHp);
        if (hpRatio <= 0.7 && !unit.shieldThresholdsTriggered[0]) {
          unit.shieldThresholdsTriggered[0] = true;
          const sh = Math.round(unit.maxHp * 0.16);
          unit.shield += sh;
          mechanicsStats.bossShieldsRaised += 1;
          pushEvent({
            timeSec: atTime,
            kind: 'boss_skill',
            actorName: unit.name,
            text: `[PERISAI BOSS] ${unit.name} membangkitkan Perisai Fase 70% (+${sh.toLocaleString('id-ID')})!`,
          });
          pushReplay({ t: atTime, type: 'boss_shield', actorId: unit.id, targetIds: [unit.id], value: sh, tag: '70%' });
        } else if (hpRatio <= 0.35 && !unit.shieldThresholdsTriggered[1]) {
          unit.shieldThresholdsTriggered[1] = true;
          const sh = Math.round(unit.maxHp * 0.18);
          unit.shield += sh;
          mechanicsStats.bossShieldsRaised += 1;
          pushEvent({
            timeSec: atTime,
            kind: 'boss_skill',
            actorName: unit.name,
            text: `[PERISAI BOSS] ${unit.name} membangkitkan Perisai Fase 35% (+${sh.toLocaleString('id-ID')})!`,
          });
          pushReplay({ t: atTime, type: 'boss_shield', actorId: unit.id, targetIds: [unit.id], value: sh, tag: '35%' });
        }
      }
      if (wasAlive && unit.hp <= 0) {
        pushReplay({ t: atTime, type: 'ko', actorId: actorId ?? 'squad', targetIds: [unit.id] });
      }
    }
    // Boss gains +6 Qi when hit (capped once per 0.5s tick so AoE doesn't feed runaway Boss Qi)
    if (unit.isBoss && unit.hp > 0 && unit.lastHitQiTick < atTime) {
      unit.qi = Math.min(100, unit.qi + 6);
      unit.lastHitQiTick = atTime;
    }
  };

  const pickTargetsForPattern = (
    pattern: TargetPattern,
    preferLowestHp = false,
  ): { unit: SimEnemyUnit; mult: number }[] => {
    const alive = waveUnits.filter((u) => isUnlimited || u.hp > 0);
    if (alive.length === 0) return [];
    const primary = preferLowestHp
      ? [...alive].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0]
      : alive.find((u) => u.isBoss) ?? alive[0];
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
      // Berserk dynamically speeds up action cadence when HP drops!
      const berserkMissingRatio = hero.berserkScaling ? Math.max(0, Math.min(1, 1 - hero.hp / hero.maxHp)) : 0;
      hero.actionTimer = hero.actionInterval * (1 - berserkMissingRatio * 0.18);

      if (victory) break;
      const curAliveUnits = waveUnits.filter((u) => isUnlimited || u.hp > 0);
      if (curAliveUnits.length === 0) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) {
        // Only hold pure heal Ultimates (not offensive buff Ults with teamPenBuffPct!) when team is healthy
        const isPureHealUlt = kit.skills[2].effect === 'team_heal' && !kit.skills[2].teamPenBuffPct;
        const minHpRatio = Math.min(...aliveHeroes.map((h) => h.hp / h.maxHp));
        if (isPureHealUlt && minHpRatio > 0.88 && hero.healHoldCount < 2) {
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
        const qiGainBonus = Math.min(COMBAT_EFFECTIVE_CAPS.qiGainPct, Math.max(0, hero.stats.qiGainPct ?? 0)) / 100;
        const qiGain = Math.round(skill.qiGain * (1 + qiGainBonus));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);
      const damageType: DamageType = skill.damageType === 'true' ? 'true' : hero.damagePath;
      const targetPattern: TargetPattern =
        skill.targetPattern ?? (skill.effect === 'aoe_sweep' ? 'aoe' : 'single');
      const targets = pickTargetsForPattern(targetPattern, Boolean(skill.targetLowestHp));
      if (targets.length === 0) break;

      const ia = hero.stats.innerArtPassive ?? null;
      if (ia && slotIdx >= 1 && ia.passiveKind === 'war_hymn') {
        teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 5);
        teamAtkBuffPct = Math.max(teamAtkBuffPct, ia.passiveValue);
        mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
      }
      if (ia && slotIdx === 2 && ia.passiveKind === 'ult_qi_battery') {
        const topDps = [...aliveHeroes]
          .filter((a) => a.heroId !== hero.heroId)
          .sort((a, b) => Math.max(b.stats.pAtk, b.stats.mAtk) - Math.max(a.stats.pAtk, a.stats.mAtk))[0];
        if (topDps) {
          topDps.qi = Math.min(100, topDps.qi + ia.passiveValue);
          mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          pushReplay({ t, type: 'buff', actorId: hero.heroId, targetIds: [topDps.heroId], value: ia.passiveValue, tag: `Kitab: ${ia.name}` });
        }
      }
      if (ia && slotIdx === 2 && ia.passiveKind === 'cleave_vanguard') {
        const addSh = Math.round(hero.maxHp * (ia.passiveValue / 100));
        const cap = Math.round(hero.maxHp * 0.45);
        const before = hero.shield;
        hero.shield = Math.min(cap, Math.max(before, before + addSh));
        hero.shieldProvided += Math.max(0, hero.shield - before);
        mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
      }

      // Tank Taunt (data-driven: any frontline tank on S2, or S1 with weakenAtkPct/thorns)
      if (
        hero.roleId === 'tank' &&
        hero.isFrontLine &&
        (slotIdx === 1 || (slotIdx === 0 && (Boolean(skill.weakenAtkPct) || Boolean(skill.thornsReflectPct))))
      ) {
        tauntHeroId = hero.heroId;
        tauntUntil = Math.max(tauntUntil, t + 4.5);
      }

      // Data-driven Active Thorns Reflect (Tie Shan & future Thorns Tanks)
      if (skill.thornsReflectPct && skill.thornsReflectPct > 0) {
        hero.thornsReflectPct = Math.max(hero.thornsReflectPct, skill.thornsReflectPct);
        hero.thornsUntil = Math.max(hero.thornsUntil, t + 6);
      }

      // Data-driven Independent Self-Heal (Tie Shan & self-sustaining Tanks/Bruisers!)
      if (skill.selfHealPct && skill.selfHealPct > 0 && hero.hp > 0) {
        const asuraCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
        const effAnti = Math.max(
          0,
          Math.round(activeRes.antiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraCut) / 100)),
        );
        const selfRecvMult = Math.max(
          0.25,
          1 + (hero.stats.healingReceivedPct ?? 0) / 100 - effAnti / 100,
        );
        const rawSelfHeal = Math.max(1, Math.round(hero.maxHp * (skill.selfHealPct / 100) * selfRecvMult));
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + rawSelfHeal);
        const actual = hero.hp - before;
        hero.totalHeal += actual;
        if (actual > 0 && slotIdx >= 1) {
          pushReplay({
            t,
            type: 'heal',
            actorId: hero.heroId,
            targetIds: [hero.heroId],
            value: actual,
            tag: 'Self-Heal',
          });
        }
      }

      // Data-driven Personal Emergency Shield (<50% HP, Shen Lei & Off-Tanks)
      const pShieldThr = skill.personalShieldBelowHpPct ?? hero.personalShieldBelowHpPct;
      if (pShieldThr > 0 && hero.hp / hero.maxHp <= pShieldThr / 100 && t >= hero.personalShieldCdUntil) {
        const addSh = Math.round(hero.maxHp * 0.22);
        const cap = Math.round(hero.maxHp * 0.42);
        const before = hero.shield;
        hero.shield = Math.min(cap, Math.max(before, addSh));
        const granted = Math.max(0, hero.shield - before);
        hero.shieldProvided += granted;
        hero.personalShieldCdUntil = t + 12;
        if (granted > 0) {
          pushReplay({ t, type: 'shield', actorId: hero.heroId, targetIds: [hero.heroId], value: granted, tag: 'Personal' });
        }
      }

      // Data-driven Team Utility Effects (Heal / Emergency Heal / Cleanse / HoT / Qi Battery / CD Reduction / Pen Buff / Shield)
      if (skill.cleanseTeam) {
        teamDebuffActiveUntil = -1;
      }
      if (skill.hotRegenSec && skill.hotRegenSec > 0) {
        aliveHeroes.forEach((ally) => {
          ally.hotRegenUntil = Math.max(ally.hotRegenUntil, t + skill.hotRegenSec!);
        });
      }
      if (skill.teamPenBuffPct && skill.teamPenBuffPct > 0) {
        teamPenBuffUntil = Math.max(teamPenBuffUntil, t + 6);
        teamPenBuffPct = Math.max(teamPenBuffPct, skill.teamPenBuffPct);
      }
      if (skill.reduceAllyCdSec && skill.reduceAllyCdSec > 0) {
        const cdTargets = aliveHeroes
          .filter((a) => a.heroId !== hero.heroId && a.s2Cd > 0)
          .sort((a, b) => b.s2Cd - a.s2Cd)
          .slice(0, 2);
        cdTargets.forEach((ally) => {
          ally.s2Cd = Math.max(0, ally.s2Cd - skill.reduceAllyCdSec!);
        });
      }

      if (skill.effect === 'team_heal') {
        const emergThr = skill.emergencyHealThreshold ?? 0;
        aliveHeroes.forEach((ally) => {
          const emergBoost = emergThr > 0 && ally.hp / ally.maxHp < emergThr ? 1.25 : 1.0;
          const healBase = Math.round(
            ((ally.maxHp * 0.65 + hero.maxHp * 0.35) * (eff.effectValue / 100) + (hero.stats.spi ?? 0) * 3.0) *
              emergBoost,
          );
          applySupportHeal(hero, ally, healBase, true, activeRes.antiHeal);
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
        // Offensive support Ultimates (e.g. Bing Xin S3) also boost Crit DMG!
        if (skill.teamPenBuffPct && skill.teamPenBuffPct > 0 && slotIdx === 2) {
          teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
          teamCritBuffPct = Math.max(teamCritBuffPct, 38);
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
        const emergThr = skill.emergencyHealThreshold ?? 0;
        aliveHeroes.forEach((ally) => {
          const allyRecvMult =
            hero.roleId === 'support' ? 1 + (ally.stats.healingReceivedPct ?? 0) * 0.65 / 100 : 1.0;
          const emergShieldBoost = emergThr > 0 && ally.hp / ally.maxHp < emergThr ? 1.22 : 1.0;
          const ownCap = Math.round(
            ally.maxHp * capPct * (hero.roleId === 'support' ? Math.min(1.5, allyRecvMult) : 1) * emergShieldBoost,
          );
          const combinedCap = Math.round(
            ally.maxHp * (hero.roleId === 'support' ? Math.min(0.56, combinedCapPct * Math.min(1.35, allyRecvMult)) : combinedCapPct),
          );
          const before = ally.shield;
          const targetShield = Math.min(
            combinedCap,
            Math.max(before, Math.min(ownCap, Math.round(shieldBase * allyRecvMult * emergShieldBoost))),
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
        if (skill.teamPenBuffPct && skill.teamPenBuffPct > 0) {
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

      // Support S1 Basic Attack channels Qi Mend to most injured ally (skip offensive-only supports with vulnerabilityPct!)
      if (hero.roleId === 'support' && slotIdx === 0 && !skill.vulnerabilityPct) {
        const lowest = [...aliveHeroes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (lowest) {
          const emergBoost =
            skill.emergencyHealThreshold && lowest.hp / lowest.maxHp < skill.emergencyHealThreshold ? 1.25 : 1.0;
          const mendBase = Math.round(
            (lowest.maxHp * 0.032 + hero.maxHp * 0.02 + (hero.stats.spi ?? 0) * 1.4) * emergBoost,
          );
          applySupportHeal(hero, lowest, mendBase, false, activeRes.antiHeal);
        }
      }

      // Base offensive stat strictly routed by DamageType & explicit skill.scalingStat (Balanced P.DEF+M.DEF for ALL Tanks!)
      const heroPrimaryOffStat = damageType === 'magic' ? hero.stats.mAtk : hero.stats.pAtk;
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.15 + heroPrimaryOffStat * 0.4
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
      const berserkPct =
        skill.berserkScaling || hero.berserkScaling ? Math.round(berserkMissingRatio * 45) : 0;

      const ccAmpPct = hero.formationCombat.ccDebuffAmpPct ?? 0;
      const reactionAmpMult = kit.skills[3]?.detonateBurn ? 1.25 : 1.0;

      let totalHitDmgThisAction = 0;
      let triggeredReactionThisAction: QiReactionId | null = null;
      let boundNameThisAction: string | null = null;
      let boundDurThisAction = 0;

      // Apply skill hit & data-driven active mechanics across every targeted unit in the wave!
      for (const { unit, mult: targetPatternMult } of targets) {
        if (!isUnlimited && unit.hp <= 0) continue;
        const unitHpBefore = unit.hp;

        // Data-driven DISPEL Enemy Self-Buff & Shield Chip (Zhen Wu & future Dispel Heroes!)
        if (skill.dispelEnemyBuffs) {
          let didDispel = false;
          if (unit.selfBuffUntil >= t) {
            unit.selfBuffUntil = -1;
            unit.selfBuffAtkPct = 0;
            unit.selfBuffDefPct = 0;
            didDispel = true;
          }
          if (unit.shield > 0) {
            unit.shield = Math.max(0, Math.round(unit.shield * 0.8));
          }
          if (didDispel) {
            mechanicsStats.dispelsTriggered += 1;
            pushEvent({
              timeSec: t,
              kind: 'mechanic',
              actorName: hero.name,
              text: `[DISPEL] ${hero.name} melucuti Buff Murka ${unit.name}!`,
              vfxKey: skill.vfxKey,
            });
            pushReplay({ t, type: 'dispel', actorId: hero.heroId, targetIds: [unit.id], tag: 'Dispel Buff' });
          }
        }

        // Data-driven Weaken Enemy ATK (Zhen Wu S1/S2/S3)
        if (skill.weakenAtkPct && skill.weakenAtkPct > 0) {
          unit.weakenUntil = Math.max(unit.weakenUntil, t + 6);
          unit.weakenAtkPct = Math.max(unit.weakenAtkPct, skill.weakenAtkPct);
        }

        // v3.6.2c Meaningful Effect Accuracy scaling up to 120% (4 clean tiers: 30 / 60 / 90 / 120%)
        const effAccEff = Math.min(120, Math.max(0, (hero.stats.effectAccPct ?? 0) + ccAmpPct * 2));
        const effAccTier = Math.floor(effAccEff / 30);

        // Data-driven Vulnerability Mark (+% Final DMG taken, Qing Yun / Bing Xin / Lin Ying)
        if (skill.vulnerabilityPct && skill.vulnerabilityPct > 0) {
          const vulnDur = 6 + Math.min(2, Math.floor(effAccTier / 2));
          const vulnAmp = hero.roleId === 'controller' ? effAccTier * 2 : 0;
          unit.vulnerabilityUntil = Math.max(unit.vulnerabilityUntil, t + vulnDur);
          unit.vulnerabilityPct = Math.max(unit.vulnerabilityPct, Math.min(35, skill.vulnerabilityPct + vulnAmp));
        }

        // Per-unit debuffs (Dual Shred, Armor Break, Silence, Slow, Bind + CC Immunity Window!)
        const shredDur = 7 + effAccTier + (ccAmpPct >= 6 ? 1 : 0);
        const controllerShredAmp = hero.roleId === 'controller' ? effAccTier * 3 : 0;
        const wasCcImmune = t < unit.ccImmuneUntil;
        let appliedHardCcUntil = -1;

        if (skill.dualShred) {
          const shredVal = Math.min(55, (eff.effectValue || 38) + controllerShredAmp);
          unit.pDefShredUntil = Math.max(unit.pDefShredUntil, t + shredDur);
          unit.pDefShredPct = Math.max(unit.pDefShredPct, shredVal);
          unit.mDefShredUntil = Math.max(unit.mDefShredUntil, t + shredDur);
          unit.mDefShredPct = Math.max(unit.mDefShredPct, shredVal);
          unit.armorBreakUntil = Math.max(unit.armorBreakUntil, t + shredDur);
          unit.armorBreakPct = Math.max(unit.armorBreakPct, shredVal);
          if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + shredDur);
        } else if (skill.effect === 'armor_break') {
          const shredVal = Math.min(55, (eff.effectValue || 32) + controllerShredAmp);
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
          if (skill.silenceSec || skill.qiDrain) {
            unit.slowUntil = Math.max(unit.slowUntil, t + 6 + Math.min(2, effAccTier));
          }
        } else if (skill.effect === 'anti_heal') {
          unit.weakenUntil = Math.max(unit.weakenUntil, t + 6);
          if (hero.roleId === 'controller') unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + 7);
        } else if (skill.effect === 'burst_window' && hero.roleId === 'controller') {
          unit.controllerVulnUntil = Math.max(unit.controllerVulnUntil, t + 7 + Math.min(2, Math.floor(effAccTier / 2)));
        } else if (skill.effect === 'bind') {
          if (wasCcImmune) {
            mechanicsStats.ccImmunityBlocks += 1;
            pushReplay({ t, type: 'cc_immune', actorId: unit.id, targetIds: [hero.heroId], tag: 'Kebal CC' });
          } else {
            const bossControlRes = unit.isBoss ? Math.min(55, Math.round(activeRes.critRes * 0.9)) : 0;
            const bindChance = Math.max(45, Math.min(100, 56 + effAccEff * 0.85 - bossControlRes));
            if (rng() * 100 <= bindChance) {
              const rawBase = Math.max(1.5, Math.min(3.5, (eff.effectValue || skill.effectValue || 2) * 0.9));
              const rawDur = rawBase + effAccTier * 0.25;
              // Bosses cut Hard CC duration by 50% (min 1.0s); Kroco take 100% full duration!
              const bindDur = unit.isBoss ? Math.max(1.0, Number((rawDur * 0.5).toFixed(1))) : Number(rawDur.toFixed(1));
              unit.bindUntil = Math.max(unit.bindUntil, t + bindDur);
              appliedHardCcUntil = Math.max(appliedHardCcUntil, unit.bindUntil);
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
        }

        // Data-driven Silence (Mei Zhu & future Disruptors — respects CC Immunity Window & scales with Effect Acc!)
        if (skill.silenceSec && skill.silenceSec > 0) {
          unit.slowUntil = Math.max(unit.slowUntil, t + skill.silenceSec + 2 + Math.min(2, Math.floor(effAccTier / 2)));
          if (wasCcImmune) {
            if (skill.effect !== 'bind') {
              mechanicsStats.ccImmunityBlocks += 1;
              pushReplay({ t, type: 'cc_immune', actorId: unit.id, targetIds: [hero.heroId], tag: 'Kebal Silence' });
            }
          } else {
            const silBase = skill.silenceSec + effAccTier * 0.3;
            const silDur = unit.isBoss ? Math.max(1.5, Number((silBase * 0.65).toFixed(1))) : Number(silBase.toFixed(1));
            unit.silenceUntil = Math.max(unit.silenceUntil, t + silDur);
            appliedHardCcUntil = Math.max(appliedHardCcUntil, unit.silenceUntil);
            unit.attackTimer = Math.max(unit.attackTimer, 1.5);
          }
        }

        if (appliedHardCcUntil > t) {
          unit.ccImmuneUntil = Math.max(unit.ccImmuneUntil, appliedHardCcUntil + (unit.isBoss ? 4.5 : 2.5));
          if (ia && ia.passiveKind === 'cc_burst_echo') {
            hero.qi = Math.min(100, hero.qi + ia.passiveValue);
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          }
        }

        // Data-driven Qi Drain (+ Kitab Seni Dalam qi_siphon_amp + Controller Effect Acc scaling!)
        const effAccDrainBonus = hero.roleId === 'controller' && (skill.qiDrain ?? 0) > 0 ? effAccTier * 2 : 0;
        const totalQiDrain =
          (skill.qiDrain ?? 0) +
          effAccDrainBonus +
          (ia && ia.passiveKind === 'qi_siphon_amp' && slotIdx >= 1 ? ia.passiveValue : 0);
        if (totalQiDrain > 0 && unit.qi > 0) {
          const drained = Math.min(unit.qi, totalQiDrain);
          unit.qi = Math.max(0, unit.qi - drained);
          mechanicsStats.qiDrainedTotal += drained;
          if (ia && ia.passiveKind === 'qi_siphon_amp' && slotIdx >= 1) {
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          }
          const transferQi = Math.max(2, Math.round(drained * 0.35));
          aliveHeroes.forEach((ally) => {
            if (ally.heroId !== hero.heroId) ally.qi = Math.min(100, ally.qi + transferQi);
          });
          if (unit.isBoss && drained >= 15) {
            pushEvent({
              timeSec: t,
              kind: 'mechanic',
              actorName: hero.name,
              text: `[CURI QI] ${hero.name} menguras ${drained} Qi ${unit.name} (+${transferQi} Qi regu, tunda Ult Boss)!`,
              vfxKey: skill.vfxKey,
            });
          }
          pushReplay({ t, type: 'qi_drain', actorId: hero.heroId, targetIds: [unit.id], value: drained });
        }

        // Long Di S2 Armor Crush + True MaxHP also inspires team ATK buff
        if (skill.trueMaxHpPct && skill.effect === 'armor_break') {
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
            reactionMult = rDef.damageMult * roleProfile.reactionBonusMult * reactionAmpMult * sealReactMult;

            if (react === 'uap_meleleh') {
              unit.shield = 0;
              reactionPulseCoef = 2.2;
            } else if (react === 'pecah_zirah') {
              unit.reactionArmorShredUntil = Math.max(unit.reactionArmorShredUntil, t + 8);
              reactionPulseCoef = 1.6;
            } else if (react === 'guntur_murka') {
              if (t >= unit.ccImmuneUntil) {
                const dur = unit.isBoss ? 1.0 : 2.0;
                unit.bindUntil = Math.max(unit.bindUntil, t + dur);
                unit.ccImmuneUntil = Math.max(unit.ccImmuneUntil, t + dur + (unit.isBoss ? 4.5 : 2.5));
              }
              burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
              burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
              reactionPulseCoef = 1.8;
            } else if (react === 'api_neraka') {
              unit.burnStacks = Math.min(5, unit.burnStacks + 1);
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
            pushReplay({
              t,
              type: 'reaction',
              actorId: hero.heroId,
              targetIds: [unit.id],
              tag: rDef.name,
              vfxKey: skill.vfxKey,
            });
          } else {
            unit.aura = hero.qiElement;
          }
        }

        // Data-driven Burn Stacking (Su Yan S1/S2/S3)
        if (skill.applyBurn) {
          unit.burnStacks = Math.min(5, unit.burnStacks + 1);
          unit.burnUntil = Math.max(unit.burnUntil, t + 6);
          unit.burnSourceHeroId = hero.heroId;
          unit.burnTickDmg = Math.max(
            unit.burnTickDmg,
            Math.round(hero.stats.mAtk * (0.45 + unit.burnStacks * 0.24)),
          );
        }

        // Data-driven Shield-Shatter (Mo Yan destroys Boss/Enemy Shield + 35% bonus DMG!)
        let shieldShatterBonusPct = 0;
        if (skill.shieldShatter && unit.shield > 0) {
          const shatteredAmt = unit.shield;
          unit.shield = 0;
          shieldShatterBonusPct = 35;
          mechanicsStats.shieldsShattered += 1;
          pushEvent({
            timeSec: t,
            kind: 'mechanic',
            actorName: hero.name,
            text: `[PECAH PERISAI] ${hero.name} menghancurkan Perisai ${unit.name} (${shatteredAmt.toLocaleString('id-ID')}) +35% DMG!`,
            vfxKey: skill.vfxKey,
          });
          pushReplay({
            t,
            type: 'shield_shatter',
            actorId: hero.heroId,
            targetIds: [unit.id],
            value: shatteredAmt,
          });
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
        const frozenBonusPct =
          skill.bonusDmgVsFrozenPct && unit.bindUntil >= t ? skill.bonusDmgVsFrozenPct : 0;
        const aoeBonusPct = skill.effect === 'aoe_sweep' && !unit.isBoss ? (eff.effectValue || 25) : 0;
        const isUnitDebuffed =
          unit.armorBreakUntil >= t ||
          unit.pDefShredUntil >= t ||
          unit.mDefShredUntil >= t ||
          unit.vulnerabilityUntil >= t ||
          unit.bindUntil >= t ||
          unit.silenceUntil >= t ||
          unit.burnUntil >= t ||
          unit.weakenUntil >= t;
        const sealDebuffBonusPct = isUnitDebuffed ? (hero.formationCombat.debuffedTargetDmgPct ?? 0) : 0;

        // v3.5.12c Adaptive Kitab Seni Dalam (Nei Gong) conditional DMG & CritDMG procs
        let innerArtDmgBonusPct = 0;
        let innerArtCritDmgBonus = 0;
        if (ia) {
          if (ia.passiveKind === 'execute_adaptive' && unitHpRatio <= 0.45) {
            innerArtDmgBonusPct += ia.passiveValue;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          } else if (ia.passiveKind === 'high_hp_crit' && hero.hp / hero.maxHp >= 0.7) {
            innerArtDmgBonusPct += 8;
            innerArtCritDmgBonus += ia.passiveValue;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          } else if (ia.passiveKind === 'low_hp_fury' && hero.hp / hero.maxHp <= 0.6) {
            innerArtDmgBonusPct += ia.passiveValue;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          } else if (ia.passiveKind === 'dispel_guard' && unit.selfBuffUntil < t) {
            innerArtDmgBonusPct += ia.passiveValue;
          } else if (ia.passiveKind === 'cleave_vanguard' && targetPattern !== 'single') {
            innerArtDmgBonusPct += 10;
          } else if (ia.passiveKind === 'burn_amp') {
            if (slotIdx >= 1 && unit.burnUntil < t) {
              unit.burnStacks = Math.min(5, unit.burnStacks + 1);
              unit.burnUntil = t + 5;
              unit.burnSourceHeroId = hero.heroId;
              unit.burnTickDmg = Math.max(unit.burnTickDmg, Math.round(heroPrimaryOffStat * 0.4));
            }
            if (unit.burnUntil >= t || isUnitDebuffed) {
              innerArtDmgBonusPct += ia.passiveValue;
              mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
            }
          } else if (ia.passiveKind === 'shield_breaker_amp' && (unit.isBoss || unit.shield > 0)) {
            innerArtDmgBonusPct += ia.passiveValue;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          } else if (ia.passiveKind === 'debuff_adaptive_dmg' && isUnitDebuffed) {
            innerArtDmgBonusPct += ia.passiveValue;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          } else if (ia.passiveKind === 'cc_burst_echo' && (unit.bindUntil >= t || unit.silenceUntil >= t)) {
            innerArtDmgBonusPct += 10;
          } else if (ia.passiveKind === 'qi_siphon_amp') {
            innerArtDmgBonusPct += 10;
          }
        }

        const dmgPctBucket =
          1 +
          (atkBuffPct +
            bossPct +
            roleExecPct +
            skillExecPct +
            sealExecPct +
            aoeBonusPct +
            berserkPct +
            frozenBonusPct +
            shieldShatterBonusPct +
            basicSingleSealBonus +
            aoeSealBonus +
            sealDebuffBonusPct +
            innerArtDmgBonusPct) /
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
            hero.spdOverflowCritDmg +
            innerArtCritDmgBonus,
        );
        const critBucket = isCrit ? effCritDmg / 100 : 1.0;

        // Bucket 4: Accuracy vs Evasion
        const hitChance = Math.max(30, Math.min(100, hero.stats.acc - activeRes.eva));
        const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

        // Bucket 5: PATH-AWARE P.DEF vs M.DEF Mitigation + Penetrasi + Ignore M.DEF + Boss Self-Buff DEF + Shred!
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
        // Raw Armor Penetration counters Enemy DMG Reduction FIRST (buffer vs Zirah), then effective Pen caps at 85%!
        const rawArmorPen = Math.max(0, hero.stats.armorPen + (teamPenBuffUntil >= t ? teamPenBuffPct : 0));
        const effArmorPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, rawArmorPen);
        const effEnemyRed = Math.max(0, brokenEnemyRed - rawArmorPen);
        const shatterPct =
          rawArmorPen > brokenEnemyRed ? Math.min(25, (Math.min(125, rawArmorPen) - brokenEnemyRed) * 0.3) : 0;

        let defPenBucket = 1.0;
        if (damageType !== 'true') {
          let targetDefStat = damageType === 'magic' ? unit.mDef : unit.pDef;
          if (unit.selfBuffUntil >= t && unit.selfBuffDefPct > 0) {
            targetDefStat = Math.round(targetDefStat * (1 + unit.selfBuffDefPct / 100));
          }
          if (damageType === 'magic' && skill.ignoreMDefPct && skill.ignoreMDefPct > 0) {
            targetDefStat = Math.round(targetDefStat * (1 - Math.min(60, skill.ignoreMDefPct) / 100));
          }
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
          const defMit = computeDefMitigation(targetDefStat, defScaleK, effArmorPen * 0.32);
          const baselineMit = computeDefMitigation(defaultDefUnit, defScaleK, effArmorPen * 0.32);
          const defFactor = (1 - defMit) / Math.max(0.25, 1 - baselineMit);
          defPenBucket =
            Math.max(0.2, (1 - Math.min(65, effEnemyRed) / 100) * defFactor) * (1 + shatterPct / 100);
        }

        // Bucket 6: Reaksi Qi (+ Kitab Seni Dalam reaction_amp!)
        const reactionBucket =
          triggeredReaction && ia && ia.passiveKind === 'reaction_amp'
            ? reactionMult * (1 + ia.passiveValue / 100)
            : reactionMult;
        if (triggeredReaction && ia && ia.passiveKind === 'reaction_amp') {
          mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
        }

        // Bucket 7: Final DMG (includes Vulnerability Mark!)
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
          (unit.vulnerabilityUntil >= t ? unit.vulnerabilityPct : 0) +
          (unit.controllerVulnUntil >= t ? 20 + ccAmpPct : 0) +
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
                  reactionAmpMult *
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

        // Rare Non-Gacha True DMG slice + Capped %MaxHP True DMG (Long Di) — Segel Pembantai is 100% Adaptive (Physical & Qi!)
        const skillTruePct =
          skill.trueDmgPct && (skill.effect !== 'execute' || unitHpRatio <= 0.45) ? skill.trueDmgPct : 0;
        const sealTruePct =
          damageType !== 'true'
            ? (hero.formationCombat.trueDmgAdaptivePct ?? hero.formationCombat.trueDmgPhysPct ?? 0)
            : 0;
        const totalTruePct = Math.min(35, skillTruePct + sealTruePct);
        const trueDmgSlice = totalTruePct > 0 ? Math.max(1, Math.round(preMitCore * (totalTruePct / 100))) : 0;
        const maxHpTrueSlice =
          skill.trueMaxHpPct && skill.trueMaxHpPct > 0
            ? Math.min(
                Math.max(1, Math.round(unit.maxHp * (skill.trueMaxHpPct / 100))),
                Math.round(hero.stats.pAtk * 2.4 * finalDmgBucket),
              )
            : 0;

        const hitTotal = normalDmg + trueDmgSlice + maxHpTrueSlice;
        const innerArtPierceBonus =
          ia && ia.passiveKind === 'ult_shield_pierce' && slotIdx >= 1 ? ia.passiveValue : 0;
        if (innerArtPierceBonus > 0 && unit.shield > 0) {
          mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
        }
        applyDamageToUnit(unit, hitTotal, t, Math.min(80, (skill.shieldPiercePct ?? 0) + innerArtPierceBonus), hero.heroId);
        hero.totalDamage += hitTotal;
        totalHitDmgThisAction += hitTotal;

        // Data-driven Adaptive Kitab Strike (armor_crush_proc: strictly follows Hero's own Physical vs Qi path!)
        if (ia && ia.passiveKind === 'armor_crush_proc' && slotIdx >= 1 && unit === targets[0].unit && (isUnlimited || unit.hp > 0)) {
          const procDmg = Math.max(1, Math.round(heroPrimaryOffStat * (ia.passiveValue / 100) * defPenBucket * finalDmgBucket));
          applyDamageToUnit(unit, procDmg, t, 0, hero.heroId);
          hero.totalDamage += procDmg;
          totalHitDmgThisAction += procDmg;
          mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          pushReplay({
            t,
            type: 'hit',
            actorId: hero.heroId,
            targetIds: [unit.id],
            value: procDmg,
            damageType: hero.damagePath,
            tag: `Kitab Adaptif (${hero.damagePath === 'magic' ? 'Qi' : 'Fisik'})`,
          });
        }

        // Data-driven Detonate Burn DoT (Su Yan S3!)
        if (skill.detonateBurn && unit.burnUntil >= t && unit.burnTickDmg > 0 && (isUnlimited || unit.hp > 0)) {
          const remTicks = Math.max(1, Math.ceil(unit.burnUntil - t));
          const detDmg = Math.max(1, Math.round(remTicks * unit.burnTickDmg * 1.2));
          unit.burnUntil = -1;
          unit.burnStacks = 0;
          unit.burnTickDmg = 0;
          applyDamageToUnit(unit, detDmg, t, 0, hero.heroId);
          hero.totalDamage += detDmg;
          totalHitDmgThisAction += detDmg;
          mechanicsStats.burnsDetonated += 1;
          pushEvent({
            timeSec: t,
            kind: 'mechanic',
            actorName: hero.name,
            damage: detDmg,
            text: `[LEDAKAN BARA] ${hero.name} meledakkan tumpukan Burn ${unit.name} (+${detDmg.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
          });
          pushReplay({ t, type: 'detonate', actorId: hero.heroId, targetIds: [unit.id], value: detDmg });
        }

        // Data-driven Kill-Reset / Finisher Reset (Lin Ying S1/S2/S3!)
        if (skill.resetOnKill) {
          const killedTarget = !isUnlimited && unitHpBefore > 0 && unit.hp <= 0;
          const bossLowFinisher = slotIdx === 2 && unit.isBoss && unitHpRatio <= 0.4;
          if (killedTarget || bossLowFinisher) {
            hero.s2Cd = 0;
            hero.qi = Math.min(100, hero.qi + (slotIdx === 2 ? 40 : 35));
            mechanicsStats.killResets += 1;
            if (killedTarget) {
              pushEvent({
                timeSec: t,
                kind: 'mechanic',
                actorName: hero.name,
                text: `[KILL RESET] ${hero.name} menumbangkan ${unit.name} → Reset CD S2 & +${slotIdx === 2 ? 40 : 35} Qi!`,
                vfxKey: skill.vfxKey,
              });
            }
          }
        }
      }

      // Data-driven Qi Per Target Hit (Aurelia AoE fast Ult cycle!)
      if (skill.qiPerTargetHit && skill.qiPerTargetHit > 0 && targets.length > 0) {
        hero.qi = Math.min(100, hero.qi + skill.qiPerTargetHit * targets.length);
      }

      // Emit replay event on Ultimates so v4.0 3D stage has rich hero beats
      if (slotIdx === 2 && totalHitDmgThisAction > 0) {
        pushReplay({
          t,
          type: 'hit',
          actorId: hero.heroId,
          targetIds: targets.map((x) => x.unit.id),
          value: totalHitDmgThisAction,
          damageType,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
          tag: 'ULT',
        });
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

    // Enemy retaliation across all alive enemy units (Boss Active Cycle + Kroco Roles + Path-Aware P/M.DEF!)
    const liveUnitsNow = waveUnits.filter((u) => isUnlimited || u.hp > 0);
    for (const unit of liveUnitsNow) {
      if (unit.bindUntil >= t) continue;

      // Boss Active Self-Buff Cycle (every 12s starting at 6s -> Dispellable by Zhen Wu!)
      if (unit.isBoss && unit.silenceUntil < t && t >= unit.nextSelfBuffAt) {
        unit.selfBuffUntil = t + 8;
        unit.selfBuffAtkPct = 22;
        unit.selfBuffDefPct = 18;
        unit.nextSelfBuffAt = t + 12;
        mechanicsStats.bossBuffsCast += 1;
        pushEvent({
          timeSec: t,
          kind: 'boss_skill',
          actorName: unit.name,
          text: `[BUFF BOSS] ${unit.name} mengaktifkan Murka (+22% ATK & +18% DEF, 8d — dapat di-Dispel)!`,
        });
        pushReplay({ t, type: 'boss_buff', actorId: unit.id, targetIds: [unit.id], tag: '+22% ATK/+18% DEF' });
      }

      // Unlimited-HP Boss Periodic Phase Shield (every 16s -> Shattered by Mo Yan / Pierced by Yue Ying!)
      if (unit.isBoss && isUnlimited && unit.silenceUntil < t && t >= unit.nextShieldAt) {
        const sh = Math.round(barHp * 0.14);
        unit.shield += sh;
        unit.nextShieldAt = t + 16;
        mechanicsStats.bossShieldsRaised += 1;
        pushEvent({
          timeSec: t,
          kind: 'boss_skill',
          actorName: unit.name,
          text: `[PERISAI BOSS] ${unit.name} membangkitkan Perisai Fase (+${sh.toLocaleString('id-ID')})!`,
        });
        pushReplay({ t, type: 'boss_shield', actorId: unit.id, targetIds: [unit.id], value: sh, tag: 'Periodic' });
      }

      unit.attackTimer -= dt;
      if (unit.attackTimer > 0) continue;

      const slowBonus = unit.slowUntil >= t ? 0.75 : 0;
      unit.attackTimer = (unit.isBoss ? 2.0 : 2.6) + slowBonus;
      unit.attackCount += 1;

      const enrageAtkMult = isUnlimited ? 1 + Math.min(30, maxEnragePhase) * 0.15 : 1;
      const selfBuffAtkMult = unit.selfBuffUntil >= t ? 1 + unit.selfBuffAtkPct / 100 : 1;
      const exposureMult = 1 + input.formationDmgTakenPenaltyPct / 100;
      const enemyWeakenMult = unit.weakenUntil >= t ? Math.max(0.65, 1 - (unit.weakenAtkPct || 14) / 100) : 1.0;
      const enemyScaleK = Math.max(150, unit.atk * enrageAtkMult * selfBuffAtkMult * 1.4);

      const dealEnemyHit = (target: SimHero, atkMult: number) => {
        const effEva = Math.min(
          COMBAT_EFFECTIVE_CAPS.eva,
          Math.max(0, target.stats.eva - (activeRes.acc ?? 0)),
        );
        const debuffMult = teamDebuffActiveUntil >= t ? 1.15 : 1.0;
        const preMit = Math.max(
          1,
          Math.round(unit.atk * atkMult * enrageAtkMult * selfBuffAtkMult * exposureMult * debuffMult * enemyWeakenMult),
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

        const berserkDefRed = target.berserkScaling
          ? Math.round(Math.max(0, Math.min(1, 1 - target.hp / target.maxHp)) * 15)
          : 0;
        const effRed = Math.min(
          COMBAT_EFFECTIVE_CAPS.dmgRed,
          Math.max(0, target.stats.dmgRed + sealTypeMitPct + berserkDefRed - (activeRes.armorPen ?? 0)),
        );
        const defMit = computeDefMitigation(relevantHeroDef, enemyScaleK, (activeRes.armorPen ?? 0) * 0.5);
        const rawBlock =
          unit.attackType === 'magic' && target.damagePath !== 'magic'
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
        }
        target.damageMitigated += Math.max(0, preMit - postMit) + absorbed;

        // Data-driven Thorns True DMG Reflect (Tie Shan & Kitab Seni Dalam thorns_reflect!)
        const iaTarget = target.stats.innerArtPassive ?? null;
        const iaThornsExtra = iaTarget && iaTarget.passiveKind === 'thorns_reflect' ? iaTarget.passiveValue : 0;
        const activeThornsPct =
          (target.thornsUntil >= t ? target.thornsReflectPct : target.passiveThornsPct) + iaThornsExtra;
        if (activeThornsPct > 0 && (effectiveHit > 0 || absorbed > 0)) {
          const reflectTrue = Math.max(1, Math.round(target.stats.def * (activeThornsPct / 100)));
          applyDamageToUnit(unit, reflectTrue, t, 0, target.heroId);
          target.totalDamage += reflectTrue;
          if (iaThornsExtra > 0) {
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
          }
        }

        // Data-driven Undying 3s lethal prevention (Lei Gang & future Undying heroes!)
        let nextHp = Math.max(0, target.hp - rem);
        if (nextHp <= 0 && target.undyingUntil >= t) {
          nextHp = 1;
        } else if (nextHp <= 0 && target.undyingSec > 0 && !target.undyingUsed) {
          nextHp = 1;
          target.undyingUsed = true;
          target.undyingUntil = t + target.undyingSec;
          mechanicsStats.undyingProcs += 1;
          pushEvent({
            timeSec: t,
            kind: 'mechanic',
            actorName: target.name,
            text: `[KEBAL MAUT] ${target.name} menolak mati — bertahan 1 HP selama ${target.undyingSec}d!`,
          });
          pushReplay({ t, type: 'undying', actorId: target.heroId, targetIds: [target.heroId], tag: `${target.undyingSec}d` });
        }
        const wasAliveHero = target.hp > 0;
        target.hp = nextHp;

        if (wasAliveHero && target.hp <= 0) {
          pushReplay({ t, type: 'ko', actorId: unit.id, targetIds: [target.heroId] });
        } else if (target.hp > 0) {
          const hitQi = target.roleId === 'tank' ? (didBlock ? 18 : 14) : 6;
          target.qi = Math.min(100, target.qi + hitQi);
          // Reactive Personal Emergency Shield when dropping below threshold (Shen Lei!)
          if (
            target.personalShieldBelowHpPct > 0 &&
            target.hp / target.maxHp <= target.personalShieldBelowHpPct / 100 &&
            t >= target.personalShieldCdUntil
          ) {
            const addSh = Math.round(target.maxHp * 0.22);
            const cap = Math.round(target.maxHp * 0.42);
            const before = target.shield;
            target.shield = Math.min(cap, Math.max(before, addSh));
            target.shieldProvided += Math.max(0, target.shield - before);
            target.personalShieldCdUntil = t + 12;
          }
          // Kitab Seni Dalam: Emergency Shield <40% HP (CD 14d)
          if (
            iaTarget &&
            iaTarget.passiveKind === 'emergency_shield' &&
            target.hp / target.maxHp < 0.4 &&
            t >= target.innerArtCdUntil
          ) {
            const addSh = Math.round(target.maxHp * (iaTarget.passiveValue / 100));
            const cap = Math.round(target.maxHp * 0.48);
            const before = target.shield;
            target.shield = Math.min(cap, Math.max(before, before + addSh));
            const granted = Math.max(0, target.shield - before);
            target.shieldProvided += granted;
            target.innerArtCdUntil = t + 14;
            mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
            pushEvent({
              timeSec: t,
              kind: 'mechanic',
              actorName: target.name,
              text: `[KITAB] ${target.name} memicu ${iaTarget.name} (+Perisai Darurat ${granted.toLocaleString('id-ID')})!`,
            });
            pushReplay({ t, type: 'shield', actorId: target.heroId, targetIds: [target.heroId], value: granted, tag: `Kitab: ${iaTarget.name}` });
          }
        }
      };

      const liveHeroesNow = squad.filter((h) => h.hp > 0);
      if (liveHeroesNow.length === 0) break;

      // Kroco Healer Minion heals & shields lowest-HP ally every 3rd turn unless Silenced/Bound!
      if (unit.combatBehavior === 'healer_minion' && unit.attackCount % 3 === 0 && unit.silenceUntil < t) {
        const healTarget = [...liveUnitsNow].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];
        if (healTarget) {
          const healAmt = Math.round(healTarget.maxHp * 0.06);
          const shAmt = Math.round(healTarget.maxHp * 0.05);
          healTarget.hp = Math.min(healTarget.maxHp, healTarget.hp + healAmt);
          healTarget.shield += shAmt;
          if (unit.attackCount === 3) {
            pushEvent({
              timeSec: t,
              kind: 'boss_skill',
              actorName: unit.name,
              text: `[KROCO TABIB] ${unit.name} memulihkan & memberi perisai kepada ${healTarget.name}!`,
            });
          }
          pushReplay({ t, type: 'heal', actorId: unit.id, targetIds: [healTarget.id], value: healAmt });
          continue;
        }
      }

      // Boss Qi Bar Ultimate AoE Shockwave (when Boss reaches 100 Qi and is NOT Silenced!)
      if (unit.isBoss && unit.qi >= 100 && unit.silenceUntil < t) {
        unit.qi = 0;
        mechanicsStats.bossUltsCast += 1;
        teamDebuffActiveUntil = Math.max(teamDebuffActiveUntil, t + 4);
        pushEvent({
          timeSec: t,
          kind: 'boss_skill',
          actorName: unit.name,
          text: `[ULT BOSS] ${unit.name} mencapai 100 Qi & melepaskan Gelombang Murka AoE!`,
        });
        pushReplay({
          t,
          type: 'boss_ult',
          actorId: unit.id,
          targetIds: liveHeroesNow.map((h) => h.heroId),
          tag: 'Boss Ult AoE',
        });
        const guardTank =
          [...liveHeroesNow]
            .filter((h) => h.roleId === 'tank' && h.isFrontLine)
            .sort((a, b) => b.aoeGuardPct - a.aoeGuardPct)[0] ?? null;
        if (guardTank && liveHeroesNow.length > 1) {
          const guardRatio = Math.min(0.45, Math.max(0.2, (guardTank.aoeGuardPct || 20) / 100));
          const protectedAllies = liveHeroesNow.filter((h) => h !== guardTank);
          protectedAllies.forEach((ally) => dealEnemyHit(ally, 0.45 * (1 - guardRatio)));
          dealEnemyHit(guardTank, 0.45 + 0.45 * guardRatio * protectedAllies.length);
        } else {
          liveHeroesNow.forEach((hero) => dealEnemyHit(hero, 0.45));
        }
      } else {
        if (unit.isBoss) {
          unit.qi = Math.min(100, unit.qi + 26);
        }
        // Flanker Minions prefer Backline (65%) unless Frontline Tank Taunt is active!
        const tauntActive = tauntUntil >= t && liveHeroesNow.some((h) => h.heroId === tauntHeroId);
        let target: SimHero | null = null;
        if (unit.combatBehavior === 'flanker_minion' && !tauntActive && rng() < 0.65) {
          const backline = liveHeroesNow.filter((h) => !h.isFrontLine);
          if (backline.length > 0) {
            target = backline[Math.floor(rng() * backline.length)];
          }
        }
        if (!target) {
          const weights = liveHeroesNow.map((h) => {
            if (tauntUntil >= t && tauntHeroId === h.heroId) return 26;
            let w = getRoleCombatProfile(h.roleId).aggroWeight;
            if (h.roleId === 'tank' && !h.isFrontLine) w = Math.max(1, w * 0.35);
            else if (h.roleId !== 'tank' && h.roleId !== 'fighter' && h.isFrontLine) w = w * 3.5;
            return w;
          });
          const totalWeight = weights.reduce((a, b) => a + b, 0);
          let roll = rng() * totalWeight;
          target = liveHeroesNow[0];
          for (let i = 0; i < liveHeroesNow.length; i++) {
            roll -= weights[i];
            if (roll <= 0) {
              target = liveHeroesNow[i];
              break;
            }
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
    mechanicsStats,
    replayEvents,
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
  vulnerabilityUntil: number;
  vulnerabilityPct: number;
  weakenUntil: number;
  weakenAtkPct: number;
  bindUntil: number;
  silenceUntil: number;
  ccImmuneUntil: number;
  burnUntil: number;
  burnStacks: number;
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
  teamCritBuffPct: number;
  teamPenBuffUntil: number;
  teamPenBuffPct: number;
  burstWindowUntil: number;
  burstWindowBonusPct: number;
  artifactTriggers: number;
  totalReactions: number;
  reactionBreakdown: Partial<Record<QiReactionId, number>>;
  synergyReactionDmgPct: number;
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
      const kitPassive = SKILL_KIT_MAP[id]?.skills[3];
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
        aoeGuardPct: kitPassive?.aoeGuardPct ?? 0,
        passiveThornsPct: kitPassive?.thornsReflectPct ?? 0,
        thornsReflectPct: kitPassive?.thornsReflectPct ?? 0,
        thornsUntil: -1,
        undyingSec: kitPassive?.undyingSec ?? 0,
        undyingUsed: false,
        undyingUntil: -1,
        berserkScaling: Boolean(kitPassive?.berserkScaling),
        personalShieldBelowHpPct: kitPassive?.personalShieldBelowHpPct ?? 0,
        personalShieldCdUntil: -1,
        innerArtCdUntil: -1,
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
        vulnerabilityUntil: -1,
        vulnerabilityPct: 0,
        weakenUntil: -1,
        weakenAtkPct: 0,
        bindUntil: -1,
        silenceUntil: -1,
        ccImmuneUntil: -1,
        burnUntil: -1,
        burnStacks: 0,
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
    teamCritBuffPct: 25,
    teamPenBuffUntil: -1,
    teamPenBuffPct: 0,
    burstWindowUntil: -1,
    burstWindowBonusPct: 0,
    artifactTriggers: 0,
    totalReactions: 0,
    reactionBreakdown: {},
    synergyReactionDmgPct: synergyCombat.reactionDmgPct,
  };
}

/**
 * Pure deterministic 6v6 Hero-vs-Hero simulation for Murim Arena (v3.5.12b:
 * Data-driven 18-Hero Mechanics + 4.5s CC Immunity Window + pvpCap on True %MaxHP / Execute / Qi Drain + 3D Replay Stream).
 */
export function runPvpBattleSimulation(input: PvpBattleSimInput): BattleSimReport {
  const rng = createSeededRng(input.seed ?? 4242);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;

  const atkTeam = buildPvpTeam('atk', input.attacker);
  const defTeam = buildPvpTeam('def', input.defender);
  const timeline: BattleTimelineEvent[] = [];
  const replayEvents: CombatReplayEvent[] = [];
  const mechanicsStats = createEmptyMechanicsStats();

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 72) timeline.push(ev);
  };
  const pushReplay = (ev: CombatReplayEvent) => {
    if (replayEvents.length < 120) replayEvents.push(ev);
  };

  pushEvent({
    timeSec: 0,
    kind: 'wave',
    actorName: input.defender.name,
    text: `Duel ${atkTeam.heroes.length}v${defTeam.heroes.length} dimulai: ${input.attacker.name} [${input.attacker.formationName}] vs ${input.defender.name} [${input.defender.formationName}]!`,
  });

  const pickTarget = (
    enemyTeam: PvpTeamRuntime,
    attackerRole: PvpHero['roleId'],
    preferLowestHp = false,
  ): PvpHero | null => {
    const alive = enemyTeam.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return null;
    if (preferLowestHp) {
      return [...alive].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];
    }
    if (attackerRole === 'assassin' && rng() < 0.55) {
      const back = alive.filter((h) => h.roleId !== 'tank' && h.roleId !== 'fighter');
      if (back.length > 0) return back[Math.floor(rng() * back.length)];
    }
    const front = alive.filter((h) => h.isFrontLine);
    const pool = front.length > 0 ? front : alive;
    return pool[Math.floor(rng() * pool.length)];
  };

  const applyHitToHero = (
    target: PvpHero,
    rawDmg: number,
    targetTeam: PvpTeamRuntime,
    t: number,
    opts?: { shieldPiercePct?: number; attacker?: PvpHero; attackerTeam?: PvpTeamRuntime },
  ): number => {
    const exposureMult = 1 + targetTeam.spec.formationDmgTakenPenaltyPct / 100;
    const post = Math.max(1, Math.round(rawDmg * exposureMult));
    const clamped = Math.min(target.hp + target.shield, post);
    target.damageTaken += clamped;

    let remToHp = 0;
    let remToShield = clamped;
    const piercePct = opts?.shieldPiercePct ?? 0;
    if (target.shield > 0 && piercePct > 0) {
      const ratio = Math.min(0.8, piercePct / 100);
      remToHp = Math.max(1, Math.round(clamped * ratio));
      remToShield = Math.max(0, clamped - remToHp);
      mechanicsStats.shieldPierceHits += 1;
      pushReplay({
        t,
        type: 'shield_pierce',
        actorId: opts?.attacker?.heroId ?? 'pvp',
        targetIds: [`${target.side}_${target.heroId}`],
        value: remToHp,
      });
    }
    let absorbed = 0;
    if (target.shield > 0 && remToShield > 0) {
      absorbed = Math.min(target.shield, remToShield);
      target.shield -= absorbed;
      remToShield -= absorbed;
    }
    target.damageMitigated += absorbed;
    const hpLoss = remToHp + remToShield;
    let nextHp = Math.max(0, target.hp - hpLoss);

    // Data-driven Undying 3s lethal prevention in 6v6 Arena!
    if (nextHp <= 0 && target.undyingUntil >= t) {
      nextHp = 1;
    } else if (nextHp <= 0 && target.undyingSec > 0 && !target.undyingUsed) {
      nextHp = 1;
      target.undyingUsed = true;
      target.undyingUntil = t + target.undyingSec;
      mechanicsStats.undyingProcs += 1;
      if (target.side === 'atk') {
        pushEvent({
          timeSec: t,
          kind: 'mechanic',
          actorName: target.name,
          text: `[KEBAL MAUT] ${target.name} bertahan 1 HP selama ${target.undyingSec}d!`,
        });
      }
      pushReplay({ t, type: 'undying', actorId: `${target.side}_${target.heroId}`, targetIds: [`${target.side}_${target.heroId}`] });
    }
    const wasAlive = target.hp > 0;
    target.hp = nextHp;

    // Data-driven Thorns True DMG Reflect in 6v6 Arena (no infinite loop: only when attacker is passed!)
    const iaTarget = target.stats.innerArtPassive ?? null;
    const iaThorns = iaTarget && iaTarget.passiveKind === 'thorns_reflect' ? iaTarget.passiveValue : 0;
    const activeThorns = (target.thornsUntil >= t ? target.thornsReflectPct : target.passiveThornsPct) + iaThorns;
    if (activeThorns > 0 && opts?.attacker && opts.attacker.hp > 0 && (clamped > 0 || absorbed > 0)) {
      const reflectDmg = Math.min(
        Math.round(opts.attacker.maxHp * 0.08),
        Math.max(1, Math.round(target.stats.def * (activeThorns / 100) * 0.55)),
      );
      opts.attacker.hp = Math.max(opts.attacker.undyingUntil >= t ? 1 : 0, opts.attacker.hp - reflectDmg);
      target.totalDamage += reflectDmg;
      if (iaThorns > 0) mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
    }

    if (wasAlive && target.hp <= 0) {
      pushReplay({
        t,
        type: 'ko',
        actorId: opts?.attacker ? `${opts.attacker.side}_${opts.attacker.heroId}` : 'pvp',
        targetIds: [`${target.side}_${target.heroId}`],
      });
    } else if (target.hp > 0) {
      target.qi = Math.min(100, target.qi + (target.roleId === 'tank' ? 12 : 5));
      if (
        iaTarget &&
        iaTarget.passiveKind === 'emergency_shield' &&
        target.hp / target.maxHp < 0.4 &&
        t >= target.innerArtCdUntil
      ) {
        const addSh = Math.round(target.maxHp * (iaTarget.passiveValue / 100) * 0.75);
        target.shield = Math.min(Math.round(target.maxHp * 0.48), target.shield + addSh);
        target.innerArtCdUntil = t + 14;
        mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
      }
    }
    return hpLoss;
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
        applyHitToHero(foe, Math.round(fireDmg * 0.55), enemy, t);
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
        const hotBonus = h.hotRegenUntil >= t ? 2.2 : 0;
        const rawRegen = (h.stats.hpRegenPct ?? 0) + hotBonus;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const antiCut = h.antiHealDebuffUntil >= t ? 0.5 : 1.0;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct + (hotBonus > 0 ? 2.2 : 0), rawRegen) * antiCut;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });
      enemy.heroes.forEach((foe) => {
        if (foe.hp > 0 && foe.burnUntil >= t && foe.burnTickDmg > 0) {
          const dot = Math.max(1, Math.round(foe.burnTickDmg));
          applyHitToHero(foe, dot, enemy, t);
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
      const berserkMissing = hero.berserkScaling ? Math.max(0, Math.min(1, 1 - hero.hp / hero.maxHp)) : 0;
      hero.actionTimer = hero.actionInterval * (1 - berserkMissing * 0.18);

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      const isSilenced = hero.silenceUntil >= t;
      if (!isSilenced) {
        if (hero.qi >= 100) slotIdx = 2;
        else if (hero.s2Cd <= 0) slotIdx = 1;
      }

      const skill = kit.skills[slotIdx];
      const primaryTarget = pickTarget(enemy, hero.roleId, Boolean(skill.targetLowestHp));
      if (!primaryTarget) break;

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
        const qiBonus = Math.min(
          COMBAT_EFFECTIVE_CAPS.qiGainPct,
          Math.max(0, (team.spec.qiGainBonusPct ?? 0) + (hero.stats.qiGainPct ?? 0)),
        );
        const qiGain = Math.round(skill.qiGain * (1 + qiBonus / 100));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);
      const damageType: DamageType = skill.damageType === 'true' ? 'true' : hero.damagePath;
      const targetPattern: TargetPattern =
        skill.targetPattern ?? (skill.effect === 'aoe_sweep' ? 'aoe' : 'single');

      const iaPvp = hero.stats.innerArtPassive ?? null;
      if (iaPvp && slotIdx >= 1 && iaPvp.passiveKind === 'war_hymn') {
        team.teamAtkBuffUntil = Math.max(team.teamAtkBuffUntil, t + 5);
        team.teamAtkBuffPct = Math.max(team.teamAtkBuffPct, iaPvp.passiveValue);
        mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
      }
      if (iaPvp && slotIdx === 2 && iaPvp.passiveKind === 'ult_qi_battery') {
        const topDps = [...alive]
          .filter((a) => a !== hero)
          .sort((a, b) => Math.max(b.stats.pAtk, b.stats.mAtk) - Math.max(a.stats.pAtk, a.stats.mAtk))[0];
        if (topDps) {
          topDps.qi = Math.min(100, topDps.qi + iaPvp.passiveValue);
          mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
        }
      }

      if (skill.thornsReflectPct && skill.thornsReflectPct > 0) {
        hero.thornsReflectPct = Math.max(hero.thornsReflectPct, skill.thornsReflectPct);
        hero.thornsUntil = Math.max(hero.thornsUntil, t + 6);
      }
      if (skill.selfHealPct && skill.selfHealPct > 0) {
        const antiCut = hero.antiHealDebuffUntil >= t ? 0.5 : 1.0;
        const selfGain = Math.max(1, Math.round(hero.maxHp * (skill.selfHealPct / 100) * 0.7 * antiCut));
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + selfGain);
        hero.totalHeal += hero.hp - before;
      }
      if (skill.cleanseTeam) {
        alive.forEach((ally) => {
          ally.antiHealDebuffUntil = -1;
          ally.weakenUntil = -1;
        });
      }
      if (skill.hotRegenSec && skill.hotRegenSec > 0) {
        alive.forEach((ally) => {
          ally.hotRegenUntil = Math.max(ally.hotRegenUntil, t + skill.hotRegenSec!);
        });
      }
      if (skill.teamPenBuffPct && skill.teamPenBuffPct > 0) {
        team.teamPenBuffUntil = Math.max(team.teamPenBuffUntil, t + 6);
        team.teamPenBuffPct = Math.max(team.teamPenBuffPct, skill.teamPenBuffPct);
      }
      if (skill.reduceAllyCdSec && skill.reduceAllyCdSec > 0) {
        alive
          .filter((a) => a !== hero && a.s2Cd > 0)
          .sort((a, b) => b.s2Cd - a.s2Cd)
          .slice(0, 2)
          .forEach((a) => {
            a.s2Cd = Math.max(0, a.s2Cd - skill.reduceAllyCdSec!);
          });
      }

      if (skill.effect === 'team_heal') {
        const baseHeal = hero.maxHp * (eff.effectValue / 100) * 0.7 + (hero.stats.spi ?? 0) * 2.5;
        alive.forEach((ally) => {
          ally.antiHealDebuffUntil = -1;
          const emergBoost =
            skill.emergencyHealThreshold && ally.hp / ally.maxHp < skill.emergencyHealThreshold ? 1.35 : 1.0;
          const healMult = Math.max(
            0.25,
            1 +
              (hero.stats.healingPowerPct ?? 0) / 100 +
              (hero.formationCombat.healShieldPct ?? 0) / 100 +
              (ally.stats.healingReceivedPct ?? 0) / 100,
          );
          const healAmt = Math.round(baseHeal * healMult * emergBoost);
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
          const qiFromSeal = hero.formationCombat.healAllyQiBonus ?? 0;
          if (qiFromSeal > 0 && ally.hp > 0) {
            ally.qi = Math.min(100, ally.qi + qiFromSeal);
          }
        });
        if (skill.teamPenBuffPct && slotIdx === 2) {
          team.teamCritBuffUntil = Math.max(team.teamCritBuffUntil, t + 6);
          team.teamCritBuffPct = Math.max(team.teamCritBuffPct, 38);
        }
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
        team.teamCritBuffPct = Math.max(team.teamCritBuffPct, Math.min(50, eff.effectValue || 25));
      } else if (skill.effect === 'burst_window') {
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 5);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, eff.effectValue || 20);
      }

      const aliveFoes = enemy.heroes.filter((f) => f.hp > 0);
      const targets: { foe: PvpHero; mult: number }[] =
        targetPattern === 'aoe'
          ? aliveFoes.map((f) => ({ foe: f, mult: 0.62 }))
          : targetPattern === 'cleave'
            ? [
                { foe: primaryTarget, mult: 1.0 },
                ...aliveFoes.filter((f) => f !== primaryTarget).slice(0, 2).map((f) => ({ foe: f, mult: 0.5 })),
              ]
            : [{ foe: primaryTarget, mult: 1.0 }];

      const heroPrimaryOff = damageType === 'magic' ? hero.stats.mAtk : hero.stats.pAtk;
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.1 + heroPrimaryOff * 0.4
          : skill.scalingStat === 'spi'
            ? (hero.stats.spi ?? 0) * 1.15 + hero.stats.mAtk * 0.45 + hero.stats.hp * 0.14
            : skill.scalingStat === 'hp'
              ? hero.stats.hp * 0.28 + hero.stats.mAtk * 0.45
              : heroPrimaryOff;

      const sealSingleBasicPct =
        targetPattern === 'single' || slotIdx === 0 ? (hero.formationCombat.singleAndBasicPct ?? 0) : 0;
      const sealAoePct =
        targetPattern === 'aoe' || targetPattern === 'cleave' ? (hero.formationCombat.aoeAndReactionPct ?? 0) : 0;
      const skillDmgBonus =
        slotIdx >= 1
          ? 1 + ((hero.stats.skillDmgPct ?? 0) + (hero.formationCombat.skillUltDmgPct ?? 0)) / 100
          : 1.0;
      const skillBucket =
        baseStatVal *
        (eff.multPct / 100) *
        roleProfile.dmgCoef *
        skillDmgBonus *
        (1 + (sealSingleBasicPct + sealAoePct) / 100);
      const ccAmpMult = 1 + (hero.formationCombat.ccDebuffAmpPct ?? 0) / 100;
      const atkBuffPct = team.teamAtkBuffUntil >= t ? team.teamAtkBuffPct : 0;
      const weakenPenaltyMult = hero.weakenUntil >= t ? Math.max(0.7, 1 - hero.weakenAtkPct / 100) : 1.0;
      const berserkPct = skill.berserkScaling || hero.berserkScaling ? Math.round(berserkMissing * 45) : 0;

      let totalHitDmg = 0;
      let triggeredReaction: QiReactionId | null = null;

      for (const { foe, mult: patMult } of targets) {
        if (foe.hp <= 0) continue;
        const foeHpBefore = foe.hp;

        // Data-driven Dispel strips enemy team buffs & chips enemy shield!
        if (skill.dispelEnemyBuffs) {
          let stripped = false;
          if (enemy.teamAtkBuffUntil >= t || enemy.teamCritBuffUntil >= t || enemy.teamPenBuffUntil >= t) {
            enemy.teamAtkBuffUntil = -1;
            enemy.teamCritBuffUntil = -1;
            enemy.teamPenBuffUntil = -1;
            stripped = true;
          }
          if (foe.shield > 0) {
            foe.shield = Math.max(0, Math.round(foe.shield * 0.8));
            stripped = true;
          }
          if (stripped) {
            mechanicsStats.dispelsTriggered += 1;
            pushReplay({ t, type: 'dispel', actorId: `${hero.side}_${hero.heroId}`, targetIds: [`${foe.side}_${foe.heroId}`] });
          }
        }
        if (skill.weakenAtkPct && skill.weakenAtkPct > 0) {
          foe.weakenUntil = Math.max(foe.weakenUntil, t + 6);
          foe.weakenAtkPct = Math.max(foe.weakenAtkPct, Math.min(40, Math.round(skill.weakenAtkPct * ccAmpMult)));
        }
        if (skill.vulnerabilityPct && skill.vulnerabilityPct > 0) {
          foe.vulnerabilityUntil = Math.max(foe.vulnerabilityUntil, t + 6);
          foe.vulnerabilityPct = Math.max(
            foe.vulnerabilityPct,
            Math.min(45, Math.round(skill.vulnerabilityPct * ccAmpMult)),
          );
        }

        // PvP 6v6 Guardrail: 4.5s CC Immunity Window after Bind / Silence!
        const foeWasCcImmune = t < foe.ccImmuneUntil;
        let foeHardCcUntil = -1;

        if (skill.dualShred) {
          foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 7);
          foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 7);
          foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 7);
        } else if (skill.effect === 'armor_break') {
          foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 7);
          if (damageType === 'magic') foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 7);
          else foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 7);
        } else if (skill.effect === 'bind') {
          if (foeWasCcImmune) {
            mechanicsStats.ccImmunityBlocks += 1;
            pushReplay({ t, type: 'cc_immune', actorId: `${foe.side}_${foe.heroId}`, targetIds: [`${hero.side}_${hero.heroId}`] });
          } else {
            const dur = Math.min(2.5, (skill.effectValue ?? 2) * ccAmpMult);
            foe.bindUntil = Math.max(foe.bindUntil, t + dur);
            foeHardCcUntil = Math.max(foeHardCcUntil, foe.bindUntil);
            team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4);
            team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
          }
        }
        if (skill.silenceSec && skill.silenceSec > 0) {
          if (foeWasCcImmune) {
            if (skill.effect !== 'bind') {
              mechanicsStats.ccImmunityBlocks += 1;
              pushReplay({ t, type: 'cc_immune', actorId: `${foe.side}_${foe.heroId}`, targetIds: [`${hero.side}_${hero.heroId}`] });
            }
          } else {
            const silDur = Math.min(3.0, skill.silenceSec * ccAmpMult);
            foe.silenceUntil = Math.max(foe.silenceUntil, t + silDur);
            foeHardCcUntil = Math.max(foeHardCcUntil, foe.silenceUntil);
          }
        }
        if (foeHardCcUntil > t) {
          foe.ccImmuneUntil = Math.max(foe.ccImmuneUntil, foeHardCcUntil + 4.5);
        }

        // PvP 6v6 Guardrail: pvpCap on Qi Drain (max 25 Qi per skill!)
        if (skill.qiDrain && skill.qiDrain > 0 && foe.qi > 0) {
          const drained = Math.min(foe.qi, Math.min(25, skill.qiDrain));
          foe.qi = Math.max(0, foe.qi - drained);
          mechanicsStats.qiDrainedTotal += drained;
          const xfer = Math.max(2, Math.round(drained * 0.35));
          alive.forEach((ally) => {
            if (ally !== hero) ally.qi = Math.min(100, ally.qi + xfer);
          });
          pushReplay({ t, type: 'qi_drain', actorId: `${hero.side}_${hero.heroId}`, targetIds: [`${foe.side}_${foe.heroId}`], value: drained });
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
            reactionMult =
              QI_REACTIONS[react].damageMult *
              (1 + ((hero.formationCombat.aoeAndReactionPct ?? 0) + team.synergyReactionDmgPct) / 100);
            if (react === 'uap_meleleh') foe.shield = 0;
            else if (react === 'pecah_zirah') {
              foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 8);
              foe.pDefShredUntil = Math.max(foe.pDefShredUntil, t + 8);
              foe.mDefShredUntil = Math.max(foe.mDefShredUntil, t + 8);
            } else if (react === 'guntur_murka') {
              if (t >= foe.ccImmuneUntil) {
                foe.bindUntil = Math.max(foe.bindUntil, t + 1.5);
                foe.ccImmuneUntil = Math.max(foe.ccImmuneUntil, t + 1.5 + 4.5);
              } else {
                mechanicsStats.ccImmunityBlocks += 1;
              }
              team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4.5);
              team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
            } else if (react === 'api_neraka') {
              foe.burnStacks = Math.min(5, foe.burnStacks + 1);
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

        if (skill.applyBurn) {
          foe.burnStacks = Math.min(5, foe.burnStacks + 1);
          foe.burnUntil = Math.max(foe.burnUntil, t + 6);
          foe.burnTickDmg = Math.max(foe.burnTickDmg, Math.round(hero.stats.mAtk * (0.28 + foe.burnStacks * 0.14)));
        }

        let shieldShatterBonusPct = 0;
        if (skill.shieldShatter && foe.shield > 0) {
          foe.shield = 0;
          shieldShatterBonusPct = 35;
          mechanicsStats.shieldsShattered += 1;
          pushReplay({ t, type: 'shield_shatter', actorId: `${hero.side}_${hero.heroId}`, targetIds: [`${foe.side}_${foe.heroId}`] });
        }

        const foeHpRatio = foe.hp / Math.max(1, foe.maxHp);
        const roleExec = roleProfile.executeThreshold > 0 && foeHpRatio <= roleProfile.executeThreshold ? roleProfile.executeBonusPct : 0;
        const sealExecPct = foeHpRatio <= 0.4 ? (hero.formationCombat.executeDmgPct ?? 0) : 0;
        const execPct = (skill.effect === 'execute' && foeHpRatio <= 0.45 ? (eff.effectValue || 30) : 0) + roleExec + sealExecPct;
        const frozenBonus = skill.bonusDmgVsFrozenPct && foe.bindUntil >= t ? skill.bonusDmgVsFrozenPct : 0;
        const isFoeDebuffed =
          foe.armorBreakUntil >= t ||
          foe.pDefShredUntil >= t ||
          foe.mDefShredUntil >= t ||
          foe.vulnerabilityUntil >= t ||
          foe.bindUntil >= t ||
          foe.silenceUntil >= t ||
          foe.burnUntil >= t ||
          foe.weakenUntil >= t;
        const sealDebuffBonusPct = isFoeDebuffed ? (hero.formationCombat.debuffedTargetDmgPct ?? 0) : 0;
        let iaPvpDmgPct = 0;
        let iaPvpCritBonus = 0;
        if (iaPvp) {
          if (iaPvp.passiveKind === 'execute_adaptive' && foeHpRatio <= 0.45) iaPvpDmgPct += iaPvp.passiveValue;
          else if (iaPvp.passiveKind === 'high_hp_crit' && hero.hp / hero.maxHp >= 0.7) {
            iaPvpDmgPct += 8;
            iaPvpCritBonus += iaPvp.passiveValue;
          } else if (iaPvp.passiveKind === 'low_hp_fury' && hero.hp / hero.maxHp <= 0.6) iaPvpDmgPct += iaPvp.passiveValue;
          else if (iaPvp.passiveKind === 'debuff_adaptive_dmg' && isFoeDebuffed) iaPvpDmgPct += iaPvp.passiveValue;
          else if (iaPvp.passiveKind === 'shield_breaker_amp' && foe.shield > 0) iaPvpDmgPct += iaPvp.passiveValue;
          if (iaPvpDmgPct > 0) mechanicsStats.innerArtProcs = (mechanicsStats.innerArtProcs ?? 0) + 1;
        }
        const dmgPctBucket =
          1 +
          (atkBuffPct + execPct + berserkPct + frozenBonus + shieldShatterBonusPct + sealDebuffBonusPct + iaPvpDmgPct) /
            100;

        const netCrit = Math.max(0, hero.stats.crit);
        const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
        const isCrit = rng() * 100 < critChance;
        const assassinOverflow =
          hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
            ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
            : 0;
        const effCritDmg = Math.max(
          COMBAT_EFFECTIVE_CAPS.critDmgMin,
          hero.stats.critDmg +
            (team.teamCritBuffUntil >= t ? team.teamCritBuffPct : 0) +
            assassinOverflow +
            hero.spdOverflowCritDmg +
            iaPvpCritBonus,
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
        const rawPen = Math.max(0, hero.stats.armorPen + (team.teamPenBuffUntil >= t ? team.teamPenBuffPct : 0));
        const effPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, rawPen);
        const effRed = Math.min(COMBAT_EFFECTIVE_CAPS.dmgRed, Math.max(0, targetRed - rawPen * 0.4));

        let relevantFoeDef = damageType === 'magic' ? foe.stats.mDef : foe.stats.pDef;
        if (damageType === 'magic' && skill.ignoreMDefPct && skill.ignoreMDefPct > 0) {
          relevantFoeDef = Math.round(relevantFoeDef * (1 - Math.min(60, skill.ignoreMDefPct) / 100));
        }
        const isDefShred = damageType === 'magic' ? foe.mDefShredUntil >= t : foe.pDefShredUntil >= t;
        const brokenDef = relevantFoeDef * (isDefShred || foe.armorBreakUntil >= t ? 0.68 : 1);
        const defMit = damageType === 'true' ? 0 : computeDefMitigation(brokenDef, Math.max(200, heroPrimaryOff * 1.1), effPen);
        const defPenBucket = damageType === 'true' ? 1.0 : Math.max(0.22, (1 - effRed / 100) * (1 - defMit));

        const thunderExtraBurst =
          team.spec.artifactId === 'thunder_banner' && team.burstWindowUntil >= t
            ? 18 + Math.max(0, team.spec.artifactLevel - 1) * 2
            : 0;
        if (thunderExtraBurst > 0) team.artifactTriggers += 1;
        const burstPct =
          (team.burstWindowUntil >= t ? team.burstWindowBonusPct : 0) +
          (foe.vulnerabilityUntil >= t ? foe.vulnerabilityPct : 0) +
          thunderExtraBurst;
        const finalDmgBucket = 1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100;

        const pvpScaleDamp = 1 / (1 + Math.max(0, Math.log10(Math.max(1000, heroPrimaryOff) / 1000)) * 1.22);
        const preMitPvp =
          skillBucket *
          weakenPenaltyMult *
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
          (skill.trueDmgPct ?? 0) +
            (damageType !== 'true'
              ? (hero.formationCombat.trueDmgAdaptivePct ?? hero.formationCombat.trueDmgPhysPct ?? 0)
              : 0),
        );
        // PvP 6v6 Guardrail: pvpCap Execute True DMG <= 22% target Max HP & True %MaxHP <= 4% target Max HP!
        const rawTrueSlice = truePct > 0 ? Math.max(1, Math.round(preMitPvp * (truePct / 100))) : 0;
        const trueSlice = Math.min(rawTrueSlice, Math.round(foe.maxHp * 0.22));
        const maxHpTruePvp =
          skill.trueMaxHpPct && skill.trueMaxHpPct > 0
            ? Math.min(Math.round(foe.maxHp * (skill.trueMaxHpPct / 100)), Math.round(foe.maxHp * 0.04))
            : 0;
        const finalDamage = normalPvp + trueSlice + maxHpTruePvp;

        const iaPvpPierce = iaPvp && iaPvp.passiveKind === 'ult_shield_pierce' && slotIdx >= 1 ? iaPvp.passiveValue : 0;
        applyHitToHero(foe, finalDamage, enemy, t, {
          shieldPiercePct: Math.min(80, (skill.shieldPiercePct ?? 0) + iaPvpPierce),
          attacker: hero,
          attackerTeam: team,
        });
        hero.totalDamage += finalDamage;
        totalHitDmg += finalDamage;

        if (skill.detonateBurn && foe.burnUntil >= t && foe.burnTickDmg > 0 && foe.hp > 0) {
          const remTicks = Math.max(1, Math.ceil(foe.burnUntil - t));
          const detDmg = Math.min(Math.round(foe.maxHp * 0.25), Math.max(1, Math.round(remTicks * foe.burnTickDmg * 1.15)));
          foe.burnUntil = -1;
          foe.burnStacks = 0;
          foe.burnTickDmg = 0;
          applyHitToHero(foe, detDmg, enemy, t);
          hero.totalDamage += detDmg;
          totalHitDmg += detDmg;
          mechanicsStats.burnsDetonated += 1;
          pushReplay({ t, type: 'detonate', actorId: `${hero.side}_${hero.heroId}`, targetIds: [`${foe.side}_${foe.heroId}`], value: detDmg });
        }

        if (skill.resetOnKill && foeHpBefore > 0 && foe.hp <= 0) {
          hero.s2Cd = 0;
          hero.qi = Math.min(100, hero.qi + 35);
          mechanicsStats.killResets += 1;
        }
      }

      if (skill.qiPerTargetHit && skill.qiPerTargetHit > 0 && targets.length > 0) {
        hero.qi = Math.min(100, hero.qi + skill.qiPerTargetHit * targets.length);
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
    mechanicsStats,
    replayEvents,
  };
}
