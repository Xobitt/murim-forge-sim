import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Flame,
  Gem,
  Lock,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  ITEM_ICONS,
  RARITY_META,
  getGearInheritancePreview,
  getItemMaxEnhance,
  type EquipInheritanceSuggestion,
} from '../../core/engine';
import type {
  CraftedItem,
  GameState,
  GearInheritanceOptions,
} from '../../core/types';
import { ItemIcon, getTierBadgeClass } from '../../components/ItemCard';

interface Props {
  state: GameState;
  heroName: string;
  donorItem: CraftedItem;
  candidateItem: CraftedItem;
  suggestion: EquipInheritanceSuggestion;
  onConfirmInherit: (opts: Omit<GearInheritanceOptions, 'donorId' | 'targetId'>) => void;
  onEquipPlain: () => void;
  onClose: () => void;
}

export const EquipInheritModal: React.FC<Props> = ({
  state,
  heroName,
  donorItem,
  candidateItem,
  suggestion,
  onConfirmInherit,
  onEquipPlain,
  onClose,
}) => {
  const [transferLevel, setTransferLevel] = useState(suggestion.defaultTransferLevel);
  const [transferGems, setTransferGems] = useState(suggestion.defaultTransferGems);
  const [transferSubStats, setTransferSubStats] = useState(suggestion.defaultTransferSubStats);
  const [transferStars, setTransferStars] = useState(suggestion.defaultTransferStars);
  const [useScroll, setUseScroll] = useState(true);

  const scrollStock = state.transferScrolls ?? 0;
  const effectiveScroll = useScroll && scrollStock > 0;
  const sameTR = suggestion.sameTierRarity;

  const preview = useMemo(
    () =>
      getGearInheritancePreview(donorItem, candidateItem, {
        transferLevel,
        transferGems,
        transferSubStats: sameTR && transferSubStats,
        transferStars: sameTR && transferStars,
        levelMode: 'swap',
        useScroll: effectiveScroll,
      }),
    [candidateItem, donorItem, effectiveScroll, sameTR, transferGems, transferLevel, transferStars, transferSubStats],
  );

  const canAfford = Boolean(
    preview.valid &&
      (preview.freeGemsOnly ||
        (preview.scrollCost > 0
          ? scrollStock >= preview.scrollCost
          : state.gold >= preview.goldCost &&
            (state.materials.enhance_stone ?? 0) >= preview.stoneCost)),
  );

  const handleToggleStars = (checked: boolean) => {
    setTransferStars(checked);
    if (checked && (donorItem.enhanceLevel ?? 0) > getItemMaxEnhance(candidateItem.stars ?? 0)) {
      setTransferLevel(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      onClick={onClose}
    >
      <div
        className="obsidian-glass murim-ornate w-full max-w-lg rounded-2xl border border-amber-400/55 bg-[#120f19] p-3.5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-amber-200">
              Ganti Gear &amp; Wariskan Progres? ({heroName})
            </h3>
            <p className="text-[10px] text-zinc-400">
              Gear lama masih menyimpan progres tempur. Pindahkan langsung dalam 1 klik (Non-Destruktif · 0% Gagal)!
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-black/70 text-zinc-300 hover:border-amber-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Old -> New Item Strip */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-zinc-800 bg-black/55 p-2.5 text-center">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[8px] font-black uppercase text-amber-300">Gear Lama (Donor)</div>
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-black/70 p-1 relative">
              <ItemIcon icon={donorItem.icon} tint={donorItem.tint} alt={donorItem.name} className="h-full w-full" />
              <span className={`absolute bottom-0 left-0 rounded border px-0.5 text-[6.5px] font-black ${getTierBadgeClass(donorItem.tier)}`}>
                T{donorItem.tier}
              </span>
            </div>
            <div className="truncate text-[10px] font-bold text-[#f2ece1]">{donorItem.name}</div>
            <div className="text-[9px] text-zinc-400">
              Q{Math.round(donorItem.qualityScore ?? 0)}% · ★{donorItem.stars ?? 0} +{donorItem.enhanceLevel} · {donorItem.gems?.length ?? 0} Batu
            </div>
          </div>

          <div className="flex flex-col items-center gap-0.5 text-emerald-300">
            <ArrowRight className="h-4 w-4" />
            {suggestion.qualityDelta !== 0 && (
              <span
                className={`rounded px-1 text-[8px] font-black ${
                  suggestion.qualityDelta > 0
                    ? 'bg-emerald-950/85 text-emerald-300 border border-emerald-500/50'
                    : 'bg-zinc-900 text-zinc-400 border border-zinc-700'
                }`}
              >
                {suggestion.qualityDelta > 0 ? '+' : ''}
                {suggestion.qualityDelta}% Q
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="text-[8px] font-black uppercase text-emerald-300">Gear Baru (Dipakai)</div>
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/60 bg-black/70 p-1 relative">
              <ItemIcon icon={candidateItem.icon} tint={candidateItem.tint} alt={candidateItem.name} className="h-full w-full" />
              <span className={`absolute bottom-0 left-0 rounded border px-0.5 text-[6.5px] font-black ${getTierBadgeClass(candidateItem.tier)}`}>
                T{candidateItem.tier}
              </span>
            </div>
            <div className="truncate text-[10px] font-bold text-[#f2ece1]">{candidateItem.name}</div>
            <div className="text-[9px] text-emerald-300 font-semibold">
              Q{Math.round(candidateItem.qualityScore ?? 0)}% ·{' '}
              {preview.valid
                ? `Jadi ★${preview.targetNewStars} +${preview.targetNewLevel} (CP ${preview.targetCpAfter.toLocaleString('id-ID')})`
                : `★${candidateItem.stars ?? 0} +${candidateItem.enhanceLevel}`}
            </div>
          </div>
        </div>

        {/* 4 Quick Checkboxes */}
        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <label
            className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 ${
              preview.canTransferLevel
                ? 'cursor-pointer border-orange-500/45 bg-orange-950/20 text-orange-100'
                : 'cursor-not-allowed border-zinc-800 bg-black/40 text-zinc-500'
            }`}
          >
            <input
              type="checkbox"
              disabled={!preview.canTransferLevel}
              checked={transferLevel && preview.canTransferLevel}
              onChange={(e) => setTransferLevel(e.target.checked)}
              className="h-3.5 w-3.5 accent-orange-400"
            />
            <Flame className="h-3 w-3 shrink-0 text-orange-300" />
            <span className="truncate font-bold">Level (+{donorItem.enhanceLevel})</span>
          </label>

          <label
            className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 ${
              preview.canTransferGems
                ? 'cursor-pointer border-emerald-500/45 bg-emerald-950/20 text-emerald-100'
                : 'cursor-not-allowed border-zinc-800 bg-black/40 text-zinc-500'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <input
                type="checkbox"
                disabled={!preview.canTransferGems}
                checked={transferGems && preview.canTransferGems}
                onChange={(e) => setTransferGems(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-400"
              />
              <Gem className="h-3 w-3 shrink-0 text-emerald-300" />
              <span className="truncate font-bold">Batu ({donorItem.gems?.length ?? 0})</span>
            </span>
            <span className="text-[7.5px] font-black text-emerald-300">GRATIS</span>
          </label>

          <label
            className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 ${
              sameTR && preview.canTransferSubStats
                ? 'cursor-pointer border-purple-500/45 bg-purple-950/20 text-purple-100'
                : 'cursor-not-allowed border-zinc-800 bg-black/40 text-zinc-500'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <input
                type="checkbox"
                disabled={!sameTR || !preview.canTransferSubStats}
                checked={sameTR && transferSubStats}
                onChange={(e) => setTransferSubStats(e.target.checked)}
                className="h-3.5 w-3.5 accent-purple-400"
              />
              <Sparkles className="h-3 w-3 shrink-0 text-purple-300" />
              <span className="truncate font-bold">Sub-Stat</span>
            </span>
            {!sameTR && <Lock className="h-3 w-3 shrink-0 text-zinc-500" />}
          </label>

          <label
            className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 ${
              sameTR && preview.canTransferStars
                ? 'cursor-pointer border-amber-500/45 bg-amber-950/20 text-amber-100'
                : 'cursor-not-allowed border-zinc-800 bg-black/40 text-zinc-500'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <input
                type="checkbox"
                disabled={!sameTR || !preview.canTransferStars}
                checked={sameTR && transferStars}
                onChange={(e) => handleToggleStars(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-400"
              />
              <Star className="h-3 w-3 shrink-0 text-amber-300" />
              <span className="truncate font-bold">Bintang (★{donorItem.stars ?? 0})</span>
            </span>
            {!sameTR && <Lock className="h-3 w-3 shrink-0 text-zinc-500" />}
          </label>
        </div>

        {!sameTR && (
          <div className="text-[9px] text-zinc-400">
            Sub-Stat &amp; Bintang terkunci karena beda Tier/Rarity ({RARITY_META[donorItem.rarity].label} T{donorItem.tier} → {RARITY_META[candidateItem.rarity].label} T{candidateItem.tier}).
          </div>
        )}

        {preview.starCapWarning && (
          <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/50 bg-rose-950/40 px-2.5 py-1.5 text-[9.5px] text-rose-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
            <span>{preview.starCapWarning}</span>
          </div>
        )}

        {/* Cost Strip */}
        {preview.valid && (
          <div className="space-y-1.5">
            {!preview.freeGemsOnly && scrollStock > 0 && (
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-sky-500/35 bg-black/55 px-2.5 py-1 text-[9.5px] text-zinc-200">
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={effectiveScroll}
                    onChange={(e) => setUseScroll(e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-400"
                  />
                  <img src={ITEM_ICONS.transfer_scroll} alt="Gulungan" className="h-3.5 w-3.5 object-contain" />
                  <span>Pakai 1× Gulungan Pewarisan</span>
                </span>
                <strong className="text-sky-300">Stok {scrollStock}</strong>
              </label>
            )}
            <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-black/60 px-2.5 py-1 text-[10px]">
              <span className="text-zinc-400">Biaya:</span>
              {preview.freeGemsOnly ? (
                <strong className="text-emerald-300">GRATIS (Khusus Batu Roh)</strong>
              ) : preview.scrollCost > 0 ? (
                <strong className="text-sky-300">1× Gulungan Pewarisan</strong>
              ) : (
                <span className="font-bold text-amber-300">
                  {preview.goldCost.toLocaleString('id-ID')}g
                  {preview.stoneCost > 0 ? ` + ${preview.stoneCost} Batu+` : ''}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onEquipPlain}
            className="btn-murim-obsidian min-h-[38px] rounded-xl text-[11px] font-bold text-zinc-300"
          >
            Pakai Saja (Polos)
          </button>
          <button
            type="button"
            disabled={!canAfford}
            onClick={() =>
              onConfirmInherit({
                transferLevel,
                transferGems,
                transferSubStats: sameTR && transferSubStats,
                transferStars: sameTR && transferStars,
                levelMode: 'swap',
                useScroll: effectiveScroll,
              })
            }
            className="btn-murim-jade min-h-[38px] rounded-xl font-display text-[11px] font-bold disabled:opacity-40"
          >
            Pakai &amp; Wariskan
          </button>
        </div>
      </div>
    </div>
  );
};
