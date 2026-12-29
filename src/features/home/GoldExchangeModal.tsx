import React from 'react';
import { Clock, Coins, Gem, Gift, Sparkles, X } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  formatDurationCompact,
  getGoldExchangeClaimsForDate,
  getGoldExchangeOffersPure,
} from '../../core/engine';
import { services } from '../../services';

export const GoldExchangeModal: React.FC = () => {
  const { state, repLv, setModal, handleClaimGoldExchange } = useGame();
  const { nowTs } = useTick();

  const dailyKey = services.time.getDailyKey(nowTs);
  const resetSec = Math.ceil(services.time.getMsUntilDailyReset(nowTs) / 1000);
  const offers = getGoldExchangeOffersPure(repLv);
  const claims = getGoldExchangeClaimsForDate(state, dailyKey);
  const jade = state.jadeCurrency ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="obsidian-glass murim-ornate flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/45 shadow-2xl">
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
                <span className="font-semibold text-amber-300/90">Skala Reputasi Lv.{repLv}</span>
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

        {/* Current Balances Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-black/50 px-4 py-2 text-xs">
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

        {/* 4 Rep-Scaled Exchange Cards */}
        <div className="flex-1 overflow-y-auto p-3.5 min-h-0">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {offers.map((offer) => {
              const used = claims[offer.id] ?? 0;
              const remaining = Math.max(0, offer.dailyLimit - used);
              const soldOut = remaining <= 0;
              const canAfford = jade >= offer.jadeCost;
              const disabled = soldOut || !canAfford;

              return (
                <div
                  key={offer.id}
                  className={`relative flex flex-col justify-between gap-2.5 rounded-xl border p-3 ${
                    offer.isFree
                      ? 'border-emerald-400/55 bg-gradient-to-b from-emerald-950/35 to-black/65'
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
                              : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                          }`}
                        >
                          {offer.bonusLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[10px] text-zinc-400 leading-snug">{offer.subtitle}</p>
                    <div className="mt-2.5 flex items-baseline justify-between rounded-lg border border-amber-500/20 bg-black/55 px-2.5 py-2">
                      <span className="font-display text-base font-black text-amber-300">
                        +{offer.goldAmount.toLocaleString('id-ID')}g
                      </span>
                      <span className={`text-[10px] font-bold ${soldOut ? 'text-zinc-500' : 'text-zinc-300'}`}>
                        Sisa {remaining}/{offer.dailyLimit}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleClaimGoldExchange(offer.id)}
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
                      'Batas Harian Habis'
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
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-center text-[10px] text-zinc-400">
            Nominal Gold otomatis naik seiring Level Reputasi Bengkel. Giok Abadi gratis bisa dikumpulkan setiap hari dari Misi Harian &amp; Mingguan.
          </p>
        </div>
      </div>
    </div>
  );
};
