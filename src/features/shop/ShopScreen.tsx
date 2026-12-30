import React, { useMemo, useState } from 'react';
import {
  Award,
  Bot,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  EyeOff,
  FlaskConical,
  Gavel,
  Handshake,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  ThumbsDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useTick } from '../../core/TickContext';
import {
  EVENT_MAP,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  buildEquipmentCpMap,
  createEquipmentFilter,
  filterAndSortEquipment,
  findMatchingSectOrderItems,
  getActiveBuffEffects,
  getActiveTitle,
  getEquipmentRecommendationPure,
  getShopOfferPrice,
  getStarStatMultiplier,
  groupEquipmentDisplayEntries,
  matchesShopCustomerPreference,
  type EquipmentFilterState,
} from '../../core/engine';
import type {
  AuctionAssetKind,
  AutomationSettings,
  AutoShopStrategy,
  BlackMarketOffer,
  BulkPercent,
  CraftedItem,
  Customer,
  GameState,
  MaterialId,
  PotionId,
  SafeBulkRarity,
} from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { AuctionHousePanel } from './AuctionHousePanel';
import { DailyKioskPanel, ExchangeShopPanel } from './KioskExchangePanels';

const SHOP_RACK_BASELINE: EquipmentFilterState = createEquipmentFilter({
  sortBy: 'price',
  stackDuplicates: true,
});

type ShopMode = 'counter' | 'kiosk' | 'exchange' | 'auction' | 'blackmarket';

interface Props {
  state: GameState;
  onSellItem: (customerId: string, itemId: string, price: number, repDelta: number) => void;
  onNegotiate: (customerId: string, action: 'surcharge' | 'discount' | 'decline') => void;
  onBuyMaterial: (materialId: MaterialId, qty: number, opts?: { silent?: boolean }) => boolean;
  onBuyPotion: (potionId: PotionId, qtyOrOpts?: number | { silent?: boolean }, opts?: { silent?: boolean }) => boolean;
  onFulfillSectOrder: (orderId: string) => boolean;
  onRefreshSectOrders: () => boolean;
  onBulkSellFreeItems: (maxRarity: SafeBulkRarity, percent?: BulkPercent) => boolean;
  onBuyDailyKiosk: (offerId: string) => boolean;
  onBuyExchangeShop: (itemId: string, chosenHeroId?: string) => boolean;
  onCreatePlayerAuction: (payload: {
    assetKind: AuctionAssetKind;
    itemId?: string;
    gemId?: string;
    materialId?: MaterialId;
    materialQty?: number;
    startPrice: number;
    buyoutPrice: number;
    durationSec: 60 | 120 | 180;
  }) => boolean;
  onClaimAuction: (listingId: string) => void;
  onBidMarketAuction: (listingId: string) => boolean;
  onBuyoutMarketAuction: (listingId: string) => boolean;
  onClaimWonMarketAuction: (listingId: string) => void;
  onRefreshMarketAuctions: () => void;
  onBuyBlackMarket: (offer: BlackMarketOffer, opts?: { silent?: boolean }) => boolean;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onOpenAlchemy: () => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

const BULK_RARITY_RANK: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

export const ShopTab: React.FC<Props> = ({
  state,
  onSellItem,
  onNegotiate,
  onBuyMaterial,
  onBuyPotion,
  onFulfillSectOrder,
  onRefreshSectOrders,
  onBulkSellFreeItems,
  onBuyDailyKiosk,
  onBuyExchangeShop,
  onCreatePlayerAuction,
  onClaimAuction,
  onBidMarketAuction,
  onBuyoutMarketAuction,
  onClaimWonMarketAuction,
  onRefreshMarketAuctions,
  onBuyBlackMarket,
  onPatchAutomation,
  onOpenAlchemy,
  onToast,
}) => {
  const { nowTs: now } = useTick();
  const [mode, setMode] = useState<ShopMode>('counter');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(state.customers[0]?.id ?? null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [showEnhancedInRack, setShowEnhancedInRack] = useState(false);
  const [npcMatchOnly, setNpcMatchOnly] = useState(false);
  const [rackFilter, setRackFilter] = useState<EquipmentFilterState>(SHOP_RACK_BASELINE);
  const [bulkRarity, setBulkRarity] = useState<SafeBulkRarity>('rare');
  const [bulkPercent, setBulkPercent] = useState<BulkPercent>(100);
  const [autoOpen, setAutoOpen] = useState(false);

  const event = EVENT_MAP[state.eventId];
  const activeCustomer: Customer | undefined =
    state.customers.find((c) => c.id === selectedCustomerId) ?? state.customers[0];

  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  // Safe Display Rack: hides equipped, locked, AND +1+ enhanced items by default + unified filters + NPC Match!
  const sellableEntries = useMemo(() => {
    const base = state.inventory.filter(
      (it) =>
        !it.locked &&
        !it.equippedBy &&
        (showEnhancedInRack || (it.enhanceLevel ?? 0) === 0) &&
        (!npcMatchOnly || matchesShopCustomerPreference(it, activeCustomer)),
    );
    const sorted = filterAndSortEquipment(base, rackFilter, {
      cpMap,
      priceFn: (it) => (activeCustomer ? getShopOfferPrice(it, activeCustomer, state) : it.baseValue),
    });
    if (rackFilter.sortBy === 'price' && activeCustomer && !npcMatchOnly) {
      sorted.sort((a, b) => {
        const aM =
          (a.slot === activeCustomer.requestedSlot ? 2 : 0) +
          (activeCustomer.requestedSetId && a.setId === activeCustomer.requestedSetId ? 2 : 0);
        const bM =
          (b.slot === activeCustomer.requestedSlot ? 2 : 0) +
          (activeCustomer.requestedSetId && b.setId === activeCustomer.requestedSetId ? 2 : 0);
        return bM - aM || getShopOfferPrice(b, activeCustomer, state) - getShopOfferPrice(a, activeCustomer, state);
      });
    }
    return groupEquipmentDisplayEntries(sorted, rackFilter.stackDuplicates, cpMap);
  }, [activeCustomer, cpMap, npcMatchOnly, rackFilter, showEnhancedInRack, state]);

  // Bulk fast-sell preview (strictly +0, ★0, unequipped, unlocked)
  const bulkSellEstimate = useMemo(() => {
    const maxRank = BULK_RARITY_RANK[bulkRarity];
    const candidates = state.inventory.filter(
      (it) =>
        !it.locked &&
        !it.equippedBy &&
        (it.enhanceLevel ?? 0) === 0 &&
        (it.stars ?? 0) === 0 &&
        it.rarity !== 'mythic' &&
        (BULK_RARITY_RANK[it.rarity] ?? 9) <= maxRank,
    );
    if (candidates.length === 0) return { count: 0, totalGold: 0 };
    candidates.sort((a, b) => (cpMap.get(a.id) ?? 0) - (cpMap.get(b.id) ?? 0));
    const takeCount =
      bulkPercent >= 100 ? candidates.length : Math.max(1, Math.floor(candidates.length * (bulkPercent / 100)));
    const items = candidates.slice(0, takeCount);
    const rackMult = 1 + (state.upgrades.rack - 1) * 0.08;
    const repMult = 1 + Math.min(0.35, state.reputation / 400);
    const titleMult = 1 + (getActiveTitle(state)?.goldPct ?? 0) / 100;
    const buffMult = getActiveBuffEffects(state).shopPriceMult;
    const totalGold = items.reduce(
      (sum, it) =>
        sum +
        Math.max(
          10,
          Math.round(it.baseValue * getStarStatMultiplier(it.stars ?? 0) * rackMult * repMult * titleMult * buffMult),
        ),
      0,
    );
    return { count: items.length, totalGold };
  }, [bulkPercent, bulkRarity, cpMap, state]);

  const chosenItem: CraftedItem | undefined =
    sellableEntries.find((e) => e.item.id === selectedItemId || e.stackedIds.includes(selectedItemId ?? ''))?.item ??
    sellableEntries[0]?.item;

  const offerPrice =
    chosenItem && activeCustomer ? getShopOfferPrice(chosenItem, activeCustomer, state) : 0;

  const isExactMatch =
    !!chosenItem &&
    !!activeCustomer &&
    chosenItem.slot === activeCustomer.requestedSlot &&
    (!activeCustomer.requestedSetId || chosenItem.setId === activeCustomer.requestedSetId);

  const restockSec = Math.max(0, Math.ceil((state.blackMarket.nextRestockAt - now) / 1000));
  const restockLabel = `${Math.floor(restockSec / 60)}:${String(restockSec % 60).padStart(2, '0')}`;
  const settledUnclaimedCount = state.auction.listings.filter((l) => l.settled && !l.claimed).length;
  const wonMarketCount = (state.auction.marketListings ?? []).filter(
    (m) => m.settled && !m.claimed && m.highestBidder === state.workshopName,
  ).length;
  const auctionBadge = settledUnclaimedCount + wonMarketCount;

  const sectOrders = state.sectOrders ?? [];
  const allOrdersCompleted = sectOrders.length > 0 && sectOrders.every((o) => o.completed);
  const readyOrdersCount = sectOrders.filter(
    (o) => !o.completed && findMatchingSectOrderItems(state.inventory, o).length >= o.requiredQty,
  ).length;

  const handleSell = () => {
    if (!activeCustomer || !chosenItem) return;
    audioEngine.playCoins();
    const repGain = isExactMatch ? 6 : 2;
    onSellItem(activeCustomer.id, chosenItem.id, offerPrice, repGain);
    setSelectedItemId(null);
    onToast(`Terjual ${chosenItem.name} seharga ${offerPrice}g (+${repGain} Rep)!`, 'amber');
  };

  return (
    <div className="relative flex h-full w-full max-w-full flex-col gap-2 overflow-hidden min-h-0 min-w-0">
      {/* 5-Tab Symmetric Shop Navigation + Compact Auto & Alkimia Controls */}
      <div className="flex w-full min-w-0 items-center justify-between gap-1 shrink-0">
        <div className="grid flex-1 grid-cols-5 gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setMode('counter')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] lg:text-xs font-bold transition-all ${
              mode === 'counter'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Store className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Kasir &amp; Pesanan</span>
            {readyOrdersCount > 0 && (
              <span className="shrink-0 rounded-full bg-emerald-500 px-1 text-[8px] font-black text-black">{readyOrdersCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('kiosk')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] lg:text-xs font-bold transition-all ${
              mode === 'kiosk'
                ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Tag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Kios Harian</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('exchange')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] lg:text-xs font-bold transition-all ${
              mode === 'exchange'
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Award className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Toko Tukar</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('auction')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] lg:text-xs font-bold transition-all ${
              mode === 'auction'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Gavel className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Lelang</span>
            {auctionBadge > 0 && (
              <span className="shrink-0 rounded-full bg-emerald-500 px-1 text-[8px] font-black text-black">{auctionBadge}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('blackmarket')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-1 text-[10px] lg:text-xs font-bold transition-all ${
              mode === 'blackmarket'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Black Market</span>
          </button>
        </div>

        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAutoOpen((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-[10px] font-bold ${
              state.automation.autoShop
                ? 'border-emerald-400 bg-emerald-950/65 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-300'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Auto {state.automation.autoShop ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAlchemy}
            className="btn-murim-obsidian inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2 text-[10px] font-bold text-amber-200"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Alkimia</span>
          </button>

          {/* Compact Auto-Shop Popover */}
          {autoOpen && (
            <div className="obsidian-glass murim-ornate absolute right-0 top-10 z-40 w-60 rounded-2xl border border-amber-500/40 p-3 shadow-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold text-amber-200">Asisten Auto-Shop</span>
                <button type="button" onClick={() => setAutoOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onPatchAutomation({ autoShop: !state.automation.autoShop })}
                className={`min-h-[34px] w-full rounded-xl border text-xs font-bold ${
                  state.automation.autoShop
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-zinc-700 bg-black/60 text-zinc-300'
                }`}
              >
                Auto-Shop: {state.automation.autoShop ? 'AKTIF' : 'MATI'}
              </button>
              <label className="block space-y-0.5 text-[10px] text-zinc-400">
                <span>Strategi Negosiasi</span>
                <select
                  value={state.automation.autoShopStrategy}
                  onChange={(e) => onPatchAutomation({ autoShopStrategy: e.target.value as AutoShopStrategy })}
                  className="min-h-[32px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-100 outline-none"
                >
                  <option value="fast">Jual Cepat</option>
                  <option value="safe_surcharge">Tawar Aman (+25%)</option>
                  <option value="reputation">Kejar Reputasi (-15%)</option>
                </select>
              </label>
              <label className="block space-y-0.5 text-[10px] text-zinc-400">
                <span>Batas Rarity Aman</span>
                <select
                  value={state.automation.autoShopMaxRarity}
                  onChange={(e) =>
                    onPatchAutomation({ autoShopMaxRarity: e.target.value as SafeBulkRarity })
                  }
                  className="min-h-[32px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-100 outline-none"
                >
                  <option value="common">Maksimal Common</option>
                  <option value="rare">Maksimal Rare</option>
                  <option value="epic">Maksimal Epic</option>
                  <option value="legendary">Maksimal Legendary</option>
                </select>
              </label>
              <p className="text-[9px] text-emerald-300/90 leading-snug">
                Kecepatan: hingga <strong>25 item/siklus</strong> (CP terendah dulu · Mythic &amp; +1+ aman).
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Kasir & Pesanan Sekte */}
      {mode === 'counter' && (
        <div className="relative grid flex-1 w-full min-w-0 grid-cols-1 gap-2 overflow-hidden rounded-2xl border border-amber-500/30 md:grid-cols-[minmax(0,1fr)_235px] lg:grid-cols-[minmax(0,1fr)_295px] min-h-0">
          <img
            src="/assets/bg/bg_shop.webp"
            alt="Toko Senjata Murim"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-90"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a090d]/94 via-[#0a090d]/35 to-[#0a090d]/45" />
          <AmbientParticles variant="lantern" />

          {/* Main Stage: Queue + Papan Pesanan Sekte + Customer VN Counter */}
          <div className="relative z-10 flex flex-col justify-between gap-1.5 p-2 min-h-0 overflow-y-auto lg:overflow-hidden">
            {/* Customer Queue + Market Event */}
            <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
              {state.customers.map((c) => {
                const active = activeCustomer?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(c.id);
                      setSelectedItemId(null);
                    }}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 transition-all ${
                      active
                        ? 'border-amber-400 bg-amber-950/92 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                        : 'border-zinc-700/80 bg-black/85 hover:border-amber-500/50'
                    }`}
                  >
                    <img
                      src={c.portrait}
                      alt={c.name}
                      className="h-6 w-6 rounded-full border border-amber-400/70 object-cover bg-black"
                    />
                    <span className="text-[10px] font-bold text-[#f2ece1]">{c.name}</span>
                  </button>
                );
              })}
              {event && (
                <span
                  className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold"
                  style={{ color: event.color, borderColor: `${event.color}77`, backgroundColor: 'rgba(10,9,13,0.78)' }}
                >
                  <Sparkles className="h-2.5 w-2.5" /> {event.badge}
                </span>
              )}
            </div>

            {/* Papan Pesanan Sekte (3 Active Contracts filling the lantern-lit counter backdrop) */}
            <div className="obsidian-glass shrink-0 rounded-2xl border border-amber-500/40 bg-black/65 p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display text-[11px] font-bold text-amber-200">
                  <ScrollText className="h-3.5 w-3.5 text-amber-400" />
                  Papan Pesanan Sekte (3 Kontrak Aktif)
                </span>
                <button
                  type="button"
                  onClick={() => onRefreshSectOrders()}
                  className="btn-murim-obsidian inline-flex min-h-[24px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold text-amber-200"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  {allOrdersCompleted ? 'Kontrak Baru (Gratis)' : 'Refresh (120g)'}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {sectOrders.map((ord) => {
                  const matches = findMatchingSectOrderItems(state.inventory, ord);
                  const ready = !ord.completed && matches.length >= ord.requiredQty;
                  return (
                    <div
                      key={ord.id}
                      className={`flex flex-col justify-between gap-1 rounded-xl border px-2 py-1.5 text-[9px] ${
                        ord.completed
                          ? 'border-emerald-500/35 bg-emerald-950/25 opacity-75'
                          : ready
                            ? 'border-emerald-400/75 bg-emerald-950/35'
                            : 'border-amber-500/25 bg-black/55'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-bold text-amber-300">{ord.sectName}</span>
                          {ord.completed ? (
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                          ) : (
                            <span className={ready ? 'font-black text-emerald-300' : 'text-zinc-400'}>
                              {matches.length}/{ord.requiredQty}
                            </span>
                          )}
                        </div>
                        <div className="truncate font-semibold text-[#f2ece1]">{ord.title}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[8px] text-zinc-300">
                          <span className="text-amber-300">+{ord.rewardGold}g</span>
                          <span className="text-emerald-300">+{ord.rewardRep} Rep</span>
                          <span className="text-sky-300">+{ord.rewardSkillBooks} Kitab</span>
                          <span className="text-purple-300">+{ord.rewardAbyssCoins} Abyss</span>
                          {ord.rewardTransferScrolls > 0 && (
                            <span className="text-amber-200 font-bold">+{ord.rewardTransferScrolls} Gulungan</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => onFulfillSectOrder(ord.id)}
                        className={`min-h-[24px] w-full rounded-lg text-[9px] font-bold ${
                          ord.completed
                            ? 'bg-zinc-900 text-emerald-400'
                            : ready
                              ? 'btn-murim-jade'
                              : 'bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        {ord.completed ? 'Selesai ✓' : ready ? 'Serahkan' : 'Belum Cukup (+0)'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Visual Novel Customer Rising Behind Counter + Speech Bubble */}
            {activeCustomer && (
              <div className="flex flex-1 items-center sm:items-end justify-center gap-2.5 min-h-0 px-1">
                <div className="relative flex h-full max-h-[115px] sm:max-h-[195px] lg:max-h-[235px] items-end shrink-0">
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/4 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.28),transparent_72%)] blur-md" />
                  <div
                    className="relative h-full overflow-hidden rounded-t-full border-x border-t border-amber-400/40 bg-transparent px-1 pt-1 shadow-[0_-4px_24px_rgba(245,158,11,0.18)]"
                    style={{
                      WebkitMaskImage: 'linear-gradient(to top, transparent 0%, black 14%, black 92%, transparent 100%)',
                      maskImage: 'linear-gradient(to top, transparent 0%, black 14%, black 92%, transparent 100%)',
                    }}
                  >
                    <img
                      src={activeCustomer.portrait}
                      alt={activeCustomer.name}
                      className="h-full w-auto max-w-[95px] sm:max-w-[150px] lg:max-w-[185px] object-cover object-top mix-blend-lighten drop-shadow-[0_12px_28px_rgba(0,0,0,0.85)]"
                      style={{
                        WebkitMaskImage: 'radial-gradient(ellipse 80% 88% at 50% 45%, black 60%, transparent 100%)',
                        maskImage: 'radial-gradient(ellipse 80% 88% at 50% 45%, black 60%, transparent 100%)',
                      }}
                    />
                  </div>
                </div>

                {/* Speech Bubble */}
                <div className="obsidian-glass murim-ornate sm:mb-1 max-w-md flex-1 rounded-2xl border border-amber-400/55 p-2 sm:p-2.5 shadow-2xl space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="min-w-0">
                      <h3 className="font-display text-xs sm:text-sm font-bold text-amber-200 leading-tight truncate">
                        {activeCustomer.name}
                      </h3>
                      <span className="text-[9px] text-zinc-400 truncate block">{activeCustomer.title} · {activeCustomer.archetype}</span>
                    </div>
                    <span className="rounded-md border border-amber-500/40 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 shrink-0">
                      Cari: {SLOT_LABELS[activeCustomer.requestedSlot]}
                      {activeCustomer.requestedSetId ? ` · ${SET_MAP[activeCustomer.requestedSetId].name}` : ''}
                    </span>
                  </div>

                  <p className="text-[10px] sm:text-[11px] italic leading-snug text-zinc-100 line-clamp-2">
                    “{activeCustomer.dialogue}”
                  </p>

                  <div className="flex items-center gap-2 pt-0.5">
                    <span className="text-[9px] font-semibold text-zinc-400">Sabar</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/75 border border-zinc-800">
                      <div
                        className={`h-full transition-all duration-300 ${
                          activeCustomer.patience / activeCustomer.maxPatience > 0.5
                            ? 'bg-emerald-400'
                            : activeCustomer.patience / activeCustomer.maxPatience > 0.25
                              ? 'bg-amber-400'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(0, (activeCustomer.patience / activeCustomer.maxPatience) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-bold text-zinc-200">
                      {Math.round(activeCustomer.patience)}/{activeCustomer.maxPatience}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Mahogany Counter Offer Bar */}
            {activeCustomer && (
              <div className="obsidian-glass shrink-0 rounded-2xl border border-amber-500/40 p-2 shadow-2xl">
                {chosenItem ? (
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`rpg-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border p-1 ${RARITY_META[chosenItem.rarity].border}`}>
                        <ItemIcon icon={chosenItem.icon} tint={chosenItem.tint} alt={chosenItem.name} className="h-full w-full" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#f2ece1]">
                          {chosenItem.name} {chosenItem.enhanceLevel > 0 ? `+${chosenItem.enhanceLevel}` : ''}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span style={{ color: RARITY_META[chosenItem.rarity].color }}>{RARITY_META[chosenItem.rarity].label}</span>
                          <span className={isExactMatch ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                            {isExactMatch ? '★ Sesuai' : 'Alternatif'}
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-display text-sm font-black text-amber-300">
                            <Coins className="h-3.5 w-3.5" />{offerPrice.toLocaleString('id-ID')}g
                          </span>
                        </div>
                        <div className="truncate text-[9px] text-sky-300/95">
                          Cocok: {getEquipmentRecommendationPure(chosenItem).shortLabel}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1 sm:w-[290px] shrink-0">
                      <button
                        type="button"
                        onClick={handleSell}
                        className="btn-murim-gold inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-bold"
                      >
                        <Handshake className="h-3.5 w-3.5" />
                        <span>{isExactMatch ? 'Jual' : 'Tawar'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.surcharged}
                        onClick={() => onNegotiate(activeCustomer.id, 'surcharge')}
                        className="btn-murim-obsidian inline-flex min-h-[38px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-rose-200 disabled:opacity-40"
                      >
                        <TrendingUp className="h-3 w-3" /> +25%
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.discounted}
                        onClick={() => onNegotiate(activeCustomer.id, 'discount')}
                        className="btn-murim-obsidian inline-flex min-h-[38px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-emerald-200 disabled:opacity-40"
                      >
                        <Tag className="h-3 w-3" /> -15%
                      </button>
                      <button
                        type="button"
                        onClick={() => onNegotiate(activeCustomer.id, 'decline')}
                        className="btn-murim-obsidian inline-flex min-h-[38px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-zinc-300"
                      >
                        <ThumbsDown className="h-3 w-3" /> Tolak
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 py-1 text-xs text-zinc-300">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                    Tidak ada item bebas (+0) untuk dijual. Tempa item baru di Bengkel!
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Safe Display Rack (+0 only by default) + Jual Cepat Massal */}
          <aside className="relative z-10 flex flex-col gap-1.5 border-t border-amber-500/25 bg-[#0c0a10]/94 p-2 md:border-l md:border-t-0 min-h-0 overflow-hidden">
            <div className="flex items-center justify-between gap-1 px-0.5 shrink-0">
              <h3 className="font-display text-[11px] font-bold text-amber-200 truncate">
                Rak Pajang ({sellableEntries.length})
              </h3>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setNpcMatchOnly((v) => !v)}
                  title={
                    activeCustomer
                      ? `Tampilkan hanya ${SLOT_LABELS[activeCustomer.requestedSlot]} sesuai permintaan ${activeCustomer.name}`
                      : 'Filter sesuai permintaan NPC aktif'
                  }
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8px] font-bold transition-colors ${
                    npcMatchOnly
                      ? 'border-emerald-400 bg-emerald-600 text-black'
                      : 'border-emerald-500/45 bg-emerald-950/50 text-emerald-200 hover:border-emerald-400'
                  }`}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  <span>
                    Sesuai NPC{activeCustomer ? ` (${SLOT_LABELS[activeCustomer.requestedSlot]})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEnhancedInRack((v) => !v)}
                  title="Secara default item +1+ disembunyikan agar senjata utama tidak terjual tak sengaja"
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8px] font-bold ${
                    showEnhancedInRack
                      ? 'border-rose-400/70 bg-rose-950/60 text-rose-200'
                      : 'border-zinc-700 bg-zinc-900/80 text-zinc-400'
                  }`}
                >
                  {showEnhancedInRack ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                  {showEnhancedInRack ? '+1+' : '+0'}
                </button>
              </div>
            </div>

            <EquipmentFilterBar
              compact
              hideStatusFilter
              allowPriceSort
              value={rackFilter}
              onChange={setRackFilter}
              baseline={SHOP_RACK_BASELINE}
            />

            {/* Bulk Fast Sell Bar */}
            <div className="rounded-xl border border-amber-500/30 bg-black/60 p-1.5 space-y-1 shrink-0">
              <div className="flex items-center justify-between gap-1 text-[9px]">
                <span className="font-bold text-amber-200 inline-flex items-center gap-1">
                  <Zap className="h-2.5 w-2.5 text-amber-400" /> Jual Massal (+0 ★0)
                </span>
                <select
                  aria-label="Batas Rarity Jual Massal"
                  value={bulkRarity}
                  onChange={(e) => setBulkRarity(e.target.value as SafeBulkRarity)}
                  className="rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[9px] font-bold text-zinc-200 outline-none"
                >
                  <option value="common">≤ Common</option>
                  <option value="rare">≤ Rare</option>
                  <option value="epic">≤ Epic</option>
                  <option value="legendary">≤ Legendary</option>
                </select>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([25, 50, 75, 100] as BulkPercent[]).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setBulkPercent(pct)}
                    className={`min-h-[20px] rounded border text-[8px] font-bold transition-colors ${
                      bulkPercent === pct
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={bulkSellEstimate.count === 0}
                onClick={() => onBulkSellFreeItems(bulkRarity, bulkPercent)}
                className="btn-murim-gold min-h-[28px] w-full rounded-lg text-[9px] font-bold disabled:opacity-35"
              >
                {bulkSellEstimate.count > 0
                  ? `Jual ${bulkSellEstimate.count.toLocaleString('id-ID')} Item (+${bulkSellEstimate.totalGold.toLocaleString('id-ID')}g)`
                  : 'Tidak ada item (+0 ★0) cocok'}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
              <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
                {sellableEntries.map((entry) => {
                  const item = entry.item;
                  const price = activeCustomer ? getShopOfferPrice(item, activeCustomer, state) : item.baseValue;
                  const match = !!activeCustomer && item.slot === activeCustomer.requestedSlot;
                  return (
                    <ItemSlotTile
                      key={item.id}
                      item={item}
                      selected={chosenItem?.id === item.id || entry.stackedIds.includes(chosenItem?.id ?? '')}
                      onSelect={setSelectedItemId}
                      powerScore={entry.cp}
                      stackCount={entry.stackCount}
                      badgeText={`${price}g${match ? '★' : ''}`}
                      badgeTone={match ? 'emerald' : 'amber'}
                    />
                  );
                })}
                {sellableEntries.length === 0 && (
                  <div className="col-span-full py-6 text-center text-[10px] text-zinc-500">
                    {npcMatchOnly
                      ? `Tidak ada ${activeCustomer ? SLOT_LABELS[activeCustomer.requestedSlot] : 'item'} bebas cocok.`
                      : 'Rak kosong (item dipakai/terkunci/+1+ terlindungi).'}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mode 2: Kios Harian */}
      {mode === 'kiosk' && (
        <DailyKioskPanel
          state={state}
          onBuyDailyKiosk={onBuyDailyKiosk}
          onBuyMaterial={onBuyMaterial}
          onBuyPotion={onBuyPotion}
        />
      )}

      {/* Mode 3: Toko Tukar (Abyss Coins & Boss Medals) */}
      {mode === 'exchange' && (
        <ExchangeShopPanel state={state} onBuyExchangeShop={onBuyExchangeShop} />
      )}

      {/* Mode 4: MMO Auction House */}
      {mode === 'auction' && (
        <AuctionHousePanel
          state={state}
          now={now}
          onCreatePlayerAuction={onCreatePlayerAuction}
          onClaimAuction={onClaimAuction}
          onBidMarketAuction={onBidMarketAuction}
          onBuyoutMarketAuction={onBuyoutMarketAuction}
          onClaimWonMarketAuction={onClaimWonMarketAuction}
          onRefreshMarketAuctions={onRefreshMarketAuctions}
        />
      )}

      {/* Mode 5: Black Market */}
      {mode === 'blackmarket' && (
        <div className="obsidian-glass murim-ornate flex flex-1 flex-col rounded-2xl border border-emerald-500/30 p-3 min-h-0 overflow-hidden">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-emerald-300">Black Market — Pasar Gelap Murim</h3>
              <p className="text-[10px] text-zinc-400">Stabilizer, Reforge Essence, Bahan Langka &amp; Peti Suplai Misteri</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-xs font-bold text-emerald-200">
              <Clock className="h-3.5 w-3.5" />
              Restok {restockLabel}
            </div>
          </div>
          <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 min-h-0 content-start">
            {state.blackMarket.offers.map((offer) => (
              <div key={offer.id} className="rpg-slot flex flex-col justify-between rounded-xl border border-zinc-800 p-3">
                <div className="flex items-start gap-2.5">
                  <img
                    src={offer.icon}
                    alt={offer.label}
                    className={`h-11 w-11 shrink-0 object-contain rounded-lg bg-black/60 p-1 border border-zinc-700 ${offer.kind === 'star_seal' ? 'icon-star-seal-tint' : ''}`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-[#f2ece1]">{offer.label}</span>
                      {offer.badge && (
                        <span className="rounded bg-rose-900/70 px-1 py-0.2 text-[8px] font-bold text-rose-200">
                          {offer.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">{offer.desc}</p>
                    <div className="mt-1 text-[10px] text-zinc-300">Stok: <strong>{offer.stock}</strong></div>
                  </div>
                </div>
                <HoldRepeatButton
                  disabled={offer.stock <= 0 || state.gold < offer.price}
                  onAction={() => onBuyBlackMarket(offer, { silent: false })}
                  repeatBadgePrefix="×"
                  className={`mt-2 min-h-[38px] w-full rounded-xl text-xs font-bold transition-all ${
                    offer.stock <= 0
                      ? 'bg-zinc-900 text-zinc-500'
                      : state.gold >= offer.price
                        ? 'btn-murim-jade'
                        : 'bg-zinc-800 text-zinc-500'
                  }`}
                >
                  {offer.stock <= 0 ? 'Habis' : `Beli (${offer.price.toLocaleString('id-ID')}g)`}
                </HoldRepeatButton>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
