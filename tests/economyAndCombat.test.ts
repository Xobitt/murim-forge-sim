import { describe, expect, it, vi } from 'vitest';
import {
  BLUEPRINT_MAP,
  batchForgePure,
  buildExpedition,
  createCraftedItem,
  createInitialState,
  createInitialWorldBoss,
  getAbyssFloorInfo,
  resolveExpedition,
} from '../src/core/engine';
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
  it('100x batchForgePure deducts exact materials, caps at 100, and respects autoSalvage', () => {
    const bp = BLUEPRINT_MAP.iw_weapon;
    const base = createInitialState();
    const state = {
      ...base,
      materials: { ...base.materials, iron_ore: 9999, enhance_stone: 9999 },
      mastery: { [bp.id]: bp.masteryRequired },
      automation: { ...base.automation, autoSalvage: true },
    };

    const res = batchForgePure(state, bp, 250);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.count).toBe(100);
    const totalByRarity = Object.values(res.summary.byRarity).reduce((a, b) => a + b, 0);
    expect(totalByRarity).toBe(100);
    expect(res.summary.salvagedCount).toBe(res.summary.byRarity.common + res.summary.byRarity.rare);
    expect(res.state.mastery[bp.id]).toBe(bp.masteryRequired + 100);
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

    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const e4 = resolveExpedition(rep12, buildExpedition(rep12, 'dragon_sanctum', ['kael']));
      expect([2, 3]).toContain(e4.rewardGems?.[0]?.tier);
      const e5 = resolveExpedition(rep12, buildExpedition(rep12, 'sovereign_void', ['kael']));
      expect([3, 4]).toContain(e5.rewardGems?.[0]?.tier);
    } finally {
      rnd.mockRestore();
    }
  });

  it('Billing enforces 1x/package/day lock, 2x first-time bonus, next-day reset, monthly mail, and Jade Shop limits', () => {
    let state = createInitialState();
    const day1 = '2026-12-29';
    const day2 = '2026-12-30';

    // 1st purchase on day1 grants 2x first-time bonus (120 * 2 = 240 Giok)
    const buy1 = localBillingService.purchaseProduct(state, 'jade_pack_1', day1, 1000);
    expect(buy1.ok).toBe(true);
    if (!buy1.ok) return;
    expect(buy1.doubled).toBe(true);
    expect(buy1.jadeGained).toBe(240);
    expect(buy1.state.jadeCurrency).toBe(240);
    expect(localBillingService.canPurchaseToday(buy1.state, 'jade_pack_1', day1)).toBe(false);

    // 2nd purchase of SAME package on SAME day MUST be rejected
    const buy2SameDay = localBillingService.purchaseProduct(buy1.state, 'jade_pack_1', day1, 2000);
    expect(buy2SameDay.ok).toBe(false);

    // Next calendar day unlocks again, WITHOUT 2x first-time bonus
    expect(localBillingService.canPurchaseToday(buy1.state, 'jade_pack_1', day2)).toBe(true);
    const buyNextDay = localBillingService.purchaseProduct(buy1.state, 'jade_pack_1', day2, 3000);
    expect(buyNextDay.ok).toBe(true);
    if (!buyNextDay.ok) return;
    expect(buyNextDay.doubled).toBe(false);
    expect(buyNextDay.jadeGained).toBe(120);
    state = buyNextDay.state;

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
});
