import React from 'react';
import { ChevronDown, ChevronUp, Radio } from 'lucide-react';
import { useTick } from '../core/TickContext';

interface Props {
  visible: boolean;
  onToggle: () => void;
}

/** Ultra-thin translucent collapsible World Feed ribbon (~20px open, compact pill closed) */
export const WorldFeedTicker: React.FC<Props> = ({ visible, onToggle }) => {
  const { worldFeed } = useTick();

  if (!visible) {
    return (
      <div className="pointer-events-none flex h-0 justify-end px-2.5 z-20 relative">
        <button
          type="button"
          onClick={onToggle}
          className="pointer-events-auto mt-1 inline-flex items-center gap-1 rounded-full border border-zinc-700/70 bg-black/70 px-2 py-0.5 text-[9px] font-semibold text-zinc-300 backdrop-blur hover:border-amber-400/50 hover:text-amber-200"
        >
          <Radio className="h-2.5 w-2.5 text-emerald-400" />
          <span>Kabar Dunia</span>
          <ChevronDown className="h-2.5 w-2.5" />
        </button>
      </div>
    );
  }

  const doubled = worldFeed.length > 0 ? [...worldFeed, ...worldFeed] : [];

  return (
    <div className="compact-ticker flex h-5 shrink-0 items-center gap-2 overflow-hidden border-b border-amber-500/15 bg-black/55 px-2 text-[10px] backdrop-blur-sm">
      <div className="inline-flex shrink-0 items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
        Live
      </div>

      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track items-center gap-8">
          {doubled.map((it, idx) => (
            <span key={`${it.id}_${idx}`} className="inline-flex items-center gap-1 whitespace-nowrap">
              <strong style={{ color: it.color }}>[{it.tag}]</strong>
              <span className="text-zinc-300">{it.text}</span>
            </span>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onToggle}
        title="Lipat Kabar Dunia"
        className="shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
      >
        <ChevronUp className="h-3 w-3" />
      </button>
    </div>
  );
};
