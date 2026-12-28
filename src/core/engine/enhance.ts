import type {
  AutoFuseGemsSummary,
  BatchFuseGemResult,
  CraftedItem,
  GameState,
  GemKind,
  RarityId,
  SpiritGem,
  Stats,
} from '../types';
import { PASS_XP_REWARDS, uid } from './constants';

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
      const s: Stats = { atk: t * 14 };
      if (t >= 3) s.armorPen = t >= 5 ? 14 : t === 4 ? 8 : 4;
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
      const s: Stats = { def: t * 9, hp: t * 55 };
      if (t >= 3) s.dmgRed = t >= 5 ? 10 : t === 4 ? 6 : 3;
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
      const s: Stats = { crit: t * 3 };
      if (t >= 3) {
        s.critDmg = t >= 5 ? 40 : t === 4 ? 24 : 12;
        s.acc = t >= 5 ? 35 : t === 4 ? 20 : 10;
      }
      return s;
    },
  },
  onyx: {
    name: 'Onyx',
    icon: '/assets/icons/gems/gem_onyx.webp',
    color: '#c084fc',
    bg: 'rgba(192,132,252,0.18)',
    statLabel: (t) => getGemStatLabel('onyx', t, 0),
    stats: (t) => {
      const s: Stats = { lifesteal: t * 2 };
      if (t >= 3) s.eva = t >= 5 ? 14 : t === 4 ? 8 : 4;
      return s;
    },
  },
};

export const GEM_KINDS: GemKind[] = ['ruby', 'sapphire', 'jade', 'onyx'];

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

export function getGemStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.35;
}

export function getGemEffectiveStats(kind: GemKind, tier: number, stars = 0): Stats {
  const base = GEM_META[kind]?.stats(tier) ?? {};
  const mult = getGemStarMultiplier(stars);
  const out: Stats = {};
  (Object.entries(base) as [keyof Stats, number][]).forEach(([k, v]) => {
    out[k] = Math.round(v * mult);
  });
  return out;
}

export function getGemStatLabel(kind: GemKind, tier: number, stars = 0): string {
  const s = getGemEffectiveStats(kind, tier, stars);
  const parts: string[] = [];
  if (s.atk) parts.push(`ATK +${s.atk}`);
  if (s.armorPen) parts.push(`Pen +${s.armorPen}%`);
  if (s.def) parts.push(`DEF +${s.def}`);
  if (s.hp) parts.push(`HP +${s.hp}`);
  if (s.dmgRed) parts.push(`Reduksi +${s.dmgRed}%`);
  if (s.crit) parts.push(`CRIT +${s.crit}%`);
  if (s.critDmg) parts.push(`CritDMG +${s.critDmg}%`);
  if (s.acc) parts.push(`Akurasi +${s.acc}%`);
  if (s.lifesteal) parts.push(`Lifesteal +${s.lifesteal}%`);
  if (s.eva) parts.push(`Hindaran +${s.eva}%`);
  return parts.join(', ');
}

export function getGemFuseSuccessRate(tier: number): number {
  const table: Record<number, number> = { 1: 100, 2: 85, 3: 65, 4: 45 };
  return table[tier] ?? 0;
}

export function getItemMaxSockets(rarity: RarityId): number {
  if (rarity === 'mythic' || rarity === 'legendary') return 2;
  if (rarity === 'epic') return 1;
  return 0;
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

/** Fuse All is strictly limited to 100%-safe T1 -> T2 fusions to protect high-tier gems */
export function fuseAllGems(gems: SpiritGem[]): { gems: SpiritGem[]; fusedCount: number } {
  let current = [...gems];
  let fusedCount = 0;
  for (const kind of GEM_KINDS) {
    while (true) {
      const next = fuseThreeGems(current, kind, 1, 0);
      if (!next) break;
      current = next.gems;
      fusedCount += 1;
    }
  }
  return { gems: current, fusedCount };
}

/** Pure Batch Gem Fusion (1x, 10x, or Max) for a specific kind & tier */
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
  const matchingCount = gems.filter((g) => g.kind === kind && g.tier === tier && (g.stars ?? 0) === 0).length;
  const maxPossible = Math.floor(matchingCount / 3);
  const target = count === 'max' ? maxPossible : Math.min(maxPossible, Math.max(0, Math.floor(count)));
  let current = gems;
  let attempts = 0;
  let successes = 0;
  let broken = 0;

  for (let i = 0; i < target; i++) {
    const res = fuseThreeGems(current, kind, tier, rng() * 100);
    if (!res) break;
    current = res.gems;
    attempts += 1;
    if (res.success) successes += 1;
    else broken += 1;
  }

  return {
    gems: current,
    attempts,
    successes,
    broken,
    kind,
    fromTier: tier,
    nextTier: tier + 1,
  };
}

/**
 * Pure Cascading Auto-Fuse across all 4 Spirit Gem kinds from T1 up to `maxTargetTier` (2..5).
 * Newly created T(n+1) gems automatically feed into the next tier step.
 */
export function autoFuseAllGemsPure(
  gems: SpiritGem[],
  maxTargetTier: 2 | 3 | 4 | 5,
  rng: () => number = Math.random,
): AutoFuseGemsSummary {
  let current = [...gems];
  let totalAttempts = 0;
  let totalSuccess = 0;
  let totalBroken = 0;
  const gainedByTier: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0 };

  for (let tier = 1; tier < maxTargetTier; tier++) {
    for (const kind of GEM_KINDS) {
      const res = batchFuseGemPure(current, kind, tier, 'max', rng);
      current = res.gems;
      totalAttempts += res.attempts;
      totalSuccess += res.successes;
      totalBroken += res.broken;
      gainedByTier[tier + 1] = (gainedByTier[tier + 1] ?? 0) + res.successes;
    }
  }

  return {
    updatedGems: current,
    totalAttempts,
    totalSuccess,
    totalBroken,
    maxTargetTier,
    gainedByTier,
  };
}

export const STAR_STAT_MULTIPLIERS = [1, 1.25, 1.6, 2.05, 2.65, 3.5] as const;

export function getItemMaxEnhance(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return (s + 1) * 15;
}

export function getStarStatMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return STAR_STAT_MULTIPLIERS[s];
}

export function getEnhanceMultiplier(level: number): number {
  let mult = 1 + level * 0.12;
  if (level >= 5) mult += 0.16;
  if (level >= 10) mult += 0.28;
  if (level >= 15) mult += 0.45;
  if (level > 15) mult += (level - 15) * 0.04;
  if (level >= 30) mult += 0.65;
  if (level >= 45) mult += 0.85;
  if (level >= 60) mult += 1.1;
  if (level >= 75) mult += 1.4;
  if (level >= 90) mult += 1.8;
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
 * 3-Tier Stat Scaling for Equipment (v3.3.2 Global Stat Balance Overhaul):
 * - Tier 1 (Core Flat: atk, def, hp): full Enhance (+0..+90) & Star (★0..★5) multipliers.
 * - Tier 2 (Burst Multipliers):
 *     * critDmg: strong offensive growth (+0..+90 & ★0..★5) reaching 350%–1,800%+ endgame.
 *     * bossDmg: damped scaling (~20% of ATK curve) keeping endgame at healthy 80%–450%.
 * - Tier 3 (Rate & Utility: crit, lifesteal, armorPen, dmgRed, acc, eva, spd):
 *     * Damped Enhance (1 + min(lv,90) * 0.012, max ~2.08x) & Star (+8%/star, max 1.40x).
 * - Gacha percentage sub-stats (atkPct, defPct, hpPct) pass through directly to Hero %.
 */
const CORE_FLAT_KEYS = new Set<keyof Stats>(['atk', 'def', 'hp']);
const PCT_SUBSTAT_KEYS = new Set<keyof Stats>(['atkPct', 'defPct', 'hpPct']);

export function getDampedRateEnhanceMultiplier(level: number): number {
  return 1 + Math.min(90, Math.max(0, level)) * 0.012;
}

export function getDampedRateStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.08;
}

export function getCritDmgEnhanceMultiplier(level: number): number {
  const lv = Math.min(90, Math.max(0, level));
  let m = 1 + lv * 0.028;
  if (lv >= 15) m += 0.14;
  if (lv >= 45) m += 0.28;
  if (lv >= 90) m += 0.45;
  return m;
}

export function getCritDmgStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.22;
}

export function getBossDmgEnhanceMultiplier(level: number): number {
  return 1 + Math.min(90, Math.max(0, level)) * 0.015;
}

export function getBossDmgStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.1;
}

export function getItemEffectiveStats(item: CraftedItem): Required<Stats> {
  const lv = item.enhanceLevel ?? 0;
  const stars = item.stars ?? 0;
  const coreMult = getEnhanceMultiplier(lv) * getStarStatMultiplier(stars);
  const critDmgMult = getCritDmgEnhanceMultiplier(lv) * getCritDmgStarMultiplier(stars);
  const bossDmgMult = getBossDmgEnhanceMultiplier(lv) * getBossDmgStarMultiplier(stars);
  const rateMult = getDampedRateEnhanceMultiplier(lv) * getDampedRateStarMultiplier(stars);

  // Sub-stat scaling is gently damped so Gacha grades (B..SSS) stay the main driver
  const subFlatMult = (1 + Math.min(90, lv) * 0.025) * (1 + stars * 0.14);
  const subCritDmgMult = (1 + Math.min(90, lv) * 0.008) * (1 + stars * 0.08);
  const subRateMult = (1 + Math.min(90, lv) * 0.004) * (1 + stars * 0.04);

  const out: Required<Stats> = {
    atk: 0,
    def: 0,
    hp: 0,
    atkPct: 0,
    defPct: 0,
    hpPct: 0,
    crit: 0,
    spd: 0,
    bossDmg: 0,
    lifesteal: 0,
    critDmg: 0,
    armorPen: 0,
    dmgRed: 0,
    acc: 0,
    eva: 0,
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

  (item.subStats ?? []).forEach((s) => {
    if (!(s.key in out)) return;
    if (CORE_FLAT_KEYS.has(s.key)) {
      out[s.key] += Math.round(s.value * subFlatMult);
    } else if (s.key === 'critDmg' || PCT_SUBSTAT_KEYS.has(s.key)) {
      out[s.key] += Math.round(s.value * subCritDmgMult);
    } else {
      out[s.key] += Math.round(s.value * subRateMult);
    }
  });

  (item.gems ?? []).forEach((g) => {
    const gs = getGemEffectiveStats(g.kind, g.tier, g.stars ?? 0);
    (Object.entries(gs) as [keyof Stats, number][]).forEach(([k, v]) => {
      if (k in out && typeof v === 'number') out[k] += v;
    });
  });

  return out;
}

export function getItemPowerScore(item: CraftedItem): number {
  const s = getItemEffectiveStats(item);
  return Math.round(
    s.atk * 3.1 +
      s.def * 2.4 +
      s.hp * 0.45 +
      s.atkPct * 28 +
      s.defPct * 20 +
      s.hpPct * 20 +
      s.crit * 14 +
      s.critDmg * 8.5 +
      s.armorPen * 16 +
      s.dmgRed * 18 +
      s.acc * 6 +
      s.eva * 16 +
      s.spd * 6 +
      s.bossDmg * 7 +
      s.lifesteal * 14,
  );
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
