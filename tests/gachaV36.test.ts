import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  EXCHANGE_SHOP_ITEMS,
  GACHA_BANNERS,
  GACHA_BATCH_COUNTS,
  GACHA_HISTORY_LIMIT,
  HEROES,
  MATERIAL_MAP,
  STAR_DUST_SHOP_ITEMS,
  V36_STARTER_PACK,
  buyBaseMaterialPure,
  buyPotionWithGoldPure,
  buyStarDustShopPure,
  claimAbyssMilestonePure,
  claimActivityMilestonePure,
  claimWeeklyRaidMilestonePure,
  createInitialState,
  createSeededRng,
  extractInnerArtsPure,
  extractSpiritGemsPure,
  generateBlackMarketOffers,
  getEffectiveSsrRatePct,
  getGachaPullCostPure,
  getHeroUnifiedRarity,
  getUnifiedTierRarity,
  grantRewardsPure,
  pullGachaPure,
  rollRelicChestBatchPure,
  runDailyRaidPure,
  setGachaWishlistPure,
  setRelicFocusGemPure,
  toggleGachaSkipPure,
  upgradeArtifactPure,
  useElixirBatchPure,
} from '../src/core/engine';
import { generateMarketListings } from '../src/services/local/auctionService';
import { localBillingService } from '../src/services/local/billingService';
import { migrateSaveData } from '../src/core/saveMigration';

describe('v3.6a Paviliun Gacha Penuh, Workshop Extraction Alignment & v17→v18 Migration', () => {
  it('1. Defines 3 Gacha Banners + Soft/Hard Pity math (Hero 45/60, InnerArt & Relic 38/50) & 100% valid .webp icons', () => {
    expect(GACHA_BANNERS).toHaveLength(3);
    expect(STAR_DUST_SHOP_ITEMS.length).toBeGreaterThanOrEqual(8);

    // Every single icon path in gachaBanners.json MUST exist on disk under public/ (0 broken images / 0 HTTP 404!)
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const b of GACHA_BANNERS) {
      expect(fs.existsSync(path.join(publicDir, b.coverIcon.replace(/^\//, ''))), b.coverIcon).toBe(true);
      expect(fs.existsSync(path.join(publicDir, b.ticketIcon.replace(/^\//, ''))), b.ticketIcon).toBe(true);
    }
    for (const it of STAR_DUST_SHOP_ITEMS) {
      expect(fs.existsSync(path.join(publicDir, it.icon.replace(/^\//, ''))), it.icon).toBe(true);
    }

    // Banner 1 (Hero): Base 2%, Soft Pity at pull 45 (pity=44), Hard Pity 100% at pull 60 (pity=59)
    expect(getEffectiveSsrRatePct('hero', 0)).toBe(2);
    expect(getEffectiveSsrRatePct('hero', 43)).toBe(2);
    expect(getEffectiveSsrRatePct('hero', 44)).toBe(8);
    expect(getEffectiveSsrRatePct('hero', 58)).toBeGreaterThan(80);
    expect(getEffectiveSsrRatePct('hero', 59)).toBe(100);

    // Banner 2 & 3 (Inner Art & Relic): Base 2.5%, Soft Pity at pull 38 (pity=37), Hard Pity 100% at pull 50 (pity=49)
    expect(getEffectiveSsrRatePct('inner_art', 0)).toBe(2.5);
    expect(getEffectiveSsrRatePct('inner_art', 36)).toBe(2.5);
    expect(getEffectiveSsrRatePct('inner_art', 37)).toBe(10);
    expect(getEffectiveSsrRatePct('inner_art', 49)).toBe(100);
    expect(getEffectiveSsrRatePct('relic', 49)).toBe(100);
  });

  it('2. Guarantees Hard Pity (60 Hero / 50 Kitab T5 / 50 Batu T5), 10× SR/T4+ Floor, & 50-entry History cap', () => {
    // Banner 1 Hard Pity at pull 60
    const stHero = createInitialState();
    stHero.heroSeals = 1;
    stHero.gacha.banners.hero.pity = 59;
    const hardHero = pullGachaPure(stHero, 'hero', 1, 1001, 1700000001000);
    expect(hardHero.ok).toBe(true);
    if (!hardHero.ok) return;
    expect(hardHero.batch.results[0].grade).toBe('ssr');
    expect(hardHero.batch.results[0].isPityHit).toBe(true);
    expect(hardHero.batch.pityAfter).toBe(0);

    // Banner 2 Hard Pity T5 Mythic at pull 50
    const stBook = createInitialState();
    stBook.innerArtScrolls = 1;
    stBook.gacha.banners.inner_art.pity = 49;
    const hardBook = pullGachaPure(stBook, 'inner_art', 1, 2002, 1700000002000);
    expect(hardBook.ok).toBe(true);
    if (!hardBook.ok) return;
    expect(hardBook.batch.results[0].grade).toBe('ssr');
    expect(hardBook.batch.results[0].tier).toBe(5);
    expect(hardBook.batch.results[0].isPityHit).toBe(true);
    expect(hardBook.state.innerArts.length).toBe(stBook.innerArts.length + 1);
    expect(hardBook.state.innerArts[0].tier).toBe(5);

    // Banner 3 Hard Pity T5 Gem at pull 50
    const stRelic = createInitialState();
    stRelic.relicKeys = 1;
    stRelic.gacha.banners.relic.pity = 49;
    const hardRelic = pullGachaPure(stRelic, 'relic', 1, 3003, 1700000003000);
    expect(hardRelic.ok).toBe(true);
    if (!hardRelic.ok) return;
    expect(hardRelic.batch.results[0].grade).toBe('ssr');
    expect(hardRelic.batch.results[0].tier).toBe(5);
    expect(hardRelic.batch.results[0].isPityHit).toBe(true);

    // 10× pull guarantees >= 1 SR/SSR (or T4+/T5) across all 3 banners & caps history at 50 entries
    let chain = createInitialState();
    chain.heroSeals = 60;
    chain.innerArtScrolls = 20;
    chain.relicKeys = 20;
    for (let i = 0; i < 6; i++) {
      const r = pullGachaPure(chain, 'hero', 10, 5000 + i, 1700000010000 + i);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.batch.results.some((x) => x.grade === 'sr' || x.grade === 'ssr')).toBe(true);
      chain = r.state;
    }
    expect(chain.gacha.history).toHaveLength(GACHA_HISTORY_LIMIT);

    // Banner 2 10× guarantees all T3-T5 and >= 1 T4+
    const book10 = pullGachaPure(chain, 'inner_art', 10, 6001, 1700000020000);
    expect(book10.ok).toBe(true);
    if (!book10.ok) return;
    expect(book10.batch.results.every((r) => (r.tier ?? 0) >= 3 && (r.tier ?? 0) <= 5)).toBe(true);
    expect(book10.batch.results.some((r) => (r.tier ?? 0) >= 4)).toBe(true);

    // Banner 3 10× guarantees >= 1 T4+ Gem & drops Inti Pusaka
    const relic10 = pullGachaPure(book10.state, 'relic', 10, 7001, 1700000030000);
    expect(relic10.ok).toBe(true);
    if (!relic10.ok) return;
    expect(relic10.batch.results.some((r) => r.kind === 'gem' && (r.tier ?? 0) >= 4)).toBe(true);
    expect(relic10.state.artifactCores).toBeGreaterThan(0);
  });

  it('3. Wishlist Rate-Up (65%), Hero Unlock vs Duplicate -> Shards + Star Dust, & Non-Negative Balance Guard', () => {
    let st = createInitialState();
    const wl = setGachaWishlistPure(st, 'hero', ['kael', 'vex', 'lin_ying']);
    expect(wl.ok).toBe(true);
    if (!wl.ok) return;
    st = wl.state;

    // Max 3 wishlist enforcement
    expect(setGachaWishlistPure(st, 'hero', ['kael', 'vex', 'lin_ying', 'aurelia']).ok).toBe(false);

    // Statistical Wishlist Rate-Up check over 40 forced SSR pity hits (~65% expected -> clearly > 45%)
    let wishlistHits = 0;
    for (let i = 0; i < 40; i++) {
      const probe = {
        ...st,
        heroSeals: 1,
        gacha: {
          ...st.gacha,
          banners: { ...st.gacha.banners, hero: { ...st.gacha.banners.hero, pity: 59 } },
        },
      };
      const r = pullGachaPure(probe, 'hero', 1, 9000 + i * 17);
      if (r.ok && r.batch.results[0].isWishlistHit) wishlistHits += 1;
    }
    expect(wishlistHits).toBeGreaterThanOrEqual(18);

    // Duplicate SSR conversion -> +30 Shards + 25 Star Dust; Locked Hero -> unlocks ★1!
    const lockedHero = HEROES.find((h) => st.heroAwakening[h.id]?.stars === 0);
    expect(lockedHero).toBeDefined();
    if (lockedHero) {
      const wlLocked = setGachaWishlistPure(st, 'hero', [lockedHero.id]);
      if (wlLocked.ok) {
        let cur = wlLocked.state;
        // Find a deterministic seed that rolls lockedHero on hard pity
        for (let s = 1; s <= 100; s++) {
          const tryState = {
            ...cur,
            heroSeals: 1,
            gacha: { ...cur.gacha, banners: { ...cur.gacha.banners, hero: { ...cur.gacha.banners.hero, pity: 59 } } },
          };
          const res = pullGachaPure(tryState, 'hero', 1, s * 13);
          if (res.ok && res.batch.results[0].refId === lockedHero.id) {
            expect(res.batch.results[0].isNewHero).toBe(true);
            expect(res.state.heroAwakening[lockedHero.id].stars).toBe(1);
            // Pull same hero again -> duplicate converts to +30 shards & +25 Star Dust!
            const prevShards = res.state.heroAwakening[lockedHero.id].shards;
            const prevDust = res.state.starDust;
            const dupProbe = {
              ...res.state,
              heroSeals: 1,
              gacha: { ...res.state.gacha, banners: { ...res.state.gacha.banners, hero: { ...res.state.gacha.banners.hero, pity: 59 } } },
            };
            const dupRes = pullGachaPure(dupProbe, 'hero', 1, s * 13);
            if (dupRes.ok && dupRes.batch.results[0].refId === lockedHero.id) {
              expect(dupRes.batch.results[0].isNewHero).toBe(false);
              expect(dupRes.state.heroAwakening[lockedHero.id].shards).toBe(prevShards + 30);
              expect(dupRes.state.starDust).toBe(prevDust + 25);
            }
            break;
          }
        }
      }
    }

    // Hybrid payment (tickets first, then 160 Giok/pull) & strict non-negative guard
    const hybridSt = { ...st, heroSeals: 4, jadeCurrency: 960 };
    const cost10 = getGachaPullCostPure(hybridSt, 'hero', 10);
    expect(cost10.ticketsToUse).toBe(4);
    expect(cost10.jadeToUse).toBe(960);
    expect(cost10.affordable).toBe(true);
    const pulledHybrid = pullGachaPure(hybridSt, 'hero', 10, 4242);
    expect(pulledHybrid.ok).toBe(true);
    if (pulledHybrid.ok) {
      expect(pulledHybrid.state.heroSeals).toBe(0);
      expect(pulledHybrid.state.jadeCurrency).toBe(0);
    }

    const broke = { ...st, heroSeals: 0, jadeCurrency: 100 };
    expect(pullGachaPure(broke, 'hero', 1).ok).toBe(false);
    expect(pullGachaPure(broke, 'hero', 10).ok).toBe(false);

    // Focus gem & Skip toggle + Discounted No-Rate-Up Mode (135 Giok/pull vs 160 Giok/pull!)
    const focusRes = setRelicFocusGemPure(st, 'amethyst');
    expect(focusRes.ok).toBe(true);
    if (focusRes.ok) expect(focusRes.state.gacha.banners.relic.focusGemKind).toBe('amethyst');
    const noFocusRes = setRelicFocusGemPure(st, 'all');
    expect(noFocusRes.ok).toBe(true);
    if (noFocusRes.ok) {
      const noFocusSt = { ...noFocusRes.state, relicKeys: 0, jadeCurrency: 20_000 };
      const c10 = getGachaPullCostPure(noFocusSt, 'relic', 10);
      const c100 = getGachaPullCostPure(noFocusSt, 'relic', 100);
      expect(c10.rateUpActive).toBe(false);
      expect(c10.jadePerPull).toBe(135);
      expect(c10.jadeToUse).toBe(1_350);
      expect(c100.jadeToUse).toBe(13_500);
      expect(c100.savedJade).toBe(2_500);
      const pulledNoFocus = pullGachaPure(noFocusSt, 'relic', 10, 9999);
      expect(pulledNoFocus.ok).toBe(true);
      if (pulledNoFocus.ok) {
        expect(pulledNoFocus.state.jadeCurrency).toBe(20_000 - 1_350);
        expect(pulledNoFocus.batch.results.every((r) => !r.isWishlistHit)).toBe(true);
      }
    }
    const emptyWl = setGachaWishlistPure({ ...st, heroSeals: 0, jadeCurrency: 5_000 }, 'hero', []);
    expect(emptyWl.ok).toBe(true);
    if (emptyWl.ok) {
      const cHero10 = getGachaPullCostPure(emptyWl.state, 'hero', 10);
      expect(cHero10.rateUpActive).toBe(false);
      expect(cHero10.jadeToUse).toBe(1_350);
    }
    const toggled = toggleGachaSkipPure(st);
    expect(toggled.gacha.skipAnimation).toBe(true);
  });

  it('4. Toko Pity (Star Dust) Targeted Redemption & Inti Pusaka Artifact Upgrade', () => {
    let st = createInitialState();
    st.starDust = 600;
    st.gold = 50_000;

    // Buy 15 Hero Shards for Lin Ying
    const prevShards = st.heroAwakening.lin_ying.shards;
    const buyShard = buyStarDustShopPure(st, 'sd_hero_shard_15', 'lin_ying');
    expect(buyShard.ok).toBe(true);
    if (!buyShard.ok) return;
    expect(buyShard.state.heroAwakening.lin_ying.shards).toBe(prevShards + 15);
    expect(buyShard.state.starDust).toBe(540);

    // Buy T5 Kitab Seni Dalam Pilihan
    const buyBook = buyStarDustShopPure(buyShard.state, 'sd_inner_art_t5', 'ia_ass_execute');
    expect(buyBook.ok).toBe(true);
    if (!buyBook.ok) return;
    expect(buyBook.state.innerArts[0].bookId).toBe('ia_ass_execute');
    expect(buyBook.state.innerArts[0].tier).toBe(5);

    // Buy T5 Amethyst Spirit Gem
    const buyGem = buyStarDustShopPure(buyBook.state, 'sd_gem_t5', 'amethyst');
    expect(buyGem.ok).toBe(true);
    if (!buyGem.ok) return;
    expect(buyGem.state.gems[0].kind).toBe('amethyst');
    expect(buyGem.state.gems[0].tier).toBe(5);

    // Bulk Star Dust purchases (O(1) counters + single-pass instance arrays + 500 instance cap)
    const richDust = { ...buyGem.state, starDust: 200_000 };
    const prevLin = richDust.heroAwakening.lin_ying.shards;
    const bulkShards = buyStarDustShopPure(richDust, 'sd_hero_shard_15', 'lin_ying', 100);
    expect(bulkShards.ok).toBe(true);
    if (!bulkShards.ok) return;
    expect(bulkShards.count).toBe(100);
    expect(bulkShards.totalCost).toBe(6_000);
    expect(bulkShards.state.heroAwakening.lin_ying.shards).toBe(prevLin + 1_500);
    expect(bulkShards.state.starDust).toBe(194_000);

    const bulkBooks = buyStarDustShopPure(bulkShards.state, 'sd_inner_art_t5', 'ia_ass_execute', 20);
    expect(bulkBooks.ok).toBe(true);
    if (!bulkBooks.ok) return;
    expect(bulkBooks.count).toBe(20);
    expect(bulkBooks.state.innerArts.length).toBe(bulkShards.state.innerArts.length + 20);

    const bulkGems = buyStarDustShopPure(bulkBooks.state, 'sd_gem_t5', 'ruby', 25);
    expect(bulkGems.ok).toBe(true);
    if (!bulkGems.ok) return;
    expect(bulkGems.count).toBe(25);
    expect(bulkGems.state.gems.length).toBe(bulkBooks.state.gems.length + 25);

    // Overspend rejected cleanly
    expect(buyStarDustShopPure({ ...richDust, starDust: 500 }, 'sd_hero_shard_15', 'lin_ying', 10).ok).toBe(false);

    // Buy 5× Inti Pusaka & unlock/upgrade a Squad Artifact using cores directly!
    const buyCores = buyStarDustShopPure(buyGem.state, 'sd_artifact_core_5');
    expect(buyCores.ok).toBe(true);
    if (!buyCores.ok) return;
    expect(buyCores.state.artifactCores).toBe(5);

    const unlockArt = upgradeArtifactPure(buyCores.state, 'sky_mirror', 'cores');
    expect(unlockArt.ok).toBe(true);
    if (!unlockArt.ok) return;
    expect(unlockArt.newLevel).toBe(1);
    expect(unlockArt.paidWithCores).toBe(true);
    expect(unlockArt.state.artifactCores).toBe(0);

    // Non-negative Star Dust guard
    expect(buyStarDustShopPure({ ...st, starDust: 10 }, 'sd_inner_art_t5', 'ia_ass_execute').ok).toBe(false);
  });

  it('5. Workshop Extraction strictly T1–T3 (zero T4/T5 cannibalization), F2P Ticket Streams, & Idempotent v17→v18 Migration', () => {
    const st = createInitialState();
    st.gold = 200_000;
    st.abyssCoins = 5_000;

    // Workshop Gem Extraction strictly T1–T3 even over 5× 10-pulls
    let cur = st;
    for (let i = 0; i < 5; i++) {
      const rGold = extractSpiritGemsPure(cur, 10, 'ruby', 'gold', createSeededRng(100 + i));
      expect(rGold.ok).toBe(true);
      if (rGold.ok) {
        expect(rGold.gemsGained.every((g) => g.tier >= 1 && g.tier <= 3)).toBe(true);
        expect(rGold.highestTier).toBe(3);
        cur = rGold.state;
      }
      const rAbyss = extractSpiritGemsPure(cur, 10, 'sapphire', 'abyssCoins', createSeededRng(200 + i));
      expect(rAbyss.ok).toBe(true);
      if (rAbyss.ok) {
        expect(rAbyss.gemsGained.every((g) => g.tier >= 2 && g.tier <= 3)).toBe(true);
        expect(rAbyss.highestTier).toBe(3);
        cur = rAbyss.state;
      }
    }

    // Workshop Inner Art Extraction strictly T1–T3 (10x guarantees T3)
    const extBook = extractInnerArtsPure(cur, 10, 'all', 'abyssCoins', 8888);
    expect(extBook.ok).toBe(true);
    if (extBook.ok) {
      expect(extBook.summary.obtained.every((b) => b.tier >= 1 && b.tier <= 3)).toBe(true);
      expect(extBook.summary.obtained.some((b) => b.tier === 3)).toBe(true);
    }

    // F2P Reward Streams: grantRewardsPure + Daily 100-pt + Abyss Lt.25 + Weekly Raid Milestone grant real tickets!
    const granted = grantRewardsPure(st, {
      heroSeals: 2,
      innerArtScrolls: 3,
      relicKeys: 4,
      starDust: 50,
      artifactCores: 5,
      sectCoins: 100,
      eventCoins: 200,
    });
    expect(granted.heroSeals).toBe(st.heroSeals + 2);
    expect(granted.innerArtScrolls).toBe(st.innerArtScrolls + 3);
    expect(granted.relicKeys).toBe(st.relicKeys + 4);
    expect(granted.starDust).toBe(50);
    expect(granted.artifactCores).toBe(5);
    expect(granted.sectCoins).toBe(100);
    expect(granted.eventCoins).toBe(200);

    const dailyReady = { ...st, dailyActivityPoints: 100, claimedDailyMilestones: [] };
    const dailyClaim = claimActivityMilestonePure(dailyReady, 'daily', 100);
    expect(dailyClaim.ok).toBe(true);
    if (dailyClaim.ok) expect(dailyClaim.state.heroSeals).toBe(st.heroSeals + 1);

    const abyssReady = { ...st, abyssTower: { ...st.abyssTower, highestFloor: 50 }, claimedAbyssMilestones: [] };
    const abyssClaim = claimAbyssMilestonePure(abyssReady, 25);
    expect(abyssClaim.ok).toBe(true);
    if (abyssClaim.ok) {
      expect(abyssClaim.state.jadeCurrency).toBe(st.jadeCurrency + 80);
      expect(abyssClaim.state.heroSeals).toBe(st.heroSeals + 1);
    }

    const wrReady = { ...st, raids: { ...st.raids, weeklyBestTotalDamage: 500_000, claimedWeeklyMilestones: [] } };
    const wrClaim = claimWeeklyRaidMilestonePure(wrReady, 'wr_m1');
    expect(wrClaim.ok).toBe(true);
    if (wrClaim.ok) expect(wrClaim.state.heroSeals).toBe(st.heroSeals + 1);

    // Lossless & Idempotent v17 -> v18 Migration (Starter Pack granted ONCE, NEVER doubled on reload!)
    const legacyV17 = {
      ...createInitialState(),
      schemaVersion: 17,
      gold: 888_888,
      jadeCurrency: 500,
      heroSeals: undefined,
      innerArtScrolls: undefined,
      relicKeys: undefined,
      starterV36Claimed: undefined,
      gacha: undefined,
    };
    const m1 = migrateSaveData(legacyV17);
    expect(m1.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(m1.gold).toBe(888_888);
    expect(m1.jadeCurrency).toBe(500 + V36_STARTER_PACK.jadeCurrency);
    expect(m1.heroSeals).toBe(V36_STARTER_PACK.heroSeals);
    expect(m1.innerArtScrolls).toBe(V36_STARTER_PACK.innerArtScrolls);
    expect(m1.relicKeys).toBe(V36_STARTER_PACK.relicKeys);
    expect(m1.starterV36Claimed).toBe(true);

    // Re-migrating an already v18 save MUST NOT double-grant Starter Pack!
    const m2 = migrateSaveData(m1);
    expect(m2.jadeCurrency).toBe(m1.jadeCurrency);
    expect(m2.heroSeals).toBe(m1.heroSeals);
    expect(m2.innerArtScrolls).toBe(m1.innerArtScrolls);
    expect(m2.relicKeys).toBe(m1.relicKeys);
  });

  it('6. v3.6.1a: Gacha 50×/100× Multi-Pull, Unified Rarity Config, Peti Suplai Ticket-Only, Perpustakaan Kitab Dust+Book Drop, Unlimited Top-Up & Exchange Icons', () => {
    // Unified Rarity Single Source of Truth
    expect(GACHA_BATCH_COUNTS).toEqual([1, 10, 50, 100]);
    expect(getUnifiedTierRarity(1)).toBe('common');
    expect(getUnifiedTierRarity(2)).toBe('rare');
    expect(getUnifiedTierRarity(3)).toBe('epic');
    expect(getUnifiedTierRarity(4)).toBe('legendary');
    expect(getUnifiedTierRarity(5)).toBe('mythic');
    expect(getHeroUnifiedRarity('SR')).toBe('epic');
    expect(getHeroUnifiedRarity('SSR')).toBe('legendary');

    // Gacha 50× & 100× multi-pull: exact cost, >= 1 Hard Pity SSR/T5 guaranteed in 100×, >= 1 SR/T4+ in every 10-pull block!
    const st = createInitialState();
    st.heroSeals = 10;
    st.jadeCurrency = 20_000;
    const pull100 = pullGachaPure(st, 'hero', 100, 36100, 1700000099000);
    expect(pull100.ok).toBe(true);
    if (!pull100.ok) return;
    expect(pull100.batch.results).toHaveLength(100);
    expect(pull100.batch.ticketsSpent).toBe(10);
    expect(pull100.batch.jadeSpent).toBe(90 * 160);
    expect(pull100.batch.results.some((r) => r.grade === 'ssr')).toBe(true);
    for (let block = 0; block < 10; block++) {
      const slice = pull100.batch.results.slice(block * 10, block * 10 + 10);
      expect(slice.some((r) => r.grade === 'sr' || r.grade === 'ssr')).toBe(true);
    }

    // Banner 2 50× pull guarantees >= 1 T5 Mythic Kitab (Hard Pity at 50!)
    const stBook = createInitialState();
    stBook.innerArtScrolls = 50;
    const pull50Book = pullGachaPure(stBook, 'inner_art', 50, 36150);
    expect(pull50Book.ok).toBe(true);
    if (pull50Book.ok) {
      expect(pull50Book.batch.results).toHaveLength(50);
      expect(pull50Book.batch.results.some((r) => r.tier === 5)).toBe(true);
    }

    // Peti Suplai Bengkel strictly rejects Gold & grants Dust/Supplies without Hero SSR or T3+ Gems
    const sup = createInitialState();
    sup.relicChest.tickets = 50;
    expect(rollRelicChestBatchPure(sup, 10, 'gold').ok).toBe(false);
    const supRes = rollRelicChestBatchPure(sup, 50, 'ticket', createSeededRng(777));
    expect(supRes.ok).toBe(true);
    if (supRes.ok) {
      expect(supRes.state.innerArtDust).toBeGreaterThan(sup.innerArtDust);
      expect(supRes.summary.rawPulls.some((r) => r.kind === 'shard' || r.kind === 'star_seal')).toBe(false);
      expect(supRes.state.gems.every((g) => g.tier <= 2)).toBe(true);
    }

    // Perpustakaan Kitab Purba (Daily Raid skill_library) drops innerArtDust + T1-T2 Kitab Seni Dalam!
    const raidSt = createInitialState();
    raidSt.raids.dailyClearedMaxTier.skill_library = 3;
    const raidRes = runDailyRaidPure(raidSt, 'skill_library', 3, 1, '2026-07-05', '2026-W27', { sweep: true, seed: 361 });
    expect(raidRes.ok).toBe(true);
    if (raidRes.ok) {
      expect(raidRes.innerArtDustGained).toBe(55);
      expect(raidRes.innerArtDropped?.tier).toBe(2);
      expect(raidRes.state.innerArtDust).toBe(raidSt.innerArtDust + 55);
      expect(raidRes.state.innerArts.length).toBe(raidSt.innerArts.length + 1);
    }

    // Toko Giok Abadi: Paket 3 Tiket Paviliun Gacha grants 1 of each Gacha Ticket
    const richJade = { ...createInitialState(), jadeCurrency: 1000 };
    const trio = localBillingService.buyJadeShopItem(richJade, 'js_gacha_trio', { todayKey: '2026-07-05' });
    expect(trio.ok).toBe(true);
    if (trio.ok) {
      expect(trio.state.heroSeals).toBe(richJade.heroSeals + 1);
      expect(trio.state.innerArtScrolls).toBe(richJade.innerArtScrolls + 1);
      expect(trio.state.relicKeys).toBe(richJade.relicKeys + 1);
    }

    // All Exchange Shop icons exist on disk (fixes legacy /assets/portraits/char_swordsman.webp!)
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const ex of EXCHANGE_SHOP_ITEMS) {
      expect(fs.existsSync(path.join(publicDir, ex.icon.replace(/^\//, ''))), ex.icon).toBe(true);
    }
  });

  it('7. v3.6.1b Anti-Leak Economy Guardrails: Stabilizer Gold block, 24h Elixir cap, Materials Rarity, Black Market & NPC Auction hygiene', () => {
    const rich = {
      ...createInitialState(),
      gold: 10_000_000,
      reputation: 2000,
      potions: { qi_pill: 5, dragon_elixir: 500, luck_elixir: 5, merchant_elixir: 5 },
    };

    // 1. Stabilizer & jade_crystal & enhance_stone blocked from unlimited Gold purchase!
    expect(buyPotionWithGoldPure(rich, 'stabilizer', 1).ok).toBe(false);
    expect(buyBaseMaterialPure(rich, 'jade_crystal', 1).ok).toBe(false);
    expect(buyBaseMaterialPure(rich, 'enhance_stone', 1).ok).toBe(false);

    // 2. Elixir buff stack capped strictly at 24h (288 bottles of 300s) — never 8,320 hours!
    const nowMs = 1_700_000_000_000;
    const capped = useElixirBatchPure(rich, 'dragon_elixir', 500, nowMs);
    expect(capped.ok).toBe(true);
    if (capped.ok) {
      expect(capped.used).toBe(288);
      expect(capped.addedSec).toBe(24 * 3600);
      expect(capped.state.potions.dragon_elixir).toBe(500 - 288);
      // Trying to drink more while already at 24h cap is cleanly rejected!
      expect(useElixirBatchPure(capped.state, 'dragon_elixir', 1, nowMs).ok).toBe(false);
    }

    // 3. Unified Rarity alignment in materials.json
    expect(MATERIAL_MAP.iron_ore.rarity).toBe('common');
    expect(MATERIAL_MAP.jade_crystal.rarity).toBe('rare');
    expect(MATERIAL_MAP.phoenix_ingot.rarity).toBe('epic');
    expect(MATERIAL_MAP.dragon_scale.rarity).toBe('legendary');
    expect(MATERIAL_MAP.celestial_essence.rarity).toBe('mythic');

    // 4. Black Market 3-min Gold rotation NEVER sells Segel Pelindung Bintang
    const bm = generateBlackMarketOffers(30);
    expect(bm.some((o) => o.kind === 'star_seal')).toBe(false);

    // 5. NPC Gold Auction House NEVER lists Hero Shards or T3–T5 Spirit Gems (keeps T4/T5 material bridge!)
    for (let i = 0; i < 15; i++) {
      const mkt = generateMarketListings(rich, 12, nowMs + i * 1000);
      expect(mkt.some((m) => m.category === 'shard')).toBe(false);
      expect(mkt.some((m) => m.gem && m.gem.tier >= 3)).toBe(false);
    }
  });
});
