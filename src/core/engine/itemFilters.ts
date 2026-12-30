import type { CraftedItem, Customer, GemKind, RarityId, SlotId, SpiritGem, WeaponClass } from '../types';
import { GEM_KINDS, getItemPowerScore } from './enhance';
import { scoreItemForHeroPure } from './gearCompare';
import { getItemWeaponClass } from './roleStats';

export type EquipmentStatusFilter = 'all' | 'equipped' | 'free';
export type EquipmentSortBy = 'cp' | 'heroMatch' | 'quality' | 'enhance' | 'stars' | 'rarity' | 'tier' | 'price';

export interface EquipmentFilterState {
  status: EquipmentStatusFilter;
  slot: 'all' | SlotId;
  weaponClass?: 'all' | WeaponClass;
  /** Optional Hero ID for Smart Hero Matcher sorting & compatibility scoring (v3.6.3c) */
  matchHeroId?: string;
  rarity: 'all' | RarityId;
  tier: 'all' | 1 | 2 | 3 | 4 | 5;
  stars: 'all' | 0 | 1 | 2 | 3 | 4 | 5;
  sortBy: EquipmentSortBy;
  stackDuplicates: boolean;
}

export interface EquipmentDisplayEntry {
  item: CraftedItem;
  cp: number;
  stackCount: number;
  stackedIds: string[];
}

export type GemSortBy = 'tier' | 'qty' | 'kind';

export interface GemFilterState {
  kind: 'all' | GemKind;
  tier: 'all' | 1 | 2 | 3 | 4 | 5;
  sortBy: GemSortBy;
}

export interface GemDisplayStack {
  key: string;
  kind: GemKind;
  tier: number;
  stars: number;
  count: number;
  sampleId: string;
  gemIds: string[];
}

export type MaterialBagCategory = 'all' | 'forging' | 'enhance' | 'hero' | 'consumable';

const RARITY_RANK: Record<RarityId, number> = {
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
};

export const DEFAULT_EQUIPMENT_FILTER: EquipmentFilterState = {
  status: 'all',
  slot: 'all',
  weaponClass: 'all',
  matchHeroId: '',
  rarity: 'all',
  tier: 'all',
  stars: 'all',
  sortBy: 'cp',
  stackDuplicates: false,
};

export function createEquipmentFilter(overrides?: Partial<EquipmentFilterState>): EquipmentFilterState {
  return { ...DEFAULT_EQUIPMENT_FILTER, ...overrides };
}

export function isEquipmentFilterActive(
  filter: EquipmentFilterState,
  baseline: EquipmentFilterState = DEFAULT_EQUIPMENT_FILTER,
): boolean {
  return (
    filter.status !== baseline.status ||
    filter.slot !== baseline.slot ||
    (filter.weaponClass ?? 'all') !== (baseline.weaponClass ?? 'all') ||
    (filter.matchHeroId ?? '') !== (baseline.matchHeroId ?? '') ||
    filter.rarity !== baseline.rarity ||
    filter.tier !== baseline.tier ||
    filter.stars !== baseline.stars ||
    filter.sortBy !== baseline.sortBy
  );
}

export const DEFAULT_GEM_FILTER: GemFilterState = {
  kind: 'all',
  tier: 'all',
  sortBy: 'tier',
};

export function createGemFilter(overrides?: Partial<GemFilterState>): GemFilterState {
  return { ...DEFAULT_GEM_FILTER, ...overrides };
}

export function isGemFilterActive(
  filter: GemFilterState,
  baseline: GemFilterState = DEFAULT_GEM_FILTER,
): boolean {
  return filter.kind !== baseline.kind || filter.tier !== baseline.tier || filter.sortBy !== baseline.sortBy;
}

export function buildEquipmentCpMap(items: CraftedItem[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) {
    m.set(it.id, getItemPowerScore(it));
  }
  return m;
}

/**
 * Pure multi-criteria Equipment filtering & stable descending sort.
 * Supports: status (all/equipped/free), slot, rarity, tier (1..5), stars (0..5),
 * and sortBy (cp, enhance, stars, rarity, tier, price).
 */
export function filterAndSortEquipment(
  items: CraftedItem[],
  filter: EquipmentFilterState,
  ctx?: {
    cpMap?: Map<string, number>;
    priceFn?: (item: CraftedItem) => number;
    prioritizeEquipped?: boolean;
    matchHeroId?: string;
  },
): CraftedItem[] {
  const cpMap = ctx?.cpMap ?? buildEquipmentCpMap(items);
  const priceFn = ctx?.priceFn;
  const prioritizeEquipped = Boolean(ctx?.prioritizeEquipped);
  const activeHeroId = ctx?.matchHeroId || filter.matchHeroId || '';

  const filtered = items.filter((it) => {
    if (filter.status === 'equipped' && !it.equippedBy) return false;
    if (filter.status === 'free' && it.equippedBy) return false;
    if (filter.slot !== 'all' && it.slot !== filter.slot) return false;
    const wcFilter = filter.weaponClass ?? 'all';
    if (wcFilter !== 'all' && (it.slot !== 'weapon' || getItemWeaponClass(it) !== wcFilter)) {
      return false;
    }
    if (filter.rarity !== 'all' && it.rarity !== filter.rarity) return false;
    if (filter.tier !== 'all' && (it.tier ?? 1) !== filter.tier) return false;
    if (filter.stars !== 'all' && Math.max(0, Math.min(5, Math.floor(it.stars ?? 0))) !== filter.stars) {
      return false;
    }
    return true;
  });

  const priceCache = priceFn ? new Map<string, number>() : null;
  if (priceCache && priceFn) {
    for (const it of filtered) priceCache.set(it.id, priceFn(it));
  }
  const heroScoreCache =
    activeHeroId && filter.sortBy === 'heroMatch'
      ? new Map<string, number>(
          filtered.map((it) => [it.id, scoreItemForHeroPure(it, activeHeroId).matchScore]),
        )
      : null;

  return filtered.sort((a, b) => {
    if (prioritizeEquipped) {
      const eqDiff = (b.equippedBy ? 1 : 0) - (a.equippedBy ? 1 : 0);
      if (eqDiff !== 0) return eqDiff;
    }
    const cpA = cpMap.get(a.id) ?? 0;
    const cpB = cpMap.get(b.id) ?? 0;
    let primary = 0;
    switch (filter.sortBy) {
      case 'heroMatch':
        if (heroScoreCache) {
          primary = (heroScoreCache.get(b.id) ?? 0) - (heroScoreCache.get(a.id) ?? 0);
        } else {
          primary = cpB - cpA;
        }
        break;
      case 'quality':
        primary = (b.qualityScore ?? 0) - (a.qualityScore ?? 0);
        break;
      case 'enhance':
        primary = (b.enhanceLevel ?? 0) - (a.enhanceLevel ?? 0);
        break;
      case 'stars':
        primary = (b.stars ?? 0) - (a.stars ?? 0);
        break;
      case 'rarity':
        primary = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
        break;
      case 'tier':
        primary = (b.tier ?? 1) - (a.tier ?? 1);
        break;
      case 'price': {
        const pA = priceCache ? (priceCache.get(a.id) ?? a.baseValue) : a.baseValue;
        const pB = priceCache ? (priceCache.get(b.id) ?? b.baseValue) : b.baseValue;
        primary = pB - pA;
        break;
      }
      case 'cp':
      default:
        primary = cpB - cpA;
        break;
    }
    if (primary !== 0) return primary;
    if (cpB !== cpA) return cpB - cpA;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Checks whether an equipment item is safe to group into a +0 duplicate stack.
 * Equipped, locked, enhanced (+1+), or socketed items are NEVER stacked.
 */
export function isStackableFreeEquipment(item: CraftedItem): boolean {
  return (
    !item.equippedBy &&
    !item.locked &&
    (item.enhanceLevel ?? 0) === 0 &&
    (item.gems?.length ?? 0) === 0
  );
}

/**
 * Groups identical free +0 un-socketed equipment by `${blueprintId}|${rarity}|${stars}`
 * while ALWAYS picking the highest-CP roll as the visible representative.
 * Equipped, locked, +1+, and socketed items remain standalone (stackCount: 1).
 */
export function groupEquipmentDisplayEntries(
  sortedItems: CraftedItem[],
  stackDuplicates: boolean,
  cpMap?: Map<string, number>,
  matchHeroId?: string,
): EquipmentDisplayEntry[] {
  const scores = cpMap ?? buildEquipmentCpMap(sortedItems);
  if (!stackDuplicates) {
    return sortedItems.map((item) => ({
      item,
      cp: scores.get(item.id) ?? getItemPowerScore(item),
      stackCount: 1,
      stackedIds: [item.id],
    }));
  }

  const out: EquipmentDisplayEntry[] = [];
  const stackByKey = new Map<string, EquipmentDisplayEntry>();
  const matchCache = matchHeroId ? new Map<string, number>() : null;
  const getMatch = (it: CraftedItem): number => {
    if (!matchCache || !matchHeroId) return 0;
    const cached = matchCache.get(it.id);
    if (cached !== undefined) return cached;
    const sc = scoreItemForHeroPure(it, matchHeroId).matchScore;
    matchCache.set(it.id, sc);
    return sc;
  };

  for (const item of sortedItems) {
    const cp = scores.get(item.id) ?? getItemPowerScore(item);
    if (!isStackableFreeEquipment(item)) {
      out.push({ item, cp, stackCount: 1, stackedIds: [item.id] });
      continue;
    }
    const stars = Math.max(0, Math.min(5, Math.floor(item.stars ?? 0)));
    const key = `${item.blueprintId}|${item.rarity}|${stars}`;
    const existing = stackByKey.get(key);
    if (!existing) {
      const entry: EquipmentDisplayEntry = {
        item,
        cp,
        stackCount: 1,
        stackedIds: [item.id],
      };
      stackByKey.set(key, entry);
      out.push(entry);
    } else {
      existing.stackCount += 1;
      existing.stackedIds.push(item.id);
      const mCur = getMatch(item);
      const mBest = getMatch(existing.item);
      const qCur = item.qualityScore ?? 0;
      const qBest = existing.item.qualityScore ?? 0;
      if (
        mCur > mBest ||
        (mCur === mBest && (qCur > qBest || (qCur === qBest && cp > existing.cp)))
      ) {
        existing.item = item;
        existing.cp = cp;
      }
    }
  }

  return out;
}

/**
 * Pure Spirit Gem filter, stack & sort by kind, tier (1..5), and sortBy (tier/qty/kind).
 */
export function filterAndSortGems(gems: SpiritGem[], filter: GemFilterState): GemDisplayStack[] {
  const map = new Map<string, GemDisplayStack>();
  for (const g of gems) {
    if (filter.kind !== 'all' && g.kind !== filter.kind) continue;
    if (filter.tier !== 'all' && g.tier !== filter.tier) continue;
    const stars = Math.max(0, Math.min(5, Math.floor(g.stars ?? 0)));
    const key = `${g.kind}_${g.tier}_${stars}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.gemIds.push(g.id);
    } else {
      map.set(key, {
        key,
        kind: g.kind,
        tier: g.tier,
        stars,
        count: 1,
        sampleId: g.id,
        gemIds: [g.id],
      });
    }
  }

  const list = Array.from(map.values());
  return list.sort((a, b) => {
    const kindDiff = GEM_KINDS.indexOf(a.kind) - GEM_KINDS.indexOf(b.kind);
    if (filter.sortBy === 'qty') {
      return b.count - a.count || b.tier - a.tier || b.stars - a.stars || kindDiff;
    }
    if (filter.sortBy === 'kind') {
      return kindDiff || b.tier - a.tier || b.stars - a.stars || b.count - a.count;
    }
    // default 'tier'
    return b.tier - a.tier || b.stars - a.stars || kindDiff || b.count - a.count;
  });
}

/**
 * Checks whether an equipment item matches the active Shop NPC's requested preference.
 */
export function matchesShopCustomerPreference(
  item: CraftedItem,
  customer: Customer | null | undefined,
): boolean {
  if (!customer) return true;
  return item.slot === customer.requestedSlot;
}
