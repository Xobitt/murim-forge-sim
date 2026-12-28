import React from 'react';
import { Lock } from 'lucide-react';
import { GEM_META, HERO_MAP, RARITY_META, getItemMaxSockets, getItemPowerScore } from '../core/engine';
import type { CraftedItem } from '../core/types';
import { ItemIcon, getEnhanceGlowClass } from './ItemCard';

interface Props {
  item: CraftedItem;
  selected?: boolean;
  onClick?: () => void;
  /** Optional tiny bottom pill (e.g. price in Shop Rak or fodder count in Ascension) */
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
 * - Center: crisp item icon
 * - Bottom: gold/rose stars + tiny colored socket dots
 */
export const ItemSlotTile: React.FC<Props> = React.memo(
  ({ item, selected, onClick, badgeBottom, dimmed }) => {
    const rMeta = RARITY_META[item.rarity];
    const hero = item.equippedBy ? HERO_MAP[item.equippedBy] : null;
    const stars = Math.min(5, item.stars ?? 0);
    const maxSockets = getItemMaxSockets(item.rarity);
    const gems = item.gems ?? [];
    const glow = getEnhanceGlowClass(item.enhanceLevel);
    const slotGlow = getSlotGlow(item);
    const tooltip = `${item.name}${item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : ''}${stars > 0 ? ` ★${stars}` : ''} · CP ${getItemPowerScore(item).toLocaleString('id-ID')}${hero ? ` · Dipakai: ${hero.name}` : ' · Bebas'}`;

    return (
      <div className="w-full shrink-0">
        <button
          type="button"
          title={tooltip}
          onClick={onClick}
          className={`rpg-slot group relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-xl border p-1 transition-all duration-150 ${rMeta.border} ${slotGlow} ${glow} ${
            selected
              ? 'ring-2 ring-amber-400 scale-[1.04] z-10'
              : 'hover:border-amber-400/80 hover:brightness-110'
          } ${dimmed ? 'opacity-50' : ''}`}
        >
        {/* Top-left: 20px circular Hero mini avatar + optional lock */}
        <div className="pointer-events-none absolute left-1 top-1 z-10 flex items-center gap-0.5">
          {hero && (
            <img
              src={hero.portrait}
              alt={hero.name}
              className="h-5 w-5 rounded-full border border-cyan-400 bg-black object-cover shadow-[0_0_6px_rgba(34,211,238,0.65)]"
            />
          )}
          {item.locked && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-amber-400/60 bg-black/90 text-amber-300">
              <Lock className="h-2.5 w-2.5" />
            </span>
          )}
        </div>

        {/* Top-right: +Enhance level pill */}
        {item.enhanceLevel > 0 && (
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
        )}

        {/* Center Item Icon */}
        <ItemIcon
          icon={item.icon}
          tint={item.tint}
          alt={item.name}
          className="h-[72%] w-[72%] drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)] transition-transform group-hover:scale-105"
        />

        {/* Bottom: Stars + Socket Dots + Optional custom badge */}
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
          {badgeBottom}
        </div>
        </button>
      </div>
    );
  },
);
