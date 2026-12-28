import React, { useMemo, useState } from 'react';
import { Coins, Handshake, ShieldAlert, Sparkles, Tag, ThumbsDown, TrendingUp, ShoppingBag } from 'lucide-react';
import { audioEngine } from '../game/audio';
import {
  EVENT_MAP,
  MATERIALS,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  getShopOfferPrice,
} from '../game/engine';
import type { CraftedItem, Customer, GameState, MaterialId } from '../types';
import { ItemCard, ItemIcon } from './ItemCard';

interface Props {
  state: GameState;
  onSellItem: (customerId: string, itemId: string, price: number, repDelta: number) => void;
  onNegotiate: (customerId: string, action: 'surcharge' | 'discount' | 'decline') => void;
  onBuyMaterial: (materialId: MaterialId, qty: number) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const ShopTab: React.FC<Props> = ({ state, onSellItem, onNegotiate, onBuyMaterial, onToast }) => {
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(state.customers[0]?.id ?? null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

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

  const handleSell = () => {
    if (!activeCustomer || !chosenItem) return;
    audioEngine.playCoins();
    const repGain = isExactMatch ? 6 : 2;
    onSellItem(activeCustomer.id, chosenItem.id, offerPrice, repGain);
    setSelectedItemId(null);
    onToast(`Terjual ${chosenItem.name} seharga ${offerPrice}g (+${repGain} Rep)!`, 'amber');
  };

  const handleBuyMat = (mid: MaterialId, qty: number, unitPrice: number) => {
    const total = unitPrice * qty;
    if (state.gold < total) {
      onToast('Gold tidak cukup untuk membeli material.', 'crimson');
      return;
    }
    audioEngine.playCoins();
    onBuyMaterial(mid, qty);
  };

  const buyableMaterials = MATERIALS.filter((m) => m.buyable);

  return (
    <div className="relative flex h-full flex-col gap-3 overflow-hidden min-h-0">
      {/* Main atmospheric shop panel */}
      <div className="relative grid flex-1 grid-cols-1 gap-3 overflow-hidden rounded-2xl border border-amber-500/25 lg:grid-cols-[1fr_360px] min-h-0">
        {/* Background image */}
        <img
          src="/assets/bg/bg_shop.png"
          alt="Toko Senjata Murim"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0b0f] via-[#0b0b0f]/65 to-[#0b0b0f]/45" />

        {/* Left: Customer Queue + Active Customer Negotiation */}
        <div className="relative z-10 flex flex-col gap-3 p-4 min-h-0 overflow-y-auto">
          {/* Customer Queue Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90 mr-1">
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
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 transition-all ${
                    active
                      ? 'border-amber-400 bg-amber-950/60 shadow-lg'
                      : 'border-zinc-700/70 bg-black/55 hover:border-amber-500/50'
                  }`}
                >
                  <img
                    src={c.portrait}
                    alt={c.name}
                    className="h-9 w-9 rounded-full border border-amber-400/50 object-cover bg-black"
                  />
                  <div className="text-left">
                    <div className="text-xs font-bold text-[#f2ece1]">{c.name}</div>
                    <div className="text-[10px] text-amber-300/80">{c.archetype}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Customer Card */}
          {activeCustomer ? (
            <div className="obsidian-glass flex flex-col gap-3 rounded-2xl border border-amber-500/35 p-4 shadow-2xl">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-400/60 bg-black shadow-xl">
                  <img src={activeCustomer.portrait} alt={activeCustomer.name} className="h-full w-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-amber-200">{activeCustomer.name}</h3>
                    <span className="rounded-full border border-amber-500/40 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      {activeCustomer.archetype}
                    </span>
                    <span className="text-[11px] text-zinc-400">{activeCustomer.title}</span>
                  </div>
                  <p className="mt-1 text-xs italic text-zinc-200">“{activeCustomer.dialogue}”</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-lg bg-black/50 px-2 py-1 text-zinc-200 border border-zinc-700">
                      Cari: <strong className="text-amber-300">{SLOT_LABELS[activeCustomer.requestedSlot]}</strong>
                    </span>
                    {activeCustomer.requestedSetId && (
                      <span
                        className="rounded-lg bg-black/50 px-2 py-1 font-semibold border border-zinc-700"
                        style={{ color: SET_MAP[activeCustomer.requestedSetId].color }}
                      >
                        Set {SET_MAP[activeCustomer.requestedSetId].name} (+20%)
                      </span>
                    )}
                    {event && (
                      <span
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold border"
                        style={{
                          color: event.color,
                          borderColor: `${event.color}66`,
                          backgroundColor: `${event.color}18`,
                        }}
                      >
                        <Sparkles className="h-3 w-3" />
                        {event.badge}
                      </span>
                    )}
                  </div>
                  {/* Patience bar */}
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[10px] font-semibold text-zinc-400 w-16">Kesabaran</span>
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
                    <span className="text-[10px] font-bold text-zinc-300">
                      {Math.round(activeCustomer.patience)}/{activeCustomer.maxPatience}
                    </span>
                  </div>
                </div>
              </div>

              {/* Chosen Item Offer + Actions */}
              {chosenItem ? (
                <div className="flex flex-col gap-3 rounded-xl border border-zinc-700/80 bg-black/45 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 shrink-0 rounded-lg border border-zinc-700 bg-black/60 p-1">
                        <ItemIcon icon={chosenItem.icon} tint={chosenItem.tint} alt={chosenItem.name} className="h-full w-full" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#f2ece1]">
                          {chosenItem.name} {chosenItem.enhanceLevel > 0 ? `+${chosenItem.enhanceLevel}` : ''}
                        </div>
                        <div className="text-[11px] flex items-center gap-1.5">
                          <span style={{ color: RARITY_META[chosenItem.rarity].color }}>
                            {RARITY_META[chosenItem.rarity].label}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className={isExactMatch ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                            {isExactMatch ? 'Sesuai Pesanan (+Bonus)' : 'Alternatif'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase text-zinc-400">Harga Tawaran</div>
                      <div className="font-display text-xl font-bold text-amber-300 flex items-center justify-end gap-1">
                        <Coins className="h-4 w-4" />
                        {offerPrice}g
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={handleSell}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 py-2 text-xs font-bold text-black hover:brightness-110 shadow-lg"
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      {isExactMatch ? 'Jual' : 'Tawar Alternatif'}
                    </button>
                    <button
                      type="button"
                      disabled={activeCustomer.surcharged}
                      onClick={() => onNegotiate(activeCustomer.id, 'surcharge')}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition-all ${
                        activeCustomer.surcharged
                          ? 'border-zinc-700 bg-zinc-900/50 text-zinc-500 cursor-not-allowed'
                          : 'border-rose-500/50 bg-rose-950/45 text-rose-200 hover:bg-rose-900/60'
                      }`}
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                      Naikkan +25%
                    </button>
                    <button
                      type="button"
                      disabled={activeCustomer.discounted}
                      onClick={() => onNegotiate(activeCustomer.id, 'discount')}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition-all ${
                        activeCustomer.discounted
                          ? 'border-zinc-700 bg-zinc-900/50 text-zinc-500 cursor-not-allowed'
                          : 'border-emerald-500/50 bg-emerald-950/45 text-emerald-200 hover:bg-emerald-900/60'
                      }`}
                    >
                      <Tag className="h-3.5 w-3.5" />
                      Diskon -15%
                    </button>
                    <button
                      type="button"
                      onClick={() => onNegotiate(activeCustomer.id, 'decline')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/70 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-700"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                      Tolak
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-black/45 p-4 text-xs text-zinc-300">
                  <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                  Tidak ada item bebas untuk dijual (item yang dikunci atau dipakai Hero disembunyikan). Tempa item baru di tab Bengkel Tempa!
                </div>
              )}
            </div>
          ) : null}

          {/* Supply Merchant strip */}
          <div className="obsidian-glass rounded-2xl border border-zinc-700/70 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <ShoppingBag className="h-3.5 w-3.5" />
              Pedagang Bahan Baku (Restok Cepat)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {buyableMaterials.map((mat) => (
                <div
                  key={mat.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-black/45 p-2"
                >
                  <div className="flex items-center gap-2">
                    <img src={mat.icon} alt={mat.name} className="h-7 w-7 object-contain" />
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-zinc-100">{mat.shortName}</div>
                      <div className="text-[10px] text-amber-300">{mat.buyPrice}g/unit</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => handleBuyMat(mat.id, 1, mat.buyPrice)}
                      className="rounded-lg bg-zinc-800 py-1 text-[10px] font-semibold text-zinc-200 hover:bg-amber-600 hover:text-black"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBuyMat(mat.id, 5, mat.buyPrice)}
                      className="rounded-lg bg-amber-950/70 border border-amber-500/40 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-600 hover:text-black"
                    >
                      +5
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Rack / Selectable Inventory Items */}
        <aside className="relative z-10 flex flex-col border-t border-amber-500/20 bg-black/60 p-3 backdrop-blur-md lg:border-l lg:border-t-0 min-h-0 overflow-hidden">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-amber-200">Rak Pajangan ({sellableItems.length})</h3>
            <span className="text-[10px] text-zinc-400">Pilih item untuk ditawarkan</span>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 min-h-0 content-start">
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
    </div>
  );
};
