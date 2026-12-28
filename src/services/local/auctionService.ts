import {
  BLUEPRINTS,
  GEM_KINDS,
  GEM_META,
  HEROES,
  MATERIAL_MAP,
  POTIONS,
  createCraftedItem,
  createGem,
  getReputationLevel,
  randInt,
} from '../../core/engine';
import type {
  AuctionAssetKind,
  AuctionListing,
  CraftedItem,
  GameState,
  MarketAuctionListing,
  MaterialId,
  RarityId,
  SpiritGem,
} from '../../core/types';
import type { IAuctionService } from '../types';

const AI_COLLECTORS = [
  'Bangsawan Zhao',
  'Master Shen',
  'Sekte Kunlun',
  'Paviliun Giok',
  'Nyonya Feng',
  'Tetua Wudang',
  'Saudagar Bai',
  'Jenderal Qin',
  'Klan Naga Hitam',
];

export const AUCTION_DURATION_MS = 60_000;
export const MAX_PLAYER_AUCTION_SLOTS = 6;
export const AUCTION_TAX_RATE = 0.05;
export const MARKET_REFRESH_MS = 3 * 60 * 1000;

export function estimateFairValue(payload: {
  assetKind: AuctionAssetKind;
  item?: CraftedItem;
  gem?: SpiritGem;
  materialBundle?: { materialId: MaterialId; qty: number };
}): number {
  if (payload.assetKind === 'equipment' && payload.item) {
    const it = payload.item;
    const starMult = 1 + (it.stars ?? 0) * 0.45;
    return Math.max(80, Math.round(it.baseValue * (1 + it.enhanceLevel * 0.2) * starMult));
  }
  if (payload.assetKind === 'gem' && payload.gem) {
    const g = payload.gem;
    const base = [0, 80, 220, 620, 1650, 4200][g.tier] ?? 100;
    return Math.round(base * (1 + (g.stars ?? 0) * 0.55));
  }
  if (payload.assetKind === 'material' && payload.materialBundle) {
    const mat = MATERIAL_MAP[payload.materialBundle.materialId];
    return Math.max(50, Math.round((mat?.buyPrice ?? 50) * payload.materialBundle.qty * 1.1));
  }
  return 200;
}

export function generateMarketListings(state: GameState, count = 10, now = Date.now()): MarketAuctionListing[] {
  const out: MarketAuctionListing[] = [];
  const repLv = getReputationLevel(state.reputation);
  const t4Unlocked = repLv >= 7 || state.abyssTower.highestFloor >= 25;
  const t5Unlocked = repLv >= 12 || state.abyssTower.highestFloor >= 55;
  const maxTier = Math.max(2, t5Unlocked ? 5 : t4Unlocked ? 4 : 3);
  const availBps = BLUEPRINTS.filter((b) => b.tier <= maxTier);

  const makeMaterialListing = (
    idxTag: string | number,
    mid: MaterialId,
    qty: number,
  ): MarketAuctionListing => {
    const seller = AI_COLLECTORS[randInt(0, AI_COLLECTORS.length - 1)];
    const durMs = [60, 120, 180][randInt(0, 2)] * 1000;
    const mat = MATERIAL_MAP[mid];
    const fair = estimateFairValue({ assetKind: 'material', materialBundle: { materialId: mid, qty } });
    const startPrice = Math.round(fair * 0.8);
    const buyoutPrice = Math.round(fair * 1.28);
    return {
      id: `mkt_${now.toString(36)}_${idxTag}_${Math.random().toString(36).slice(2, 6)}`,
      seller,
      category: 'material',
      title: `${mat.name} ×${qty}`,
      subtitle: `Paket bahan tempa dari ${seller}`,
      icon: mat.icon,
      rarity: mat.rarity,
      materialBundle: { materialId: mid, qty },
      startPrice,
      currentBid: startPrice,
      buyoutPrice,
      highestBidder: 'Belum ada penawar',
      playerBidAmount: 0,
      startedAt: now,
      endsAt: now + durMs,
      settled: false,
      claimed: false,
      bids: [{ bidder: seller, amount: startPrice, at: now }],
    };
  };

  // Guarantee T3 -> T4 -> T5 progression bridge bundles in Bursa Lelang
  if (t4Unlocked) {
    out.push(makeMaterialListing('bridge_t4', 'dragon_scale', randInt(2, 5)));
  }
  if (t5Unlocked) {
    out.push(makeMaterialListing('bridge_t5', 'celestial_essence', randInt(2, 4)));
  }

  for (let i = out.length; i < count; i++) {
    const seller = AI_COLLECTORS[randInt(0, AI_COLLECTORS.length - 1)];
    const durMs = [60, 120, 180][randInt(0, 2)] * 1000;
    const roll = Math.random();

    if (i < 4 || roll < 0.42) {
      // Equipment (Epic-Mythic, occasionally +5..+12 / ★1-★2)
      const bp = availBps[randInt(0, availBps.length - 1)] ?? BLUEPRINTS[0];
      const rar: RarityId = Math.random() < 0.22 ? 'mythic' : Math.random() < 0.55 ? 'legendary' : 'epic';
      const item = createCraftedItem(bp, randInt(78, 97), Math.max(2, bp.tier), rar);
      const stars = rar === 'mythic' && Math.random() < 0.45 ? randInt(1, 2) : rar === 'legendary' && Math.random() < 0.35 ? 1 : 0;
      const enh = stars > 0 ? randInt(10, 18) : Math.random() < 0.5 ? randInt(5, 12) : 0;
      item.stars = stars;
      item.enhanceLevel = enh;
      const fair = estimateFairValue({ assetKind: 'equipment', item });
      const startPrice = Math.round(fair * (0.75 + Math.random() * 0.2));
      const buyoutPrice = Math.round(fair * (1.25 + Math.random() * 0.25));
      out.push({
        id: `mkt_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        seller,
        category: 'equipment',
        title: `${item.name}${enh > 0 ? ` +${enh}` : ''}${stars > 0 ? ` ★${stars}` : ''}`,
        subtitle: `${bp.tier >= 4 ? `T${bp.tier} Endgame` : `T${bp.tier}`} · Kualitas ${item.qualityScore}%`,
        icon: item.icon,
        tint: item.tint,
        rarity: rar,
        item,
        startPrice,
        currentBid: startPrice,
        buyoutPrice,
        highestBidder: 'Belum ada penawar',
        playerBidAmount: 0,
        startedAt: now,
        endsAt: now + durMs,
        settled: false,
        claimed: false,
        bids: [{ bidder: seller, amount: startPrice, at: now }],
      });
    } else if (roll < 0.65) {
      // Spirit Gem T3-T5
      const kind = GEM_KINDS[randInt(0, GEM_KINDS.length - 1)];
      const tier = Math.random() < 0.2 ? 5 : Math.random() < 0.5 ? 4 : 3;
      const stars = tier === 5 && Math.random() < 0.25 ? 1 : 0;
      const gem = createGem(kind, tier, stars);
      const fair = estimateFairValue({ assetKind: 'gem', gem });
      const startPrice = Math.round(fair * 0.8);
      const buyoutPrice = Math.round(fair * 1.3);
      out.push({
        id: `mkt_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        seller,
        category: 'gem',
        title: `Batu ${GEM_META[kind].name} T${tier}${stars > 0 ? ` ★${stars}` : ''}`,
        subtitle: `Batu Roh langka dari ${seller}`,
        icon: GEM_META[kind].icon,
        rarity: tier === 5 ? 'mythic' : tier === 4 ? 'legendary' : 'epic',
        gem,
        startPrice,
        currentBid: startPrice,
        buyoutPrice,
        highestBidder: 'Belum ada penawar',
        playerBidAmount: 0,
        startedAt: now,
        endsAt: now + durMs,
        settled: false,
        claimed: false,
        bids: [{ bidder: seller, amount: startPrice, at: now }],
      });
    } else if (roll < 0.82) {
      // Rare Material Bundle (T3-T5)
      const matPool: MaterialId[] = t5Unlocked
        ? ['demon_core', 'phoenix_ingot', 'dragon_scale', 'celestial_essence', 'enhance_stone']
        : t4Unlocked
          ? ['demon_core', 'phoenix_ingot', 'dragon_scale', 'enhance_stone']
          : ['demon_core', 'phoenix_ingot', 'enhance_stone'];
      const mid = matPool[randInt(0, matPool.length - 1)];
      const qty = mid === 'enhance_stone' ? randInt(10, 22) : randInt(2, 5);
      out.push(makeMaterialListing(i, mid, qty));
    } else if (roll < 0.91) {
      // Hero Shard Bundle
      const h = HEROES[randInt(0, HEROES.length - 1)];
      const qty = randInt(3, 8);
      const startPrice = qty * 220;
      const buyoutPrice = qty * 360;
      out.push({
        id: `mkt_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        seller,
        category: 'shard',
        title: `Shard ${h.name} ×${qty}`,
        subtitle: `Untuk Awakening ${h.name} (Regu ${h.squadId ?? 1})`,
        icon: h.portrait,
        rarity: (h.squadId ?? 1) >= 3 ? 'mythic' : (h.squadId ?? 1) === 2 ? 'legendary' : 'epic',
        shardBundle: { heroId: h.id, qty },
        startPrice,
        currentBid: startPrice,
        buyoutPrice,
        highestBidder: 'Belum ada penawar',
        playerBidAmount: 0,
        startedAt: now,
        endsAt: now + durMs,
        settled: false,
        claimed: false,
        bids: [{ bidder: seller, amount: startPrice, at: now }],
      });
    } else {
      // Elixir Bundle
      const pot = POTIONS.filter((p) => p.kind === 'buff')[randInt(0, 2)];
      const qty = randInt(2, 5);
      const startPrice = Math.round(pot.buyPrice * qty * 0.78);
      const buyoutPrice = Math.round(pot.buyPrice * qty * 1.15);
      out.push({
        id: `mkt_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        seller,
        category: 'potion',
        title: `${pot.name} ×${qty}`,
        subtitle: `Paket ramuan alkimia`,
        icon: pot.icon,
        rarity: 'rare',
        potionBundle: { potionId: pot.id as Exclude<typeof pot.id, 'stabilizer'>, qty },
        startPrice,
        currentBid: startPrice,
        buyoutPrice,
        highestBidder: 'Belum ada penawar',
        playerBidAmount: 0,
        startedAt: now,
        endsAt: now + durMs,
        settled: false,
        claimed: false,
        bids: [{ bidder: seller, amount: startPrice, at: now }],
      });
    }
  }
  return out;
}

export function tickMarketListings(
  listings: MarketAuctionListing[],
  playerName: string,
  now = Date.now(),
): {
  listings: MarketAuctionListing[];
  refunds: { listingId: string; title: string; amount: number }[];
  wonByPlayer: MarketAuctionListing[];
} {
  const refunds: { listingId: string; title: string; amount: number }[] = [];
  const wonByPlayer: MarketAuctionListing[] = [];

  const next = listings.map((l) => {
    if (l.settled) return l;

    if (now >= l.endsAt) {
      const playerWon = l.highestBidder === playerName && l.playerBidAmount > 0;
      const settled = { ...l, settled: true };
      if (playerWon) wonByPlayer.push(settled);
      return settled;
    }

    // Occasional bot outbid on listings
    if (l.currentBid < Math.round(l.buyoutPrice * 0.92) && Math.random() < 0.08) {
      const bot = AI_COLLECTORS.filter((c) => c !== l.seller && c !== l.highestBidder)[
        randInt(0, AI_COLLECTORS.length - 3)
      ];
      const inc = Math.max(25, Math.round(l.startPrice * 0.08));
      const newBid = Math.min(l.buyoutPrice - 10, l.currentBid + inc);
      if (newBid > l.currentBid) {
        if (l.highestBidder === playerName && l.playerBidAmount > 0) {
          refunds.push({ listingId: l.id, title: l.title, amount: l.playerBidAmount });
        }
        return {
          ...l,
          currentBid: newBid,
          highestBidder: bot,
          playerBidAmount: l.highestBidder === playerName ? 0 : l.playerBidAmount,
          bids: [{ bidder: bot, amount: newBid, at: now }, ...l.bids.slice(0, 12)],
        };
      }
    }
    return l;
  });

  return { listings: next, refunds, wonByPlayer };
}

export function createPlayerAuctionListing(
  payload: {
    assetKind: AuctionAssetKind;
    title: string;
    icon: string;
    tint?: 'none' | 'jade';
    rarity: RarityId;
    item?: CraftedItem;
    gem?: SpiritGem;
    materialBundle?: { materialId: MaterialId; qty: number };
    startPrice: number;
    buyoutPrice: number;
    durationSec: 60 | 120 | 180;
  },
  now = Date.now(),
): AuctionListing {
  return {
    id: `auc_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    assetKind: payload.assetKind,
    title: payload.title,
    icon: payload.icon,
    tint: payload.tint,
    rarity: payload.rarity,
    item: payload.item,
    gem: payload.gem,
    materialBundle: payload.materialBundle,
    startPrice: payload.startPrice,
    buyoutPrice: payload.buyoutPrice,
    currentBid: payload.startPrice,
    highestBidder: 'Belum ada penawar',
    startedAt: now,
    endsAt: now + payload.durationSec * 1000,
    settled: false,
    sold: false,
    boughtOut: false,
    claimed: false,
    bids: [{ bidder: 'Listing Dibuka', amount: payload.startPrice, at: now }],
  };
}

export const localAuctionService: IAuctionService = {
  maxPlayerSlots: MAX_PLAYER_AUCTION_SLOTS,
  taxRate: AUCTION_TAX_RATE,
  marketRefreshMs: MARKET_REFRESH_MS,
  getListings(state: GameState): AuctionListing[] {
    return state.auction.listings;
  },
  estimateFairValue,
  createPlayerListing: createPlayerAuctionListing,
  generateMarketListings,
  tickMarketListings,
  createListing(item: CraftedItem, startPrice: number, now = Date.now()): AuctionListing {
    return createPlayerAuctionListing(
      {
        assetKind: 'equipment',
        title: item.name,
        icon: item.icon,
        tint: item.tint,
        rarity: item.rarity,
        item,
        startPrice,
        buyoutPrice: Math.round(startPrice * 2.1),
        durationSec: 60,
      },
      now,
    );
  },
  tickListings(listings: AuctionListing[], now = Date.now()) {
    const newBids: { listingId: string; itemName: string; bidder: string; amount: number }[] = [];
    const newlySettled: AuctionListing[] = [];

    const next = listings.map((l) => {
      if (l.settled) return l;
      const itemName = l.title ?? l.item?.name ?? 'Item';
      const fair = estimateFairValue({
        assetKind: l.assetKind ?? 'equipment',
        item: l.item,
        gem: l.gem,
        materialBundle: l.materialBundle,
      });

      if (now >= l.endsAt) {
        const hasBid = l.highestBidder !== 'Belum ada penawar';
        // Overpriced listings (> 2.4x fair value) may expire unsold and return safely!
        const overpriced = !hasBid && l.startPrice > fair * 2.4;
        const finalBid = hasBid ? l.currentBid : l.startPrice;
        const winner = hasBid ? l.highestBidder : overpriced ? 'Tidak terjual' : AI_COLLECTORS[randInt(0, AI_COLLECTORS.length - 1)];
        const settled: AuctionListing = {
          ...l,
          currentBid: finalBid,
          highestBidder: winner,
          settled: true,
          sold: !overpriced,
          bids: overpriced ? l.bids : hasBid ? l.bids : [{ bidder: winner, amount: finalBid, at: now }, ...l.bids.slice(0, 12)],
        };
        newlySettled.push(settled);
        return settled;
      }

      // Competitive Buyout check by rival bots!
      if (l.buyoutPrice && l.buyoutPrice <= fair * 1.48 && Math.random() < 0.08) {
        const buyer = AI_COLLECTORS[randInt(0, AI_COLLECTORS.length - 1)];
        const settled: AuctionListing = {
          ...l,
          currentBid: l.buyoutPrice,
          highestBidder: buyer,
          settled: true,
          sold: true,
          boughtOut: true,
          bids: [{ bidder: `${buyer} (BUYOUT)`, amount: l.buyoutPrice, at: now }, ...l.bids.slice(0, 12)],
        };
        newlySettled.push(settled);
        return settled;
      }

      // Incremental live bot bidding war
      const cap = Math.round(Math.max(fair * 2.0, l.startPrice * 1.65));
      const maxAllowed = l.buyoutPrice ? Math.min(cap, l.buyoutPrice - 1) : cap;
      const elapsedRatio = (now - l.startedAt) / Math.max(1, l.endsAt - l.startedAt);
      const bidChance = elapsedRatio > 0.7 ? 0.3 : 0.2;

      if (l.startPrice <= fair * 2.35 && l.currentBid < maxAllowed && Math.random() < bidChance) {
        const bidder = AI_COLLECTORS.filter((c) => c !== l.highestBidder)[randInt(0, AI_COLLECTORS.length - 2)];
        const inc = Math.max(20, Math.round(l.startPrice * (0.08 + Math.random() * 0.14)));
        const amount = Math.min(maxAllowed, l.currentBid + inc);
        if (amount > l.currentBid) {
          newBids.push({ listingId: l.id, itemName, bidder, amount });
          return {
            ...l,
            currentBid: amount,
            highestBidder: bidder,
            bids: [{ bidder, amount, at: now }, ...l.bids.slice(0, 12)],
          };
        }
      }
      return l;
    });

    return { listings: next, newBids, newlySettled };
  },
  placeBid(listing: AuctionListing, amount: number, bidder: string): AuctionListing {
    if (amount <= listing.currentBid || listing.settled) return listing;
    return {
      ...listing,
      currentBid: amount,
      highestBidder: bidder,
      bids: [{ bidder, amount, at: Date.now() }, ...listing.bids.slice(0, 12)],
    };
  },
  claimSold(state: GameState, listingId: string) {
    const target = state.auction.listings.find((l) => l.id === listingId && l.settled && !l.claimed);
    if (!target) return null;
    if (target.sold === false) {
      return { goldGained: 0, itemName: target.title ?? target.item?.name ?? 'Item', winner: 'Tidak terjual' };
    }
    const tax = Math.round(target.currentBid * AUCTION_TAX_RATE);
    return {
      goldGained: Math.max(0, target.currentBid - tax),
      itemName: target.title ?? target.item?.name ?? 'Item',
      winner: target.highestBidder,
    };
  },
};
