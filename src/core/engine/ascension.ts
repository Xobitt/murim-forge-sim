import type { BatchAscensionSummary, CraftedItem, GameState, GemKind, RarityId, SlotId, SpiritGem } from '../types';
import { GEM_META, getItemPowerScore, getTotalEnhanceStonesInvested } from './enhance';

export function getItemAscensionInfo(item: CraftedItem): {
  currentStars: number;
  nextStars: number;
  maxed: boolean;
  sacrificesNeeded: number;
  requiredFodderStars: number;
  chance: number;
  goldCost: number;
  stoneCost: number;
} {
  const currentStars = Math.max(0, Math.min(5, Math.floor(item.stars ?? 0)));
  if (currentStars >= 5) {
    return {
      currentStars,
      nextStars: 5,
      maxed: true,
      sacrificesNeeded: 0,
      requiredFodderStars: 5,
      chance: 0,
      goldCost: 0,
      stoneCost: 0,
    };
  }
  const table: Record<number, { chance: number; goldBase: number; goldTier: number; stones: number }> = {
    0: { chance: 75, goldBase: 350, goldTier: 280, stones: 4 },
    1: { chance: 60, goldBase: 900, goldTier: 650, stones: 10 },
    2: { chance: 45, goldBase: 2200, goldTier: 1400, stones: 18 },
    3: { chance: 30, goldBase: 4800, goldTier: 2800, stones: 30 },
    4: { chance: 18, goldBase: 9500, goldTier: 5000, stones: 45 },
  };
  const cfg = table[currentStars];
  return {
    currentStars,
    nextStars: currentStars + 1,
    maxed: false,
    sacrificesNeeded: 1,
    requiredFodderStars: currentStars,
    chance: cfg.chance,
    goldCost: cfg.goldBase + item.tier * cfg.goldTier,
    stoneCost: cfg.stones,
  };
}

export function getEligibleAscensionSacrifices(inventory: CraftedItem[], mainItem: CraftedItem): CraftedItem[] {
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainItem.stars ?? 0)));
  return inventory
    .filter(
      (it) =>
        it.id !== mainItem.id &&
        !it.locked &&
        !it.equippedBy &&
        it.blueprintId === mainItem.blueprintId &&
        it.rarity === mainItem.rarity &&
        Math.max(0, Math.min(5, Math.floor(it.stars ?? 0))) === mainStars,
    )
    .sort((a, b) => a.enhanceLevel - b.enhanceLevel || getItemPowerScore(a) - getItemPowerScore(b));
}

export function getGemAscensionInfo(gem: SpiritGem): {
  currentStars: number;
  nextStars: number;
  maxed: boolean;
  sacrificesNeeded: number;
  requiredFodderStars: number;
  chance: number;
  goldCost: number;
} {
  const currentStars = Math.max(0, Math.min(5, Math.floor(gem.stars ?? 0)));
  if (gem.tier < 5 || currentStars >= 5) {
    return {
      currentStars,
      nextStars: currentStars,
      maxed: true,
      sacrificesNeeded: 0,
      requiredFodderStars: currentStars,
      chance: 0,
      goldCost: 0,
    };
  }
  const table: Record<number, { chance: number; gold: number }> = {
    0: { chance: 70, gold: 600 },
    1: { chance: 55, gold: 1500 },
    2: { chance: 40, gold: 3500 },
    3: { chance: 25, gold: 7500 },
    4: { chance: 15, gold: 15000 },
  };
  const cfg = table[currentStars];
  return {
    currentStars,
    nextStars: currentStars + 1,
    maxed: false,
    sacrificesNeeded: 1,
    requiredFodderStars: currentStars,
    chance: cfg.chance,
    goldCost: cfg.gold,
  };
}

export function getEligibleGemAscensionSacrifices(gems: SpiritGem[], mainGem: SpiritGem): SpiritGem[] {
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainGem.stars ?? 0)));
  return gems.filter(
    (g) =>
      g.id !== mainGem.id &&
      g.kind === mainGem.kind &&
      g.tier === 5 &&
      Math.max(0, Math.min(5, Math.floor(g.stars ?? 0))) === mainStars,
  );
}

export type AscendItemResult =
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      success: boolean;
      itemName: string;
      nextStars: number;
      destroyedCount: number;
      protectedBySeal: boolean;
      refundedStones: number;
    };

/**
 * High-stakes Equipment Star Ascension (pyramid same-star):
 * - Optional Star Protection Seal saves the main item on failure (fodder + Gold + stones + 1 seal consumed).
 * - Without Seal, failure destroys main item + fodder + socketed gems and refunds 65% of invested Enhance Stones.
 */
export function ascendItemPure(
  state: GameState,
  itemId: string,
  sacrificeIds: string[],
  roll = Math.random() * 100,
  useStarSeal = false,
): AscendItemResult {
  const mainItem = state.inventory.find((i) => i.id === itemId);
  if (!mainItem) return { ok: false, error: 'Item utama tidak ditemukan.' };
  const info = getItemAscensionInfo(mainItem);
  if (info.maxed) return { ok: false, error: 'Item sudah mencapai ★5 maksimum.' };

  const uniqueSacIds = Array.from(new Set(sacrificeIds)).filter((id) => id !== itemId);
  if (uniqueSacIds.length !== info.sacrificesNeeded) {
    return { ok: false, error: `Pilih tepat ${info.sacrificesNeeded} item tumbal yang memenuhi syarat.` };
  }
  const sacItems = uniqueSacIds
    .map((id) => state.inventory.find((it) => it.id === id))
    .filter((it): it is CraftedItem => !!it);
  if (sacItems.length !== info.sacrificesNeeded) {
    return { ok: false, error: 'Sebagian item tumbal tidak ditemukan.' };
  }
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainItem.stars ?? 0)));
  for (const s of sacItems) {
    if (s.locked || s.equippedBy) return { ok: false, error: 'Tumbal tidak boleh terkunci atau sedang dipakai Hero.' };
    if (s.blueprintId !== mainItem.blueprintId || s.rarity !== mainItem.rarity) {
      return { ok: false, error: 'Tumbal wajib item blueprint (set & tipe) dan rarity yang sama!' };
    }
    if (Math.max(0, Math.min(5, Math.floor(s.stars ?? 0))) !== mainStars) {
      return { ok: false, error: `Tumbal wajib berbintang sama (★${mainStars})!` };
    }
  }
  if (state.gold < info.goldCost) return { ok: false, error: 'Gold tidak cukup untuk Ascension.' };
  if ((state.materials.enhance_stone ?? 0) < info.stoneCost) {
    return { ok: false, error: 'Batu Penguatan tidak cukup untuk Ascension.' };
  }
  if (useStarSeal && (state.consumables.starSeal ?? 0) < 1) {
    return { ok: false, error: 'Tidak memiliki Segel Pelindung Bintang.' };
  }

  const sacIdSet = new Set(uniqueSacIds);
  const nextConsumables = useStarSeal
    ? { ...state.consumables, starSeal: Math.max(0, (state.consumables.starSeal ?? 0) - 1) }
    : state.consumables;
  const nextMaterials = {
    ...state.materials,
    enhance_stone: Math.max(0, (state.materials.enhance_stone ?? 0) - info.stoneCost),
  };
  const success = roll < info.chance;

  if (success) {
    const nextInventory = state.inventory
      .filter((it) => !sacIdSet.has(it.id))
      .map((it) => (it.id === itemId ? { ...it, stars: info.nextStars } : it));
    const prevCodex = state.codex ?? { discoveredBlueprints: {}, claimedEntryIds: [] };
    const prevStage = prevCodex.discoveredBlueprints?.[mainItem.blueprintId] ?? 0;
    const nextStage: 1 | 2 = mainItem.rarity === 'mythic' || info.nextStars >= 3 ? 2 : prevStage >= 2 ? 2 : 1;
    const nextCodex =
      nextStage > prevStage
        ? {
            ...prevCodex,
            discoveredBlueprints: { ...(prevCodex.discoveredBlueprints ?? {}), [mainItem.blueprintId]: nextStage },
          }
        : prevCodex;
    return {
      ok: true,
      success: true,
      itemName: mainItem.name,
      nextStars: info.nextStars,
      destroyedCount: sacItems.length,
      protectedBySeal: false,
      refundedStones: 0,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        materials: nextMaterials,
        consumables: nextConsumables,
        inventory: nextInventory,
        codex: nextCodex,
      },
    };
  }

  // FAILURE with Star Protection Seal: main item survives intact!
  if (useStarSeal) {
    return {
      ok: true,
      success: false,
      itemName: mainItem.name,
      nextStars: info.nextStars,
      destroyedCount: sacItems.length,
      protectedBySeal: true,
      refundedStones: 0,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        materials: nextMaterials,
        consumables: nextConsumables,
        inventory: state.inventory.filter((it) => !sacIdSet.has(it.id)),
      },
    };
  }

  // FAILURE without Seal: permanently destroy main item + sacrifices + clean heroLoadouts + 65% Enhance Stone refund
  const refundedStones =
    mainItem.enhanceLevel > 0 ? Math.max(1, Math.round(getTotalEnhanceStonesInvested(mainItem) * 0.65)) : 0;
  if (refundedStones > 0) {
    nextMaterials.enhance_stone += refundedStones;
  }
  const destroyIds = new Set([itemId, ...uniqueSacIds]);
  const nextLoadouts: GameState['heroLoadouts'] = {};
  Object.entries(state.heroLoadouts).forEach(([heroId, slots]) => {
    const cleaned: Partial<Record<SlotId, string>> = {};
    (Object.entries(slots) as [SlotId, string | undefined][]).forEach(([slot, eqId]) => {
      if (eqId && !destroyIds.has(eqId)) cleaned[slot] = eqId;
    });
    nextLoadouts[heroId] = cleaned;
  });

  return {
    ok: true,
    success: false,
    itemName: mainItem.name,
    nextStars: info.nextStars,
    destroyedCount: destroyIds.size,
    protectedBySeal: false,
    refundedStones,
    state: {
      ...state,
      gold: state.gold - info.goldCost,
      materials: nextMaterials,
      consumables: nextConsumables,
      inventory: state.inventory.filter((it) => !destroyIds.has(it.id)),
      heroLoadouts: nextLoadouts,
    },
  };
}

export type AscendGemResult =
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      success: boolean;
      kind: GemKind;
      nextStars: number;
      destroyedCount: number;
      protectedBySeal: boolean;
    };

/** High-stakes T5 Spirit Gem Ascension with optional Star Protection Seal */
export function ascendGemPure(
  state: GameState,
  gemId: string,
  sacrificeIds: string[],
  roll = Math.random() * 100,
  useStarSeal = false,
): AscendGemResult {
  const mainGem = state.gems.find((g) => g.id === gemId);
  if (!mainGem) return { ok: false, error: 'Batu Roh utama tidak ditemukan.' };
  if (mainGem.tier < 5) return { ok: false, error: 'Hanya Batu Roh T5 yang bisa di-Ascend.' };
  const info = getGemAscensionInfo(mainGem);
  if (info.maxed) return { ok: false, error: 'Batu Roh sudah mencapai ★5 maksimum.' };

  const uniqueSacIds = Array.from(new Set(sacrificeIds)).filter((id) => id !== gemId);
  if (uniqueSacIds.length !== info.sacrificesNeeded) {
    return { ok: false, error: `Butuh ${info.sacrificesNeeded} batu T5 ${GEM_META[mainGem.kind].name} sebagai tumbal.` };
  }
  const sacGems = uniqueSacIds
    .map((id) => state.gems.find((g) => g.id === id))
    .filter((g): g is SpiritGem => !!g);
  if (sacGems.length !== info.sacrificesNeeded) {
    return { ok: false, error: 'Sebagian batu tumbal tidak ditemukan.' };
  }
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainGem.stars ?? 0)));
  for (const s of sacGems) {
    if (s.kind !== mainGem.kind || s.tier !== 5) {
      return { ok: false, error: 'Tumbal harus Batu Roh T5 dengan jenis yang sama.' };
    }
    if (Math.max(0, Math.min(5, Math.floor(s.stars ?? 0))) !== mainStars) {
      return { ok: false, error: `Tumbal harus Batu T5 jenis & bintang sama (★${mainStars})!` };
    }
  }
  if (state.gold < info.goldCost) return { ok: false, error: 'Gold tidak cukup untuk Ascend Batu T5.' };
  if (useStarSeal && (state.consumables.starSeal ?? 0) < 1) {
    return { ok: false, error: 'Tidak memiliki Segel Pelindung Bintang.' };
  }

  const sacIdSet = new Set(uniqueSacIds);
  const nextConsumables = useStarSeal
    ? { ...state.consumables, starSeal: Math.max(0, (state.consumables.starSeal ?? 0) - 1) }
    : state.consumables;
  const success = roll < info.chance;

  if (success) {
    return {
      ok: true,
      success: true,
      kind: mainGem.kind,
      nextStars: info.nextStars,
      destroyedCount: sacGems.length,
      protectedBySeal: false,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        consumables: nextConsumables,
        gems: state.gems
          .filter((g) => !sacIdSet.has(g.id))
          .map((g) => (g.id === gemId ? { ...g, stars: info.nextStars } : g)),
      },
    };
  }

  if (useStarSeal) {
    return {
      ok: true,
      success: false,
      kind: mainGem.kind,
      nextStars: info.nextStars,
      destroyedCount: sacGems.length,
      protectedBySeal: true,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        consumables: nextConsumables,
        gems: state.gems.filter((g) => !sacIdSet.has(g.id)),
      },
    };
  }

  const destroyIds = new Set([gemId, ...uniqueSacIds]);
  return {
    ok: true,
    success: false,
    kind: mainGem.kind,
    nextStars: info.nextStars,
    destroyedCount: destroyIds.size,
    protectedBySeal: false,
    state: {
      ...state,
      gold: state.gold - info.goldCost,
      consumables: nextConsumables,
      gems: state.gems.filter((g) => !destroyIds.has(g.id)),
    },
  };
}

/** Safety predicate for Batch Equipment Ascension: NEVER touches equipped, locked, or enhanced (+1..+90) items */
export function isBatchAscensionSafeItem(it: CraftedItem): boolean {
  return !it.equippedBy && !it.locked && (it.enhanceLevel ?? 0) === 0;
}

export interface BatchAscendItemsOptions {
  mode: 'group' | 'all_star0';
  blueprintId?: string;
  rarity?: RarityId;
  stars?: number;
  maxAttempts: number | 'max';
  useStarSeal?: boolean;
  rng?: () => number;
}

/** Estimates available safe pairs & resource cost before running Batch Equipment Ascension */
export function estimateBatchAscendItems(
  state: GameState,
  opts: Omit<BatchAscendItemsOptions, 'rng'>,
): { pairsAvailable: number; plannedAttempts: number; estGold: number; estStones: number; estSeals: number } {
  const safeItems = state.inventory.filter((it) => {
    if (!isBatchAscensionSafeItem(it)) return false;
    const st = Math.max(0, Math.min(5, Math.floor(it.stars ?? 0)));
    if (st >= 5) return false;
    if (opts.mode === 'all_star0') return st === 0;
    return it.blueprintId === opts.blueprintId && it.rarity === opts.rarity && st === (opts.stars ?? 0);
  });

  const groups = new Map<string, CraftedItem[]>();
  safeItems.forEach((it) => {
    const key = `${it.blueprintId}|${it.rarity}|${it.stars ?? 0}`;
    const list = groups.get(key);
    if (list) list.push(it);
    else groups.set(key, [it]);
  });

  let pairsAvailable = 0;
  let estGold = 0;
  let estStones = 0;
  const limit = opts.maxAttempts === 'max' ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor(opts.maxAttempts));
  let plannedAttempts = 0;

  groups.forEach((list) => {
    const p = Math.floor(list.length / 2);
    pairsAvailable += p;
    if (p <= 0 || plannedAttempts >= limit) return;
    const take = Math.min(p, limit - plannedAttempts);
    const info = getItemAscensionInfo(list[0]);
    estGold += take * info.goldCost;
    estStones += take * info.stoneCost;
    plannedAttempts += take;
  });

  return {
    pairsAvailable,
    plannedAttempts,
    estGold,
    estStones,
    estSeals: opts.useStarSeal ? plannedAttempts : 0,
  };
}

/**
 * Pure Batch Equipment Ascension (strict same-blueprintId + same-rarity + same-stars):
 * - Excludes equipped, locked, and enhanced (+1..+90) items so main gear is NEVER consumed/destroyed.
 * - If `useStarSeal: true`, STOPS SAFELY as soon as `starSeal === 0` (never runs unsealed silently).
 */
export function batchAscendItemsPure(
  state: GameState,
  opts: BatchAscendItemsOptions,
): { ok: false; error: string } | { ok: true; state: GameState; summary: BatchAscensionSummary } {
  const rng = opts.rng ?? Math.random;
  const useSeal = Boolean(opts.useStarSeal);
  const limit = opts.maxAttempts === 'max' ? Number.MAX_SAFE_INTEGER : Math.max(1, Math.floor(opts.maxAttempts));

  let cur = state;
  let attempts = 0;
  let successes = 0;
  let failures = 0;
  let sealsUsed = 0;
  let goldSpent = 0;
  let stonesSpent = 0;
  let refundedStones = 0;
  let stoppedReason: string | undefined;

  const findNextPair = (s: GameState): [CraftedItem, CraftedItem] | null => {
    const groups = new Map<string, CraftedItem[]>();
    for (const it of s.inventory) {
      if (!isBatchAscensionSafeItem(it)) continue;
      const st = Math.max(0, Math.min(5, Math.floor(it.stars ?? 0)));
      if (st >= 5) continue;
      if (opts.mode === 'all_star0') {
        if (st !== 0) continue;
      } else {
        if (it.blueprintId !== opts.blueprintId || it.rarity !== opts.rarity || st !== (opts.stars ?? 0)) {
          continue;
        }
      }
      const key = `${it.blueprintId}|${it.rarity}|${st}`;
      const list = groups.get(key);
      if (list) {
        list.push(it);
      } else {
        groups.set(key, [it]);
      }
    }
    for (const list of groups.values()) {
      if (list.length >= 2) {
        // Keep highest CP as main, lowest CP as fodder
        const sorted = [...list].sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a));
        return [sorted[0], sorted[sorted.length - 1]];
      }
    }
    return null;
  };

  while (attempts < limit) {
    const pair = findNextPair(cur);
    if (!pair) break;
    const [main, fodder] = pair;
    const info = getItemAscensionInfo(main);
    if (info.maxed) break;

    if (useSeal && (cur.consumables.starSeal ?? 0) < 1) {
      stoppedReason = 'Segel Pelindung Bintang habis — batch dihentikan aman!';
      break;
    }
    if (cur.gold < info.goldCost) {
      stoppedReason = 'Gold tidak mencukupi untuk melanjutkan batch.';
      break;
    }
    if ((cur.materials.enhance_stone ?? 0) < info.stoneCost) {
      stoppedReason = 'Batu Penguatan tidak mencukupi untuk melanjutkan batch.';
      break;
    }

    const res = ascendItemPure(cur, main.id, [fodder.id], rng() * 100, useSeal);
    if (!res.ok) {
      stoppedReason = res.error;
      break;
    }

    cur = res.state;
    attempts += 1;
    goldSpent += info.goldCost;
    stonesSpent += info.stoneCost;
    if (useSeal) sealsUsed += 1;
    if (res.success) {
      successes += 1;
    } else {
      failures += 1;
      refundedStones += res.refundedStones;
    }
  }

  if (attempts === 0) {
    return {
      ok: false,
      error:
        stoppedReason ??
        'Tidak ada pasangan duplikat bebas (+0, tidak terkunci, tidak dipakai Hero) untuk Batch Ascension.',
    };
  }

  const label =
    opts.mode === 'all_star0'
      ? 'Batch Massal ★0 → ★1 (Semua Duplikat Bebas)'
      : `Batch Grup ★${opts.stars ?? 0} → ★${(opts.stars ?? 0) + 1}`;
  const resultsSummary = `${attempts}× coba · ${successes} sukses · ${failures} gagal${
    sealsUsed > 0 ? ` · ${sealsUsed} Segel` : ''
  }${refundedStones > 0 ? ` · +${refundedStones} Batu+ refund` : ''}`;

  return {
    ok: true,
    state: cur,
    summary: {
      kind: 'equipment',
      label,
      attempts,
      successes,
      failures,
      sealsUsed,
      goldSpent,
      stonesSpent,
      refundedStones,
      stoppedReason,
      resultsSummary,
    },
  };
}

export interface BatchAscendGemsOptions {
  kind: GemKind;
  stars: number;
  maxAttempts: number | 'max';
  useStarSeal?: boolean;
  rng?: () => number;
}

/** Pure Batch T5 Spirit Gem Ascension with strict same-kind/same-star rule & safe Star Seal stop */
export function batchAscendGemsPure(
  state: GameState,
  opts: BatchAscendGemsOptions,
): { ok: false; error: string } | { ok: true; state: GameState; summary: BatchAscensionSummary } {
  const rng = opts.rng ?? Math.random;
  const useSeal = Boolean(opts.useStarSeal);
  const limit = opts.maxAttempts === 'max' ? Number.MAX_SAFE_INTEGER : Math.max(1, Math.floor(opts.maxAttempts));
  if (opts.stars >= 5) return { ok: false, error: 'Batu Roh sudah mencapai ★5 maksimum.' };

  let cur = state;
  let attempts = 0;
  let successes = 0;
  let failures = 0;
  let sealsUsed = 0;
  let goldSpent = 0;
  let stoppedReason: string | undefined;

  while (attempts < limit) {
    const matching = cur.gems.filter(
      (g) => g.kind === opts.kind && g.tier === 5 && Math.max(0, Math.min(5, Math.floor(g.stars ?? 0))) === opts.stars,
    );
    if (matching.length < 2) break;
    const [main, fodder] = matching;
    const info = getGemAscensionInfo(main);
    if (info.maxed) break;

    if (useSeal && (cur.consumables.starSeal ?? 0) < 1) {
      stoppedReason = 'Segel Pelindung Bintang habis — batch Batu T5 dihentikan aman!';
      break;
    }
    if (cur.gold < info.goldCost) {
      stoppedReason = 'Gold tidak mencukupi untuk melanjutkan batch Batu T5.';
      break;
    }

    const res = ascendGemPure(cur, main.id, [fodder.id], rng() * 100, useSeal);
    if (!res.ok) {
      stoppedReason = res.error;
      break;
    }

    cur = res.state;
    attempts += 1;
    goldSpent += info.goldCost;
    if (useSeal) sealsUsed += 1;
    if (res.success) successes += 1;
    else failures += 1;
  }

  if (attempts === 0) {
    return {
      ok: false,
      error: stoppedReason ?? `Butuh minimal 2× ${GEM_META[opts.kind].name} T5 ★${opts.stars} untuk Batch Ascension.`,
    };
  }

  const label = `Batch ${GEM_META[opts.kind].name} T5 ★${opts.stars} → ★${opts.stars + 1}`;
  const resultsSummary = `${attempts}× coba · ${successes} sukses · ${failures} pecah${
    sealsUsed > 0 ? ` · ${sealsUsed} Segel` : ''
  }`;

  return {
    ok: true,
    state: cur,
    summary: {
      kind: 'gem',
      label,
      attempts,
      successes,
      failures,
      sealsUsed,
      goldSpent,
      stonesSpent: 0,
      refundedStones: 0,
      stoppedReason,
      resultsSummary,
    },
  };
}
