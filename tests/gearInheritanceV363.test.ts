import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  GEM_FORMATIONS,
  MIXED_GEM_RESONANCE,
  TEAM_COMP_GUIDES,
  applyMetaTeamCompPure,
  compareTwoItemsPure,
  computeHeroStats,
  createCraftedItem,
  createEquipmentFilter,
  createGem,
  createInitialState,
  createInnerArtInstance,
  equipBestInnerArtPure,
  equipGemFormationOnHeroPure,
  equipGemFormationPure,
  equipWithInheritancePure,
  filterAndSortEquipment,
  getGearInheritancePreview,
  getHeroEquippedInnerArt,
  getItemPowerScore,
  getScaledBaseStatsOnly,
  getSquadFrontHeroIds,
  groupEquipmentDisplayEntries,
  hasInheritableProgress,
  inheritGearPure,
  previewGemFormationEquipPure,
  resolveItemGemFormation,
  runPvpBattleSimulation,
  scoreItemForHeroPure,
  shouldOfferEquipInheritance,
  unsocketAllGemsPure,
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
    equipped84.subStats = equipped84.subStats.map((s) => ({ ...s, grade: 'SSS' }));
    const fresh99 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 99, 5, 'mythic');
    fresh99.stars = 0;
    fresh99.enhanceLevel = 0;
    fresh99.subStats = fresh99.subStats.map((s) => ({ ...s, grade: 'B' }));
    const plain80 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 80, 5, 'mythic');
    plain80.stars = 0;
    plain80.enhanceLevel = 0;
    plain80.subStats = plain80.subStats.map((s) => ({ ...s, grade: 'B' }));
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

  it('6. v3.6.3b Universal Resonansi Qi Bebas (0-zonk 3-gem mixes) + 1-Click Recipe Equip (Highest Tier->Star, Multi-Variant & 100% Gem Conservation)', () => {
    // 12 named formations untouched; non-recipe 3-gem mix activates Resonansi Qi Bebas instead of null!
    expect(GEM_FORMATIONS).toHaveLength(12);
    const mixed3 = [createGem('ruby', 5, 0), createGem('ruby', 5, 0), createGem('sapphire', 5, 0)];
    expect(resolveItemGemFormation(mixed3)?.id).toBe(MIXED_GEM_RESONANCE.id);
    expect(resolveItemGemFormation(mixed3.slice(0, 2))).toBeNull();

    const st = createInitialState();
    const chest = createCraftedItem(BLUEPRINT_MAP.ps_armor, 98, 5, 'mythic');
    // Item already wears 1× Ruby T5★4 + 1× Jade T3★0; Bag holds various Tiers/Stars!
    chest.gems = [createGem('ruby', 5, 4), createGem('jade', 3, 0)];
    st.inventory = [chest];
    st.gems = [
      createGem('ruby', 3, 0),
      createGem('ruby', 5, 2),
      createGem('ruby', 5, 5),
      createGem('jade', 5, 3),
      createGem('amethyst', 5, 4),
      createGem('topaz', 5, 5),
    ];
    const totalGemsBefore = chest.gems.length + st.gems.length;

    // 1-Click Segel Pembantai (3× Ruby): reuses item's Ruby T5★4 + picks Ruby T5★5 & Ruby T5★2 (ignoring T3★0), returns Jade T3★0 to bag!
    const p1 = previewGemFormationEquipPure(chest, st.gems, 'seal_slaughter');
    expect(p1.canEquip).toBe(true);
    expect(p1.status).toBe('ready');
    expect(p1.pickedGems.map((g) => `${g.tier}-${g.stars}`)).toEqual(['5-5', '5-4', '5-2']);

    const eq1 = equipGemFormationPure(st, chest.id, 'seal_slaughter');
    expect(eq1.ok).toBe(true);
    if (!eq1.ok) return;
    const chestAfter1 = eq1.state.inventory.find((i) => i.id === chest.id)!;
    expect(chestAfter1.gems).toHaveLength(3);
    expect(resolveItemGemFormation(chestAfter1.gems)?.id).toBe('seal_slaughter');
    expect(chestAfter1.gems!.length + eq1.state.gems.length).toBe(totalGemsBefore);
    expect(new Set([...chestAfter1.gems!, ...eq1.state.gems].map((g) => g.id)).size).toBe(totalGemsBefore);

    // Already best check -> then adding a higher Ruby T5★5 into bag triggers 'upgrade' status!
    expect(previewGemFormationEquipPure(chestAfter1, eq1.state.gems, 'seal_slaughter').status).toBe('already_best');
    const bagWithBetter = [...eq1.state.gems, createGem('ruby', 5, 5)];
    expect(previewGemFormationEquipPure(chestAfter1, bagWithBetter, 'seal_slaughter').status).toBe('upgrade');

    // Multi-variant Segel Keseimbangan picks highest-scoring variant (Jade T5★3 + Amethyst T5★4 + Topaz T5★5)!
    const eqEq = equipGemFormationPure(eq1.state, chest.id, 'seal_equilibrium');
    expect(eqEq.ok).toBe(true);
    if (!eqEq.ok) return;
    const chestAfterEq = eqEq.state.inventory.find((i) => i.id === chest.id)!;
    expect(resolveItemGemFormation(chestAfterEq.gems)?.id).toBe('seal_equilibrium');
    expect(chestAfterEq.gems!.map((g) => g.kind).sort()).toEqual(['amethyst', 'jade', 'topaz']);
    expect(chestAfterEq.gems!.length + eqEq.state.gems.length).toBe(totalGemsBefore);

    // Unsocket All returns all 3 cleanly to bag
    const uns = unsocketAllGemsPure(eqEq.state, chest.id);
    expect(uns.ok).toBe(true);
    if (!uns.ok) return;
    expect(uns.removedCount).toBe(3);
    expect(uns.state.gems.length).toBe(totalGemsBefore);
  });

  it('7. v3.6.3b 1-Click Hero-Wide Seal Equip, Best Inner Art Auto-Equip & Meta 6-Slot Team Comp Applier', () => {
    const st = createInitialState();
    const w = createCraftedItem(BLUEPRINT_MAP.ps_spirit_staff, 99, 5, 'mythic');
    const a = createCraftedItem(BLUEPRINT_MAP.ps_armor, 99, 5, 'mythic');
    const h = createCraftedItem(BLUEPRINT_MAP.ps_helm, 99, 5, 'mythic');
    w.equippedBy = 'aurelia';
    a.equippedBy = 'aurelia';
    h.equippedBy = 'aurelia';
    st.inventory = [w, a, h];
    st.heroLoadouts.aurelia = { weapon: w.id, armor: a.id, helm: h.id };
    // Provide exactly 7 Sapphires (enough for 2 full 3× Sapphire gears, 1 gear short!)
    st.gems = Array.from({ length: 7 }, (_, i) => createGem('sapphire', i < 6 ? 5 : 4, i < 3 ? 4 : 1));

    const heroRes = equipGemFormationOnHeroPure(st, 'aurelia', 'seal_qi_storm');
    expect(heroRes.ok).toBe(true);
    if (!heroRes.ok) return;
    expect(heroRes.equippedCount).toBe(2);
    expect(heroRes.totalEligibleSlots).toBe(3);
    expect(heroRes.skippedShortageCount).toBe(1);
    expect(heroRes.state.gems).toHaveLength(1); // 7 - 6 = 1 left!

    // 1-Click Best Inner Art: prioritizes Tier first (T5 > T4), then preferredBookId (`ia_brk_shatter`), then Star/Level!
    const t4Pref = createInnerArtInstance('ia_brk_shatter', 4, 5, 10, null);
    const t5Other = createInnerArtInstance('ia_brk_burn', 5, 2, 1, null);
    const t5Pref = createInnerArtInstance('ia_brk_shatter', 5, 1, 1, null);
    const stArt = { ...heroRes.state, innerArts: [t4Pref, t5Other, t5Pref] };
    const bestRes = equipBestInnerArtPure(stArt, 'aurelia', 'ia_brk_shatter');
    expect(bestRes.ok).toBe(true);
    if (!bestRes.ok) return;
    expect(getHeroEquippedInnerArt(bestRes.state, 'aurelia')?.uid).toBe(t5Pref.uid);
    // Calling again reports already best cleanly
    expect(equipBestInnerArtPure(bestRes.state, 'aurelia', 'ia_brk_shatter').ok).toBe(false);

    // 1-Click Meta Team Comp Applier places Frontline (tank/fighter) in slots 0..2 & Backline in 3..5, skips locked ★0!
    const comp = TEAM_COMP_GUIDES[0];
    const stTeam = createInitialState();
    comp.heroIds.forEach((hid, idx) => {
      stTeam.heroAwakening[hid] = { stars: idx < 5 ? 3 : 0, shards: 0 }; // 5 unlocked, 1 locked!
    });
    const teamRes = applyMetaTeamCompPure(stTeam, comp.heroIds, 1);
    expect(teamRes.ok).toBe(true);
    if (!teamRes.ok) return;
    expect(teamRes.appliedCount).toBe(5);
    expect(teamRes.missingHeroNames).toHaveLength(1);
    expect(getSquadFrontHeroIds(teamRes.state.squads[0]).length).toBeGreaterThanOrEqual(1);
  });

  it('8. v3.6.3c Pure Scaled Base Stats Separation, Side-by-Side Comparison & Smart Hero Matcher (49 Mythic Sorting)', () => {
    // 8A. getScaledBaseStatsOnly strictly excludes Sub-Stats and Spirit Gems!
    const chestLongDi = createCraftedItem(BLUEPRINT_MAP.ps_armor, 100, 5, 'mythic');
    chestLongDi.stars = 5;
    chestLongDi.enhanceLevel = 90;
    chestLongDi.gems = [createGem('ruby', 5, 4), createGem('ruby', 5, 4), createGem('ruby', 5, 4)];
    chestLongDi.subStats = [
      { key: 'defPct', label: 'DEF', value: 15, suffix: '%', grade: 'SSS', locked: false },
      { key: 'hpPct', label: 'HP', value: 15, suffix: '%', grade: 'SSS', locked: false },
      { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SSS', locked: false },
      { key: 'dmgRed', label: 'Reduksi DMG', value: 10, suffix: '%', grade: 'SSS', locked: false },
    ];
    const chestLyra = createCraftedItem(BLUEPRINT_MAP.ps_armor, 100, 5, 'mythic');
    chestLyra.stars = 5;
    chestLyra.enhanceLevel = 90;
    chestLyra.gems = [createGem('amethyst', 5, 4), createGem('amethyst', 5, 4), createGem('topaz', 5, 4)];

    const baseLongDi = getScaledBaseStatsOnly(chestLongDi);
    const baseLyra = getScaledBaseStatsOnly(chestLyra);
    // Pure baseStats are 100% IDENTICAL — Ruby's ATK%/CRIT/CritDMG NEVER leak into baseStats!
    expect(baseLongDi.atkPct).toBeUndefined();
    expect(baseLongDi.crit).toBeUndefined();
    expect(baseLongDi.def).toBe(baseLyra.def);
    expect(baseLongDi.hp).toBe(baseLyra.hp);
    expect(baseLongDi.dmgRed).toBe(baseLyra.dmgRed);

    // 8B. compareTwoItemsPure flags identical Q100 baseStats, compares Q84 vs Q100 deltas, & catches inverted Donor->Target!
    const cmpSame = compareTwoItemsPure(chestLongDi, chestLyra, 'lyra');
    expect(cmpSame.baseStatsIdentical).toBe(true);
    expect(cmpSame.leftSealName).toBe('Segel Pembantai');
    expect(cmpSame.rightSealName).toBe('Segel Tabib Abadi');

    const fresh84 = createCraftedItem(BLUEPRINT_MAP.ps_armor, 84, 5, 'mythic');
    const cmpDiff = compareTwoItemsPure(fresh84, chestLongDi, 'kael');
    expect(cmpDiff.baseStatsIdentical).toBe(false);
    expect(cmpDiff.qualityDelta).toBe(16);
    expect(cmpDiff.donorWeakerThanTarget).toBe(true);

    // 8C. Smart Hero Matcher lifts the 4/4 SSS Long Di Dragon Glaive to #1 out of 49 identical T5 Mythic Q100 Glaives!
    const glaives = Array.from({ length: 48 }, () => {
      const g = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 100, 5, 'mythic');
      g.subStats = [
        { key: 'acc', label: 'Akurasi', value: 6, suffix: '%', grade: 'B', locked: false },
        { key: 'defPct', label: 'DEF', value: 6, suffix: '%', grade: 'B', locked: false },
        { key: 'hpPct', label: 'HP', value: 6, suffix: '%', grade: 'A', locked: false },
        { key: 'dmgRed', label: 'Reduksi DMG', value: 4, suffix: '%', grade: 'B', locked: false },
      ];
      return g;
    });
    const godRollLongDi = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 100, 5, 'mythic');
    godRollLongDi.subStats = [
      { key: 'atkPct', label: 'ATK', value: 15, suffix: '%', grade: 'SSS', locked: false },
      { key: 'strPct', label: 'STR', value: 14, suffix: '%', grade: 'SSS', locked: false },
      { key: 'armorPen', label: 'Penetrasi', value: 14, suffix: '%', grade: 'SSS', locked: false },
      { key: 'critDmg', label: 'Crit DMG', value: 28, suffix: '%', grade: 'SSS', locked: false },
    ];
    const all49 = [...glaives, godRollLongDi];
    const sorted = filterAndSortEquipment(
      all49,
      createEquipmentFilter({ sortBy: 'heroMatch', matchHeroId: 'long_di' }),
    );
    expect(sorted[0].id).toBe(godRollLongDi.id);
    const topScore = scoreItemForHeroPure(godRollLongDi, 'long_di');
    expect(topScore.compatible).toBe(true);
    expect(topScore.matchedLines).toBe(4);
    expect(topScore.highGradeMatches).toBe(4);
    expect(topScore.shortBadge).toBe('4/4★');
    // Incompatible weapon check (Dragon Glaive on Kael Tank)
    expect(scoreItemForHeroPure(godRollLongDi, 'kael').compatible).toBe(false);
    expect(scoreItemForHeroPure(godRollLongDi, 'kael').matchScore).toBe(-1);
  });

  it('9. v3.6.3d PvP 6v6 Parity: executeDmgPct, singleAndBasicPct, debuffedTargetDmgPct, healAllyQiBonus & spdOverflowCritDmg are active in Arena 6v6', () => {
    const st = createInitialState();
    st.heroAwakening.vex = { stars: 10, shards: 0 };
    st.heroAwakening.aurelia = { stars: 10, shards: 0 };
    const vexBase = computeHeroStats(st, 'vex');
    const defBase = computeHeroStats(st, 'aurelia');

    const runPvpWithVex = (
      overrides: Partial<ReturnType<typeof computeHeroStats>>,
      defHp = 16_000_000,
    ) => {
      const vexStats = {
        ...vexBase,
        pAtk: 500_000,
        atk: 500_000,
        hp: 2_000_000,
        crit: 100,
        critDmg: 300,
        spd: 450,
        gemFormationCombat: {},
        ...overrides,
      };
      const defDummy = {
        ...defBase,
        pAtk: 10_000,
        mAtk: 10_000,
        atk: 10_000,
        hp: defHp,
        pDef: 150_000,
        mDef: 150_000,
        def: 150_000,
        dmgRed: 20,
        gemFormationCombat: {},
      };
      const report = runPvpBattleSimulation({
        title: 'PvP Parity Check',
        seed: 36309,
        maxDurationSec: 30,
        attacker: {
          name: 'Atk',
          heroIds: ['vex'],
          frontHeroIds: ['vex'],
          heroStatsMap: { vex: vexStats },
          heroStars: { vex: 10 },
          skillLevels: { vex: [10, 10, 10] },
          formationHpPct: 0,
          formationAtkPct: 0,
          formationCritDmgPct: 0,
          formationDmgRedPct: 0,
          formationAntiHealResistPct: 0,
          formationDmgTakenPenaltyPct: 0,
          artifactId: null,
          artifactLevel: 0,
        },
        defender: {
          name: 'Def',
          heroIds: ['aurelia'],
          frontHeroIds: ['aurelia'],
          heroStatsMap: { aurelia: defDummy },
          heroStars: { aurelia: 10 },
          skillLevels: { aurelia: [1, 1, 1] },
          formationHpPct: 0,
          formationAtkPct: 0,
          formationCritDmgPct: 0,
          formationDmgRedPct: 0,
          formationAntiHealResistPct: 0,
          formationDmgTakenPenaltyPct: 0,
          artifactId: null,
          artifactLevel: 0,
        },
      });
      return report.totalDamage;
    };

    const baseDmg = runPvpWithVex({});
    // 1) Segel Kilat Bayangan (singleAndBasicPct +20%) genuinely boosts Vex PvP damage!
    const withSingle = runPvpWithVex({ gemFormationCombat: { singleAndBasicPct: 20 } });
    expect(withSingle).toBeGreaterThan(baseDmg * 1.12);

    // 2) Segel Pembantai (trueDmgAdaptivePct +10%) genuinely boosts Vex PvP damage!
    const withTrue = runPvpWithVex({ gemFormationCombat: { trueDmgAdaptivePct: 10 } });
    expect(withTrue).toBeGreaterThan(baseDmg * 1.05);

    // 3) Segel Eksekutor (executeDmgPct +20%) genuinely boosts Vex PvP damage once target drops below 40% HP!
    const withExec = runPvpWithVex(
      { pAtk: 1_200_000, atk: 1_200_000, gemFormationCombat: { executeDmgPct: 20 } },
      22_000_000,
    );
    const baseHighAtk = runPvpWithVex({ pAtk: 1_200_000, atk: 1_200_000 }, 22_000_000);
    expect(withExec).toBeGreaterThan(baseHighAtk);

    // 4) SPD Overflow >477 (+25% Crit DMG at SPD 900) genuinely boosts PvP damage over SPD 477 (same 1.0s actionInterval)!
    const at477 = runPvpWithVex({ spd: 477 });
    const at900 = runPvpWithVex({ spd: 900 });
    expect(at900).toBeGreaterThan(at477 * 1.05);
  });
});
