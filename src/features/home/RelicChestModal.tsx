import React, { useState } from 'react';
import { Sparkles, Ticket, X } from 'lucide-react';
import { ITEM_ICONS, RARITY_META } from '../../core/engine';
import type { GameState, RelicPullResult } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';

interface Props {
  state: GameState;
  onPull: (count: 1 | 10, useTickets: boolean) => RelicPullResult[] | null;
  onClose: () => void;
}

export const RelicChestModal: React.FC<Props> = ({ state, onPull, onClose }) => {
  const [results, setResults] = useState<RelicPullResult[]>([]);
  const [revealing, setRevealing] = useState(false);

  const runPull = (count: 1 | 10, useTickets: boolean): boolean => {
    const out = onPull(count, useTickets);
    if (!out) return false;
    setResults(out);
    setRevealing(true);
    window.setTimeout(() => setRevealing(false), 320);
    return true;
  };

  const goldCost1 = 150;
  const goldCost10 = 1350;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="obsidian-glass flex max-h-[90dvh] w-full max-w-xl flex-col rounded-2xl border border-purple-500/45 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-purple-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <img src={ITEM_ICONS.relic_chest} alt="Peti Relik" className="h-9 w-9 object-contain" />
            <div>
              <h2 className="font-display text-base font-bold text-purple-200">Peti Relik Murim</h2>
              <p className="text-[10px] text-zinc-400">
                Pity Jackpot: <strong className="text-amber-300">{state.relicChest.pity}/10</strong> · Total Tarikan: {state.relicChest.totalPulls}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-zinc-800 bg-black/45 px-4 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-purple-200">
            <Ticket className="h-4 w-4 text-purple-400" />
            Tiket Relik: {state.relicChest.tickets}
          </span>
          <span className="font-bold text-amber-300">{state.gold.toLocaleString('id-ID')}g</span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {results.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-200">
                  <Sparkles className="inline h-3.5 w-3.5 mr-1" />
                  Hasil Tarikan ({results.length}×)
                </span>
                {revealing && (
                  <button
                    type="button"
                    onClick={() => setRevealing(false)}
                    className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200"
                  >
                    Skip
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {results.map((r) => {
                  const meta = RARITY_META[r.rarity];
                  return (
                    <div
                      key={r.id}
                      className={`rounded-xl border p-2 text-center transition-all ${meta.bg} ${meta.border} ${
                        revealing ? 'scale-95 opacity-60' : 'scale-100 opacity-100'
                      }`}
                    >
                      <div className="text-[9px] font-bold uppercase" style={{ color: meta.color }}>
                        {meta.label}
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-[#f2ece1] leading-tight">{r.label}</div>
                      <div className="mt-0.5 text-[9px] text-zinc-400">{r.subLabel}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-purple-500/35 bg-purple-950/15 p-6 text-center text-xs text-zinc-300">
              Berisi <strong>Hero Shard</strong>, <strong>Batu Roh (T1–T3)</strong>, <strong>Ramuan Alkimia</strong>,{' '}
              <strong>Batu Stabilizer</strong>, <strong>Reforge Essence</strong>, dan <strong>Material Langka</strong>!
              Dijamin 1 hadiah <strong>Legendary/Mythic</strong> tiap 10 tarikan.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 bg-black/50 p-3 sm:grid-cols-4">
          <HoldRepeatButton
            disabled={state.relicChest.tickets < 1}
            onAction={() => runPull(1, true)}
            repeatBadgePrefix="×"
            className="min-h-[42px] rounded-xl bg-purple-600 text-[11px] font-bold text-white hover:bg-purple-500 disabled:opacity-40"
          >
            1× (1 Tiket)
          </HoldRepeatButton>
          <button
            type="button"
            disabled={state.relicChest.tickets < 10}
            onClick={() => runPull(10, true)}
            className="min-h-[42px] rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-500 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-40"
          >
            10× (10 Tiket)
          </button>
          <HoldRepeatButton
            disabled={state.gold < goldCost1}
            onAction={() => runPull(1, false)}
            repeatBadgePrefix="×"
            className="btn-murim-obsidian min-h-[42px] rounded-xl text-[11px] font-bold text-amber-200 disabled:opacity-40"
          >
            1× ({goldCost1}g)
          </HoldRepeatButton>
          <button
            type="button"
            disabled={state.gold < goldCost10}
            onClick={() => runPull(10, false)}
            className="btn-murim-gold min-h-[42px] rounded-xl text-[11px] font-bold disabled:opacity-40"
          >
            10× ({goldCost10}g)
          </button>
        </div>
      </div>
    </div>
  );
};
