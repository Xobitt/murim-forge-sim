import type {
  BatchForgeSummary,
  BlueprintDef,
  CraftedItem,
  GameState,
  MarketEventDef,
  MaterialId,
  RarityId,
  SpiritGem,
  Stats,
  SubStat,
} from '../types';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  EVENT_MAP,
  FORGE_PASS_MAX_LEVEL,
  MARKET_EVENTS,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  SUBSTAT_POOL,
  getActiveBuffEffects,
  getActiveTitle,
  getTodayKey,
  isTierUnlocked,
  randInt,
  toWebpPath,
  uid,
} from './constants';
import { getItemMaxEnhance, sanitizeGem } from './enhance';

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

export function rollSubStats(tier: number, rarity: RarityId): SubStat[] {
  const subCount = rarity === 'mythic' ? 3 : rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
  const available = [...SUBSTAT_POOL];
  const subStats: SubStat[] = [];
  for (let i = 0; i < subCount && available.length > 0; i++) {
    const idx = Math.floor(Math.random() * available.length);
    const pick = available.splice(idx, 1)[0];
    const mult = 1 + (tier - 1) * 0.35 + (rarity === 'mythic' ? 0.55 : rarity === 'legendary' ? 0.35 : 0);
    subStats.push({
      key: pick.key,
      label: pick.label,
      value: Math.round(randInt(pick.min, pick.max) * mult),
      suffix: pick.suffix,
    });
  }
  return subStats;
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
  const statFactor = rMeta.statMult * (0.92 + (qualityScore / 100) * 0.16);

  const scaledBase: Stats = {};
  (Object.entries(blueprint.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    scaledBase[k] = Math.max(1, Math.round(v * statFactor));
  });

  const subStats = rollSubStats(blueprint.tier, rarity);
  const baseValue = Math.round(blueprint.basePrice * rMeta.priceMult * (0.95 + (qualityScore / 100) * 0.25));

  return {
    id: uid('itm'),
    blueprintId: blueprint.id,
    name: blueprint.name,
    setId: blueprint.setId,
    slot: blueprint.slot,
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

export function reforgeItemSubStats(item: CraftedItem): CraftedItem {
  return { ...item, subStats: rollSubStats(item.tier, item.rarity), pendingReforge: null };
}

export function rollReforgeCandidate(item: CraftedItem): SubStat[] {
  return rollSubStats(item.tier, item.rarity);
}

export function adjustForgeQuality(qualityScore: number, forgeQualityBonus: number): number {
  return Math.min(100, qualityScore + forgeQualityBonus * 0.4);
}

/** Pure auto-salvage for unlocked/unequipped Common & Rare items (avoids React 18 batching bug) */
export function salvageAutoPure(state: GameState): { state: GameState; count: number } {
  const ev = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const toSalvage = state.inventory.filter(
    (i) => !i.locked && !i.equippedBy && (i.rarity === 'common' || i.rarity === 'rare'),
  );
  if (toSalvage.length === 0) return { state, count: 0 };
  const ids = new Set(toSalvage.map((i) => i.id));
  const nextMats = { ...state.materials };
  toSalvage.forEach((it) => {
    (Object.entries(getSalvageYield(it, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
      nextMats[k] = (nextMats[k] ?? 0) + v;
    });
  });
  return {
    count: toSalvage.length,
    state: {
      ...state,
      materials: nextMats,
      inventory: state.inventory.filter((i) => !ids.has(i.id)),
    },
  };
}

export function getSalvageYield(item: CraftedItem, event: MarketEventDef): Partial<Record<MaterialId, number>> {
  const mult = event.salvageMult ?? 1;
  const rBonus = item.rarity === 'mythic' ? 4 : item.rarity === 'legendary' ? 3 : item.rarity === 'epic' ? 2 : 1;
  const out: Partial<Record<MaterialId, number>> = {
    iron_ore: Math.max(1, Math.round((1 + item.tier) * rBonus * mult)),
    enhance_stone: Math.max(1, Math.round((rBonus + Math.floor(item.enhanceLevel / 3)) * mult)),
  };
  if (item.tier >= 2) out.jade_crystal = Math.max(1, Math.round(rBonus * 0.8 * mult));
  if (item.tier >= 3) out.demon_core = Math.max(1, Math.round(0.7 * rBonus * mult));
  return out;
}

export function getMaxBatchCraftCount(
  materials: Record<MaterialId, number>,
  blueprint: BlueprintDef,
  cap = 100,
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
  const available = getMaxBatchCraftCount(state.materials, blueprint, 100);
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

  const byRarity: Record<RarityId, number> = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
  const salvagedMats: Partial<Record<MaterialId, number>> = {};
  const kept: CraftedItem[] = [];
  const highlights: CraftedItem[] = [];
  let salvagedCount = 0;

  for (let i = 0; i < count; i++) {
    const q = Math.min(
      100,
      Math.round(
        70 +
          state.upgrades.apprentice * 3.5 +
          state.upgrades.furnace * 2 +
          state.upgrades.anvil * 2 +
          buffs.forgeQualityBonus * 0.4 +
          Math.random() * 16,
      ),
    );
    const item = createCraftedItem(blueprint, q, state.upgrades.anvil, undefined, state.upgrades.furnace, luckBonus);
    byRarity[item.rarity] += 1;

    if (state.automation.autoSalvage && (item.rarity === 'common' || item.rarity === 'rare')) {
      salvagedCount += 1;
      (Object.entries(getSalvageYield(item, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
        salvagedMats[k] = (salvagedMats[k] ?? 0) + v;
      });
    } else {
      kept.push(item);
      if (item.rarity === 'mythic' || item.rarity === 'legendary') {
        highlights.push(item);
      }
    }
  }

  const today = getTodayKey();
  const missions = state.dailyMissions.missions.map((m) =>
    m.kind === 'forge' && m.progress < m.target ? { ...m, progress: Math.min(m.target, m.progress + count) } : m,
  );
  const totalXp = state.forgePass.xp + Math.min(400, count * 6);
  const newPassLevel = Math.min(FORGE_PASS_MAX_LEVEL, 1 + Math.floor(totalXp / 100));

  const nextState: GameState = {
    ...state,
    materials: nextMats,
    inventory: [...kept, ...state.inventory],
    mastery: { ...state.mastery, [blueprint.id]: mastery + count },
    dailyMissions: { resetKey: state.dailyMissions.resetKey === today ? today : state.dailyMissions.resetKey, missions },
    forgePass: { ...state.forgePass, xp: totalXp, level: newPassLevel },
    stats: { ...state.stats, totalForged: state.stats.totalForged + count },
  };

  return {
    ok: true,
    state: nextState,
    summary: {
      blueprintName: blueprint.name,
      count,
      byRarity,
      salvagedCount,
      salvagedMats,
      highlights: highlights.slice(0, 12),
    },
  };
}

export function sanitizeItem(raw: Partial<CraftedItem>): CraftedItem {
  const bp = (raw.blueprintId && BLUEPRINT_MAP[raw.blueprintId]) || BLUEPRINTS[0];
  const stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars)
    ? Math.max(0, Math.min(5, Math.floor(raw.stars)))
    : 0;
  const maxEnhance = getItemMaxEnhance(stars);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('itm'),
    blueprintId: bp.id,
    name: typeof raw.name === 'string' ? raw.name : bp.name,
    setId: raw.setId && SET_MAP[raw.setId] ? raw.setId : bp.setId,
    slot: raw.slot && SLOT_LABELS[raw.slot] ? raw.slot : bp.slot,
    tier: typeof raw.tier === 'number' ? raw.tier : bp.tier,
    icon: toWebpPath(typeof raw.icon === 'string' ? raw.icon : bp.icon),
    tint: raw.tint === 'jade' ? 'jade' : bp.tint,
    rarity: raw.rarity && RARITY_META[raw.rarity] ? raw.rarity : 'common',
    enhanceLevel: typeof raw.enhanceLevel === 'number' ? Math.max(0, Math.min(maxEnhance, raw.enhanceLevel)) : 0,
    enhancePity: typeof raw.enhancePity === 'number' ? Math.max(0, Math.min(100, raw.enhancePity)) : 0,
    stars,
    qualityScore: typeof raw.qualityScore === 'number' ? raw.qualityScore : 70,
    baseStats: raw.baseStats && typeof raw.baseStats === 'object' ? raw.baseStats : bp.baseStats,
    subStats: Array.isArray(raw.subStats) ? raw.subStats : [],
    baseValue: typeof raw.baseValue === 'number' ? raw.baseValue : bp.basePrice,
    locked: Boolean(raw.locked),
    equippedBy: typeof raw.equippedBy === 'string' ? raw.equippedBy : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    gems: Array.isArray(raw.gems)
      ? raw.gems.map((g) => sanitizeGem(g)).filter((g): g is SpiritGem => g !== null)
      : [],
    pendingReforge: Array.isArray(raw.pendingReforge) ? raw.pendingReforge : null,
  };
}
