import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  BLUEPRINTS,
  MARKET_EVENTS,
  MATERIAL_MAP,
  RARITY_META,
  addForgePassXp,
  advanceDailyMission,
  createCraftedItem,
  generateCustomer,
  getActiveBuffEffects,
} from '../engine';
import { services } from '../../services';
import {
  MARKET_REFRESH_MS,
  MAX_PLAYER_AUCTION_SLOTS,
  createPlayerAuctionListing,
  generateMarketListings,
} from '../../services/local/auctionService';
import type {
  AuctionAssetKind,
  BlackMarketOffer,
  GameState,
  MarketAuctionListing,
  MaterialId,
} from '../types';
import type { ActionDeps } from './types';

function grantMarketReward(state: GameState, m: MarketAuctionListing): GameState {
  let nextInv = state.inventory;
  let nextGems = state.gems;
  let nextMats = state.materials;
  let nextPotions = state.potions;
  let nextAwk = state.heroAwakening;
  if (m.category === 'equipment' && m.item) nextInv = [m.item, ...nextInv];
  else if (m.category === 'gem' && m.gem) nextGems = [m.gem, ...nextGems];
  else if (m.category === 'material' && m.materialBundle) {
    nextMats = { ...nextMats, [m.materialBundle.materialId]: (nextMats[m.materialBundle.materialId] ?? 0) + m.materialBundle.qty };
  } else if (m.category === 'potion' && m.potionBundle) {
    nextPotions = { ...nextPotions, [m.potionBundle.potionId]: (nextPotions[m.potionBundle.potionId] ?? 0) + m.potionBundle.qty };
  } else if (m.category === 'shard' && m.shardBundle) {
    const cur = nextAwk[m.shardBundle.heroId] ?? { stars: 1, shards: 0 };
    nextAwk = { ...nextAwk, [m.shardBundle.heroId]: { ...cur, shards: cur.shards + m.shardBundle.qty } };
  }
  return { ...state, inventory: nextInv, gems: nextGems, materials: nextMats, potions: nextPotions, heroAwakening: nextAwk };
}

export function useShopAuctionActions({ stateRef, setState, pushToast, playRepeatSfx }: ActionDeps) {
  const handleSellItem = useCallback((customerId: string, itemId: string, price: number, repDelta: number) => {
    setState((prev) => {
      const maxQueue = Math.min(5, 2 + prev.upgrades.rack);
      const remaining = prev.customers.filter((c) => c.id !== customerId);
      while (remaining.length < maxQueue) remaining.push(generateCustomer(prev, remaining));
      const nextSales = prev.salesToday + 1;
      const advanceDay = nextSales >= 4;
      const nextDay = advanceDay ? prev.day + 1 : prev.day;
      let next: GameState = {
        ...prev,
        gold: prev.gold + price,
        reputation: prev.reputation + repDelta,
        day: nextDay,
        salesToday: advanceDay ? 0 : nextSales,
        eventId: advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : prev.eventId,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        customers: remaining,
        stats: { ...prev.stats, totalSold: prev.stats.totalSold + 1 },
      };
      next = advanceDailyMission(next, 'sell', 1);
      next = addForgePassXp(next, 20);
      return next;
    });
  }, [setState]);

  const handleNegotiate = useCallback((customerId: string, action: 'surcharge' | 'discount' | 'decline') => {
    setState((prev) => {
      if (action === 'decline') {
        const rest = prev.customers.filter((c) => c.id !== customerId);
        rest.push(generateCustomer(prev, rest));
        return { ...prev, customers: rest };
      }
      const updated = prev.customers
        .map((c) => {
          if (c.id !== customerId) return c;
          return action === 'surcharge'
            ? { ...c, surcharged: true, priceMult: c.priceMult * 1.25, patience: c.patience - 35 }
            : { ...c, discounted: true, priceMult: c.priceMult * 0.85, patience: Math.min(c.maxPatience, c.patience + 20) };
        })
        .filter((c) => c.patience > 0);
      if (updated.length < prev.customers.length) {
        pushToast('Pelanggan kehilangan kesabaran dan pergi!', 'crimson');
        updated.push(generateCustomer(prev, updated));
      }
      return { ...prev, reputation: action === 'discount' ? prev.reputation + 5 : prev.reputation, customers: updated };
    });
  }, [pushToast, setState]);

  const handleBuyMaterial = useCallback((materialId: MaterialId, qty: number, opts?: { silent?: boolean }): boolean => {
    const total = MATERIAL_MAP[materialId].buyPrice * qty;
    if (stateRef.current.gold < total) {
      if (!opts?.silent) pushToast('Gold tidak cukup untuk membeli material.', 'crimson');
      return false;
    }
    stateRef.current = {
      ...stateRef.current,
      gold: stateRef.current.gold - total,
      materials: {
        ...stateRef.current.materials,
        [materialId]: (stateRef.current.materials[materialId] ?? 0) + qty,
      },
    };
    setState((prev) =>
      prev.gold < total
        ? prev
        : { ...prev, gold: prev.gold - total, materials: { ...prev.materials, [materialId]: (prev.materials[materialId] ?? 0) + qty } },
    );
    playRepeatSfx('coins');
    return true;
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  const handleListAuction = useCallback((itemId: string, startPrice: number) => {
    setState((prev) => {
      const maxSlots = MAX_PLAYER_AUCTION_SLOTS + services.billing.getVipInfo(prev.vipPoints).extraAuctionSlots;
      const activeCount = prev.auction.listings.filter((l) => !l.claimed).length;
      if (activeCount >= maxSlots) return prev;
      const item = prev.inventory.find((i) => i.id === itemId && !i.locked && !i.equippedBy);
      if (!item) return prev;
      const listing = services.auction.createListing(item, Math.round(startPrice * getActiveBuffEffects(prev).shopPriceMult));
      return {
        ...prev,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        auction: { ...prev.auction, listings: [listing, ...prev.auction.listings] },
      };
    });
    pushToast('Item dititipkan di Pasar Lelang Murim!', 'jade');
  }, [pushToast, setState]);

  const handleCreatePlayerAuction = useCallback(
    (payload: {
      assetKind: AuctionAssetKind;
      itemId?: string;
      gemId?: string;
      materialId?: MaterialId;
      materialQty?: number;
      startPrice: number;
      buyoutPrice: number;
      durationSec: 60 | 120 | 180;
    }): boolean => {
      const cur = stateRef.current;
      const maxSlots = MAX_PLAYER_AUCTION_SLOTS + services.billing.getVipInfo(cur.vipPoints).extraAuctionSlots;
      const activeCount = cur.auction.listings.filter((l) => !l.claimed).length;
      if (activeCount >= maxSlots) {
        pushToast(`Maksimal ${maxSlots} slot lelang aktif!`, 'crimson');
        return false;
      }

      let nextInv = cur.inventory;
      let nextGems = cur.gems;
      let nextMats = cur.materials;
      let listing;

      if (payload.assetKind === 'equipment' && payload.itemId) {
        const item = cur.inventory.find((i) => i.id === payload.itemId && !i.locked && !i.equippedBy);
        if (!item) return false;
        nextInv = cur.inventory.filter((i) => i.id !== item.id);
        listing = createPlayerAuctionListing({
          assetKind: 'equipment',
          title: `${item.name}${item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : ''}${(item.stars ?? 0) > 0 ? ` ★${item.stars}` : ''}`,
          icon: item.icon,
          tint: item.tint,
          rarity: item.rarity,
          item,
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else if (payload.assetKind === 'gem' && payload.gemId) {
        const gem = cur.gems.find((g) => g.id === payload.gemId);
        if (!gem) return false;
        nextGems = cur.gems.filter((g) => g.id !== gem.id);
        listing = createPlayerAuctionListing({
          assetKind: 'gem',
          title: `Batu ${gem.kind.toUpperCase()} T${gem.tier}${(gem.stars ?? 0) > 0 ? ` ★${gem.stars}` : ''}`,
          icon: `/assets/icons/gems/gem_${gem.kind}.webp`,
          rarity: gem.tier === 5 ? 'mythic' : gem.tier === 4 ? 'legendary' : 'epic',
          gem,
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else if (payload.assetKind === 'material' && payload.materialId && payload.materialQty) {
        const qty = Math.max(1, payload.materialQty);
        if ((cur.materials[payload.materialId] ?? 0) < qty) return false;
        const mat = MATERIAL_MAP[payload.materialId];
        nextMats = { ...cur.materials, [payload.materialId]: (cur.materials[payload.materialId] ?? 0) - qty };
        listing = createPlayerAuctionListing({
          assetKind: 'material',
          title: `${mat.name} ×${qty}`,
          icon: mat.icon,
          rarity: mat.rarity,
          materialBundle: { materialId: payload.materialId, qty },
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else {
        return false;
      }

      const updated: GameState = {
        ...cur,
        inventory: nextInv,
        gems: nextGems,
        materials: nextMats,
        auction: { ...cur.auction, listings: [listing, ...cur.auction.listings] },
      };
      stateRef.current = updated;
      setState(updated);
      audioEngine.playGong('medium');
      pushToast(`Listing "${listing.title}" dibuka (${payload.durationSec}d)!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimAuction = useCallback((listingId: string) => {
    setState((prev) => {
      const target = prev.auction.listings.find((l) => l.id === listingId && l.settled && !l.claimed);
      if (!target) return prev;
      const itemName = target.title ?? target.item?.name ?? 'Item';
      if (target.sold === false) {
        let nextInv = prev.inventory;
        let nextGems = prev.gems;
        let nextMats = prev.materials;
        if ((target.assetKind ?? 'equipment') === 'equipment' && target.item) nextInv = [target.item, ...nextInv];
        else if (target.assetKind === 'gem' && target.gem) nextGems = [target.gem, ...nextGems];
        else if (target.assetKind === 'material' && target.materialBundle) {
          nextMats = {
            ...nextMats,
            [target.materialBundle.materialId]: (nextMats[target.materialBundle.materialId] ?? 0) + target.materialBundle.qty,
          };
        }
        pushToast(`"${itemName}" tidak terjual dan dikembalikan aman ke Tas.`, 'amber');
        return {
          ...prev,
          inventory: nextInv,
          gems: nextGems,
          materials: nextMats,
          auction: { ...prev.auction, listings: prev.auction.listings.filter((l) => l.id !== listingId) },
        };
      }
      const taxRate = services.billing.getVipInfo(prev.vipPoints).auctionTaxRate;
      const tax = Math.round(target.currentBid * taxRate);
      const net = Math.max(0, target.currentBid - tax);
      pushToast(`Laku! +${net.toLocaleString('id-ID')}g (pajak ${Math.round(taxRate * 100)}%: ${tax.toLocaleString('id-ID')}g)`, 'amber');
      return {
        ...prev,
        gold: prev.gold + net,
        auction: {
          ...prev.auction,
          listings: prev.auction.listings.filter((l) => l.id !== listingId),
          history: [
            { id: listingId, itemName, soldPrice: net, winner: target.highestBidder, direction: 'sell', taxPaid: tax, at: Date.now() },
            ...prev.auction.history.slice(0, 25),
          ],
        },
        stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
      };
    });
  }, [pushToast, setState]);

  const handleBidMarketAuction = useCallback((listingId: string): boolean => {
    const cur = stateRef.current;
    const market = cur.auction.marketListings ?? [];
    const target = market.find((m) => m.id === listingId && !m.settled);
    if (!target) return false;
    const inc = Math.max(25, Math.round(target.startPrice * 0.1));
    const newBid = Math.min(target.buyoutPrice, target.currentBid + inc);
    const needPay = newBid - (target.highestBidder === cur.workshopName ? target.playerBidAmount : 0);
    if (cur.gold < needPay) {
      pushToast('Gold tidak cukup untuk menawar!', 'crimson');
      return false;
    }
    const updated: GameState = {
      ...cur,
      gold: cur.gold - needPay,
      auction: {
        ...cur.auction,
        marketListings: market.map((m) =>
          m.id === listingId
            ? {
                ...m,
                currentBid: newBid,
                highestBidder: cur.workshopName,
                playerBidAmount: newBid,
                bids: [{ bidder: cur.workshopName, amount: newBid, at: Date.now() }, ...m.bids.slice(0, 12)],
              }
            : m,
        ),
      },
    };
    stateRef.current = updated;
    setState(updated);
    audioEngine.playCoins();
    pushToast(`Penawaran ${newBid.toLocaleString('id-ID')}g ditempatkan pada "${target.title}"!`, 'jade');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleBuyoutMarketAuction = useCallback((listingId: string): boolean => {
    const cur = stateRef.current;
    const market = cur.auction.marketListings ?? [];
    const target = market.find((m) => m.id === listingId && !m.settled);
    if (!target) return false;
    const alreadyPaid = target.highestBidder === cur.workshopName ? target.playerBidAmount : 0;
    const needPay = Math.max(0, target.buyoutPrice - alreadyPaid);
    if (cur.gold < needPay) {
      pushToast('Gold tidak cukup untuk Buyout!', 'crimson');
      return false;
    }
    let next: GameState = {
      ...cur,
      gold: cur.gold - needPay,
      auction: {
        ...cur.auction,
        marketListings: market.filter((m) => m.id !== listingId),
        history: [
          { id: listingId, itemName: target.title, soldPrice: target.buyoutPrice, winner: cur.workshopName, direction: 'buy', at: Date.now() },
          ...cur.auction.history.slice(0, 25),
        ],
      },
      stats: { ...cur.stats, auctionsWon: cur.stats.auctionsWon + 1 },
    };
    next = grantMarketReward(next, target);
    stateRef.current = next;
    setState(next);
    audioEngine.playGong('medium');
    pushToast(`Berhasil Buyout "${target.title}"! Masuk ke Tas.`, 'amber');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleClaimWonMarketAuction = useCallback((listingId: string) => {
    setState((prev) => {
      const market = prev.auction.marketListings ?? [];
      const target = market.find((m) => m.id === listingId && m.settled && !m.claimed && m.highestBidder === prev.workshopName);
      if (!target) return prev;
      let next: GameState = {
        ...prev,
        auction: {
          ...prev.auction,
          marketListings: market.filter((m) => m.id !== listingId),
          history: [
            { id: listingId, itemName: target.title, soldPrice: target.currentBid, winner: prev.workshopName, direction: 'buy', at: Date.now() },
            ...prev.auction.history.slice(0, 25),
          ],
        },
        stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
      };
      next = grantMarketReward(next, target);
      return next;
    });
    audioEngine.playCoins();
    pushToast('Barang kemenangan lelang diambil!', 'jade');
  }, [pushToast, setState]);

  const handleRefreshMarketAuctions = useCallback(() => {
    setState((prev) => {
      const cost = 150;
      if (prev.gold < cost) {
        pushToast('Butuh 150g untuk menyegarkan Bursa Lelang.', 'crimson');
        return prev;
      }
      const keep = (prev.auction.marketListings ?? []).filter(
        (m) => (!m.settled && m.playerBidAmount > 0) || (m.settled && !m.claimed && m.highestBidder === prev.workshopName),
      );
      const fresh = generateMarketListings(prev, Math.max(6, 10 - keep.length), Date.now());
      return {
        ...prev,
        gold: prev.gold - cost,
        auction: {
          ...prev.auction,
          marketListings: [...keep, ...fresh],
          marketNextRefreshAt: Date.now() + MARKET_REFRESH_MS,
        },
      };
    });
    audioEngine.playCoins();
    pushToast('Bursa Lelang diperbarui!', 'jade');
  }, [pushToast, setState]);

  const handleBuyBlackMarket = useCallback((offer: BlackMarketOffer, opts?: { silent?: boolean }): boolean => {
    const cur = stateRef.current;
    const live = cur.blackMarket.offers.find((o) => o.id === offer.id);
    if (!live || live.stock <= 0 || cur.gold < live.price) return false;

    const nextMats = { ...cur.materials };
    const nextCons = { ...cur.consumables };
    let nextInv = cur.inventory;
    let chestMsg: string | null = null;
    if (live.kind === 'material' && live.materialId) nextMats[live.materialId] = (nextMats[live.materialId] ?? 0) + live.qty;
    else if (live.kind === 'stabilizer') nextCons.stabilizer = (nextCons.stabilizer ?? 0) + live.qty;
    else if (live.kind === 'reforge') nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + live.qty;
    else if (live.kind === 'star_seal') nextCons.starSeal = (nextCons.starSeal ?? 0) + live.qty;
    else if (live.kind === 'chest') {
      const bp = BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)];
      const rarity = Math.random() < 0.08 ? 'mythic' : Math.random() < 0.35 ? 'legendary' : 'epic';
      const rewardItem = createCraftedItem(bp, 86, cur.upgrades.anvil, rarity);
      nextInv = [rewardItem, ...nextInv];
      chestMsg = `Peti Relik membuka: ${rewardItem.name} [${RARITY_META[rarity].label}]!`;
    }

    const updated: GameState = {
      ...cur,
      gold: cur.gold - live.price,
      materials: nextMats,
      consumables: nextCons,
      inventory: nextInv,
      blackMarket: {
        ...cur.blackMarket,
        offers: cur.blackMarket.offers.map((o) => (o.id === offer.id ? { ...o, stock: o.stock - 1 } : o)),
      },
    };
    stateRef.current = updated;
    setState(updated);
    playRepeatSfx('coins');
    if (chestMsg && !opts?.silent) pushToast(chestMsg, 'amber');
    return true;
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  return {
    handleSellItem,
    handleNegotiate,
    handleBuyMaterial,
    handleListAuction,
    handleCreatePlayerAuction,
    handleClaimAuction,
    handleBidMarketAuction,
    handleBuyoutMarketAuction,
    handleClaimWonMarketAuction,
    handleRefreshMarketAuctions,
    handleBuyBlackMarket,
  };
}
