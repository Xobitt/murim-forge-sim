import React, { useEffect, useState } from 'react';
import { Coins, Sparkles, Ticket, X } from 'lucide-react';
import { ITEM_ICONS, RARITY_META, getRelicPullGoldCost } from '../../core/engine';
import type { GameState, RarityId, RelicBatchPullSummary } from '../../core/types';
import { QuantityActionControl } from '../../components/QuantityActionControl';

interface Props {
  state: GameState;
  onPull: (count: number, currency: 'ticket' | 'gold') => RelicBatchPullSummary | null;
  onClose: () => void;
}

const RARITY_GLOW: Record<RarityId, string> = {
  mythic: 'shadow-[0_0_20px_rgba(251,113,133,0.45)] ring-1 ring-rose-400/70',
  legendary: 'shadow-[0_0_16px_rgba(251,191,36,0.38)] ring-1 ring-amber-400/60',
  epic: 'shadow-[0_0_10px_rgba(192,132,252,0.22)]',
  rare: '',
  common: '',
};

/**
 * Visual RPG Relic Chest Modal (v3.4.1):
 * - Every single drop renders a verified .webp image (Spirit Gem, Hero Portrait, Material, Potion, Star Seal, Skill Book)
 * - Supports 1x / 10x individual cards AND 100x / 1000x / Spend-All-Tickets stacked rarity-sorted visual summary
 */
export const RelicChestModal: React.FC<Props> = ({ state, onPull, onClose }) => {
  const [currency, setCurrency] = useState<'ticket' | 'gold'>(state.relicChest.tickets > 0 ? 'ticket' : 'gold');
  const [summary, setSummary] = useState<RelicBatchPullSummary | null>(null);
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runPull = (count: number) => {
    const out = onPull(count, currency);
    if (!out) return;
    setSummary(out);
    setRevealing(true);
    window.setTimeout(() => setRevealing(false), 260);
  };

  const tickets = state.relicChest.tickets;
  const maxRelicManual =
    currency === 'ticket'
      ? Math.min(2000, tickets)
      : Math.min(2000, state.gold >= 150 ? Math.max(1, Math.floor(state.gold / 135)) : 0);
  const showSpendAllTickets =
    currency === 'ticket' && tickets > 1 && ![10, 100, 1000].includes(tickets);
  const isStackedView = summary !== null && summary.count > 10;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5">
      <div className="obsidian-glass murim-ornate flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-purple-500/50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-purple-500/25 px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <img src={ITEM_ICONS.relic_chest} alt="Peti Relik" className="h-9 w-9 object-contain drop-shadow" />
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-purple-200">Peti Relik Murim</h2>
              <p className="text-[10px] text-zinc-400">
                Pity Jackpot: <strong className="text-amber-300">{state.relicChest.pity}/10</strong> · Total Tarikan:{' '}
                <strong className="text-zinc-200">{state.relicChest.totalPulls.toLocaleString('id-ID')}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup Peti Relik"
            onClick={onClose}
            className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Balance + Currency Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-black/50 px-4 py-2 text-xs shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-bold text-purple-200">
              <Ticket className="h-4 w-4 text-purple-400" />
              Tiket: {tickets.toLocaleString('id-ID')}
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-amber-300">
              <Coins className="h-3.5 w-3.5" />
              {state.gold.toLocaleString('id-ID')}g
            </span>
          </div>

          <div className="inline-flex rounded-xl border border-zinc-700 bg-black/70 p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setCurrency('ticket')}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 transition-all ${
                currency === 'ticket' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Ticket className="h-3 w-3" /> Pakai Tiket
            </button>
            <button
              type="button"
              onClick={() => setCurrency('gold')}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 transition-all ${
                currency === 'gold' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Coins className="h-3 w-3" /> Pakai Gold
            </button>
          </div>
        </div>

        {/* Visual Pull Results Stage */}
        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {summary ? (
            <div className="space-y-2.5">
              {/* Rarity Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-black/55 px-3 py-1.5 text-[10px]">
                <span className="font-display font-bold text-amber-200 inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  {summary.count.toLocaleString('id-ID')}× Tarikan
                  {isStackedView ? ' (Ringkasan Terkelompok)' : ''}
                </span>
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  {(['mythic', 'legendary', 'epic', 'rare', 'common'] as RarityId[]).map((rk) =>
                    summary.byRarity[rk] > 0 ? (
                      <span key={rk} style={{ color: RARITY_META[rk].color }}>
                        {summary.byRarity[rk]} {RARITY_META[rk].label}
                      </span>
                    ) : null,
                  )}
                  {summary.goldBonus > 0 && (
                    <span className="text-emerald-300">+{summary.goldBonus.toLocaleString('id-ID')}g</span>
                  )}
                </div>
              </div>

              {/* Cards Grid: Individual (1x/10x) vs Stacked Visual Summary (100x/1000x) */}
              {!isStackedView ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {summary.rawPulls.map((r) => {
                    const meta = RARITY_META[r.rarity];
                    return (
                      <div
                        key={r.id}
                        className={`flex flex-col items-center rounded-xl border p-2 text-center transition-all ${meta.bg} ${meta.border} ${RARITY_GLOW[r.rarity]} ${
                          revealing ? 'scale-95 opacity-60' : 'scale-100 opacity-100'
                        }`}
                      >
                        <div className="rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border border-white/10 p-1">
                          {r.badge && (
                            <span
                              className="pointer-events-none absolute left-0.5 top-0.5 z-10 rounded bg-black/90 px-1 text-[7px] font-black uppercase"
                              style={{ color: meta.color }}
                            >
                              {r.badge}
                            </span>
                          )}
                          <img
                            src={r.icon}
                            alt={r.label}
                            className={`h-11 w-11 ${
                              r.isPortrait
                                ? 'rounded-full object-cover object-top border border-amber-400/70'
                                : 'object-contain'
                            } ${r.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
                          />
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/90 px-1 text-[8px] font-black text-amber-200">
                            ×{r.qty}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[10px] font-bold text-[#f2ece1] leading-tight line-clamp-2">
                          {r.label}
                        </div>
                        <div className="mt-0.5 text-[8px] font-bold uppercase" style={{ color: meta.color }}>
                          {meta.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                  {summary.groupedSummary.map((g) => {
                    const meta = RARITY_META[g.rarity];
                    return (
                      <div
                        key={g.groupKey}
                        title={`${g.label} (${g.subLabel}) · ${g.pullCount}× keluar, total ×${g.totalQty}`}
                        className={`flex flex-col items-center rounded-xl border p-2 text-center transition-all ${meta.bg} ${meta.border} ${RARITY_GLOW[g.rarity]} ${
                          revealing ? 'scale-95 opacity-65' : 'scale-100 opacity-100'
                        }`}
                      >
                        <div className="rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border border-white/10 p-1">
                          {g.badge && (
                            <span
                              className="pointer-events-none absolute left-0.5 top-0.5 z-10 rounded bg-black/90 px-1 text-[7px] font-black uppercase"
                              style={{ color: meta.color }}
                            >
                              {g.badge}
                            </span>
                          )}
                          <img
                            src={g.icon}
                            alt={g.label}
                            className={`h-11 w-11 ${
                              g.isPortrait
                                ? 'rounded-full object-cover object-top border border-amber-400/70'
                                : 'object-contain'
                            } ${g.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
                          />
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/95 border border-amber-500/45 px-1 text-[8px] font-black text-amber-200">
                            ×{g.totalQty.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="mt-1 text-[9px] font-bold text-[#f2ece1] leading-tight line-clamp-2">
                          {g.label}
                        </div>
                        <div className="mt-0.5 text-[8px] font-semibold" style={{ color: meta.color }}>
                          {meta.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-purple-500/40 bg-purple-950/15 p-3 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {[
                  { src: ITEM_ICONS.star_seal, alt: 'Segel Bintang', seal: true },
                  { src: '/assets/icons/gems/gem_ruby.webp', alt: 'Ruby' },
                  { src: '/assets/icons/gems/gem_jade.webp', alt: 'Jade' },
                  { src: ITEM_ICONS.skill_book, alt: 'Kitab Jurus' },
                  { src: ITEM_ICONS.stabilizer, alt: 'Stabilizer' },
                  { src: '/assets/portraits/char_swordsman.webp', alt: 'Hero Shard', portrait: true },
                ].map((p) => (
                  <div key={p.alt} className="rpg-slot flex h-10 w-10 items-center justify-center rounded-xl border border-purple-400/40 p-1">
                    <img
                      src={p.src}
                      alt={p.alt}
                      className={`h-7 w-7 ${p.portrait ? 'rounded-full object-cover object-top' : 'object-contain'} ${
                        p.seal ? 'icon-star-seal-tint' : ''
                      }`}
                    />
                  </div>
                ))}
              </div>
              <p className="max-w-md text-[11px] leading-snug text-zinc-300">
                Berisi <strong>Segel Pelindung Bintang</strong>, <strong>Hero Shard</strong>, <strong>Batu Roh (T1–T3)</strong>,{' '}
                <strong>Kitab Jurus</strong>, <strong>Stabilizer</strong>, <strong>Reforge Essence</strong>, &amp;{' '}
                <strong>Ramuan Alkimia</strong>. Dijamin <strong>Legendary/Mythic</strong> tiap 10 tarikan!
              </p>
            </div>
          )}
        </div>

        {/* Bottom 4-Button Pull Dock (1x | 10x | 100x | 1000x + Spend All Tickets) */}
        <div className="border-t border-zinc-800 bg-black/55 p-3 space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([1, 10, 100, 1000] as const).map((cnt) => {
              const cost = currency === 'ticket' ? cnt : getRelicPullGoldCost(cnt);
              const affordable = currency === 'ticket' ? tickets >= cnt : state.gold >= cost;
              const btnCls =
                cnt === 1000
                  ? 'btn-murim-crimson'
                  : cnt === 100
                    ? 'btn-murim-gold'
                    : cnt === 10
                      ? 'bg-gradient-to-r from-purple-600 to-fuchsia-500 text-white hover:brightness-110'
                      : 'btn-murim-obsidian text-purple-200';
              return (
                <button
                  key={cnt}
                  type="button"
                  disabled={!affordable}
                  onClick={() => runPull(cnt)}
                  className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-2 py-1 text-xs font-bold transition-all disabled:opacity-35 ${btnCls}`}
                >
                  <span className="font-display text-xs sm:text-sm font-black">{cnt.toLocaleString('id-ID')}×</span>
                  <span className="text-[9px] opacity-90">
                    {currency === 'ticket' ? `${cnt} Tiket` : `${cost.toLocaleString('id-ID')}g`}
                  </span>
                </button>
              );
            })}
          </div>

          {showSpendAllTickets && (
            <button
              type="button"
              onClick={() => runPull(tickets)}
              className="btn-murim-jade min-h-[34px] w-full rounded-xl text-[11px] font-bold"
            >
              Habiskan Semua Tiket ({tickets.toLocaleString('id-ID')}×)
            </button>
          )}

          {/* Manual Quantity Pull Input (1..2000) */}
          <div className="rounded-xl border border-purple-500/35 bg-black/55 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
              <span className="font-bold text-purple-200">Tarikan Manual (1–2.000×)</span>
              <span>Maks: {maxRelicManual.toLocaleString('id-ID')}×</span>
            </div>
            <QuantityActionControl
              compact
              presetMode="fixed"
              maxQty={maxRelicManual}
              maxCap={2000}
              defaultQty={Math.min(10, Math.max(1, maxRelicManual))}
              ariaLabelPrefix="Jumlah tarikan Peti Relik"
              variant="gold"
              onExecute={(qty) => {
                runPull(qty);
                return true;
              }}
              formatActionLabel={(qty, isOver) => {
                const cost = currency === 'ticket' ? `${qty.toLocaleString('id-ID')} Tiket` : `${getRelicPullGoldCost(qty).toLocaleString('id-ID')}g`;
                return isOver ? `Saldo Kurang (${cost})` : `Tarik Manual ×${qty.toLocaleString('id-ID')} (${cost})`;
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
