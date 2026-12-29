import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  ascendGemPure,
  ascendItemPure,
  batchAscendGemsPure,
  batchAscendItemsPure,
  createCraftedItem,
  createGem,
  createInitialState,
  getEligibleAscensionSacrifices,
  getTotalEnhanceStonesInvested,
} from '../src/core/engine';

function makeAscensionState() {
  const base = createInitialState();
  return {
    ...base,
    gold: 100_000,
    materials: { ...base.materials, enhance_stone: 200 },
    consumables: { stabilizer: 2, reforgeCrystal: 2, starSeal: 1 },
  };
}

describe('Pyramid Same-Blueprint Ascension & Star Protection Seal', () => {
  it('rejects T3 Mythic weapon as fodder for T5 Mythic weapon (strict same-blueprintId)', () => {
    const t5Main = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 95, 5, 'mythic');
    const t3Fodder = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 90, 5, 'mythic');
    const t5ExactFodder = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 72, 5, 'mythic');

    const state = {
      ...makeAscensionState(),
      inventory: [t5Main, t3Fodder, t5ExactFodder],
    };

    const eligible = getEligibleAscensionSacrifices(state.inventory, t5Main);
    expect(eligible.map((i) => i.id)).toEqual([t5ExactFodder.id]);

    const rejected = ascendItemPure(state, t5Main.id, [t3Fodder.id], 0);
    expect(rejected.ok).toBe(false);
  });

  it('enforces same-star pyramid rule and excludes locked/equipped fodder', () => {
    const main = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 92, 4, 'legendary');
    main.stars = 1;
    const star0 = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 80, 4, 'legendary');
    star0.stars = 0;
    const lockedStar1 = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 80, 4, 'legendary');
    lockedStar1.stars = 1;
    lockedStar1.locked = true;
    const equippedStar1 = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 80, 4, 'legendary');
    equippedStar1.stars = 1;
    equippedStar1.equippedBy = 'kael';
    const validStar1 = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 75, 4, 'legendary');
    validStar1.stars = 1;

    const state = {
      ...makeAscensionState(),
      inventory: [main, star0, lockedStar1, equippedStar1, validStar1],
    };

    const eligible = getEligibleAscensionSacrifices(state.inventory, main);
    expect(eligible.map((i) => i.id)).toEqual([validStar1.id]);

    expect(ascendItemPure(state, main.id, [star0.id], 0).ok).toBe(false);
    expect(ascendItemPure(state, main.id, [lockedStar1.id], 0).ok).toBe(false);
    expect(ascendItemPure(state, main.id, [equippedStar1.id], 0).ok).toBe(false);
  });

  it('Star Protection Seal protects equipped main item on failure and consumes fodder + 1 seal', () => {
    const main = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 95, 5, 'mythic');
    main.enhanceLevel = 15;
    main.equippedBy = 'kael';
    const fodder = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 70, 5, 'mythic');
    const state = {
      ...makeAscensionState(),
      inventory: [main, fodder],
      heroLoadouts: { ...makeAscensionState().heroLoadouts, kael: { weapon: main.id } },
    };

    const res = ascendItemPure(state, main.id, [fodder.id], 99.9, true);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.success).toBe(false);
    expect(res.protectedBySeal).toBe(true);
    expect(res.refundedStones).toBe(0);
    expect(res.state.consumables.starSeal).toBe(0);
    expect(res.state.inventory.map((i) => i.id)).toEqual([main.id]);
    expect(res.state.heroLoadouts.kael?.weapon).toBe(main.id);
  });

  it('unsealed failure destroys both items, cleans Hero loadout slot, and refunds 65% Enhance Stones', () => {
    const main = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 94, 4, 'mythic');
    main.enhanceLevel = 15;
    main.equippedBy = 'kael';
    const fodder = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 70, 4, 'mythic');
    const state = {
      ...makeAscensionState(),
      inventory: [main, fodder],
      heroLoadouts: { ...makeAscensionState().heroLoadouts, kael: { weapon: main.id } },
    };

    const invested = getTotalEnhanceStonesInvested(main);
    const expectedRefund = Math.max(1, Math.round(invested * 0.65));

    const res = ascendItemPure(state, main.id, [fodder.id], 99.9, false);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.success).toBe(false);
    expect(res.protectedBySeal).toBe(false);
    expect(res.refundedStones).toBe(expectedRefund);
    expect(res.state.inventory).toHaveLength(0);
    expect(res.state.heroLoadouts.kael?.weapon).toBeUndefined();
    expect(res.state.materials.enhance_stone).toBe(200 - 4 + expectedRefund);
  });

  it('T5 Spirit Gem Ascension supports Star Protection Seal and destroys both when unsealed', () => {
    const g1 = createGem('ruby', 5, 0);
    const g2 = createGem('ruby', 5, 0);
    const wrongStar = createGem('ruby', 5, 1);
    const state = { ...makeAscensionState(), gems: [g1, g2, wrongStar] };

    expect(ascendGemPure(state, g1.id, [wrongStar.id], 0).ok).toBe(false);

    const protectedFail = ascendGemPure(state, g1.id, [g2.id], 99.9, true);
    expect(protectedFail.ok).toBe(true);
    if (protectedFail.ok) {
      expect(protectedFail.protectedBySeal).toBe(true);
      expect(protectedFail.state.consumables.starSeal).toBe(0);
      expect(protectedFail.state.gems.some((g) => g.id === g1.id)).toBe(true);
      expect(protectedFail.state.gems.some((g) => g.id === g2.id)).toBe(false);
    }

    const unsealedFail = ascendGemPure(state, g1.id, [g2.id], 99.9, false);
    expect(unsealedFail.ok).toBe(true);
    if (unsealedFail.ok) {
      expect(unsealedFail.protectedBySeal).toBe(false);
      expect(unsealedFail.state.gems.some((g) => g.id === g1.id)).toBe(false);
      expect(unsealedFail.state.gems.some((g) => g.id === g2.id)).toBe(false);
    }
  });

  it('batchAscendItemsPure protects equipped/locked/+1+ items, enforces same-blueprintId, and stops safely when Star Seals run out', () => {
    const equippedMain = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 98, 5, 'mythic');
    equippedMain.enhanceLevel = 45;
    equippedMain.equippedBy = 'kael';

    const lockedItem = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 92, 5, 'mythic');
    lockedItem.locked = true;

    const enhancedFree = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 90, 5, 'mythic');
    enhancedFree.enhanceLevel = 10;

    // 6 safe +0 free T5 Mythic weapons (3 pairs) + 1 T3 Mythic weapon (must NOT pair with T5)
    const freeT5 = Array.from({ length: 6 }, () => {
      const it = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 78, 5, 'mythic');
      it.locked = false;
      it.enhanceLevel = 0;
      return it;
    });
    const loneT3 = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 80, 5, 'mythic');
    loneT3.locked = false;

    const base = makeAscensionState();
    const state = {
      ...base,
      consumables: { ...base.consumables, starSeal: 2 },
      inventory: [equippedMain, lockedItem, enhancedFree, ...freeT5, loneT3],
    };

    // With 2 Star Seals and useStarSeal=true, batch MUST stop after exactly 2 attempts (never continues unsealed!)
    const res = batchAscendItemsPure(state, {
      mode: 'all_star0',
      maxAttempts: 'max',
      useStarSeal: true,
      rng: () => 0.99, // force failures to verify seal protection
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.attempts).toBe(2);
    expect(res.summary.sealsUsed).toBe(2);
    expect(res.summary.stoppedReason).toContain('Segel');
    expect(res.state.consumables.starSeal).toBe(0);

    // Protected items (+45 equipped, locked, +10 enhanced, lone T3) MUST remain 100% untouched!
    expect(res.state.inventory.some((i) => i.id === equippedMain.id && i.enhanceLevel === 45)).toBe(true);
    expect(res.state.inventory.some((i) => i.id === lockedItem.id && i.locked)).toBe(true);
    expect(res.state.inventory.some((i) => i.id === enhancedFree.id && i.enhanceLevel === 10)).toBe(true);
    expect(res.state.inventory.some((i) => i.id === loneT3.id)).toBe(true);
  });

  it('batchAscendGemsPure ascends matching T5 gem pairs and stops safely when seals deplete', () => {
    const base = makeAscensionState();
    const gems = Array.from({ length: 6 }, () => createGem('ruby', 5, 0));
    const state = {
      ...base,
      consumables: { ...base.consumables, starSeal: 1 },
      gems,
    };

    const res = batchAscendGemsPure(state, {
      kind: 'ruby',
      stars: 0,
      maxAttempts: 'max',
      useStarSeal: true,
      rng: () => 0.1, // success
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.attempts).toBe(1);
    expect(res.summary.successes).toBe(1);
    expect(res.summary.sealsUsed).toBe(1);
    expect(res.state.consumables.starSeal).toBe(0);
    expect(res.state.gems.filter((g) => g.stars === 1)).toHaveLength(1);
  });

  it('v3.5.2 Stress Test: batchAscendGemsPure processes 50,000 T5 gems in O(1) under 50ms (both unsealed & seal-capped)', () => {
    const base = makeAscensionState();
    const gems50k = Array.from({ length: 50_000 }, (_, i) => ({
      id: `t5_${i}`,
      kind: 'ruby' as const,
      tier: 5,
      stars: 0,
    }));

    // 1. Unsealed 50,000 T5 gems -> 25,000 attempts in 1 Binomial sample
    const richUnsealed = { ...base, gold: 500_000_000, gems: gems50k };
    const t0 = performance.now();
    const rUnsealed = batchAscendGemsPure(richUnsealed, {
      kind: 'ruby',
      stars: 0,
      maxAttempts: 'max',
      useStarSeal: false,
    });
    const elapsed1 = performance.now() - t0;
    expect(elapsed1).toBeLessThan(50);
    expect(rUnsealed.ok).toBe(true);
    if (!rUnsealed.ok) return;
    expect(rUnsealed.summary.attempts).toBe(25_000);
    expect(rUnsealed.summary.successes + rUnsealed.summary.failures).toBe(25_000);
    expect(rUnsealed.state.gems.filter((g) => g.stars === 1)).toHaveLength(rUnsealed.summary.successes);
    expect(rUnsealed.state.gems.filter((g) => g.stars === 0)).toHaveLength(0);

    // 2. Sealed 50,000 T5 gems with 500 Star Seals -> stops cleanly at exactly 500 attempts!
    const sealedState = {
      ...base,
      gold: 500_000_000,
      consumables: { ...base.consumables, starSeal: 500 },
      gems: gems50k,
    };
    const t1 = performance.now();
    const rSealed = batchAscendGemsPure(sealedState, {
      kind: 'ruby',
      stars: 0,
      maxAttempts: 'max',
      useStarSeal: true,
    });
    const elapsed2 = performance.now() - t1;
    expect(elapsed2).toBeLessThan(50);
    expect(rSealed.ok).toBe(true);
    if (!rSealed.ok) return;
    expect(rSealed.summary.attempts).toBe(500);
    expect(rSealed.summary.sealsUsed).toBe(500);
    expect(rSealed.state.consumables.starSeal).toBe(0);
    expect(rSealed.summary.stoppedReason).toContain('Segel');
    // Conservation under Star Seal: every success consumes 2 T5★0, every failure consumes 1 T5★0
    const expectedRem0 = 50_000 - (rSealed.summary.successes * 2 + rSealed.summary.failures);
    expect(rSealed.state.gems.filter((g) => g.stars === 0)).toHaveLength(expectedRem0);
    expect(rSealed.state.gems.filter((g) => g.stars === 1)).toHaveLength(rSealed.summary.successes);
  });
});
