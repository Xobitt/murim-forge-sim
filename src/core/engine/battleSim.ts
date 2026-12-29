import type {
  ArtifactId,
  BattleHeroSummary,
  BattleSimReport,
  BattleTimelineEvent,
  EnemyResistances,
  GameState,
  HeroComputedStats,
  QiElement,
  QiReactionId,
  SquadId,
} from '../types';
import { HERO_MAP } from './constants';
import { ARTIFACT_MAP, getSquadArtifact } from './progression';
import { COMBAT_EFFECTIVE_CAPS, computeDefMitigation, getRoleCombatProfile } from './roleStats';
import {
  QI_REACTIONS,
  QI_REACTION_COOLDOWN_SEC,
  SKILL_KIT_MAP,
  calcSectLegionBonus,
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

export interface BattleWaveSpec {
  label: string;
  enemyName: string;
  hp: number;
  atk: number;
  shield?: number;
  isBoss?: boolean;
}

export interface BattleSimInput {
  mode: 'dungeon' | 'abyss' | 'boss' | 'raid';
  title: string;
  state: GameState;
  heroIds: string[];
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
  qiElement: QiElement;
  stars: number;
  stats: HeroComputedStats;
  skillLevels: [number, number, number];
  maxHp: number;
  hp: number;
  shield: number;
  qi: number;
  s2Cd: number;
  actionTimer: number;
  actionInterval: number;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
  ultimatesCast: number;
  reactionsTriggered: number;
}

function getHeroRole(heroId: string) {
  return HERO_MAP[heroId]?.roleId ?? 'fighter';
}

/**
 * Pure Deterministic Battle Timeline Engine (0.5s fixed step, max 60s):
 * Damage Buckets:
 *   BaseStat (ATK/DEF/HP)
 *   × Skill%
 *   × (1 + DMG% + Boss%)
 *   × CritMult (vs Anti-Crit + Super Crit)
 *   × DEF/Penetrasi (vs Enemy Zirah & Armor Break)
 *   × Reaksi Qi (5 Genshin-inspired Murim Qi Reactions, 2.5s CD)
 *   × Final DMG (Burst Window + Bind + Formation Matchup + Sect Legion)
 */
export function runBattleSimulation(input: BattleSimInput): BattleSimReport {
  const rng = input.rng ?? createSeededRng(input.seed ?? 1337);
  const legion = calcSectLegionBonus(input.state);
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

  // Note: Sect Legion stats (atkPct, hpPct, crit, critDmg, dmgRed, armorPen, acc, lifesteal, finalDmgPct)
  // are ALREADY included in `input.heroStatsMap[id]` via `computeHeroStats()` (0 double-counting!).
  // Only `legion.qiGainPct` (not stored on HeroComputedStats) is applied directly inside the simulation loop.
  const squad: SimHero[] = input.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(input.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const baseSt = input.heroStatsMap[id];
      const stats: HeroComputedStats = {
        ...baseSt,
        atk: Math.round(baseSt.atk * (1 + input.formationAtkPct / 100) * qiPillMult * abyssMult),
        hp: Math.round(baseSt.hp * (1 + input.formationHpPct / 100) * qiPillMult * abyssMult),
        // Preserve full UNCAPPED Raw Stats; Enemy Counter-Stats are subtracted BEFORE COMBAT_EFFECTIVE_CAPS!
        crit: Math.max(0, baseSt.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, baseSt.critDmg + input.formationCritDmgPct),
        dmgRed: Math.max(0, baseSt.dmgRed + input.formationDmgRedPct + (input.useQiPill ? 8 : 0)),
        eva: Math.max(0, baseSt.eva),
        lifesteal: Math.max(0, baseSt.lifesteal),
        armorPen: Math.max(0, baseSt.armorPen),
        acc: Math.max(100, baseSt.acc),
      };
      const maxHp = Math.max(200, stats.hp * 2);
      // Faster SPD acts more frequently (between 1.0s and 2.0s)
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      return {
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        qiElement: hero.qiElement,
        stars: Math.max(1, input.state.heroAwakening?.[id]?.stars ?? 1),
        stats,
        skillLevels: getHeroSkillLevels(input.state, id),
        maxHp,
        hp: maxHp,
        shield: 0,
        qi: 20, // Slight starting Qi so early rotations feel snappy
        s2Cd: 0.5,
        actionTimer: 0.5,
        actionInterval,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
      };
    });

  const timeline: BattleTimelineEvent[] = [];
  const reactionBreakdown: Partial<Record<QiReactionId, number>> = {};
  let totalReactions = 0;
  let artifactTriggers = 0;
  let artifactTotalDamage = 0;
  let thunderWindowCountedUntil = -1;

  let waveIdx = 0;
  const activeWaves =
    input.waves.length > 0
      ? input.waves
      : [{ label: 'Boss', enemyName: input.title, hp: 50000, atk: 120, isBoss: true }];

  const isUnlimited = Boolean(input.unlimitedHp);
  const barHp = Math.max(10_000, Math.round(input.barHp ?? activeWaves[0].hp));
  let enemyHp = isUnlimited ? barHp : activeWaves[0].hp;
  let enemyMaxHp = isUnlimited ? barHp : activeWaves[0].hp;
  let cumulativeUnlimitedDmg = 0;
  let barsBroken = 0;
  let maxEnragePhase = 0;
  let enemyShield = activeWaves[0].shield ?? 0;
  let enemyAura: QiElement | null = null;
  let reactionCd = 0;
  let armorBreakUntil = -1;
  let bindUntil = -1;
  let burstWindowUntil = -1;
  let burstWindowBonusPct = 0;
  let burnUntil = -1;
  let burnTickDmg = 0;
  let burnSourceHeroId: string | null = null;
  let enemyAttackTimer = 2.0;
  let bossAttackCount = 0;

  let teamAtkBuffUntil = -1;
  let teamCritBuffUntil = -1;
  let supportDmgBuffUntil = -1;
  let teamDebuffActiveUntil = -1;

  /** Applies Healer healing with Healing Power% + Target Healing Received% - Enemy Anti-Heal, Overheal -> Shield, & Cleanse */
  const applySupportHeal = (healer: SimHero, target: SimHero, rawHeal: number, cleanse = false, enemyAntiHeal = 0) => {
    const profile = getRoleCombatProfile(healer.roleId);
    const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
    const effAntiHeal = Math.max(
      0,
      Math.round(enemyAntiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100)),
    );
    const healMult = Math.max(
      0.15,
      1 +
        (healer.stats.healingPowerPct ?? 0) / 100 +
        (target.stats.healingReceivedPct ?? 0) / 100 -
        effAntiHeal / 100,
    );
    const total = Math.max(1, Math.round(rawHeal * healMult));
    const missing = Math.max(0, target.maxHp - target.hp);
    const directHeal = Math.min(missing, total);
    target.hp += directHeal;
    let effectiveRecord = directHeal;

    // Tabib Overheal converts into Shield up to 35% of target's Max HP!
    const overflow = Math.max(0, total - directHeal);
    if (overflow > 0 && profile.overhealShieldCapPct > 0) {
      const maxShield = Math.round(target.maxHp * (profile.overhealShieldCapPct / 100));
      const addedShield = Math.max(0, Math.min(overflow, maxShield - target.shield));
      if (addedShield > 0) {
        target.shield += addedShield;
        effectiveRecord += addedShield;
      }
    }
    if (cleanse) {
      teamDebuffActiveUntil = -1;
    }
    healer.totalHeal += effectiveRecord;
  };

  timeline.push({
    timeSec: 0,
    kind: 'wave',
    actorName: activeWaves[0].enemyName,
    text: `${activeWaves[0].label}: ${activeWaves[0].enemyName} menghadang regu [${input.formationName}]!`,
  });

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 56) timeline.push(ev);
  };

  let victory = false;
  let endTime = maxTime;

  const applyEnemyDamage = (dmg: number, atTime: number, enemyName: string) => {
    if (!isUnlimited && victory) return;
    let rem = dmg;
    if (enemyShield > 0) {
      const abs = Math.min(enemyShield, rem);
      enemyShield -= abs;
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
            actorName: enemyName,
            text: `Bar Pecah #${barsBroken}! ${enemyName} memasuki Fase Murka ×${maxEnragePhase} (+${maxEnragePhase * 15}% ATK, +${maxEnragePhase * 8}% Counter-Stat)!`,
          });
        }
      }
      enemyHp = barHp - (cumulativeUnlimitedDmg % barHp);
      if (enemyHp <= 0) enemyHp = barHp;
    } else {
      enemyHp = Math.max(0, enemyHp - rem);
      if (enemyHp <= 0) {
        if (input.mode === 'boss' || waveIdx + 1 >= activeWaves.length) {
          victory = true;
          endTime = atTime;
        } else {
          waveIdx += 1;
          const nextW = activeWaves[waveIdx];
          enemyHp = nextW.hp;
          enemyMaxHp = nextW.hp;
          enemyShield = nextW.shield ?? 0;
          enemyAura = null;
          pushEvent({
            timeSec: atTime,
            kind: 'wave',
            actorName: nextW.enemyName,
            text: `${nextW.label}: ${nextW.enemyName} memasuki arena!`,
          });
        }
      }
    }
  };

  for (let t = dt; t <= maxTime + 1e-6; t = Math.round((t + dt) * 10) / 10) {
    const aliveHeroes = squad.filter((h) => h.hp > 0);
    if (aliveHeroes.length === 0) {
      victory = false;
      endTime = t;
      break;
    }

    const curWave = activeWaves[waveIdx];
    reactionCd = Math.max(0, reactionCd - dt);

    // Enrage-scaled Counter-Stats for Unlimited HP World Boss (capped at 30 stacks so stale barHp can never overflow!)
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

    // Every 1.0s: Passive HP Regen (hpRegenPct, non-lifesteal sustain) & Api Neraka DoT tick (credited to actual burn source!)
    if (Math.abs((t * 10) % 10) < 0.01) {
      const asuraCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
      const effAntiHealSec = Math.max(
        0,
        Math.round(activeRes.antiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraCut) / 100)),
      );
      aliveHeroes.forEach((h) => {
        const rawRegen = h.stats.hpRegenPct ?? 0;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct, Math.max(0, rawRegen - effAntiHealSec * 0.04));
        if (effRegen <= 0) return;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });

      if (burnUntil >= t && !victory && (isUnlimited || enemyHp > 0)) {
        const dot = Math.max(1, Math.round(burnTickDmg));
        applyEnemyDamage(dot, t, curWave.enemyName);
        const burnCredit = squad.find((h) => h.heroId === burnSourceHeroId) ?? aliveHeroes[0];
        if (burnCredit) burnCredit.totalDamage += dot;
      }
    }
    if (victory) break;

    // Active Squad Artifact Battle Effects (Pusaka Regu — recorded neutrally so Tank slot-1 DPS is never inflated!)
    if (squadArtifact && !victory && (isUnlimited || enemyHp > 0)) {
      const artId = squadArtifact.def.id;
      const artLv = squadArtifact.level;
      if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
        const avgAtk = aliveHeroes.reduce((s, h) => s + h.stats.atk, 0) / aliveHeroes.length;
        const fireDmg = Math.max(1, Math.round(avgAtk * (1.8 + artLv * 0.28)));
        applyEnemyDamage(fireDmg, t, curWave.enemyName);
        // Credit Artifact AoE to the highest-ATK alive DPS so Tank slot 1 is never padded while sum(heroSummaries) === totalDamage!
        const topAtkHero = [...aliveHeroes].sort((a, b) => b.stats.atk - a.stats.atk)[0];
        if (topAtkHero) topAtkHero.totalDamage += fireDmg;
        else artifactTotalDamage += fireDmg;
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          damage: fireDmg,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menyemburkan api AoE (${fireDmg.toLocaleString('id-ID')} DMG)!`,
        });
      } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
        aliveHeroes.forEach((ally) => {
          ally.qi = Math.min(100, ally.qi + 15);
          ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * (0.14 + artLv * 0.015)));
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} membangkitkan Perisai Tim & +15 Qi seluruh regu!`,
        });
      } else if (artId === 'sky_mirror' && t > 0 && Math.abs((t - 5) % 15) < 0.01) {
        armorBreakUntil = Math.max(armorBreakUntil, t + 8);
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} memicu Retak Zirah (-25% DEF musuh, 8d)!`,
        });
      } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
        aliveHeroes.forEach((ally) => {
          const healRecvMult = 1 + (ally.stats.healingReceivedPct ?? 0) / 100;
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.1 + artLv * 0.012) * healRecvMult));
          ally.totalHeal += ally.hp - before;
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menekan Anti-Heal & memulihkan regu!`,
        });
      }
    }

    // Heroes act on their SPD cadence
    for (const hero of aliveHeroes) {
      hero.s2Cd = Math.max(0, hero.s2Cd - dt);
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      if (victory) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      // Priority: S3 Ultimate (100 Qi) > S2 Active (off CD) > S1 Basic
      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) slotIdx = 2;
      else if (hero.s2Cd <= 0) slotIdx = 1;

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      // ★3 S2 Evolution (-1s CD, +15% mult, +25% effect) & ★5 S3 Ultimate Evolution (+25% mult, +25% effect)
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
        const qiGainBonus = (legion.qiGainPct + (hero.stats.qiGainPct ?? 0)) / 100;
        const qiGain = Math.round(skill.qiGain * (1 + qiGainBonus));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);

      // Apply team utility effects (Role-Scaled Healer Overheal Shield + Cleanse + +25% Team DMG Buff, Shield, Controller Debuffs)
      if (skill.effect === 'team_heal') {
        const spiBonus = (hero.stats.spi ?? 0) * 3.5;
        const healBase = Math.round(hero.maxHp * (eff.effectValue / 100) + spiBonus);
        aliveHeroes.forEach((ally) => {
          applySupportHeal(hero, ally, healBase, true, activeRes.antiHeal);
        });
        if (roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'team_shield') {
        const vitShieldBonus = hero.roleId === 'tank' ? (hero.stats.vit ?? 0) * 3.5 : 0;
        const shieldBase = Math.round(
          (hero.maxHp * (eff.effectValue / 100) + vitShieldBonus + (hero.stats.spi ?? 0) * 2.5) *
            (1 + (hero.stats.healingPowerPct ?? 0) / 100),
        );
        const capPct = hero.roleId === 'support' ? 0.35 : hero.roleId === 'tank' ? 0.3 : 0.2;
        aliveHeroes.forEach((ally) => {
          const cap = Math.round(ally.maxHp * capPct);
          const before = ally.shield;
          ally.shield = Math.max(ally.shield, Math.min(cap, shieldBase));
          if (hero.roleId === 'support') {
            hero.totalHeal += Math.max(0, ally.shield - before);
          }
        });
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'atk_buff') {
        teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 6);
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'crit_buff') {
        teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
      } else if (skill.effect === 'armor_break') {
        const ext = (hero.stats.effectAccPct ?? 0) >= 35 ? 2 : 0;
        armorBreakUntil = Math.max(armorBreakUntil, t + 7 + ext);
      } else if (skill.effect === 'bind') {
        const effAcc = hero.stats.effectAccPct ?? 0;
        const bindDur = (skill.effectValue ?? 2) + (effAcc >= 65 ? 1.0 : effAcc >= 30 ? 0.5 : 0);
        bindUntil = Math.max(bindUntil, t + bindDur);
        armorBreakUntil = Math.max(armorBreakUntil, t + 7);
        enemyAttackTimer = Math.max(enemyAttackTimer, 1.5); // Interrupts Boss attack cadence!
        burstWindowUntil = Math.max(burstWindowUntil, t + 4);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: hero.name,
          text: `${hero.name} mengunci ${curWave.enemyName} (Stun + Retak Zirah -30% DEF + Burst +20%)!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      } else if (skill.effect === 'burst_window') {
        burstWindowUntil = Math.max(burstWindowUntil, t + 5);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, eff.effectValue || 20);
      }

      // Support S1 Basic Attack also channels a Qi Mend pulse to the most injured ally (Overheal -> Shield!)
      if (hero.roleId === 'support' && slotIdx === 0) {
        const lowest = [...aliveHeroes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (lowest) {
          const mendBase = Math.round(hero.maxHp * 0.065 + (hero.stats.spi ?? 0) * 1.6);
          applySupportHeal(hero, lowest, mendBase, false, activeRes.antiHeal);
        }
      }

      // Compute Qi Element application & Qi Reaction (2.5s cooldown)
      let reactionMult = 1.0;
      let triggeredReaction: QiReactionId | null = null;
      if (skill.appliesQi) {
        const react = reactionCd <= 0 ? resolveQiReaction(enemyAura, hero.qiElement) : null;
        if (react) {
          triggeredReaction = react;
          enemyAura = null;
          reactionCd = QI_REACTION_COOLDOWN_SEC;
          hero.reactionsTriggered += 1;
          totalReactions += 1;
          reactionBreakdown[react] = (reactionBreakdown[react] ?? 0) + 1;
          const rDef = QI_REACTIONS[react];
          // Penghancur/Mage gets 1.25x Qi Reaction multiplier!
          reactionMult = rDef.damageMult * roleProfile.reactionBonusMult;

          if (react === 'uap_meleleh') {
            enemyShield = 0;
          } else if (react === 'pecah_zirah') {
            armorBreakUntil = Math.max(armorBreakUntil, t + 8);
          } else if (react === 'guntur_murka') {
            bindUntil = Math.max(bindUntil, t + 2);
            burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
            burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
          } else if (react === 'api_neraka') {
            burnUntil = Math.max(burnUntil, t + 6);
            burnTickDmg = Math.max(burnTickDmg, hero.stats.atk * 0.75 * roleProfile.dmgCoef);
            burnSourceHeroId = hero.heroId;
          } else if (react === 'resonansi_giok') {
            aliveHeroes.forEach((ally) => {
              ally.qi = Math.min(100, ally.qi + 20);
              ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * 0.12));
            });
          }
        } else {
          enemyAura = hero.qiElement;
        }
      }

      // Compute Separated Damage Buckets with strict 6-Role Damage Coefficients
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.1 + hero.stats.atk * 0.4
          : skill.scalingStat === 'hp'
            ? hero.stats.hp * 0.28 + hero.stats.atk * 0.45
            : hero.stats.atk;

      // Bucket 1: BaseStat × Skill% × Role Damage Coefficient × Skill DMG% (on S2/S3)
      const skillDmgBonus = slotIdx >= 1 ? 1 + (hero.stats.skillDmgPct ?? 0) / 100 : 1.0;
      const skillBucket = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;

      // Bucket 2: (1 + DMG% + Boss% + Execute + Support +25% DMG Buff)
      const atkBuffPct = (teamAtkBuffUntil >= t ? 22 : 0) + (supportDmgBuffUntil >= t ? 25 : 0);
      const bossPct = curWave.isBoss ? hero.stats.bossDmg : 0;
      const enemyHpRatio = enemyHp / Math.max(1, enemyMaxHp);
      const roleExecPct =
        roleProfile.executeThreshold > 0 && enemyHpRatio <= roleProfile.executeThreshold
          ? roleProfile.executeBonusPct
          : 0;
      const skillExecPct =
        skill.effect === 'execute' && enemyHpRatio <= 0.45 ? (eff.effectValue || 30) : 0;
      const aoePct = skill.effect === 'aoe_sweep' && !curWave.isBoss ? (eff.effectValue || 25) : 0;
      const berserkPct = hero.heroId === 'lei_gang' && hero.hp / hero.maxHp < 0.6 ? 22 : 0;
      const dmgPctBucket = 1 + (atkBuffPct + bossPct + roleExecPct + skillExecPct + aoePct + berserkPct) / 100;

      // Bucket 3: Raw Stat vs Enemy Counter-Stat -> Effective Combat Ceiling
      // Overstacking CRIT > 100% counters Enemy Anti-Crit; Assassin excess > 100% converts 0.5x to Crit DMG!
      const netCrit = Math.max(0, hero.stats.crit - activeRes.critRes);
      const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
      const isCrit = rng() * 100 < critChance;
      const assassinOverflowCritDmg =
        hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
          ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
          : 0;
      const effCritDmg = Math.max(
        COMBAT_EFFECTIVE_CAPS.critDmgMin,
        hero.stats.critDmg + (teamCritBuffUntil >= t ? 25 : 0) + assassinOverflowCritDmg,
      );
      const critBucket = isCrit ? effCritDmg / 100 : 1.0;

      // Bucket 4: Accuracy vs Evasion
      const hitChance = Math.max(30, Math.min(100, hero.stats.acc - activeRes.eva));
      const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

      // Bucket 5: DEF / Penetrasi (Armor Break -30% enemy Zirah + Effective Armor Pen <= 85%)
      const brokenEnemyRed =
        armorBreakUntil >= t
          ? Math.max(0, Math.round(activeRes.dmgRed * 0.7 - 10))
          : activeRes.dmgRed;
      const effArmorPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
      const effEnemyRed = Math.max(0, brokenEnemyRed - effArmorPen);
      const shatterPct =
        effArmorPen > brokenEnemyRed
          ? Math.min(25, (effArmorPen - brokenEnemyRed) * 0.3)
          : 0;
      const defPenBucket = Math.max(0.3, 1 - Math.min(65, effEnemyRed) / 100) * (1 + shatterPct / 100);

      // Bucket 6: Reaksi Qi
      const reactionBucket = reactionMult;

      // Bucket 7: Final DMG (Thunder Banner counts 1 trigger per Burst Window, not per Hero hit!)
      const thunderExtraBurst =
        squadArtifact?.def.id === 'thunder_banner' && burstWindowUntil >= t
          ? 18 + (squadArtifact.level - 1) * 2
          : 0;
      if (thunderExtraBurst > 0 && t > thunderWindowCountedUntil) {
        artifactTriggers += 1;
        thunderWindowCountedUntil = burstWindowUntil;
      }
      const burstPct = (burstWindowUntil >= t ? burstWindowBonusPct : 0) + thunderExtraBurst;
      const finalDmgBucket =
        input.matchupMult *
        teamBossMult *
        (1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100);

      const finalDamage = Math.max(
        1,
        Math.round(skillBucket * dmgPctBucket * critBucket * hitBucket * defPenBucket * reactionBucket * finalDmgBucket),
      );

      // Apply damage against enemy shield then HP (or multi-bar in Unlimited HP mode)
      applyEnemyDamage(finalDamage, t, curWave.enemyName);
      hero.totalDamage += finalDamage;

      // Lifesteal sustain: Raw Lifesteal - Enemy Anti-Heal, THEN capped at 25% effective!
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
        const leach = Math.round((finalDamage * netLifesteal) / 340);
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + leach);
        hero.totalHeal += hero.hp - before;
      }

      if (triggeredReaction) {
        const rDef = QI_REACTIONS[triggeredReaction];
        pushEvent({
          timeSec: t,
          kind: 'reaction',
          actorName: hero.name,
          reactionId: triggeredReaction,
          damage: finalDamage,
          text: `[${rDef.name}!] ${hero.name} memicu ${rDef.elementsLabel} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      } else if (slotIdx === 2) {
        pushEvent({
          timeSec: t,
          kind: 'ultimate',
          actorName: hero.name,
          damage: finalDamage,
          text: `[ULT] ${hero.name} melepaskan ${skill.name}${skill.effect === 'team_heal' ? ' (Heal Regu!)' : ` (${finalDamage.toLocaleString('id-ID')} DMG)`}!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      }

      if (victory) break;
    }

    if (victory) break;

    // Enemy retaliation (paused while Bound/Stunned! Aggro-weighted targeting + Standard RPG DEF Mitigation + Boss AoE Pressure)
    if (bindUntil < t && (isUnlimited || enemyHp > 0)) {
      enemyAttackTimer -= dt;
      if (enemyAttackTimer <= 0) {
        enemyAttackTimer = curWave.isBoss ? 2.0 : 2.5;
        bossAttackCount += 1;

        const enrageAtkMult = isUnlimited ? 1 + Math.min(30, maxEnragePhase) * 0.15 : 1;
        const exposureMult = 1 + input.formationDmgTakenPenaltyPct / 100;
        const enemyScaleK = Math.max(150, curWave.atk * enrageAtkMult * 1.4);

        const dealEnemyHit = (target: SimHero, atkMult: number) => {
          const effEva = Math.min(
            COMBAT_EFFECTIVE_CAPS.eva,
            Math.max(0, target.stats.eva - (activeRes.acc ?? 0)),
          );
          if (rng() * 100 < effEva * 0.65) return;
          const effRed = Math.min(
            COMBAT_EFFECTIVE_CAPS.dmgRed,
            Math.max(0, target.stats.dmgRed - (activeRes.armorPen ?? 0)),
          );
          const defMit = computeDefMitigation(target.stats.def, enemyScaleK, (activeRes.armorPen ?? 0) * 0.5);
          const effBlock = Math.min(
            COMBAT_EFFECTIVE_CAPS.blockPct,
            Math.max(0, (target.stats.blockPct ?? 0) - Math.round((activeRes.armorPen ?? 0) * 0.7)),
          );
          const blockCut = rng() * 100 < effBlock ? 0.65 : 1.0;
          const debuffMult = teamDebuffActiveUntil >= t ? 1.15 : 1.0;
          const rawIn = curWave.atk * atkMult * enrageAtkMult * (1 - effRed / 100) * (1 - defMit) * blockCut * exposureMult * debuffMult;
          let dmgIn = Math.max(1, Math.round(rawIn));
          target.damageTaken += dmgIn;
          if (target.shield > 0) {
            const abs = Math.min(target.shield, dmgIn);
            target.shield -= abs;
            dmgIn -= abs;
            // Zhen Wu reflects 25% DEF back to enemy when blocking with his Qi Shield!
            if (target.heroId === 'zhen_wu' && abs > 0) {
              const reflect = Math.max(1, Math.round(target.stats.def * 0.25));
              applyEnemyDamage(reflect, t, curWave.enemyName);
              target.totalDamage += reflect;
            }
          }
          target.hp = Math.max(0, target.hp - dmgIn);
        };

        // Boss AoE Shockwave / Qi DoT pressure every 4th boss turn (~8s) -> makes Tabib/Healer crucial in long fights!
        if (curWave.isBoss && bossAttackCount % 4 === 0) {
          teamDebuffActiveUntil = Math.max(teamDebuffActiveUntil, t + 4);
          aliveHeroes.forEach((hero) => dealEnemyHit(hero, 0.42));
        } else {
          // Aggro-weighted single-target selection: Tank (10) absorbs ~75%+, Fighter (4), Backline (1)
          const weights = aliveHeroes.map((h) => getRoleCombatProfile(h.roleId).aggroWeight);
          const totalWeight = weights.reduce((a, b) => a + b, 0);
          let roll = rng() * totalWeight;
          let target = aliveHeroes[0];
          for (let i = 0; i < aliveHeroes.length; i++) {
            roll -= weights[i];
            if (roll <= 0) {
              target = aliveHeroes[i];
              break;
            }
          }
          if (target) dealEnemyHit(target, 1.0);
        }
      }
    }
  }

  const survived = squad.some((h) => h.hp > 0);
  if (isUnlimited) {
    victory = survived;
  }

  const totalDamage = squad.reduce((sum, h) => sum + h.totalDamage, 0) + artifactTotalDamage;
  const heroSummaries: BattleHeroSummary[] = squad
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const mvpHeroId = heroSummaries[0]?.heroId ?? input.heroIds[0] ?? 'kael';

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
// DETERMINISTIC 4v4 HERO-VS-HERO ARENA SIMULATION (0.5s STEP, MAX 60s)
// ============================================================================

export interface PvpTeamSpec {
  name: string;
  heroIds: string[];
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
  teamCritBuffUntil: number;
  burstWindowUntil: number;
  burstWindowBonusPct: number;
  artifactTriggers: number;
  totalReactions: number;
  reactionBreakdown: Partial<Record<QiReactionId, number>>;
}

function buildPvpTeam(side: 'atk' | 'def', spec: PvpTeamSpec): PvpTeamRuntime {
  const heroes: PvpHero[] = spec.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(spec.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const base = spec.heroStatsMap[id];
      const stats: HeroComputedStats = {
        ...base,
        atk: Math.round(base.atk * (1 + spec.formationAtkPct / 100)),
        hp: Math.round(base.hp * (1 + spec.formationHpPct / 100)),
        crit: Math.max(0, base.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, base.critDmg + spec.formationCritDmgPct),
        dmgRed: Math.max(0, base.dmgRed + spec.formationDmgRedPct),
        eva: Math.max(0, base.eva),
        lifesteal: Math.max(0, base.lifesteal),
      };
      // v3.5.7 Arena tactical duration scaling: 8.0x HP + log-scale PvP burst compression keeps Jade-Emperor 4v4 duels tactical (15-40s)!
      const maxHp = Math.max(1200, Math.round(stats.hp * 8.0));
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      return {
        side,
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        qiElement: hero.qiElement,
        stars: Math.max(1, spec.heroStars?.[id] ?? 1),
        stats,
        skillLevels: spec.skillLevels[id] ?? [1, 1, 1],
        maxHp,
        hp: maxHp,
        shield: 0,
        qi: 20,
        s2Cd: 0.5,
        actionTimer: side === 'atk' ? 0.5 : 0.65,
        actionInterval,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
        aura: null,
        armorBreakUntil: -1,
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
    teamCritBuffUntil: -1,
    burstWindowUntil: -1,
    burstWindowBonusPct: 0,
    artifactTriggers: 0,
    totalReactions: 0,
    reactionBreakdown: {},
  };
}

/**
 * Pure deterministic 4v4 Hero-vs-Hero simulation for Murim Arena.
 * Runs 0.5s steps up to 60s using front/back 2+2 targeting, formation modifiers,
 * S1-S4 skills, 0-100 Qi, 5 Murim Qi Reactions, Squad Artifacts, and all 7 Damage Buckets.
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
    text: `Duel 4v4 dimulai: ${input.attacker.name} [${input.attacker.formationName}] vs ${input.defender.name} [${input.defender.formationName}]!`,
  });

  const pickTarget = (enemyTeam: PvpTeamRuntime, attackerRole: PvpHero['roleId']): PvpHero | null => {
    const alive = enemyTeam.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return null;
    // Assassins can slip past front-line to strike back-line carries (55% chance)
    if (attackerRole === 'assassin' && rng() < 0.55) {
      const back = alive.filter((h) => h.roleId !== 'tank' && h.roleId !== 'fighter');
      if (back.length > 0) return back[Math.floor(rng() * back.length)];
    }
    const front = alive.filter((h) => h.roleId === 'tank' || h.roleId === 'fighter');
    const pool = front.length > 0 ? front : alive;
    return pool[Math.floor(rng() * pool.length)];
  };

  const applyHitToHero = (target: PvpHero, rawDmg: number, targetTeam: PvpTeamRuntime): number => {
    const exposureMult = 1 + targetTeam.spec.formationDmgTakenPenaltyPct / 100;
    let dmg = Math.max(1, Math.round(rawDmg * exposureMult));
    target.damageTaken += dmg;
    if (target.shield > 0) {
      const abs = Math.min(target.shield, dmg);
      target.shield -= abs;
      dmg -= abs;
    }
    target.hp = Math.max(0, target.hp - dmg);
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
      const avgAtk = alive.reduce((s, h) => s + h.stats.atk, 0) / alive.length;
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

    // Every 1.0s: Passive HP Regen (hpRegenPct) & Burn DoT on enemies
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
      if (hero.bindUntil >= t) continue; // Stunned/Bound
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      const target = pickTarget(enemy, hero.roleId);
      if (!target) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) slotIdx = 2;
      else if (hero.s2Cd <= 0) slotIdx = 1;

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      // ★3 S2 Evolution (-1s CD, +15% mult, +25% effect) & ★5 S3 Ultimate Evolution (+25% mult, +25% effect)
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
        const qiGain = Math.round(
          skill.qiGain * (1 + ((team.spec.qiGainBonusPct ?? 0) + (hero.stats.qiGainPct ?? 0)) / 100),
        );
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      // Utility skill effects
      const roleProfile = getRoleCombatProfile(hero.roleId);
      if (skill.effect === 'team_heal') {
        const baseHeal = hero.maxHp * (eff.effectValue / 100) * 0.7 + (hero.stats.spi ?? 0) * 2.5;
        alive.forEach((ally) => {
          ally.antiHealDebuffUntil = -1; // Cleanse
          const healMult = Math.max(
            0.25,
            1 + (hero.stats.healingPowerPct ?? 0) / 100 + (ally.stats.healingReceivedPct ?? 0) / 100,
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
        });
      } else if (skill.effect === 'team_shield') {
        const shieldAmt = Math.round(hero.maxHp * (eff.effectValue / 100) * 0.65 * (1 + (hero.stats.healingPowerPct ?? 0) / 100));
        alive.forEach((ally) => {
          const before = ally.shield;
          ally.shield = Math.min(Math.round(ally.maxHp * 0.45), Math.max(ally.shield, shieldAmt));
          if (hero.roleId === 'support') hero.totalHeal += Math.max(0, ally.shield - before);
        });
      } else if (skill.effect === 'atk_buff') {
        team.teamAtkBuffUntil = Math.max(team.teamAtkBuffUntil, t + 6);
      } else if (skill.effect === 'crit_buff') {
        team.teamCritBuffUntil = Math.max(team.teamCritBuffUntil, t + 6);
      } else if (skill.effect === 'armor_break') {
        target.armorBreakUntil = Math.max(target.armorBreakUntil, t + 7);
      } else if (skill.effect === 'bind') {
        target.bindUntil = Math.max(target.bindUntil, t + (skill.effectValue ?? 2));
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
        if (team === atkTeam) {
          pushEvent({
            timeSec: t,
            kind: 'bind',
            actorName: hero.name,
            text: `${hero.name} mengunci ${target.name} lawan (Bind + Burst Window +20%)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        }
      } else if (skill.effect === 'burst_window') {
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 5);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, eff.effectValue || 20);
      }

      // Qi Aura & Qi Reaction (5 Murim Qi Reactions, 2.5s CD)
      let reactionMult = 1.0;
      let triggeredReaction: QiReactionId | null = null;
      if (skill.appliesQi) {
        const react = team.reactionCd <= 0 ? resolveQiReaction(target.aura, hero.qiElement) : null;
        if (react) {
          triggeredReaction = react;
          target.aura = null;
          team.reactionCd = QI_REACTION_COOLDOWN_SEC;
          hero.reactionsTriggered += 1;
          team.totalReactions += 1;
          team.reactionBreakdown[react] = (team.reactionBreakdown[react] ?? 0) + 1;
          reactionMult = QI_REACTIONS[react].damageMult;

          if (react === 'uap_meleleh') {
            target.shield = 0;
          } else if (react === 'pecah_zirah') {
            target.armorBreakUntil = Math.max(target.armorBreakUntil, t + 8);
          } else if (react === 'guntur_murka') {
            target.bindUntil = Math.max(target.bindUntil, t + 2);
            team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4.5);
            team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
          } else if (react === 'api_neraka') {
            target.burnUntil = Math.max(target.burnUntil, t + 6);
            target.burnTickDmg = Math.max(target.burnTickDmg, hero.stats.atk * 0.55 * roleProfile.dmgCoef);
            target.antiHealDebuffUntil = Math.max(target.antiHealDebuffUntil, t + 6);
          } else if (react === 'resonansi_giok') {
            alive.forEach((ally) => {
              ally.qi = Math.min(100, ally.qi + 20);
              ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * 0.1));
            });
          }
        } else {
          target.aura = hero.qiElement;
        }
      }

      // 7 Damage Buckets (Hero-vs-Hero with Role Coefficients, Hard Caps & RPG DEF Mitigation)
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.1 + hero.stats.atk * 0.4
          : skill.scalingStat === 'hp'
            ? hero.stats.hp * 0.28 + hero.stats.atk * 0.45
            : hero.stats.atk;

      const skillDmgBonus = slotIdx >= 1 ? 1 + (hero.stats.skillDmgPct ?? 0) / 100 : 1.0;
      const skillBucket = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;
      const atkBuffPct = team.teamAtkBuffUntil >= t ? 22 : 0;
      const targetHpRatio = target.hp / Math.max(1, target.maxHp);
      const roleExec = roleProfile.executeThreshold > 0 && targetHpRatio <= roleProfile.executeThreshold ? roleProfile.executeBonusPct : 0;
      const execPct = (skill.effect === 'execute' && targetHpRatio <= 0.45 ? (eff.effectValue || 30) : 0) + roleExec;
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

      const effTargetEva = Math.min(COMBAT_EFFECTIVE_CAPS.eva, Math.max(0, target.stats.eva - Math.max(0, hero.stats.acc - 100) * 0.5));
      const hitChance = Math.max(30, Math.min(100, 100 - effTargetEva * 0.7));
      const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

      const targetRed =
        target.armorBreakUntil >= t
          ? Math.max(0, Math.round(target.stats.dmgRed * 0.7 - 10))
          : target.stats.dmgRed;
      const effPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
      const effRed = Math.min(COMBAT_EFFECTIVE_CAPS.dmgRed, Math.max(0, targetRed - effPen * 0.4));
      const brokenDef = target.stats.def * (target.armorBreakUntil >= t ? 0.7 : 1);
      const defMit = computeDefMitigation(brokenDef, Math.max(200, hero.stats.atk * 1.1), effPen);
      const defPenBucket = Math.max(0.25, (1 - effRed / 100) * (1 - defMit));

      const thunderExtraBurst =
        team.spec.artifactId === 'thunder_banner' && team.burstWindowUntil >= t
          ? 18 + Math.max(0, team.spec.artifactLevel - 1) * 2
          : 0;
      if (thunderExtraBurst > 0) team.artifactTriggers += 1;
      const burstPct = (team.burstWindowUntil >= t ? team.burstWindowBonusPct : 0) + thunderExtraBurst;
      const finalDmgBucket = 1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100;

      // Progressive Arena PvP burst compression so Early (Bronze/Silver) AND Endgame (Emperor) both last 15-40s!
      const pvpScaleDamp = 1 / (1 + Math.max(0, Math.log10(Math.max(1000, hero.stats.atk) / 1000)) * 1.15);
      const finalDamage = Math.max(
        1,
        Math.round(skillBucket * dmgPctBucket * critBucket * hitBucket * defPenBucket * (reactionMult * roleProfile.reactionBonusMult) * finalDmgBucket * 0.48 * pvpScaleDamp),
      );

      // AoE sweep splashes 35% to other alive defenders
      if (skill.effect === 'aoe_sweep') {
        const aliveFoes = enemy.heroes.filter((f) => f.hp > 0);
        aliveFoes.forEach((foe) => {
          const share = foe === target ? finalDamage : Math.max(1, Math.round(finalDamage * 0.35));
          applyHitToHero(foe, share, enemy);
          hero.totalDamage += share;
        });
      } else {
        applyHitToHero(target, finalDamage, enemy);
        hero.totalDamage += finalDamage;
      }

      // Lifesteal (bounded by COMBAT_EFFECTIVE_CAPS.lifesteal = 25%)
      const antiHealMult = hero.antiHealDebuffUntil >= t ? 0.5 : 1.0;
      const effLs = Math.min(COMBAT_EFFECTIVE_CAPS.lifesteal, hero.stats.lifesteal);
      if (effLs > 0) {
        const leach = Math.round(((finalDamage * effLs) / 300) * antiHealMult);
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
            damage: finalDamage,
            text: `[${rDef.name}!] ${hero.name} menghantam ${target.name} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        } else if (slotIdx === 2) {
          pushEvent({
            timeSec: t,
            kind: 'ultimate',
            actorName: hero.name,
            damage: finalDamage,
            text: `[ULT] ${hero.name} melancarkan ${skill.name} ke ${target.name} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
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
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const mvpHeroId = heroSummaries[0]?.heroId ?? input.attacker.heroIds[0] ?? 'kael';
  const artDef = input.attacker.artifactId ? ARTIFACT_MAP[input.attacker.artifactId] : null;

  pushEvent({
    timeSec: endTime,
    kind: 'result',
    actorName: input.title,
    text: victory
      ? `MENANG ARENA (${endTime.toFixed(1)}d)! Sisa HP Regu ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}% · ${atkTotalDmg.toLocaleString('id-ID')} DMG`
      : `KALAH ARENA (${endTime.toFixed(1)}d). Sisa HP Regu ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}% · ${atkTotalDmg.toLocaleString('id-ID')} DMG`,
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
