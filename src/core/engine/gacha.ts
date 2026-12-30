import gachaBannersData from '../../data/gachaBanners.json';
import type {
  GachaBannerDef,
  GachaBannerId,
  GachaBannerProgress,
  GachaBatchResult,
  GachaHistoryEntry,
  GachaPullCount,
  GachaPullItemResult,
  GachaState,
  GameState,
  GemKind,
  InnerArtInstance,
  SpiritGem,
  StarDustShopItemDef,
} from '../types';
import { HEROES, HERO_MAP, ITEM_ICONS, ROLE_MAP, uid } from './constants';
import { createSeededRng } from './battleSim';
import { GEM_KINDS, GEM_META, createGem } from './enhance';
import { INNER_ARTS, INNER_ART_MAP, createInnerArtInstance } from './innerArts';

interface GachaBannersJsonShape {
  jadeCostPerPull: number;
  historyLimit: number;
  banners: GachaBannerDef[];
  starDustShop: StarDustShopItemDef[];
}

const GACHA_CFG = gachaBannersData as GachaBannersJsonShape;

export const GACHA_JADE_COST_PER_PULL = GACHA_CFG.jadeCostPerPull;
/** Discounted Jade cost per pull when pulling WITHOUT Wishlist / Focus Color Rate-Up (135 vs 160 Giok, ~15% cheaper!) */
export const GACHA_NO_RATEUP_JADE_COST = 135;
export const GACHA_HISTORY_LIMIT = GACHA_CFG.historyLimit;
export const GACHA_BANNERS: GachaBannerDef[] = GACHA_CFG.banners;
export const GACHA_BANNER_MAP: Record<GachaBannerId, GachaBannerDef> = Object.fromEntries(
  GACHA_BANNERS.map((b) => [b.id, b]),
) as Record<GachaBannerId, GachaBannerDef>;

export const STAR_DUST_SHOP_ITEMS: StarDustShopItemDef[] = GACHA_CFG.starDustShop;
export const STAR_DUST_SHOP_MAP: Record<string, StarDustShopItemDef> = Object.fromEntries(
  STAR_DUST_SHOP_ITEMS.map((item) => [item.id, item]),
);

/** One-time idempotent v3.6 Starter / Migration Pack so players can test 10× pulls on all 3 banners immediately */
export const V36_STARTER_PACK = {
  jadeCurrency: 1600,
  heroSeals: 10,
  innerArtScrolls: 10,
  relicKeys: 10,
} as const;

export const SSR_HEROES = HEROES.filter((h) => h.rarityTier === 'SSR');
export const SR_HEROES = HEROES.filter((h) => h.rarityTier !== 'SSR');

export function createDefaultGachaState(): GachaState {
  return {
    skipAnimation: false,
    banners: {
      hero: { pity: 0, totalPulls: 0, wishlist: ['kael', 'vex', 'aurelia'] },
      inner_art: { pity: 0, totalPulls: 0, wishlist: ['ia_tank_aegis', 'ia_ass_execute', 'ia_brk_shatter'] },
      relic: { pity: 0, totalPulls: 0, wishlist: [], focusGemKind: 'ruby' },
    },
    history: [],
  };
}

/**
 * Computes effective top-tier (SSR / T5) drop rate (%) for the NEXT pull given current pity (0-indexed).
 * - Banner 1 (Hero): Base 2.0%, Soft Pity starts at pull 45 (+6%/pull), Hard Pity = 100% at pull 60.
 * - Banner 2 (Kitab Seni Dalam): Base 2.5%, Soft Pity starts at pull 38 (+7.5%/pull), Hard Pity = 100% at pull 50.
 * - Banner 3 (Relik Roh & Pusaka): Base 2.5%, Soft Pity starts at pull 38 (+7.5%/pull), Hard Pity = 100% at pull 50.
 */
export function getEffectiveSsrRatePct(bannerId: GachaBannerId, currentPity: number): number {
  const def = GACHA_BANNER_MAP[bannerId];
  const nextPullNum = Math.max(0, Math.floor(currentPity)) + 1;
  if (nextPullNum >= def.hardPityAt) return 100;
  if (nextPullNum >= def.softPityAt) {
    const steps = nextPullNum - def.softPityAt + 1;
    return Math.min(100, Math.round((def.baseSsrRatePct + steps * def.softPityStepPct) * 100) / 100);
  }
  return def.baseSsrRatePct;
}

export function getGachaBannerTicketBalance(state: GameState, bannerId: GachaBannerId): number {
  const def = GACHA_BANNER_MAP[bannerId];
  return Math.max(0, Math.floor(state[def.ticketKey] ?? 0));
}

/** Returns true if Wishlist (Banner 1/2) or Focus Color (Banner 3) 65% Rate-Up is currently active */
export function isGachaRateUpActivePure(state: GameState, bannerId: GachaBannerId): boolean {
  const gacha = state.gacha ?? createDefaultGachaState();
  const progress = gacha.banners[bannerId] ?? createDefaultGachaState().banners[bannerId];
  if (bannerId === 'relic') {
    return (progress.focusGemKind ?? 'ruby') !== 'all';
  }
  return (progress.wishlist?.length ?? 0) > 0;
}

export function getGachaPullCostPure(
  state: GameState,
  bannerId: GachaBannerId,
  count: GachaPullCount,
): {
  banner: GachaBannerDef;
  rateUpActive: boolean;
  jadePerPull: number;
  ticketsHave: number;
  jadeHave: number;
  ticketsToUse: number;
  jadeToUse: number;
  savedJade: number;
  affordable: boolean;
} {
  const banner = GACHA_BANNER_MAP[bannerId];
  const rateUpActive = isGachaRateUpActivePure(state, bannerId);
  const jadePerPull = rateUpActive ? banner.jadeCostPerPull : GACHA_NO_RATEUP_JADE_COST;
  const ticketsHave = getGachaBannerTicketBalance(state, bannerId);
  const jadeHave = Math.max(0, Math.floor(state.jadeCurrency ?? 0));
  const ticketsToUse = Math.min(ticketsHave, count);
  const remainingPulls = count - ticketsToUse;
  const jadeToUse = remainingPulls * jadePerPull;
  const savedJade = remainingPulls * Math.max(0, banner.jadeCostPerPull - jadePerPull);
  const affordable = jadeHave >= jadeToUse;
  return {
    banner,
    rateUpActive,
    jadePerPull,
    ticketsHave,
    jadeHave,
    ticketsToUse,
    jadeToUse,
    savedJade,
    affordable,
  };
}

export function toggleGachaSkipPure(state: GameState): GameState {
  const gacha = state.gacha ?? createDefaultGachaState();
  return {
    ...state,
    gacha: {
      ...gacha,
      skipAnimation: !gacha.skipAnimation,
    },
  };
}

export function setGachaWishlistPure(
  state: GameState,
  bannerId: 'hero' | 'inner_art',
  ids: string[],
): { ok: false; error: string } | { ok: true; state: GameState; wishlist: string[] } {
  const def = GACHA_BANNER_MAP[bannerId];
  const unique = Array.from(new Set(ids)).filter((id) =>
    bannerId === 'hero' ? Boolean(HERO_MAP[id]) : Boolean(INNER_ART_MAP[id]),
  );
  if (unique.length > def.wishlistMax) {
    return { ok: false, error: `Maksimal ${def.wishlistMax} pilihan Wishlist untuk ${def.name}.` };
  }
  const gacha = state.gacha ?? createDefaultGachaState();
  const prevBanner = gacha.banners[bannerId] ?? createDefaultGachaState().banners[bannerId];
  return {
    ok: true,
    wishlist: unique,
    state: {
      ...state,
      gacha: {
        ...gacha,
        banners: {
          ...gacha.banners,
          [bannerId]: {
            ...prevBanner,
            wishlist: unique,
          },
        },
      },
    },
  };
}

export function setRelicFocusGemPure(
  state: GameState,
  kind: GemKind | 'all',
): { ok: false; error: string } | { ok: true; state: GameState; focusGemKind: GemKind | 'all' } {
  if (kind !== 'all' && !GEM_KINDS.includes(kind)) {
    return { ok: false, error: 'Jenis Batu Roh tidak valid.' };
  }
  const gacha = state.gacha ?? createDefaultGachaState();
  const prevBanner = gacha.banners.relic ?? createDefaultGachaState().banners.relic;
  return {
    ok: true,
    focusGemKind: kind,
    state: {
      ...state,
      gacha: {
        ...gacha,
        banners: {
          ...gacha.banners,
          relic: {
            ...prevBanner,
            focusGemKind: kind,
          },
        },
      },
    },
  };
}

function pickFrom<T>(list: T[], rng: () => number): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

/**
 * Pure atomic 1× / 10× / 50× / 100× Gacha Pull Engine across all 3 Banners (deterministic seeded RNG).
 * - Uses dedicated Banner Tickets first, seamlessly topping up missing pulls with Giok Abadi (160/pull).
 * - Strictly guards against negative balances.
 * - Enforces Soft Pity, Hard Pity (60 Hero / 50 Kitab T5 / 50 Batu T5), 10× SR/T4+ floor per 10-pull block,
 *   Wishlist / Focus Color Rate-Up (65%), Hero unlock vs duplicate conversion -> Shards + Star Dust,
 *   and 50-entry persistent pull history.
 */
export function pullGachaPure(
  state: GameState,
  bannerId: GachaBannerId,
  count: GachaPullCount,
  seed?: number,
  nowMs = 0,
): { ok: false; error: string } | { ok: true; state: GameState; batch: GachaBatchResult } {
  const cost = getGachaPullCostPure(state, bannerId, count);
  if (!cost.affordable) {
    return {
      ok: false,
      error: `${cost.banner.ticketName} & Giok Abadi tidak cukup (butuh ${cost.ticketsToUse} tiket + ${cost.jadeToUse.toLocaleString('id-ID')} Giok, milik ${cost.jadeHave.toLocaleString('id-ID')} Giok).`,
    };
  }

  const gacha = state.gacha ?? createDefaultGachaState();
  const prevProgress: GachaBannerProgress = gacha.banners[bannerId] ?? createDefaultGachaState().banners[bannerId];
  const baseSeed =
    seed !== undefined
      ? seed >>> 0
      : (((prevProgress.totalPulls + 1) * 2654435761) ^
          ((state.jadeCurrency ?? 0) * 31) ^
          (bannerId === 'hero' ? 101 : bannerId === 'inner_art' ? 202 : 303)) >>>
        0;
  const rng = createSeededRng(baseSeed);

  let pity = Math.max(0, Math.floor(prevProgress.pity ?? 0));
  let totalPulls = Math.max(0, Math.floor(prevProgress.totalPulls ?? 0));
  const wishlist = prevProgress.wishlist ?? [];
  const focusGemKind: GemKind | 'all' = prevProgress.focusGemKind ?? 'ruby';

  // Mutable copies applied atomically at the end
  const nextAwk = { ...state.heroAwakening };
  const addedInnerArts: InnerArtInstance[] = [];
  const addedGems: SpiritGem[] = [];
  let addedSkillBooks = 0;
  let addedArtifactCores = 0;
  let totalStarDust = 0;

  const results: GachaPullItemResult[] = [];
  const newHistory: GachaHistoryEntry[] = [];
  let gotSrOrHigherInBlock = false;

  const wishlistHeroSsr = wishlist.filter((id) => HERO_MAP[id]?.rarityTier === 'SSR');
  const wishlistHeroSr = wishlist.filter((id) => HERO_MAP[id] && HERO_MAP[id].rarityTier !== 'SSR');
  const wishlistAllHeroes = wishlist.filter((id) => Boolean(HERO_MAP[id]));
  const wishlistBooks = wishlist.filter((id) => Boolean(INNER_ART_MAP[id]));

  for (let i = 0; i < count; i++) {
    if (i % 10 === 0) gotSrOrHigherInBlock = false;
    const ssrRate = getEffectiveSsrRatePct(bannerId, pity);
    const isHardPity = pity + 1 >= cost.banner.hardPityAt;
    const roll = rng() * 100;
    const forceSrFloor = count >= 10 && (i + 1) % 10 === 0 && !gotSrOrHigherInBlock;

    let grade: 'common' | 'sr' | 'ssr';
    if (isHardPity || roll < ssrRate) {
      grade = 'ssr';
    } else if (forceSrFloor || roll < ssrRate + cost.banner.baseSrRatePct) {
      grade = 'sr';
    } else {
      grade = 'common';
    }

    if (grade === 'ssr') {
      pity = 0;
      gotSrOrHigherInBlock = true;
    } else {
      pity += 1;
      if (grade === 'sr') gotSrOrHigherInBlock = true;
    }
    totalPulls += 1;

    const itemUid = uid(`gp_${bannerId}_${i}`);

    if (bannerId === 'hero') {
      if (grade === 'ssr' || grade === 'sr') {
        const rateUpProb = cost.banner.wishlistRateUpPct / 100;
        let heroId: string;
        let isWishlistHit = false;
        if (grade === 'ssr') {
          if (wishlistHeroSsr.length > 0 && rng() < rateUpProb) {
            heroId = pickFrom(wishlistHeroSsr, rng);
            isWishlistHit = true;
          } else {
            heroId = pickFrom(SSR_HEROES, rng).id;
            isWishlistHit = wishlistHeroSsr.includes(heroId);
          }
        } else {
          if (wishlistHeroSr.length > 0 && rng() < rateUpProb) {
            heroId = pickFrom(wishlistHeroSr, rng);
            isWishlistHit = true;
          } else {
            heroId = pickFrom(SR_HEROES, rng).id;
            isWishlistHit = wishlistHeroSr.includes(heroId);
          }
        }

        const hero = HERO_MAP[heroId];
        const curAwk = nextAwk[heroId] ?? { stars: 0, shards: 0 };
        const isNewHero = curAwk.stars === 0;
        const dupShards = grade === 'ssr' ? 30 : 15;
        const dust = isNewHero ? (grade === 'ssr' ? 10 : 5) : grade === 'ssr' ? 25 : 10;

        if (isNewHero) {
          nextAwk[heroId] = { stars: 1, shards: curAwk.shards };
        } else {
          nextAwk[heroId] = { stars: curAwk.stars, shards: curAwk.shards + dupShards };
        }
        totalStarDust += dust;

        const subLabel = isNewHero
          ? `BARU! Terbuka ★1 (${ROLE_MAP[hero.roleId]?.name ?? hero.role}) · +${dust} Dust`
          : `Duplikat → +${dupShards} Pecahan Jiwa & +${dust} Star Dust`;

        results.push({
          id: itemUid,
          bannerId,
          grade,
          badgeLabel: grade === 'ssr' ? 'SSR' : 'SR',
          isWishlistHit,
          isPityHit: isHardPity,
          isNewHero,
          kind: 'hero',
          refId: heroId,
          name: hero.name,
          subLabel,
          icon: hero.portrait,
          qty: isNewHero ? 1 : dupShards,
          starDustGained: dust,
          convertedShards: isNewHero ? 0 : dupShards,
        });

        newHistory.push({
          id: itemUid,
          bannerId,
          at: nowMs,
          grade,
          badgeLabel: grade === 'ssr' ? 'SSR' : 'SR',
          name: hero.name,
          subLabel,
          isWishlistHit,
          isPityHit: isHardPity,
        });
      } else {
        // Common drop: 70% Hero Shards (4-6, 60% weighted to Wishlist), 30% Skill Books (2×) + 2 Star Dust
        const dust = 2;
        totalStarDust += dust;
        if (rng() < 0.72) {
          const hitWishlist = wishlistAllHeroes.length > 0 && rng() < 0.6;
          const heroId = hitWishlist ? pickFrom(wishlistAllHeroes, rng) : pickFrom(HEROES, rng).id;
          const hero = HERO_MAP[heroId];
          const qty = 4 + (Math.floor(rng() * 3) % 3); // 4..6 shards
          const curAwk = nextAwk[heroId] ?? { stars: 0, shards: 0 };
          nextAwk[heroId] = { ...curAwk, shards: curAwk.shards + qty };
          const subLabel = `+${qty} Pecahan Jiwa · +${dust} Star Dust`;

          results.push({
            id: itemUid,
            bannerId,
            grade: 'common',
            badgeLabel: 'SHARD',
            isWishlistHit: hitWishlist,
            kind: 'hero_shard',
            refId: heroId,
            name: `Pecahan ${hero.name}`,
            subLabel,
            icon: hero.portrait,
            qty,
            starDustGained: dust,
          });
          newHistory.push({
            id: itemUid,
            bannerId,
            at: nowMs,
            grade: 'common',
            badgeLabel: 'SHARD',
            name: `Pecahan ${hero.name} ×${qty}`,
            subLabel,
            isWishlistHit: hitWishlist,
          });
        } else {
          const qty = 2;
          addedSkillBooks += qty;
          const subLabel = `+${qty} Kitab Jurus · +${dust} Star Dust`;
          results.push({
            id: itemUid,
            bannerId,
            grade: 'common',
            badgeLabel: 'KITAB',
            kind: 'skill_book',
            refId: 'skill_book',
            name: 'Kitab Jurus Murim',
            subLabel,
            icon: ITEM_ICONS.skill_book,
            qty,
            starDustGained: dust,
          });
          newHistory.push({
            id: itemUid,
            bannerId,
            at: nowMs,
            grade: 'common',
            badgeLabel: 'KITAB',
            name: `Kitab Jurus ×${qty}`,
            subLabel,
          });
        }
      }
    } else if (bannerId === 'inner_art') {
      // Banner 2: 18 Kitab Seni Dalam T3-T5 (common=T3, sr=T4, ssr=T5 Mythic)
      const tier: 3 | 4 | 5 = grade === 'ssr' ? 5 : grade === 'sr' ? 4 : 3;
      const rateUpProb = grade === 'common' ? 0.45 : cost.banner.wishlistRateUpPct / 100;
      let bookId: string;
      let isWishlistHit = false;
      if (wishlistBooks.length > 0 && rng() < rateUpProb) {
        bookId = pickFrom(wishlistBooks, rng);
        isWishlistHit = true;
      } else {
        bookId = pickFrom(INNER_ARTS, rng).id;
        isWishlistHit = wishlistBooks.includes(bookId);
      }

      const def = INNER_ART_MAP[bookId];
      const inst = createInnerArtInstance(bookId, tier, 0, 1, null);
      addedInnerArts.push(inst);
      const dust = tier === 5 ? 25 : tier === 4 ? 10 : 3;
      totalStarDust += dust;
      const badgeLabel = tier === 5 ? 'T5 MYTHIC' : tier === 4 ? 'T4 LEG' : 'T3 EPIC';
      const subLabel = `Role ${ROLE_MAP[def.roleId]?.name ?? def.roleId} · +${dust} Star Dust`;

      results.push({
        id: itemUid,
        bannerId,
        grade,
        badgeLabel,
        isWishlistHit,
        isPityHit: isHardPity,
        kind: 'inner_art',
        refId: bookId,
        name: def.name,
        subLabel,
        icon: def.icon,
        qty: 1,
        tier,
        starDustGained: dust,
      });
      newHistory.push({
        id: itemUid,
        bannerId,
        at: nowMs,
        grade,
        badgeLabel,
        name: `${def.name} (T${tier})`,
        subLabel,
        isWishlistHit,
        isPityHit: isHardPity,
      });
    } else {
      // Banner 3: Relik Roh & Pusaka (6 Spirit Gems T3-T5 + Inti Pusaka)
      const rateUpProb = cost.banner.wishlistRateUpPct / 100;
      const pickGemKind = (): { kind: GemKind; hitFocus: boolean } => {
        if (focusGemKind === 'all') {
          return { kind: pickFrom(GEM_KINDS, rng), hitFocus: false };
        }
        if (rng() < rateUpProb) return { kind: focusGemKind, hitFocus: true };
        const picked = pickFrom(GEM_KINDS, rng);
        return { kind: picked, hitFocus: picked === focusGemKind };
      };

      if (grade === 'ssr' || grade === 'sr') {
        const tier: 4 | 5 = grade === 'ssr' ? 5 : 4;
        const { kind, hitFocus } = pickGemKind();
        const gem = createGem(kind, tier);
        addedGems.push(gem);
        // Bonus Inti Pusaka on T4/T5 pulls too!
        const bonusCores = tier === 5 ? 3 : 1;
        addedArtifactCores += bonusCores;
        const dust = tier === 5 ? 25 : 10;
        totalStarDust += dust;
        const meta = GEM_META[kind];
        const badgeLabel = tier === 5 ? 'BATU T5' : 'BATU T4';
        const subLabel = `${meta.statLabel(tier)} · +${bonusCores} Inti Pusaka · +${dust} Dust`;

        results.push({
          id: itemUid,
          bannerId,
          grade,
          badgeLabel,
          isWishlistHit: hitFocus,
          isPityHit: isHardPity,
          kind: 'gem',
          refId: kind,
          name: `${meta.name} T${tier}`,
          subLabel,
          icon: meta.icon,
          qty: 1,
          tier,
          starDustGained: dust,
        });
        newHistory.push({
          id: itemUid,
          bannerId,
          at: nowMs,
          grade,
          badgeLabel,
          name: `${meta.name} T${tier}`,
          subLabel,
          isWishlistHit: hitFocus,
          isPityHit: isHardPity,
        });
      } else {
        // Common: 70% Spirit Gem T3 (65% focus color), 30% Inti Pusaka (2-3×)
        const dust = 2;
        totalStarDust += dust;
        if (rng() < 0.7) {
          const { kind, hitFocus } = pickGemKind();
          const gem = createGem(kind, 3);
          addedGems.push(gem);
          const meta = GEM_META[kind];
          const subLabel = `${meta.statLabel(3)} · +${dust} Star Dust`;
          results.push({
            id: itemUid,
            bannerId,
            grade: 'common',
            badgeLabel: 'BATU T3',
            isWishlistHit: hitFocus,
            kind: 'gem',
            refId: kind,
            name: `${meta.name} T3`,
            subLabel,
            icon: meta.icon,
            qty: 1,
            tier: 3,
            starDustGained: dust,
          });
          newHistory.push({
            id: itemUid,
            bannerId,
            at: nowMs,
            grade: 'common',
            badgeLabel: 'BATU T3',
            name: `${meta.name} T3`,
            subLabel,
            isWishlistHit: hitFocus,
          });
        } else {
          const qty = 2 + (Math.floor(rng() * 2) % 2); // 2..3 Inti Pusaka
          addedArtifactCores += qty;
          const subLabel = `Untuk buka & upgrade 5 Pusaka Regu · +${dust} Dust`;
          results.push({
            id: itemUid,
            bannerId,
            grade: 'common',
            badgeLabel: 'PUSAKA',
            kind: 'artifact_core',
            refId: 'artifact_core',
            name: `Inti Pusaka ×${qty}`,
            subLabel,
            icon: '/assets/icons/mat_phoenix_ingot.webp',
            qty,
            starDustGained: dust,
          });
          newHistory.push({
            id: itemUid,
            bannerId,
            at: nowMs,
            grade: 'common',
            badgeLabel: 'PUSAKA',
            name: `Inti Pusaka ×${qty}`,
            subLabel,
          });
        }
      }
    }
  }

  const mergedHistory = [...newHistory.reverse(), ...(gacha.history ?? [])].slice(0, GACHA_HISTORY_LIMIT);
  const ticketKey = cost.banner.ticketKey;

  const nextState: GameState = {
    ...state,
    [ticketKey]: Math.max(0, (state[ticketKey] ?? 0) - cost.ticketsToUse),
    jadeCurrency: Math.max(0, (state.jadeCurrency ?? 0) - cost.jadeToUse),
    starDust: (state.starDust ?? 0) + totalStarDust,
    artifactCores: (state.artifactCores ?? 0) + addedArtifactCores,
    skillBooks: (state.skillBooks ?? 0) + addedSkillBooks,
    heroAwakening: nextAwk,
    innerArts: addedInnerArts.length > 0 ? [...addedInnerArts, ...(state.innerArts ?? [])] : (state.innerArts ?? []),
    gems: addedGems.length > 0 ? [...addedGems, ...state.gems] : state.gems,
    gacha: {
      ...gacha,
      banners: {
        ...gacha.banners,
        [bannerId]: {
          ...prevProgress,
          pity,
          totalPulls,
        },
      },
      history: mergedHistory,
    },
  };

  return {
    ok: true,
    state: nextState,
    batch: {
      bannerId,
      count,
      ticketsSpent: cost.ticketsToUse,
      jadeSpent: cost.jadeToUse,
      totalStarDust,
      pityAfter: pity,
      results,
    },
  };
}

export const STAR_DUST_SHOP_INSTANCE_MAX_BATCH = 500;
export const STAR_DUST_SHOP_COUNTER_MAX_BATCH = 99_999;

/**
 * Pure Toko Pity (Star Dust) Exchange — deterministic O(1) single or bulk targeted redemption without RNG!
 */
export function buyStarDustShopPure(
  state: GameState,
  shopItemId: string,
  choiceId?: string,
  count = 1,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      item: StarDustShopItemDef;
      count: number;
      totalCost: number;
      rewardLabel: string;
    } {
  const item = STAR_DUST_SHOP_MAP[shopItemId];
  if (!item) return { ok: false, error: 'Barang Toko Pity tidak ditemukan.' };
  const isInstanceItem = item.kind === 'inner_art_t4' || item.kind === 'inner_art_t5' || item.kind === 'gem_t5';
  const maxBatch = isInstanceItem ? STAR_DUST_SHOP_INSTANCE_MAX_BATCH : STAR_DUST_SHOP_COUNTER_MAX_BATCH;
  const qty = Math.max(1, Math.min(maxBatch, Math.floor(Number.isFinite(count) ? count : 1)));
  const totalCost = item.costStarDust * qty;
  const haveDust = Math.max(0, Math.floor(state.starDust ?? 0));
  if (haveDust < totalCost) {
    return {
      ok: false,
      error: `Star Dust tidak cukup (butuh ${totalCost.toLocaleString('id-ID')}, milik ${haveDust.toLocaleString('id-ID')}).`,
    };
  }

  let nextState: GameState = {
    ...state,
    starDust: haveDust - totalCost,
  };
  let rewardLabel = qty > 1 ? `${qty}× ${item.label}` : item.label;

  switch (item.kind) {
    case 'hero_shard_15': {
      const heroId = choiceId && HERO_MAP[choiceId] ? choiceId : HEROES[0].id;
      const hero = HERO_MAP[heroId];
      const totalShards = item.qty * qty;
      const cur = nextState.heroAwakening[heroId] ?? { stars: 0, shards: 0 };
      nextState = {
        ...nextState,
        heroAwakening: {
          ...nextState.heroAwakening,
          [heroId]: { ...cur, shards: cur.shards + totalShards },
        },
      };
      rewardLabel = `${totalShards.toLocaleString('id-ID')}× Pecahan Jiwa ${hero.name}`;
      break;
    }
    case 'inner_art_t4':
    case 'inner_art_t5': {
      const tier: 4 | 5 = item.kind === 'inner_art_t5' ? 5 : 4;
      const bookId = choiceId && INNER_ART_MAP[choiceId] ? choiceId : INNER_ARTS[0].id;
      const def = INNER_ART_MAP[bookId];
      const added: InnerArtInstance[] = new Array(qty);
      for (let i = 0; i < qty; i++) {
        added[i] = createInnerArtInstance(bookId, tier, 0, 1, null);
      }
      nextState = {
        ...nextState,
        innerArts: [...added, ...(nextState.innerArts ?? [])],
      };
      rewardLabel = qty > 1 ? `${qty}× ${def.name} (T${tier})` : `${def.name} (T${tier})`;
      break;
    }
    case 'gem_t5': {
      const kind: GemKind = choiceId && GEM_KINDS.includes(choiceId as GemKind) ? (choiceId as GemKind) : 'ruby';
      const added: SpiritGem[] = new Array(qty);
      for (let i = 0; i < qty; i++) {
        added[i] = createGem(kind, 5);
      }
      nextState = {
        ...nextState,
        gems: [...added, ...nextState.gems],
      };
      rewardLabel = qty > 1 ? `${qty}× ${GEM_META[kind].name} T5` : `${GEM_META[kind].name} T5`;
      break;
    }
    case 'artifact_core_5': {
      const total = item.qty * qty;
      nextState = { ...nextState, artifactCores: (nextState.artifactCores ?? 0) + total };
      rewardLabel = `${total.toLocaleString('id-ID')}× Inti Pusaka`;
      break;
    }
    case 'hero_seal_1': {
      const total = item.qty * qty;
      nextState = { ...nextState, heroSeals: (nextState.heroSeals ?? 0) + total };
      rewardLabel = `${total.toLocaleString('id-ID')}× Segel Pendekar`;
      break;
    }
    case 'inner_art_scroll_1': {
      const total = item.qty * qty;
      nextState = { ...nextState, innerArtScrolls: (nextState.innerArtScrolls ?? 0) + total };
      rewardLabel = `${total.toLocaleString('id-ID')}× Gulungan Seni Dalam`;
      break;
    }
    case 'relic_key_1': {
      const total = item.qty * qty;
      nextState = { ...nextState, relicKeys: (nextState.relicKeys ?? 0) + total };
      rewardLabel = `${total.toLocaleString('id-ID')}× Kunci Relik`;
      break;
    }
  }

  return { ok: true, state: nextState, item, count: qty, totalCost, rewardLabel };
}
