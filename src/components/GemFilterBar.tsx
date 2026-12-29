import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_GEM_FILTER,
  GEM_META,
  isGemFilterActive,
  type GemFilterState,
  type GemSortBy,
} from '../core/engine';
import type { GemKind } from '../core/types';

interface Props {
  value: GemFilterState;
  onChange: (next: GemFilterState) => void;
  compact?: boolean;
  hideTierFilter?: boolean;
}

const KIND_PILLS: { id: 'all' | GemKind; label: string; color?: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'ruby', label: 'Ruby', color: GEM_META.ruby.color },
  { id: 'sapphire', label: 'Sapphire', color: GEM_META.sapphire.color },
  { id: 'onyx', label: 'Onyx', color: GEM_META.onyx.color },
  { id: 'jade', label: 'Jade', color: GEM_META.jade.color },
  { id: 'amethyst', label: 'Amethyst', color: GEM_META.amethyst.color },
  { id: 'topaz', label: 'Topaz', color: GEM_META.topaz.color },
];

export const GemFilterBar: React.FC<Props> = React.memo(
  ({ value, onChange, compact = false, hideTierFilter = false }) => {
    const active = isGemFilterActive(value, DEFAULT_GEM_FILTER);
    const patch = (p: Partial<GemFilterState>) => onChange({ ...value, ...p });

    const selectCls = compact
      ? 'min-w-0 rounded-md border border-zinc-700/80 bg-zinc-950 px-1 py-0.5 text-[8.5px] font-semibold text-zinc-200 outline-none focus:border-emerald-400/70'
      : 'min-w-0 rounded-lg border border-zinc-700/80 bg-zinc-950 px-2 py-1 text-[10px] font-semibold text-zinc-200 outline-none focus:border-emerald-400/70';

    return (
      <div className={compact ? 'space-y-1 shrink-0' : 'flex flex-wrap items-center justify-between gap-1.5 shrink-0'}>
        {/* Kind Pills */}
        <div className="flex flex-wrap items-center gap-1">
          {KIND_PILLS.map((k) => {
            const sel = value.kind === k.id;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => patch({ kind: k.id })}
                className={`inline-flex items-center gap-1 rounded-md border font-bold transition-colors ${
                  compact ? 'min-h-[20px] px-1.5 text-[8px]' : 'min-h-[24px] px-2 text-[9px]'
                } ${
                  sel
                    ? 'border-emerald-400 bg-emerald-500/22 text-emerald-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                {k.color && (
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: k.color }}
                  />
                )}
                <span>{k.label}</span>
              </button>
            );
          })}
          {active && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_GEM_FILTER)}
              title="Reset filter Batu Roh"
              className={`inline-flex items-center gap-0.5 rounded-md border border-rose-500/50 bg-rose-950/55 font-bold text-rose-200 hover:bg-rose-900/70 ${
                compact ? 'min-h-[20px] px-1.5 text-[8px]' : 'min-h-[24px] px-2 text-[9px]'
              }`}
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Tier + Sort Selects */}
        <div className={`grid gap-1 ${hideTierFilter ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {!hideTierFilter && (
            <select
              aria-label="Filter Tier Batu Roh"
              value={String(value.tier)}
              onChange={(e) =>
                patch({
                  tier: e.target.value === 'all' ? 'all' : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5),
                })
              }
              className={selectCls}
            >
              <option value="all">Tier: Semua</option>
              <option value="5">T5</option>
              <option value="4">T4</option>
              <option value="3">T3</option>
              <option value="2">T2</option>
              <option value="1">T1</option>
            </select>
          )}
          <select
            aria-label="Urutkan Batu Roh"
            value={value.sortBy}
            onChange={(e) => patch({ sortBy: e.target.value as GemSortBy })}
            className={selectCls}
          >
            <option value="tier">Urut: Tier</option>
            <option value="qty">Urut: Jumlah</option>
            <option value="kind">Urut: Jenis</option>
          </select>
        </div>
      </div>
    );
  },
);
