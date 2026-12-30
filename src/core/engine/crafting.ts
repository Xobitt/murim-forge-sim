import type {
  AutoReforgeStopReason,
  AutoReforgeSummary,
  AutoReforgeTargetConfig,
  BatchForgeSummary,
  BlueprintDef,
  BulkPercent,
  CraftedItem,
  GameState,
  MarketEventDef,
  MaterialId,
  RarityId,
  SafeBulkRarity,
  SetId,
  SlotId,
  SpiritGem,
  Stats,
  SubStat,
  SubStatGrade,
  WeaponClass,
} from '../types';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  EVENT_MAP,
  FORGE_PASS_MAX_LEVEL,
  MARKET_EVENTS,
  RARITY_META,
  REFORGE_GOLD_COST,
  REFORGE_STONE_COST,
  SET_MAP,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL_MAP,
  getActiveBuffEffects,
  getActiveTitle,
  getSubStatGradeRange,
  getSubStatKeysForItem,
  inferSubStatGradeByValue,
  isTierUnlocked,
  toWebpPath,
  uid,
} from './constants';
import { getItemMaxEnhance, getItemPowerScore, normalizeSubStatValue, sanitizeGem } from './enhance';
import { getItemWeaponClass, getWeaponClassForBlueprint } from './roleStats';
import { incrementQuestProgressPure } from './quests';

export function canAffordMaterials(
  materials: Record<MaterialId, number>,
  cost: Partial<Record<MaterialId, number>>,
): boolean {
  return (Object.entries(cost) as [MaterialId, number][]).every(([k, amt]) => (materials[k] ?? 0) >= amt);
}

/** Tighter early progression curve: Legendary/Mythic feel genuinely special at low workshop levels */
export function rollForgeRarity(
  qualityScore: number,
  anvilLevel: number,
  furnaceLevel = 1,
  luckBonusPct = 0,
): RarityId {
  const upgradeBonus = (anvilLevel - 1) * 2.8 + (furnaceLevel - 1) * 1.2 + luckBonusPct;
  const accuracyBonus = Math.max(0, qualityScore - 60) * 0.3;
  const roll = Math.random() * 100 - upgradeBonus - accuracyBonus * 0.4;

  const mythicThresh = qualityScore >= 94 ? 1.2 + (anvilLevel - 1) * 0.9 : -1;
  const legThresh = qualityScore >= 82 ? 5.2 + (anvilLevel - 1) * 2.1 : 1.0;
  const epicThresh = 19 + (anvilLevel - 1) * 3.0;
  const rareThresh = 52 + (anvilLevel - 1) * 2.5;

  if (roll < mythicThresh) return 'mythic';
  if (roll < legThresh) return 'legendary';
  if (roll < epicThresh) return 'epic';
  if (roll < rareThresh) return 'rare';
  return 'common';
}

export function getSubStatLineCount(rarity: RarityId): number {
  if (rarity === 'mythic') return 4;
  if (rarity === 'legendary') return 3;
  if (rarity === 'epic' || rarity === 'rare') return 2;
  return 1;
}

const GRADE_ORDER: SubStatGrade[] = ['B', 'A', 'S', 'SS', 'SSS'];

export function rollSubStatGrade(rng: () => number = Math.random): SubStatGrade {
  const r = rng() * 100;
  let acc = 0;
  for (const g of GRADE_ORDER) {
    acc += SUBSTAT_GRADE_META[g].weight;
    if (r < acc) return g;
  }
  return 'B';
}

export const MAX_DUPLICATE_SUBSTATS_PER_ITEM = 2;

function rollSingleSubStat(
  slot: SlotId,
  tier: number,
  keyCounts: Map<SubStat['key'], number>,
  rng: () => number = Math.random,
  weaponClass?: WeaponClass,
): SubStat {
  const slotKeys = getSubStatKeysForItem(slot, weaponClass);
  let candidates = slotKeys.filter((k) => (keyCounts.get(k) ?? 0) < MAX_DUPLICATE_SUBSTATS_PER_ITEM);
  if (candidates.length === 0) candidates = slotKeys;
  const pickKey = candidates[Math.floor(rng() * candidates.length)] ?? slotKeys[0];
  const def = SUBSTAT_POOL_MAP[pickKey] ?? SUBSTAT_POOL_MAP.critDmg;
  const grade = rollSubStatGrade(rng);
  const range = getSubStatGradeRange(def.key, tier, grade);
  const steps = Math.max(0, Math.round((range.max - range.min) / range.step));
  const pickedStep = Math.floor(rng() * (steps + 1));
  const value =
    range.step < 1
      ? Math.round((range.min + pickedStep * range.step) * 10) / 10
      : range.min + pickedStep;
  return {
    key: def.key,
    label: def.label,
    value,
    suffix: def.suffix,
    grade,
    locked: false,
  };
}

export function inferSubStatGrade(sub: SubStat, tier: number): SubStatGrade {
  if (sub.grade && SUBSTAT_GRADE_META[sub.grade]) return sub.grade;
  return inferSubStatGradeByValue(sub.key, sub.value, tier);
}

export function rollSubStats(
  tier: number,
  rarity: RarityId,
  slot: SlotId = 'weapon',
  rng: () => number = Math.random,
  weaponClass?: WeaponClass,
): SubStat[] {
  const subCount = getSubStatLineCount(rarity);
  const counts = new Map<SubStat['key'], number>();
  const subStats: SubStat[] = [];
  for (let i = 0; i < subCount; i++) {
    const rolled = rollSingleSubStat(slot, tier, counts, rng, weaponClass);
    counts.set(rolled.key, (counts.get(rolled.key) ?? 0) + 1);
    subStats.push(rolled);
  }
  return subStats;
}

export function getGachaReforgeCost(lockedCount: number): {
  mult: number;
  essenceCost: number;
  stoneCost: number;
  goldCost: number;
} {
  const n = Math.max(0, Math.floor(lockedCount));
  const mult = n === 0 ? 1 : n === 1 ? 2 : n === 2 ? 3.5 : 5;
  return {
    mult,
    essenceCost: Math.ceil(mult),
    stoneCost: Math.ceil(REFORGE_STONE_COST * mult),
    goldCost: Math.round(REFORGE_GOLD_COST * mult),
  };
}

/**
 * Pure Gacha Sub-Stat roll respecting locked line indices (0-based):
 * Locked lines stay 100% intact; unlocked lines roll fresh slot-smart B..SSS stats.
 */
export function rollGachaSubStatsPure(
  item: CraftedItem,
  lockedIndices: number[],
  rng: () => number = Math.random,
): SubStat[] {
  const lineCount = Math.max(getSubStatLineCount(item.rarity), (item.subStats ?? []).length);
  const validLocked = new Set(
    lockedIndices.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < lineCount),
  );
  // Enforce at least 1 unlocked line
  if (validLocked.size >= lineCount && lineCount > 0) {
    const last = Array.from(validLocked)[validLocked.size - 1];
    validLocked.delete(last);
  }

  const keyCounts = new Map<SubStat['key'], number>();
  validLocked.forEach((idx) => {
    const existing = item.subStats?.[idx];
    if (existing) keyCounts.set(existing.key, (keyCounts.get(existing.key) ?? 0) + 1);
  });

  const out: SubStat[] = [];
  for (let i = 0; i < lineCount; i++) {
    if (validLocked.has(i) && item.subStats?.[i]) {
      const keep = item.subStats[i];
      out.push({
        ...keep,
        grade: inferSubStatGrade(keep, item.tier),
        locked: true,
      });
    } else {
      const rolled = rollSingleSubStat(item.slot, item.tier, keyCounts, rng, item.weaponClass);
      keyCounts.set(rolled.key, (keyCounts.get(rolled.key) ?? 0) + 1);
      out.push(rolled);
    }
  }
  return out;
}

function scoreSubStatList(
  lines: SubStat[],
  tier: number,
  preferredSet?: Set<SubStat['key']>,
): number {
  return lines.reduce((sum, l) => {
    const rank = SUBSTAT_GRADE_META[l.grade ?? 'B']?.rank ?? 1;
    const range = getSubStatGradeRange(l.key, tier, l.grade ?? 'B');
    const normVal = (l.value / Math.max(0.1, range.tierMax)) * 50;
    const prefBonus = preferredSet && preferredSet.has(l.key) ? 75 : 0;
    return sum + rank * 100 + normVal + prefBonus;
  }, 0);
}

/**
 * Pure 1× or 10× Gacha Potential Reforge:
 * - Deducts cost per roll (Essence preferred, else Batu+ & Gold) scaled by locked line count.
 * - 10× stops early on any unlocked SSS god-roll OR on SS matching `preferredKeys` (or any SS if no preference set).
 * - Stores candidate in `pendingReforge` so great existing stats are never accidentally overwritten.
 */
export function executeGachaReforgePure(
  state: GameState,
  itemId: string,
  lockedIndices: number[],
  maxRolls: 1 | 10 = 1,
  rng: () => number = Math.random,
  preferredKeys?: SubStat['key'][],
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      rollsUsed: number;
      stoppedOnGrade: SubStatGrade | null;
      candidate: SubStat[];
    } {
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Equipment tidak ditemukan.' };

  const lineCount = Math.max(getSubStatLineCount(item.rarity), (item.subStats ?? []).length);
  const uniqueLocks = Array.from(new Set(lockedIndices)).filter((i) => i >= 0 && i < lineCount);
  if (uniqueLocks.length >= lineCount) {
    return { ok: false, error: 'Minimal 1 baris harus tidak terkunci untuk Gacha!' };
  }

  const cost = getGachaReforgeCost(uniqueLocks.length);
  let gold = state.gold;
  let stones = state.materials.enhance_stone ?? 0;
  let essence = state.consumables.reforgeCrystal ?? 0;

  let rollsUsed = 0;
  let stoppedOnGrade: SubStatGrade | null = null;
  let bestCandidate: SubStat[] | null = null;
  let bestScore = -1;
  const lockSet = new Set(uniqueLocks);
  const preferredSet =
    preferredKeys && preferredKeys.length > 0 ? new Set<SubStat['key']>(preferredKeys) : undefined;

  for (let r = 0; r < maxRolls; r++) {
    const canEssence = essence >= cost.essenceCost;
    const canAlt = !canEssence && stones >= cost.stoneCost && gold >= cost.goldCost;
    if (!canEssence && !canAlt) break;

    if (canEssence) {
      essence -= cost.essenceCost;
    } else {
      stones -= cost.stoneCost;
      gold -= cost.goldCost;
    }
    rollsUsed += 1;

    const candidate = rollGachaSubStatsPure(item, uniqueLocks, rng);
    const sc = scoreSubStatList(candidate, item.tier, preferredSet);
    if (sc > bestScore) {
      bestScore = sc;
      bestCandidate = candidate;
    }

    if (maxRolls > 1) {
      let highestNew: SubStatGrade | null = null;
      candidate.forEach((line, idx) => {
        if (lockSet.has(idx)) return;
        if (line.grade === 'SSS') highestNew = 'SSS';
        else if (
          line.grade === 'SS' &&
          highestNew !== 'SSS' &&
          (!preferredSet || preferredSet.has(line.key))
        ) {
          highestNew = 'SS';
        }
      });
      if (highestNew) {
        bestCandidate = candidate;
        stoppedOnGrade = highestNew;
        break;
      }
    }
  }

  if (rollsUsed === 0 || !bestCandidate) {
    return {
      ok: false,
      error: `Butuh ${cost.essenceCost} Essence atau ${cost.stoneCost} Batu+ & ${cost.goldCost}g per roll.`,
    };
  }

  const nextState: GameState = {
    ...state,
    gold,
    materials: { ...state.materials, enhance_stone: stones },
    consumables: { ...state.consumables, reforgeCrystal: essence },
    inventory: state.inventory.map((it) =>
      it.id === itemId ? { ...it, pendingReforge: bestCandidate } : it,
    ),
  };

  return { ok: true, state: nextState, rollsUsed, stoppedOnGrade, candidate: bestCandidate };
}

/**
 * Pure Anti-Loop Validator for Auto-Reforge (v3.5.11):
 * - Checks mathematically whether `targetKeys` can fill the required open slots
 *   under the strict `MAX_DUPLICATE_SUBSTATS_PER_ITEM = 2` rule (accounting for already-locked lines).
 * - Rejects impossible configurations upfront (e.g. 1 stat selected for 4 open slots) with a clear message.
 */
export function validateAutoReforgeTargetPure(
  item: CraftedItem,
  targetConfig: Pick<AutoReforgeTargetConfig, 'targetKeys' | 'minMatchCount' | 'autoLockMatched'>,
):
  | { valid: false; error: string }
  | {
      valid: true;
      validTargetKeys: SubStat['key'][];
      lineCount: number;
      lockedIndices: number[];
      unlockedCount: number;
      maxFillable: number;
    } {
  const lineCount = Math.max(getSubStatLineCount(item.rarity), (item.subStats ?? []).length);
  const lockedIndices: number[] = [];
  const lockedKeyCounts = new Map<SubStat['key'], number>();
  for (let i = 0; i < lineCount; i++) {
    const line = item.subStats?.[i];
    if (line?.locked) {
      lockedIndices.push(i);
      lockedKeyCounts.set(line.key, (lockedKeyCounts.get(line.key) ?? 0) + 1);
    }
  }
  const unlockedCount = lineCount - lockedIndices.length;
  if (unlockedCount <= 0) {
    return {
      valid: false,
      error: `Semua ${lineCount}/${lineCount} baris sudah terkunci! Buka minimal 1 kunci baris untuk roll ulang.`,
    };
  }

  const wc = getItemWeaponClass(item);
  const validPoolSet = new Set(getSubStatKeysForItem(item.slot, wc));
  const validTargetKeys = Array.from(new Set(targetConfig.targetKeys ?? [])).filter((k) => validPoolSet.has(k));
  if (validTargetKeys.length === 0) {
    return { valid: false, error: 'Pilih minimal 1 stat incaran yang cocok untuk slot ini!' };
  }

  let maxFillable = 0;
  for (const k of validTargetKeys) {
    const alreadyLocked = lockedKeyCounts.get(k) ?? 0;
    maxFillable += Math.max(0, MAX_DUPLICATE_SUBSTATS_PER_ITEM - alreadyLocked);
  }

  const requiredSlots = targetConfig.autoLockMatched
    ? unlockedCount
    : Math.max(1, Math.min(unlockedCount, Math.floor(targetConfig.minMatchCount || 1)));

  if (maxFillable < requiredSlots) {
    const minKeysNeeded = Math.ceil(requiredSlots / MAX_DUPLICATE_SUBSTATS_PER_ITEM);
    return {
      valid: false,
      error: `Maks ${MAX_DUPLICATE_SUBSTATS_PER_ITEM}× stat sama per item — pilih minimal ${minKeysNeeded} jenis stat incaran (yang belum penuh 2×) untuk mengisi ${requiredSlots} slot terbuka!`,
    };
  }

  return { valid: true, validTargetKeys, lineCount, lockedIndices, unlockedCount, maxFillable };
}

/**
 * Pure Atomic / Chunkable Target-Stop Batch Auto-Reforge (v3.5.8 -> v3.5.11):
 * - Validates impossible target sets upfront via `validateAutoReforgeTargetPure`.
 * - Supports staged Auto-Lock (`autoLockMatched: true`): every unlocked line hitting `targetKeys`
 *   at `>= minGrade` is automatically locked (`locked: true`), rolling continues on remaining open slots
 *   with dynamically updated lock costs (`1× -> 2× -> 3.5× -> 5×`) until ALL slots are filled (`all_slots_completed`)
 *   or resources run out (`insufficient_resources`) or chunk `maxRolls` finishes.
 * - Can be called once for finite batches OR repeatedly in 150–300 roll chunks for lag-free Unlimited (∞) UI rolling!
 */
export function executeAutoReforgeUntilTargetPure(
  state: GameState,
  itemId: string,
  targetConfig: AutoReforgeTargetConfig,
  rng: () => number = Math.random,
):
  | { ok: false; error: string }
  | ({ ok: true; state: GameState } & AutoReforgeSummary) {
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Equipment tidak ditemukan.' };

  const validation = validateAutoReforgeTargetPure(item, targetConfig);
  if (!validation.valid) return { ok: false, error: validation.error };

  const { validTargetKeys, lineCount, unlockedCount } = validation;
  const targetSet = new Set(validTargetKeys);
  const minRank = SUBSTAT_GRADE_META[targetConfig.minGrade]?.rank ?? 2;
  const minMatchCount = Math.max(1, Math.min(unlockedCount, Math.floor(targetConfig.minMatchCount || 1)));
  const maxRolls = Math.max(1, Math.min(2000, Math.floor(targetConfig.maxRolls || 100)));
  const autoLock = Boolean(targetConfig.autoLockMatched);

  let currentLockedIndices = [...validation.lockedIndices];
  let workingItem: CraftedItem = {
    ...item,
    subStats: (item.subStats ?? []).map((s) => ({ ...s })),
  };

  let gold = state.gold;
  let stones = state.materials.enhance_stone ?? 0;
  let essence = state.consumables.reforgeCrystal ?? 0;

  let rollsUsed = 0;
  let totalEssence = 0;
  let totalEnhanceStones = 0;
  let totalGold = 0;
  let matched = false;
  let stopReason: AutoReforgeStopReason = 'max_rolls_reached';
  let matchedLineIndices: number[] = [];
  const newlyLockedSet = new Set<number>();

  // Safety guard: in 4/4 Auto-Lock mode, preserve & lock any unlocked lines that ALREADY match target + minGrade at 0 cost!
  if (autoLock) {
    const preLockSet = new Set(currentLockedIndices);
    for (let idx = 0; idx < workingItem.subStats.length; idx++) {
      if (preLockSet.has(idx)) continue;
      const line = workingItem.subStats[idx];
      const rank = SUBSTAT_GRADE_META[inferSubStatGrade(line, workingItem.tier)]?.rank ?? 1;
      if (targetSet.has(line.key) && rank >= minRank) {
        workingItem.subStats[idx] = { ...line, locked: true };
        preLockSet.add(idx);
        newlyLockedSet.add(idx);
      }
    }
    currentLockedIndices = Array.from(preLockSet).sort((a, b) => a - b);
  }

  let finalSubStats: SubStat[] = workingItem.subStats;

  if (currentLockedIndices.length >= lineCount) {
    matched = true;
    stopReason = 'all_slots_completed';
    matchedLineIndices = Array.from(newlyLockedSet).sort((a, b) => a - b);
  } else {
    const initialCost = getGachaReforgeCost(currentLockedIndices.length);
    if (essence < initialCost.essenceCost && (stones < initialCost.stoneCost || gold < initialCost.goldCost)) {
      return {
        ok: false,
        error: `Resource tidak cukup! Butuh ${initialCost.essenceCost} Essence atau ${initialCost.stoneCost} Batu+ & ${initialCost.goldCost}g per roll.`,
      };
    }

    for (let r = 0; r < maxRolls; r++) {
      if (currentLockedIndices.length >= lineCount) {
        matched = true;
        stopReason = 'all_slots_completed';
        break;
      }

      const cost = getGachaReforgeCost(currentLockedIndices.length);
      const canEssence = essence >= cost.essenceCost;
      const canAlt = !canEssence && stones >= cost.stoneCost && gold >= cost.goldCost;
      if (!canEssence && !canAlt) {
        stopReason = 'insufficient_resources';
        break;
      }

      if (canEssence) {
        essence -= cost.essenceCost;
        totalEssence += cost.essenceCost;
      } else {
        stones -= cost.stoneCost;
        gold -= cost.goldCost;
        totalEnhanceStones += cost.stoneCost;
        totalGold += cost.goldCost;
      }

      rollsUsed += 1;
      const lockSet = new Set(currentLockedIndices);
      const candidate = rollGachaSubStatsPure(workingItem, currentLockedIndices, rng);

      const hits: number[] = [];
      for (let idx = 0; idx < candidate.length; idx++) {
        if (lockSet.has(idx)) continue;
        const line = candidate[idx];
        const rank = SUBSTAT_GRADE_META[line.grade ?? 'B']?.rank ?? 1;
        if (targetSet.has(line.key) && rank >= minRank) {
          hits.push(idx);
        }
      }

      if (autoLock) {
        if (hits.length > 0) {
          for (const idx of hits) {
            candidate[idx] = { ...candidate[idx], locked: true };
            lockSet.add(idx);
            newlyLockedSet.add(idx);
          }
          currentLockedIndices = Array.from(lockSet).sort((a, b) => a - b);
        }
        workingItem = { ...workingItem, subStats: candidate };
        finalSubStats = candidate;

        if (currentLockedIndices.length >= lineCount) {
          matched = true;
          stopReason = 'all_slots_completed';
          matchedLineIndices = Array.from(newlyLockedSet).sort((a, b) => a - b);
          break;
        }
      } else {
        finalSubStats = candidate;
        if (hits.length >= minMatchCount) {
          matched = true;
          stopReason = 'target_matched';
          matchedLineIndices = hits;
          break;
        }
      }
    }
  }

  const newlyLockedIndices = Array.from(newlyLockedSet).sort((a, b) => a - b);
  if (autoLock && matchedLineIndices.length === 0 && newlyLockedIndices.length > 0) {
    matchedLineIndices = newlyLockedIndices;
  }

  const nextState: GameState = {
    ...state,
    gold,
    materials: { ...state.materials, enhance_stone: stones },
    consumables: { ...state.consumables, reforgeCrystal: essence },
    inventory: state.inventory.map((i) =>
      i.id === itemId
        ? {
            ...i,
            subStats: finalSubStats,
            pendingReforge: null,
          }
        : i,
    ),
  };

  return {
    ok: true,
    state: nextState,
    matched,
    stopReason,
    rollsUsed,
    totalEssence,
    totalEnhanceStones,
    totalGold,
    matchedLineIndices,
    finalSubStats,
    lockedCount: finalSubStats.filter((s) => s.locked).length,
    lineCount,
    newlyLockedIndices,
  };
}

const CORE_FLAT_BASE = new Set<keyof Stats>(['atk', 'pAtk', 'mAtk', 'def', 'pDef', 'mDef', 'hp', 'vit', 'str', 'agi', 'int', 'spi']);

function scaleBlueprintBaseStat(key: keyof Stats, rawVal: number, rMetaStatMult: number, qualityScore: number): number {
  const qFactor = 0.92 + (qualityScore / 100) * 0.16;
  if (CORE_FLAT_BASE.has(key)) {
    return Math.max(1, Math.round(rawVal * rMetaStatMult * qFactor));
  }
  if (key === 'critDmg') {
    const damped = 1 + (rMetaStatMult - 1) * 0.3;
    return Math.max(1, Math.round(rawVal * damped * qFactor));
  }
  const rateDamped = 1 + (rMetaStatMult - 1) * 0.25;
  return Math.max(1, Math.round(rawVal * rateDamped * qFactor));
}

export function createCraftedItem(
  blueprint: BlueprintDef,
  qualityScore: number,
  anvilLevel: number,
  forcedRarity?: RarityId,
  furnaceLevel = 1,
  luckBonusPct = 0,
): CraftedItem {
  const rarity = forcedRarity ?? rollForgeRarity(qualityScore, anvilLevel, furnaceLevel, luckBonusPct);
  const rMeta = RARITY_META[rarity];

  const scaledBase: Stats = {};
  (Object.entries(blueprint.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    scaledBase[k] = scaleBlueprintBaseStat(k, v, rMeta.statMult, qualityScore);
  });

  const weaponClass = blueprint.slot === 'weapon' ? getWeaponClassForBlueprint(blueprint) : undefined;
  const subStats = rollSubStats(blueprint.tier, rarity, blueprint.slot, Math.random, weaponClass);
  const baseValue = Math.round(blueprint.basePrice * rMeta.priceMult * (0.95 + (qualityScore / 100) * 0.25));

  return {
    id: uid('itm'),
    blueprintId: blueprint.id,
    name: blueprint.name,
    setId: blueprint.setId,
    slot: blueprint.slot,
    ...(weaponClass ? { weaponClass } : {}),
    tier: blueprint.tier,
    icon: toWebpPath(blueprint.icon),
    tint: blueprint.tint,
    rarity,
    enhanceLevel: 0,
    enhancePity: 0,
    stars: 0,
    qualityScore: Math.round(qualityScore),
    baseStats: scaledBase,
    subStats,
    baseValue,
    locked: false,
    equippedBy: null,
    createdAt: Date.now(),
  };
}

export function adjustForgeQuality(qualityScore: number, forgeQualityBonus: number): number {
  return Math.min(100, qualityScore + forgeQualityBonus * 0.4);
}

const SAFE_SALVAGE_RARITY_RANK: Record<RarityId, number> = {
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
};

export interface SalvageBulkOptions {
  maxRarity: SafeBulkRarity;
  percent?: BulkPercent;
  setId?: 'all' | SetId;
  slot?: 'all' | SlotId;
}

/**
 * Pure Flexible Bulk Salvage (v3.5.2):
 * - Strictly protects equipped, locked, +1+, ★1+, socketed, and Mythic items.
 * - Sorts eligible candidates ascending by CP (lowest CP salvaged first so top rolls survive at 25/50/75%).
 */
export function salvageBulkItemsPure(
  state: GameState,
  options: SalvageBulkOptions,
): {
  ok: false;
  error: string;
} | {
  ok: true;
  state: GameState;
  count: number;
  yieldMats: Partial<Record<MaterialId, number>>;
} {
  const maxRank = SAFE_SALVAGE_RARITY_RANK[options.maxRarity] ?? 2;
  const pct = options.percent ?? 100;
  const ev = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];

  const candidates = state.inventory.filter((i) => {
    if (i.locked || i.equippedBy) return false;
    if ((i.enhanceLevel ?? 0) !== 0 || (i.stars ?? 0) !== 0) return false;
    if ((i.gems?.length ?? 0) > 0) return false;
    if (i.rarity === 'mythic' || SAFE_SALVAGE_RARITY_RANK[i.rarity] > maxRank) return false;
    if (options.setId && options.setId !== 'all' && i.setId !== options.setId) return false;
    if (options.slot && options.slot !== 'all' && i.slot !== options.slot) return false;
    return true;
  });

  if (candidates.length === 0) {
    return { ok: false, error: `Tidak ada item bebas (+0 ★0) ≤ ${options.maxRarity.toUpperCase()} untuk dilebur.` };
  }

  candidates.sort((a, b) => getItemPowerScore(a) - getItemPowerScore(b));
  const takeCount = pct >= 100 ? candidates.length : Math.max(1, Math.floor(candidates.length * (pct / 100)));
  const targets = candidates.slice(0, takeCount);
  const ids = new Set(targets.map((i) => i.id));
  const nextMats = { ...state.materials };
  const yieldMats: Partial<Record<MaterialId, number>> = {};

  for (let i = 0; i < targets.length; i++) {
    (Object.entries(getSalvageYield(targets[i], ev)) as [MaterialId, number][]).forEach(([k, v]) => {
      nextMats[k] = (nextMats[k] ?? 0) + v;
      yieldMats[k] = (yieldMats[k] ?? 0) + v;
    });
  }

  return {
    ok: true,
    count: targets.length,
    yieldMats,
    state: {
      ...state,
      materials: nextMats,
      inventory: state.inventory.filter((i) => !ids.has(i.id)),
    },
  };
}

/** Pure auto-salvage for unlocked/unequipped +0 ★0 items up to `autoSalvageMaxRarity` (never Mythic!) */
export function salvageAutoPure(state: GameState): { state: GameState; count: number } {
  const maxRarity: SafeBulkRarity = state.automation.autoSalvageMaxRarity ?? 'rare';
  const res = salvageBulkItemsPure(state, { maxRarity, percent: 100 });
  if (!res.ok) return { state, count: 0 };
  return { state: res.state, count: res.count };
}

export const MAX_BATCH_FORGE = 1000;

export function getSalvageYieldFromMeta(
  tier: number,
  rarity: RarityId,
  enhanceLevel: number,
  event: MarketEventDef,
): Partial<Record<MaterialId, number>> {
  const mult = event.salvageMult ?? 1;
  const rBonus = rarity === 'mythic' ? 4 : rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
  const out: Partial<Record<MaterialId, number>> = {
    iron_ore: Math.max(1, Math.round((1 + tier) * rBonus * mult)),
    enhance_stone: Math.max(1, Math.round((rBonus + Math.floor(enhanceLevel / 3)) * mult)),
  };
  if (tier >= 2) out.jade_crystal = Math.max(1, Math.round(rBonus * 0.8 * mult));
  if (tier >= 3) out.demon_core = Math.max(1, Math.round(0.7 * rBonus * mult));
  return out;
}

export function getSalvageYield(item: CraftedItem, event: MarketEventDef): Partial<Record<MaterialId, number>> {
  return getSalvageYieldFromMeta(item.tier, item.rarity, item.enhanceLevel, event);
}

export function getMaxBatchCraftCount(
  materials: Record<MaterialId, number>,
  blueprint: BlueprintDef,
  cap = MAX_BATCH_FORGE,
): number {
  let max = cap;
  (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
    if (amt <= 0) return;
    const have = Math.floor(materials[mid] ?? 0);
    max = Math.min(max, Math.floor(have / amt));
  });
  return Math.max(0, Math.min(cap, max));
}

export function batchForgePure(
  state: GameState,
  blueprint: BlueprintDef,
  requestedCount: number,
): { ok: false; error: string } | { ok: true; state: GameState; summary: BatchForgeSummary } {
  const tierStatus = isTierUnlocked(state, blueprint.tier);
  if (!tierStatus.unlocked) return { ok: false, error: tierStatus.reason };
  const mastery = state.mastery[blueprint.id] ?? 0;
  if (mastery < blueprint.masteryRequired) {
    return { ok: false, error: `Butuh Mastery ${blueprint.masteryRequired}/${blueprint.masteryRequired} untuk Tempa Massal.` };
  }
  const available = getMaxBatchCraftCount(state.materials, blueprint, MAX_BATCH_FORGE);
  const count = Math.min(Math.max(0, Math.floor(requestedCount)), available);
  if (count <= 0) return { ok: false, error: 'Material tidak cukup untuk Tempa Massal.' };

  const nextMats = { ...state.materials };
  (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
    nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - amt * count);
  });

  const buffs = getActiveBuffEffects(state);
  const titleLuck = getActiveTitle(state)?.craftLuckPct ?? 0;
  const luckBonus = buffs.forgeRarityBonus + titleLuck;
  const ev = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];

  const doAutoSalvage = Boolean(state.automation.autoSalvage);
  const maxSalvageRarity: SafeBulkRarity = state.automation.autoSalvageMaxRarity ?? 'rare';
  const maxSalvageRank = SAFE_SALVAGE_RARITY_RANK[maxSalvageRarity] ?? 2;

  const byRarity: Record<RarityId, number> = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
  const salvagedMats: Partial<Record<MaterialId, number>> = {};
  const kept: CraftedItem[] = [];
  const highlights: CraftedItem[] = [];
  let salvagedCount = 0;

  const batchPrefix = uid('bf');
  const batchNow = Date.now();
  const baseQ =
    70 +
    state.upgrades.apprentice * 3.5 +
    state.upgrades.furnace * 2 +
    state.upgrades.anvil * 2 +
    buffs.forgeQualityBonus * 0.4;

  // Precompute inline salvage yield per rarity so 1000x loop never allocates temporary objects for salvaged items
  const yieldByRarity: Record<RarityId, Partial<Record<MaterialId, number>>> = {
    common: getSalvageYieldFromMeta(blueprint.tier, 'common', 0, ev),
    rare: getSalvageYieldFromMeta(blueprint.tier, 'rare', 0, ev),
    epic: getSalvageYieldFromMeta(blueprint.tier, 'epic', 0, ev),
    legendary: getSalvageYieldFromMeta(blueprint.tier, 'legendary', 0, ev),
    mythic: getSalvageYieldFromMeta(blueprint.tier, 'mythic', 0, ev),
  };

  for (let i = 0; i < count; i++) {
    const q = Math.min(100, Math.round(baseQ + Math.random() * 16));
    const rarity = rollForgeRarity(q, state.upgrades.anvil, state.upgrades.furnace, luckBonus);
    byRarity[rarity] += 1;

    if (doAutoSalvage && rarity !== 'mythic' && SAFE_SALVAGE_RARITY_RANK[rarity] <= maxSalvageRank) {
      salvagedCount += 1;
      const y = yieldByRarity[rarity];
      if (y.iron_ore) {
        nextMats.iron_ore = (nextMats.iron_ore ?? 0) + y.iron_ore;
        salvagedMats.iron_ore = (salvagedMats.iron_ore ?? 0) + y.iron_ore;
      }
      if (y.enhance_stone) {
        nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + y.enhance_stone;
        salvagedMats.enhance_stone = (salvagedMats.enhance_stone ?? 0) + y.enhance_stone;
      }
      if (y.jade_crystal) {
        nextMats.jade_crystal = (nextMats.jade_crystal ?? 0) + y.jade_crystal;
        salvagedMats.jade_crystal = (salvagedMats.jade_crystal ?? 0) + y.jade_crystal;
      }
      if (y.demon_core) {
        nextMats.demon_core = (nextMats.demon_core ?? 0) + y.demon_core;
        salvagedMats.demon_core = (salvagedMats.demon_core ?? 0) + y.demon_core;
      }
    } else {
      const item = createCraftedItem(
        blueprint,
        q,
        state.upgrades.anvil,
        rarity,
        state.upgrades.furnace,
        luckBonus,
      );
      item.id = `${batchPrefix}_${i}`;
      item.createdAt = batchNow;
      kept.push(item);
      if ((rarity === 'mythic' || rarity === 'legendary') && highlights.length < 12) {
        highlights.push(item);
      }
    }
  }

  const totalXp = state.forgePass.xp + Math.min(1000, count * 6);
  const newPassLevel = Math.min(FORGE_PASS_MAX_LEVEL, 1 + Math.floor(totalXp / 100));

  const prevCodex = state.codex ?? { discoveredBlueprints: {}, claimedEntryIds: [] };
  const prevStage = prevCodex.discoveredBlueprints?.[blueprint.id] ?? 0;
  const newStage: 1 | 2 = byRarity.mythic > 0 ? 2 : prevStage >= 2 ? 2 : 1;
  const nextCodex =
    newStage > prevStage
      ? {
          ...prevCodex,
          discoveredBlueprints: { ...(prevCodex.discoveredBlueprints ?? {}), [blueprint.id]: newStage },
        }
      : prevCodex;

  let nextState: GameState = {
    ...state,
    materials: nextMats,
    inventory: kept.length > 0 ? [...kept, ...state.inventory] : state.inventory,
    mastery: { ...state.mastery, [blueprint.id]: mastery + count },
    codex: nextCodex,
    forgePass: { ...state.forgePass, xp: totalXp, level: newPassLevel },
    stats: { ...state.stats, totalForged: state.stats.totalForged + count },
  };
  nextState = incrementQuestProgressPure(nextState, 'forge', count);

  return {
    ok: true,
    state: nextState,
    summary: {
      blueprintName: blueprint.name,
      count,
      keptCount: kept.length,
      byRarity,
      salvagedCount,
      salvageMaxRarity: doAutoSalvage ? maxSalvageRarity : undefined,
      salvagedMats,
      highlights,
    },
  };
}

/**
 * Converts legacy v3.5.10 path-locked sub-stats (`pAtkPct`/`mAtkPct` → `atkPct`, `pDefPct`/`mDefPct` → `defPct`)
 * and enforces the `MAX_DUPLICATE_SUBSTATS_PER_ITEM = 2` invariant without ever losing a player's Grade (B..SSS)!
 */
export function normalizeLegacySubStatsPure(
  rawSubs: SubStat[],
  slot: SlotId,
  tier: number,
  weaponClass?: WeaponClass,
): SubStat[] {
  const counts = new Map<SubStat['key'], number>();
  const validPool = getSubStatKeysForItem(slot, weaponClass);
  const out: SubStat[] = [];

  for (const s of rawSubs) {
    let mappedKey: SubStat['key'] = s.key;
    if (mappedKey === 'pAtkPct' || mappedKey === 'mAtkPct') mappedKey = 'atkPct';
    else if (mappedKey === 'pDefPct' || mappedKey === 'mDefPct') mappedKey = 'defPct';

    const grade = inferSubStatGrade(
      { ...s, key: mappedKey },
      tier,
    );

    const curCount = counts.get(mappedKey) ?? 0;
    if (curCount >= MAX_DUPLICATE_SUBSTATS_PER_ITEM) {
      // Preserve player's exact Grade & lock while converting 3rd+ duplicate into a clean valid slot stat
      const altKey =
        validPool.find((k) => (counts.get(k) ?? 0) < MAX_DUPLICATE_SUBSTATS_PER_ITEM && k !== mappedKey) ??
        validPool[0];
      const altDef = SUBSTAT_POOL_MAP[altKey] ?? SUBSTAT_POOL_MAP.atkPct;
      const altRange = getSubStatGradeRange(altDef.key, tier, grade);
      const midRaw = (altRange.min + altRange.max) / 2;
      const value =
        altRange.step < 1 ? Math.round(midRaw * 10) / 10 : Math.round(midRaw);
      counts.set(altDef.key, (counts.get(altDef.key) ?? 0) + 1);
      out.push({
        key: altDef.key,
        label: altDef.label,
        value,
        suffix: altDef.suffix,
        grade,
        locked: Boolean(s.locked),
      });
    } else {
      const def = SUBSTAT_POOL_MAP[mappedKey];
      const baseLine: SubStat = {
        ...s,
        key: mappedKey,
        label: def ? def.label : (s.label || mappedKey),
        suffix: def ? def.suffix : (s.suffix ?? ''),
        grade,
        locked: Boolean(s.locked),
      };
      counts.set(mappedKey, curCount + 1);
      out.push({
        ...baseLine,
        value: normalizeSubStatValue(baseLine, tier),
      });
    }
  }

  return out;
}

/** Lossless legacy T4 Void Phantom -> Celestial Dragon remap (1 Tier = 1 Set; keeps all +lv/stars/subStats/gems/locked intact!) */
export const LEGACY_BLUEPRINT_REMAP: Record<string, string> = {
  vp_weapon: 'cd_twin_daggers',
  vp_shieldblade: 'cd_shieldblade',
  vp_spirit_staff: 'cd_weapon',
  vp_jade_fan: 'cd_jade_fan',
  vp_dragon_glaive: 'cd_dragon_glaive',
  vp_seal_flute: 'cd_seal_flute',
  vp_helm: 'cd_helm',
  vp_armor: 'cd_armor',
  vp_boots: 'cd_boots',
  vp_ring: 'cd_ring',
  vp_amulet: 'cd_amulet',
};

export function sanitizeItem(raw: Partial<CraftedItem>): CraftedItem {
  const remappedBpId =
    raw.blueprintId && LEGACY_BLUEPRINT_REMAP[raw.blueprintId]
      ? LEGACY_BLUEPRINT_REMAP[raw.blueprintId]
      : raw.blueprintId;
  const wasRemapped = Boolean(raw.blueprintId && remappedBpId !== raw.blueprintId);
  const bp = (remappedBpId && BLUEPRINT_MAP[remappedBpId]) || BLUEPRINTS[0];
  const stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars)
    ? Math.max(0, Math.min(5, Math.floor(raw.stars)))
    : 0;
  const maxEnhance = getItemMaxEnhance(stars);
  const rarity: RarityId = raw.rarity && RARITY_META[raw.rarity] ? raw.rarity : 'common';
  const tier = wasRemapped ? bp.tier : typeof raw.tier === 'number' ? raw.tier : bp.tier;
  const slot: SlotId = raw.slot && SLOT_LABELS[raw.slot] ? raw.slot : bp.slot;
  const qualityScore = typeof raw.qualityScore === 'number' ? raw.qualityScore : 70;
  const rMeta = RARITY_META[rarity];

  // Auto-normalize baseStats for v3.5.7+: backfill full Mythic/Legendary base VIT on shieldblades, buffed seal_flutes, & neutral amulets
  const rawBase: Stats = {};
  (Object.entries(bp.baseStats) as [keyof Stats, number][]).forEach(([k, bpVal]) => {
    const targetVal = scaleBlueprintBaseStat(k, bpVal, rMeta.statMult, qualityScore);
    const prevVal = raw.baseStats && typeof raw.baseStats === 'object' ? raw.baseStats[k] : undefined;
    if (typeof prevVal !== 'number') {
      rawBase[k] = targetVal;
    } else if (k === 'vit' && prevVal < Math.round(targetVal * 0.92)) {
      rawBase[k] = targetVal;
    } else if ((k === 'atk' || k === 'int') && bp.weaponClass === 'seal_flute' && prevVal < Math.round(targetVal * 0.92)) {
      rawBase[k] = targetVal;
    } else if (!CORE_FLAT_BASE.has(k) && prevVal > Math.round(targetVal * 1.25)) {
      rawBase[k] = targetVal;
    } else {
      rawBase[k] = prevVal;
    }
  });

  const weaponClass = slot === 'weapon' ? (getWeaponClassForBlueprint(bp) ?? raw.weaponClass ?? 'dragon_glaive') : undefined;

  // Auto-normalize subStats (v3.5.12a: converts legacy pAtkPct/mAtkPct -> atkPct & pDefPct/mDefPct -> defPct with safe max-2x dedup!)
  const normalizedSubs: SubStat[] = Array.isArray(raw.subStats)
    ? normalizeLegacySubStatsPure(raw.subStats, slot, tier, weaponClass)
    : [];
  const targetLines = getSubStatLineCount(rarity);
  if (normalizedSubs.length < targetLines) {
    const counts = new Map<SubStat['key'], number>();
    normalizedSubs.forEach((s) => counts.set(s.key, (counts.get(s.key) ?? 0) + 1));
    while (normalizedSubs.length < targetLines) {
      const extra = rollSingleSubStat(slot, tier, counts, Math.random, weaponClass);
      counts.set(extra.key, (counts.get(extra.key) ?? 0) + 1);
      normalizedSubs.push(extra);
    }
  }

  const normalizedPending = Array.isArray(raw.pendingReforge)
    ? normalizeLegacySubStatsPure(raw.pendingReforge, slot, tier, weaponClass)
    : null;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('itm'),
    blueprintId: bp.id,
    name: wasRemapped ? bp.name : typeof raw.name === 'string' ? raw.name : bp.name,
    setId: !wasRemapped && raw.setId && SET_MAP[raw.setId] ? raw.setId : bp.setId,
    slot,
    ...(weaponClass ? { weaponClass } : {}),
    tier,
    icon: toWebpPath(bp.icon),
    tint: bp.tint,
    rarity,
    enhanceLevel: typeof raw.enhanceLevel === 'number' ? Math.max(0, Math.min(maxEnhance, raw.enhanceLevel)) : 0,
    enhancePity: typeof raw.enhancePity === 'number' ? Math.max(0, Math.min(100, raw.enhancePity)) : 0,
    stars,
    qualityScore,
    baseStats: rawBase,
    subStats: normalizedSubs,
    baseValue: typeof raw.baseValue === 'number' ? raw.baseValue : bp.basePrice,
    locked: Boolean(raw.locked),
    equippedBy: typeof raw.equippedBy === 'string' ? raw.equippedBy : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    gems: Array.isArray(raw.gems)
      ? raw.gems.map((g) => sanitizeGem(g)).filter((g): g is SpiritGem => g !== null)
      : [],
    pendingReforge: normalizedPending,
  };
}
