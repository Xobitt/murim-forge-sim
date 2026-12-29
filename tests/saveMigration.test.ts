import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  CURRENT_SCHEMA_VERSION,
  HEROES,
  createCraftedItem,
  createGem,
  createInitialState,
} from '../src/core/engine';
import {
  exportSaveCode,
  exportSaveJson,
  migrateSaveData,
  parseAndValidateImport,
} from '../src/core/saveMigration';

describe('saveMigration (v1–v9 -> v10)', () => {
  it('migrates legacy v1 save without losing gold, reputation, inventory, mastery, or heroes', () => {
    const legacyV1 = {
      version: 1,
      gold: 12345,
      reputation: 340,
      day: 9,
      materials: { iron_ore: 99, enhance_stone: 44 },
      mastery: { iw_weapon: 12 },
      inventory: [
        {
          id: 'old_itm_1',
          blueprintId: 'iw_weapon',
          name: 'Iron Wolf Broadsword',
          setId: 'ironwolf',
          slot: 'weapon',
          tier: 1,
          icon: '/assets/icons/ironwolf_weapon.png',
          tint: 'none',
          rarity: 'legendary',
          enhanceLevel: 10,
          qualityScore: 95,
          baseStats: { atk: 40 },
          subStats: [],
          baseValue: 500,
          locked: true,
          equippedBy: 'kael',
          createdAt: 1000,
        },
      ],
      heroLoadouts: { kael: { weapon: 'old_itm_1' } },
    };

    const migrated = migrateSaveData(legacyV1);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.gold).toBe(12345);
    expect(migrated.reputation).toBe(340);
    expect(migrated.day).toBe(9);
    expect(migrated.materials.iron_ore).toBe(99);
    expect(migrated.materials.enhance_stone).toBe(44);
    expect(migrated.mastery.iw_weapon).toBe(12);
    expect(migrated.inventory).toHaveLength(1);
    expect(migrated.inventory[0].enhanceLevel).toBe(10);
    expect(migrated.inventory[0].stars).toBe(0);
    expect(migrated.inventory[0].locked).toBe(true);
    expect(migrated.inventory[0].icon).toBe('/assets/icons/ironwolf_weapon.webp');
    expect(migrated.heroLoadouts.kael?.weapon).toBe('old_itm_1');
    expect(migrated.squads).toHaveLength(3);
    expect(migrated.consumables.starSeal).toBe(1);
    expect(migrated.jadeCurrency).toBe(0);
    expect(migrated.vipPoints).toBe(0);
    expect(migrated.monthlyPassDaysLeft).toBe(0);
    expect(migrated.topUpHistory).toEqual([]);
    expect(migrated.dailyTopUpClaims.purchasedProductIds).toEqual([]);
  });

  it('migrates v7, v8, and v9 saves seamlessly to v10 initializing Shop & Transfer fields without losing progress', () => {
    const base = createInitialState();
    const v7 = {
      ...base,
      schemaVersion: 7,
      gold: 42000,
      jadeCurrency: undefined,
      vipPoints: undefined,
      monthlyPassDaysLeft: undefined,
      dailyTopUpClaims: undefined,
      topUpHistory: undefined,
      heroSkillLevels: undefined,
      skillBooks: undefined,
      abyssCoins: undefined,
      bossMedals: undefined,
      transferScrolls: undefined,
      sectOrders: undefined,
      dailyKioskClaims: undefined,
      dailyKioskDate: undefined,
      exchangeShopClaims: undefined,
    };
    const migratedV7 = migrateSaveData(v7);
    expect(migratedV7.schemaVersion).toBe(10);
    expect(migratedV7.gold).toBe(42000);
    expect(migratedV7.jadeCurrency).toBe(0);
    expect(migratedV7.vipPoints).toBe(0);
    expect(migratedV7.monthlyPassDaysLeft).toBe(0);
    expect(migratedV7.topUpHistory).toEqual([]);
    expect(migratedV7.dailyTopUpClaims.purchasedProductIds).toEqual([]);
    expect(migratedV7.skillBooks).toBe(0);
    expect(migratedV7.abyssCoins).toBe(0);
    expect(migratedV7.bossMedals).toBe(0);
    expect(migratedV7.transferScrolls).toBe(2);
    expect(migratedV7.sectOrders).toHaveLength(3);
    expect(Object.keys(migratedV7.heroSkillLevels)).toHaveLength(HEROES.length);
    HEROES.forEach((h) => {
      expect(migratedV7.heroSkillLevels[h.id]).toEqual([1, 1, 1]);
    });

    const v9 = {
      ...base,
      schemaVersion: 9,
      gold: 77777,
      jadeCurrency: 450,
      skillBooks: 14,
      abyssCoins: undefined,
      bossMedals: undefined,
      transferScrolls: undefined,
      sectOrders: undefined,
      dailyKioskClaims: undefined,
      dailyKioskDate: undefined,
      exchangeShopClaims: undefined,
    };
    const migratedV9 = migrateSaveData(v9);
    expect(migratedV9.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV9.gold).toBe(77777);
    expect(migratedV9.jadeCurrency).toBe(450);
    expect(migratedV9.skillBooks).toBe(14);
    expect(migratedV9.abyssCoins).toBe(0);
    expect(migratedV9.bossMedals).toBe(0);
    expect(migratedV9.transferScrolls).toBe(2);
    expect(migratedV9.sectOrders).toHaveLength(3);
    expect(migratedV9.dailyKioskClaims).toEqual({});
    expect(migratedV9.exchangeShopClaims).toEqual({});
  });

  it('migrates v4/v5/v6 saves and rewrites legacy .png asset paths to .webp everywhere', () => {
    const base = createInitialState();
    const t5Sword = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
    t5Sword.enhanceLevel = 30;
    t5Sword.stars = 1;
    t5Sword.icon = '/assets/icons/sets/primordial_weapon.png';

    const v6 = {
      ...base,
      schemaVersion: 6,
      gold: 88888,
      consumables: { stabilizer: 5, reforgeCrystal: 3 },
      inventory: [t5Sword],
      gems: [createGem('ruby', 5, 2)],
      customers: [
        {
          id: 'cust_1',
          name: 'Wei Long',
          title: 'Pengawal',
          portrait: '/assets/portraits/char_swordsman.png',
          archetype: 'Bangsawan Royal',
          requestedSlot: 'weapon',
          requestedSetId: null,
          minTier: 1,
          priceMult: 1.28,
          patience: 100,
          maxPatience: 100,
          dialogue: 'Salam',
          surcharged: false,
          discounted: false,
        },
      ],
      blackMarket: {
        nextRestockAt: Date.now() + 60_000,
        offers: [
          {
            id: 'bm_test',
            label: 'Stabilizer',
            desc: 'Test',
            icon: '/assets/icons/items/item_stabilizer.png',
            kind: 'stabilizer',
            qty: 1,
            price: 300,
            stock: 1,
          },
        ],
      },
      auction: {
        listings: [
          {
            id: 'auc_1',
            assetKind: 'equipment',
            title: 'Legacy Sword',
            icon: '/assets/icons/crimsonasura_weapon.png',
            item: { ...t5Sword, id: 'auc_itm', icon: '/assets/icons/crimsonasura_weapon.png' },
            startPrice: 1000,
            currentBid: 1000,
            highestBidder: 'Belum ada penawar',
            startedAt: Date.now(),
            endsAt: Date.now() + 60_000,
            settled: false,
            claimed: false,
            bids: [],
          },
        ],
        marketListings: [
          {
            id: 'mkt_1',
            seller: 'Sekte Kunlun',
            category: 'material',
            title: 'Sisik Naga',
            subtitle: 'Test',
            icon: '/assets/icons/mat_dragon_scale.png',
            rarity: 'legendary',
            startPrice: 500,
            currentBid: 500,
            buyoutPrice: 800,
            highestBidder: 'Belum ada penawar',
            playerBidAmount: 0,
            startedAt: Date.now(),
            endsAt: Date.now() + 60_000,
            settled: false,
            claimed: false,
            bids: [],
          },
        ],
        history: [],
      },
    };

    const migrated = migrateSaveData(v6);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.gold).toBe(88888);
    expect(migrated.inventory[0].stars).toBe(1);
    expect(migrated.inventory[0].enhanceLevel).toBe(30);
    expect(migrated.inventory[0].icon).toBe('/assets/icons/sets/primordial_weapon.webp');
    expect(migrated.gems[0].stars).toBe(2);
    expect(migrated.consumables.stabilizer).toBe(5);
    expect(migrated.consumables.reforgeCrystal).toBe(3);
    expect(migrated.consumables.starSeal).toBe(1);
    expect(migrated.customers[0].portrait).toBe('/assets/portraits/char_swordsman.webp');
    expect(migrated.blackMarket.offers[0].icon).toBe('/assets/icons/items/item_stabilizer.webp');
    expect(migrated.auction.listings[0].icon).toBe('/assets/icons/crimsonasura_weapon.webp');
    expect(migrated.auction.listings[0].item?.icon).toBe('/assets/icons/crimsonasura_weapon.webp');
    expect(migrated.auction.marketListings?.[0].icon).toBe('/assets/icons/mat_dragon_scale.webp');
  });

  it('round-trips MF2 Base64 export/import and detects tampered checksum', () => {
    const state = createInitialState();
    state.gold = 55555;
    state.workshopName = 'Padepokan Bintang';

    const code = exportSaveCode(state);
    expect(code.startsWith('MF2:')).toBe(true);
    const okRes = parseAndValidateImport(code);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.preview.checksumValid).toBe(true);
      expect(okRes.state.gold).toBe(55555);
      expect(okRes.state.workshopName).toBe('Padepokan Bintang');
    }

    const envelope = JSON.parse(exportSaveJson(state));
    envelope.data.gold = 9999999; // tamper payload without recomputing checksum
    const tampered = parseAndValidateImport(JSON.stringify(envelope));
    expect(tampered.ok).toBe(true);
    if (tampered.ok) {
      expect(tampered.preview.checksumValid).toBe(false);
    }
  });
});
