import { randInt } from '../../core/engine';
import type { AuctionListing, CraftedItem, GameState } from '../../core/types';
import type { IAuctionService } from '../types';

const AI_COLLECTORS = [
  'Bangsawan Zhao',
  'Kolektor Shen',
  'Tetua Kunlun',
  'Nyonya Feng',
  'Tuan Paviliun Giok',
  'Saudagar Bai',
  'Jenderal Qin',
];

export const AUCTION_DURATION_MS = 45_000;

export const localAuctionService: IAuctionService = {
  getListings(state: GameState): AuctionListing[] {
    return state.auction.listings;
  },
  createListing(item: CraftedItem, startPrice: number, now = Date.now()): AuctionListing {
    return {
      id: `auc_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      item,
      startPrice,
      currentBid: startPrice,
      highestBidder: 'Belum ada penawar',
      startedAt: now,
      endsAt: now + AUCTION_DURATION_MS,
      settled: false,
      claimed: false,
      bids: [
        {
          bidder: 'Sistem Lelang',
          amount: startPrice,
          at: now,
        },
      ],
    };
  },
  tickListings(listings: AuctionListing[], now = Date.now()) {
    const newBids: { listingId: string; itemName: string; bidder: string; amount: number }[] = [];
    const newlySettled: AuctionListing[] = [];

    const next = listings.map((l) => {
      if (l.settled) return l;

      if (now >= l.endsAt) {
        // Ensure at least 1 final sale bid if nobody bid yet (1.35x-1.6x floor)
        const finalBid =
          l.highestBidder === 'Belum ada penawar'
            ? Math.round(l.startPrice * (1.35 + Math.random() * 0.25))
            : l.currentBid;
        const winner =
          l.highestBidder === 'Belum ada penawar'
            ? AI_COLLECTORS[randInt(0, AI_COLLECTORS.length - 1)]
            : l.highestBidder;
        const settled: AuctionListing = {
          ...l,
          currentBid: finalBid,
          highestBidder: winner,
          settled: true,
          bids: [
            { bidder: winner, amount: finalBid, at: now },
            ...l.bids.slice(0, 12),
          ],
        };
        newlySettled.push(settled);
        return settled;
      }

      // Dynamic AI collector bidding war (cap around 2.5x startPrice)
      const cap = Math.round(l.startPrice * (l.item.rarity === 'mythic' ? 2.6 : l.item.rarity === 'legendary' ? 2.3 : 1.95));
      const elapsedRatio = (now - l.startedAt) / Math.max(1, l.endsAt - l.startedAt);
      const bidChance = elapsedRatio > 0.7 ? 0.34 : 0.22;

      if (l.currentBid < cap && Math.random() < bidChance) {
        const bidder = AI_COLLECTORS.filter((c) => c !== l.highestBidder)[
          randInt(0, AI_COLLECTORS.length - 2)
        ];
        const increment = Math.max(20, Math.round(l.startPrice * (0.09 + Math.random() * 0.14)));
        const amount = Math.min(cap, l.currentBid + increment);
        if (amount > l.currentBid) {
          newBids.push({ listingId: l.id, itemName: l.item.name, bidder, amount });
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
    return {
      goldGained: target.currentBid,
      itemName: target.item.name,
      winner: target.highestBidder,
    };
  },
};
