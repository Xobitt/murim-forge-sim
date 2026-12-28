import React, { useMemo, useState } from 'react';
import {
  Bot,
  Clock,
  Coins,
  FlaskConical,
  Gavel,
  Handshake,
  Package,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  ThumbsDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useTick } from '../../core/TickContext';
import {
  EVENT_MAP,
  MATERIALS,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  getShopOfferPrice,
} from '../../core/engine';
import type {
  AuctionAssetKind,
  AutomationSettings,
  AutoShopStrategy,
  BlackMarketOffer,
  CraftedItem,
  Customer,
  GameState,
  MaterialId,
} from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { AuctionHousePanel } from './AuctionHousePanel';

type ShopMode = 'counter' | 'auction' | 'blackmarket';

interface Props {
  state: GameState;
  onSellItem: (customerId: string, itemId: string, price: number, repDelta: number) => void;
  onNegotiate: (customerId: string, action: 'surcharge' | 'discount' | 'decline') => void;
  onBuyMaterial: (materialId: MaterialId, qty: number, opts?: { silent?: boolean }) => boolean;
  onListAuction: (itemId: string, startPrice: number) => void;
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

export const ShopTab: React.FC<Props> = ({
  state,
  onSellItem,
  onNegotiate,
  onBuyMaterial,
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
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);

  const event = EVENT_MAP[state.eventId];
  const activeCustomer: Customer | undefined =
    state.customers.find((c) => c.id === selectedCustomerId) ?? state.customers[0];

  const sellableItems = useMemo(
    () =>
      state.inventory
        .filter((it) => !it.locked && !it.equippedBy)
        .sort((a, b) => {
          if (!activeCustomer) return b.baseValue - a.baseValue;
          const aMatch =
            (a.slot === activeCustomer.requestedSlot ? 2 : 0) +
            (activeCustomer.requestedSetId && a.setId === activeCustomer.requestedSetId ? 2 : 0);
          const bMatch =
            (b.slot === activeCustomer.requestedSlot ? 2 : 0) +
            (activeCustomer.requestedSetId && b.setId === activeCustomer.requestedSetId ? 2 : 0);
          return bMatch - aMatch || b.baseValue - a.baseValue;
        }),
    [activeCustomer, state.inventory],
  );

  const chosenItem: CraftedItem | undefined =
    sellableItems.find((i) => i.id === selectedItemId) ?? sellableItems[0];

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

  const handleSell = () => {
    if (!activeCustomer || !chosenItem) return;
    audioEngine.playCoins();
    const repGain = isExactMatch ? 6 : 2;
    onSellItem(activeCustomer.id, chosenItem.id, offerPrice, repGain);
    setSelectedItemId(null);
    onToast(`Terjual ${chosenItem.name} seharga ${offerPrice}g (+${repGain} Rep)!`, 'amber');
  };

  const buyableMaterials = MATERIALS.filter((m) => m.buyable);

  return (
    <div className="relative flex h-full flex-col gap-2 overflow-hidden min-h-0">
      {/* Slim Shop Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('counter')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
              mode === 'counter'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Store className="h-3.5 w-3.5" /> Toko
          </button>
          <button
            type="button"
            onClick={() => setMode('auction')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
              mode === 'auction'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Gavel className="h-3.5 w-3.5" /> Lelang
            {auctionBadge > 0 && (
              <span className="rounded-full bg-emerald-500 px-1.5 text-[9px] text-black">{auctionBadge}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMode('blackmarket')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
              mode === 'blackmarket'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Black Market
            <span className="text-[9px] text-zinc-400">{restockLabel}</span>
          </button>
        </div>

        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMerchantOpen(true)}
            className="btn-murim-obsidian inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold text-amber-200"
          >
            <Package className="h-3.5 w-3.5 text-amber-300" />
            <span>Pedagang Bahan</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoOpen((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold ${
              state.automation.autoShop
                ? 'border-emerald-400 bg-emerald-950/65 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-300'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>Auto {state.automation.autoShop ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAlchemy}
            className="btn-murim-obsidian inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold text-amber-200"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Alkimia</span>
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
                    onPatchAutomation({ autoShopMaxRarity: e.target.value as 'common' | 'rare' | 'epic' })
                  }
                  className="min-h-[32px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-100 outline-none"
                >
                  <option value="common">Hanya Common</option>
                  <option value="rare">Maksimal Rare</option>
                  <option value="epic">Maksimal Epic</option>
                </select>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Visual-Novel / Shop Titans Counter */}
      {mode === 'counter' && (
        <div className="relative grid flex-1 grid-cols-1 gap-2 overflow-hidden rounded-2xl border border-amber-500/30 md:grid-cols-[1fr_240px] lg:grid-cols-[1fr_290px] min-h-0">
          <img
            src="/assets/bg/bg_shop.webp"
            alt="Toko Senjata Murim"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-90"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a090d]/92 via-[#0a090d]/28 to-[#0a090d]/15" />
          <AmbientParticles variant="lantern" />

          {/* Main Stage: Queue + Visual Novel Customer + Counter Offer */}
          <div className="relative z-10 flex flex-col justify-between gap-2 p-2.5 min-h-0 overflow-hidden">
            {/* Queue Portraits */}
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
                    className={`flex shrink-0 items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 transition-all backdrop-blur-md ${
                      active
                        ? 'border-amber-400 bg-amber-950/80 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                        : 'border-zinc-700/80 bg-black/65 hover:border-amber-500/50'
                    }`}
                  >
                    <img
                      src={c.portrait}
                      alt={c.name}
                      className="h-7 w-7 rounded-full border border-amber-400/70 object-cover bg-black"
                    />
                    <span className="text-[10px] font-bold text-[#f2ece1]">{c.name}</span>
                  </button>
                );
              })}
              {event && (
                <span
                  className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold backdrop-blur-md"
                  style={{ color: event.color, borderColor: `${event.color}77`, backgroundColor: 'rgba(10,9,13,0.78)' }}
                >
                  <Sparkles className="h-2.5 w-2.5" /> {event.badge}
                </span>
              )}
            </div>

            {/* Visual Novel Customer Rising Behind Counter + Speech Bubble */}
            {activeCustomer && (
              <div className="flex flex-1 items-center sm:items-end justify-center gap-2.5 min-h-0 px-1">
                <div className="relative flex h-full max-h-[130px] sm:max-h-[260px] lg:max-h-[310px] items-end shrink-0">
                  {/* Soft amber lantern rim halo behind character so portrait blends naturally into shop */}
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
                      className="h-full w-auto max-w-[105px] sm:max-w-[180px] lg:max-w-[235px] object-cover object-top mix-blend-lighten drop-shadow-[0_12px_28px_rgba(0,0,0,0.85)]"
                      style={{
                        WebkitMaskImage: 'radial-gradient(ellipse 80% 88% at 50% 45%, black 60%, transparent 100%)',
                        maskImage: 'radial-gradient(ellipse 80% 88% at 50% 45%, black 60%, transparent 100%)',
                      }}
                    />
                  </div>
                </div>

                {/* Speech Bubble */}
                <div className="obsidian-glass murim-ornate sm:mb-2 max-w-md flex-1 rounded-2xl border border-amber-400/55 p-2 sm:p-3 shadow-2xl space-y-1 sm:space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="min-w-0">
                      <h3 className="font-display text-xs sm:text-sm lg:text-base font-bold text-amber-200 leading-tight truncate">
                        {activeCustomer.name}
                      </h3>
                      <span className="text-[9px] text-zinc-400 truncate block">{activeCustomer.title} · {activeCustomer.archetype}</span>
                    </div>
                    <span className="rounded-md border border-amber-500/40 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 shrink-0">
                      Cari: {SLOT_LABELS[activeCustomer.requestedSlot]}
                      {activeCustomer.requestedSetId ? ` · ${SET_MAP[activeCustomer.requestedSetId].name}` : ''}
                    </span>
                  </div>

                  <p className="text-[10px] sm:text-[11px] lg:text-xs italic leading-snug text-zinc-100 line-clamp-2">
                    “{activeCustomer.dialogue}”
                  </p>

                  {/* Slim Patience Bar */}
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

            {/* Mahogany Counter Offer Bar (1 sculpted primary CTA + 3 soft secondary actions) */}
            {activeCustomer && (
              <div className="obsidian-glass shrink-0 rounded-2xl border border-amber-500/40 p-2.5 shadow-2xl">
                {chosenItem ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`rpg-slot flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border p-1 ${RARITY_META[chosenItem.rarity].border}`}>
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
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 sm:w-[300px] shrink-0">
                      <button
                        type="button"
                        onClick={handleSell}
                        className="btn-murim-gold inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl text-xs font-bold"
                      >
                        <Handshake className="h-3.5 w-3.5" />
                        <span>{isExactMatch ? 'Jual' : 'Tawar'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.surcharged}
                        onClick={() => onNegotiate(activeCustomer.id, 'surcharge')}
                        className="btn-murim-obsidian inline-flex min-h-[40px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-rose-200 disabled:opacity-40"
                      >
                        <TrendingUp className="h-3 w-3" /> +25%
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.discounted}
                        onClick={() => onNegotiate(activeCustomer.id, 'discount')}
                        className="btn-murim-obsidian inline-flex min-h-[40px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-emerald-200 disabled:opacity-40"
                      >
                        <Tag className="h-3 w-3" /> -15%
                      </button>
                      <button
                        type="button"
                        onClick={() => onNegotiate(activeCustomer.id, 'decline')}
                        className="btn-murim-obsidian inline-flex min-h-[40px] items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold text-zinc-300"
                      >
                        <ThumbsDown className="h-3 w-3" /> Tolak
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 py-1 text-xs text-zinc-300">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                    Tidak ada item bebas untuk dijual. Tempa item baru di Bengkel!
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Square Icon-First Display Rack */}
          <aside className="relative z-10 flex flex-col border-t border-amber-500/25 bg-black/70 p-2 backdrop-blur-md md:border-l md:border-t-0 min-h-0 overflow-hidden">
            <div className="mb-1.5 flex items-center justify-between px-0.5">
              <h3 className="font-display text-[11px] font-bold text-amber-200">Rak Pajang ({sellableItems.length})</h3>
              <span className="text-[9px] text-zinc-400">Ketuk item</span>
            </div>
            <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
              <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
                {sellableItems.map((item) => {
                  const price = activeCustomer ? getShopOfferPrice(item, activeCustomer, state) : item.baseValue;
                  const match = !!activeCustomer && item.slot === activeCustomer.requestedSlot;
                  return (
                    <ItemSlotTile
                      key={item.id}
                      item={item}
                      selected={chosenItem?.id === item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      badgeBottom={
                        <span
                          className={`rounded px-1 text-[8px] font-bold ${
                            match ? 'bg-emerald-950/95 text-emerald-300 border border-emerald-500/50' : 'bg-black/90 text-amber-300'
                          }`}
                        >
                          {price}g{match ? '★' : ''}
                        </span>
                      }
                    />
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mode 2: MMO Auction House */}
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

      {/* Mode 3: Black Market */}
      {mode === 'blackmarket' && (
        <div className="obsidian-glass murim-ornate flex flex-1 flex-col rounded-2xl border border-emerald-500/30 p-3 min-h-0 overflow-hidden">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-emerald-300">Black Market — Pasar Gelap Murim</h3>
              <p className="text-[10px] text-zinc-400">Segel Bintang, Stabilizer, Reforge Essence &amp; Peti Relik</p>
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

      {/* Slide-out Pedagang Bahan Modal/Drawer */}
      {merchantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/70 backdrop-blur-sm">
          <div className="obsidian-glass murim-ornate flex h-full w-full max-w-sm flex-col border-l border-amber-500/40 p-3.5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-amber-500/25 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-200">Pedagang Bahan Baku</h3>
                <p className="text-[10px] text-zinc-400">Tekan &amp; tahan +1 / +5 untuk beli cepat</p>
              </div>
              <button
                type="button"
                onClick={() => setMerchantOpen(false)}
                className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between rounded-lg border border-amber-500/30 bg-black/50 px-3 py-1.5 text-xs">
              <span className="text-zinc-400">Gold Tersedia</span>
              <strong className="inline-flex items-center gap-1 text-amber-300">
                <Coins className="h-3.5 w-3.5" />{state.gold.toLocaleString('id-ID')}g
              </strong>
            </div>
            <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
              {buyableMaterials.map((mat) => (
                <div key={mat.id} className="rpg-slot flex items-center justify-between gap-2 rounded-xl border border-zinc-800 p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={mat.icon} alt={mat.name} className="h-10 w-10 shrink-0 object-contain" />
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-xs font-bold text-[#f2ece1]">{mat.name}</div>
                      <div className="text-[10px] text-zinc-400">
                        Milik: <strong className="text-emerald-300">{state.materials[mat.id] ?? 0}</strong> ·{' '}
                        <span className="text-amber-300">{mat.buyPrice}g</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <HoldRepeatButton
                      disabled={state.gold < mat.buyPrice}
                      onAction={() => onBuyMaterial(mat.id, 1, { silent: true })}
                      className="btn-murim-obsidian min-h-[34px] rounded-lg px-2.5 text-[10px] font-bold disabled:opacity-40"
                    >
                      +1
                    </HoldRepeatButton>
                    <HoldRepeatButton
                      disabled={state.gold < mat.buyPrice * 5}
                      onAction={() => onBuyMaterial(mat.id, 5, { silent: true })}
                      repeatBadgePrefix="×"
                      className="btn-murim-gold min-h-[34px] rounded-lg px-2.5 text-[10px] font-bold disabled:opacity-40"
                    >
                      +5
                    </HoldRepeatButton>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
