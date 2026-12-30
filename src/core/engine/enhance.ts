import type {
  AutoFuseGemsSummary,
  BatchFuseGemResult,
  CraftedItem,
  GameState,
  GemKind,
  HeroRoleId,
  RarityId,
  SpiritGem,
  Stats,
  SubStat,
  TransferEnhancePreview,
} from '../types';
import { PASS_XP_REWARDS, SUBSTAT_GRADE_META, SUBSTAT_POOL_MAP, uid } from './constants';

import { getHeroDamagePath, getItemWeaponClass } from './roleStats';

export const GEM_META: Record<
  GemKind,
  {
    name: string;
    icon: string;
    color: string;
    bg: string;
    statLabel: (tier: number) => string;
    stats: (tier: number) => Stats;
  }
> = {
  ruby: {
    name: 'Ruby',
    icon: '/assets/icons/gems/gem_ruby.webp',
    color: '#fb7185',
    bg: 'rgba(244,63,94,0.18)',
    statLabel: (t) => getGemStatLabel('ruby', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Burst & Crit Gem (ATK% Universal + CritDMG% + T4+ CRIT%)
      const pctMap = [0, 2, 4, 7, 10, 13];
      const cdMap = [0, 1, 2, 4, 6, 8];
      const s: Stats = { atkPct: pctMap[t] ?? t * 2, critDmg: cdMap[t] ?? t };
      if (t >= 4) s.crit = t >= 5 ? 3 : 2;
      return s;
    },
  },
  sapphire: {
    name: 'Sapphire',
    icon: '/assets/icons/gems/gem_sapphire.webp',
    color: '#38bdf8',
    bg: 'rgba(56,189,248,0.18)',
    statLabel: (t) => getGemStatLabel('sapphire', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Skill & Penetration Gem (ATK% Universal + Skill DMG% + T3+ ArmorPen%)
      const pctMap = [0, 2, 4, 7, 10, 13];
      const skMap = [0, 1, 2, 4, 6, 8];
      const s: Stats = { atkPct: pctMap[t] ?? t * 2, skillDmgPct: skMap[t] ?? t };
      if (t >= 3) s.armorPen = t >= 5 ? 6 : t === 4 ? 4 : 2;
      return s;
    },
  },
  onyx: {
    name: 'Onyx',
    icon: '/assets/icons/gems/gem_onyx.webp',
    color: '#94a3b8',
    bg: 'rgba(148,163,184,0.2)',
    statLabel: (t) => getGemStatLabel('onyx', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Tempo & Accuracy Gem (ATK% Universal + SPD + CRIT% + T3+ ArmorPen% + T4+ Acc%)
      const atkMap = [0, 1, 2, 4, 6, 9];
      const spdMap = [0, 4, 8, 12, 16, 20];
      const critMap = [0, 1, 2, 4, 6, 8];
      const s: Stats = { atkPct: atkMap[t] ?? t, spd: spdMap[t] ?? t * 4, crit: critMap[t] ?? t };
      if (t >= 3) s.armorPen = t >= 5 ? 8 : t === 4 ? 5 : 3;
      if (t >= 4) s.acc = t >= 5 ? 7 : 4;
      return s;
    },
  },
  jade: {
    name: 'Jade',
    icon: '/assets/icons/gems/gem_jade.webp',
    color: '#34d399',
    bg: 'rgba(16,185,129,0.18)',
    statLabel: (t) => getGemStatLabel('jade', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Balanced Fortress Gem (HP% + DEF% Universal + T3+ Block%)
      const hpMap = [0, 2, 4, 6, 8, 10];
      const defMap = [0, 2, 4, 6, 8, 11];
      const s: Stats = { hpPct: hpMap[t] ?? t * 2, defPct: defMap[t] ?? t * 2 };
      if (t >= 3) s.blockPct = t >= 5 ? 5 : t === 4 ? 3 : 2;
      return s;
    },
  },
  amethyst: {
    name: 'Amethyst',
    icon: '/assets/icons/gems/gem_amethyst.webp',
    color: '#c084fc',
    bg: 'rgba(192,132,252,0.2)',
    statLabel: (t) => getGemStatLabel('amethyst', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Sustain & Healer Gem (DEF% Universal + HP% + HealingPower% + T3+ HealingReceived%)
      const defMap = [0, 2, 4, 6, 8, 11];
      const hpMap = [0, 1, 2, 3, 5, 7];
      const healMap = [0, 2, 4, 6, 8, 12];
      const s: Stats = { defPct: defMap[t] ?? t * 2, hpPct: hpMap[t] ?? t, healingPowerPct: healMap[t] ?? t * 2 };
      if (t >= 3) s.healingReceivedPct = t >= 5 ? 6 : t === 4 ? 4 : 2;
      return s;
    },
  },
  topaz: {
    name: 'Topaz',
    icon: '/assets/icons/gems/gem_topaz.webp',
    color: '#fbbf24',
    bg: 'rgba(251,191,36,0.2)',
    statLabel: (t) => getGemStatLabel('topaz', t, 0),
    stats: (t) => {
      // v3.6.2 100% Adaptive Controller, Qi Battery & Regen Gem (ATK% + HP% + EffectAcc% + QiGain% + T3+ Acc% & HPRegen%/s)
      const atkMap = [0, 1, 2, 4, 6, 9];
      const hpMap = [0, 1, 2, 4, 6, 8];
      const effMap = [0, 2, 4, 6, 8, 11];
      const qiMap = [0, 1, 2, 4, 6, 8];
      const s: Stats = {
        atkPct: atkMap[t] ?? t,
        hpPct: hpMap[t] ?? t,
        effectAccPct: effMap[t] ?? t * 2,
        qiGainPct: qiMap[t] ?? t,
      };
      if (t >= 3) {
        s.acc = t >= 5 ? 8 : t === 4 ? 5 : 3;
        s.hpRegenPct = t >= 5 ? 0.6 : t === 4 ? 0.4 : 0.2;
      }
      return s;
    },
  },
};

export const GEM_KINDS: GemKind[] = ['ruby', 'sapphire', 'jade', 'onyx', 'amethyst', 'topaz'];

export function createGem(kind: GemKind, tier = 1, stars = 0): SpiritGem {
  return {
    id: uid('gem'),
    kind,
    tier: Math.max(1, Math.min(5, tier)),
    stars: Math.max(0, Math.min(5, Math.floor(stars))),
  };
}

export function sanitizeGem(raw: Partial<SpiritGem> | null | undefined): SpiritGem | null {
  if (!raw || !raw.kind || !GEM_META[raw.kind]) return null;
  const tier = typeof raw.tier === 'number' && Number.isFinite(raw.tier) ? Math.max(1, Math.min(5, Math.floor(raw.tier))) : 1;
  const stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? Math.max(0, Math.min(5, Math.floor(raw.stars))) : 0;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('gem'),
    kind: raw.kind,
    tier,
    stars,
  };
}

const GEM_PCT_SCALE_KEYS = new Set<keyof Stats>([
  'vitPct',
  'strPct',
  'agiPct',
  'intPct',
  'spiPct',
  'atkPct',
  'pAtkPct',
  'mAtkPct',
  'defPct',
  'pDefPct',
  'mDefPct',
  'hpPct',
  'spd',
  'skillDmgPct',
  'healingPowerPct',
  'effectAccPct',
]);

export function getGemStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.26;
}

export function getGemEffectiveStats(kind: GemKind, tier: number, stars = 0): Stats {
  const base = GEM_META[kind]?.stats(tier) ?? {};
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  const primaryMult = 1 + s * 0.26; // T5 ★0 = 7% -> T5 ★5 = 16% (18 gems stays in exact healthy band!)
  const rateMult = 1 + s * 0.2;
  const out: Stats = {};
  (Object.entries(base) as [keyof Stats, number][]).forEach(([k, v]) => {
    if (k === 'hpRegenPct') {
      out.hpRegenPct = Math.round(v * (1 + s * 0.18) * 10) / 10;
      return;
    }
    const mult = k === 'lifesteal' ? 1 + s * 0.2 : GEM_PCT_SCALE_KEYS.has(k) ? primaryMult : rateMult;
    out[k] = Math.round(v * mult);
  });
  return out;
}

export function getGemStatLabel(kind: GemKind, tier: number, stars = 0): string {
  const s = getGemEffectiveStats(kind, tier, stars);
  const parts: string[] = [];
  if (s.vitPct) parts.push(`VIT +${s.vitPct}%`);
  if (s.strPct) parts.push(`STR +${s.strPct}%`);
  if (s.agiPct) parts.push(`AGI +${s.agiPct}%`);
  if (s.intPct) parts.push(`INT +${s.intPct}%`);
  if (s.spiPct) parts.push(`SPI +${s.spiPct}%`);
  if (s.pAtkPct) parts.push(`P.ATK +${s.pAtkPct}%`);
  if (s.mAtkPct) parts.push(`M.ATK +${s.mAtkPct}%`);
  if (s.atkPct) parts.push(`ATK +${s.atkPct}%`);
  if (s.pDefPct) parts.push(`P.DEF +${s.pDefPct}%`);
  if (s.mDefPct) parts.push(`M.DEF +${s.mDefPct}%`);
  if (s.defPct) parts.push(`DEF +${s.defPct}%`);
  if (s.hpPct) parts.push(`HP +${s.hpPct}%`);
  if (s.spd) parts.push(`SPD +${s.spd}`);
  if (s.crit) parts.push(`CRIT +${s.crit}%`);
  if (s.critDmg) parts.push(`CritDMG +${s.critDmg}%`);
  if (s.blockPct) parts.push(`Blokir +${s.blockPct}%`);
  if (s.healingReceivedPct) parts.push(`HealRecv +${s.healingReceivedPct}%`);
  if (s.hpRegenPct) parts.push(`Regen +${s.hpRegenPct}%/d`);
  if (s.skillDmgPct) parts.push(`SkillDMG +${s.skillDmgPct}%`);
  if (s.healingPowerPct) parts.push(`Heal +${s.healingPowerPct}%`);
  if (s.effectAccPct) parts.push(`Ef.Acc +${s.effectAccPct}%`);
  if (s.qiGainPct) parts.push(`Isi Qi +${s.qiGainPct}%`);
  if (s.armorPen) parts.push(`Pen +${s.armorPen}%`);
  if (s.acc) parts.push(`Akurasi +${s.acc}%`);
  if (s.lifesteal) parts.push(`LS +${s.lifesteal}%`);
  return parts.join(', ');
}

export function getGemFuseSuccessRate(tier: number): number {
  const table: Record<number, number> = { 1: 100, 2: 85, 3: 65, 4: 45 };
  return table[tier] ?? 0;
}

/**
 * v3.5.10 3-Socket Tier Progression (T1–T2: 1 slot, T3: 2 slots, T4–T5: 3 slots):
 * - Common / Rare: 0 sockets
 * - Epic: 1 socket (T1–T3), 2 sockets (T4–T5)
 * - Legendary / Mythic: 1 socket (T1–T2), 2 sockets (T3), 3 sockets (T4–T5 -> Stone Seal Formations!)
 * Default `tier = 5` keeps legacy 1-arg callers backwards compatible.
 */
export function getItemMaxSockets(rarity: RarityId, tier = 5): number {
  if (rarity === 'common' || rarity === 'rare') return 0;
  const t = Math.max(1, Math.min(5, Math.floor(tier || 5)));
  if (rarity === 'epic') return t >= 4 ? 2 : 1;
  if (t <= 2) return 1;
  if (t === 3) return 2;
  return 3;
}

/** Risk-aware 3->1 Gem Fusion: T1->T2 is 100% safe, T2+ can shatter and lose all 3 gems */
export function fuseThreeGems(
  gems: SpiritGem[],
  kind: GemKind,
  tier: number,
  roll = Math.random() * 100,
): { gems: SpiritGem[]; success: boolean } | null {
  if (tier >= 5) return null;
  const matching = gems.filter((g) => g.kind === kind && g.tier === tier && (g.stars ?? 0) === 0);
  if (matching.length < 3) return null;
  const consumeIds = new Set(matching.slice(0, 3).map((g) => g.id));
  const rest = gems.filter((g) => !consumeIds.has(g.id));
  const rate = getGemFuseSuccessRate(tier);
  const success = roll < rate;
  if (success) {
    return { gems: [createGem(kind, tier + 1, 0), ...rest], success: true };
  }
  return { gems: rest, success: false };
}

/**
 * Pure O(1) Binomial Sampler (v3.5.2):
 * - Exact Bernoulli loop for trials <= 200
 * - Box-Muller Normal Approximation for trials > 200 so 50,000+ or 10,000,000+ gem fuses finish in < 1ms
 */
export function sampleBinomialPure(
  trials: number,
  successRate: number,
  rng: () => number = Math.random,
): number {
  const n = Math.floor(trials);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(successRate) || successRate <= 0) return 0;
  if (successRate >= 1) return n;

  if (n <= 200) {
    let ok = 0;
    for (let i = 0; i < n; i++) {
      if (rng() < successRate) ok += 1;
    }
    return ok;
  }

  const u1 = Math.max(1e-12, Math.min(1, rng()));
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const mean = n * successRate;
  const std = Math.sqrt(n * successRate * (1 - successRate));
  const sampled = Math.round(mean + z * std);
  return Math.max(0, Math.min(n, sampled));
}

/** Fuse All is strictly limited to 100%-safe T1 -> T2 fusions to protect high-tier gems (O(N) single pass) */
export function fuseAllGems(gems: SpiritGem[]): { gems: SpiritGem[]; fusedCount: number } {
  const t1Counts: Record<GemKind, number> = { ruby: 0, sapphire: 0, onyx: 0, jade: 0, amethyst: 0, topaz: 0 };
  const kept: SpiritGem[] = [];

  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    if (g.tier === 1 && (g.stars ?? 0) === 0) {
      t1Counts[g.kind] += 1;
    } else {
      kept.push(g);
    }
  }

  let fusedCount = 0;
  const batchPrefix = uid('gem');
  let seq = 0;

  for (const kind of GEM_KINDS) {
    const cnt = t1Counts[kind];
    const pairs = Math.floor(cnt / 3);
    const rem = cnt - pairs * 3;
    fusedCount += pairs;
    for (let i = 0; i < pairs; i++) {
      kept.push({ id: `${batchPrefix}_${seq++}`, kind, tier: 2, stars: 0 });
    }
    for (let i = 0; i < rem; i++) {
      kept.push({ id: `${batchPrefix}_${seq++}`, kind, tier: 1, stars: 0 });
    }
  }

  return { gems: kept, fusedCount };
}

/**
 * Pure O(1)-math Batch Gem Fusion (1x, 10x, or Max) for a specific kind & tier.
 * Single linear partition + 1 call to `sampleBinomialPure` (zero nested array clones!).
 */
export function batchFuseGemPure(
  gems: SpiritGem[],
  kind: GemKind,
  tier: number,
  count: number | 'max',
  rng: () => number = Math.random,
): BatchFuseGemResult {
  if (tier < 1 || tier >= 5) {
    return { gems, attempts: 0, successes: 0, broken: 0, kind, fromTier: tier, nextTier: tier + 1 };
  }

  const matching: SpiritGem[] = [];
  const rest: SpiritGem[] = [];
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    if (g.kind === kind && g.tier === tier && (g.stars ?? 0) === 0) matching.push(g);
    else rest.push(g);
  }

  const maxPossible = Math.floor(matching.length / 3);
  const attempts = count === 'max' ? maxPossible : Math.min(maxPossible, Math.max(0, Math.floor(count)));
  if (attempts <= 0) {
    return { gems, attempts: 0, successes: 0, broken: 0, kind, fromTier: tier, nextTier: tier + 1 };
  }

  const rate = getGemFuseSuccessRate(tier) / 100;
  const successes = sampleBinomialPure(attempts, rate, rng);
  const broken = attempts - successes;
  const consumed = attempts * 3;
  const nextTier = tier + 1;

  const batchPrefix = uid('gem');
  const created: SpiritGem[] = new Array(successes);
  for (let i = 0; i < successes; i++) {
    created[i] = { id: `${batchPrefix}_${i}`, kind, tier: nextTier, stars: 0 };
  }

  const remainingMatching = matching.slice(consumed);
  const updatedGems = new Array<SpiritGem>(created.length + remainingMatching.length + rest.length);
  let idx = 0;
  for (let i = 0; i < created.length; i++) updatedGems[idx++] = created[i];
  for (let i = 0; i < remainingMatching.length; i++) updatedGems[idx++] = remainingMatching[i];
  for (let i = 0; i < rest.length; i++) updatedGems[idx++] = rest[i];

  return {
    gems: updatedGems,
    attempts,
    successes,
    broken,
    kind,
    fromTier: tier,
    nextTier,
  };
}

/**
 * Pure O(1)-per-tier Cascading Auto-Fuse across all 4 Spirit Gem kinds from T1 up to `maxTargetTier` (2..5).
 * Uses a single count Map and at most 4 × 4 = 16 Binomial samples — 100,000+ gems finish in < 5ms!
 */
export function autoFuseAllGemsPure(
  gems: SpiritGem[],
  maxTargetTier: 2 | 3 | 4 | 5,
  rng: () => number = Math.random,
): AutoFuseGemsSummary {
  const counts = new Map<string, number>();
  const untouched: SpiritGem[] = [];

  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    const stars = Math.max(0, Math.min(5, Math.floor(g.stars ?? 0)));
    if (stars === 0 && g.tier >= 1 && g.tier <= 5) {
      const key = `${g.kind}|${g.tier}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    } else {
      untouched.push(g);
    }
  }

  let totalAttempts = 0;
  let totalSuccess = 0;
  let totalBroken = 0;
  const gainedByTier: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0 };

  for (let tier = 1; tier < maxTargetTier; tier++) {
    const rate = getGemFuseSuccessRate(tier) / 100;
    for (const kind of GEM_KINDS) {
      const srcKey = `${kind}|${tier}`;
      const avail = counts.get(srcKey) ?? 0;
      const attempts = Math.floor(avail / 3);
      if (attempts <= 0) continue;

      const successes = sampleBinomialPure(attempts, rate, rng);
      const broken = attempts - successes;
      counts.set(srcKey, avail - attempts * 3);
      if (successes > 0) {
        const dstKey = `${kind}|${tier + 1}`;
        counts.set(dstKey, (counts.get(dstKey) ?? 0) + successes);
      }

      totalAttempts += attempts;
      totalSuccess += successes;
      totalBroken += broken;
      gainedByTier[tier + 1] = (gainedByTier[tier + 1] ?? 0) + successes;
    }
  }

  if (totalAttempts === 0) {
    return {
      updatedGems: gems,
      totalAttempts: 0,
      totalSuccess: 0,
      totalBroken: 0,
      maxTargetTier,
      gainedByTier,
    };
  }

  const batchPrefix = uid('gem');
  let seq = 0;
  const updatedGems: SpiritGem[] = [...untouched];
  // Materialize highest tiers first so UI highlights T5/T4 cleanly
  for (let tier = 5; tier >= 1; tier--) {
    for (const kind of GEM_KINDS) {
      const qty = counts.get(`${kind}|${tier}`) ?? 0;
      for (let i = 0; i < qty; i++) {
        updatedGems.push({ id: `${batchPrefix}_${seq++}`, kind, tier, stars: 0 });
      }
    }
  }

  return {
    updatedGems,
    totalAttempts,
    totalSuccess,
    totalBroken,
    maxTargetTier,
    gainedByTier,
  };
}

export const STAR_STAT_MULTIPLIERS = [1, 1.2, 1.45, 1.75, 2.15, 2.65] as const;

export function getItemMaxEnhance(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return (s + 1) * 15;
}

export function getStarStatMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return STAR_STAT_MULTIPLIERS[s];
}

export function getEnhanceMultiplier(level: number): number {
  let mult = 1 + level * 0.085;
  if (level >= 5) mult += 0.1;
  if (level >= 10) mult += 0.18;
  if (level >= 15) mult += 0.28;
  if (level > 15) mult += (level - 15) * 0.028;
  if (level >= 30) mult += 0.35;
  if (level >= 45) mult += 0.45;
  if (level >= 60) mult += 0.55;
  if (level >= 75) mult += 0.7;
  if (level >= 90) mult += 0.9;
  return mult;
}

/** Cumulative Enhance Stones invested from +0 up to item.enhanceLevel (used for 65% unsealed refund) */
export function getTotalEnhanceStonesInvested(item: CraftedItem): number {
  let total = 0;
  const tierBonus = item.tier >= 3 ? 2 : 1;
  for (let lv = 0; lv < item.enhanceLevel; lv++) {
    total += Math.max(1, Math.floor(lv / 3) + tierBonus);
  }
  return total;
}

/**
 * Grand Stat Recalibration Equipment Scaling (v3.5.5 Part 1):
 * - Core Flat (atk, def, hp, str, agi, int, spi): full recalibrated Enhance (+0..+90) & Star (★0..★5) curves.
 * - Crit DMG & Boss DMG: controlled growth so endgame stays within healthy 150%–450% Crit DMG & <=150% Boss DMG.
 * - Rate & Role Utility Stats: gentle damped scaling so Hard Caps feel rewarding without stat explosion.
 */
const CORE_FLAT_KEYS = new Set<keyof Stats>([
  'atk',
  'pAtk',
  'mAtk',
  'def',
  'pDef',
  'mDef',
  'hp',
  'vit',
  'str',
  'agi',
  'int',
  'spi',
]);

export function getSubStatTierMultiplier(tier: number): number {
  return 1 + (Math.max(1, Math.min(5, Math.floor(tier))) - 1) * 0.12;
}

/**
 * Normalizes a Sub-Stat value to its healthy v3.5.6 Tier × Grade band so legacy saves
 * with pre-v3.5.6 inflated rolls (+57% ATK% / +229% CritDMG) immediately read cleanly
 * WITHOUT altering the player's earned B..SSS grade or lock state!
 */
export function normalizeSubStatValue(sub: SubStat, tier: number): number {
  const def = SUBSTAT_POOL_MAP[sub.key];
  if (!def) return sub.value;
  const tierMult = getSubStatTierMultiplier(tier);
  if (sub.key === 'hpRegenPct') {
    const sssMax = Math.max(0.4, Math.round(def.max * tierMult * SUBSTAT_GRADE_META.SSS.mult * 10) / 10);
    if (sub.value <= sssMax) return Math.round(sub.value * 10) / 10;
    const gradeMult = SUBSTAT_GRADE_META[sub.grade ?? 'S']?.mult ?? 1.25;
    return Math.max(0.2, Math.round(def.max * tierMult * gradeMult * 10) / 10);
  }
  const sssMax = Math.max(1, Math.round(def.max * tierMult * SUBSTAT_GRADE_META.SSS.mult));
  if (sub.value <= sssMax) return sub.value;
  // Clamp legacy inflated sub-stat to the exact top of its earned Grade band
  const gradeMult = SUBSTAT_GRADE_META[sub.grade ?? 'S']?.mult ?? 1.25;
  return Math.max(1, Math.round(def.max * tierMult * gradeMult));
}

export function getDampedRateEnhanceMultiplier(level: number): number {
  return 1 + Math.min(90, Math.max(0, level)) * 0.0025;
}

export function getDampedRateStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.025;
}

export function getCritDmgEnhanceMultiplier(level: number): number {
  const lv = Math.min(90, Math.max(0, level));
  return 1 + lv * 0.0025;
}

export function getCritDmgStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.03;
}

export function getBossDmgEnhanceMultiplier(level: number): number {
  return 1 + Math.min(90, Math.max(0, level)) * 0.004;
}

export function getBossDmgStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.035;
}

export function getItemEffectiveStats(item: CraftedItem): Required<Stats> {
  const lv = item.enhanceLevel ?? 0;
  const stars = item.stars ?? 0;
  const coreMult = getEnhanceMultiplier(lv) * getStarStatMultiplier(stars);
  const critDmgMult = getCritDmgEnhanceMultiplier(lv) * getCritDmgStarMultiplier(stars);
  const bossDmgMult = getBossDmgEnhanceMultiplier(lv) * getBossDmgStarMultiplier(stars);
  const rateMult = getDampedRateEnhanceMultiplier(lv) * getDampedRateStarMultiplier(stars);

  // v3.5.6: Sub-Stats B..SSS scale strictly by Tier & Grade (1.0x — NOT inflated by +90 ★5!)
  const subFlatLegacyMult = (1 + Math.min(90, lv) * 0.01) * (1 + stars * 0.05);

  const out: Required<Stats> = {
    atk: 0,
    pAtk: 0,
    mAtk: 0,
    def: 0,
    pDef: 0,
    mDef: 0,
    hp: 0,
    vit: 0,
    str: 0,
    agi: 0,
    int: 0,
    spi: 0,
    atkPct: 0,
    pAtkPct: 0,
    mAtkPct: 0,
    defPct: 0,
    pDefPct: 0,
    mDefPct: 0,
    hpPct: 0,
    vitPct: 0,
    strPct: 0,
    agiPct: 0,
    intPct: 0,
    spiPct: 0,
    crit: 0,
    spd: 0,
    bossDmg: 0,
    lifesteal: 0,
    critDmg: 0,
    armorPen: 0,
    dmgRed: 0,
    acc: 0,
    eva: 0,
    skillDmgPct: 0,
    healingPowerPct: 0,
    healingReceivedPct: 0,
    hpRegenPct: 0,
    effectAccPct: 0,
    qiGainPct: 0,
    blockPct: 0,
  };

  (Object.entries(item.baseStats ?? {}) as [keyof Stats, number][]).forEach(([k, v]) => {
    if (!(k in out) || typeof v !== 'number') return;
    if (CORE_FLAT_KEYS.has(k)) {
      out[k] += Math.round(v * coreMult);
    } else if (k === 'critDmg') {
      out[k] += Math.round(v * critDmgMult);
    } else if (k === 'bossDmg') {
      out[k] += Math.round(v * bossDmgMult);
    } else {
      out[k] += Math.round(v * rateMult);
    }
  });

  // v3.5.12a Adaptive Weapon & Balanced Defense Split:
  // - Weapon `atk` flows adaptively into BOTH pAtk & mAtk so `computeHeroStats` routes it via Hero's `damageType` ('physical' | 'qi')!
  //   (Example: 1 Belati Kembar +90 powers P.ATK on Physical Vex AND M.ATK on Qi Yue Ying!)
  // - Shieldblade gives balanced P.DEF/M.DEF so all 3 Tanks stay universally viable!
  const wc = item.slot === 'weapon' ? getItemWeaponClass(item) : undefined;
  if (out.pAtk === 0 && out.mAtk === 0 && out.atk > 0) {
    out.pAtk = out.atk;
    out.mAtk = out.atk;
  }
  if (out.pDef === 0 && out.mDef === 0) {
    if (item.slot === 'weapon' && wc === 'shieldblade') {
      out.pDef = out.def;
      out.mDef = out.def;
    } else if (item.slot === 'weapon' && wc === 'jade_fan') {
      const fanWard = out.def > 0 ? out.def : Math.round(out.hp * 0.13);
      out.mDef = Math.round(fanWard * 1.15);
      out.pDef = Math.round(fanWard * 0.85);
    } else if (out.def > 0) {
      if (item.slot === 'helm' || item.slot === 'armor') {
        out.pDef = Math.round(out.def * 1.18);
        out.mDef = Math.round(out.def * 0.84);
      } else if (item.slot === 'amulet') {
        out.mDef = Math.round(out.def * 1.24);
        out.pDef = Math.round(out.def * 0.78);
      } else {
        out.pDef = out.def;
        out.mDef = out.def;
      }
    }
  }

  (item.subStats ?? []).forEach((s) => {
    if (!(s.key in out)) return;
    if (CORE_FLAT_KEYS.has(s.key)) {
      out[s.key] += Math.round(s.value * subFlatLegacyMult);
    } else if (s.key === 'hpRegenPct') {
      out.hpRegenPct = Math.round((out.hpRegenPct + normalizeSubStatValue(s, item.tier)) * 10) / 10;
    } else {
      out[s.key] += normalizeSubStatValue(s, item.tier);
    }
  });

  (item.gems ?? []).forEach((g) => {
    const gs = getGemEffectiveStats(g.kind, g.tier, g.stars ?? 0);
    (Object.entries(gs) as [keyof Stats, number][]).forEach(([k, v]) => {
      if (k in out && typeof v === 'number') {
        if (k === 'hpRegenPct') {
          out.hpRegenPct = Math.round((out.hpRegenPct + v) * 10) / 10;
        } else {
          out[k] += v;
        }
      }
    });
  });

  return out;
}

export function getItemPowerScore(item: CraftedItem): number {
  const s = getItemEffectiveStats(item);
  const atkVal = Math.max(s.atk, s.pAtk, s.mAtk);
  const defVal = Math.max(s.def, Math.round((s.pDef + s.mDef) / 2));
  return Math.round(
    atkVal * 2.8 +
      defVal * 2.1 +
      s.hp * 0.36 +
      (s.vit + s.str + s.agi + s.int + s.spi) * 2.3 +
      (s.atkPct + s.pAtkPct + s.mAtkPct + s.defPct + s.pDefPct + s.mDefPct + s.hpPct + s.vitPct + s.strPct + s.agiPct + s.intPct + s.spiPct) * 24 +
      s.crit * 18 +
      s.critDmg * 10 +
      s.armorPen * 18 +
      s.dmgRed * 20 +
      s.blockPct * 18 +
      s.acc * 7 +
      s.eva * 16 +
      s.spd * 6 +
      s.bossDmg * 9 +
      s.lifesteal * 18 +
      s.skillDmgPct * 14 +
      s.healingPowerPct * 14 +
      s.healingReceivedPct * 15 +
      s.hpRegenPct * 40 +
      s.effectAccPct * 13 +
      s.qiGainPct * 15,
  );
}

/** Role-aware Item Power Score (v3.5.12a: Adaptive Weapons + Hero DamagePath aware!) */
export function getItemPowerScoreForRole(item: CraftedItem, roleId: HeroRoleId, heroId?: string): number {
  const s = getItemEffectiveStats(item);
  const avgDef = Math.round((s.pDef + s.mDef) / 2);
  const heroPath = heroId ? getHeroDamagePath(heroId) : undefined;
  const mainAtk = heroPath === 'magic' ? s.mAtk : heroPath === 'physical' ? s.pAtk : Math.max(s.pAtk, s.mAtk);
  const mainAtkPct =
    heroPath === 'magic'
      ? s.mAtkPct + s.atkPct
      : heroPath === 'physical'
        ? s.pAtkPct + s.atkPct
        : s.atkPct + Math.max(s.pAtkPct, s.mAtkPct);

  switch (roleId) {
    case 'tank':
      return Math.round(
        s.vit * 4.2 +
          s.pDef * 1.9 +
          s.mDef * 1.9 +
          s.hp * 0.55 +
          mainAtk * 0.8 +
          (s.vitPct * 48 + (s.pDefPct + s.defPct) * 42 + (s.mDefPct + s.defPct) * 42 + s.hpPct * 40) +
          s.dmgRed * 44 +
          s.blockPct * 38 +
          s.healingReceivedPct * 36 +
          s.hpRegenPct * 95 +
          s.qiGainPct * 18 +
          s.spd * 4,
      );
    case 'support':
      return Math.round(
        s.spi * 4.5 +
          s.hp * 0.48 +
          s.mDef * 1.6 +
          s.pDef * 1.2 +
          s.vit * 2.0 +
          mainAtk * 1.0 +
          (s.spiPct * 50 + (s.mDefPct + s.defPct) * 32 + s.hpPct * 34 + s.vitPct * 24) +
          s.healingPowerPct * 48 +
          s.qiGainPct * 40 +
          s.healingReceivedPct * 28 +
          s.dmgRed * 30 +
          s.spd * 12,
      );
    case 'assassin':
      return Math.round(
        s.agi * 4.4 +
          mainAtk * 3.9 +
          s.hp * 0.25 +
          avgDef * 1.1 +
          (s.agiPct * 48 + mainAtkPct * 46) +
          s.crit * 34 +
          s.critDmg * 24 +
          s.armorPen * 32 +
          s.eva * 24 +
          s.spd * 16 +
          s.bossDmg * 16,
      );
    case 'breaker':
      return Math.round(
        s.int * 4.4 +
          mainAtk * 3.9 +
          s.hp * 0.25 +
          avgDef * 1.1 +
          (s.intPct * 48 + mainAtkPct * 46) +
          s.skillDmgPct * 36 +
          s.critDmg * 20 +
          s.crit * 24 +
          s.qiGainPct * 28 +
          s.armorPen * 26 +
          s.bossDmg * 22,
      );
    case 'fighter':
      return Math.round(
        s.str * 4.0 +
          mainAtk * 3.2 +
          s.hp * 0.42 +
          s.pDef * 1.2 +
          s.mDef * 1.0 +
          s.vit * 1.8 +
          (s.strPct * 44 + mainAtkPct * 40 + s.hpPct * 32 + (s.pDefPct + s.defPct) * 24) +
          s.lifesteal * 45 +
          s.hpRegenPct * 70 +
          s.armorPen * 26 +
          s.crit * 20 +
          s.dmgRed * 24 +
          s.bossDmg * 16,
      );
    case 'controller':
      return Math.round(
        s.int * 4.4 +
          mainAtk * 3.4 +
          s.hp * 0.35 +
          avgDef * 1.6 +
          (s.intPct * 48 + mainAtkPct * 38 + s.hpPct * 22) +
          s.effectAccPct * 48 +
          s.acc * 22 +
          s.qiGainPct * 38 +
          s.spd * 26 +
          s.skillDmgPct * 24 +
          s.armorPen * 20,
      );
  }
}

export function getEnhanceInfo(
  item: CraftedItem,
  useStabilizer = false,
): {
  nextLevel: number;
  maxLevel: number;
  goldCost: number;
  stoneCost: number;
  baseChance: number;
  effectiveChance: number;
  stabilizerAllowed: boolean;
  isMilestone: boolean;
} {
  const maxLevel = getItemMaxEnhance(item.stars ?? 0);
  const nextLevel = Math.min(maxLevel, item.enhanceLevel + 1);
  const base14 = (45 + item.tier * 35) * Math.pow(1.28, 14);
  const goldCost =
    item.enhanceLevel <= 14
      ? Math.round((45 + item.tier * 35) * Math.pow(1.28, item.enhanceLevel))
      : Math.round(base14 * Math.pow(1.075, item.enhanceLevel - 14));
  const stoneCost = Math.max(1, Math.floor(item.enhanceLevel / 3) + (item.tier >= 3 ? 2 : 1));
  let baseChance = 100;
  if (nextLevel > 5 && nextLevel <= 15) {
    const table: Record<number, number> = {
      6: 82, 7: 72, 8: 62, 9: 52, 10: 44,
      11: 38, 12: 32, 13: 27, 14: 22, 15: 18,
    };
    baseChance = table[nextLevel] ?? 18;
  } else if (nextLevel > 15) {
    baseChance = Math.max(6, Math.round(18 - (nextLevel - 15) * 0.18));
  }
  const stabilizerAllowed = nextLevel >= 10;
  const stabBonus = useStabilizer && stabilizerAllowed ? 20 : 0;
  const effectiveChance = Math.min(100, baseChance + (item.enhancePity ?? 0) + stabBonus);
  const isMilestone = nextLevel === 5 || nextLevel === 10 || nextLevel % 15 === 0;
  return { nextLevel, maxLevel, goldCost, stoneCost, baseChance, effectiveChance, stabilizerAllowed, isMilestone };
}

/** Pure enhancement transition (moved out of useForgeActions so actions stay thin glue) */
export function enhanceItemPure(
  state: GameState,
  itemId: string,
  useStabilizer: boolean,
  roll = Math.random() * 100,
): {
  state: GameState;
  success: boolean;
  level: number;
  milestone: boolean;
  itemName: string;
  passXp: number;
} | null {
  const target = state.inventory.find((i) => i.id === itemId);
  if (!target) return null;
  const maxEnhance = getItemMaxEnhance(target.stars ?? 0);
  if (target.enhanceLevel >= maxEnhance) return null;

  const consumingStab =
    useStabilizer && target.enhanceLevel >= 9 && (state.consumables.stabilizer ?? 0) > 0;
  const info = getEnhanceInfo(target, consumingStab);
  if (state.gold < info.goldCost || (state.materials.enhance_stone ?? 0) < info.stoneCost) {
    return null;
  }

  const success = roll <= info.effectiveChance;
  const newLevel = success ? target.enhanceLevel + 1 : target.enhanceLevel;
  const newPity = success ? 0 : Math.min(100, (target.enhancePity ?? 0) + 20);

  const nextState: GameState = {
    ...state,
    gold: state.gold - info.goldCost,
    materials: {
      ...state.materials,
      enhance_stone: state.materials.enhance_stone - info.stoneCost,
    },
    consumables: consumingStab
      ? { ...state.consumables, stabilizer: Math.max(0, state.consumables.stabilizer - 1) }
      : state.consumables,
    inventory: state.inventory.map((it) =>
      it.id === itemId ? { ...it, enhanceLevel: newLevel, enhancePity: newPity } : it,
    ),
    stats: {
      ...state.stats,
      highestEnhance: Math.max(state.stats.highestEnhance, newLevel),
    },
  };

  return {
    state: nextState,
    success,
    level: newLevel,
    milestone: info.isMilestone,
    itemName: target.name,
    passXp: success ? PASS_XP_REWARDS.enhanceSuccess : PASS_XP_REWARDS.enhanceFail,
  };
}

/**
 * Preview for Non-Destructive Equipment Level Transfer / Swap (0% failure risk):
 * - Same slot required (`weapon -> weapon`, etc.)
 * - Donor is NEVER destroyed (returns to +0 in transfer mode, or receives target's level in swap mode)
 * - Excess levels above star cap refund 80% of overflow Enhance Stones!
 */
export function getEnhanceTransferPreview(
  donor: CraftedItem,
  target: CraftedItem,
  opts?: { mode?: 'transfer' | 'swap'; moveGems?: boolean; useScroll?: boolean },
): TransferEnhancePreview {
  const donorCap = getItemMaxEnhance(donor.stars ?? 0);
  const targetCap = getItemMaxEnhance(target.stars ?? 0);
  const donorOldLevel = donor.enhanceLevel ?? 0;
  const targetOldLevel = target.enhanceLevel ?? 0;
  const mode: 'transfer' | 'swap' = opts?.mode ?? (targetOldLevel > 0 ? 'swap' : 'transfer');

  const baseInvalid = (error: string): TransferEnhancePreview => ({
    valid: false,
    error,
    mode,
    donorOldLevel,
    targetOldLevel,
    donorNewLevel: donorOldLevel,
    targetNewLevel: targetOldLevel,
    donorCap,
    targetCap,
    refundedStones: 0,
    goldCost: 0,
    stoneCost: 0,
    gemsMoved: 0,
    gemsReturnedToBag: 0,
  });

  if (donor.id === target.id) return baseInvalid('Pilih dua equipment berbeda.');
  if (donor.slot !== target.slot) return baseInvalid('Transfer level wajib pada slot equipment yang sama!');
  if (donorOldLevel <= 0) return baseInvalid('Equipment Donor harus memiliki level penguatan (+1 atau lebih).');
  if (mode === 'transfer' && donorOldLevel <= targetOldLevel) {
    return baseInvalid('Level Donor harus lebih tinggi dari Target (atau gunakan mode Tukar).');
  }
  if (mode === 'swap' && targetOldLevel <= 0) {
    return baseInvalid('Mode Tukar membutuhkan kedua item memiliki level > +0.');
  }

  const targetNewLevel = Math.min(targetCap, donorOldLevel);
  const donorNewLevel = mode === 'swap' ? Math.min(donorCap, targetOldLevel) : 0;

  let overflowStones = 0;
  if (donorOldLevel > targetCap) {
    const totalInvested = getTotalEnhanceStonesInvested(donor);
    const keptInvested = getTotalEnhanceStonesInvested({ ...donor, enhanceLevel: targetCap });
    overflowStones += Math.max(0, totalInvested - keptInvested);
  }
  if (mode === 'swap' && targetOldLevel > donorCap) {
    const totalInvested = getTotalEnhanceStonesInvested(target);
    const keptInvested = getTotalEnhanceStonesInvested({ ...target, enhanceLevel: donorCap });
    overflowStones += Math.max(0, totalInvested - keptInvested);
  }
  const refundedStones = overflowStones > 0 ? Math.max(1, Math.round(overflowStones * 0.8)) : 0;

  const maxLv = Math.max(donorOldLevel, targetOldLevel);
  const useScroll = Boolean(opts?.useScroll);
  const goldCost = useScroll ? 0 : 120 + maxLv * 38;
  const stoneCost = useScroll ? 0 : Math.max(1, Math.floor(maxLv / 8));

  let gemsMoved = 0;
  let gemsReturnedToBag = 0;
  if (opts?.moveGems) {
    const donorGems = donor.gems ?? [];
    const targetGems = target.gems ?? [];
    if (mode === 'swap') {
      const targetSlots = getItemMaxSockets(target.rarity, target.tier);
      const donorSlots = getItemMaxSockets(donor.rarity, donor.tier);
      const toTarget = Math.min(donorGems.length, targetSlots);
      const toDonor = Math.min(targetGems.length, donorSlots);
      gemsMoved = toTarget + toDonor;
      gemsReturnedToBag = Math.max(0, donorGems.length - toTarget) + Math.max(0, targetGems.length - toDonor);
    } else if (donorGems.length > 0) {
      const targetFreeSlots = Math.max(0, getItemMaxSockets(target.rarity, target.tier) - targetGems.length);
      gemsMoved = Math.min(donorGems.length, targetFreeSlots);
      gemsReturnedToBag = Math.max(0, donorGems.length - gemsMoved);
    }
  }

  return {
    valid: true,
    mode,
    donorOldLevel,
    targetOldLevel,
    donorNewLevel,
    targetNewLevel,
    donorCap,
    targetCap,
    refundedStones,
    goldCost,
    stoneCost,
    gemsMoved,
    gemsReturnedToBag,
  };
}

/** Pure Non-Destructive Equipment Enhance Level Transfer / Swap */
export function transferEnhanceLevelPure(
  state: GameState,
  opts: {
    donorId: string;
    targetId: string;
    mode?: 'transfer' | 'swap';
    moveGems?: boolean;
    useScroll?: boolean;
  },
): { ok: false; error: string } | { ok: true; state: GameState; preview: TransferEnhancePreview } {
  const donor = state.inventory.find((i) => i.id === opts.donorId);
  const target = state.inventory.find((i) => i.id === opts.targetId);
  if (!donor || !target) return { ok: false, error: 'Equipment Donor atau Target tidak ditemukan.' };

  const preview = getEnhanceTransferPreview(donor, target, opts);
  if (!preview.valid) return { ok: false, error: preview.error ?? 'Transfer tidak valid.' };

  const useScroll = Boolean(opts.useScroll);
  if (useScroll) {
    if ((state.transferScrolls ?? 0) < 1) {
      return { ok: false, error: 'Gulungan Pewarisan tidak cukup.' };
    }
  } else {
    if (state.gold < preview.goldCost) {
      return { ok: false, error: `Gold tidak cukup (butuh ${preview.goldCost.toLocaleString('id-ID')}g).` };
    }
    if ((state.materials.enhance_stone ?? 0) < preview.stoneCost) {
      return { ok: false, error: `Batu Penguatan tidak cukup (butuh ${preview.stoneCost}).` };
    }
  }

  let nextGemsBag = state.gems;
  let nextDonorGems = donor.gems ?? [];
  let nextTargetGems = target.gems ?? [];
  if (opts.moveGems) {
    if (preview.mode === 'swap') {
      const targetMax = getItemMaxSockets(target.rarity, target.tier);
      const donorMax = getItemMaxSockets(donor.rarity, donor.tier);
      const fromDonorToTarget = nextDonorGems.slice(0, targetMax);
      const donorOverflow = nextDonorGems.slice(targetMax);
      const fromTargetToDonor = nextTargetGems.slice(0, donorMax);
      const targetOverflow = nextTargetGems.slice(donorMax);
      nextTargetGems = fromDonorToTarget;
      nextDonorGems = fromTargetToDonor;
      const allOverflow = [...donorOverflow, ...targetOverflow];
      if (allOverflow.length > 0) {
        nextGemsBag = [...allOverflow, ...nextGemsBag];
      }
    } else if (nextDonorGems.length > 0) {
      const freeSlots = Math.max(0, getItemMaxSockets(target.rarity, target.tier) - nextTargetGems.length);
      const toTarget = nextDonorGems.slice(0, freeSlots);
      const toBag = nextDonorGems.slice(freeSlots);
      nextTargetGems = [...nextTargetGems, ...toTarget];
      nextDonorGems = [];
      if (toBag.length > 0) {
        nextGemsBag = [...toBag, ...nextGemsBag];
      }
    }
  }

  const nextInventory = state.inventory.map((it) => {
    if (it.id === donor.id) {
      return {
        ...it,
        enhanceLevel: preview.donorNewLevel,
        enhancePity: 0,
        gems: nextDonorGems,
      };
    }
    if (it.id === target.id) {
      return {
        ...it,
        enhanceLevel: preview.targetNewLevel,
        enhancePity: 0,
        gems: nextTargetGems,
      };
    }
    return it;
  });

  const nextStones = Math.max(0, (state.materials.enhance_stone ?? 0) - preview.stoneCost) + preview.refundedStones;

  return {
    ok: true,
    preview,
    state: {
      ...state,
      gold: state.gold - preview.goldCost,
      transferScrolls: useScroll ? Math.max(0, (state.transferScrolls ?? 0) - 1) : (state.transferScrolls ?? 0),
      materials: {
        ...state.materials,
        enhance_stone: nextStones,
      },
      gems: nextGemsBag,
      inventory: nextInventory,
      stats: {
        ...state.stats,
        highestEnhance: Math.max(state.stats.highestEnhance, preview.targetNewLevel, preview.donorNewLevel),
      },
    },
  };
}
