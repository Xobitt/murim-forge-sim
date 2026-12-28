import type { CraftedItem, GameState, GemKind, SlotId, SpiritGem } from '../types';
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
