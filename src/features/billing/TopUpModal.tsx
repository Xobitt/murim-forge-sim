import React, { useState } from 'react';
import { Check, Clock, Crown, Gem, ShieldCheck, ShoppingBag, Sparkles, X } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import { HEROES, getTodayKey } from '../../core/engine';
import { services } from '../../services';
import type { BillingProductDef } from '../../core/types';

export const TopUpModal: React.FC = () => {
  const g = useGame();
  const { nowTs } = useTick();
  const { state, vipInfo } = g;

  const [subTab, setSubTab] = useState<'topup' | 'jadeshop'>('topup');
  const [confirmProd, setConfirmProd] = useState<BillingProductDef | null>(null);
  const [chosenHeroId, setChosenHeroId] = useState<string>('kael');

  const todayKey = getTodayKey();
  const catalog = services.billing.getCatalog();
  const jadeShop = services.billing.getJadeShopCatalog();
  const resetInfo = services.billing.getDailyResetCountdown(nowTs);
  const dailyShopCounts =
    state.dailyJadeShopClaims?.dateKey === todayKey ? state.dailyJadeShopClaims.counts : {};

  const vipPct = vipInfo.nextThreshold
    ? Math.min(100, Math.round((vipInfo.points / vipInfo.nextThreshold) * 100))
    : 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="obsidian-glass murim-ornate flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-emerald-400/50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-emerald-500/25 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="rpg-slot flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/60 text-emerald-300">
              <Gem className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-emerald-200">
                Paviliun Top-Up &amp; Toko Giok Abadi
              </h2>
              <p className="text-[10px] text-zinc-400">
                <strong className="text-emerald-300">Mode Simulasi Offline — Paket Giok Tanpa Batas</strong> · Reset Bundel{' '}
                <span className="font-mono text-amber-300">{resetInfo.label}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-950/60 px-2.5 py-1 text-xs font-black text-emerald-200">
              <Gem className="h-3.5 w-3.5 text-emerald-300" />
              {(state.jadeCurrency ?? 0).toLocaleString('id-ID')}
            </div>
            <button
              type="button"
              onClick={() => g.setModal('topUp', false)}
              className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Patron / VIP Milestone Bar */}
        <div className="border-b border-zinc-800/80 bg-black/45 px-4 py-2 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-200">
              <Crown className="h-3.5 w-3.5 text-amber-400" />
              Patron Lv.{vipInfo.level} — {vipInfo.name}
              {state.monthlyPassDaysLeft > 0 && (
                <span className="ml-1 rounded-full border border-rose-400/60 bg-rose-950/60 px-1.5 py-0.2 text-[9px] text-rose-200">
                  Kartu Bulanan: {state.monthlyPassDaysLeft}h
                </span>
              )}
            </span>
            <span className="text-[10px] text-zinc-300">
              {vipInfo.points} / {vipInfo.nextThreshold ?? vipInfo.points} Poin
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-400 transition-all duration-300"
              style={{ width: `${vipPct}%` }}
            />
          </div>
          <div className="text-[9px] text-emerald-300/90">Bonus aktif: {vipInfo.perkLabel}</div>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-zinc-800/80 bg-black/35 p-2">
          <button
            type="button"
            onClick={() => setSubTab('topup')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
              subTab === 'topup'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Top-Up Giok Abadi (Bebas)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('jadeshop')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
              subTab === 'jadeshop'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Toko Giok Abadi
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {subTab === 'topup' ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.map((p) => {
                const canBuy = services.billing.canPurchaseToday(state, p.id, todayKey);
                const isFirst = p.firstTimeDouble && !(state.firstTimeTopUpIds ?? []).includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`rpg-slot relative flex flex-col justify-between gap-2.5 rounded-2xl border p-3 transition-all ${
                      canBuy ? 'hover:brightness-110' : 'opacity-65'
                    }`}
                    style={{ borderColor: `${p.accentColor}66` }}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-display text-xs font-bold" style={{ color: p.accentColor }}>
                          {p.title}
                        </span>
                        {p.badge && (
                          <span
                            className="rounded px-1.5 py-0.2 text-[8px] font-black text-black shrink-0"
                            style={{ backgroundColor: p.accentColor }}
                          >
                            {p.badge}
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline gap-1.5">
                        <Gem className="h-4 w-4 text-emerald-300 self-center" />
                        <span className="font-display text-lg font-black text-[#f2ece1]">
                          {(isFirst ? p.baseJade * 2 : p.baseJade).toLocaleString('id-ID')}
                        </span>
                        {isFirst && (
                          <span className="rounded bg-amber-400/90 px-1 py-0.2 text-[8px] font-black text-black">
                            2× PERTAMA!
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] leading-snug text-zinc-300">{p.subtitle}</p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[9px]">
                        <span className={canBuy ? 'text-emerald-300 font-bold' : 'text-zinc-400'}>
                          {!p.dailyLimited
                            ? 'Tersedia (Tanpa Batas)'
                            : canBuy
                              ? 'Tersedia (1/1 Hari Ini)'
                              : 'Terbeli • Reset besok'}
                        </span>
                        <span className="font-mono text-zinc-400">{p.dailyLimited && !canBuy && resetInfo.label}</span>
                      </div>

                      <button
                        type="button"
                        disabled={!canBuy}
                        onClick={() => setConfirmProd(p)}
                        className={`min-h-[38px] w-full rounded-xl text-xs font-bold transition-all ${
                          canBuy ? 'btn-murim-jade' : 'bg-zinc-900 border border-zinc-700 text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        {canBuy ? (
                          <span>{p.priceLabel} <span className="text-[9px] opacity-80">(Simulasi)</span></span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Check className="h-3.5 w-3.5" /> Reset besok
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {jadeShop.map((it) => {
                const used = dailyShopCounts[it.id] ?? 0;
                const limitReached = it.dailyLimit !== undefined && used >= it.dailyLimit;
                const afford = (state.jadeCurrency ?? 0) >= it.costJade;
                return (
                  <div
                    key={it.id}
                    className="rpg-slot flex flex-col justify-between gap-2 rounded-2xl border border-amber-500/35 p-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <img
                        src={it.icon}
                        alt={it.title}
                        className={`h-11 w-11 shrink-0 rounded-xl border border-zinc-700 bg-black/70 p-1 object-contain ${
                          it.tintStarSeal ? 'icon-star-seal-tint' : ''
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#f2ece1] leading-tight">{it.title}</div>
                        <p className="mt-0.5 text-[10px] leading-snug text-zinc-300">{it.desc}</p>
                        {it.dailyLimit !== undefined && (
                          <div className="mt-1 text-[9px] text-amber-300">
                            Limit harian: {used}/{it.dailyLimit}
                          </div>
                        )}
                      </div>
                    </div>

                    {it.kind === 'hero_shard_choice' && (
                      <select
                        value={chosenHeroId}
                        onChange={(e) => setChosenHeroId(e.target.value)}
                        className="min-h-[30px] rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-[10px] text-zinc-100 outline-none"
                      >
                        {HEROES.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} (Regu {h.squadId ?? 1})
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={limitReached || !afford}
                      onClick={() => g.handleBuyJadeShopItem(it.id, it.kind === 'hero_shard_choice' ? chosenHeroId : undefined)}
                      className="btn-murim-gold inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl text-xs font-bold disabled:opacity-40"
                    >
                      <Gem className="h-3.5 w-3.5" />
                      <span>{limitReached ? 'Habis Hari Ini' : `${it.costJade} Giok`}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Play Store-style Simulated Transaction Confirmation Modal */}
      {confirmProd && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div className="obsidian-glass murim-ornate w-full max-w-sm rounded-2xl border border-emerald-400/60 p-4 shadow-2xl space-y-3">
            <div className="flex items-center gap-2 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
              <span className="font-display text-sm font-bold">Konfirmasi Simulasi Billing</span>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-black/60 p-3 space-y-1 text-xs">
              <div className="font-bold text-[#f2ece1]">{confirmProd.title}</div>
              <div className="text-[11px] text-zinc-300">{confirmProd.subtitle}</div>
              <div className="pt-1 flex items-center justify-between border-t border-zinc-800">
                <span className="text-zinc-400">Harga Tampilan</span>
                <strong className="text-emerald-300">{confirmProd.priceLabel} → GRATIS (Simulasi)</strong>
              </div>
              <div className="flex items-center justify-between text-[10px] text-amber-300">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {confirmProd.dailyLimited ? 'Batas Harian' : 'Batas Pembelian'}
                </span>
                <span>{confirmProd.dailyLimited ? '1× per hari (Reset 00:00)' : 'Tanpa Batas'}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmProd(null)}
                className="btn-murim-obsidian min-h-[40px] rounded-xl text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  g.handlePurchaseTopUp(confirmProd.id);
                  setConfirmProd(null);
                }}
                className="btn-murim-jade min-h-[40px] rounded-xl text-xs font-bold"
              >
                Konfirmasi (Gratis)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
