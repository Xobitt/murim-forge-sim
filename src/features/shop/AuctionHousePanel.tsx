import React, { useMemo, useState } from 'react';
import { Clock, Coins, Gavel, History, RefreshCw, Search, ShoppingBag, Tag } from 'lucide-react';
import {
  GEM_META,
  MATERIAL_MAP,
  MATERIALS,
  RARITY_META,
  formatDurationCompact,
} from '../../core/engine';
import {
  MAX_PLAYER_AUCTION_SLOTS,
  estimateFairValue,
} from '../../services/local/auctionService';
import { services } from '../../services';
import type { AuctionAssetKind, GameState, MarketCategory, MaterialId } from '../../core/types';
import { ItemIcon } from '../../components/ItemCard';

interface Props {
  state: GameState;
  now: number;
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
}

type AuctionSubTab = 'sell' | 'market' | 'history';

export const AuctionHousePanel: React.FC<Props> = ({
  state,
  now,
  onCreatePlayerAuction,
  onClaimAuction,
  onBidMarketAuction,
  onBuyoutMarketAuction,
  onClaimWonMarketAuction,
  onRefreshMarketAuctions,
}) => {
  const [subTab, setSubTab] = useState<AuctionSubTab>('market');
  const [sellKind, setSellKind] = useState<AuctionAssetKind>('equipment');
  const [selectedRef, setSelectedRef] = useState<string>('');
  const [matQty, setMatQty] = useState<number>(3);
  const [durationSec, setDurationSec] = useState<60 | 120 | 180>(60);
  const [customStart, setCustomStart] = useState<number>(0);
  const [customBuyout, setCustomBuyout] = useState<number>(0);

  const [marketCat, setMarketCat] = useState<'all' | MarketCategory>('all');
  const [search, setSearch] = useState('');

  const sellableEquips = useMemo(
    () => state.inventory.filter((i) => !i.locked && !i.equippedBy && ['epic', 'legendary', 'mythic'].includes(i.rarity)),
    [state.inventory],
  );
  const sellableGems = useMemo(() => state.gems.filter((g) => g.tier >= 3), [state.gems]);
  const sellableMats = useMemo(() => MATERIALS.filter((m) => (state.materials[m.id] ?? 0) >= 1), [state.materials]);

  // Compute selected asset & fair price
  const currentSellPayload = useMemo(() => {
    if (sellKind === 'equipment') {
      const it = sellableEquips.find((i) => i.id === selectedRef) ?? sellableEquips[0];
      if (!it) return null;
      const fair = estimateFairValue({ assetKind: 'equipment', item: it });
      return { kind: 'equipment' as const, id: it.id, label: it.name, fair, maxQty: 1 };
    }
    if (sellKind === 'gem') {
      const gm = sellableGems.find((g) => g.id === selectedRef) ?? sellableGems[0];
      if (!gm) return null;
      const fair = estimateFairValue({ assetKind: 'gem', gem: gm });
      return { kind: 'gem' as const, id: gm.id, label: `${GEM_META[gm.kind].name} T${gm.tier}`, fair, maxQty: 1 };
    }
    const mat = sellableMats.find((m) => m.id === selectedRef) ?? sellableMats[0];
    if (!mat) return null;
    const have = state.materials[mat.id] ?? 0;
    const qty = Math.max(1, Math.min(have, matQty));
    const fair = estimateFairValue({ assetKind: 'material', materialBundle: { materialId: mat.id, qty } });
    return { kind: 'material' as const, id: mat.id, label: `${mat.name} ×${qty}`, fair, maxQty: have, qty };
  }, [matQty, selectedRef, sellKind, sellableEquips, sellableGems, sellableMats, state.materials]);

  const effectiveStart = customStart > 0 ? customStart : currentSellPayload ? Math.round(currentSellPayload.fair * 0.9) : 100;
  const effectiveBuyout =
    customBuyout > effectiveStart
      ? customBuyout
      : currentSellPayload
        ? Math.round(currentSellPayload.fair * 1.45)
        : effectiveStart * 2;

  const vipInfo = services.billing.getVipInfo(state.vipPoints);
  const maxPlayerSlots = MAX_PLAYER_AUCTION_SLOTS + vipInfo.extraAuctionSlots;
  const activeTaxRate = vipInfo.auctionTaxRate;

  const activePlayerListings = state.auction.listings.filter((l) => !l.claimed);
  const marketListings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (state.auction.marketListings ?? [])
      .filter((m) => (marketCat === 'all' ? true : m.category === marketCat))
      .filter((m) => (!q ? true : m.title.toLowerCase().includes(q) || m.seller.toLowerCase().includes(q)));
  }, [marketCat, search, state.auction.marketListings]);

  const marketRefreshSec = Math.max(0, Math.ceil(((state.auction.marketNextRefreshAt ?? now) - now) / 1000));
  const settledSellCount = activePlayerListings.filter((l) => l.settled).length;
  const wonMarketCount = (state.auction.marketListings ?? []).filter((m) => m.settled && !m.claimed && m.highestBidder === state.workshopName).length;

  const handleSubmitListing = () => {
    if (!currentSellPayload) return;
    const ok = onCreatePlayerAuction({
      assetKind: currentSellPayload.kind,
      itemId: currentSellPayload.kind === 'equipment' ? currentSellPayload.id : undefined,
      gemId: currentSellPayload.kind === 'gem' ? currentSellPayload.id : undefined,
      materialId: currentSellPayload.kind === 'material' ? (currentSellPayload.id as MaterialId) : undefined,
      materialQty: currentSellPayload.kind === 'material' ? currentSellPayload.qty : undefined,
      startPrice: Math.max(10, effectiveStart),
      buyoutPrice: Math.max(effectiveStart + 10, effectiveBuyout),
      durationSec,
    });
    if (ok) {
      setCustomStart(0);
      setCustomBuyout(0);
    }
  };

  return (
    <div className="tab-enter flex flex-1 flex-col gap-2 overflow-hidden min-h-0">
      {/* Sub-navigation inside MMO Auction House */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('market')}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-[11px] font-bold ${
              subTab === 'market' ? 'border-purple-400 bg-purple-500/20 text-purple-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Bursa Lelang ({(state.auction.marketListings ?? []).length})
            {wonMarketCount > 0 && (
              <span className="rounded-full bg-emerald-500 px-1.5 text-[9px] text-black">{wonMarketCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sell')}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-[11px] font-bold ${
              subTab === 'sell' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Jual di Lelang ({activePlayerListings.length}/{maxPlayerSlots})
            {settledSellCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-[9px] text-black">{settledSellCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-[11px] font-bold ${
              subTab === 'history' ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Riwayat ({state.auction.history.length})
          </button>
        </div>

        <span className="text-[10px] text-zinc-400">
          Pajak pasar: <strong className="text-amber-300">{Math.round(activeTaxRate * 100)}%</strong> · Outbid kembali 100%
        </span>
      </div>

      {/* A. BURSA LELANG (BELI DARI BOT RIVAL) */}
      {subTab === 'market' && (
        <div className="obsidian-glass murim-ornate flex flex-1 flex-col gap-2 overflow-hidden rounded-2xl border border-purple-500/35 p-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {([
                ['all', 'Semua'],
                ['equipment', 'Equipment'],
                ['gem', 'Batu Roh'],
                ['material', 'Material'],
                ['shard', 'Shard'],
                ['potion', 'Elixir'],
              ] as const).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMarketCat(cat)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                    marketCat === cat ? 'border-purple-400 bg-purple-500/25 text-purple-200' : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari item / bot..."
                  className="min-h-[30px] w-36 rounded-lg border border-zinc-700 bg-black/70 pl-6 pr-2 text-[10px] text-zinc-100 outline-none focus:border-purple-400"
                />
              </div>
              <button
                type="button"
                onClick={onRefreshMarketAuctions}
                className="btn-murim-obsidian inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold"
                title={`Refresh otomatis dalam ${formatDurationCompact(marketRefreshSec)}`}
              >
                <RefreshCw className="h-3 w-3" /> 150g · {formatDurationCompact(marketRefreshSec)}
              </button>
            </div>
          </div>

          <div className="grid flex-1 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 min-h-0">
            {marketListings.map((m) => {
              const remSec = Math.max(0, Math.ceil((m.endsAt - now) / 1000));
              const isWinning = m.highestBidder === state.workshopName;
              const inc = Math.max(25, Math.round(m.startPrice * 0.1));
              const nextBidTotal = Math.min(m.buyoutPrice, m.currentBid + inc);
              const rMeta = RARITY_META[m.rarity];
              return (
                <div
                  key={m.id}
                  className={`flex flex-col justify-between gap-2 rounded-2xl border p-2.5 ${rMeta.bg} ${rMeta.border}`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="h-12 w-12 shrink-0 rounded-xl border border-zinc-700/80 bg-black/70 p-1">
                      <ItemIcon icon={m.icon} tint={m.tint ?? 'none'} alt={m.title} className="h-full w-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[#f2ece1]">{m.title}</div>
                      <div className="text-[9px] text-zinc-400">
                        Penjual: <strong className="text-purple-200">{m.seller}</strong> · {formatDurationCompact(remSec)}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px]">
                        <span className={isWinning ? 'font-bold text-emerald-300' : 'text-amber-300 font-bold'}>
                          Bid: {m.currentBid.toLocaleString('id-ID')}g
                        </span>
                        <span className="text-zinc-300">
                          BO: <strong>{m.buyoutPrice.toLocaleString('id-ID')}g</strong>
                        </span>
                      </div>
                      <div className="truncate text-[9px] text-zinc-400">
                        Tertinggi: <span className={isWinning ? 'text-emerald-300 font-bold' : ''}>{m.highestBidder}</span>
                      </div>
                    </div>
                  </div>

                  {m.settled ? (
                    isWinning ? (
                      <button
                        type="button"
                        onClick={() => onClaimWonMarketAuction(m.id)}
                        className="btn-murim-jade min-h-[34px] w-full rounded-xl text-[10px] font-bold"
                      >
                        Ambil Barang Menang!
                      </button>
                    ) : (
                      <div className="rounded-lg bg-black/50 py-1.5 text-center text-[10px] text-zinc-400">
                        Lelang berakhir · Diganti otomatis...
                      </div>
                    )
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={m.currentBid >= m.buyoutPrice}
                        onClick={() => onBidMarketAuction(m.id)}
                        className="btn-murim-obsidian min-h-[34px] rounded-lg text-[10px] font-bold text-sky-200 disabled:opacity-40"
                      >
                        <Gavel className="inline h-3 w-3 mr-1" />
                        Bid {nextBidTotal.toLocaleString('id-ID')}g
                      </button>
                      <button
                        type="button"
                        onClick={() => onBuyoutMarketAuction(m.id)}
                        className="btn-murim-gold min-h-[34px] rounded-lg text-[10px] font-bold"
                      >
                        Buyout ({m.buyoutPrice.toLocaleString('id-ID')}g)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {marketListings.length === 0 && (
              <div className="col-span-full py-10 text-center text-xs text-zinc-500">
                Tidak ada listing cocok di Bursa Lelang.
              </div>
            )}
          </div>
        </div>
      )}

      {/* B. JUAL DI LELANG (6 SLOT PEMAIN -> BOT BID/BUYOUT) */}
      {subTab === 'sell' && (
        <div className="grid flex-1 grid-cols-1 gap-2.5 overflow-hidden md:grid-cols-[1fr_1.05fr] min-h-0">
          <section className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-y-auto rounded-2xl border border-amber-500/30 p-3 min-h-0">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xs font-bold text-amber-200">Pasang Listing Baru</h3>
              <span className="text-[10px] text-zinc-400">
                Slot {activePlayerListings.length}/{MAX_PLAYER_AUCTION_SLOTS}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {([
                ['equipment', 'Equipment'],
                ['gem', 'Batu T3–T5'],
                ['material', 'Material'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setSellKind(k);
                    setSelectedRef('');
                    setCustomStart(0);
                    setCustomBuyout(0);
                  }}
                  className={`min-h-[30px] rounded-lg border text-[10px] font-bold ${
                    sellKind === k ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {sellKind === 'equipment' &&
                sellableEquips.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setSelectedRef(it.id);
                      setCustomStart(0);
                      setCustomBuyout(0);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg border p-1.5 text-left text-[10px] ${
                      (currentSellPayload?.id === it.id) ? 'border-amber-400 bg-amber-950/40' : 'border-zinc-800 bg-black/45'
                    }`}
                  >
                    <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-7 w-7 shrink-0" />
                    <span className="truncate font-bold text-zinc-100">
                      {it.name} {it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : ''}{(it.stars ?? 0) > 0 ? ` ★${it.stars}` : ''}
                    </span>
                    <span className="ml-auto shrink-0 text-amber-300" style={{ color: RARITY_META[it.rarity].color }}>
                      {RARITY_META[it.rarity].label}
                    </span>
                  </button>
                ))}
              {sellKind === 'gem' &&
                sellableGems.map((gm) => (
                  <button
                    key={gm.id}
                    type="button"
                    onClick={() => {
                      setSelectedRef(gm.id);
                      setCustomStart(0);
                      setCustomBuyout(0);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg border p-1.5 text-left text-[10px] ${
                      (currentSellPayload?.id === gm.id) ? 'border-amber-400 bg-amber-950/40' : 'border-zinc-800 bg-black/45'
                    }`}
                  >
                    <img src={GEM_META[gm.kind].icon} alt={gm.kind} className="h-6 w-6 object-contain" />
                    <span className="font-bold" style={{ color: GEM_META[gm.kind].color }}>
                      {GEM_META[gm.kind].name} T{gm.tier}{(gm.stars ?? 0) > 0 ? ` ★${gm.stars}` : ''}
                    </span>
                  </button>
                ))}
              {sellKind === 'material' &&
                sellableMats.map((mat) => (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => {
                      setSelectedRef(mat.id);
                      setCustomStart(0);
                      setCustomBuyout(0);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border p-1.5 text-left text-[10px] ${
                      (currentSellPayload?.id === mat.id) ? 'border-amber-400 bg-amber-950/40' : 'border-zinc-800 bg-black/45'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <img src={mat.icon} alt={mat.shortName} className="h-6 w-6 object-contain" />
                      <strong className="text-zinc-100">{mat.name}</strong>
                    </span>
                    <span className="text-amber-300 font-bold">×{state.materials[mat.id] ?? 0}</span>
                  </button>
                ))}
            </div>

            {currentSellPayload ? (
              <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-2.5 text-[10px]">
                {sellKind === 'material' && (
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-300">Jumlah Paket (maks {currentSellPayload.maxQty})</span>
                    <input
                      type="number"
                      min={1}
                      max={currentSellPayload.maxQty}
                      value={currentSellPayload.qty ?? 1}
                      onChange={(e) => setMatQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
                      className="w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-right font-bold text-amber-200"
                    />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-zinc-400">Harga Awal (Est: {currentSellPayload.fair}g)</span>
                    <input
                      type="number"
                      value={effectiveStart}
                      onChange={(e) => setCustomStart(Math.max(10, parseInt(e.target.value || '0', 10)))}
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-bold text-amber-300"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="text-zinc-400">Harga Buyout (Beli Langsung)</span>
                    <input
                      type="number"
                      value={effectiveBuyout}
                      onChange={(e) => setCustomBuyout(Math.max(effectiveStart + 10, parseInt(e.target.value || '0', 10)))}
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-bold text-emerald-300"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {([60, 120, 180] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDurationSec(sec)}
                      className={`min-h-[26px] rounded border font-bold ${
                        durationSec === sec ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                      }`}
                    >
                      {sec}d
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={activePlayerListings.length >= MAX_PLAYER_AUCTION_SLOTS}
                  onClick={handleSubmitListing}
                  className="btn-murim-gold min-h-[38px] w-full rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  Titip Jual "{currentSellPayload.label}"
                </button>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-zinc-500">
                Tidak ada aset {sellKind} bebas yang memenuhi syarat.
              </div>
            )}
          </section>

          {/* Active Player Listings */}
          <section className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/30 p-3 min-h-0">
            <h3 className="font-display text-xs font-bold text-amber-200">
              Listing Aktif ({activePlayerListings.length}/{maxPlayerSlots})
            </h3>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1 min-h-0">
              {activePlayerListings.map((auc) => {
                const remainSec = Math.max(0, Math.ceil((auc.endsAt - now) / 1000));
                const nm = auc.title ?? auc.item?.name ?? 'Item';
                const ico = auc.icon ?? auc.item?.icon ?? MATERIAL_MAP.iron_ore.icon;
                const sold = auc.settled && auc.sold !== false;
                const netGold = Math.max(0, auc.currentBid - Math.round(auc.currentBid * activeTaxRate));
                return (
                  <div key={auc.id} className="space-y-1.5 rounded-xl border border-amber-500/35 bg-black/55 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon icon={ico} tint={auc.tint ?? 'none'} alt={nm} className="h-9 w-9 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[#f2ece1]">{nm}</div>
                          <div className="text-[10px] text-amber-300 font-bold">
                            {sold ? 'LAKU: ' : 'Bid: '}
                            {auc.currentBid.toLocaleString('id-ID')}g ({auc.highestBidder})
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                        <Clock className="h-3 w-3" />
                        {auc.settled ? 'Selesai' : `${remainSec}d`}
                      </span>
                    </div>
                    <div className="max-h-14 overflow-y-auto rounded bg-black/65 p-1.5 text-[9px] space-y-0.5 text-zinc-300">
                      {auc.bids.slice(0, 4).map((b, i) => (
                        <div key={i}>
                          • <strong className="text-purple-300">{b.bidder}</strong> —{' '}
                          <strong className="text-amber-300">{b.amount.toLocaleString('id-ID')}g</strong>
                        </div>
                      ))}
                    </div>
                    {auc.settled && (
                      <button
                        type="button"
                        onClick={() => onClaimAuction(auc.id)}
                        className={`min-h-[36px] w-full rounded-xl text-xs font-bold ${
                          sold ? 'btn-murim-jade' : 'btn-murim-obsidian text-amber-200'
                        }`}
                      >
                        {sold
                          ? `Klaim ${netGold.toLocaleString('id-ID')}g (bersih pajak 5%)`
                          : 'Tarik Kembali Item (Tidak Terjual)'}
                      </button>
                    )}
                  </div>
                );
              })}
              {activePlayerListings.length === 0 && (
                <div className="py-10 text-center text-xs text-zinc-500">
                  Belum ada item yang dititipkan. Bot Top 50 akan menawar &amp; buyout otomatis!
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* C. RIWAYAT TRANSAKSI */}
      {subTab === 'history' && (
        <div className="obsidian-glass murim-ornate flex flex-1 flex-col overflow-hidden rounded-2xl border border-sky-500/30 p-3 min-h-0">
          <h3 className="mb-2 font-display text-xs font-bold text-sky-200">Riwayat Transaksi Pasar Lelang</h3>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-0">
            {state.auction.history.map((h) => (
              <div key={`${h.id}_${h.at}`} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/50 px-3 py-2 text-[11px]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded px-1.5 py-0.2 text-[8px] font-bold uppercase ${h.direction === 'buy' ? 'bg-purple-900/70 text-purple-200' : 'bg-emerald-900/70 text-emerald-200'}`}>
                      {h.direction === 'buy' ? 'BELI' : 'JUAL'}
                    </span>
                    <strong className="truncate text-[#f2ece1]">{h.itemName}</strong>
                  </div>
                  <div className="text-[9px] text-zinc-400">
                    {h.direction === 'buy' ? 'Menang Lelang / Buyout' : `Pembeli: ${h.winner}`}
                    {h.taxPaid ? ` · Pajak: ${h.taxPaid}g` : ''}
                  </div>
                </div>
                <span className="shrink-0 font-bold text-amber-300 inline-flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5" />
                  {h.soldPrice.toLocaleString('id-ID')}g
                </span>
              </div>
            ))}
            {state.auction.history.length === 0 && (
              <div className="py-10 text-center text-xs text-zinc-500">Belum ada riwayat transaksi lelang.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
