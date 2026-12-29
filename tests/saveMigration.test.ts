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

describe('saveMigration (v1–v14 -> v15)', () => {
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
    expect(migrated.inventory[0].icon).toBe('/assets/weapons/wpn_shieldblade_t1.webp');
    expect(migrated.heroLoadouts.kael?.weapon).toBe('old_itm_1');
    expect(migrated.squads).toHaveLength(1);
    expect(migrated.squads[0].slots).toHaveLength(6);
    expect(migrated.consumables.starSeal).toBe(1);
    expect(migrated.jadeCurrency).toBe(1600); // v3.6 Starter Pack granted once on < v18 migration
    expect(migrated.heroSeals).toBe(10);
    expect(migrated.innerArtScrolls).toBe(10);
    expect(migrated.relicKeys).toBe(10);
    expect(migrated.starterV36Claimed).toBe(true);
    expect(migrated.vipPoints).toBe(0);
    expect(migrated.monthlyPassDaysLeft).toBe(0);
    expect(migrated.topUpHistory).toEqual([]);
    expect(migrated.dailyTopUpClaims.purchasedProductIds).toEqual([]);
  });

  it('migrates v7, v9, and v10 saves seamlessly to v11 with retroactive Codex scan and progression defaults', () => {
    const base = createInitialState();
    const v7 = {
      ...base,
      schemaVersion: 7,
      gold: 42000,
      jadeCurrency: undefined,
      starterV36Claimed: undefined,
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
      codex: undefined,
      heroMeridians: undefined,
      permanentPills: undefined,
      heroPillsConsumed: undefined,
      artifacts: undefined,
    };
    const migratedV7 = migrateSaveData(v7);
    expect(migratedV7.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV7.gold).toBe(42000);
    expect(migratedV7.jadeCurrency).toBe(1600); // v3.6 Starter Pack on < v18 migration
    expect(migratedV7.skillBooks).toBe(0);
    expect(migratedV7.abyssCoins).toBe(0);
    expect(migratedV7.bossMedals).toBe(0);
    expect(migratedV7.transferScrolls).toBe(2);
    expect(migratedV7.sectOrders).toHaveLength(3);
    expect(Object.keys(migratedV7.heroSkillLevels)).toHaveLength(HEROES.length);
    expect(migratedV7.heroMeridians.kael).toBe(0);
    expect(migratedV7.permanentPills.blade_pill).toBe(0);
    expect(migratedV7.artifacts.levels.furnace_dragon).toBe(1);

    // v10 save with Mythic T5 sword + mastery in legacy inventory must retroactively populate Codex stages!
    const mythicT5 = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
    const v10 = {
      ...base,
      schemaVersion: 10,
      gold: 77777,
      jadeCurrency: 450,
      skillBooks: 14,
      mastery: { iw_helm: 5 },
      inventory: [mythicT5],
      codex: undefined,
      heroMeridians: undefined,
      permanentPills: undefined,
      heroPillsConsumed: undefined,
      artifacts: undefined,
    };
    const migratedV10 = migrateSaveData(v10);
    expect(migratedV10.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV10.gold).toBe(77777);
    expect(migratedV10.jadeCurrency).toBe(450);
    expect(migratedV10.skillBooks).toBe(14);
    expect(migratedV10.codex.discoveredBlueprints.ps_weapon).toBe(2); // Mythic -> Stage 2 retroactively!
    expect(migratedV10.codex.discoveredBlueprints.iw_helm).toBe(1); // Mastery -> Stage 1 retroactively!
    expect(migratedV10.heroMeridians.kael).toBe(0);
    expect(migratedV10.artifacts.equippedBySquad[1]).toBe('furnace_dragon');

    // v11 -> v12 migration: preserves all old data, initializes v12 fields, and carries clearedDungeons into dungeonClears.normal
    const v11 = {
      ...base,
      schemaVersion: 11,
      gold: 91234,
      clearedDungeons: { crypt_iron: 5, jade_pagoda: 2 },
      worldBoss: {
        ...base.worldBoss,
        playerDamage: 180_000,
        bestDamage: undefined,
        claimedMilestones: undefined,
        maxEnragePhase: undefined,
        barsBroken: undefined,
      },
      dungeonClears: undefined,
      selectedDungeonDifficulty: undefined,
      lastAbyssSweepDate: undefined,
      claimedAbyssMilestones: undefined,
    };
    const migratedV11 = migrateSaveData(v11);
    expect(migratedV11.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV11.gold).toBe(91234);
    expect(migratedV11.dungeonClears.crypt_iron?.normal).toBe(5);
    expect(migratedV11.dungeonClears.jade_pagoda?.normal).toBe(2);
    expect(migratedV11.selectedDungeonDifficulty).toBe('normal');
    expect(migratedV11.lastAbyssSweepDate).toBeNull();
    expect(migratedV11.claimedAbyssMilestones).toEqual([]);
    expect(migratedV11.worldBoss.bestDamage).toBe(180_000);
    expect(migratedV11.worldBoss.claimedMilestones).toEqual([]);
    expect(migratedV11.worldBoss.maxEnragePhase).toBe(0);

    // v12 -> v13 migration: preserves all old data, upgrades legacy 4 daily missions -> 8 v13 quests, initializes weekly & goldExchange
    const todayKey = base.dailyMissions.resetKey;
    const v12 = {
      ...base,
      schemaVersion: 12,
      gold: 123_456,
      jadeCurrency: 250,
      dailyMissions: {
        resetKey: todayKey,
        missions: [
          { id: 'old_forge', kind: 'forge', title: 'Tempa 5', target: 5, progress: 4, claimed: false, rewardGold: 220, rewardStones: 3, rewardPassXp: 65 },
          { id: 'old_sell', kind: 'sell', title: 'Jual 2', target: 2, progress: 2, claimed: true, rewardGold: 180, rewardStones: 2, rewardPassXp: 55 },
        ],
      },
      goldExchange: undefined,
      weeklyQuests: undefined,
      dailyActivityPoints: undefined,
      claimedDailyMilestones: undefined,
      weeklyActivityPoints: undefined,
      claimedWeeklyMilestones: undefined,
    };
    const migratedV12 = migrateSaveData(v12);
    expect(migratedV12.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV12.gold).toBe(123_456);
    expect(migratedV12.jadeCurrency).toBe(250);
    expect(migratedV12.dailyMissions.missions).toHaveLength(8);
    expect(migratedV12.dailyMissions.missions.find((m) => m.questEvent === 'forge')?.progress).toBe(4);
    expect(migratedV12.dailyMissions.missions.find((m) => m.questEvent === 'shop')?.claimed).toBe(true);
    expect(migratedV12.dailyActivityPoints).toBe(20);
    expect(migratedV12.weeklyQuests.quests).toHaveLength(6);
    expect(migratedV12.goldExchange.claims).toEqual({});
    expect(migratedV12.claimedDailyMilestones).toEqual([]);
    expect(migratedV12.claimedWeeklyMilestones).toEqual([]);

    // v13 -> v15 migration: initializes arenaCoins, arena, and raids without deleting v13 data
    const v13 = {
      ...base,
      schemaVersion: 13,
      gold: 543_210,
      jadeCurrency: 600,
      arenaCoins: undefined,
      arena: undefined,
      raids: undefined,
    };
    const migratedV13 = migrateSaveData(v13);
    expect(migratedV13.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV13.gold).toBe(543_210);
    expect(migratedV13.jadeCurrency).toBe(600);
    expect(migratedV13.arenaCoins).toBe(0);
    expect(migratedV13.arena.rating).toBe(1000);
    expect(migratedV13.arena.ticketsLeft).toBe(5);
    expect(migratedV13.raids.dailyTicketsUsed.gold_vault).toBe(0);
    expect(migratedV13.raids.weeklyMaxAttempts).toBe(3);

    // v14 -> v15 migration: remaps equipped legacy weapons to their Hero's Role weaponClass
    // keeping enhanceLevel, stars, rarity, gems, and locked intact + grants 1x compensation mail!
    const legacyVexWeapon = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
    legacyVexWeapon.enhanceLevel = 45;
    legacyVexWeapon.stars = 3;
    legacyVexWeapon.locked = true;
    legacyVexWeapon.equippedBy = 'vex'; // Vex is assassin -> must convert to twin_daggers!
    legacyVexWeapon.gems = [createGem('ruby', 5, 2), createGem('onyx', 4, 0)];
    delete (legacyVexWeapon as { weaponClass?: string }).weaponClass;

    const legacyFreeWeapon = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 88, 3, 'legendary');
    legacyFreeWeapon.equippedBy = null;
    delete (legacyFreeWeapon as { weaponClass?: string }).weaponClass;

    const v14 = {
      ...base,
      schemaVersion: 14,
      gold: 888_000,
      inventory: [legacyVexWeapon, legacyFreeWeapon],
      heroLoadouts: { ...base.heroLoadouts, vex: { weapon: legacyVexWeapon.id } },
    };
    const migratedV14 = migrateSaveData(v14);
    expect(migratedV14.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migratedV14.gold).toBe(888_000);
    expect(migratedV14.inventory).toHaveLength(2);

    const migratedVexWep = migratedV14.inventory.find((i) => i.id === legacyVexWeapon.id)!;
    expect(migratedVexWep.weaponClass).toBe('twin_daggers');
    expect(migratedVexWep.blueprintId).toBe('ps_twin_daggers');
    expect(migratedVexWep.enhanceLevel).toBe(45);
    expect(migratedVexWep.stars).toBe(3);
    expect(migratedVexWep.rarity).toBe('mythic');
    expect(migratedVexWep.locked).toBe(true);
    expect(migratedVexWep.gems).toHaveLength(2);
    expect(migratedVexWep.equippedBy).toBe('vex');

    const migratedFreeWep = migratedV14.inventory.find((i) => i.id === legacyFreeWeapon.id)!;
    expect(migratedFreeWep.weaponClass).toBe('dragon_glaive');

    // One-time v15 compensation mail (+150 Reforge Essence & +5 Gulungan Pewarisan)
    const compMail = migratedV14.inbox.find((m) => m.id === 'mail_migration_v15');
    expect(compMail).toBeDefined();
    expect(compMail?.rewardReforge).toBe(150);
    expect(compMail?.rewardTransferScrolls).toBe(5);

    // v3.5.5b Idempotent Equipped-Weapon Sanitizer: even an ALREADY-v16 save where Kael (tank)
    // wears a dragon_glaive +90 ★5 Mythic auto-converts it to shieldblade T5 keeping +90 ★5, gems, subStats & lock!
    const wrongKaelWeapon = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 99, 5, 'mythic'); // dragon_glaive
    wrongKaelWeapon.enhanceLevel = 90;
    wrongKaelWeapon.stars = 5;
    wrongKaelWeapon.locked = true;
    wrongKaelWeapon.equippedBy = 'kael';
    wrongKaelWeapon.gems = [createGem('ruby', 5, 5), createGem('sapphire', 5, 5)];
    const origSubStats = [...wrongKaelWeapon.subStats];

    const v16WrongEquip = {
      ...base,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      inventory: [wrongKaelWeapon],
      heroLoadouts: { ...base.heroLoadouts, kael: { weapon: wrongKaelWeapon.id } },
    };
    const sanitized = migrateSaveData(v16WrongEquip);
    const fixedKaelWep = sanitized.inventory.find((i) => i.id === wrongKaelWeapon.id)!;
    expect(fixedKaelWep.weaponClass).toBe('shieldblade');
    expect(fixedKaelWep.blueprintId).toBe('ps_shieldblade');
    expect(fixedKaelWep.icon).toBe('/assets/weapons/wpn_shieldblade_t5.webp');
    expect(fixedKaelWep.enhanceLevel).toBe(90);
    expect(fixedKaelWep.stars).toBe(5);
    expect(fixedKaelWep.rarity).toBe('mythic');
    expect(fixedKaelWep.locked).toBe(true);
    expect(fixedKaelWep.gems).toHaveLength(2);
    expect(fixedKaelWep.subStats).toEqual(origSubStats);

    // Idempotent second run changes nothing
    const sanitizedTwice = migrateSaveData(sanitized);
    expect(sanitizedTwice.inventory[0]).toEqual(fixedKaelWep);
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
    expect(migrated.inventory[0].icon).toBe('/assets/weapons/wpn_dragon_glaive_t5.webp');
    expect(migrated.gems[0].stars).toBe(2);
    expect(migrated.consumables.stabilizer).toBe(5);
    expect(migrated.consumables.reforgeCrystal).toBe(3);
    expect(migrated.consumables.starSeal).toBe(1);
    expect(migrated.customers[0].portrait).toBe('/assets/heroes/hero_kael.webp');
    expect(migrated.blackMarket.offers[0].icon).toBe('/assets/icons/items/item_stabilizer.webp');
    expect(migrated.auction.listings[0].icon).toBe('/assets/weapons/wpn_shieldblade_t3.webp');
    expect(migrated.auction.listings[0].item?.icon).toBe('/assets/weapons/wpn_dragon_glaive_t5.webp');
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
