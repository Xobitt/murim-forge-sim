import React from 'react';
import { Lock } from 'lucide-react';
import {
  HERO_MAP,
  RARITY_META,
  SET_MAP,
  SLOT_LABELS,
  WEAPON_CLASS_META,
  getItemMaxSockets,
  getItemWeaponClass,
} from '../core/engine';
import type { CraftedItem, RarityId, WeaponClass } from '../core/types';

/** Orthogonal Rarity frame class — NEVER overridden by Enhance level or Star count */
export function getRaritySlotClass(rarity: RarityId): string {
  return `rpg-rarity-${rarity}`;
}

/** 6-band independent +N Enhance pill badge (color lives ONLY on the +N pill, never on Rarity frame) */
export function getEnhanceBadgeClass(level: number): string {
  if (level >= 75) {
    return 'border-fuchsia-300/90 bg-gradient-to-r from-rose-600 via-fuchsia-600 to-rose-600 text-amber-100';
  }
  if (level >= 60) {
    return 'border-rose-400/90 bg-rose-950/95 text-rose-200';
  }
  if (level >= 45) {
    return 'border-amber-400/90 bg-amber-950/95 text-amber-200';
  }
  if (level >= 30) {
    return 'border-purple-400/90 bg-purple-950/95 text-purple-200';
  }
  if (level >= 15) {
    return 'border-cyan-400/85 bg-cyan-950/95 text-cyan-200';
  }
  return 'border-slate-400/75 bg-slate-900/95 text-slate-200';
}

/** Distinct 5-Tier mini badge classes (T1 Slate · T2 Jade · T3 Ember Red · T4 Sky Azure · T5 Sovereign Emerald-Gold) */
export function getTierBadgeClass(tier: number): string {
  switch (tier) {
    case 5:
      return 'border-amber-300/90 bg-gradient-to-r from-emerald-950 via-amber-950 to-emerald-950 text-amber-200';
    case 4:
      return 'border-sky-400/85 bg-sky-950/95 text-sky-200';
    case 3:
      return 'border-red-400/85 bg-red-950/95 text-red-200';
    case 2:
      return 'border-emerald-400/80 bg-emerald-950/95 text-emerald-200';
    default:
      return 'border-slate-500/80 bg-slate-950/95 text-slate-200';
  }
}

export const WEAPON_CLASS_MICRO_CODE: Record<WeaponClass, string> = {
  shieldblade: 'PRS',
  twin_daggers: 'BLT',
  spirit_staff: 'TGK',
  jade_fan: 'KPS',
  dragon_glaive: 'TMB',
  seal_flute: 'SLG',
};

/** Kept as clean no-op for backward imports — Enhance level NEVER overrides Rarity border anymore */
export function getEnhanceGlowClass(_level: number): string {
  void _level;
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
  const hero = item.equippedBy ? HERO_MAP[item.equippedBy] : null;
  const wClass = getItemWeaponClass(item);
  const wMeta = wClass ? WEAPON_CLASS_META[wClass] : null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rpg-slot group relative flex flex-col items-center rounded-xl border p-2 text-left transition-all ${getRaritySlotClass(item.rarity)} ${
        selected ? 'ring-2 ring-amber-300/90 scale-[1.02]' : 'hover:brightness-110'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-1 text-[10px] font-semibold">
        <div className="flex items-center gap-1">
          <span className={`rounded border px-1 py-0.2 text-[8px] font-black ${getTierBadgeClass(item.tier)}`}>
            T{item.tier}
          </span>
          <span
            className="rounded px-1.5 py-0.5 uppercase tracking-wide font-bold"
            style={{ color: rMeta.color, backgroundColor: 'rgba(0,0,0,0.55)' }}
          >
            {rMeta.label}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {item.locked && <Lock className="h-3 w-3 text-amber-300" />}
          {item.enhanceLevel > 0 && (
            <span className={`rounded border px-1 py-0.2 text-[9px] font-black ${getEnhanceBadgeClass(item.enhanceLevel)}`}>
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
                ? 'border-rose-400/80 bg-rose-950/95 text-rose-200'
                : 'border-amber-400/80 bg-black/90 text-amber-300'
            }`}
          >
            {'★'.repeat(Math.min(5, item.stars ?? 0))}
          </span>
        )}
      </div>

      <div className="w-full text-center">
        <div className="truncate text-[11px] font-bold" style={{ color: rMeta.color }}>
          {item.name}
        </div>
        <div className="mt-0.5 flex items-center justify-center gap-1 text-[9px] text-zinc-400">
          <span style={{ color: sMeta.color }}>{sMeta.name}</span>
          <span>·</span>
          <span>{wMeta ? wMeta.shortName : SLOT_LABELS[item.slot]}</span>
        </div>
        {wMeta && (
          <div className="mt-0.5 text-[8px] font-bold" style={{ color: wMeta.color }}>
            {wMeta.roleLabel}
          </div>
        )}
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
        {getItemMaxSockets(item.rarity, item.tier) > 0 && (
          <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1 py-0.2 text-[8px] font-bold text-emerald-300">
            {item.gems?.length ?? 0}/{getItemMaxSockets(item.rarity, item.tier)}
          </span>
        )}
      </div>
      {footer}
    </button>
  );
});
