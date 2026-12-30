import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCheck,
  Flame,
  Gem,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  GEM_META,
  ITEM_ICONS,
  RARITY_META,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  WEAPON_CLASS_META,
  canInheritSameTierRarity,
  getGearInheritancePreview,
  getItemMaxEnhance,
  getItemMaxSockets,
  getItemPowerScore,
  getItemWeaponClass,
} from '../../core/engine';
import type {
  CraftedItem,
  GameState,
  GearInheritanceOptions,
  GearInheritancePreview,
} from '../../core/types';
import { ItemIcon, getTierBadgeClass } from '../../components/ItemCard';
import { OwnershipBadge } from '../../components/EquipmentMeta';
import { GearComparePanel } from '../../components/GearComparePanel';

interface Props {
  state: GameState;
  donorItem: CraftedItem | undefined;
  targetItem: CraftedItem | undefined;
  activeSlot: 'donor' | 'target';
  matchHeroId?: string;
  onSelectActiveSlot: (slot: 'donor' | 'target') => void;
  onClearDonor: () => void;
  onClearTarget: () => void;
  onSwapPedestals: () => void;
  onInheritGear: (
    opts: GearInheritanceOptions,
  ) => { ok: false; error: string } | { ok: true; preview: GearInheritancePreview };
  onCompleteReset: () => void;
}

function summarizeSubStats(item: CraftedItem): string {
  const subs = item.subStats ?? [];
  if (subs.length === 0) return 'Kosong';
  const sss = subs.filter((s) => s.grade === 'SSS').length;
  const ss = subs.filter((s) => s.grade === 'SS').length;
  if (sss > 0) return `${sss}× SSS${ss > 0 ? ` · ${ss}× SS` : ''} (${subs.length} baris)`;
  if (ss > 0) return `${ss}× SS (${subs.length} baris)`;
  return `${subs.length} baris`;
}

export const GearInheritancePanel: React.FC<Props> = ({
  state,
  donorItem,
  targetItem,
  activeSlot,
  matchHeroId,
  onSelectActiveSlot,
  onClearDonor,
  onClearTarget,
  onSwapPedestals,
  onInheritGear,
  onCompleteReset,
}) => {
  const [transferLevel, setTransferLevel] = useState(true);
  const [transferGems, setTransferGems] = useState(true);
  const [transferSubStats, setTransferSubStats] = useState(false);
  const [transferStars, setTransferStars] = useState(false);
  const [levelMode, setLevelMode] = useState<'swap' | 'transfer'>('swap');
  const [useScroll, setUseScroll] = useState(true);
  const [lastNote, setLastNote] = useState<string | null>(null);

  const sameTierRarity = Boolean(donorItem && targetItem && canInheritSameTierRarity(donorItem, targetItem));

  // Auto-select eligible beneficial layers whenever a new Donor/Target pair is picked
  useEffect(() => {
    if (!donorItem || !targetItem) return;
    const sameTR = canInheritSameTierRarity(donorItem, targetItem);
    const hasLv = (donorItem.enhanceLevel ?? 0) > 0 || (targetItem.enhanceLevel ?? 0) > 0;
    const hasGems = (donorItem.gems?.length ?? 0) > 0 || (targetItem.gems?.length ?? 0) > 0;
    const hasDiffStars = sameTR && (donorItem.stars ?? 0) !== (targetItem.stars ?? 0);
    const hasSubs = sameTR && ((donorItem.subStats?.length ?? 0) > 0 || (targetItem.subStats?.length ?? 0) > 0);

    setTransferLevel(hasLv);
    setTransferGems(hasGems);
    setTransferStars(hasDiffStars);
    setTransferSubStats(hasSubs && (donorItem.qualityScore ?? 0) < (targetItem.qualityScore ?? 0));
    setLevelMode((targetItem.enhanceLevel ?? 0) > 0 ? 'swap' : 'swap');
  }, [donorItem?.id, targetItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollStock = state.transferScrolls ?? 0;
  const effectiveScroll = useScroll && scrollStock > 0;

  const preview = useMemo(() => {
    if (!donorItem || !targetItem) return null;
    return getGearInheritancePreview(donorItem, targetItem, {
      transferLevel,
      transferGems,
      transferSubStats: sameTierRarity && transferSubStats,
      transferStars: sameTierRarity && transferStars,
      levelMode,
      useScroll: effectiveScroll,
    });
  }, [donorItem, effectiveScroll, levelMode, sameTierRarity, targetItem, transferGems, transferLevel, transferStars, transferSubStats]);

  const donorCpBefore = donorItem ? getItemPowerScore(donorItem) : 0;
  const targetCpBefore = targetItem ? getItemPowerScore(targetItem) : 0;
  const donorWeaponClass = donorItem ? getItemWeaponClass(donorItem) : undefined;
  const donorWeaponMeta = donorWeaponClass ? WEAPON_CLASS_META[donorWeaponClass] : null;
  const qualityDelta =
    donorItem && targetItem
      ? Math.round((targetItem.qualityScore ?? 0) - (donorItem.qualityScore ?? 0))
      : 0;

  const handleToggleStars = (checked: boolean) => {
    setTransferStars(checked);
    // Prevent accidental level cap truncation when Donor has high enhance > Target's old star cap
    if (
      checked &&
      donorItem &&
      targetItem &&
      (donorItem.enhanceLevel ?? 0) > getItemMaxEnhance(targetItem.stars ?? 0)
    ) {
      setTransferLevel(true);
    }
  };

  const handleSelectAllEligible = () => {
    if (!donorItem || !targetItem) return;
    const sameTR = canInheritSameTierRarity(donorItem, targetItem);
    setTransferLevel((donorItem.enhanceLevel ?? 0) > 0 || (targetItem.enhanceLevel ?? 0) > 0);
    setTransferGems((donorItem.gems?.length ?? 0) > 0 || (targetItem.gems?.length ?? 0) > 0);
    setTransferSubStats(sameTR && ((donorItem.subStats?.length ?? 0) > 0 || (targetItem.subStats?.length ?? 0) > 0));
    setTransferStars(sameTR && (donorItem.stars ?? 0) !== (targetItem.stars ?? 0));
  };

  const canAfford = Boolean(
    preview?.valid &&
      (preview.freeGemsOnly ||
        (preview.scrollCost > 0
          ? scrollStock >= preview.scrollCost
          : state.gold >= preview.goldCost && (state.materials.enhance_stone ?? 0) >= preview.stoneCost)),
  );

  const handleExecute = () => {
    if (!donorItem || !targetItem || !preview?.valid) return;
    const res = onInheritGear({
      donorId: donorItem.id,
      targetId: targetItem.id,
      transferLevel,
      transferGems,
      transferSubStats: sameTierRarity && transferSubStats,
      transferStars: sameTierRarity && transferStars,
      levelMode,
      useScroll: effectiveScroll,
    });
    if (res.ok) {
      const p = res.preview;
      const summary: string[] = [];
      if (p.transferStars) summary.push(`Bintang ★${p.donorOldStars}→★${p.targetNewStars}`);
      if (p.transferLevel) summary.push(`Level +${p.donorOldLevel}→+${p.targetNewLevel}`);
      if (p.transferGems) summary.push(`Batu (${p.gemsMovedToTarget} masuk)`);
      if (p.transferSubStats) summary.push('Sub-Stat ditukar');
      if (p.refundedStones > 0) summary.push(`Refund +${p.refundedStones} Batu+`);
      if (p.gemsReturnedToBag > 0) summary.push(`${p.gemsReturnedToBag} Batu→Laci`);
      setLastNote(`Berhasil: ${targetItem.name} kini menerima ${summary.join(' · ')}.`);
      onCompleteReset();
    }
  };

  return (
    <div className="flex flex-1 flex-col justify-start gap-2.5">
      {lastNote && (
        <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/60 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-100">
          {lastNote}
        </div>
      )}

      <div className="rounded-2xl border border-sky-500/35 bg-black/55 p-3 space-y-3">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-sky-200">
              Altar Pewarisan Gear (Non-Destruktif · 0% Gagal)
            </h3>
            <p className="text-[10px] text-zinc-400">
              Donor <strong>TIDAK hancur</strong>. Pindah Batu Roh saja <strong className="text-emerald-300">GRATIS</strong>;
              Level/Bintang/Sub-Stat cukup maks <strong className="text-sky-300">1× Gulungan</strong> (atau Gold).
            </p>
          </div>
          {donorItem && targetItem && (
            <button
              type="button"
              onClick={handleSelectAllEligible}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/18 px-2.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Wariskan Semua yang Memenuhi Syarat</span>
            </button>
          )}
        </div>

        {/* 2 Interactive Pedestals + Swap */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
          {/* Donor Pedestal */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectActiveSlot('donor')}
            onKeyDown={(e) => e.key === 'Enter' && onSelectActiveSlot('donor')}
            className={`relative flex min-h-[132px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 p-2.5 text-center transition-colors ${
              activeSlot === 'donor'
                ? 'border-amber-400 bg-amber-950/35'
                : 'border-zinc-700/80 bg-black/60 hover:border-amber-400/60'
            }`}
          >
            {donorItem && (
              <button
                type="button"
                aria-label="Kosongkan Donor"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearDonor();
                }}
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-700 bg-black/85 text-zinc-300 hover:border-rose-400 hover:text-rose-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {donorItem ? (
              <>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[8px] font-black uppercase text-amber-300">
                    Donor (Utuh)
                  </span>
                  <span
                    className={`rounded border px-1 py-0.2 text-[8px] font-black ${
                      donorItem.qualityScore >= 95
                        ? 'border-amber-400/75 bg-amber-950/80 text-amber-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    Q{Math.round(donorItem.qualityScore ?? 0)}%
                  </span>
                  <OwnershipBadge item={donorItem} compact />
                </div>
                <div
                  className={`rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[donorItem.rarity].border}`}
                >
                  <ItemIcon icon={donorItem.icon} tint={donorItem.tint} alt={donorItem.name} className="h-full w-full" />
                  <span className={`absolute bottom-0.5 left-0.5 rounded border px-1 text-[7px] font-black ${getTierBadgeClass(donorItem.tier)}`}>
                    T{donorItem.tier}
                  </span>
                  {donorItem.enhanceLevel > 0 && (
                    <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-amber-300">
                      +{donorItem.enhanceLevel}
                    </span>
                  )}
                </div>
                <div className="w-full truncate text-[11px] font-bold text-[#f2ece1]">{donorItem.name}</div>
                <div className="text-[9px] text-zinc-300">
                  <span style={{ color: RARITY_META[donorItem.rarity].color }}>{RARITY_META[donorItem.rarity].label}</span>
                  {' · '}★{donorItem.stars ?? 0} · Batu {donorItem.gems?.length ?? 0}/{getItemMaxSockets(donorItem.rarity, donorItem.tier)}
                </div>
                <div className="text-[8.5px] text-zinc-400">
                  {summarizeSubStats(donorItem)} · CP {donorCpBefore.toLocaleString('id-ID')}
                </div>
              </>
            ) : (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-amber-400/65 bg-amber-950/30 text-amber-300">
                  <Plus className="h-5 w-5" />
                </div>
                <div className="text-[11px] font-bold text-amber-200">+ Pilih Donor (Asal Progres)</div>
                <div className="text-[9px] text-zinc-400">Boleh +1+, bersocket Batu, ★1+, atau Sub-Stat</div>
              </>
            )}
          </div>

          {/* Center Swap Control */}
          <div className="flex flex-col items-center justify-center gap-1.5">
            {donorItem && targetItem ? (
              <button
                type="button"
                onClick={onSwapPedestals}
                title="Tukar posisi Donor & Penerima"
                className="btn-murim-obsidian flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/70 text-sky-200 hover:border-amber-400"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-800 bg-black/60 text-zinc-500">
                <ArrowRight className="h-4 w-4" />
              </div>
            )}
            <span className="text-[8px] font-bold uppercase text-sky-300">
              {donorItem && targetItem ? '⇄ Balik' : 'Wariskan'}
            </span>
          </div>

          {/* Target / Penerima Pedestal */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectActiveSlot('target')}
            onKeyDown={(e) => e.key === 'Enter' && onSelectActiveSlot('target')}
            className={`relative flex min-h-[132px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 p-2.5 text-center transition-colors ${
              activeSlot === 'target'
                ? 'border-emerald-400 bg-emerald-950/35'
                : 'border-zinc-700/80 bg-black/60 hover:border-emerald-400/60'
            }`}
          >
            {targetItem && (
              <button
                type="button"
                aria-label="Kosongkan Penerima"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearTarget();
                }}
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-zinc-700 bg-black/85 text-zinc-300 hover:border-rose-400 hover:text-rose-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {targetItem ? (
              <>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[8px] font-black uppercase text-emerald-300">
                    Penerima
                  </span>
                  <span
                    className={`rounded border px-1 py-0.2 text-[8px] font-black ${
                      targetItem.qualityScore >= 95
                        ? 'border-amber-400/75 bg-amber-950/80 text-amber-200'
                        : 'border-emerald-500/60 bg-emerald-950/70 text-emerald-200'
                    }`}
                  >
                    Q{Math.round(targetItem.qualityScore ?? 0)}%
                    {donorItem && qualityDelta !== 0 ? ` (${qualityDelta > 0 ? '+' : ''}${qualityDelta}%)` : ''}
                  </span>
                  <OwnershipBadge item={targetItem} compact />
                </div>
                <div
                  className={`rpg-slot relative flex h-14 w-14 items-center justify-center rounded-xl border-2 p-1.5 ${RARITY_META[targetItem.rarity].border}`}
                >
                  <ItemIcon icon={targetItem.icon} tint={targetItem.tint} alt={targetItem.name} className="h-full w-full" />
                  <span className={`absolute bottom-0.5 left-0.5 rounded border px-1 text-[7px] font-black ${getTierBadgeClass(targetItem.tier)}`}>
                    T{targetItem.tier}
                  </span>
                  {targetItem.enhanceLevel > 0 && (
                    <span className="absolute right-0.5 top-0.5 rounded bg-black/95 px-1 text-[8px] font-black text-emerald-300">
                      +{targetItem.enhanceLevel}
                    </span>
                  )}
                </div>
                <div className="w-full truncate text-[11px] font-bold text-[#f2ece1]">{targetItem.name}</div>
                <div className="text-[9px] text-zinc-300">
                  <span style={{ color: RARITY_META[targetItem.rarity].color }}>{RARITY_META[targetItem.rarity].label}</span>
                  {' · '}★{targetItem.stars ?? 0} · Batu {targetItem.gems?.length ?? 0}/{getItemMaxSockets(targetItem.rarity, targetItem.tier)}
                </div>
                <div className="text-[8.5px] text-zinc-400">
                  {summarizeSubStats(targetItem)} · CP {targetCpBefore.toLocaleString('id-ID')}
                </div>
              </>
            ) : (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-emerald-400/65 bg-emerald-950/30 text-emerald-300">
                  <Plus className="h-5 w-5" />
                </div>
                <div className="text-[11px] font-bold text-emerald-200">
                  + Pilih Penerima{' '}
                  {donorItem
                    ? donorWeaponMeta
                      ? `(${donorWeaponMeta.shortName})`
                      : `(${SLOT_LABELS[donorItem.slot]})`
                    : '(Slot Sama)'}
                </div>
                <div className="text-[9px] text-zinc-400">
                  {donorItem ? 'Pilih dari daftar kiri (cek pill Q% & Urut: Kualitas)' : 'Isi Slot Donor terlebih dahulu'}
                </div>
              </>
            )}
          </div>
        </div>

        {/* 4 Modular Layer Checkboxes + Transparent Before -> After Preview */}
        {donorItem && targetItem && preview ? (
          <div className="space-y-2.5 border-t border-zinc-800/90 pt-2.5">
            {/* Direction Guard Banner when Donor (+0 ★0) is weaker than Recipient (+90 ★5) */}
            {((donorItem.enhanceLevel ?? 0) < (targetItem.enhanceLevel ?? 0) ||
              ((donorItem.enhanceLevel ?? 0) === (targetItem.enhanceLevel ?? 0) &&
                (donorItem.stars ?? 0) < (targetItem.stars ?? 0))) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/65 bg-amber-950/45 px-3 py-1.5 text-[10px] text-amber-100">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    Perhatian: <strong>Penerima (+{targetItem.enhanceLevel} ★{targetItem.stars ?? 0})</strong> lebih tinggi dari{' '}
                    <strong>Donor (+{donorItem.enhanceLevel} ★{donorItem.stars ?? 0})</strong>!
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onSwapPedestals}
                  className="rounded-lg border border-amber-300/75 bg-amber-500/25 px-2 py-0.5 text-[9.5px] font-black text-amber-100 hover:bg-amber-500/40"
                >
                  ⇄ Balik Arah
                </button>
              </div>
            )}

            {/* 3-Block Side-by-Side Comparison (Base Stats vs Sub-Stats vs Gems) */}
            <GearComparePanel
              leftItem={donorItem}
              rightItem={targetItem}
              leftLabel="Donor"
              rightLabel="Penerima"
              heroId={targetItem.equippedBy ?? donorItem.equippedBy ?? matchHeroId ?? null}
              compact
            />

            {/* 4 Layer Cards */}
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {/* Layer 1: Enhance Level */}
              <label
                className={`flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[10px] transition-colors ${
                  !preview.canTransferLevel
                    ? 'border-zinc-800 bg-black/35 opacity-55 cursor-not-allowed'
                    : transferLevel
                      ? 'border-orange-400/70 bg-orange-950/25 cursor-pointer'
                      : 'border-zinc-800 bg-black/55 hover:border-zinc-600 cursor-pointer'
                }`}
              >
                <span className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    disabled={!preview.canTransferLevel}
                    checked={transferLevel && preview.canTransferLevel}
                    onChange={(e) => setTransferLevel(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-orange-400"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-bold text-orange-200">
                      <Flame className="h-3 w-3 shrink-0" /> Level Penguatan
                    </span>
                    <span className="block text-[9px] text-zinc-400">
                      +{donorItem.enhanceLevel} ↔ +{targetItem.enhanceLevel} · Boleh Lintas Tier
                    </span>
                  </span>
                </span>
                {preview.canTransferLevel && transferLevel && targetItem.enhanceLevel > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setLevelMode((m) => (m === 'swap' ? 'transfer' : 'swap'));
                    }}
                    className="shrink-0 rounded border border-amber-400/50 bg-black/75 px-1.5 py-0.5 text-[8.5px] font-bold text-amber-200"
                  >
                    {levelMode === 'swap' ? 'Mode: Tukar' : 'Mode: +0'}
                  </button>
                )}
              </label>

              {/* Layer 2: Spirit Gems */}
              <label
                className={`flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[10px] transition-colors ${
                  !preview.canTransferGems
                    ? 'border-zinc-800 bg-black/35 opacity-55 cursor-not-allowed'
                    : transferGems
                      ? 'border-emerald-400/70 bg-emerald-950/25 cursor-pointer'
                      : 'border-zinc-800 bg-black/55 hover:border-zinc-600 cursor-pointer'
                }`}
              >
                <span className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    disabled={!preview.canTransferGems}
                    checked={transferGems && preview.canTransferGems}
                    onChange={(e) => setTransferGems(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-emerald-400"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-bold text-emerald-200">
                      <Gem className="h-3 w-3 shrink-0" /> Batu Roh (3-Socket)
                    </span>
                    <span className="block text-[9px] text-zinc-400">
                      Tukar {donorItem.gems?.length ?? 0} ↔ {targetItem.gems?.length ?? 0} Batu · Lintas Tier OK
                    </span>
                  </span>
                </span>
                <span className="shrink-0 rounded border border-emerald-500/45 bg-emerald-950/75 px-1.5 py-0.5 text-[8px] font-black text-emerald-300">
                  GRATIS
                </span>
              </label>

              {/* Layer 3: Sub-Stat Reforge */}
              <label
                className={`flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[10px] transition-colors ${
                  !sameTierRarity || !preview.canTransferSubStats
                    ? 'border-zinc-800 bg-black/35 opacity-55 cursor-not-allowed'
                    : transferSubStats
                      ? 'border-purple-400/70 bg-purple-950/25 cursor-pointer'
                      : 'border-zinc-800 bg-black/55 hover:border-zinc-600 cursor-pointer'
                }`}
              >
                <span className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    disabled={!sameTierRarity || !preview.canTransferSubStats}
                    checked={sameTierRarity && transferSubStats}
                    onChange={(e) => setTransferSubStats(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-purple-400"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-bold text-purple-200">
                      <Sparkles className="h-3 w-3 shrink-0" /> Sub-Stat Reforge
                    </span>
                    <span className="block text-[9px] text-zinc-400">
                      {sameTierRarity
                        ? `Tukar ${summarizeSubStats(donorItem)} ↔ ${summarizeSubStats(targetItem)}`
                        : 'Khusus Sesama Tier & Rarity'}
                    </span>
                  </span>
                </span>
                {!sameTierRarity && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[8px] font-bold text-zinc-400">
                    <Lock className="h-2.5 w-2.5" /> T{donorItem.tier} {RARITY_META[donorItem.rarity].label}
                  </span>
                )}
              </label>

              {/* Layer 4: Star Ascension */}
              <label
                className={`flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[10px] transition-colors ${
                  !sameTierRarity || !preview.canTransferStars
                    ? 'border-zinc-800 bg-black/35 opacity-55 cursor-not-allowed'
                    : transferStars
                      ? 'border-amber-400/75 bg-amber-950/25 cursor-pointer'
                      : 'border-zinc-800 bg-black/55 hover:border-zinc-600 cursor-pointer'
                }`}
              >
                <span className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    disabled={!sameTierRarity || !preview.canTransferStars}
                    checked={sameTierRarity && transferStars}
                    onChange={(e) => handleToggleStars(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-amber-400"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-bold text-amber-200">
                      <Star className="h-3 w-3 shrink-0" /> Bintang Ascension
                    </span>
                    <span className="block text-[9px] text-zinc-400">
                      {sameTierRarity
                        ? preview.canTransferStars
                          ? `Tukar ★${donorItem.stars ?? 0} ↔ ★${targetItem.stars ?? 0} (diproses sebelum Level!)`
                          : 'Bintang kedua item sudah sama'
                        : 'Khusus Sesama Tier & Rarity'}
                    </span>
                  </span>
                </span>
                {!sameTierRarity && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[8px] font-bold text-zinc-400">
                    <Lock className="h-2.5 w-2.5" /> Anti-Exploit
                  </span>
                )}
              </label>
            </div>

            {preview.valid ? (
              <>
                {/* Before -> After Transparent Summary */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-amber-500/30 bg-black/65 px-2.5 py-2 text-[10px] space-y-0.5">
                    <div className="flex items-center justify-between gap-1 font-bold text-amber-200">
                      <span className="truncate">{donorItem.name} (Donor · Q{Math.round(donorItem.qualityScore ?? 0)}%)</span>
                    </div>
                    <div className="text-[9.5px] text-zinc-300">
                      ★{preview.donorOldStars} +{preview.donorOldLevel} →{' '}
                      <strong className="text-sky-300">★{preview.donorNewStars} +{preview.donorNewLevel}</strong>
                      {preview.transferGems && (
                        <span className="ml-1.5 text-emerald-300">· {preview.gemsMovedToDonor} Batu</span>
                      )}
                      {preview.transferSubStats && (
                        <span className="ml-1.5 text-purple-300">· Sub-Stat ditukar</span>
                      )}
                    </div>
                    <div className="text-[9.5px] font-bold text-zinc-400">
                      CP {preview.donorCpBefore.toLocaleString('id-ID')} →{' '}
                      <span className={preview.donorCpAfter >= preview.donorCpBefore ? 'text-emerald-300' : 'text-amber-300'}>
                        {preview.donorCpAfter.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/40 bg-black/65 px-2.5 py-2 text-[10px] space-y-0.5">
                    <div className="flex items-center justify-between gap-1 font-bold text-emerald-200">
                      <span className="truncate">{targetItem.name} (Penerima · Q{Math.round(targetItem.qualityScore ?? 0)}%)</span>
                    </div>
                    <div className="text-[9.5px] text-zinc-300">
                      ★{preview.targetOldStars} +{preview.targetOldLevel} →{' '}
                      <strong className="text-emerald-300">★{preview.targetNewStars} +{preview.targetNewLevel}</strong>
                      {preview.transferGems && (
                        <span className="ml-1.5 text-emerald-300">· {preview.gemsMovedToTarget} Batu</span>
                      )}
                      {preview.transferSubStats && (
                        <span className="ml-1.5 text-purple-300">· {summarizeSubStats(donorItem)}</span>
                      )}
                    </div>
                    <div className="text-[9.5px] font-bold text-zinc-400">
                      CP {preview.targetCpBefore.toLocaleString('id-ID')} →{' '}
                      <span className={preview.targetCpAfter >= preview.targetCpBefore ? 'text-emerald-300' : 'text-rose-300'}>
                        {preview.targetCpAfter.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Gem chips preview if moving gems */}
                {preview.transferGems && (donorItem.gems?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-950/20 px-2.5 py-1 text-[9px] text-emerald-200">
                    <span className="font-bold">Batu Donor → Penerima:</span>
                    {donorItem.gems!.map((g) => (
                      <span key={g.id} className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-black/70 px-1.5 py-0.2 text-zinc-200">
                        <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-3 w-3 object-contain" />
                        {GEM_META[g.kind].name} T{g.tier}
                      </span>
                    ))}
                    {preview.gemsReturnedToBag > 0 && (
                      <span className="font-bold text-amber-300">
                        (+{preview.gemsReturnedToBag} Batu berlebih otomatis aman ke Laci Batu)
                      </span>
                    )}
                  </div>
                )}

                {/* Sub-stat line preview when swapping sub-stats */}
                {preview.transferSubStats && (donorItem.subStats?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-950/20 px-2.5 py-1 text-[9px] text-purple-200">
                    <span className="font-bold">Sub-Stat ke Penerima:</span>
                    {donorItem.subStats.map((s, idx) => (
                      <span
                        key={`${s.key}_${idx}`}
                        className="rounded border border-zinc-700 bg-black/70 px-1.5 py-0.2 font-semibold"
                        style={{ color: SUBSTAT_GRADE_META[s.grade ?? 'B'].color }}
                      >
                        [{s.grade ?? 'B'}] {s.label} +{s.value}{s.suffix}
                      </span>
                    ))}
                  </div>
                )}

                {/* Star Cap Warning or 80% Stone Refund Banner */}
                {preview.starCapWarning && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-400/60 bg-rose-950/45 px-3 py-1.5 text-[10px] text-rose-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                    <span>{preview.starCapWarning}</span>
                  </div>
                )}
                {preview.refundedStones > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-950/45 px-3 py-1.5 text-[10px] text-amber-100">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <span>
                      Selisih level di atas cap bintang (+{preview.targetNewCap}) dikembalikan{' '}
                      <strong className="text-emerald-300">+{preview.refundedStones} Batu Penguatan (Refund 80%)</strong> ke Tas!
                    </span>
                  </div>
                )}

                {/* Cost Payment Mode + Execute */}
                {!preview.freeGemsOnly && (
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-black/55 px-2.5 py-1.5 text-[10px] text-zinc-200">
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={effectiveScroll}
                        disabled={scrollStock <= 0}
                        onChange={(e) => setUseScroll(e.target.checked)}
                        className="h-3.5 w-3.5 accent-sky-400"
                      />
                      <img src={ITEM_ICONS.transfer_scroll} alt="Gulungan" className="h-4 w-4 object-contain" />
                      <span>Pakai 1× Gulungan Pewarisan (Mencakup SEMUA lapisan terpilih · Gratis Gold &amp; Batu+)</span>
                    </span>
                    <strong className={scrollStock > 0 ? 'text-sky-300' : 'text-zinc-500'}>
                      Stok: {scrollStock}
                    </strong>
                  </label>
                )}

                <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black/60 px-3 py-1.5 text-[11px]">
                  <span className="text-zinc-400">Total Biaya Pewarisan:</span>
                  {preview.freeGemsOnly ? (
                    <strong className="text-emerald-300">GRATIS (0 Gulungan · 0 Gold)</strong>
                  ) : preview.scrollCost > 0 ? (
                    <strong className="text-sky-300">1× Gulungan Pewarisan (0 Gold · 0 Batu+)</strong>
                  ) : (
                    <span className="inline-flex items-center gap-2 font-bold">
                      <span className={state.gold >= preview.goldCost ? 'text-amber-300' : 'text-rose-400'}>
                        {preview.goldCost.toLocaleString('id-ID')}g
                      </span>
                      {preview.stoneCost > 0 && (
                        <span className={(state.materials.enhance_stone ?? 0) >= preview.stoneCost ? 'text-zinc-200' : 'text-rose-400'}>
                          +{preview.stoneCost} Batu+
                        </span>
                      )}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={handleExecute}
                  className="btn-murim-jade inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs sm:text-sm font-bold disabled:opacity-40"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  <span>
                    {preview.freeGemsOnly
                      ? 'Pindah / Tukar Batu Roh (Gratis)'
                      : 'Konfirmasi Pewarisan Gear (0% Gagal)'}
                  </span>
                </button>
              </>
            ) : (
              <div className="rounded-xl border border-rose-500/45 bg-rose-950/35 px-3 py-2 text-center text-[11px] font-semibold text-rose-200">
                {preview.error}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-black/40 px-3 py-4 text-center text-[11px] text-zinc-400">
            Isi kedua altar (<strong className="text-amber-300">Donor</strong> &amp;{' '}
            <strong className="text-emerald-300">Penerima</strong>) untuk mencentang lapisan yang ingin diwariskan.
            Gunakan badge <strong className="text-amber-300">Q%</strong> &amp; sortir <strong className="text-emerald-300">Urut: Kualitas</strong> di kiri untuk membedakan gear 84% vs 99%!
          </div>
        )}
      </div>
    </div>
  );
};
