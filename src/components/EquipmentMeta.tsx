import React from 'react';
import { Lock } from 'lucide-react';
import { HERO_MAP, RARITY_META, SET_MAP, getItemMaxSockets, getItemPowerScore } from '../core/engine';
import type { CraftedItem } from '../core/types';

export type EquipOwnershipFilter = 'all' | 'equipped' | 'free';

export const EquipmentFilterTabs: React.FC<{
  value: EquipOwnershipFilter;
  onChange: (next: EquipOwnershipFilter) => void;
  totalCount: number;
  equippedCount: number;
  freeCount: number;
}> = ({ value, onChange, totalCount, equippedCount, freeCount }) => {
  const opts: { id: EquipOwnershipFilter; label: string }[] = [
    { id: 'all', label: `Semua (${totalCount})` },
    { id: 'equipped', label: `Dipakai (${equippedCount})` },
    { id: 'free', label: `Bebas (${freeCount})` },
  ];
  return (
    <div className="grid grid-cols-3 gap-1">
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`min-h-[24px] rounded-md border px-1 text-[9px] font-bold transition-all ${
            value === o.id
              ? 'border-cyan-400/80 bg-cyan-950/60 text-cyan-200'
              : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
};

export const OwnershipBadge: React.FC<{ item: CraftedItem; compact?: boolean }> = ({ item, compact }) => {
  if (item.equippedBy) {
    const heroName = HERO_MAP[item.equippedBy]?.name ?? item.equippedBy;
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded border border-cyan-400/70 bg-cyan-950/85 font-bold uppercase text-cyan-200 ${
          compact ? 'px-1 py-0.2 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
        }`}
      >
        DIPAKAI: {heroName}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border border-zinc-700 bg-zinc-900/80 font-semibold uppercase text-zinc-400 ${
        compact ? 'px-1 py-0.2 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
      }`}
    >
      BEBAS
    </span>
  );
};

export const EquipmentBadgeRow: React.FC<{ item: CraftedItem }> = ({ item }) => {
  const rMeta = RARITY_META[item.rarity];
  const sMeta = SET_MAP[item.setId];
  const maxSockets = getItemMaxSockets(item.rarity);
  const usedSockets = item.gems?.length ?? 0;
  const st = item.stars ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-1 text-[9px]">
      <OwnershipBadge item={item} compact />
      {item.locked && (
        <span className="inline-flex items-center gap-0.5 rounded border border-amber-400/50 bg-amber-950/60 px-1 py-0.2 font-bold text-amber-300">
          <Lock className="h-2.5 w-2.5" />
        </span>
      )}
      {st > 0 && (
        <span
          className={`rounded border px-1 py-0.2 font-bold ${
            st >= 4
              ? 'border-rose-400/75 bg-rose-950/85 text-rose-200'
              : 'border-amber-400/70 bg-black/80 text-amber-300'
          }`}
        >
          ★{st}
        </span>
      )}
      <span className="font-bold text-amber-300">CP {getItemPowerScore(item).toLocaleString('id-ID')}</span>
      {maxSockets > 0 && (
        <span className="rounded bg-emerald-950/70 border border-emerald-500/35 px-1 py-0.2 text-emerald-300 font-semibold">
          {usedSockets}/{maxSockets}
        </span>
      )}
      <span className="font-semibold" style={{ color: rMeta.color }}>{rMeta.label}</span>
      <span className="opacity-75" style={{ color: sMeta.color }}>· {sMeta.name}</span>
    </div>
  );
};
