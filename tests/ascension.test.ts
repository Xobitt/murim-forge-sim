import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  ascendGemPure,
  ascendItemPure,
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
});
