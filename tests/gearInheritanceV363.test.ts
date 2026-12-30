import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  computeHeroStats,
  createEquipmentFilter,
  createCraftedItem,
  createGem,
  createInitialState,
  equipWithInheritancePure,
  filterAndSortEquipment,
  getGearInheritancePreview,
  getItemPowerScore,
  groupEquipmentDisplayEntries,
  hasInheritableProgress,
  inheritGearPure,
  shouldOfferEquipInheritance,
} from '../src/core/engine';

describe('v3.6.3 Modular Non-Destructive Gear Inheritance & Quality Visibility', () => {
  it('1. Gems-only cross-tier inheritance (T4 -> T5) is 100% FREE & conserves total gems when sockets overflow', () => {
    const st = createInitialState();
    st.transferScrolls = 3;
    st.gold = 50_000;
    st.gems = [];

    const donorT4 = createCraftedItem(BLUEPRINT_MAP.cd_armor, 90, 5, 'mythic');
    donorT4.gems = [createGem('jade', 5, 0), createGem('jade', 5, 0), createGem('amethyst', 5, 0)];
    const targetT5 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 96, 5, 'mythic');
    targetT5.gems = [];
    st.inventory = [donorT4, targetT5];

    const res = inheritGearPure(st, {
      donorId: donorT4.id,
      targetId: targetT5.id,
      transferGems: true,
      useScroll: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 100% FREE: 0 scrolls, 0 gold, 0 stones spent!
    expect(res.preview.freeGemsOnly).toBe(true);
    expect(res.preview.scrollCost).toBe(0);
    expect(res.state.transferScrolls).toBe(3);
    expect(res.state.gold).toBe(50_000);
    const nextDonor = res.state.inventory.find((i) => i.id === donorT4.id)!;
    const nextTarget = res.state.inventory.find((i) => i.id === targetT5.id)!;
    expect(nextDonor.gems).toHaveLength(0);
    expect(nextTarget.gems).toHaveLength(3);
    expect(nextTarget.gems!.map((g) => g.kind)).toEqual(['jade', 'jade', 'amethyst']);

    // Overflow socket test: T5 Mythic (3 gems) -> T4 Epic (2 sockets): 3rd gem safely returns to state.gems!
    const targetEpic2Sock = createCraftedItem(BLUEPRINT_MAP.cd_armor, 90, 5, 'epic'); // 2 sockets
    targetEpic2Sock.gems = [];
    const st2 = { ...res.state, inventory: [nextTarget, targetEpic2Sock] };
    const ovRes = inheritGearPure(st2, {
      donorId: nextTarget.id,
      targetId: targetEpic2Sock.id,
      transferGems: true,
    });
    expect(ovRes.ok).toBe(true);
    if (!ovRes.ok) return;
    expect(ovRes.preview.gemsMovedToTarget).toBe(2);
    expect(ovRes.preview.gemsReturnedToBag).toBe(1);
    const afterDonor = ovRes.state.inventory.find((i) => i.id === nextTarget.id)!;
    const afterTarget = ovRes.state.inventory.find((i) => i.id === targetEpic2Sock.id)!;
    // Exact gem conservation: 0 + 2 + 1 = 3 total gems!
    expect((afterDonor.gems?.length ?? 0) + (afterTarget.gems?.length ?? 0) + ovRes.state.gems.length).toBe(3);
  });

  it('2. Swapping 3 <-> 3 Spirit Gems between two full items preserves socket order with zero loss or duplication', () => {
    const st = createInitialState();
    st.gems = [];
    const a = createCraftedItem(BLUEPRINT_MAP.ps_armor, 92, 5, 'mythic');
    const b = createCraftedItem(BLUEPRINT_MAP.ps_armor, 98, 5, 'mythic');
    a.gems = [createGem('ruby', 5, 0), createGem('ruby', 5, 0), createGem('onyx', 5, 0)];
    b.gems = [createGem('jade', 5, 0), createGem('amethyst', 5, 0), createGem('topaz', 5, 0)];
    st.inventory = [a, b];

    const res = inheritGearPure(st, { donorId: a.id, targetId: b.id, transferGems: true });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const aAfter = res.state.inventory.find((i) => i.id === a.id)!;
    const bAfter = res.state.inventory.find((i) => i.id === b.id)!;
    expect(aAfter.gems!.map((g) => g.kind)).toEqual(['jade', 'amethyst', 'topaz']);
    expect(bAfter.gems!.map((g) => g.kind)).toEqual(['ruby', 'ruby', 'onyx']);
    const allIds = [...aAfter.gems!, ...bAfter.gems!, ...res.state.gems].map((g) => g.id);
    expect(new Set(allIds).size).toBe(6);
  });

  it('3. Anti-Exploit Guards strictly block cross-Tier, cross-Rarity (Common/Legendary -> Mythic), and cross-WeaponClass inheritance', () => {
    const st = createInitialState();
    st.transferScrolls = 5;

    const t4Mythic = createCraftedItem(BLUEPRINT_MAP.cd_armor, 95, 5, 'mythic');
    t4Mythic.stars = 5;
    t4Mythic.enhanceLevel = 90;
    const t5Mythic = createCraftedItem(BLUEPRINT_MAP.ps_armor, 98, 5, 'mythic');
    const t5Common = createCraftedItem(BLUEPRINT_MAP.ps_armor, 90, 5, 'common');
    t5Common.stars = 5;
    const t5Legend = createCraftedItem(BLUEPRINT_MAP.ps_armor, 90, 5, 'legendary');
    t5Legend.stars = 5;
    const shield = createCraftedItem(BLUEPRINT_MAP.ps_shieldblade, 95, 5, 'mythic');
    shield.enhanceLevel = 45;
    const daggers = createCraftedItem(BLUEPRINT_MAP.ps_twin_daggers, 95, 5, 'mythic');

    st.inventory = [t4Mythic, t5Mythic, t5Common, t5Legend, shield, daggers];

    // Cross-tier Sub-Stats & Stars MUST fail
    expect(inheritGearPure(st, { donorId: t4Mythic.id, targetId: t5Mythic.id, transferSubStats: true, useScroll: true }).ok).toBe(false);
    expect(inheritGearPure(st, { donorId: t4Mythic.id, targetId: t5Mythic.id, transferStars: true, useScroll: true }).ok).toBe(false);

    // Same-tier cross-Rarity exploit (T5 Common ★5 -> T5 Mythic ★0 & T5 Legendary ★5 -> T5 Mythic ★0) MUST fail!
    expect(inheritGearPure(st, { donorId: t5Common.id, targetId: t5Mythic.id, transferStars: true, useScroll: true }).ok).toBe(false);
    expect(inheritGearPure(st, { donorId: t5Legend.id, targetId: t5Mythic.id, transferStars: true, useScroll: true }).ok).toBe(false);
    expect(inheritGearPure(st, { donorId: t5Legend.id, targetId: t5Mythic.id, transferSubStats: true, useScroll: true }).ok).toBe(false);

    // Cross-WeaponClass (Shieldblade -> Twin Daggers) MUST fail even for Level!
    expect(inheritGearPure(st, { donorId: shield.id, targetId: daggers.id, transferLevel: true, useScroll: true }).ok).toBe(false);
  });

  it('4. Full Same-Tier+Rarity Inheritance (T5 Mythic Q84% ★5 +90 [3 Gems] [4× SSS] -> Q99% ★0 +0) processes Stars BEFORE Level with 0 cap cut & 1 Scroll total', () => {
    const st = createInitialState();
    st.transferScrolls = 2;
    st.gold = 1_000_000;

    const donor84 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 84, 5, 'mythic');
    donor84.stars = 5;
    donor84.enhanceLevel = 90;
    donor84.locked = true;
    donor84.equippedBy = 'kael';
    donor84.gems = [createGem('jade', 5, 0), createGem('jade', 5, 0), createGem('jade', 5, 0)];
    donor84.subStats = [
      { key: 'hpPct', label: 'HP', value: 15, suffix: '%', grade: 'SSS', locked: true },
      { key: 'defPct', label: 'DEF', value: 15, suffix: '%', grade: 'SSS', locked: true },
      { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SSS', locked: true },
      { key: 'dmgRed', label: 'Reduksi DMG', value: 10, suffix: '%', grade: 'SSS', locked: true },
    ];
    const target99 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 99, 5, 'mythic');
    target99.stars = 0;
    target99.enhanceLevel = 0;
    target99.gems = [];
    st.inventory = [donor84, target99];
    st.heroLoadouts.kael = { armor: donor84.id };

    const donorCpBefore = getItemPowerScore(donor84);
    const res = inheritGearPure(st, {
      donorId: donor84.id,
      targetId: target99.id,
      transferLevel: true,
      transferGems: true,
      transferSubStats: true,
      transferStars: true,
      levelMode: 'swap',
      useScroll: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 1 Scroll covers ALL 4 layers at 0 Gold!
    expect(res.preview.scrollCost).toBe(1);
    expect(res.preview.goldCost).toBe(0);
    expect(res.preview.refundedStones).toBe(0);
    expect(res.state.transferScrolls).toBe(1);

    // Non-destructive: Donor still exists & retains equippedBy/locked!
    const dAfter = res.state.inventory.find((i) => i.id === donor84.id)!;
    const tAfter = res.state.inventory.find((i) => i.id === target99.id)!;
    expect(dAfter).toBeDefined();
    expect(dAfter.locked).toBe(true);
    expect(dAfter.equippedBy).toBe('kael');
    expect(dAfter.stars).toBe(0);
    expect(dAfter.enhanceLevel).toBe(0);
    expect(dAfter.gems).toHaveLength(0);

    // Target Q99% received full ★5 +90, 3 gems, 4× SSS locked, & strictly beats old Q84% CP!
    expect(tAfter.stars).toBe(5);
    expect(tAfter.enhanceLevel).toBe(90);
    expect(tAfter.gems).toHaveLength(3);
    expect(tAfter.subStats.every((s) => s.grade === 'SSS' && s.locked)).toBe(true);
    expect(getItemPowerScore(tAfter)).toBeGreaterThan(donorCpBefore);

    // Edge case: Stars swapped WITHOUT Level clamps Donor safely to +15 with 80% Enhance Stone refund & starCapWarning!
    const edgePreview = getGearInheritancePreview(donor84, target99, {
      transferStars: true,
      transferLevel: false,
      useScroll: false,
    });
    expect(edgePreview.valid).toBe(true);
    expect(edgePreview.donorNewStars).toBe(0);
    expect(edgePreview.donorNewLevel).toBe(15);
    expect(edgePreview.refundedStones).toBeGreaterThan(0);
    expect(edgePreview.starCapWarning).toBeDefined();
    expect(edgePreview.goldCost).toBe(4000 * 25 * 5); // Gold Sink fallback when no scroll!
  });

  it('5. Hero 1-Click Equip Shortcut (shouldOfferEquipInheritance + equipWithInheritancePure) & Quality Sort/Stacking', () => {
    const st = createInitialState();
    st.transferScrolls = 2;
    const equipped84 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 84, 5, 'mythic');
    equipped84.stars = 5;
    equipped84.enhanceLevel = 90;
    equipped84.equippedBy = 'kael';
    equipped84.gems = [createGem('jade', 5, 0), createGem('jade', 5, 0), createGem('jade', 5, 0)];
    const fresh99 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 99, 5, 'mythic');
    fresh99.stars = 0;
    fresh99.enhanceLevel = 0;
    const plain80 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 80, 5, 'mythic');
    plain80.stars = 0;
    plain80.enhanceLevel = 0;
    st.inventory = [equipped84, plain80, fresh99];
    st.heroLoadouts.kael = { armor: equipped84.id };
    const cpBefore = computeHeroStats(st, 'kael').cp;

    // Smart detector offers inheritance for equipped84 -> fresh99, NOT for plain80 -> equipped84!
    const sug = shouldOfferEquipInheritance(equipped84, fresh99);
    expect(sug).not.toBeNull();
    expect(sug!.sameTierRarity).toBe(true);
    expect(sug!.defaultTransferStars).toBe(true);
    expect(sug!.defaultTransferLevel).toBe(true);
    expect(sug!.defaultTransferGems).toBe(true);
    expect(sug!.qualityDelta).toBe(15);
    expect(shouldOfferEquipInheritance(plain80, equipped84)).toBeNull();
    expect(hasInheritableProgress(equipped84)).toBe(true);

    // Atomic 1-click Equip + Inherit updates loadout, equippedBy, and Hero CP in 1 transaction!
    const eqRes = equipWithInheritancePure(st, 'kael', 'armor', fresh99.id, {
      transferLevel: true,
      transferGems: true,
      transferSubStats: true,
      transferStars: true,
      levelMode: 'swap',
      useScroll: true,
    });
    expect(eqRes.ok).toBe(true);
    if (!eqRes.ok) return;
    expect(eqRes.state.heroLoadouts.kael.armor).toBe(fresh99.id);
    expect(eqRes.state.inventory.find((i) => i.id === fresh99.id)?.equippedBy).toBe('kael');
    expect(eqRes.state.inventory.find((i) => i.id === equipped84.id)?.equippedBy).toBeNull();
    expect(computeHeroStats(eqRes.state, 'kael').cp).toBeGreaterThan(cpBefore);

    // Quality Sort (`sortBy: 'quality'`) & +0 Stacking picks Q99% as visible representative!
    const sorted = filterAndSortEquipment([plain80, fresh99], createEquipmentFilter({ sortBy: 'quality' }));
    expect(sorted[0].id).toBe(fresh99.id);
    const stacked = groupEquipmentDisplayEntries([plain80, fresh99], true);
    expect(stacked).toHaveLength(1);
    expect(stacked[0].item.id).toBe(fresh99.id);
    expect(stacked[0].stackCount).toBe(2);
  });
});
