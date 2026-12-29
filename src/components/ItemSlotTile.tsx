import React from 'react';
import { Lock } from 'lucide-react';
import { GEM_META, HERO_MAP, RARITY_META, getItemMaxSockets, getItemPowerScore } from '../core/engine';
import type { CraftedItem } from '../core/types';
import { ItemIcon, getEnhanceGlowClass } from './ItemCard';

interface Props {
  item: CraftedItem;
  selected?: boolean;
  onClick?: () => void;
  /** Stable ID callback (preserves React.memo across large 200+ item grids) */
  onSelect?: (id: string) => void;
  /** Precomputed CP score to avoid recalculating inside every tile */
  powerScore?: number;
  /** Duplicate +0 stack count (primitive prop preserving React.memo); shows ×N pill when > 1 */
  stackCount?: number;
  /** Primitive bottom pill label (preserves React.memo without fresh JSX nodes) */
  badgeText?: string;
  badgeTone?: 'amber' | 'emerald';
  /** Optional custom bottom pill */
  badgeBottom?: React.ReactNode;
  dimmed?: boolean;
}

function getSlotGlow(item: CraftedItem): string {
  if ((item.stars ?? 0) >= 5) return 'rpg-slot-star5';
  if (item.rarity === 'mythic') return 'rpg-slot-mythic';
  if (item.rarity === 'legendary') return 'rpg-slot-legendary';
  if (item.rarity === 'epic') return 'rpg-slot-epic';
  return '';
}

/**
 * Icon-first recessed square RPG item slot:
 * - Top-left: 20px circular Hero portrait (cyan ring) when equipped + tiny lock
 * - Top-right: dark +Lv pill
 * - Center: crisp item icon (no per-tile CSS drop-shadow filter pass)
 * - Bottom: gold/rose stars + tiny colored socket dots
 */
export const ItemSlotTile: React.FC<Props> = React.memo(
  ({ item, selected, onClick, onSelect, powerScore, stackCount = 1, badgeText, badgeTone = 'amber', badgeBottom, dimmed }) => {
    const rMeta = RARITY_META[item.rarity];
    const hero = item.equippedBy ? HERO_MAP[item.equippedBy] : null;
    const stars = Math.min(5, item.stars ?? 0);
    const maxSockets = getItemMaxSockets(item.rarity);
    const gems = item.gems ?? [];
    const glow = getEnhanceGlowClass(item.enhanceLevel);
    const slotGlow = getSlotGlow(item);
    const cp = powerScore ?? getItemPowerScore(item);
    const stackSuffix = stackCount > 1 ? ` (×${stackCount})` : '';
    const tooltip = `${item.name}${item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : ''}${stars > 0 ? ` ★${stars}` : ''}${stackSuffix} · CP ${cp.toLocaleString('id-ID')}${hero ? ` · Dipakai: ${hero.name}` : ' · Bebas'}`;

    const handlePress = () => {
      if (onSelect) onSelect(item.id);
      else onClick?.();
    };

    return (
      <div className="rpg-grid-item w-full shrink-0">
        <button
          type="button"
          title={tooltip}
          onClick={handlePress}
          className={`rpg-slot group relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-xl border p-1 transition-[border-color,filter] duration-120 ${rMeta.border} ${slotGlow} ${glow} ${
            selected
              ? 'ring-2 ring-amber-400 border-amber-300 z-10'
              : 'hover:border-amber-400/80 hover:brightness-110'
          } ${dimmed ? 'opacity-50' : ''}`}
        >
        {/* Top-left: 20px circular Hero mini avatar + optional lock */}
        <div className="pointer-events-none absolute left-1 top-1 z-10 flex items-center gap-0.5">
          {hero && (
            <img
              src={hero.portrait}
              alt={hero.name}
              className="h-5 w-5 rounded-full border border-cyan-400 bg-black object-cover"
            />
          )}
          {item.locked && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-black/90 text-amber-300">
              <Lock className="h-2.5 w-2.5" />
            </span>
          )}
        </div>

        {/* Top-right: +Enhance level pill OR ×N duplicate stack pill (stacked items are always +0) */}
        {item.enhanceLevel > 0 ? (
          <span
            className={`pointer-events-none absolute right-1 top-1 z-10 rounded px-1 py-0 text-[9px] font-black leading-tight border ${
              item.enhanceLevel >= 15
                ? 'border-amber-300/80 bg-rose-950/95 text-amber-200'
                : item.enhanceLevel >= 10
                  ? 'border-emerald-400/70 bg-emerald-950/95 text-emerald-200'
                  : 'border-amber-500/60 bg-black/90 text-amber-300'
            }`}
          >
            +{item.enhanceLevel}
          </span>
        ) : stackCount > 1 ? (
          <span className="pointer-events-none absolute right-1 top-1 z-10 rounded border border-amber-400/65 bg-black/92 px-1 py-0 text-[9px] font-black leading-tight text-amber-200">
            ×{stackCount}
          </span>
        ) : null}

        {/* Center Item Icon (zero per-tile CSS drop-shadow filter pass) */}
        <ItemIcon
          icon={item.icon}
          tint={item.tint}
          alt={item.name}
          className="h-[72%] w-[72%]"
        />

        {/* Bottom: Stars + Socket Dots + Optional primitive or custom badge */}
        <div className="pointer-events-none absolute inset-x-0.5 bottom-0.5 z-10 flex flex-col items-center gap-0.5">
          {(stars > 0 || maxSockets > 0) && (
            <div className="flex items-center justify-center gap-1 rounded-md bg-black/80 px-1 py-0.2">
              {stars > 0 && (
                <span
                  className={`text-[8px] font-bold leading-none tracking-tighter ${
                    stars >= 4 ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  {'★'.repeat(stars)}
                </span>
              )}
              {maxSockets > 0 && (
                <span className="flex items-center gap-0.5">
                  {Array.from({ length: maxSockets }, (_, idx) => {
                    const g = gems[idx];
                    return (
                      <span
                        key={idx}
                        className="h-1.5 w-1.5 rounded-full border border-black/80"
                        style={{
                          backgroundColor: g ? GEM_META[g.kind].color : 'rgba(113,113,122,0.5)',
                        }}
                      />
                    );
                  })}
                </span>
              )}
            </div>
          )}
          {badgeText && (
            <span
              className={`rounded px-1 text-[7px] font-bold ${
                badgeTone === 'emerald'
                  ? 'bg-emerald-950/95 text-emerald-300 border border-emerald-500/50'
                  : 'bg-black/88 text-amber-300'
              }`}
            >
              {badgeText}
            </span>
          )}
          {badgeBottom}
        </div>
        </button>
      </div>
    );
  },
);
