import React from 'react';
import { Layers, RotateCcw } from 'lucide-react';
import {
  DEFAULT_EQUIPMENT_FILTER,
  HEROES,
  ROLE_MAP,
  WEAPON_CLASS_META,
  WEAPON_CLASS_ORDER,
  isEquipmentFilterActive,
  type EquipmentFilterState,
  type EquipmentSortBy,
  type EquipmentStatusFilter,
} from '../core/engine';
import type { RarityId, SlotId, WeaponClass } from '../core/types';

interface Props {
  value: EquipmentFilterState;
  onChange: (next: EquipmentFilterState) => void;
  /** Baseline used for Reset button detection & action */
  baseline?: EquipmentFilterState;
  totalCount?: number;
  equippedCount?: number;
  freeCount?: number;
  compact?: boolean;
  hideStatusFilter?: boolean;
  hideSlotFilter?: boolean;
  hideStarFilter?: boolean;
  hideStackToggle?: boolean;
  hideHeroMatcher?: boolean;
  allowPriceSort?: boolean;
}

const SLOT_PILLS: { id: 'all' | SlotId; label: string; short: string }[] = [
  { id: 'all', label: 'Semua', short: 'All' },
  { id: 'weapon', label: 'Senjata', short: 'Snj' },
  { id: 'helm', label: 'Helm', short: 'Hlm' },
  { id: 'armor', label: 'Zirah', short: 'Zrh' },
  { id: 'boots', label: 'Sepatu', short: 'Spt' },
  { id: 'ring', label: 'Cincin', short: 'Cnc' },
  { id: 'amulet', label: 'Jimat', short: 'Jmt' },
];

export const EquipmentFilterBar: React.FC<Props> = React.memo(
  ({
    value,
    onChange,
    baseline = DEFAULT_EQUIPMENT_FILTER,
    totalCount,
    equippedCount,
    freeCount,
    compact = false,
    hideStatusFilter = false,
    hideSlotFilter = false,
    hideStarFilter = false,
    hideStackToggle = false,
    hideHeroMatcher = false,
    allowPriceSort = false,
  }) => {
    const active = isEquipmentFilterActive(value, baseline);

    const patch = (p: Partial<EquipmentFilterState>) => onChange({ ...value, ...p });

    const selectCls = compact
      ? 'w-full min-w-0 rounded-md border border-zinc-700/80 bg-zinc-950 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200 outline-none focus:border-amber-400/70'
      : 'w-full min-w-0 rounded-lg border border-zinc-700/80 bg-zinc-950 px-1.5 py-1 text-[10px] font-semibold text-zinc-200 outline-none focus:border-amber-400/70';

    const showRow1 = !hideStatusFilter || !hideStackToggle || active;
    const selectCols = compact ? 'grid-cols-2' : hideStarFilter ? 'grid-cols-3' : 'grid-cols-4';

    return (
      <div className={compact ? 'min-w-0 max-w-full space-y-1 shrink-0' : 'min-w-0 max-w-full space-y-1.5 shrink-0'}>
        {/* Row 1: Status pills + Tumpuk +0 toggle + Reset */}
        {showRow1 && (
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {!hideStatusFilter && (
              <div
                className={`grid grid-cols-3 gap-0.5 rounded-lg border border-zinc-800 bg-black/55 p-0.5 min-w-0 ${
                  compact ? 'w-full' : 'flex-1 min-w-[150px]'
                }`}
              >
                {(
                  [
                    { id: 'all', label: 'Semua', cnt: totalCount },
                    { id: 'equipped', label: 'Dipakai', cnt: equippedCount },
                    { id: 'free', label: 'Bebas', cnt: freeCount },
                  ] as { id: EquipmentStatusFilter; label: string; cnt?: number }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => patch({ status: t.id })}
                    className={`min-w-0 rounded-md px-1 py-0.5 font-bold transition-colors truncate ${
                      compact ? 'min-h-[22px] text-[8.5px]' : 'min-h-[24px] text-[9px]'
                    } ${
                      value.status === t.id
                        ? t.id === 'equipped'
                          ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/60'
                          : 'bg-amber-500/25 text-amber-200 border border-amber-400/60'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    {t.label}
                    {t.cnt !== undefined && !compact ? ` (${t.cnt})` : ''}
                  </button>
                ))}
              </div>
            )}

            {!hideStackToggle && (
              <button
                type="button"
                onClick={() => patch({ stackDuplicates: !value.stackDuplicates })}
                title="Gabungkan duplikat +0 bebas yang sama menjadi 1 tumpukan (roll CP tertinggi ditampilkan)"
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border font-bold transition-colors ${
                  compact ? 'min-h-[22px] px-2 text-[8.5px]' : 'min-h-[26px] px-2 text-[9px]'
                } ${
                  value.stackDuplicates
                    ? 'border-amber-400/80 bg-amber-500/22 text-amber-200'
                    : 'border-zinc-700/80 bg-black/55 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Layers className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
                <span>Tumpuk +0</span>
              </button>
            )}

            {active && (
              <button
                type="button"
                onClick={() => onChange({ ...baseline, stackDuplicates: value.stackDuplicates })}
                title="Reset semua filter equipment"
                className={`inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-rose-500/50 bg-rose-950/55 font-bold text-rose-200 hover:bg-rose-900/70 ${
                  compact ? 'min-h-[22px] px-2 text-[8.5px]' : 'min-h-[26px] px-2 text-[9px]'
                }`}
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {/* Row 2: Slot Pill Strip (flex-wrap in compact mode so 0 labels clip inside narrow sidebars) */}
        {!hideSlotFilter && (
          <div className={compact ? 'flex flex-wrap gap-0.5 min-w-0' : 'grid grid-cols-7 gap-0.5 min-w-0'}>
            {SLOT_PILLS.map((s) => {
              const sel = value.slot === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  title={s.label}
                  onClick={() =>
                    patch({
                      slot: s.id,
                      weaponClass: s.id !== 'all' && s.id !== 'weapon' ? 'all' : value.weaponClass,
                    })
                  }
                  className={`truncate rounded-md border font-bold transition-colors ${
                    compact
                      ? 'min-h-[21px] flex-1 min-w-[28px] px-1 text-[8px] text-center'
                      : 'min-h-[24px] px-1 text-[9px]'
                  } ${
                    sel
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                  }`}
                >
                  {compact ? s.short : s.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Row 2b: Weapon Class Sub-Filter (visible when slot is 'weapon' or 'all') */}
        {!hideSlotFilter && (value.slot === 'weapon' || value.slot === 'all') && (
          <div className="flex min-w-0 items-center gap-1">
            <select
              aria-label="Filter Kelas Senjata"
              value={value.weaponClass ?? 'all'}
              onChange={(e) => {
                const wc = e.target.value as 'all' | WeaponClass;
                patch({
                  weaponClass: wc,
                  slot: wc !== 'all' ? 'weapon' : value.slot,
                });
              }}
              className={selectCls}
            >
              <option value="all">Kelas Senjata: Semua (6 Role)</option>
              {WEAPON_CLASS_ORDER.map((wc) => (
                <option key={wc} value={wc}>
                  {WEAPON_CLASS_META[wc].name} ({WEAPON_CLASS_META[wc].roleLabel})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Row 2c: Smart Hero Matcher Selector (v3.6.3c — ranks 50+ identical items by Hero Sub-Stat priority!) */}
        {!hideHeroMatcher && (
          <div className="flex min-w-0 items-center gap-1">
            <select
              aria-label="Cocokkan Equipment untuk Hero"
              value={value.matchHeroId ?? ''}
              onChange={(e) => {
                const hid = e.target.value;
                patch({
                  matchHeroId: hid,
                  sortBy: hid ? 'heroMatch' : value.sortBy === 'heroMatch' ? 'cp' : value.sortBy,
                });
              }}
              className={`${selectCls} ${
                value.matchHeroId ? 'border-amber-400/75 text-amber-200 bg-amber-950/35' : ''
              }`}
            >
              <option value="">★ Cocokkan Hero: Off</option>
              {HEROES.map((h) => (
                <option key={h.id} value={h.id}>
                  ★ Cocok: {h.name} ({ROLE_MAP[h.roleId]?.name ?? h.role})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Row 3: Rarity | Tier | Stars | SortBy (2x2 grid in compact mode for crisp readable selects) */}
        <div className={`grid gap-1 min-w-0 ${selectCols}`}>
          <select
            aria-label="Filter Rarity"
            value={value.rarity}
            onChange={(e) => patch({ rarity: e.target.value as 'all' | RarityId })}
            className={selectCls}
          >
            <option value="all">Rarity: All</option>
            <option value="mythic">Mythic</option>
            <option value="legendary">Legendary</option>
            <option value="epic">Epic</option>
            <option value="rare">Rare</option>
            <option value="common">Common</option>
          </select>

          <select
            aria-label="Filter Tier"
            value={String(value.tier)}
            onChange={(e) =>
              patch({
                tier: e.target.value === 'all' ? 'all' : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5),
              })
            }
            className={selectCls}
          >
            <option value="all">Tier: All</option>
            <option value="5">T5</option>
            <option value="4">T4</option>
            <option value="3">T3</option>
            <option value="2">T2</option>
            <option value="1">T1</option>
          </select>

          {!hideStarFilter && (
            <select
              aria-label="Filter Bintang"
              value={String(value.stars)}
              onChange={(e) =>
                patch({
                  stars: e.target.value === 'all' ? 'all' : (Number(e.target.value) as 0 | 1 | 2 | 3 | 4 | 5),
                })
              }
              className={selectCls}
            >
              <option value="all">★: All</option>
              <option value="5">★5</option>
              <option value="4">★4</option>
              <option value="3">★3</option>
              <option value="2">★2</option>
              <option value="1">★1</option>
              <option value="0">★0</option>
            </select>
          )}

          <select
            aria-label="Urutkan Equipment"
            value={value.sortBy}
            onChange={(e) => patch({ sortBy: e.target.value as EquipmentSortBy })}
            className={selectCls}
          >
            <option value="cp">Urut: CP</option>
            {value.matchHeroId && <option value="heroMatch">Urut: Cocok Hero</option>}
            <option value="quality">Urut: Kualitas</option>
            <option value="enhance">Urut: +Lv</option>
            <option value="stars">Urut: ★</option>
            <option value="rarity">Urut: Rarity</option>
            <option value="tier">Urut: Tier</option>
            {allowPriceSort && <option value="price">Urut: Harga</option>}
          </select>
        </div>
      </div>
    );
  },
);
