import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  buildEquipmentCpMap,
  createCraftedItem,
  createEquipmentFilter,
  createGem,
  createGemFilter,
  filterAndSortEquipment,
  filterAndSortGems,
  getItemPowerScore,
  groupEquipmentDisplayEntries,
  matchesShopCustomerPreference,
} from '../src/core/engine';
import type { Customer } from '../src/core/types';

describe('v3.4.7 Unified Equipment & Spirit Gem Filters, Sorting, +0 Stacking & NPC Match', () => {
  it('filters Equipment by status, slot, rarity, tier, stars and supports all 6 descending sortBy modes', () => {
    const t1Weapon = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 70, 0, 'rare');
    t1Weapon.enhanceLevel = 12;
    t1Weapon.stars = 1;
    t1Weapon.baseValue = 200;

    const t5Weapon = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 4, 'mythic');
    t5Weapon.enhanceLevel = 5;
    t5Weapon.stars = 3;
    t5Weapon.equippedBy = 'kael';
    t5Weapon.baseValue = 3500;

    const t4Ring = createCraftedItem(BLUEPRINT_MAP.cd_ring, 90, 2, 'legendary');
    t4Ring.enhanceLevel = 20;
    t4Ring.stars = 2;
    t4Ring.baseValue = 1800;

    const t3Armor = createCraftedItem(BLUEPRINT_MAP.ca_armor, 82, 1, 'epic');
    t3Armor.enhanceLevel = 0;
    t3Armor.stars = 0;
    t3Armor.baseValue = 900;

    const items = [t1Weapon, t5Weapon, t4Ring, t3Armor];
    const cpMap = buildEquipmentCpMap(items);

    // Multi-filter checks
    expect(filterAndSortEquipment(items, createEquipmentFilter({ status: 'equipped' }), { cpMap }).map((i) => i.id)).toEqual([t5Weapon.id]);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ status: 'free' }), { cpMap })).toHaveLength(3);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ slot: 'ring' }), { cpMap }).map((i) => i.id)).toEqual([t4Ring.id]);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ rarity: 'mythic', tier: 5, stars: 3 }), { cpMap }).map((i) => i.id)).toEqual([t5Weapon.id]);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ slot: 'weapon', tier: 1, stars: 1 }), { cpMap }).map((i) => i.id)).toEqual([t1Weapon.id]);

    // All 6 sortBy modes (descending)
    expect(filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'enhance' }), { cpMap })[0].id).toBe(t4Ring.id);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'stars' }), { cpMap })[0].id).toBe(t5Weapon.id);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'rarity' }), { cpMap })[0].id).toBe(t5Weapon.id);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'tier' }), { cpMap })[0].id).toBe(t5Weapon.id);
    expect(filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'price' }), { cpMap })[0].id).toBe(t5Weapon.id);

    const byCp = filterAndSortEquipment(items, createEquipmentFilter({ sortBy: 'cp' }), { cpMap });
    for (let i = 1; i < byCp.length; i++) {
      expect(getItemPowerScore(byCp[i - 1])).toBeGreaterThanOrEqual(getItemPowerScore(byCp[i]));
    }
  });

  it('groupEquipmentDisplayEntries stacks identical free +0 items picking highest-CP roll and NEVER stacks +1+, locked, equipped, or socketed items', () => {
    const bp = BLUEPRINT_MAP.ca_weapon;
    const lowRoll = createCraftedItem(bp, 62, 0, 'legendary');
    lowRoll.subStats = [{ key: 'atk', label: 'ATK', value: 5, suffix: '', grade: 'B' }];

    const highRoll = createCraftedItem(bp, 99, 4, 'legendary');
    highRoll.subStats = [{ key: 'atk', label: 'ATK', value: 180, suffix: '', grade: 'SSS' }];

    const midRoll = createCraftedItem(bp, 80, 1, 'legendary');
    midRoll.subStats = [{ key: 'atk', label: 'ATK', value: 40, suffix: '', grade: 'A' }];

    const enhanced = createCraftedItem(bp, 85, 1, 'legendary');
    enhanced.enhanceLevel = 1;

    const locked = createCraftedItem(bp, 85, 1, 'legendary');
    locked.locked = true;

    const equipped = createCraftedItem(bp, 85, 1, 'legendary');
    equipped.equippedBy = 'kael';

    const socketed = createCraftedItem(bp, 85, 1, 'legendary');
    socketed.gems = [createGem('ruby', 3)];

    // Put lowRoll BEFORE highRoll so we prove the representative updates to highRoll!
    const all = [lowRoll, midRoll, highRoll, enhanced, locked, equipped, socketed];

    // stackDuplicates: false -> all 7 remain standalone
    const unstacked = groupEquipmentDisplayEntries(all, false);
    expect(unstacked).toHaveLength(7);
    expect(unstacked.every((e) => e.stackCount === 1)).toBe(true);

    // stackDuplicates: true -> 3 free +0 identical items merge into 1 stack (count 3, rep = highRoll),
    // while enhanced, locked, equipped, socketed remain 4 separate entries -> total 5 entries!
    const stacked = groupEquipmentDisplayEntries(all, true);
    expect(stacked).toHaveLength(5);

    const merged = stacked.find((e) => e.stackCount === 3);
    expect(merged).toBeDefined();
    expect(merged!.item.id).toBe(highRoll.id);
    expect(merged!.cp).toBe(getItemPowerScore(highRoll));
    expect(merged!.stackedIds).toHaveLength(3);

    const protectedIds = new Set(stacked.filter((e) => e.stackCount === 1).map((e) => e.item.id));
    expect(protectedIds.has(enhanced.id)).toBe(true);
    expect(protectedIds.has(locked.id)).toBe(true);
    expect(protectedIds.has(equipped.id)).toBe(true);
    expect(protectedIds.has(socketed.id)).toBe(true);
  });

  it('filterAndSortGems filters by kind/tier and sorts by tier, qty, or kind; matchesShopCustomerPreference checks requested slot', () => {
    const gems = [
      createGem('ruby', 1),
      createGem('ruby', 1),
      createGem('ruby', 1),
      createGem('ruby', 4),
      createGem('sapphire', 5, 2),
      createGem('jade', 3),
      createGem('onyx', 2),
      createGem('onyx', 2),
    ];

    const onlyRuby = filterAndSortGems(gems, createGemFilter({ kind: 'ruby' }));
    expect(onlyRuby).toHaveLength(2);
    expect(onlyRuby[0].tier).toBe(4);
    expect(onlyRuby[1].count).toBe(3);

    const onlyT2 = filterAndSortGems(gems, createGemFilter({ tier: 2 }));
    expect(onlyT2).toHaveLength(1);
    expect(onlyT2[0].kind).toBe('onyx');
    expect(onlyT2[0].count).toBe(2);

    const byQty = filterAndSortGems(gems, createGemFilter({ sortBy: 'qty' }));
    expect(byQty[0].kind).toBe('ruby');
    expect(byQty[0].tier).toBe(1);
    expect(byQty[0].count).toBe(3);

    const byKind = filterAndSortGems(gems, createGemFilter({ sortBy: 'kind' }));
    expect(byKind.map((g) => g.kind)).toEqual(['ruby', 'ruby', 'sapphire', 'jade', 'onyx']);

    const customer: Customer = {
      id: 'cust_1',
      name: 'Qiu Lan',
      title: 'Pendekar Cincin',
      portrait: '/assets/portraits/char_cultivator.webp',
      requestedSlot: 'ring',
      budgetMultiplier: 1.1,
      patience: 85,
      surcharged: false,
      discounted: false,
      quote: 'Carikan cincin terbaik!',
    };
    const ring = createCraftedItem(BLUEPRINT_MAP.cd_ring, 90, 2, 'epic');
    const weapon = createCraftedItem(BLUEPRINT_MAP.cd_twin_daggers, 90, 2, 'epic');
    expect(matchesShopCustomerPreference(ring, customer)).toBe(true);
    expect(matchesShopCustomerPreference(weapon, customer)).toBe(false);
    expect(matchesShopCustomerPreference(weapon, null)).toBe(true);
  });
});
