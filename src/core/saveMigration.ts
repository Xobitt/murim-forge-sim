import {
  CURRENT_SCHEMA_VERSION,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
  SAVE_V2_BACKUP_KEY,
  SAVE_V3_BACKUP_KEY,
  SAVE_V4_BACKUP_KEY,
  SAVE_V5_BACKUP_KEY,
  SAVE_V6_BACKUP_KEY,
  SAVE_V7_BACKUP_KEY,
  SAVE_V8_BACKUP_KEY,
  SAVE_V9_BACKUP_KEY,
  SAVE_V10_BACKUP_KEY,
  SAVE_V11_BACKUP_KEY,
  SAVE_V12_BACKUP_KEY,
  SAVE_V13_BACKUP_KEY,
  SAVE_V14_BACKUP_KEY,
  SAVE_V15_BACKUP_KEY,
  SAVE_V16_BACKUP_KEY,
  SAVE_V17_BACKUP_KEY,
  HEROES,
  HERO_MAP,
  LEGACY_BLUEPRINT_REMAP,
  MAIN_SQUAD_DEFAULT_SLOTS,
  MAX_HERO_STARS,
  V36_STARTER_PACK,
  createDailyQuests,
  createWeeklyQuests,
  createDefaultArenaState,
  createDefaultRaidsState,
  createDefaultArtifactsState,
  createDefaultAutomation,
  createDefaultAwakening,
  createDefaultCodexState,
  createDefaultGachaState,
  createDefaultSectState,
  createDefaultSeasonalEventState,
  createDefaultHeroMeridians,
  createDefaultHeroPillsConsumed,
  createDefaultHeroSkillLevels,
  createDefaultPermanentPills,
  createDefaultSquadPresets,
  createDefaultSquads,
  createInitialState,
  createInitialWorldBoss,
  createMigrationV15Mail,
  createMigrationV16Mail,
  createStarterInnerArts,
  createWelcomeMail,
  generateBlackMarketOffers,
  generateCustomer,
  generateSectOrders,
  getSquadSlots,
  getTodayKey,
  getWeekKey,
  getVipTierInfo,
  sanitizeEquippedWeaponsPure,
  sanitizeGem,
  sanitizeInnerArt,
  sanitizeItem,
  scanCodexRetroactive,
  syncSquadFromSlots,
  toWebpPath,
} from './engine';
import type {
  DungeonDifficulty,
  GameState,
  InnerArtInstance,
  OfflineReward,
  SaveImportPreview,
  SpiritGem,
} from './types';

/** Lightweight deterministic FNV-1a 32-bit checksum for save validation */
export function computeChecksum(payload: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Safe v1–v7 -> v8 migration using deep-merge over fresh v8 defaults.
 * Never deletes player gold, reputation, inventory, heroes, materials, or mastery.
 * Automatically rewrites legacy .png icon/portrait paths to .webp to prevent 404s.
 */
export function migrateSaveData(raw: unknown): GameState {
  const defaults = createInitialState();
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Partial<GameState>;

  const rawSchemaVersion = typeof src.schemaVersion === 'number' ? src.schemaVersion : 1;
  const migratingToV15 = rawSchemaVersion < 15;
  const migratingToV16 = rawSchemaVersion < 16;
  const grantV36Starter = rawSchemaVersion < 18 && !src.starterV36Claimed;

  const heroLoadouts = { ...defaults.heroLoadouts, ...(src.heroLoadouts ?? {}) };
  const rawSanitizedInventory = Array.isArray(src.inventory)
    ? src.inventory.map((rawIt) => sanitizeItem(rawIt))
    : defaults.inventory;
  // Idempotent Equipped-Weapon Sanitizer (runs safely on EVERY load/import for v1–v16+):
  // Guarantees every Hero's equipped weapon matches their Role's exact weaponClass while keeping 100% of +lv/stars/rarity/gems/subStats!
  const { inventory } = sanitizeEquippedWeaponsPure(rawSanitizedInventory, heroLoadouts, sanitizeItem);

  const today = getTodayKey();
  const weekKey = getWeekKey();
  const dailyMissions = (() => {
    const fresh = createDailyQuests(today);
    if (!src.dailyMissions || src.dailyMissions.resetKey !== today || !Array.isArray(src.dailyMissions.missions)) {
      return { resetKey: today, missions: fresh };
    }
    // If already v13 8-mission shape with questEvent, preserve cleanly
    const existing = src.dailyMissions.missions;
    const isV13Shape = existing.length === fresh.length && existing.every((m) => Boolean(m.questEvent));
    if (isV13Shape) {
      return { resetKey: today, missions: existing };
    }
    // Legacy v1-v12 4-mission format: carry over progress/claimed into matching v13 daily quests
    const kindToEvent: Record<string, string> = {
      forge: 'forge',
      sell: 'shop',
      enhance: 'enhance',
      expedition: 'dungeon',
    };
    const merged = fresh.map((q) => {
      const legacy = existing.find((old) => (old.questEvent ?? kindToEvent[old.kind]) === q.questEvent);
      if (!legacy) return q;
      return {
        ...q,
        progress: Math.min(q.target, Math.max(0, Math.floor(legacy.progress || 0))),
        claimed: Boolean(legacy.claimed),
      };
    });
    return { resetKey: today, missions: merged };
  })();

  const weeklyQuests = (() => {
    const fresh = createWeeklyQuests(weekKey);
    if (
      src.weeklyQuests &&
      src.weeklyQuests.weekKey === weekKey &&
      Array.isArray(src.weeklyQuests.quests) &&
      src.weeklyQuests.quests.length === fresh.length
    ) {
      return src.weeklyQuests;
    }
    return { weekKey, quests: fresh };
  })();

  const goldExchange =
    src.goldExchange && src.goldExchange.dateKey === today && src.goldExchange.claims && typeof src.goldExchange.claims === 'object'
      ? { dateKey: today, claims: { ...src.goldExchange.claims } }
      : { dateKey: today, claims: {} };

  const dailyActivityPoints =
    src.dailyMissions?.resetKey === today && typeof src.dailyActivityPoints === 'number' && Number.isFinite(src.dailyActivityPoints)
      ? Math.max(0, Math.min(100, Math.floor(src.dailyActivityPoints)))
      : dailyMissions.missions.filter((m) => m.claimed).reduce((sum, m) => sum + (m.activityPoints ?? 20), 0);

  const claimedDailyMilestones =
    src.dailyMissions?.resetKey === today && Array.isArray(src.claimedDailyMilestones)
      ? src.claimedDailyMilestones.filter((n): n is number => typeof n === 'number')
      : [];

  const weeklyActivityPoints =
    src.weeklyQuests?.weekKey === weekKey && typeof src.weeklyActivityPoints === 'number' && Number.isFinite(src.weeklyActivityPoints)
      ? Math.max(0, Math.min(100, Math.floor(src.weeklyActivityPoints)))
      : 0;

  const claimedWeeklyMilestones =
    src.weeklyQuests?.weekKey === weekKey && Array.isArray(src.claimedWeeklyMilestones)
      ? src.claimedWeeklyMilestones.filter((n): n is number => typeof n === 'number')
      : [];

  const autoSrc = src.automation ?? defaults.automation;
  const validDiff = (v: unknown): DungeonDifficulty =>
    v === 'hard' || v === 'nightmare' || v === 'hell' ? v : 'normal';

  // Resolve unlocked hero pool early so v1–v16 -> v17 squad expansion only auto-fills unlocked Heroes (★1+)!
  const preMergedAwk = { ...defaults.heroAwakening, ...(src.heroAwakening ?? {}) };
  const unlockedPool = HEROES.map((h) => h.id).filter((hid) => (preMergedAwk[hid]?.stars ?? 0) >= 1);

  const squads = (() => {
    const fallbackMain = createDefaultSquads(
      Boolean(autoSrc.autoRaid),
      autoSrc.autoRaidDungeonId || 'crypt_iron',
    )[0];
    if (!Array.isArray(src.squads) || src.squads.length === 0) {
      return [fallbackMain];
    }
    const rawMain = src.squads.find((s) => s.id === 1) ?? src.squads[0];
    const seedSlots: (string | null)[] = Array.isArray(rawMain.slots) && rawMain.slots.length > 0
      ? [...rawMain.slots]
      : Array.isArray(rawMain.heroIds) && rawMain.heroIds.length > 0
        ? [...rawMain.heroIds]
        : [...MAIN_SQUAD_DEFAULT_SLOTS];

    // If migrating from legacy 4-slot squad (schemaVersion < 17 or slots.length < 6), expand to 6 slots
    // preserving the player's original 4 heroes in slots 0..3 and auto-filling slots 4..5 with unlocked Heroes!
    const expanded: (string | null)[] = [null, null, null, null, null, null];
    const used = new Set<string>();
    for (let i = 0; i < Math.min(6, seedSlots.length); i++) {
      const hid = seedSlots[i];
      if (hid && HERO_MAP[hid] && !used.has(hid)) {
        expanded[i] = hid;
        used.add(hid);
      }
    }
    if (rawSchemaVersion < 17 || seedSlots.length < 6) {
      // Prefer unlocked heroes from legacy Squad 2/3, then starter defaults, then any unlocked Hero
      const legacyOtherIds = src.squads
        .slice(1)
        .flatMap((sq) => (Array.isArray(sq.heroIds) ? sq.heroIds : []))
        .filter((hid) => HERO_MAP[hid] && (preMergedAwk[hid]?.stars ?? 0) >= 1);
      const fillCandidates = [...legacyOtherIds, ...MAIN_SQUAD_DEFAULT_SLOTS, ...unlockedPool];
      for (let i = 0; i < 6; i++) {
        if (expanded[i]) continue;
        const pick = fillCandidates.find((hid) => !used.has(hid) && (preMergedAwk[hid]?.stars ?? 0) >= 1);
        if (pick) {
          expanded[i] = pick;
          used.add(pick);
        }
      }
    }

    const mergedMain = {
      ...fallbackMain,
      ...rawMain,
      id: 1 as const,
      name: 'Regu Utama',
      unlocked: true,
      companionId: rawMain.companionId ?? null,
      autoRaidDifficulty: validDiff(rawMain.autoRaidDifficulty),
    };
    return [syncSquadFromSlots(mergedMain, expanded)];
  })();

  const mainSlotsSnapshot = getSquadSlots(squads[0]);
  const squadPresets =
    Array.isArray(src.squadPresets) && src.squadPresets.length === 3
      ? src.squadPresets.map((p, idx) => {
          const fb = createDefaultSquadPresets()[idx];
          const srcSlots = Array.isArray(p.slots) ? p.slots : [];
          const padded: (string | null)[] = [null, null, null, null, null, null];
          const seen = new Set<string>();
          for (let i = 0; i < Math.min(6, srcSlots.length); i++) {
            const hid = srcSlots[i];
            if (hid && HERO_MAP[hid] && !seen.has(hid)) {
              padded[i] = hid;
              seen.add(hid);
            }
          }
          // Pad legacy 4-slot presets to 6 slots using Main Squad's additional slots
          if (srcSlots.length < 6) {
            for (let i = 0; i < 6; i++) {
              if (padded[i]) continue;
              const fill = mainSlotsSnapshot.find((hid) => hid && !seen.has(hid)) ?? null;
              if (fill) {
                padded[i] = fill;
                seen.add(fill);
              }
            }
          }
          return {
            ...fb,
            ...p,
            slots: padded,
            companionId: p.companionId ?? null,
          };
        })
      : createDefaultSquadPresets();

  const rawCustomers =
    Array.isArray(src.customers) && src.customers.length > 0 ? src.customers : defaults.customers;
  const normalizedCustomers = rawCustomers.map((c) => ({
    ...c,
    portrait: toWebpPath(typeof c.portrait === 'string' ? c.portrait : '/assets/heroes/hero_kael.webp'),
  }));

  const arenaDefault = createDefaultArenaState(today);
  const arena = (() => {
    if (!src.arena || typeof src.arena !== 'object') return arenaDefault;
    const isSameDay = src.arena.lastDailyKey === today;
    return {
      ...arenaDefault,
      ...src.arena,
      rating: typeof src.arena.rating === 'number' && Number.isFinite(src.arena.rating) ? Math.max(800, Math.floor(src.arena.rating)) : arenaDefault.rating,
      highestRating: typeof src.arena.highestRating === 'number' && Number.isFinite(src.arena.highestRating) ? Math.max(800, Math.floor(src.arena.highestRating)) : arenaDefault.highestRating,
      ticketsLeft: isSameDay && typeof src.arena.ticketsLeft === 'number' ? Math.max(0, Math.floor(src.arena.ticketsLeft)) : arenaDefault.ticketsLeft,
      extraTicketsBoughtToday: isSameDay && typeof src.arena.extraTicketsBoughtToday === 'number' ? Math.max(0, Math.floor(src.arena.extraTicketsBoughtToday)) : 0,
      attackSquadId: 1 as const,
      defenseSquadId: 1 as const,
      lastDailyKey: today,
      history: Array.isArray(src.arena.history) ? src.arena.history.slice(0, 15) : [],
    };
  })();

  const raidsDefault = createDefaultRaidsState(today, weekKey);
  const raids = (() => {
    if (!src.raids || typeof src.raids !== 'object') return raidsDefault;
    const sameDay = src.raids.dailyKey === today;
    const sameWeek = src.raids.weeklyKey === weekKey;
    return {
      ...raidsDefault,
      ...src.raids,
      dailyKey: today,
      dailyTicketsUsed: sameDay
        ? { ...raidsDefault.dailyTicketsUsed, ...(src.raids.dailyTicketsUsed ?? {}) }
        : raidsDefault.dailyTicketsUsed,
      dailyClearedMaxTier: {
        ...raidsDefault.dailyClearedMaxTier,
        ...(src.raids.dailyClearedMaxTier ?? {}),
      },
      weeklyKey: weekKey,
      weeklyAttemptsUsed: sameWeek && typeof src.raids.weeklyAttemptsUsed === 'number' ? Math.max(0, Math.floor(src.raids.weeklyAttemptsUsed)) : 0,
      weeklyPhaseBestDamage: sameWeek
        ? { ...raidsDefault.weeklyPhaseBestDamage, ...(src.raids.weeklyPhaseBestDamage ?? {}) }
        : raidsDefault.weeklyPhaseBestDamage,
      weeklyBestTotalDamage: sameWeek && typeof src.raids.weeklyBestTotalDamage === 'number' ? Math.max(0, Math.floor(src.raids.weeklyBestTotalDamage)) : 0,
      weeklyLastPhaseReports: sameWeek && src.raids.weeklyLastPhaseReports ? src.raids.weeklyLastPhaseReports : {},
      claimedWeeklyMilestones: sameWeek && Array.isArray(src.raids.claimedWeeklyMilestones) ? src.raids.claimedWeeklyMilestones : [],
    };
  })();

  const gachaDefault = createDefaultGachaState();
  const gacha = (() => {
    if (!src.gacha || typeof src.gacha !== 'object') return gachaDefault;
    const srcB = src.gacha.banners;
    return {
      skipAnimation: Boolean(src.gacha.skipAnimation),
      banners: {
        hero: {
          ...gachaDefault.banners.hero,
          ...(srcB?.hero ?? {}),
          pity: Math.max(0, Math.floor(Number(srcB?.hero?.pity) || 0)),
          totalPulls: Math.max(0, Math.floor(Number(srcB?.hero?.totalPulls) || 0)),
          wishlist: Array.isArray(srcB?.hero?.wishlist)
            ? srcB.hero.wishlist.filter((id) => Boolean(HERO_MAP[id])).slice(0, 3)
            : gachaDefault.banners.hero.wishlist,
        },
        inner_art: {
          ...gachaDefault.banners.inner_art,
          ...(srcB?.inner_art ?? {}),
          pity: Math.max(0, Math.floor(Number(srcB?.inner_art?.pity) || 0)),
          totalPulls: Math.max(0, Math.floor(Number(srcB?.inner_art?.totalPulls) || 0)),
          wishlist: Array.isArray(srcB?.inner_art?.wishlist)
            ? srcB.inner_art.wishlist.slice(0, 3)
            : gachaDefault.banners.inner_art.wishlist,
        },
        relic: {
          ...gachaDefault.banners.relic,
          ...(srcB?.relic ?? {}),
          pity: Math.max(0, Math.floor(Number(srcB?.relic?.pity) || 0)),
          totalPulls: Math.max(0, Math.floor(Number(srcB?.relic?.totalPulls) || 0)),
          wishlist: [],
          focusGemKind: srcB?.relic?.focusGemKind ?? gachaDefault.banners.relic.focusGemKind,
        },
      },
      history: Array.isArray(src.gacha.history) ? src.gacha.history.slice(0, 50) : [],
    };
  })();

  const baseJade =
    typeof src.jadeCurrency === 'number' && Number.isFinite(src.jadeCurrency) && src.jadeCurrency >= 0
      ? Math.floor(src.jadeCurrency)
      : 0;
  const baseHeroSeals =
    typeof src.heroSeals === 'number' && Number.isFinite(src.heroSeals) && src.heroSeals >= 0
      ? Math.floor(src.heroSeals)
      : 0;
  const baseInnerArtScrolls =
    typeof src.innerArtScrolls === 'number' && Number.isFinite(src.innerArtScrolls) && src.innerArtScrolls >= 0
      ? Math.floor(src.innerArtScrolls)
      : 0;
  const baseRelicKeys =
    typeof src.relicKeys === 'number' && Number.isFinite(src.relicKeys) && src.relicKeys >= 0
      ? Math.floor(src.relicKeys)
      : 0;

  const sectDefault = createDefaultSectState(today, weekKey);
  const sect = (() => {
    if (!src.sect || typeof src.sect !== 'object') return sectDefault;
    return {
      ...sectDefault,
      ...src.sect,
      tech: {
        ...sectDefault.tech,
        ...(src.sect.tech ?? {}),
      },
      members: Array.isArray(src.sect.members) ? src.sect.members : [],
      boss: src.sect.boss && typeof src.sect.boss === 'object' ? { ...sectDefault.boss, ...src.sect.boss } : sectDefault.boss,
      weeklyShopClaims:
        src.sect.weeklyShopKey === weekKey && src.sect.weeklyShopClaims && typeof src.sect.weeklyShopClaims === 'object'
          ? { ...src.sect.weeklyShopClaims }
          : {},
    };
  })();

  const seasonalDefault = createDefaultSeasonalEventState(today);
  const seasonalEvent = (() => {
    if (!src.seasonalEvent || typeof src.seasonalEvent !== 'object') return seasonalDefault;
    if (src.seasonalEvent.cycleKey !== seasonalDefault.cycleKey) return seasonalDefault;
    return {
      ...seasonalDefault,
      ...src.seasonalEvent,
      missionProgress:
        src.seasonalEvent.missionProgress && typeof src.seasonalEvent.missionProgress === 'object'
          ? { ...src.seasonalEvent.missionProgress }
          : {},
      claimedMissionIds: Array.isArray(src.seasonalEvent.claimedMissionIds) ? [...src.seasonalEvent.claimedMissionIds] : [],
      clearedStageIds: Array.isArray(src.seasonalEvent.clearedStageIds) ? [...src.seasonalEvent.clearedStageIds] : [],
      shopClaims:
        src.seasonalEvent.shopClaims && typeof src.seasonalEvent.shopClaims === 'object'
          ? { ...src.seasonalEvent.shopClaims }
          : {},
    };
  })();

  const migrated: GameState = {
    ...defaults,
    ...src,
    version: 18,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    equippedSkins: src.equippedSkins && typeof src.equippedSkins === 'object' ? { ...src.equippedSkins } : {},
    arenaCoins:
      typeof src.arenaCoins === 'number' && Number.isFinite(src.arenaCoins) && src.arenaCoins >= 0
        ? Math.floor(src.arenaCoins)
        : 0,
    arena,
    raids,
    goldExchange,
    weeklyQuests,
    dailyActivityPoints: Math.min(100, dailyActivityPoints),
    claimedDailyMilestones,
    weeklyActivityPoints: Math.min(100, weeklyActivityPoints),
    claimedWeeklyMilestones,
    savedAt: typeof src.savedAt === 'number' ? src.savedAt : typeof src.lastSavedAt === 'number' ? src.lastSavedAt : Date.now(),
    lastSavedAt: typeof src.lastSavedAt === 'number' ? src.lastSavedAt : Date.now(),
    workshopName: typeof src.workshopName === 'string' && src.workshopName.trim() ? src.workshopName : defaults.workshopName,
    activeTitleId: typeof src.activeTitleId === 'string' ? src.activeTitleId : null,
    gold: typeof src.gold === 'number' && Number.isFinite(src.gold) ? src.gold : defaults.gold,
    jadeCurrency: baseJade + (grantV36Starter ? V36_STARTER_PACK.jadeCurrency : 0),
    heroSeals: baseHeroSeals + (grantV36Starter ? V36_STARTER_PACK.heroSeals : 0),
    innerArtScrolls: baseInnerArtScrolls + (grantV36Starter ? V36_STARTER_PACK.innerArtScrolls : 0),
    relicKeys: baseRelicKeys + (grantV36Starter ? V36_STARTER_PACK.relicKeys : 0),
    starDust:
      typeof src.starDust === 'number' && Number.isFinite(src.starDust) && src.starDust >= 0
        ? Math.floor(src.starDust)
        : 0,
    artifactCores:
      typeof src.artifactCores === 'number' && Number.isFinite(src.artifactCores) && src.artifactCores >= 0
        ? Math.floor(src.artifactCores)
        : 0,
    sectCoins:
      typeof src.sectCoins === 'number' && Number.isFinite(src.sectCoins) && src.sectCoins >= 0
        ? Math.floor(src.sectCoins)
        : 0,
    eventCoins:
      typeof src.eventCoins === 'number' && Number.isFinite(src.eventCoins) && src.eventCoins >= 0
        ? Math.floor(src.eventCoins)
        : 0,
    starterV36Claimed: true,
    gacha,
    sect,
    seasonalEvent,
    vipPoints:
      typeof src.vipPoints === 'number' && Number.isFinite(src.vipPoints) && src.vipPoints >= 0
        ? Math.floor(src.vipPoints)
        : 0,
    monthlyPassDaysLeft:
      typeof src.monthlyPassDaysLeft === 'number' && Number.isFinite(src.monthlyPassDaysLeft)
        ? Math.max(0, Math.floor(src.monthlyPassDaysLeft))
        : 0,
    monthlyPassLastClaimDate:
      typeof src.monthlyPassLastClaimDate === 'string' ? src.monthlyPassLastClaimDate : null,
    dailyTopUpClaims:
      src.dailyTopUpClaims &&
      typeof src.dailyTopUpClaims.dateKey === 'string' &&
      Array.isArray(src.dailyTopUpClaims.purchasedProductIds)
        ? src.dailyTopUpClaims
        : { dateKey: today, purchasedProductIds: [] },
    firstTimeTopUpIds: Array.isArray(src.firstTimeTopUpIds) ? src.firstTimeTopUpIds : [],
    dailyJadeShopClaims:
      src.dailyJadeShopClaims &&
      typeof src.dailyJadeShopClaims.dateKey === 'string' &&
      src.dailyJadeShopClaims.counts &&
      typeof src.dailyJadeShopClaims.counts === 'object'
        ? src.dailyJadeShopClaims
        : { dateKey: today, counts: {} },
    topUpHistory: Array.isArray(src.topUpHistory) ? src.topUpHistory : [],
    reputation: typeof src.reputation === 'number' && Number.isFinite(src.reputation) ? src.reputation : defaults.reputation,
    day: typeof src.day === 'number' && src.day >= 1 ? src.day : defaults.day,
    salesToday: typeof src.salesToday === 'number' ? src.salesToday : 0,
    materials: { ...defaults.materials, ...(src.materials ?? {}) },
    consumables: {
      stabilizer: typeof src.consumables?.stabilizer === 'number' ? src.consumables.stabilizer : defaults.consumables.stabilizer,
      reforgeCrystal:
        typeof src.consumables?.reforgeCrystal === 'number'
          ? src.consumables.reforgeCrystal
          : defaults.consumables.reforgeCrystal,
      starSeal: typeof src.consumables?.starSeal === 'number' ? src.consumables.starSeal : defaults.consumables.starSeal,
    },
    inventory,
    mastery: (() => {
      const out: Record<string, number> = {};
      Object.entries(src.mastery ?? {}).forEach(([bpId, cnt]) => {
        if (typeof cnt !== 'number' || !Number.isFinite(cnt)) return;
        const targetId = LEGACY_BLUEPRINT_REMAP[bpId] ?? bpId;
        out[targetId] = (out[targetId] ?? 0) + cnt;
      });
      return out;
    })(),
    clearedDungeons: { ...(src.clearedDungeons ?? {}) },
    dungeonClears: (() => {
      const out: Record<string, Partial<Record<DungeonDifficulty, number>>> = {};
      if (src.dungeonClears && typeof src.dungeonClears === 'object') {
        Object.entries(src.dungeonClears).forEach(([did, rec]) => {
          if (rec && typeof rec === 'object') {
            out[did] = { ...rec };
          }
        });
      }
      // Retroactively carry legacy clearedDungeons counts into Normal difficulty clears
      Object.entries(src.clearedDungeons ?? {}).forEach(([did, cnt]) => {
        if (typeof cnt === 'number' && cnt > 0) {
          out[did] = { ...(out[did] ?? {}), normal: Math.max(out[did]?.normal ?? 0, Math.floor(cnt)) };
        }
      });
      return out;
    })(),
    selectedDungeonDifficulty:
      src.selectedDungeonDifficulty === 'hard' ||
      src.selectedDungeonDifficulty === 'nightmare' ||
      src.selectedDungeonDifficulty === 'hell'
        ? src.selectedDungeonDifficulty
        : 'normal',
    lastAbyssSweepDate: typeof src.lastAbyssSweepDate === 'string' ? src.lastAbyssSweepDate : null,
    claimedAbyssMilestones: Array.isArray(src.claimedAbyssMilestones)
      ? src.claimedAbyssMilestones.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [],
    heroLoadouts,
    squads,
    squadPresets,
    expeditions: Array.isArray(src.expeditions)
      ? src.expeditions.map((exp) => ({
          ...exp,
          rewardGems: Array.isArray(exp.rewardGems)
            ? exp.rewardGems.map((g) => sanitizeGem(g)).filter((g): g is SpiritGem => g !== null)
            : exp.rewardGems,
        }))
      : [],
    upgrades: { ...defaults.upgrades, ...(src.upgrades ?? {}) },
    audio: { ...defaults.audio, ...(src.audio ?? {}) },
    dailyMissions,
    loginStreak: { ...defaults.loginStreak, ...(src.loginStreak ?? {}) },
    forgePass: { ...defaults.forgePass, ...(src.forgePass ?? {}) },
    achievements: {
      unlockedIds: Array.isArray(src.achievements?.unlockedIds) ? src.achievements.unlockedIds : [],
      claimedIds: Array.isArray(src.achievements?.claimedIds) ? src.achievements.claimedIds : [],
    },
    abyssTower: {
      ...defaults.abyssTower,
      ...(src.abyssTower ?? {}),
      lastRunLog: Array.isArray(src.abyssTower?.lastRunLog) ? src.abyssTower.lastRunLog : [],
    },
    worldBoss: (() => {
      const fb = createInitialWorldBoss(src.worldBoss?.cycleId ?? 1);
      if (!src.worldBoss || typeof src.worldBoss.maxHp !== 'number') return defaults.worldBoss;
      const bestDamage = Math.max(
        typeof src.worldBoss.bestDamage === 'number' ? src.worldBoss.bestDamage : 0,
        typeof src.worldBoss.playerDamage === 'number' ? src.worldBoss.playerDamage : 0,
      );
      const barHp =
        typeof src.worldBoss.barHp === 'number' && src.worldBoss.barHp >= 10_000
          ? src.worldBoss.barHp
          : fb.barHp;
      return {
        ...fb,
        ...src.worldBoss,
        barHp,
        currentHp: Math.max(1, src.worldBoss.currentHp ?? barHp),
        bestDamage,
        playerDamage: bestDamage,
        claimedMilestones: Array.isArray(src.worldBoss.claimedMilestones) ? src.worldBoss.claimedMilestones : [],
        maxEnragePhase: typeof src.worldBoss.maxEnragePhase === 'number' ? src.worldBoss.maxEnragePhase : 0,
        barsBroken: typeof src.worldBoss.barsBroken === 'number' ? src.worldBoss.barsBroken : 0,
      };
    })(),
    auction: {
      listings: Array.isArray(src.auction?.listings)
        ? src.auction.listings.map((l) => ({
            ...l,
            assetKind: l.assetKind ?? 'equipment',
            title: l.title ?? l.item?.name ?? 'Item Lelang',
            icon: toWebpPath(l.item?.icon ?? l.icon ?? '/assets/weapons/wpn_shieldblade_t1.webp'),
            item: l.item ? sanitizeItem(l.item) : undefined,
            gem: l.gem ? (sanitizeGem(l.gem) ?? undefined) : undefined,
            rarity: l.rarity ?? l.item?.rarity ?? 'rare',
            sold: typeof l.sold === 'boolean' ? l.sold : l.settled ? true : undefined,
          }))
        : [],
      marketListings: Array.isArray(src.auction?.marketListings)
        ? src.auction.marketListings.map((m) => ({
            ...m,
            icon: toWebpPath(typeof m.icon === 'string' ? m.icon : '/assets/weapons/wpn_shieldblade_t1.webp'),
            item: m.item ? sanitizeItem(m.item) : undefined,
            gem: m.gem ? (sanitizeGem(m.gem) ?? undefined) : undefined,
          }))
        : [],
      marketNextRefreshAt:
        typeof src.auction?.marketNextRefreshAt === 'number'
          ? src.auction.marketNextRefreshAt
          : Date.now() + 3 * 60 * 1000,
      history: Array.isArray(src.auction?.history) ? src.auction.history : [],
    },
    blackMarket:
      src.blackMarket && Array.isArray(src.blackMarket.offers) && src.blackMarket.offers.length > 0
        ? {
            ...src.blackMarket,
            offers: src.blackMarket.offers.map((o) => ({
              ...o,
              icon: toWebpPath(typeof o.icon === 'string' ? o.icon : '/assets/icons/items/item_stabilizer.webp'),
            })),
          }
        : { nextRestockAt: Date.now() + 3 * 60 * 1000, offers: generateBlackMarketOffers(src.day ?? 1) },
    uiPrefs: {
      showTicker: typeof src.uiPrefs?.showTicker === 'boolean' ? src.uiPrefs.showTicker : true,
    },
    potions: {
      ...defaults.potions,
      ...(src.potions ?? {}),
    },
    activeBuffs: { ...(src.activeBuffs ?? {}) },
    gems: Array.isArray(src.gems)
      ? src.gems.map((g) => sanitizeGem(g)).filter((g): g is SpiritGem => g !== null)
      : defaults.gems,
    heroAwakening: (() => {
      const base = createDefaultAwakening();
      const merged = { ...base, ...(src.heroAwakening ?? {}) };
      Object.keys(merged).forEach((hid) => {
        const entry = merged[hid];
        if (!entry) return;
        merged[hid] = {
          stars: Math.max(0, Math.min(MAX_HERO_STARS, Math.floor(Number(entry.stars) || 0))),
          shards: Math.max(0, Math.floor(Number(entry.shards) || 0)),
        };
      });
      return merged;
    })(),
    heroSkillLevels: (() => {
      const base = createDefaultHeroSkillLevels();
      const incoming = src.heroSkillLevels ?? {};
      Object.entries(incoming).forEach(([hid, arr]) => {
        if (Array.isArray(arr) && arr.length === 3) {
          base[hid] = [
            Math.max(1, Math.min(10, Math.floor(Number(arr[0]) || 1))),
            Math.max(1, Math.min(10, Math.floor(Number(arr[1]) || 1))),
            Math.max(1, Math.min(10, Math.floor(Number(arr[2]) || 1))),
          ];
        }
      });
      return base;
    })(),
    skillBooks:
      typeof src.skillBooks === 'number' && Number.isFinite(src.skillBooks) && src.skillBooks >= 0
        ? Math.floor(src.skillBooks)
        : 0,
    abyssCoins:
      typeof src.abyssCoins === 'number' && Number.isFinite(src.abyssCoins) && src.abyssCoins >= 0
        ? Math.floor(src.abyssCoins)
        : 0,
    bossMedals:
      typeof src.bossMedals === 'number' && Number.isFinite(src.bossMedals) && src.bossMedals >= 0
        ? Math.floor(src.bossMedals)
        : 0,
    transferScrolls:
      typeof src.transferScrolls === 'number' && Number.isFinite(src.transferScrolls) && src.transferScrolls >= 0
        ? Math.floor(src.transferScrolls)
        : 2,
    sectOrders: Array.isArray(src.sectOrders) && src.sectOrders.length > 0 ? src.sectOrders : [],
    dailyKioskClaims:
      src.dailyKioskDate === today && src.dailyKioskClaims && typeof src.dailyKioskClaims === 'object'
        ? { ...src.dailyKioskClaims }
        : {},
    dailyKioskDate: typeof src.dailyKioskDate === 'string' && src.dailyKioskDate === today ? src.dailyKioskDate : today,
    exchangeShopClaims:
      src.dailyKioskDate === today && src.exchangeShopClaims && typeof src.exchangeShopClaims === 'object'
        ? { ...src.exchangeShopClaims }
        : {},
    codex:
      src.codex && typeof src.codex === 'object'
        ? {
            discoveredBlueprints: (() => {
              const out: Record<string, 1 | 2> = {};
              Object.entries(src.codex.discoveredBlueprints ?? {}).forEach(([bpId, stage]) => {
                const targetId = LEGACY_BLUEPRINT_REMAP[bpId] ?? bpId;
                const sVal: 1 | 2 = stage >= 2 ? 2 : 1;
                out[targetId] = out[targetId] === 2 || sVal === 2 ? 2 : 1;
              });
              return out;
            })(),
            claimedEntryIds: Array.from(
              new Set(
                (Array.isArray(src.codex.claimedEntryIds) ? src.codex.claimedEntryIds : []).map((cid) => {
                  const m = /^bp_(vp_[a-z_]+)_(1|2)$/.exec(cid);
                  if (m && LEGACY_BLUEPRINT_REMAP[m[1]]) return `bp_${LEGACY_BLUEPRINT_REMAP[m[1]]}_${m[2]}`;
                  return cid;
                }),
              ),
            ),
          }
        : createDefaultCodexState(),
    heroMeridians: (() => {
      const base = createDefaultHeroMeridians();
      if (src.heroMeridians && typeof src.heroMeridians === 'object') {
        Object.entries(src.heroMeridians).forEach(([hid, lv]) => {
          if (typeof lv === 'number' && Number.isFinite(lv)) {
            base[hid] = Math.max(0, Math.min(30, Math.floor(lv)));
          }
        });
      }
      return base;
    })(),
    permanentPills: {
      ...createDefaultPermanentPills(),
      ...(src.permanentPills ?? {}),
    },
    heroPillsConsumed: (() => {
      const base = createDefaultHeroPillsConsumed();
      if (src.heroPillsConsumed && typeof src.heroPillsConsumed === 'object') {
        Object.entries(src.heroPillsConsumed).forEach(([hid, rec]) => {
          if (rec && typeof rec === 'object') {
            base[hid] = {
              blade_pill: Math.max(0, Math.min(30, Math.floor(Number(rec.blade_pill) || 0))),
              dragon_blood_pill: Math.max(0, Math.min(30, Math.floor(Number(rec.dragon_blood_pill) || 0))),
              jade_armor_pill: Math.max(0, Math.min(30, Math.floor(Number(rec.jade_armor_pill) || 0))),
            };
          }
        });
      }
      return base;
    })(),
    innerArts: (() => {
      if (!Array.isArray(src.innerArts)) {
        return createStarterInnerArts();
      }
      const seenHero = new Set<string>();
      const clean: InnerArtInstance[] = [];
      for (const rawArt of src.innerArts) {
        const art = sanitizeInnerArt(rawArt);
        if (!art) continue;
        if (art.equippedHeroId) {
          if (seenHero.has(art.equippedHeroId)) {
            art.equippedHeroId = null;
          } else {
            seenHero.add(art.equippedHeroId);
          }
        }
        clean.push(art);
      }
      return clean;
    })(),
    innerArtDust:
      typeof src.innerArtDust === 'number' && Number.isFinite(src.innerArtDust) && src.innerArtDust >= 0
        ? Math.floor(src.innerArtDust)
        : 120,
    artifacts: (() => {
      const def = createDefaultArtifactsState();
      if (!src.artifacts || typeof src.artifacts !== 'object') return def;
      return {
        levels: { ...def.levels, ...(src.artifacts.levels ?? {}) },
        equippedBySquad: { ...def.equippedBySquad, ...(src.artifacts.equippedBySquad ?? {}) },
      };
    })(),
    lastBattleReport: src.lastBattleReport ?? null,
    relicChest: {
      ...defaults.relicChest,
      ...(src.relicChest ?? {}),
    },
    inbox: Array.isArray(src.inbox) ? src.inbox : [createWelcomeMail()],
    redeemedCodes: Array.isArray(src.redeemedCodes) ? src.redeemedCodes : [],
    automation: {
      ...createDefaultAutomation(),
      ...(src.automation ?? {}),
      autoPotionElixirs: {
        ...createDefaultAutomation().autoPotionElixirs,
        ...(src.automation?.autoPotionElixirs ?? {}),
      },
    },
    raidSession: {
      ...defaults.raidSession,
      ...(src.raidSession ?? {}),
    },
    stats: {
      ...defaults.stats,
      ...(src.stats ?? {}),
    },
    customers: normalizedCustomers,
  };

  // Deduplicate active customer names & portraits if a legacy save had duplicates
  if (migrated.customers.length > 0) {
    const seenNames = new Set<string>();
    const seenPortraits = new Set<string>();
    const out: typeof migrated.customers = [];
    for (const c of migrated.customers) {
      const dupName = seenNames.has(c.name);
      const dupPortrait = seenPortraits.has(c.portrait) && seenPortraits.size < 4;
      if (dupName || dupPortrait) {
        const fresh = generateCustomer(migrated, out);
        seenNames.add(fresh.name);
        seenPortraits.add(fresh.portrait);
        out.push(fresh);
      } else {
        seenNames.add(c.name);
        seenPortraits.add(c.portrait);
        out.push(c);
      }
    }
    migrated.customers = out;
  }

  // Generate Sect Orders scaled to the player's ACTUAL migrated progression (not fresh defaults)
  if (migrated.sectOrders.length === 0) {
    migrated.sectOrders = generateSectOrders(migrated, 3);
  }

  // v14 -> v15 One-time automatic migration compensation mail (+150 Reforge Essence + 5 Transfer Scrolls)
  if (migratingToV15 && !migrated.inbox.some((m) => m.id === 'mail_migration_v15')) {
    migrated.inbox = [createMigrationV15Mail(), ...migrated.inbox];
  }

  // v15 -> v16 Shard Compression & Fair 1x Compensation Mail for legacy flooded shards
  if (migratingToV16) {
    let totalCompressedExcess = 0;
    const nextAwk = { ...migrated.heroAwakening };
    Object.entries(nextAwk).forEach(([hid, entry]) => {
      if (!entry) return;
      if (entry.shards > 30) {
        const compressed = Math.max(30, Math.min(350, Math.ceil(entry.shards / 120)));
        if (compressed < entry.shards) {
          totalCompressedExcess += entry.shards - compressed;
          nextAwk[hid] = { ...entry, shards: compressed };
        }
      }
    });
    migrated.heroAwakening = nextAwk;

    if (totalCompressedExcess > 0 && !migrated.inbox.some((m) => m.id === 'mail_migration_v16')) {
      const rewardTickets = Math.min(150, Math.max(5, Math.floor(totalCompressedExcess / 150)));
      const rewardSkillBooks = Math.min(100, Math.max(5, Math.floor(totalCompressedExcess / 250)));
      const rewardAbyssCoins = Math.min(1500, Math.max(50, Math.floor(totalCompressedExcess / 18)));
      migrated.inbox = [
        createMigrationV16Mail(rewardTickets, rewardSkillBooks, rewardAbyssCoins, totalCompressedExcess),
        ...migrated.inbox,
      ];
    }
  }

  // Retroactive Codex scan: immediately discovers all blueprints in legacy inventory & mastery
  migrated.codex = scanCodexRetroactive(migrated);

  return migrated;
}

/** Computes idle offline reward including Patron VIP offlineGoldBonusPct (+10%..+45%) */
export function computeOfflineReward(state: GameState, elapsedSec: number): OfflineReward | null {
  if (elapsedSec < 60) return null;
  const cappedSec = Math.min(elapsedSec, 8 * 3600);
  const mins = cappedSec / 60;
  const appLv = state.upgrades.apprentice;
  const vipOfflineMult = 1 + getVipTierInfo(state.vipPoints).offlineGoldBonusPct / 100;
  const gold = Math.round(mins * (4 + appLv * 3.5) * vipOfflineMult);
  const iron = Math.max(1, Math.round(mins * (0.35 + appLv * 0.2)));
  const stone = Math.floor(mins / (appLv >= 3 ? 6 : 10));
  const mats: OfflineReward['materials'] = { iron_ore: iron };
  if (stone > 0) mats.enhance_stone = stone;
  return { secondsAway: cappedSec, gold, materials: mats };
}

export function loadAndMigrateFromStorage(): {
  state: GameState;
  offlineReward: OfflineReward | null;
  migratedFromV1: boolean;
} {
  try {
    const rawStr = localStorage.getItem(SAVE_KEY);
    if (!rawStr) {
      return { state: createInitialState(), offlineReward: null, migratedFromV1: false };
    }
    const parsed = JSON.parse(rawStr) as Record<string, unknown>;
    const oldSchema = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
    const migratedFromV1 = oldSchema < CURRENT_SCHEMA_VERSION;
    if (migratedFromV1) {
      try {
        const backupKey =
          oldSchema <= 1
            ? SAVE_BACKUP_KEY
            : oldSchema === 2
              ? SAVE_V2_BACKUP_KEY
              : oldSchema === 3
                ? SAVE_V3_BACKUP_KEY
                : oldSchema === 4
                  ? SAVE_V4_BACKUP_KEY
                  : oldSchema === 5
                  ? SAVE_V5_BACKUP_KEY
                  : oldSchema === 6
                    ? SAVE_V6_BACKUP_KEY
                    : oldSchema === 7
                      ? SAVE_V7_BACKUP_KEY
                      : oldSchema === 8
                        ? SAVE_V8_BACKUP_KEY
                        : oldSchema === 9
                          ? SAVE_V9_BACKUP_KEY
                          : oldSchema === 10
                            ? SAVE_V10_BACKUP_KEY
                            : oldSchema === 11
                              ? SAVE_V11_BACKUP_KEY
                              : oldSchema === 12
                                ? SAVE_V12_BACKUP_KEY
                                : oldSchema === 13
                                  ? SAVE_V13_BACKUP_KEY
                                  : oldSchema === 14
                                    ? SAVE_V14_BACKUP_KEY
                                    : oldSchema === 15
                                      ? SAVE_V15_BACKUP_KEY
                                      : oldSchema === 16
                                        ? SAVE_V16_BACKUP_KEY
                                        : SAVE_V17_BACKUP_KEY;
        localStorage.setItem(backupKey, rawStr);
      } catch {
        // Ignore backup quota issues
      }
    }
    const state = migrateSaveData(parsed);

    const elapsedSec = Math.floor((Date.now() - (state.savedAt || state.lastSavedAt || Date.now())) / 1000);
    const offlineReward = computeOfflineReward(state, elapsedSec);
    return { state, offlineReward, migratedFromV1 };
  } catch {
    return { state: createInitialState(), offlineReward: null, migratedFromV1: false };
  }
}

export function buildSaveEnvelope(state: GameState): {
  app: 'murim-forge';
  schemaVersion: number;
  exportedAt: number;
  checksum: string;
  data: GameState;
} {
  const stamped: GameState = { ...state, schemaVersion: CURRENT_SCHEMA_VERSION, savedAt: Date.now(), lastSavedAt: Date.now() };
  const body = JSON.stringify(stamped);
  return {
    app: 'murim-forge',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: stamped.savedAt,
    checksum: computeChecksum(body),
    data: stamped,
  };
}

export function exportSaveJson(state: GameState): string {
  return JSON.stringify(buildSaveEnvelope(state), null, 2);
}

export function exportSaveCode(state: GameState): string {
  return `MF2:${encodeBase64Utf8(JSON.stringify(buildSaveEnvelope(state)))}`;
}

export function parseAndValidateImport(
  rawInput: string,
): { ok: true; state: GameState; preview: SaveImportPreview } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, error: 'Data save kosong.' };

  let jsonText = trimmed;
  if (trimmed.startsWith('MF2:')) {
    try {
      jsonText = decodeBase64Utf8(trimmed.slice(4));
    } catch {
      return { ok: false, error: 'Kode Save Base64 tidak valid atau rusak.' };
    }
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'Format JSON tidak dapat dibaca.' };
  }

  let rawData: unknown = parsed;
  let checksumValid = true;
  const schemaVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;

  if (parsed.app === 'murim-forge' && parsed.data && typeof parsed.data === 'object') {
    rawData = parsed.data;
    if (typeof parsed.checksum === 'string') {
      checksumValid = computeChecksum(JSON.stringify(parsed.data)) === parsed.checksum;
    }
  } else if (typeof parsed.gold !== 'number') {
    return { ok: false, error: 'File ini bukan data save Murim Forge yang valid.' };
  }

  const migrated = migrateSaveData(rawData);
  const preview: SaveImportPreview = {
    workshopName: migrated.workshopName,
    schemaVersion,
    day: migrated.day,
    gold: migrated.gold,
    reputation: migrated.reputation,
    itemCount: migrated.inventory.length,
    highestFloor: migrated.abyssTower.highestFloor,
    savedAt: migrated.savedAt,
    checksumValid,
  };
  return { ok: true, state: migrated, preview };
}
