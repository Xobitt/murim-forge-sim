import React from 'react';
import { Lock } from 'lucide-react';
import { HERO_MAP, RARITY_META, SET_MAP, SLOT_LABELS, getItemMaxSockets } from '../core/engine';
import type { CraftedItem } from '../core/types';

export function getEnhanceGlowClass(level: number): string {
  if (level >= 15) return 'enhance-glow-15';
  if (level >= 10) return 'enhance-glow-10';
  if (level >= 5) return 'enhance-glow-5';
  return '';
}

export const ItemIcon: React.FC<{
  icon: string;
  tint: 'none' | 'jade';
  alt: string;
  className?: string;
}> = React.memo(({ icon, tint, alt, className = 'w-12 h-12' }) => (
  <img
    src={icon}
    alt={alt}
    draggable={false}
    className={`object-contain select-none ${tint === 'jade' ? 'icon-jade-tint' : ''} ${className}`}
  />
));

export const ItemCard: React.FC<{
  item: CraftedItem;
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
  footer?: React.ReactNode;
}> = React.memo(({ item, selected, compact, onClick, footer }) => {
  const rMeta = RARITY_META[item.rarity];
  const sMeta = SET_MAP[item.setId];
  const glow = getEnhanceGlowClass(item.enhanceLevel);
  const hero = item.equippedBy ? HERO_MAP[item.equippedBy] : null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rpg-slot group relative flex flex-col items-center rounded-xl border p-2 text-left transition-all ${rMeta.border} ${glow} ${
        selected
          ? 'ring-2 ring-amber-400/90 scale-[1.02] bg-[#1e1b29]'
          : 'hover:border-amber-400/60 hover:bg-[#1a1724]'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-1 text-[10px] font-semibold">
        <span
          className="rounded px-1.5 py-0.5 uppercase tracking-wide"
          style={{ color: rMeta.color, backgroundColor: 'rgba(0,0,0,0.45)' }}
        >
          {rMeta.label}
        </span>
        <div className="flex items-center gap-1">
          {item.locked && <Lock className="h-3 w-3 text-amber-300" />}
          {item.enhanceLevel > 0 && (
            <span
              className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                item.enhanceLevel >= 15
                  ? 'bg-rose-600/80 text-amber-200'
                  : item.enhanceLevel >= 10
                    ? 'bg-emerald-600/80 text-emerald-100'
                    : item.enhanceLevel >= 5
                      ? 'bg-amber-600/80 text-amber-100'
                      : 'bg-zinc-700/80 text-zinc-100'
              }`}
            >
              +{item.enhanceLevel}
            </span>
          )}
        </div>
      </div>

      <div className={`relative my-1.5 flex items-center justify-center ${compact ? 'h-12 w-12' : 'h-16 w-16'}`}>
        <ItemIcon
          icon={item.icon}
          tint={item.tint}
          alt={item.name}
          className={compact ? 'h-12 w-12' : 'h-16 w-16'}
        />
        {(item.stars ?? 0) > 0 && (
          <span
            className={`absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1 text-[9px] font-bold leading-tight tracking-tight border ${
              (item.stars ?? 0) >= 4
                ? 'border-rose-400/80 bg-rose-950/95 text-rose-200 shadow-[0_0_6px_rgba(251,113,133,0.6)]'
                : 'border-amber-400/80 bg-black/90 text-amber-300'
            }`}
          >
            {'★'.repeat(Math.min(5, item.stars ?? 0))}
          </span>
        )}
        {item.tint === 'jade' && (
          <span className="absolute -bottom-0.5 right-0 rounded bg-emerald-950/90 px-1 text-[9px] font-bold text-emerald-300 border border-emerald-400/50">
            II
          </span>
        )}
      </div>

      <div className="w-full text-center">
        <div className="truncate text-[11px] font-semibold text-[#f2ece1]">{item.name}</div>
        <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[10px] text-zinc-400">
          <span style={{ color: sMeta.color }}>{sMeta.name}</span>
          <span>·</span>
          <span>{SLOT_LABELS[item.slot]}</span>
        </div>
      </div>
      <div className="mt-1 flex w-full flex-wrap items-center justify-center gap-1">
        {hero ? (
          <span className="inline-flex items-center gap-1 rounded border border-cyan-400/70 bg-cyan-950/85 px-1.5 py-0.2 text-[8px] font-bold uppercase text-cyan-200">
            <img src={hero.portrait} alt={hero.name} className="h-3 w-3 rounded-full object-cover" />
            {hero.name}
          </span>
        ) : (
          <span className="rounded border border-zinc-700/80 bg-zinc-900/70 px-1.5 py-0.2 text-[8px] font-semibold uppercase text-zinc-400">
            BEBAS
          </span>
        )}
        {getItemMaxSockets(item.rarity) > 0 && (
          <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1 py-0.2 text-[8px] font-bold text-emerald-300">
            {item.gems?.length ?? 0}/{getItemMaxSockets(item.rarity)}
          </span>
        )}
      </div>
      {footer}
    </button>
  );
});
