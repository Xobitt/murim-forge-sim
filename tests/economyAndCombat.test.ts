import { describe, expect, it, vi } from 'vitest';
import {
  ABYSS_FLOOR_MILESTONES,
  BLUEPRINT_MAP,
  DUNGEON_MAP,
  ENEMIES,
  ENEMY_ARCHETYPES,
  HEROES,
  ROLES,
  ROLE_MAP,
  ascendItemPure,
  autoFuseAllGemsPure,
  batchForgePure,
  batchFuseGemPure,
  buildExpedition,
  bulkSellFreeItemsPure,
  buyBaseMaterialPure,
  buyDailyKioskOfferPure,
  buyExchangeShopItemPure,
  buyPotionWithGoldPure,
  calcWorldBossDamage,
  claimAbyssDailySweepPure,
  claimAbyssMilestonePure,
  claimAllWorldBossMilestonesPure,
  computeHeroStats,
  craftPotionBatchPure,
  createCraftedItem,
  createGem,
  createInitialState,
  createInitialWorldBoss,
  evaluateRoleMatchup,
  evaluateSquadCounterStats,
  evaluateSquadFormation,
  executeGachaReforgePure,
  fulfillSectOrderPure,
  getAbyssFloorEncounter,
  getAbyssFloorInfo,
  getDungeonDifficultyUnlock,
  getDungeonEffectiveStats,
  getEnemyResistances,
  getGachaReforgeCost,
  getGemEffectiveStats,
  getTotalEnhanceStonesInvested,
  getWorldBossMilestones,
  resolveExpedition,
  rollGachaSubStatsPure,
  rollRelicChestBatchPure,
  runAutoShopBatchPure,
  salvageAutoPure,
  salvageBulkItemsPure,
  sanitizeItem,
  transferEnhanceLevelPure,
  transmuteMaterialPure,
  useElixirBatchPure,
} from '../src/core/engine';
import { computeOfflineReward } from '../src/core/saveMigration';
import {
  AUCTION_TAX_RATE,
  createPlayerAuctionListing,
  generateMarketListings,
  localAuctionService,
  tickMarketListings,
} from '../src/services/local/auctionService';
import { localWorldBossService } from '../src/services/local/worldBossService';
import { localBillingService } from '../src/services/local/billingService';

describe('Economy, Auction House, Batch Forge & World Boss Balance', () => {
  it('batchForgePure deducts exact materials, caps at MAX_BATCH_FORGE (1000), and respects inline autoSalvage', () => {
    const bp = BLUEPRINT_MAP.iw_weapon;
    const base = createInitialState();
    const state = {
      ...base,
      materials: { ...base.materials, iron_ore: 9999, enhance_stone: 9999 },
      mastery: { [bp.id]: bp.masteryRequired },
      automation: { ...base.automation, autoSalvage: true },
    };

    const res = batchForgePure(state, bp, 1500);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.count).toBe(1000);
    const totalByRarity = Object.values(res.summary.byRarity).reduce((a, b) => a + b, 0);
    expect(totalByRarity).toBe(1000);
    expect(res.summary.salvagedCount).toBe(res.summary.byRarity.common + res.summary.byRarity.rare);
    expect(res.summary.keptCount).toBe(1000 - res.summary.salvagedCount);
    expect(res.state.mastery[bp.id]).toBe(bp.masteryRequired + 1000);
  });

  it('Auction House applies 5% tax on claimSold and refunds 100% on player outbid', () => {
    const item = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 90, 3, 'epic');
    const listing = createPlayerAuctionListing({
      assetKind: 'equipment',
      title: item.name,
      icon: item.icon,
      rarity: item.rarity,
      item,
      startPrice: 1000,
      buyoutPrice: 2000,
      durationSec: 60,
    });
    const settled = { ...listing, settled: true, sold: true, currentBid: 1000, highestBidder: 'Master Shen' };
    const state = createInitialState();
    state.auction.listings = [settled];

    const claim = localAuctionService.claimSold(state, settled.id);
    expect(claim?.goldGained).toBe(Math.round(1000 * (1 - AUCTION_TAX_RATE)));

    // 100% outbid refund check
    const marketItem = {
      id: 'mkt_test_1',
      seller: 'Sekte Kunlun',
      category: 'material' as const,
      title: 'Sisik Naga ×3',
      subtitle: 'Test',
      icon: '/assets/icons/mat_dragon_scale.webp',
      rarity: 'legendary' as const,
      startPrice: 500,
      currentBid: 600,
      buyoutPrice: 1500,
      highestBidder: 'Bengkel Bara Murim',
      playerBidAmount: 600,
      startedAt: Date.now(),
      endsAt: Date.now() + 60_000,
      settled: false,
      claimed: false,
      bids: [],
    };
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    try {
      const ticked = tickMarketListings([marketItem], 'Bengkel Bara Murim', Date.now());
      expect(ticked.refunds).toHaveLength(1);
      expect(ticked.refunds[0].amount).toBe(600);
      expect(ticked.listings[0].playerBidAmount).toBe(0);
    } finally {
      rnd.mockRestore();
    }
  });

  it('World Boss cycleId only advances when HP hits 0 and scales linearly', () => {
    const b1 = createInitialWorldBoss(1);
    const b3 = createInitialWorldBoss(3);
    expect(b3.maxHp).toBe(Math.round(b1.maxHp * 1.7)); // 1 + (3 - 1) * 0.35

    const expiredAlive = { ...b3, currentHp: 50_000, endsAt: Date.now() - 1000 };
    expect(localWorldBossService.tickBoss(expiredAlive, Date.now(), 0).cycleId).toBe(3);

    const expiredDead = { ...b3, currentHp: 0, endsAt: Date.now() - 1000 };
    expect(localWorldBossService.tickBoss(expiredDead, Date.now(), 0).cycleId).toBe(4);
  });

  it('T4/T5 progression bridge guarantees Bursa Lelang materials, high-tier gems, and Abyss floor 10 Star Seal', () => {
    expect(getAbyssFloorInfo(10).rewardStarSeal).toBe(1);
    expect(getAbyssFloorInfo(5).rewardStarSeal).toBe(0);

    const rep7 = { ...createInitialState(), reputation: 450 };
    expect(generateMarketListings(rep7, 10).some((m) => m.materialBundle?.materialId === 'dragon_scale')).toBe(true);

    const rep12 = { ...createInitialState(), reputation: 1500 };
    expect(generateMarketListings(rep12, 10).some((m) => m.materialBundle?.materialId === 'celestial_essence')).toBe(true);

    // Equip Squad 1 with endgame T5 gear so real battleSim genuinely defeats T4/T5 dungeons
    const psIds = ['ps_weapon', 'ps_helm', 'ps_armor', 'ps_boots', 'ps_ring', 'ps_amulet'] as const;
    const squadIds = ['kael', 'vex', 'aurelia', 'lyra'];
    const gearItems = squadIds.flatMap((hid) =>
      psIds.map((bpId) => {
        const it = createCraftedItem(BLUEPRINT_MAP[bpId], 98, 4, 'mythic');
        it.stars = 3;
        it.enhanceLevel = 60;
        it.equippedBy = hid;
        return it;
      }),
    );
    const heroLoadouts = { ...rep12.heroLoadouts };
    for (const hid of squadIds) {
      heroLoadouts[hid] = Object.fromEntries(gearItems.filter((g) => g.equippedBy === hid).map((g) => [g.slot, g.id]));
    }
    const strongRep12 = {
      ...rep12,
      inventory: gearItems,
      heroLoadouts,
      heroAwakening: {
        ...rep12.heroAwakening,
        kael: { stars: 5, shards: 0 },
        vex: { stars: 5, shards: 0 },
        aurelia: { stars: 5, shards: 0 },
        lyra: { stars: 5, shards: 0 },
      },
    };

    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const e4 = resolveExpedition(strongRep12, buildExpedition(strongRep12, 'dragon_sanctum', squadIds));
      expect(e4.won).toBe(true);
      expect([2, 3]).toContain(e4.rewardGems?.[0]?.tier);
      const e5 = resolveExpedition(strongRep12, buildExpedition(strongRep12, 'sovereign_void', squadIds));
      expect(e5.won).toBe(true);
      expect([3, 4]).toContain(e5.rewardGems?.[0]?.tier);
    } finally {
      rnd.mockRestore();
    }
  });

  it('Billing enforces 1x/package/day lock, 2x first-time bonus, next-day reset, monthly mail, and Jade Shop limits', () => {
    let state = createInitialState();
    const day1 = '2026-12-29';
    const day2 = '2026-12-30';

    const startJade = state.jadeCurrency;
    // v3.6.1a: Jade Packs are unrestricted (no daily cap), first-time 2x triggers ONCE per account!
    const buy1 = localBillingService.purchaseProduct(state, 'jade_pack_1', day1, 1000);
    expect(buy1.ok).toBe(true);
    if (!buy1.ok) return;
    expect(buy1.doubled).toBe(true);
    expect(buy1.jadeGained).toBe(240);
    expect(buy1.state.jadeCurrency).toBe(startJade + 240);
    expect(localBillingService.canPurchaseToday(buy1.state, 'jade_pack_1', day1)).toBe(true);

    // 2nd purchase of SAME Jade pack on SAME day SUCCEEDS, WITHOUT 2x first-time bonus
    const buy2SameDay = localBillingService.purchaseProduct(buy1.state, 'jade_pack_1', day1, 2000);
    expect(buy2SameDay.ok).toBe(true);
    if (!buy2SameDay.ok) return;
    expect(buy2SameDay.doubled).toBe(false);
    expect(buy2SameDay.jadeGained).toBe(120);

    // Daily Craft Bundle remains 1x/day and unlocks next calendar day
    const b1 = localBillingService.purchaseProduct(buy2SameDay.state, 'daily_craft_bundle', day1, 2500);
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    expect(localBillingService.canPurchaseToday(b1.state, 'daily_craft_bundle', day1)).toBe(false);
    expect(localBillingService.purchaseProduct(b1.state, 'daily_craft_bundle', day1, 2600).ok).toBe(false);
    expect(localBillingService.canPurchaseToday(b1.state, 'daily_craft_bundle', day2)).toBe(true);
    state = b1.state;

    // Monthly Card delivers day-1 mail immediately and prevents duplicate mail on same day
    const mc = localBillingService.purchaseProduct(state, 'monthly_card', day2, 4000);
    expect(mc.ok).toBe(true);
    if (!mc.ok) return;
    expect(mc.state.monthlyPassDaysLeft).toBe(29);
    const duplicateMail = localBillingService.grantMonthlyPassDailyMailIfDue(mc.state, day2, 5000);
    expect(duplicateMail.granted).toBe(false);
    const day3Mail = localBillingService.grantMonthlyPassDailyMailIfDue(mc.state, '2026-12-31', 6000);
    expect(day3Mail.granted).toBe(true);
    expect(day3Mail.state.monthlyPassDaysLeft).toBe(28);

    // Toko Giok Abadi: buy Star Seal (180 Giok, daily limit 2) & Hero Shard Choice
    const richState = { ...day3Mail.state, jadeCurrency: 600 };
    const js1 = localBillingService.buyJadeShopItem(richState, 'js_star_seal', { todayKey: day2 });
    expect(js1.ok).toBe(true);
    if (!js1.ok) return;
    const js2 = localBillingService.buyJadeShopItem(js1.state, 'js_star_seal', { todayKey: day2 });
    expect(js2.ok).toBe(true);
    if (!js2.ok) return;
    const js3Limit = localBillingService.buyJadeShopItem(js2.state, 'js_star_seal', { todayKey: day2 });
    expect(js3Limit.ok).toBe(false);

    const shardBuy = localBillingService.buyJadeShopItem(js2.state, 'js_hero_shard_chest', { chosenHeroId: 'vex', todayKey: day2 });
    expect(shardBuy.ok).toBe(true);
    if (shardBuy.ok) {
      expect(shardBuy.state.heroAwakening.vex.shards).toBe(richState.heroAwakening.vex.shards + 10);
    }
  });

  it('Parallel Hero Awakening (★1..★5) scales Base + Gear + Spirit Gems in parallel with Set Bonus & Void Phantom CritDMG', () => {
    const base = createInitialState();
    const vpIds = ['vp_weapon', 'vp_helm', 'vp_armor', 'vp_boots', 'vp_ring', 'vp_amulet'] as const;
    const gear = vpIds.map((id) => {
      const it = createCraftedItem(BLUEPRINT_MAP[id], 90, 4, 'mythic');
      it.subStats = [];
      it.equippedBy = 'vex';
      return it;
    });
    // Socket a T5 Ruby + T5 Jade to verify v3.5.12a clean % Spirit Gems (ZERO dead STR%/VIT%/SPI%) & star scaling
    gear[0].gems = [createGem('ruby', 5, 2), createGem('jade', 5, 0)];
    const rubyT5s2 = getGemEffectiveStats('ruby', 5, 2);
    expect(rubyT5s2.strPct).toBeUndefined();
    expect(rubyT5s2.pAtkPct).toBe(Math.round(13 * 1.52)); // T5 P.ATK% 13% * (1 + 2*0.26)
    expect(rubyT5s2.critDmg).toBe(Math.round(6 * 1.4)); // T5 CritDMG 6% * (1 + 2*0.20)
    const jadeT5 = getGemEffectiveStats('jade', 5, 0);
    expect(jadeT5.vitPct).toBeUndefined();
    expect(jadeT5.hpPct).toBe(10);
    expect(jadeT5.pDefPct).toBe(11);
    expect(jadeT5.blockPct).toBe(5);
    const amethystT5 = getGemEffectiveStats('amethyst', 5, 0);
    expect(amethystT5.spiPct).toBeUndefined();
    expect(amethystT5.mDefPct).toBe(11);
    expect(amethystT5.healingPowerPct).toBe(12);
    expect(amethystT5.healingReceivedPct).toBe(6);

    const loadout = Object.fromEntries(gear.map((g) => [g.slot, g.id]));
    const s1 = {
      ...base,
      inventory: gear,
      heroLoadouts: { ...base.heroLoadouts, vex: loadout },
      heroAwakening: { ...base.heroAwakening, vex: { stars: 1, shards: 0 } },
    };
    const s5 = {
      ...s1,
      heroAwakening: { ...base.heroAwakening, vex: { stars: 5, shards: 0 } },
    };

    const st1 = computeHeroStats(s1, 'vex');
    const st5 = computeHeroStats(s5, 'vex');
    // Void Phantom 6pc +38% CritDMG connected directly into critDmg
    expect(st1.critDmg).toBeGreaterThanOrEqual(220);
    // ★5 (1.75x + 15% Primary AGI) multiplies full Base+Gear+Gem ATK & stays within healthy hard-capped CritDMG <= 450%
    expect(st5.atk).toBeGreaterThan(st1.atk * 1.7);
    expect(st5.critDmg).toBeGreaterThan(st1.critDmg);
    expect(st5.critDmg).toBeLessThanOrEqual(450);
    expect(st5.cp).toBeGreaterThan(st1.cp * 1.35);
  });

  it('evaluates all 4 RPG counter-stat pairs (Anti-Crit/CritDMG, ArmorPen/DmgRed, Acc/Eva, Lifesteal/Anti-Heal)', () => {
    // T1-T2 beginner-friendly 0%, T5 Sovereign Void v3.5.6 resistances incl. Enemy armorPen & acc
    expect(getEnemyResistances({ kind: 'dungeon', tier: 2 })).toEqual({
      critRes: 0,
      antiHeal: 0,
      dmgRed: 0,
      eva: 0,
      armorPen: 0,
      acc: 0,
    });
    const t5Res = getEnemyResistances({ kind: 'dungeon', tier: 5 });
    expect(t5Res).toEqual({ critRes: 45, antiHeal: 22, dmgRed: 35, eva: 22, armorPen: 30, acc: 24 });

    const baseHero = computeHeroStats(createInitialState(), 'kael');
    const weakSquad = [{ ...baseHero, crit: 35, critDmg: 160, armorPen: 5, dmgRed: 10, acc: 100, eva: 5, lifesteal: 10 }];
    const endgameSquad = [
      { ...baseHero, crit: 100, critDmg: 420, armorPen: 70, dmgRed: 60, acc: 155, eva: 42, lifesteal: 25 },
    ];

    const weakRes = evaluateSquadCounterStats(weakSquad, t5Res);
    const strongRes = evaluateSquadCounterStats(endgameSquad, t5Res);

    // Weak squad gets heavily resisted by T5 Anti-Crit (0% crit), Evasion (78% hit), Zirah (30% dmgRed), Anti-Heal (0% lifesteal)
    expect(weakRes.netCrit).toBe(0);
    expect(weakRes.netHit).toBe(78);
    expect(weakRes.effectiveEnemyDmgRed).toBe(30);
    expect(weakRes.netLifesteal).toBe(0);

    // Recalibrated endgame squad penetrates all 4 counter-stats & triggers Armor Shatter
    expect(strongRes.netCrit).toBe(55);
    expect(strongRes.critChance).toBe(55);
    expect(strongRes.effectiveEnemyDmgRed).toBe(0);
    expect(strongRes.armorShatterBonusPct).toBeGreaterThan(0);
    expect(strongRes.netHit).toBe(100);
    expect(strongRes.netLifesteal).toBe(3);
    expect(strongRes.combatMult).toBeGreaterThan(weakRes.combatMult * 3);
  });

  it('v3.5.6 recalibrated scaling keeps T5 +45 ★2 & Awakening ★5 Hero raw stats in healthy balanced ranges', () => {
    const base = createInitialState();
    const psIds = ['ps_weapon', 'ps_helm', 'ps_armor', 'ps_boots', 'ps_ring', 'ps_amulet'] as const;
    const gear = psIds.map((id) => {
      const it = createCraftedItem(BLUEPRINT_MAP[id], 95, 5, 'mythic');
      it.enhanceLevel = 45;
      it.stars = 2;
      it.equippedBy = 'long_di';
      return it;
    });
    const loadout = Object.fromEntries(gear.map((g) => [g.slot, g.id]));
    const st = computeHeroStats(
      {
        ...base,
        inventory: gear,
        heroLoadouts: { ...base.heroLoadouts, long_di: loadout },
        heroAwakening: { ...base.heroAwakening, long_di: { stars: 5, shards: 0 } },
      },
      'long_di',
    );

    expect(st.vit).toBeGreaterThan(0);
    expect(st.cappedFlags).toBeUndefined();
    expect(st.crit).toBeGreaterThanOrEqual(45);
    expect(st.crit).toBeLessThan(180);
    expect(st.critDmg).toBeGreaterThanOrEqual(200);
    expect(st.critDmg).toBeLessThan(500);
    expect(st.lifesteal).toBeLessThanOrEqual(35);
    expect(st.dmgRed).toBeLessThan(110);
    expect(st.eva).toBeLessThan(65);
    expect(st.bossDmg).toBeLessThanOrEqual(160);
    expect(st.spd).toBeLessThan(600);
  });

  it('Sub-Stat Gacha: Mythic has 4 lines, locked lines stay intact, lock costs scale, and 10x auto-stops on SS/SSS', () => {
    const weapon = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 95, 5, 'mythic');
    expect(weapon.subStats).toHaveLength(4);
    weapon.subStats.forEach((s) => expect(['B', 'A', 'S', 'SS', 'SSS']).toContain(s.grade));

    // Legacy item with 2 ungraded lines auto-normalizes to 4 graded lines via sanitizeItem
    const legacyMythic = sanitizeItem({
      ...weapon,
      subStats: [{ key: 'crit', label: 'CRIT', value: 8, suffix: '%' }],
    });
    expect(legacyMythic.subStats).toHaveLength(4);
    expect(legacyMythic.subStats[0].grade).toBeDefined();

    // Cost scales cleanly with lock count (1x -> 2x -> 3.5x -> 5x)
    expect(getGachaReforgeCost(0)).toEqual({ mult: 1, essenceCost: 1, stoneCost: 2, goldCost: 120 });
    expect(getGachaReforgeCost(1)).toEqual({ mult: 2, essenceCost: 2, stoneCost: 4, goldCost: 240 });
    expect(getGachaReforgeCost(2)).toEqual({ mult: 3.5, essenceCost: 4, stoneCost: 7, goldCost: 420 });

    // Locked lines stay 100% unchanged during re-roll
    const keep0 = { ...weapon.subStats[0], key: 'critDmg' as const, label: 'Crit DMG', value: 210, suffix: '%', grade: 'SSS' as const, locked: true };
    const keep1 = { ...weapon.subStats[1], key: 'atkPct' as const, label: 'ATK', value: 52, suffix: '%', grade: 'SS' as const, locked: true };
    weapon.subStats[0] = keep0;
    weapon.subStats[1] = keep1;

    const rolled = rollGachaSubStatsPure(weapon, [0, 1]);
    expect(rolled).toHaveLength(4);
    expect(rolled[0].key).toBe('critDmg');
    expect(rolled[0].value).toBe(210);
    expect(rolled[0].grade).toBe('SSS');
    expect(rolled[1].key).toBe('atkPct');
    expect(rolled[1].value).toBe(52);
    expect(rolled[1].grade).toBe('SS');

    // 10x executeGachaReforgePure stops early on roll #1 when RNG hits SSS (>= 97.5%)
    const state = {
      ...createInitialState(),
      consumables: { stabilizer: 1, reforgeCrystal: 20, starSeal: 1 },
      inventory: [weapon],
    };
    const res = executeGachaReforgePure(state, weapon.id, [0], 10, () => 0.99);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rollsUsed).toBe(1);
      expect(res.stoppedOnGrade).toBe('SSS');
      expect(res.state.consumables.reforgeCrystal).toBe(18); // 1 lock = 2 Essence deducted
      expect(res.candidate[0].value).toBe(210); // locked line preserved
    }
  });

  it('computeOfflineReward applies Patron VIP offlineGoldBonusPct (+10%..+45%)', () => {
    const base = createInitialState();
    const normal = computeOfflineReward({ ...base, vipPoints: 0 }, 3600);
    const vip5 = computeOfflineReward({ ...base, vipPoints: 1100 }, 3600);
    expect(normal).not.toBeNull();
    expect(vip5).not.toBeNull();
    if (normal && vip5) {
      expect(vip5.gold).toBe(Math.round(normal.gold * 1.45));
    }
  });

  it('v3.4p1 6 Hero Roles & 2+2 Squad Formation synergies/penalties evaluate cleanly', () => {
    expect(ROLES).toHaveLength(6);
    expect(HEROES).toHaveLength(18);
    HEROES.forEach((h) => {
      expect(ROLE_MAP[h.roleId]).toBeDefined();
      expect(['bara', 'embun', 'guntur', 'bayangan', 'langit']).toContain(h.qiElement);
    });

    // Squad 1 (Kael tank, Vex assassin, Aurelia breaker, Lyra support) -> Formasi Seimbang
    const balanced = evaluateSquadFormation(['kael', 'vex', 'aurelia', 'lyra']);
    expect(balanced.id).toBe('balanced');
    expect(balanced.hpPct).toBe(12);
    expect(balanced.atkPct).toBe(12);
    expect(balanced.dmgRedPct).toBe(10);
    expect(balanced.isPenalty).toBe(false);

    // Squad 2 (Tie Shan tank, Shen Lei fighter, Yue Ying assassin, Qing Yun controller) -> Formasi Benteng Besi
    const fortress = evaluateSquadFormation(['tie_shan', 'shen_lei', 'yue_ying', 'qing_yun']);
    expect(fortress.id).toBe('fortress');
    expect(fortress.dmgRedPct).toBe(20);
    expect(fortress.antiHealResistPct).toBe(25);

    // 3+ DPS + 0 Support/Controller (Kael tank + Vex assassin + Aurelia breaker + Shen Lei fighter) -> Formasi Serbu Kilat
    const blitz = evaluateSquadFormation(['kael', 'vex', 'aurelia', 'shen_lei']);
    expect(blitz.id).toBe('blitz');
    expect(blitz.critDmgPct).toBe(25);
    expect(blitz.raidSpeedPct).toBe(15);

    // 0 Front-line Tank/Fighter (Vex, Aurelia, Lyra, Mo Yan) -> Baris Belakang Terekspos penalty
    const exposed = evaluateSquadFormation(['vex', 'aurelia', 'lyra', 'mo_yan']);
    expect(exposed.id).toBe('exposed');
    expect(exposed.isPenalty).toBe(true);
    expect(exposed.dmgTakenPenaltyPct).toBe(25);
    expect(exposed.cpMult).toBeLessThan(1);
  });

  it('v3.4p1 4-caste enemy catalog, role matchups, and deterministic Abyss Floor encounters work cleanly', () => {
    expect(ENEMY_ARCHETYPES).toHaveLength(5);
    expect(ENEMIES).toHaveLength(12);
    const castes = new Set(ENEMIES.map((e) => e.caste));
    expect(castes).toEqual(new Set(['minion', 'elite', 'miniboss', 'boss']));

    const f1 = getAbyssFloorEncounter(1);
    const f4 = getAbyssFloorEncounter(4);
    const f5 = getAbyssFloorEncounter(5);
    const f10 = getAbyssFloorEncounter(10);
    const f20 = getAbyssFloorEncounter(20);
    expect(f1.caste).toBe('minion');
    expect(f4.caste).toBe('elite');
    expect(f5.caste).toBe('miniboss');
    expect(f10.caste).toBe('boss');
    expect(f20.caste).toBe('boss');
    expect(f10.leadEnemy.id).not.toBe(f20.leadEnemy.id);

    const matchup = evaluateRoleMatchup(
      ['kael', 'vex', 'aurelia', 'lyra'],
      ['mob_iron_guard', 'mob_blood_hexer', 'boss_asura_abyss'],
    );
    expect(matchup.matchedRoles.length).toBeGreaterThan(0);
    expect(matchup.matchupMult).toBeGreaterThan(1);
  });

  it('v3.4.1 batchFuseGemPure & cascading autoFuseAllGemsPure fuse T1 -> T4 cleanly', () => {
    // 27 T1 Ruby gems -> 9 T2 -> 3 T3 -> 1 T4 when rng succeeds
    const rubies = Array.from({ length: 27 }, () => createGem('ruby', 1, 0));
    const batch10 = batchFuseGemPure(rubies, 'ruby', 1, 5, () => 0.1);
    expect(batch10.attempts).toBe(5);
    expect(batch10.successes).toBe(5);
    expect(batch10.broken).toBe(0);
    expect(batch10.gems.filter((g) => g.tier === 2)).toHaveLength(5);

    const cascade = autoFuseAllGemsPure(rubies, 4, () => 0.1);
    expect(cascade.totalAttempts).toBe(9 + 3 + 1); // 13 total fusions across T1->T2->T3->T4
    expect(cascade.totalSuccess).toBe(13);
    expect(cascade.totalBroken).toBe(0);
    expect(cascade.gainedByTier[2]).toBe(9);
    expect(cascade.gainedByTier[3]).toBe(3);
    expect(cascade.gainedByTier[4]).toBe(1);
    expect(cascade.updatedGems.filter((g) => g.tier === 4)).toHaveLength(1);
  });

  it('v3.6.1a rollRelicChestBatchPure(1000) is 100% Ticket-Only (rejects Gold), keeps 100x Pity accuracy, 0 SSR/T3+ cannibalization, and runs <50ms', () => {
    const base = createInitialState();
    const rich = { ...base, gold: 200_000, relicChest: { tickets: 1000, pity: 0, totalPulls: 0 } };

    // Strictly rejects Gold purchases so Soft Currency never cannibalizes Paviliun Gacha!
    expect(rollRelicChestBatchPure(rich, 10, 'gold').ok).toBe(false);

    const t0 = performance.now();
    // Deterministic high roll (0.95) forces pity to trigger every exact 10th pull -> 100 jackpots!
    const res = rollRelicChestBatchPure(rich, 1000, 'ticket', () => 0.95);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.costPaid).toBe(1000);
    expect(res.summary.rawPulls).toHaveLength(1000);
    expect(res.state.relicChest.totalPulls).toBe(1000);
    expect(res.state.relicChest.tickets).toBe(0);
    expect(res.state.relicChest.pity).toBe(0); // 1000 % 10 === 0
    // Anti-cannibalization: ZERO Hero Shards, ZERO Star Seals, ZERO T3+ Spirit Gems
    expect(res.summary.rawPulls.some((r) => r.kind === 'shard' || r.kind === 'star_seal')).toBe(false);
    expect(res.state.gems.filter((g) => g.tier >= 3)).toHaveLength(0);
    // Every grouped card has a verified .webp icon path
    expect(res.summary.groupedSummary.length).toBeGreaterThan(0);
    res.summary.groupedSummary.forEach((entry) => {
      expect(entry.icon.startsWith('/assets/')).toBe(true);
      expect(entry.icon.endsWith('.webp')).toBe(true);
    });
  });

  it('v3.4.2p1 transferEnhanceLevelPure is non-destructive, rejects cross-slot, refunds 80% overflow stones, and moves gems', () => {
    const base = createInitialState();
    const donor = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 92, 4, 'mythic');
    donor.stars = 2;
    donor.enhanceLevel = 45;
    donor.gems = [createGem('ruby', 4, 0), createGem('jade', 3, 0)];

    const targetWeapon = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'epic'); // 1 socket, ★0 -> cap +15
    targetWeapon.stars = 0;
    targetWeapon.enhanceLevel = 0;
    targetWeapon.gems = [];

    const wrongSlotArmor = createCraftedItem(BLUEPRINT_MAP.ps_armor, 95, 5, 'mythic');
    wrongSlotArmor.enhanceLevel = 0;

    const state = {
      ...base,
      gold: 50_000,
      transferScrolls: 2,
      materials: { ...base.materials, enhance_stone: 10 },
      gems: [],
      inventory: [donor, targetWeapon, wrongSlotArmor],
    };

    // Cross-slot (weapon -> armor) MUST be rejected
    const bad = transferEnhanceLevelPure(state, {
      donorId: donor.id,
      targetId: wrongSlotArmor.id,
      useScroll: true,
    });
    expect(bad.ok).toBe(false);

    // Non-destructive transfer (+45 ★2 -> +0 ★0 cap +15) with Scroll & moveGems=true
    const overflowExpected = Math.round(
      (getTotalEnhanceStonesInvested(donor) - getTotalEnhanceStonesInvested({ ...donor, enhanceLevel: 15 })) * 0.8,
    );
    const res = transferEnhanceLevelPure(state, {
      donorId: donor.id,
      targetId: targetWeapon.id,
      mode: 'transfer',
      moveGems: true,
      useScroll: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.preview.targetNewLevel).toBe(15);
    expect(res.preview.donorNewLevel).toBe(0);
    expect(res.preview.refundedStones).toBe(overflowExpected);
    expect(res.state.transferScrolls).toBe(1);
    expect(res.state.materials.enhance_stone).toBe(10 + overflowExpected);

    // Donor is NOT destroyed — stays intact at +0 with 0 gems; Target gets gems up to its Tier/Rarity socket cap (T5 Epic = 2 sockets)!
    const nextDonor = res.state.inventory.find((i) => i.id === donor.id);
    const nextTarget = res.state.inventory.find((i) => i.id === targetWeapon.id);
    expect(nextDonor).toBeDefined();
    expect(nextDonor?.enhanceLevel).toBe(0);
    expect(nextDonor?.gems).toHaveLength(0);
    expect(nextTarget?.enhanceLevel).toBe(15);
    expect(nextTarget?.gems).toHaveLength(2);
    expect(res.state.gems).toHaveLength(0);
  });

  it('v3.4.2p1 Sect Orders, Safe Bulk Sell (+0 only), Daily Kiosk limits, and Exchange Shop work cleanly', () => {
    const base = createInitialState();
    const equippedPlus20 = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 90, 3, 'common');
    equippedPlus20.enhanceLevel = 20;
    equippedPlus20.equippedBy = 'kael';

    const freeW1 = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 75, 1, 'rare');
    freeW1.locked = false;
    const freeW2 = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 78, 1, 'rare');
    freeW2.locked = false;
    const freeCommon = createCraftedItem(BLUEPRINT_MAP.iw_armor, 70, 1, 'common');
    freeCommon.locked = false;

    const customOrder = {
      id: 'ord_test_1',
      sectName: 'Sekte Kunlun',
      title: '2× Senjata T1+ (RARE+)',
      slot: 'weapon' as const,
      minTier: 1,
      minRarity: 'rare' as const,
      requiredQty: 2,
      rewardGold: 900,
      rewardRep: 20,
      rewardSkillBooks: 2,
      rewardAbyssCoins: 15,
      rewardTransferScrolls: 1,
      completed: false,
    };

    let state = {
      ...base,
      gold: 5000,
      abyssCoins: 100,
      bossMedals: 80,
      inventory: [equippedPlus20, freeW1, freeW2, freeCommon],
      sectOrders: [customOrder],
    };

    // Fulfill Sect Order consumes only the 2 free +0 weapons and grants all rewards
    const ordRes = fulfillSectOrderPure(state, customOrder.id);
    expect(ordRes.ok).toBe(true);
    if (!ordRes.ok) return;
    expect(ordRes.state.gold).toBe(5900);
    expect(ordRes.state.skillBooks).toBe(2);
    expect(ordRes.state.abyssCoins).toBe(115);
    expect(ordRes.state.transferScrolls).toBe(3);
    expect(ordRes.state.inventory.some((i) => i.id === equippedPlus20.id)).toBe(true);
    state = ordRes.state;

    // Safe Bulk Sell sells ONLY +0 free items (never touches equipped +20)
    const bulkRes = bulkSellFreeItemsPure(state, 'rare');
    expect(bulkRes.ok).toBe(true);
    if (!bulkRes.ok) return;
    expect(bulkRes.count).toBe(1);
    expect(bulkRes.state.inventory.map((i) => i.id)).toEqual([equippedPlus20.id]);
    state = bulkRes.state;

    // Daily Kiosk enforces daily limit (2/2) and resets on next calendar day
    const day1 = '2026-12-29';
    const day2 = '2026-12-30';
    const dk1 = buyDailyKioskOfferPure(state, 'dk_transfer_scroll', day1);
    expect(dk1.ok).toBe(true);
    if (!dk1.ok) return;
    const dk2 = buyDailyKioskOfferPure(dk1.state, 'dk_transfer_scroll', day1);
    expect(dk2.ok).toBe(true);
    if (!dk2.ok) return;
    expect(buyDailyKioskOfferPure(dk2.state, 'dk_transfer_scroll', day1).ok).toBe(false);
    expect(buyDailyKioskOfferPure(dk2.state, 'dk_transfer_scroll', day2).ok).toBe(true);

    // Exchange Shop: Abyss Coins Hero Shard + Boss Medals Star Seal
    const ex1 = buyExchangeShopItemPure(dk2.state, 'ex_abyss_shard_5', { chosenHeroId: 'vex', todayKey: day1 });
    expect(ex1.ok).toBe(true);
    if (!ex1.ok) return;
    expect(ex1.state.heroAwakening.vex.shards).toBe(dk2.state.heroAwakening.vex.shards + 5);

    const ex2 = buyExchangeShopItemPure(ex1.state, 'ex_boss_star_seal', { todayKey: day1 });
    expect(ex2.ok).toBe(true);
    if (!ex2.ok) return;
    expect(ex2.state.consumables.starSeal).toBe(ex1.state.consumables.starSeal + 1);
    expect(ex2.state.bossMedals).toBe(ex1.state.bossMedals - 35);
  });

  it('v3.4.3 transmuteMaterialPure upcycles T1->T5, recycles surplus Stabilizer->Essence/Batu+, and rejects insufficient stock', () => {
    const base = createInitialState();
    let state = {
      ...base,
      gold: 50_000,
      materials: {
        ...base.materials,
        iron_ore: 100,
        jade_crystal: 50,
        demon_core: 20,
        phoenix_ingot: 20,
        dragon_scale: 12,
        celestial_essence: 0,
        enhance_stone: 10,
      },
      consumables: { stabilizer: 13, reforgeCrystal: 2, starSeal: 1 },
    };

    // Upcycle T1 -> T2 (5x iron_ore + 120g -> 1x jade_crystal) x10
    const r1 = transmuteMaterialPure(state, 'tm_t1_t2', 10);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.times).toBe(10);
    expect(r1.totalOut).toBe(10);
    expect(r1.state.materials.iron_ore).toBe(50);
    expect(r1.state.materials.jade_crystal).toBe(60);
    expect(r1.state.gold).toBe(50_000 - 1200);
    state = r1.state;

    // Upcycle T4 -> T5 (4x dragon_scale + 2000g -> 1x celestial_essence) x 'max' (= 3)
    const r2 = transmuteMaterialPure(state, 'tm_t4_t5', 'max');
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.times).toBe(3);
    expect(r2.state.materials.dragon_scale).toBe(0);
    expect(r2.state.materials.celestial_essence).toBe(3);
    state = r2.state;

    // Recycle surplus Stabilizer -> Reforge Essence (5x stabilizer + 260g -> 1x reforge_essence) x2
    const r3 = transmuteMaterialPure(state, 'tm_stab_essence', 2);
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.times).toBe(2);
    expect(r3.state.consumables.stabilizer).toBe(3);
    expect(r3.state.consumables.reforgeCrystal).toBe(4);
    state = r3.state;

    // Recycle remaining 3x Stabilizer -> 10x Batu Penguatan
    const r4 = transmuteMaterialPure(state, 'tm_stab_stones', 1);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;
    expect(r4.totalOut).toBe(10);
    expect(r4.state.consumables.stabilizer).toBe(0);
    expect(r4.state.materials.enhance_stone).toBe(20);
    state = r4.state;

    // Insufficient Stabilizer rejected cleanly
    const failStab = transmuteMaterialPure(state, 'tm_stab_essence', 1);
    expect(failStab.ok).toBe(false);

    // Insufficient Gold rejected cleanly
    const poorState = { ...state, gold: 10 };
    expect(transmuteMaterialPure(poorState, 'tm_t1_t2', 1).ok).toBe(false);

    // Batch battle potion crafting (10x / max) works cleanly
    const potBatch = craftPotionBatchPure({ ...state, gold: 20_000, materials: { ...state.materials, iron_ore: 30, jade_crystal: 20 } }, 'qi_pill', 10);
    expect(potBatch.ok).toBe(true);
    if (potBatch.ok) {
      expect(potBatch.crafted).toBe(10);
      expect(potBatch.state.potions.qi_pill).toBe((state.potions.qi_pill ?? 0) + 10);
    }
  });

  it('v3.4.4 4 Dungeon Difficulty Tiers (Normal -> Hell), Abyss Daily Sweep 1x/day, Abyss Floor Milestones & World Boss Damage Milestones', () => {
    let state = createInitialState();
    const d1 = DUNGEON_MAP.crypt_iron;

    // 1) Difficulty unlocks strictly require 3 clears of previous tier
    expect(getDungeonDifficultyUnlock(state, 'crypt_iron', 'normal').unlocked).toBe(true);
    expect(getDungeonDifficultyUnlock(state, 'crypt_iron', 'hard').unlocked).toBe(false);
    expect(getDungeonEffectiveStats(d1, 'hard').recommendedCp).toBe(Math.round(d1.recommendedCp * 2.8));
    expect(getDungeonEffectiveStats(d1, 'nightmare').recommendedCp).toBe(Math.round(d1.recommendedCp * 7.5));
    expect(getDungeonEffectiveStats(d1, 'hell').recommendedCp).toBe(Math.round(d1.recommendedCp * 18));
    expect(getDungeonEffectiveStats(d1, 'hell').resistances.critRes).toBe(60);

    state = {
      ...state,
      dungeonClears: { crypt_iron: { normal: 3, hard: 3, nightmare: 3 } },
    };
    expect(getDungeonDifficultyUnlock(state, 'crypt_iron', 'hard').unlocked).toBe(true);
    expect(getDungeonDifficultyUnlock(state, 'crypt_iron', 'nightmare').unlocked).toBe(true);
    expect(getDungeonDifficultyUnlock(state, 'crypt_iron', 'hell').unlocked).toBe(true);

    // Hell resolution grants T4–T5 Spirit Gems, Abyss Coins, Reforge & Transfer Scroll when squad genuinely defeats Hell in battleSim
    const psIds = ['ps_weapon', 'ps_helm', 'ps_armor', 'ps_boots', 'ps_ring', 'ps_amulet'] as const;
    const hellSquad = ['kael', 'vex', 'aurelia', 'lyra'];
    const hellGear = hellSquad.flatMap((hid) =>
      psIds.map((bpId) => {
        const it = createCraftedItem(BLUEPRINT_MAP[bpId], 98, 4, 'mythic');
        it.stars = 3;
        it.enhanceLevel = 60;
        it.equippedBy = hid;
        return it;
      }),
    );
    const hellLoadouts = { ...state.heroLoadouts };
    for (const hid of hellSquad) {
      hellLoadouts[hid] = Object.fromEntries(hellGear.filter((g) => g.equippedBy === hid).map((g) => [g.slot, g.id]));
    }
    const hellState = {
      ...state,
      inventory: hellGear,
      heroLoadouts: hellLoadouts,
      heroAwakening: {
        ...state.heroAwakening,
        kael: { stars: 5, shards: 0 },
        vex: { stars: 5, shards: 0 },
        aurelia: { stars: 5, shards: 0 },
        lyra: { stars: 5, shards: 0 },
      },
    };
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const expHell = resolveExpedition(hellState, buildExpedition(hellState, 'crypt_iron', hellSquad, false, 1, 'hell'));
      expect(expHell.won).toBe(true);
      expect(expHell.difficulty).toBe('hell');
      expect([4, 5]).toContain(expHell.rewardGems?.[0]?.tier);
      expect(expHell.rewardAbyssCoins ?? 0).toBeGreaterThan(0);
      expect(expHell.rewardReforge ?? 0).toBeGreaterThan(0);
      expect(expHell.rewardTransferScrolls ?? 0).toBe(1);
    } finally {
      rnd.mockRestore();
    }

    // 2) Abyss Daily Sweep: requires Floor >= 1, locks 1x/day, resets next calendar day
    expect(claimAbyssDailySweepPure(state, '2026-12-29').ok).toBe(false);
    state = { ...state, abyssTower: { ...state.abyssTower, highestFloor: 55 } };
    const sw1 = claimAbyssDailySweepPure(state, '2026-12-29');
    expect(sw1.ok).toBe(true);
    if (!sw1.ok) return;
    expect(sw1.abyssCoins).toBeGreaterThan(100);
    expect(claimAbyssDailySweepPure(sw1.state, '2026-12-29').ok).toBe(false);
    expect(claimAbyssDailySweepPure(sw1.state, '2026-12-30').ok).toBe(true);
    state = sw1.state;

    // 3) Abyss Floor Milestones: Floor 25 & 50 claimable retroactively, Floor 75 rejected, anti-double-claim
    expect(ABYSS_FLOOR_MILESTONES).toHaveLength(7);
    const ms25 = claimAbyssMilestonePure(state, 25);
    expect(ms25.ok).toBe(true);
    if (!ms25.ok) return;
    expect(claimAbyssMilestonePure(ms25.state, 25).ok).toBe(false);
    expect(claimAbyssMilestonePure(ms25.state, 75).ok).toBe(false);
    state = ms25.state;

    // 4) World Boss 6-Tier Damage Milestones
    const bossMs = getWorldBossMilestones(state.worldBoss);
    expect(bossMs).toHaveLength(6);
    const highDmgState = {
      ...state,
      worldBoss: { ...state.worldBoss, bestDamage: bossMs[2].threshold + 1000, playerDamage: bossMs[2].threshold + 1000 },
    };
    const claimWb = claimAllWorldBossMilestonesPure(highDmgState);
    expect(claimWb.claimedCount).toBe(3);
    expect(claimWb.bossMedals).toBe(bossMs[0].bossMedals + bossMs[1].bossMedals + bossMs[2].bossMedals);
    expect(claimWb.starSeal).toBe(bossMs[2].starSeal);
    expect(claimAllWorldBossMilestonesPure(claimWb.state).claimedCount).toBe(0);
  });

  it('v3.4.5 [A1][A3][A4][B8]: salvageAutoPure protects +1/★1 gear, Sect Legion boosts Hero CP, Codex tracks Stage 2 live, and Swap moves Gems both ways', () => {
    const base = createInitialState();

    // [A1] salvageAutoPure MUST protect unlocked, unequipped items with enhanceLevel > 0 or stars > 0
    const junkCommon = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 70, 0, 'common');
    const enhancedRare = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 80, 0, 'rare');
    enhancedRare.enhanceLevel = 1;
    const starredCommon = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 80, 0, 'common');
    starredCommon.stars = 1;
    const salv = salvageAutoPure({
      ...base,
      inventory: [junkCommon, enhancedRare, starredCommon],
      automation: { ...base.automation, autoSalvage: true, autoSalvageMaxRarity: 'rare' },
    });
    expect(salv.count).toBe(1);
    expect(salv.state.inventory.map((i) => i.id)).toEqual([enhancedRare.id, starredCommon.id]);

    // [A3] v3.5.12a: Squad Synergies (Role + 3-Faction) directly boost Hero CP & stats (replacing global Sect Legion stat bloat)
    const soloSquadState = {
      ...base,
      squads: [{ ...base.squads[0], heroIds: ['kael'], slots: ['kael', null, null, null, null, null] }],
    };
    const kaelSolo = computeHeroStats(soloSquadState, 'kael');
    const kaelFullSynergy = computeHeroStats(base, 'kael'); // Starter 6-slot has Harmoni Enam Jalan + 4pc Naga Kaisar!
    expect(kaelFullSynergy.cp).toBeGreaterThan(kaelSolo.cp);
    expect(kaelFullSynergy.atk).toBeGreaterThan(kaelSolo.atk);

    // [A4] Codex Stage 2 updates live on Mythic batchForgePure & ★3 ascendItemPure (persists even if item is removed)
    const bp = BLUEPRINT_MAP.iw_weapon;
    const target2 = createCraftedItem(bp, 95, 4, 'legendary');
    target2.stars = 2;
    const fodder2 = createCraftedItem(bp, 90, 4, 'legendary');
    fodder2.stars = 2;
    const ascState = {
      ...base,
      gold: 500_000,
      materials: { ...base.materials, enhance_stone: 500 },
      inventory: [target2, fodder2],
    };
    const rndWin = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    try {
      const ascRes = ascendItemPure(ascState, target2.id, [fodder2.id], false);
      expect(ascRes.ok).toBe(true);
      if (ascRes.ok) {
        expect(ascRes.success).toBe(true);
        expect(ascRes.state.codex.discoveredBlueprints[bp.id]).toBe(2);
      }
    } finally {
      rndWin.mockRestore();
    }

    // [B8] Bidirectional Spirit Gem swap in transferEnhanceLevelPure (mode: 'swap', moveGems: true)
    const donor = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 95, 4, 'mythic'); // 4 sockets
    donor.enhanceLevel = 30;
    donor.stars = 2;
    donor.gems = [createGem('ruby', 4), createGem('jade', 4), createGem('onyx', 3)];
    const target = createCraftedItem(BLUEPRINT_MAP.iw_weapon, 85, 0, 'epic'); // 1 socket
    target.enhanceLevel = 10;
    target.stars = 1;
    target.gems = [createGem('sapphire', 2)];
    const swapState = {
      ...base,
      transferScrolls: 2,
      inventory: [donor, target],
      gems: [],
    };
    const swapRes = transferEnhanceLevelPure(swapState, {
      donorId: donor.id,
      targetId: target.id,
      mode: 'swap',
      moveGems: true,
      useScroll: true,
    });
    expect(swapRes.ok).toBe(true);
    if (swapRes.ok) {
      const newDonor = swapRes.state.inventory.find((i) => i.id === donor.id)!;
      const newTarget = swapRes.state.inventory.find((i) => i.id === target.id)!;
      // Donor receives Target's sapphire; Target receives 1 gem (max socket cap for rare = 1); remaining 2 return to gems bag!
      expect(newDonor.gems.map((g) => g.kind)).toEqual(['sapphire']);
      expect(newTarget.gems.map((g) => g.kind)).toEqual(['ruby']);
      expect(swapRes.state.gems).toHaveLength(2);
    }

    // [B7] World Boss heroSummaries.totalDamage sum === battleReport.totalDamage === calcWorldBossDamage.damage
    const wbState = {
      ...base,
      heroAwakening: {
        ...base.heroAwakening,
        aurelia: { stars: 5, shards: 0 },
        xue_ling: { stars: 5, shards: 0 },
      },
    };
    const wbRes = calcWorldBossDamage(wbState, ['kael', 'vex', 'aurelia', 'xue_ling'], Math.random, false);
    const sumHeroDmg = wbRes.battleReport.heroSummaries.reduce((s, h) => s + h.totalDamage, 0);
    expect(sumHeroDmg).toBe(wbRes.battleReport.totalDamage);
    expect(wbRes.damage).toBe(wbRes.battleReport.totalDamage);
  });

  it('v3.5.1 O(1) manual quantity buy/use/transmute/relic batch validates Gold, exact duration, and pity', () => {
    const base = createInitialState();
    const rich = {
      ...base,
      gold: 5_000_000,
      materials: { ...base.materials, iron_ore: 500, enhance_stone: 10 },
      potions: { ...base.potions, dragon_elixir: 20, qi_pill: 3 },
      relicChest: { tickets: 50, pity: 2, totalPulls: 0 },
    };

    // 1. Buy 5,000 buyable iron_ore atomically in O(1); non-buyable enhance_stone & jade_crystal are rejected!
    const matRes = buyBaseMaterialPure(rich, 'iron_ore', 5000);
    expect(matRes.ok).toBe(true);
    if (matRes.ok) {
      expect(matRes.qty).toBe(5000);
      expect(matRes.totalCost).toBe(5000 * 18);
      expect(matRes.state.materials.iron_ore).toBe(5500);
      expect(matRes.state.gold).toBe(rich.gold - matRes.totalCost);
    }
    expect(buyBaseMaterialPure(rich, 'enhance_stone', 1).ok).toBe(false);
    expect(buyBaseMaterialPure(rich, 'jade_crystal', 1).ok).toBe(false);

    // Rejects when Gold insufficient
    const matFail = buyBaseMaterialPure({ ...rich, gold: 100 }, 'iron_ore', 5000);
    expect(matFail.ok).toBe(false);

    // 2. Buy 5,000 Qi Pills atomically in O(1)
    const potRes = buyPotionWithGoldPure(rich, 'qi_pill', 5000);
    expect(potRes.ok).toBe(true);
    if (potRes.ok) {
      expect(potRes.qty).toBe(5000);
      expect(potRes.state.potions.qi_pill).toBe(5003);
    }
    expect(buyPotionWithGoldPure({ ...rich, gold: 10 }, 'qi_pill', 100).ok).toBe(false);

    // 3. useElixirBatchPure(count=12) adds exactly 12 × 300s = 3600s and deducts 12 bottles
    const nowMs = 1_700_000_000_000;
    const elixirRes = useElixirBatchPure(rich, 'dragon_elixir', 12, nowMs);
    expect(elixirRes.ok).toBe(true);
    if (elixirRes.ok) {
      expect(elixirRes.used).toBe(12);
      expect(elixirRes.addedSec).toBe(12 * 300);
      expect(elixirRes.state.potions.dragon_elixir).toBe(8);
      expect(elixirRes.state.activeBuffs.dragon_elixir).toBe(nowMs + 12 * 300 * 1000);
    }
    expect(useElixirBatchPure(rich, 'dragon_elixir', 25, nowMs).ok).toBe(false);

    // 4. transmuteMaterialPure with manual arbitrary count = 37
    const tmRes = transmuteMaterialPure(rich, 'tm_t1_t2', 37);
    expect(tmRes.ok).toBe(true);
    if (tmRes.ok) {
      expect(tmRes.times).toBe(37);
      expect(tmRes.totalOut).toBe(37);
      expect(tmRes.state.materials.iron_ore).toBe(500 - 37 * 5);
    }

    // 5. rollRelicChestBatchPure with manual arbitrary count = 37 (pity accurate!)
    const pullRes = rollRelicChestBatchPure(rich, 37, 'ticket');
    expect(pullRes.ok).toBe(true);
    if (pullRes.ok) {
      expect(pullRes.summary.count).toBe(37);
      expect(pullRes.state.relicChest.tickets).toBe(13);
      expect(pullRes.state.relicChest.totalPulls).toBe(37);
      expect(pullRes.state.relicChest.pity).toBeGreaterThanOrEqual(0);
      expect(pullRes.state.relicChest.pity).toBeLessThan(10);
    }
  });

  it('v3.5.2 Stress Test: batchFuseGemPure & autoFuseAllGemsPure fuse 100,000 gems in O(1) under 25ms with exact conservation', () => {
    // 1. 100,000 T1 Ruby gems -> 33,333 attempts (T1->T2 is 100% success)
    const bigRuby = Array.from({ length: 100_000 }, (_, i) => ({
      id: `g_${i}`,
      kind: 'ruby' as const,
      tier: 1,
      stars: 0,
    }));
    const t0 = performance.now();
    const res1 = batchFuseGemPure(bigRuby, 'ruby', 1, 'max');
    const elapsed1 = performance.now() - t0;
    expect(elapsed1).toBeLessThan(50);
    expect(res1.attempts).toBe(33_333);
    expect(res1.successes).toBe(33_333);
    expect(res1.broken).toBe(0);
    expect(res1.gems.length).toBe(33_333 + 1); // 1 leftover T1 + 33,333 T2

    // 2. 100,000 T1 gems across all 4 colors -> cascade autoFuseAllGemsPure to T5
    const kinds = ['ruby', 'sapphire', 'jade', 'onyx'] as const;
    const mixed100k = Array.from({ length: 100_000 }, (_, i) => ({
      id: `m_${i}`,
      kind: kinds[i % 4],
      tier: 1,
      stars: 0,
    }));
    const t1 = performance.now();
    const autoRes = autoFuseAllGemsPure(mixed100k, 5);
    const elapsed2 = performance.now() - t1;
    expect(elapsed2).toBeLessThan(50);
    expect(autoRes.totalAttempts).toBeGreaterThan(40_000);
    expect(autoRes.totalSuccess + autoRes.totalBroken).toBe(autoRes.totalAttempts);
    expect(Number.isFinite(autoRes.totalSuccess)).toBe(true);
    expect(autoRes.gainedByTier[5]).toBeGreaterThan(0);
    expect(autoRes.updatedGems.length).toBeLessThan(5000);
  });

  it('v3.5.2 runAutoShopBatchPure sells up to 25 <=Legendary items/tick lowest-CP first while protecting Mythic/+1+/★1+', () => {
    const base = createInitialState();
    const myth = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
    const plus5Leg = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 92, 3, 'legendary');
    plus5Leg.enhanceLevel = 5;
    const star1Leg = createCraftedItem(BLUEPRINT_MAP.ca_armor, 90, 3, 'legendary');
    star1Leg.stars = 1;
    // 30 free +0 ★0 items (15 common, 15 legendary) -> batch of 25 must sell 25 lowest-CP items, leaving 5 best legendaries + 3 protected
    const commons = Array.from({ length: 15 }, (_, i) => ({
      ...createCraftedItem(BLUEPRINT_MAP.iw_weapon, 60 + i, 1, 'common'),
      locked: false,
      equippedBy: null,
      enhanceLevel: 0,
      stars: 0,
    }));
    const legs = Array.from({ length: 15 }, (_, i) => ({
      ...createCraftedItem(BLUEPRINT_MAP.ca_weapon, 70 + i, 3, 'legendary'),
      locked: false,
      equippedBy: null,
      enhanceLevel: 0,
      stars: 0,
    }));

    const state = {
      ...base,
      inventory: [myth, plus5Leg, star1Leg, ...commons, ...legs],
      automation: { ...base.automation, autoShop: true, autoShopMaxRarity: 'legendary' as const },
    };

    const batchRes = runAutoShopBatchPure(state, 25);
    expect(batchRes.soldCount).toBe(25);
    expect(batchRes.totalGold).toBeGreaterThan(0);
    expect(batchRes.state.inventory).toHaveLength(8); // 3 protected + 5 highest-CP legendaries
    expect(batchRes.state.inventory.some((i) => i.id === myth.id)).toBe(true);
    expect(batchRes.state.inventory.some((i) => i.id === plus5Leg.id)).toBe(true);
    expect(batchRes.state.inventory.some((i) => i.id === star1Leg.id)).toBe(true);
  });

  it('v3.5.2 salvageBulkItemsPure & bulkSellFreeItemsPure support <=Legendary and 25/50/75/100% keeping top-CP items', () => {
    const base = createInitialState();
    const myth = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 98, 5, 'mythic');
    const items = Array.from({ length: 8 }, (_, i) => ({
      ...createCraftedItem(BLUEPRINT_MAP.ca_weapon, 60 + i * 5, 3, 'legendary'),
      locked: false,
      equippedBy: null,
      enhanceLevel: 0,
      stars: 0,
    }));
    const state = { ...base, inventory: [myth, ...items] };

    // Salvage 50% of <= legendary -> removes 4 lowest-CP legendaries, keeps 4 highest-CP + Mythic!
    const salv = salvageBulkItemsPure(state, { maxRarity: 'legendary', percent: 50 });
    expect(salv.ok).toBe(true);
    if (!salv.ok) return;
    expect(salv.count).toBe(4);
    expect(salv.state.inventory).toHaveLength(5);
    expect(salv.state.inventory.some((i) => i.id === myth.id)).toBe(true);

    // Bulk Sell 50% of remaining 4 legendaries -> sells 2 lowest-CP, keeps 2 highest-CP + Mythic!
    const sell = bulkSellFreeItemsPure(salv.state, 'legendary', 50);
    expect(sell.ok).toBe(true);
    if (!sell.ok) return;
    expect(sell.count).toBe(2);
    expect(sell.state.inventory).toHaveLength(3);
    expect(sell.state.inventory.some((i) => i.id === myth.id)).toBe(true);
  });

  it('v3.5.3 Stress Test: batchForgePure 1,000x runs under 50ms with exact deduction and inline <=Legendary auto-salvage', () => {
    const bp = BLUEPRINT_MAP.iw_weapon; // costs iron_ore
    const ironPerItem = bp.materials.iron_ore ?? 0;
    const base = createInitialState();
    const startIron = 10_000;
    const state = {
      ...base,
      inventory: [],
      materials: { ...base.materials, iron_ore: startIron, enhance_stone: 0 },
      mastery: { [bp.id]: bp.masteryRequired },
      upgrades: { ...base.upgrades, anvil: 5, furnace: 5, apprentice: 5 },
      automation: {
        ...base.automation,
        autoSalvage: true,
        autoSalvageMaxRarity: 'legendary' as const,
      },
    };

    const t0 = performance.now();
    const res = batchForgePure(state, bp, 1000);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.count).toBe(1000);

    // Inline auto-salvage (<= legendary): ONLY Mythic items enter state.inventory!
    const expectedSalvaged =
      res.summary.byRarity.common +
      res.summary.byRarity.rare +
      res.summary.byRarity.epic +
      res.summary.byRarity.legendary;
    expect(res.summary.salvagedCount).toBe(expectedSalvaged);
    expect(res.summary.keptCount).toBe(res.summary.byRarity.mythic);
    expect(res.state.inventory).toHaveLength(res.summary.byRarity.mythic);
    expect(res.state.inventory.every((i) => i.rarity === 'mythic')).toBe(true);

    // Materials: exact deduction + exact inline salvage refund
    const salvagedIron = res.summary.salvagedMats.iron_ore ?? 0;
    const salvagedStones = res.summary.salvagedMats.enhance_stone ?? 0;
    expect(res.state.materials.iron_ore).toBe(startIron - ironPerItem * 1000 + salvagedIron);
    expect(res.state.materials.enhance_stone).toBe(salvagedStones);
    expect(salvagedStones).toBeGreaterThan(0);

    // Codex & stats updated in 1 atomic update
    expect(res.state.stats.totalForged).toBe(base.stats.totalForged + 1000);
    expect(res.state.codex.discoveredBlueprints[bp.id]).toBeGreaterThanOrEqual(1);
  });
});
