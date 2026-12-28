import React from 'react';
import { ChevronDown, ChevronUp, Radio } from 'lucide-react';
import type { WorldFeedItem } from '../core/types';

interface Props {
  items: WorldFeedItem[];
  visible: boolean;
  onToggle: () => void;
}

export const WorldFeedTicker: React.FC<Props> = ({ items, visible, onToggle }) => {
  if (!visible) {
    return (
      <div className="flex items-center justify-end border-b border-zinc-800/70 bg-black/50 px-3 py-0.5">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 hover:text-amber-300"
        >
          <Radio className="h-3 w-3 text-emerald-400" />
          Tampilkan Kabar Dunia
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const doubled = items.length > 0 ? [...items, ...items] : [];

  return (
    <div className="compact-ticker flex h-7 items-center gap-2 border-b border-amber-500/20 bg-gradient-to-r from-[#0e0c14] via-[#171321] to-[#0e0c14] px-2 text-[11px] overflow-hidden shrink-0">
      <div className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-950/80 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300 border border-emerald-500/40">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
        Live
      </div>

      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track items-center gap-8">
          {doubled.map((it, idx) => (
            <span key={`${it.id}_${idx}`} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <strong style={{ color: it.color }}>[{it.tag}]</strong>
              <span className="text-zinc-200">{it.text}</span>
            </span>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onToggle}
        title="Sembunyikan Kabar Dunia"
        className="shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
      >
        <ChevronUp className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
