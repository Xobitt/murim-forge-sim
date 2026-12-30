import type { GachaPullCount, HeroRarityTier, RarityId } from '../types';

/**
 * Single Source of Truth for Global Rarity & Economy Guardrails (v3.6.1):
 * Keeps Equipment, Hero, Kitab Seni Dalam, Spirit Gems, Materials, Supply Chest,
 * Gacha Pavilion, & Shops 100% aligned on 1 unified tier-to-rarity hierarchy.
 *
 *  T1 = Common    (Abu)
 *  T2 = Rare      (Biru)
 *  T3 = Epic / SR (Ungu)
 *  T4 = Legendary / SSR (Emas)
 *  T5 = Mythic / UR (Crimson)
 */
export const UNIFIED_RARITY_TIER_MAP: Record<1 | 2 | 3 | 4 | 5, RarityId> = {
  1: 'common',
  2: 'rare',
  3: 'epic',
  4: 'legendary',
  5: 'mythic',
};

export function getUnifiedTierRarity(tier: number): RarityId {
  const clamped = Math.max(1, Math.min(5, Math.floor(tier))) as 1 | 2 | 3 | 4 | 5;
  return UNIFIED_RARITY_TIER_MAP[clamped];
}

export function getHeroUnifiedRarity(tier?: HeroRarityTier): RarityId {
  return tier === 'SSR' ? 'legendary' : 'epic';
}

export const GACHA_BATCH_COUNTS: readonly GachaPullCount[] = [1, 10, 50, 100] as const;

export const ECONOMY_GUARDRAILS = {
  /** Peti Suplai Bengkel (eks Peti Relik) strictly uses Supply Tickets — NEVER Gold! */
  relicSupplyTicketOnly: true,
  /** Maximum Spirit Gem tier allowed in Peti Suplai Bengkel (T3-T5 live in Paviliun Gacha) */
  relicSupplyMaxGemTier: 2,
  /** Maximum stackable hours for Elixir buffs (enforced in v3.6.1b) */
  maxElixirStackHours: 24,
} as const;
