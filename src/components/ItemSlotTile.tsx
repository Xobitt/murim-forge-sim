import React from 'react';
import { Check, Lock } from 'lucide-react';
import {
  GEM_META,
  HERO_MAP,
  RARITY_META,
  WEAPON_CLASS_META,
  getItemMaxSockets,
  getItemPowerScore,
  getItemWeaponClass,
} from '../core/engine';
import type { CraftedItem } from '../core/types';
import {
  ItemIcon,
  WEAPON_CLASS_MICRO_CODE,
  getEnhanceBadgeClass,
  getRaritySlotClass,
  getTierBadgeClass,
} from './ItemCard';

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

/**
 * Icon-first recessed square RPG item slot (v3.5.5b orthogonal visual language):
 * - Frame border & tint: STRICTLY Rarity (Common Slate · Rare Sky · Epic Purple · Legendary Gold · Mythic Ruby Crimson)
 * - Top-left: Equipped Hero avatar + lock (or micro Weapon-Class role pill when free)
 * - Top-right: 6-tier independent +N Enhance pill OR ×N duplicate stack pill
 * - Bottom-left: Crisp T1–T5 Tier badge
 * - Bottom-right: ★N stars + socket dots
 */
export const ItemSlotTile: React.FC<Props> = React.memo(
  ({ item, selected, onClick, onSelect, powerScore, stackCount = 1, badgeText, badgeTone = 'amber', badgeBottom, dimmed }) => {
    const rMeta = RARITY_META[item.rarity];
    const hero = item.equippedBy ? HERO_MAP[item.equippedBy] : null;
    const stars = Math.min(5, item.stars ?? 0);
    const maxSockets = getItemMaxSockets(item.rarity, item.tier);
    const gems = item.gems ?? [];
    const cp = powerScore ?? getItemPowerScore(item);
    const wClass = getItemWeaponClass(item);
    const wMeta = wClass ? WEAPON_CLASS_META[wClass] : null;
    const stackSuffix = stackCount > 1 ? ` (×${stackCount})` : '';
    const wSuffix = wMeta ? ` · ${wMeta.name} (${wMeta.roleLabel})` : '';
    const qPct = Math.round(item.qualityScore ?? 0);
    const qSuffix = qPct > 0 ? ` · Kualitas ${qPct}%` : '';
    const tooltip = `[T${item.tier} ${rMeta.label}] ${item.name}${item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : ''}${stars > 0 ? ` ★${stars}` : ''}${qSuffix}${stackSuffix}${wSuffix} · CP ${cp.toLocaleString('id-ID')}${hero ? ` · Dipakai: ${hero.name}` : ' · Bebas'}`;

    const handlePress = () => {
      if (onSelect) onSelect(item.id);
      else onClick?.();
    };

    return (
      <div className="rpg-grid-item w-full shrink-0">
        <button
          type="button"
          title={tooltip}
          aria-pressed={Boolean(selected)}
          onClick={handlePress}
          className={`rpg-slot group relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-xl border p-1 transition-[filter] duration-120 ${getRaritySlotClass(item.rarity)} ${
            selected ? 'rpg-slot-selected z-10' : 'hover:brightness-115'
          } ${dimmed ? 'opacity-50' : ''}`}
        >
          {/* Top-center crisp selected marker (fits cleanly between Hero avatar & +N pill) */}
          {selected && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0.5 z-20 flex h-3.5 w-3.5 -translate-x-1/2 items-center justify-center rounded-full border border-white bg-amber-300 text-black shadow-sm"
            >
              <Check className="h-2.5 w-2.5 stroke-[3.5]" />
            </span>
          )}
          {/* Top-left: Equipped Hero mini avatar + Lock + micro Weapon-Class tag */}
          <div className="pointer-events-none absolute left-1 top-1 z-10 flex flex-col items-start gap-0.5">
            {(hero || item.locked) && (
              <div className="flex items-center gap-0.5">
                {hero && (
                  <img
                    src={hero.portrait}
                    alt={hero.name}
                    className="h-[18px] w-[18px] rounded-full border border-cyan-400 bg-black object-cover object-top"
                  />
                )}
                {item.locked && (
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-amber-400/60 bg-black/90 text-amber-300">
                    <Lock className="h-2 w-2" />
                  </span>
                )}
              </div>
            )}
            {wClass && wMeta && (
              <span
                className="rounded border px-0.5 text-[6.5px] font-black leading-tight tracking-tight bg-black/88"
                style={{ borderColor: `${wMeta.color}99`, color: wMeta.color }}
              >
                {WEAPON_CLASS_MICRO_CODE[wClass]}
              </span>
            )}
          </div>

          {/* Top-right: Independent 6-tier +N Enhance pill OR ×N duplicate stack pill + micro Quality Q% */}
          <div className="pointer-events-none absolute right-1 top-1 z-10 flex flex-col items-end gap-0.5">
            {item.enhanceLevel > 0 ? (
              <span
                className={`rounded border px-1 py-0 text-[8.5px] font-black leading-tight ${getEnhanceBadgeClass(item.enhanceLevel)}`}
              >
                +{item.enhanceLevel}
              </span>
            ) : stackCount > 1 ? (
              <span className="rounded border border-amber-400/65 bg-black/92 px-1 py-0 text-[8.5px] font-black leading-tight text-amber-200">
                ×{stackCount}
              </span>
            ) : null}
            {qPct > 0 && (
              <span
                className={`rounded border bg-black/88 px-0.5 py-0 text-[6.5px] font-black leading-tight ${
                  qPct >= 95
                    ? 'border-amber-400/75 text-amber-300'
                    : qPct >= 85
                      ? 'border-emerald-500/60 text-emerald-300'
                      : 'border-zinc-700/80 text-zinc-400'
                }`}
              >
                Q{qPct}
              </span>
            )}
          </div>

          {/* Center Item Icon (zero per-tile CSS drop-shadow filter pass) */}
          <ItemIcon
            icon={item.icon}
            tint={item.tint}
            alt={item.name}
            className="h-[68%] w-[68%]"
          />

          {/* Bottom-left: Crisp T1–T5 Tier badge (never collides with avatar or +N) */}
          <span
            className={`pointer-events-none absolute bottom-1 left-1 z-10 rounded border px-1 py-0 text-[7px] font-black leading-tight ${getTierBadgeClass(item.tier)}`}
          >
            T{item.tier}
          </span>

          {/* Bottom-right: Stars + Socket Dots */}
          {(stars > 0 || maxSockets > 0) && (
            <div className="pointer-events-none absolute bottom-1 right-1 z-10 flex items-center gap-0.5 rounded bg-black/85 px-1 py-0.2">
              {stars > 0 && (
                <span
                  className={`text-[7.5px] font-black leading-none ${
                    stars >= 4 ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  ★{stars}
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

          {/* Optional bottom-center pill (e.g., CP delta / shop price) */}
          {(badgeText || badgeBottom) && (
            <div className="pointer-events-none absolute inset-x-1 bottom-4 z-10 flex flex-col items-center">
              {badgeText && (
                <span
                  className={`rounded px-1 text-[7px] font-bold ${
                    badgeTone === 'emerald'
                      ? 'bg-emerald-950/95 text-emerald-300 border border-emerald-500/50'
                      : 'bg-black/90 text-amber-300'
                  }`}
                >
                  {badgeText}
                </span>
              )}
              {badgeBottom}
            </div>
          )}
        </button>
      </div>
    );
  },
);
