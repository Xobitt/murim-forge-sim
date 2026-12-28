import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Clock,
  Coins,
  FlaskConical,
  Gavel,
  Handshake,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  ThumbsDown,
  TrendingUp,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  EVENT_MAP,
  MATERIALS,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  getShopOfferPrice,
} from '../../core/engine';
import type {
  AutomationSettings,
  AutoShopStrategy,
  BlackMarketOffer,
  CraftedItem,
  Customer,
  GameState,
  MaterialId,
} from '../../core/types';
import { ItemCard, ItemIcon } from '../../components/ItemCard';

type ShopMode = 'counter' | 'auction' | 'blackmarket';

interface Props {
  state: GameState;
  onSellItem: (customerId: string, itemId: string, price: number, repDelta: number) => void;
  onNegotiate: (customerId: string, action: 'surcharge' | 'discount' | 'decline') => void;
  onBuyMaterial: (materialId: MaterialId, qty: number) => void;
  onListAuction: (itemId: string, startPrice: number) => void;
  onClaimAuction: (listingId: string) => void;
  onBuyBlackMarket: (offer: BlackMarketOffer) => void;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onOpenAlchemy: () => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const ShopTab: React.FC<Props> = ({
  state,
  onSellItem,
  onNegotiate,
  onBuyMaterial,
  onListAuction,
  onClaimAuction,
  onBuyBlackMarket,
  onPatchAutomation,
  onOpenAlchemy,
  onToast,
}) => {
  const [mode, setMode] = useState<ShopMode>('counter');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(state.customers[0]?.id ?? null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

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

  const auctionCandidates = useMemo(
    () =>
      state.inventory.filter(
        (it) =>
          !it.locked &&
          !it.equippedBy &&
          (it.rarity === 'epic' || it.rarity === 'legendary' || it.rarity === 'mythic'),
      ),
    [state.inventory],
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
  const unsettledAuctions = state.auction.listings.filter((l) => !l.claimed);
  const settledUnclaimedCount = state.auction.listings.filter((l) => l.settled && !l.claimed).length;

  const handleSell = () => {
    if (!activeCustomer || !chosenItem) return;
    audioEngine.playCoins();
    const repGain = isExactMatch ? 6 : 2;
    onSellItem(activeCustomer.id, chosenItem.id, offerPrice, repGain);
    setSelectedItemId(null);
    onToast(`Terjual ${chosenItem.name} seharga ${offerPrice}g (+${repGain} Rep)!`, 'amber');
  };

  const handleBuyMat = (mid: MaterialId, qty: number, unitPrice: number) => {
    if (state.gold < unitPrice * qty) {
      onToast('Gold tidak cukup untuk membeli material.', 'crimson');
      return;
    }
    audioEngine.playCoins();
    onBuyMaterial(mid, qty);
  };

  const buyableMaterials = MATERIALS.filter((m) => m.buyable);

  return (
    <div className="relative flex h-full flex-col gap-2 overflow-hidden min-h-0">
      {/* Compact Shop Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMode('counter')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
            mode === 'counter'
              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
              : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Store className="h-3.5 w-3.5" />
          Meja Kasir
        </button>
        <button
          type="button"
          onClick={() => setMode('auction')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
            mode === 'auction'
              ? 'border-purple-400 bg-purple-500/20 text-purple-200'
              : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Gavel className="h-3.5 w-3.5" />
          Rumah Lelang
          {settledUnclaimedCount > 0 && (
            <span className="rounded-full bg-emerald-500 px-1.5 text-[10px] text-black">{settledUnclaimedCount}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMode('blackmarket')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
            mode === 'blackmarket'
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          Black Market
          <span className="text-[10px] text-zinc-400 ml-0.5">{restockLabel}</span>
        </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onPatchAutomation({ autoShop: !state.automation.autoShop })}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
              state.automation.autoShop
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-700 bg-black/50 text-zinc-400'
            }`}
          >
            <Bot className="h-3 w-3" />
            Auto-Shop: {state.automation.autoShop ? 'ON' : 'OFF'}
          </button>
          <select
            value={state.automation.autoShopStrategy}
            onChange={(e) => onPatchAutomation({ autoShopStrategy: e.target.value as AutoShopStrategy })}
            className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-[10px] text-zinc-200 outline-none"
          >
            <option value="fast">Jual Cepat</option>
            <option value="safe_surcharge">Tawar Aman</option>
            <option value="reputation">Kejar Rep</option>
          </select>
          <select
            value={state.automation.autoShopMaxRarity}
            onChange={(e) =>
              onPatchAutomation({ autoShopMaxRarity: e.target.value as 'common' | 'rare' | 'epic' })
            }
            className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-[10px] text-zinc-200 outline-none"
          >
            <option value="common">≤ Common</option>
            <option value="rare">≤ Rare</option>
            <option value="epic">≤ Epic</option>
          </select>
          <button
            type="button"
            onClick={onOpenAlchemy}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-950/40 px-2 text-[10px] font-bold text-amber-200 hover:bg-amber-900/60"
          >
            <FlaskConical className="h-3 w-3" />
            Alkimia
          </button>
        </div>
      </div>

      {/* Mode 1: Counter (Brighter lanterns/counter bg + larger expressive portraits) */}
      {mode === 'counter' && (
        <div className="relative grid flex-1 grid-cols-1 gap-2.5 overflow-hidden rounded-2xl border border-amber-500/25 md:grid-cols-[1fr_270px] lg:grid-cols-[1fr_340px] min-h-0">
          <img
            src="/assets/bg/bg_shop.png"
            alt="Toko Senjata Murim"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-75"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0b0f]/90 via-[#0b0b0f]/35 to-[#0b0b0f]/20" />

          <div className="relative z-10 flex flex-col gap-2.5 p-3 min-h-0 overflow-y-auto">
            {/* Customer Queue Strip */}
            <div className="flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5">
              <span className="shrink-0 rounded-lg bg-black/60 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                Antrean ({state.customers.length})
              </span>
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
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-2 py-1 transition-all ${
                      active
                        ? 'border-amber-400 bg-amber-950/75 shadow-lg'
                        : 'border-zinc-700/80 bg-black/60 hover:border-amber-500/50'
                    }`}
                  >
                    <img
                      src={c.portrait}
                      alt={c.name}
                      className="h-8 w-8 rounded-full border border-amber-400/60 object-cover bg-black"
                    />
                    <div className="text-left leading-tight">
                      <div className="text-[11px] font-bold text-[#f2ece1]">{c.name}</div>
                      <div className="text-[9px] text-amber-300/90">{c.archetype}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeCustomer && (
              <div className="obsidian-glass flex flex-col gap-2.5 rounded-2xl border border-amber-500/40 p-3 shadow-2xl">
                <div className="flex items-center gap-3">
                  <div className="relative h-24 w-24 lg:h-28 lg:w-28 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-black shadow-[0_0_25px_rgba(245,158,11,0.3)]">
                    <img src={activeCustomer.portrait} alt={activeCustomer.name} className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base lg:text-lg font-bold text-amber-200">{activeCustomer.name}</h3>
                      <span className="rounded-full border border-amber-500/40 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        {activeCustomer.archetype}
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-400">{activeCustomer.title}</div>
                    <p className="mt-1 text-xs italic text-zinc-100">“{activeCustomer.dialogue}”</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded-lg bg-black/55 px-2 py-0.5 text-zinc-200 border border-zinc-700">
                        Cari: <strong className="text-amber-300">{SLOT_LABELS[activeCustomer.requestedSlot]}</strong>
                      </span>
                      {activeCustomer.requestedSetId && (
                        <span
                          className="rounded-lg bg-black/55 px-2 py-0.5 font-semibold border border-zinc-700"
                          style={{ color: SET_MAP[activeCustomer.requestedSetId].color }}
                        >
                          {SET_MAP[activeCustomer.requestedSetId].name} +20%
                        </span>
                      )}
                      {event && (
                        <span
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-bold border"
                          style={{
                            color: event.color,
                            borderColor: `${event.color}66`,
                            backgroundColor: `${event.color}22`,
                          }}
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          {event.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-zinc-300">Sabar</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/60 border border-zinc-800">
                        <div
                          className={`h-full transition-all duration-300 ${
                            activeCustomer.patience / activeCustomer.maxPatience > 0.5
                              ? 'bg-emerald-500'
                              : activeCustomer.patience / activeCustomer.maxPatience > 0.25
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.max(0, (activeCustomer.patience / activeCustomer.maxPatience) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-zinc-200">
                        {Math.round(activeCustomer.patience)}/{activeCustomer.maxPatience}
                      </span>
                    </div>
                  </div>
                </div>

                {chosenItem ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-zinc-700/80 bg-black/55 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-10 w-10 shrink-0 rounded-lg border border-zinc-700 bg-black/60 p-0.5">
                          <ItemIcon icon={chosenItem.icon} tint={chosenItem.tint} alt={chosenItem.name} className="h-full w-full" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs lg:text-sm font-bold text-[#f2ece1]">
                            {chosenItem.name} {chosenItem.enhanceLevel > 0 ? `+${chosenItem.enhanceLevel}` : ''}
                          </div>
                          <div className="text-[10px] flex items-center gap-1.5">
                            <span style={{ color: RARITY_META[chosenItem.rarity].color }}>
                              {RARITY_META[chosenItem.rarity].label}
                            </span>
                            <span className={isExactMatch ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                              {isExactMatch ? '★ Sesuai' : 'Alternatif'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-display text-lg font-bold text-amber-300 flex items-center gap-1">
                          <Coins className="h-4 w-4" />
                          {offerPrice}g
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={handleSell}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 text-xs font-bold text-black hover:brightness-110 shadow-lg"
                      >
                        <Handshake className="h-3.5 w-3.5" />
                        {isExactMatch ? 'Jual' : 'Tawar'}
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.surcharged}
                        onClick={() => onNegotiate(activeCustomer.id, 'surcharge')}
                        className={`inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold ${
                          activeCustomer.surcharged
                            ? 'border-zinc-700 bg-zinc-900/50 text-zinc-500'
                            : 'border-rose-500/50 bg-rose-950/55 text-rose-200 hover:bg-rose-900/70'
                        }`}
                      >
                        <TrendingUp className="h-3.5 w-3.5" />
                        +25%
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.discounted}
                        onClick={() => onNegotiate(activeCustomer.id, 'discount')}
                        className={`inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold ${
                          activeCustomer.discounted
                            ? 'border-zinc-700 bg-zinc-900/50 text-zinc-500'
                            : 'border-emerald-500/50 bg-emerald-950/55 text-emerald-200 hover:bg-emerald-900/70'
                        }`}
                      >
                        <Tag className="h-3.5 w-3.5" />
                        -15%
                      </button>
                      <button
                        type="button"
                        onClick={() => onNegotiate(activeCustomer.id, 'decline')}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/80 text-[11px] font-semibold text-zinc-300 hover:bg-zinc-700"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Tolak
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-black/55 p-3 text-xs text-zinc-300">
                    <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                    Tidak ada item bebas untuk dijual. Tempa item baru di Bengkel!
                  </div>
                )}
              </div>
            )}

            {/* Quick Material Restock */}
            <div className="obsidian-glass rounded-2xl border border-zinc-700/70 p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                <ShoppingBag className="h-3.5 w-3.5" />
                Restok Bahan Baku
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {buyableMaterials.map((mat) => (
                  <div key={mat.id} className="flex flex-col gap-1 rounded-xl border border-zinc-800 bg-black/50 p-1.5">
                    <div className="flex items-center gap-1.5">
                      <img src={mat.icon} alt={mat.name} className="h-6 w-6 object-contain" />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[10px] font-semibold text-zinc-100">{mat.shortName}</div>
                        <div className="text-[9px] text-amber-300">{mat.buyPrice}g</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => handleBuyMat(mat.id, 1, mat.buyPrice)}
                        className="min-h-[28px] rounded bg-zinc-800 text-[10px] font-semibold text-zinc-200 hover:bg-amber-600 hover:text-black"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBuyMat(mat.id, 5, mat.buyPrice)}
                        className="min-h-[28px] rounded bg-amber-950/70 border border-amber-500/40 text-[10px] font-semibold text-amber-200 hover:bg-amber-600 hover:text-black"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Display Rack */}
          <aside className="relative z-10 flex flex-col border-t border-amber-500/20 bg-black/65 p-2.5 backdrop-blur-md md:border-l md:border-t-0 min-h-0 overflow-hidden">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="font-display text-xs lg:text-sm font-bold text-amber-200">Rak ({sellableItems.length})</h3>
              <span className="text-[9px] text-zinc-400">Ketuk item</span>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-1.5 overflow-y-auto pr-1 min-h-0 content-start">
              {sellableItems.map((item) => {
                const price = activeCustomer ? getShopOfferPrice(item, activeCustomer, state) : item.baseValue;
                const match = activeCustomer && item.slot === activeCustomer.requestedSlot;
                return (
                  <ItemCard
                    key={item.id}
                    item={item}
                    compact
                    selected={chosenItem?.id === item.id}
                    onClick={() => setSelectedItemId(item.id)}
                    footer={
                      <div
                        className={`mt-1 w-full rounded py-0.5 text-center text-[10px] font-bold ${
                          match ? 'bg-emerald-950/70 text-emerald-300' : 'bg-black/45 text-amber-300'
                        }`}
                      >
                        {price}g {match ? '★' : ''}
                      </div>
                    }
                  />
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* Mode 2: Rumah Lelang Murim (45s Real-Time AI Bidding War) */}
      {mode === 'auction' && (
        <div className="grid flex-1 grid-cols-1 gap-2.5 md:grid-cols-[1fr_1fr] min-h-0 overflow-hidden">
          <section className="obsidian-glass flex flex-col rounded-2xl border border-purple-500/30 p-3 min-h-0 overflow-hidden">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-purple-200">Titipkan Item (Epic / Legendary / Mythic)</h3>
                <p className="text-[10px] text-zinc-400">Kolektor AI bersaing 45 detik (hasil 1.5×–2.5× harga toko!)</p>
              </div>
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-0">
              {auctionCandidates.length > 0 ? (
                auctionCandidates.map((it) => {
                  const startPrice = Math.round(it.baseValue * (1 + it.enhanceLevel * 0.18));
                  return (
                    <div key={it.id} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/50 p-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-10 w-10 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#f2ece1]">
                            {it.name} {it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : ''}
                          </div>
                          <div className="text-[10px]" style={{ color: RARITY_META[it.rarity].color }}>
                            {RARITY_META[it.rarity].label} · Mulai {startPrice}g
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playGong('medium');
                          onListAuction(it.id, startPrice);
                        }}
                        className="min-h-[38px] shrink-0 rounded-xl bg-purple-600 px-3 text-xs font-bold text-white hover:bg-purple-500"
                      >
                        Lelang 45d
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-700 bg-black/35 p-6 text-center text-xs text-zinc-400">
                  Belum ada item <strong className="text-purple-300">Epic+</strong> bebas di inventori. Tempa atau buka Peti Relik di Black Market!
                </div>
              )}
            </div>
          </section>

          <section className="obsidian-glass flex flex-col rounded-2xl border border-amber-500/30 p-3 min-h-0 overflow-hidden">
            <h3 className="mb-2 font-display text-sm font-bold text-amber-200">
              Lelang Aktif ({unsettledAuctions.length})
            </h3>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
              {unsettledAuctions.map((auc) => {
                const remainSec = Math.max(0, Math.ceil((auc.endsAt - now) / 1000));
                return (
                  <div key={auc.id} className="rounded-xl border border-amber-500/35 bg-black/50 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon icon={auc.item.icon} tint={auc.item.tint} alt={auc.item.name} className="h-9 w-9 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#f2ece1]">{auc.item.name}</div>
                          <div className="text-[10px] text-amber-300 font-bold">
                            Bid Tertinggi: {auc.currentBid}g ({auc.highestBidder})
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-bold text-sky-300">
                        <Clock className="h-3 w-3" />
                        {auc.settled ? 'Selesai!' : `${remainSec}d`}
                      </span>
                    </div>
                    <div className="max-h-16 overflow-y-auto rounded bg-black/60 p-1.5 text-[10px] space-y-0.5 text-zinc-300">
                      {auc.bids.slice(0, 4).map((b, i) => (
                        <div key={i}>
                          • <strong className="text-purple-300">{b.bidder}</strong> menawar{' '}
                          <strong className="text-amber-300">{b.amount}g</strong>
                        </div>
                      ))}
                    </div>
                    {auc.settled && (
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playCoins();
                          onClaimAuction(auc.id);
                        }}
                        className="min-h-[40px] w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black hover:brightness-110"
                      >
                        Klaim Hasil Lelang ({auc.currentBid}g)
                      </button>
                    )}
                  </div>
                );
              })}
              {unsettledAuctions.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Belum ada lelang aktif saat ini.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Mode 3: Black Market */}
      {mode === 'blackmarket' && (
        <div className="obsidian-glass flex flex-1 flex-col rounded-2xl border border-emerald-500/30 p-3 min-h-0 overflow-hidden">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-emerald-300">Black Market — Pasar Gelap Murim</h3>
              <p className="text-[10px] text-zinc-400">Material langka, Enhancement Stabilizer (+10..+15), Reforge Essence & Peti Relik</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-xs font-bold text-emerald-200">
              <Clock className="h-3.5 w-3.5" />
              Restok {restockLabel}
            </div>
          </div>
          <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 min-h-0 content-start">
            {state.blackMarket.offers.map((offer) => (
              <div key={offer.id} className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-black/50 p-3">
                <div className="flex items-start gap-2.5">
                  <img src={offer.icon} alt={offer.label} className="h-11 w-11 shrink-0 object-contain rounded-lg bg-black/60 p-1 border border-zinc-700" />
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
                <button
                  type="button"
                  disabled={offer.stock <= 0 || state.gold < offer.price}
                  onClick={() => {
                    audioEngine.playCoins();
                    onBuyBlackMarket(offer);
                  }}
                  className={`mt-2 min-h-[40px] w-full rounded-xl text-xs font-bold transition-all ${
                    offer.stock <= 0
                      ? 'bg-zinc-900 text-zinc-500'
                      : state.gold >= offer.price
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-black hover:brightness-110'
                        : 'bg-zinc-800 text-zinc-500'
                  }`}
                >
                  {offer.stock <= 0 ? 'Habis' : `Beli (${offer.price}g)`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
