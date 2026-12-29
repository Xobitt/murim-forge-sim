import React from 'react';
import { Clock, Coins, Gem, Gift, Infinity as InfinityIcon, Sparkles, TrendingUp, X } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  formatDurationCompact,
  getGoldExchangeClaimsForDate,
  getGoldExchangeOffersPure,
  getGoldExchangeScaleMetaPure,
} from '../../core/engine';
import { QuantityActionControl } from '../../components/QuantityActionControl';
import { services } from '../../services';

export const GoldExchangeModal: React.FC = () => {
  const { state, repLv, setModal, handleClaimGoldExchange } = useGame();
  const { nowTs } = useTick();

  const dailyKey = services.time.getDailyKey(nowTs);
  const resetSec = Math.ceil(services.time.getMsUntilDailyReset(nowTs) / 1000);
  const abyssMaxFloor = Math.max(0, state.abyssTower?.highestFloor ?? 0);
  const scaleMeta = getGoldExchangeScaleMetaPure(repLv, abyssMaxFloor);
  const offers = getGoldExchangeOffersPure(repLv, abyssMaxFloor);
  const claims = getGoldExchangeClaimsForDate(state, dailyKey);
  const jade = state.jadeCurrency ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="obsidian-glass murim-ornate flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-500/45 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/25 bg-gradient-to-r from-[#1a130b] via-[#221811] to-[#120d16] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rpg-slot flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 text-amber-300">
              <Coins className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-amber-200 truncate">
                Tukar Giok Abadi → Gold
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300/95">
                  <TrendingUp className="h-3 w-3 text-amber-400" />
                  Skala Aktif: Rep Lv.{repLv} × Abyss Lt.{abyssMaxFloor} (+{scaleMeta.abyssBonusPct}%) · Naik Level = Gold Lebih Besar!
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Clock className="h-3 w-3" />
                  Reset 00:00 ({formatDurationCompact(resetSec)})
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModal('goldExchange', false)}
            aria-label="Tutup Tukar Gold"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/80 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Scale Preview + Balances Strip */}
        <div className="flex flex-col gap-1.5 border-b border-zinc-800/80 bg-black/55 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center gap-1.5 font-black text-amber-300">
                <Coins className="h-4 w-4 text-amber-400" />
                <span>{state.gold.toLocaleString('id-ID')}g</span>
              </div>
              <div className="inline-flex items-center gap-1.5 font-black text-emerald-300">
                <Gem className="h-4 w-4 text-emerald-400" />
                <span>{jade.toLocaleString('id-ID')} Giok</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setModal('goldExchange', false);
                setModal('topUp', true);
              }}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-950/50 px-2.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-900/60"
            >
              <Sparkles className="h-3 w-3" />
              Isi Giok Abadi
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-500/25 bg-amber-950/20 px-2.5 py-1 text-[10px] text-amber-100/90">
            <span>
              <strong className="text-amber-300">+1 Reputasi:</strong> +{scaleMeta.nextRepDeltaPct}% Gold{' '}
              <span className="text-zinc-400">(+{scaleMeta.nextRepStandardGain.toLocaleString('id-ID')}g/pkt Standar)</span>
            </span>
            <span className="text-zinc-600">|</span>
            <span>
              <strong className="text-sky-300">+10 Lt. Abyss:</strong> +{scaleMeta.nextAbyss10DeltaPct}% Gold{' '}
              <span className="text-zinc-400">(+{scaleMeta.nextAbyss10StandardGain.toLocaleString('id-ID')}g/pkt Standar)</span>
            </span>
          </div>
        </div>

        {/* 4 Rep + Abyss Scaled Exchange Cards */}
        <div className="flex-1 overflow-y-auto p-3.5 min-h-0">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {offers.map((offer) => {
              const used = claims[offer.id] ?? 0;
              const isUnlimited = Boolean(offer.isUnlimited);
              const remaining = isUnlimited ? Infinity : Math.max(0, offer.dailyLimit - used);
              const soldOut = !isUnlimited && remaining <= 0;
              const canAfford = jade >= offer.jadeCost;
              const disabled = soldOut || !canAfford;
              const maxAffordableQty = offer.jadeCost > 0 ? Math.floor(jade / offer.jadeCost) : 1;

              return (
                <div
                  key={offer.id}
                  className={`relative flex flex-col justify-between gap-2.5 rounded-xl border p-3 ${
                    offer.isFree
                      ? 'border-emerald-400/55 bg-gradient-to-b from-emerald-950/35 to-black/65'
                      : isUnlimited
                        ? 'border-sky-400/55 bg-gradient-to-b from-sky-950/30 to-black/65'
                        : offer.id === 'ge_imperial'
                          ? 'border-amber-400/60 bg-gradient-to-b from-amber-950/35 to-black/65'
                          : 'border-zinc-700/80 bg-black/55'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {offer.isFree ? (
                          <Gift className="h-4 w-4 shrink-0 text-emerald-300" />
                        ) : isUnlimited ? (
                          <InfinityIcon className="h-4 w-4 shrink-0 text-sky-300" />
                        ) : (
                          <Coins className="h-4 w-4 shrink-0 text-amber-400" />
                        )}
                        <h3 className="text-xs font-bold text-[#f2ece1] truncate">{offer.title}</h3>
                      </div>
                      {offer.bonusLabel && (
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase ${
                            offer.isFree
                              ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                              : isUnlimited
                                ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                                : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                          }`}
                        >
                          {offer.bonusLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[10px] text-zinc-400 leading-snug">{offer.subtitle}</p>

                    {/* Gold yield + Always-visible Jade price + Quota */}
                    <div className="mt-2 rounded-lg border border-amber-500/20 bg-black/55 px-2.5 py-2 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-base font-black text-amber-300">
                          +{offer.goldAmount.toLocaleString('id-ID')}g
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                            offer.isFree
                              ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                              : 'border-emerald-500/35 bg-zinc-900/90 text-emerald-300'
                          }`}
                        >
                          <Gem className="h-3 w-3 text-emerald-400" />
                          {offer.jadeCost === 0 ? '0 Giok' : `${offer.jadeCost} Giok`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">
                          {isUnlimited ? 'Harga tetap • hasil ikut level' : 'Paket bonus harian'}
                        </span>
                        <span
                          className={`font-bold ${
                            isUnlimited
                              ? 'text-sky-300'
                              : soldOut
                                ? 'text-zinc-500'
                                : 'text-zinc-300'
                          }`}
                        >
                          {isUnlimited
                            ? `Tanpa Batas${used > 0 ? ` (${used}× hari ini)` : ''}`
                            : `Sisa ${remaining}/${offer.dailyLimit}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isUnlimited ? (
                    <QuantityActionControl
                      compact
                      presetMode="fixed"
                      maxQty={maxAffordableQty}
                      maxCap={99_999}
                      variant="gold"
                      ariaLabelPrefix="Jumlah Paket Tukar Standar"
                      onExecute={(qty) => handleClaimGoldExchange(offer.id, qty)}
                      formatActionLabel={(qty, isOver) =>
                        isOver || maxAffordableQty <= 0
                          ? `Giok Kurang (${(qty * offer.jadeCost).toLocaleString('id-ID')} Giok)`
                          : `Tukar ×${qty.toLocaleString('id-ID')} (${(qty * offer.jadeCost).toLocaleString('id-ID')} Giok)`
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleClaimGoldExchange(offer.id, 1)}
                      className={`inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-transform active:translate-y-[1px] ${
                        soldOut
                          ? 'border border-zinc-800 bg-zinc-900/80 text-zinc-500 cursor-not-allowed'
                          : !canAfford
                            ? 'border border-rose-500/40 bg-rose-950/35 text-rose-300 cursor-not-allowed'
                            : offer.isFree
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-black hover:brightness-110'
                              : 'btn-murim-gold text-black'
                      }`}
                    >
                      {soldOut ? (
                        `Batas Harian Habis (${offer.jadeCost === 0 ? '0 Giok' : `${offer.jadeCost} Giok`})`
                      ) : offer.isFree ? (
                        <>
                          <Gift className="h-3.5 w-3.5" />
                          Klaim Gratis (0 Giok)
                        </>
                      ) : (
                        <>
                          <Gem className="h-3.5 w-3.5" />
                          Tukar {offer.jadeCost} Giok
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-center text-[10px] text-zinc-400">
            Harga Giok tetap sama di semua level — naikkan Reputasi Bengkel &amp; Lantai Menara Abyss agar hasil Gold terus melonjak!
          </p>
        </div>
      </div>
    </div>
  );
};
