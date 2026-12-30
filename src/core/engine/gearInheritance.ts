import type {
  CraftedItem,
  GameState,
  GearInheritanceOptions,
  GearInheritancePreview,
  SlotId,
  SpiritGem,
  SubStat,
} from '../types';
import { HERO_MAP, ROLE_MAP, SUBSTAT_GRADE_META } from './constants';
import {
  getItemMaxEnhance,
  getItemMaxSockets,
  getItemPowerScore,
  getTotalEnhanceStonesInvested,
} from './enhance';
import {
  WEAPON_CLASS_META,
  canHeroEquipItem,
  getHeroRequiredWeaponClass,
  getItemWeaponClass,
} from './roleStats';

/** Checks whether Donor & Target share the exact Slot (and WeaponClass for weapons). */
export function canInheritBaseMatch(donor: CraftedItem, target: CraftedItem): boolean {
  if (donor.id === target.id) return false;
  if (donor.slot !== target.slot) return false;
  if (donor.slot === 'weapon') {
    return getItemWeaponClass(donor) === getItemWeaponClass(target);
  }
  return true;
}

/**
 * Strict Anti-Exploit Gate for Sub-Stat Reforge & Star Ascension inheritance:
 * MUST match Tier + Slot (+ WeaponClass for weapons) + Rarity!
 * - Prevents raising cheap T1–T5 Common/Legendary to ★5 and inheriting onto T5 Mythic.
 * - Guarantees identical Sub-Stat line counts (1/2/3/4) on swap so zero lines corrupt or vanish.
 */
export function canInheritSameTierRarity(donor: CraftedItem, target: CraftedItem): boolean {
  if (!canInheritBaseMatch(donor, target)) return false;
  return donor.tier === target.tier && donor.rarity === target.rarity;
}

/** Checks whether an item carries at least one inheritable progression layer (allows +0 items with gems/stars/substats!). */
export function hasInheritableProgress(item: CraftedItem): boolean {
  return (
    (item.enhanceLevel ?? 0) > 0 ||
    (item.gems?.length ?? 0) > 0 ||
    (item.stars ?? 0) > 0 ||
    (item.subStats?.length ?? 0) > 0
  );
}

function scoreSubStatQuality(lines: SubStat[] | undefined): number {
  if (!lines || lines.length === 0) return 0;
  return lines.reduce((sum, l) => sum + (SUBSTAT_GRADE_META[l.grade ?? 'B']?.rank ?? 1), 0);
}

function computeGemSwapResult(
  donor: CraftedItem,
  target: CraftedItem,
): {
  nextDonorGems: SpiritGem[];
  nextTargetGems: SpiritGem[];
  overflowToBag: SpiritGem[];
  gemsMovedToTarget: number;
  gemsMovedToDonor: number;
} {
  const donorGems = donor.gems ?? [];
  const targetGems = target.gems ?? [];
  const donorMax = getItemMaxSockets(donor.rarity, donor.tier);
  const targetMax = getItemMaxSockets(target.rarity, target.tier);

  const toTarget = donorGems.slice(0, targetMax);
  const donorOverflow = donorGems.slice(targetMax);
  const toDonor = targetGems.slice(0, donorMax);
  const targetOverflow = targetGems.slice(donorMax);

  return {
    nextDonorGems: toDonor,
    nextTargetGems: toTarget,
    overflowToBag: [...donorOverflow, ...targetOverflow],
    gemsMovedToTarget: toTarget.length,
    gemsMovedToDonor: toDonor.length,
  };
}

/**
 * Pure Preview for Modular Non-Destructive Gear Inheritance (v3.6.3):
 * - 4 toggleable layers: Level (+1..+90), Spirit Gems (3-Socket), Sub-Stats (4 lines), Stars (★0..★5).
 * - Strict execution order: Stars FIRST -> Level SECOND (so ★5 +90 moves intact with 0 cap cut!) -> Gems -> Sub-Stats.
 * - Gems-only is 100% FREE (0 Scroll, 0 Gold, 0 Stones).
 * - Any combination of Level / Sub-Stats / Stars uses at most 1× Transfer Scroll (or Gold Sink + Stones fallback).
 */
export function getGearInheritancePreview(
  donor: CraftedItem,
  target: CraftedItem,
  opts: Omit<GearInheritanceOptions, 'donorId' | 'targetId'>,
): GearInheritancePreview {
  const donorOldLevel = donor.enhanceLevel ?? 0;
  const targetOldLevel = target.enhanceLevel ?? 0;
  const donorOldStars = Math.max(0, Math.min(5, Math.floor(donor.stars ?? 0)));
  const targetOldStars = Math.max(0, Math.min(5, Math.floor(target.stars ?? 0)));
  const sameWeaponClass = donor.slot !== 'weapon' || getItemWeaponClass(donor) === getItemWeaponClass(target);
  const baseMatch = canInheritBaseMatch(donor, target);
  const sameTierRarity = canInheritSameTierRarity(donor, target);

  const canTransferLevel = baseMatch && (donorOldLevel > 0 || targetOldLevel > 0);
  const canTransferGems =
    baseMatch && ((donor.gems?.length ?? 0) > 0 || (target.gems?.length ?? 0) > 0);
  const canTransferSubStats =
    sameTierRarity && ((donor.subStats?.length ?? 0) > 0 || (target.subStats?.length ?? 0) > 0);
  const canTransferStars = sameTierRarity && donorOldStars !== targetOldStars;

  const transferLevel = Boolean(opts.transferLevel);
  const transferGems = Boolean(opts.transferGems);
  const transferSubStats = Boolean(opts.transferSubStats);
  const transferStars = Boolean(opts.transferStars);
  const levelMode: 'swap' | 'transfer' = opts.levelMode ?? 'swap';

  const donorCpBefore = getItemPowerScore(donor);
  const targetCpBefore = getItemPowerScore(target);

  const invalid = (error: string): GearInheritancePreview => ({
    valid: false,
    error,
    sameTierRarity,
    sameWeaponClass,
    canTransferLevel,
    canTransferGems,
    canTransferSubStats,
    canTransferStars,
    transferLevel,
    transferGems,
    transferSubStats,
    transferStars,
    levelMode,
    donorOldLevel,
    targetOldLevel,
    donorNewLevel: donorOldLevel,
    targetNewLevel: targetOldLevel,
    donorOldStars,
    targetOldStars,
    donorNewStars: donorOldStars,
    targetNewStars: targetOldStars,
    donorNewCap: getItemMaxEnhance(donorOldStars),
    targetNewCap: getItemMaxEnhance(targetOldStars),
    refundedStones: 0,
    gemsMovedToTarget: 0,
    gemsMovedToDonor: 0,
    gemsReturnedToBag: 0,
    freeGemsOnly: false,
    scrollCost: 0,
    goldCost: 0,
    stoneCost: 0,
    donorCpBefore,
    donorCpAfter: donorCpBefore,
    targetCpBefore,
    targetCpAfter: targetCpBefore,
  });

  if (donor.id === target.id) return invalid('Pilih dua equipment yang berbeda.');
  if (donor.slot !== target.slot) return invalid('Pewarisan wajib pada slot equipment yang sama!');
  if (!sameWeaponClass) return invalid('Senjata wajib memiliki Kelas Senjata Role yang sama!');
  if (transferSubStats && !sameTierRarity) {
    return invalid('Pewarisan Sub-Stat Reforge khusus sesama Tier, Slot/Kelas, dan Rarity yang sama!');
  }
  if (transferStars && !sameTierRarity) {
    return invalid('Pewarisan Bintang Ascension khusus sesama Tier, Slot/Kelas, dan Rarity yang sama!');
  }
  if (!transferLevel && !transferGems && !transferSubStats && !transferStars) {
    return invalid('Pilih minimal 1 lapisan progres yang ingin diwariskan.');
  }
  if (transferLevel && !canTransferLevel) {
    return invalid('Kedua item masih +0 (tidak ada Level Penguatan untuk dipindah).');
  }
  if (transferLevel && levelMode === 'transfer' && donorOldLevel <= 0) {
    return invalid('Mode Transfer Level membutuhkan Donor berlevel +1 ke atas.');
  }
  if (transferGems && !canTransferGems) {
    return invalid('Kedua item tidak memiliki Batu Roh terpasang.');
  }
  if (transferStars && !canTransferStars) {
    return invalid('Tingkat Bintang kedua item sudah sama.');
  }
  if (transferSubStats && !canTransferSubStats) {
    return invalid('Kedua item tidak memiliki Sub-Stat untuk ditukar.');
  }

  // Step 1: Stars FIRST (so Recipient unlocks ★5 cap +90 BEFORE Level is transferred!)
  const donorNewStars = transferStars ? targetOldStars : donorOldStars;
  const targetNewStars = transferStars ? donorOldStars : targetOldStars;
  const donorNewCap = getItemMaxEnhance(donorNewStars);
  const targetNewCap = getItemMaxEnhance(targetNewStars);

  // Step 2: Level SECOND (handles swap, transfer, AND illegal cap guard if Stars swapped without Level!)
  const rawDonorNextLv = transferLevel ? (levelMode === 'swap' ? targetOldLevel : 0) : donorOldLevel;
  const rawTargetNextLv = transferLevel ? donorOldLevel : targetOldLevel;

  const donorNewLevel = Math.min(donorNewCap, rawDonorNextLv);
  const targetNewLevel = Math.min(targetNewCap, rawTargetNextLv);

  let overflowStones = 0;
  let starCapWarning: string | undefined;
  if (rawTargetNextLv > targetNewCap) {
    const srcForTarget = transferLevel ? donor : target;
    const totalInv = getTotalEnhanceStonesInvested({ ...srcForTarget, enhanceLevel: rawTargetNextLv });
    const keptInv = getTotalEnhanceStonesInvested({ ...srcForTarget, enhanceLevel: targetNewCap });
    overflowStones += Math.max(0, totalInv - keptInv);
  }
  if (rawDonorNextLv > donorNewCap) {
    const srcForDonor = transferLevel ? target : donor;
    const totalInv = getTotalEnhanceStonesInvested({ ...srcForDonor, enhanceLevel: rawDonorNextLv });
    const keptInv = getTotalEnhanceStonesInvested({ ...srcForDonor, enhanceLevel: donorNewCap });
    overflowStones += Math.max(0, totalInv - keptInv);
    if (!transferLevel && transferStars) {
      starCapWarning = `Bintang Donor turun ke ★${donorNewStars} (cap +${donorNewCap}); centang Level juga agar +${donorOldLevel} pindah utuh tanpa terpotong!`;
    }
  }
  const refundedStones = overflowStones > 0 ? Math.max(1, Math.round(overflowStones * 0.8)) : 0;

  // Step 3: Spirit Gems (Swap preserving socket order & returning excess to bag)
  const gemSwap = transferGems
    ? computeGemSwapResult(donor, target)
    : {
        nextDonorGems: donor.gems ?? [],
        nextTargetGems: target.gems ?? [],
        overflowToBag: [] as SpiritGem[],
        gemsMovedToTarget: 0,
        gemsMovedToDonor: 0,
      };

  // Step 4: Sub-Stat Reforge (Swap preserving locked flags on same Tier+Slot+Rarity)
  const nextDonorSubs = transferSubStats ? (target.subStats ?? []).map((s) => ({ ...s })) : donor.subStats;
  const nextTargetSubs = transferSubStats ? (donor.subStats ?? []).map((s) => ({ ...s })) : target.subStats;

  // Costs: Gems-only = FREE; otherwise 1× Scroll covers ALL layers, OR Gold Sink + Stones fallback
  const freeGemsOnly = transferGems && !transferLevel && !transferSubStats && !transferStars;
  const useScroll = Boolean(opts.useScroll) && !freeGemsOnly;
  let scrollCost = 0;
  let goldCost = 0;
  let stoneCost = 0;
  if (!freeGemsOnly) {
    if (useScroll) {
      scrollCost = 1;
    } else {
      const maxLv = Math.max(donorOldLevel, targetOldLevel);
      const tier = Math.max(donor.tier, target.tier);
      if (transferLevel) {
        goldCost += 120 + maxLv * 38;
        stoneCost += Math.max(1, Math.floor(maxLv / 8));
      }
      if (transferSubStats) {
        goldCost += 2500 * tier * tier;
      }
      if (transferStars) {
        const maxStars = Math.max(1, donorOldStars, targetOldStars);
        goldCost += 4000 * tier * tier * maxStars;
      }
    }
  }

  const donorAfter: CraftedItem = {
    ...donor,
    stars: donorNewStars,
    enhanceLevel: donorNewLevel,
    gems: gemSwap.nextDonorGems,
    subStats: nextDonorSubs,
  };
  const targetAfter: CraftedItem = {
    ...target,
    stars: targetNewStars,
    enhanceLevel: targetNewLevel,
    gems: gemSwap.nextTargetGems,
    subStats: nextTargetSubs,
  };

  return {
    valid: true,
    sameTierRarity,
    sameWeaponClass,
    canTransferLevel,
    canTransferGems,
    canTransferSubStats,
    canTransferStars,
    transferLevel,
    transferGems,
    transferSubStats,
    transferStars,
    levelMode,
    donorOldLevel,
    targetOldLevel,
    donorNewLevel,
    targetNewLevel,
    donorOldStars,
    targetOldStars,
    donorNewStars,
    targetNewStars,
    donorNewCap,
    targetNewCap,
    refundedStones,
    starCapWarning,
    gemsMovedToTarget: gemSwap.gemsMovedToTarget,
    gemsMovedToDonor: gemSwap.gemsMovedToDonor,
    gemsReturnedToBag: gemSwap.overflowToBag.length,
    freeGemsOnly,
    scrollCost,
    goldCost,
    stoneCost,
    donorCpBefore,
    donorCpAfter: getItemPowerScore(donorAfter),
    targetCpBefore,
    targetCpAfter: getItemPowerScore(targetAfter),
  };
}

/**
 * Pure Atomic Modular Gear Inheritance Execution (Non-Destructive · 0% Fail · 0 Gem Loss).
 */
export function inheritGearPure(
  state: GameState,
  opts: GearInheritanceOptions,
): { ok: false; error: string } | { ok: true; state: GameState; preview: GearInheritancePreview } {
  const donor = state.inventory.find((i) => i.id === opts.donorId);
  const target = state.inventory.find((i) => i.id === opts.targetId);
  if (!donor || !target) {
    return { ok: false, error: 'Equipment Donor atau Penerima tidak ditemukan.' };
  }

  const preview = getGearInheritancePreview(donor, target, opts);
  if (!preview.valid) {
    return { ok: false, error: preview.error ?? 'Pewarisan gear tidak valid.' };
  }

  if (preview.scrollCost > 0 && (state.transferScrolls ?? 0) < preview.scrollCost) {
    return { ok: false, error: 'Gulungan Pewarisan tidak cukup.' };
  }
  if (preview.goldCost > 0 && state.gold < preview.goldCost) {
    return { ok: false, error: `Gold tidak cukup (butuh ${preview.goldCost.toLocaleString('id-ID')}g).` };
  }
  if (preview.stoneCost > 0 && (state.materials.enhance_stone ?? 0) < preview.stoneCost) {
    return { ok: false, error: `Batu Penguatan tidak cukup (butuh ${preview.stoneCost}).` };
  }

  let nextGemsBag = state.gems;
  let nextDonorGems = donor.gems ?? [];
  let nextTargetGems = target.gems ?? [];
  if (preview.transferGems) {
    const swap = computeGemSwapResult(donor, target);
    nextDonorGems = swap.nextDonorGems;
    nextTargetGems = swap.nextTargetGems;
    if (swap.overflowToBag.length > 0) {
      nextGemsBag = [...swap.overflowToBag, ...nextGemsBag];
    }
  }

  const nextDonorSubs = preview.transferSubStats
    ? (target.subStats ?? []).map((s) => ({ ...s }))
    : donor.subStats;
  const nextTargetSubs = preview.transferSubStats
    ? (donor.subStats ?? []).map((s) => ({ ...s }))
    : target.subStats;

  const nextDonorPity =
    preview.transferLevel || preview.donorNewLevel !== preview.donorOldLevel ? 0 : donor.enhancePity;
  const nextTargetPity =
    preview.transferLevel || preview.targetNewLevel !== preview.targetOldLevel ? 0 : target.enhancePity;

  const nextInventory = state.inventory.map((it) => {
    if (it.id === donor.id) {
      return {
        ...it,
        stars: preview.donorNewStars,
        enhanceLevel: preview.donorNewLevel,
        enhancePity: nextDonorPity,
        gems: nextDonorGems,
        subStats: nextDonorSubs,
        pendingReforge: preview.transferSubStats ? null : it.pendingReforge,
      };
    }
    if (it.id === target.id) {
      return {
        ...it,
        stars: preview.targetNewStars,
        enhanceLevel: preview.targetNewLevel,
        enhancePity: nextTargetPity,
        gems: nextTargetGems,
        subStats: nextTargetSubs,
        pendingReforge: preview.transferSubStats ? null : it.pendingReforge,
      };
    }
    return it;
  });

  const nextStones =
    Math.max(0, (state.materials.enhance_stone ?? 0) - preview.stoneCost) + preview.refundedStones;

  return {
    ok: true,
    preview,
    state: {
      ...state,
      gold: state.gold - preview.goldCost,
      transferScrolls: Math.max(0, (state.transferScrolls ?? 0) - preview.scrollCost),
      materials: {
        ...state.materials,
        enhance_stone: nextStones,
      },
      gems: nextGemsBag,
      inventory: nextInventory,
      stats: {
        ...state.stats,
        highestEnhance: Math.max(
          state.stats.highestEnhance,
          preview.targetNewLevel,
          preview.donorNewLevel,
        ),
      },
    },
  };
}

export interface EquipInheritanceSuggestion {
  sameTierRarity: boolean;
  defaultTransferLevel: boolean;
  defaultTransferGems: boolean;
  defaultTransferSubStats: boolean;
  defaultTransferStars: boolean;
  qualityDelta: number;
}

/**
 * Pure Hero-Screen 1-Click QoL Detector:
 * Only returns a suggestion when the currently equipped item (`donor`) genuinely has
 * progression worth inheriting onto `candidate` — zero annoying popups otherwise!
 */
export function shouldOfferEquipInheritance(
  equippedDonor: CraftedItem | null | undefined,
  candidate: CraftedItem | null | undefined,
): EquipInheritanceSuggestion | null {
  if (!equippedDonor || !candidate) return null;
  if (!canInheritBaseMatch(equippedDonor, candidate)) return null;

  const sameTierRarity = canInheritSameTierRarity(equippedDonor, candidate);
  const wantLevel = (equippedDonor.enhanceLevel ?? 0) > (candidate.enhanceLevel ?? 0);
  const candidateMaxSockets = getItemMaxSockets(candidate.rarity, candidate.tier);
  const wantGems =
    (equippedDonor.gems?.length ?? 0) > 0 &&
    candidateMaxSockets > 0 &&
    (candidate.gems?.length ?? 0) === 0;
  const wantStars = sameTierRarity && (equippedDonor.stars ?? 0) > (candidate.stars ?? 0);
  const wantSubStats =
    sameTierRarity && scoreSubStatQuality(equippedDonor.subStats) > scoreSubStatQuality(candidate.subStats);

  if (!wantLevel && !wantGems && !wantStars && !wantSubStats) {
    return null;
  }

  return {
    sameTierRarity,
    defaultTransferLevel: wantLevel,
    defaultTransferGems: wantGems,
    defaultTransferSubStats: wantSubStats,
    defaultTransferStars: wantStars,
    qualityDelta: Math.round((candidate.qualityScore ?? 0) - (equippedDonor.qualityScore ?? 0)),
  };
}

/**
 * Pure Atomic Equip + Optional Gear Inheritance for Hero Screen 1-Click Shortcut:
 * Executes inheritance (old equipped item -> new candidate) AND equips candidate onto Hero in 1 state update!
 */
export function equipWithInheritancePure(
  state: GameState,
  heroId: string,
  slot: SlotId,
  candidateId: string,
  inheritOpts?: Omit<GearInheritanceOptions, 'donorId' | 'targetId'> | null,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; preview: GearInheritancePreview | null } {
  const candidate = state.inventory.find((i) => i.id === candidateId);
  if (!candidate || candidate.slot !== slot) {
    return { ok: false, error: 'Equipment tidak valid untuk slot ini.' };
  }
  if (!canHeroEquipItem(heroId, candidate)) {
    const hero = HERO_MAP[heroId];
    const roleName = hero ? ROLE_MAP[hero.roleId]?.name ?? hero.role : 'Hero';
    const reqMeta = WEAPON_CLASS_META[getHeroRequiredWeaponClass(heroId)];
    return {
      ok: false,
      error: `${hero?.name ?? 'Hero'} (${roleName}) hanya bisa memakai ${reqMeta.name}!`,
    };
  }

  const oldItemId = state.heroLoadouts[heroId]?.[slot] ?? null;
  let workingState = state;
  let preview: GearInheritancePreview | null = null;

  if (inheritOpts && oldItemId && oldItemId !== candidateId) {
    const res = inheritGearPure(workingState, {
      ...inheritOpts,
      donorId: oldItemId,
      targetId: candidateId,
    });
    if (!res.ok) return res;
    workingState = res.state;
    preview = res.preview;
  }

  const nextLoadouts = {
    ...workingState.heroLoadouts,
    [heroId]: {
      ...(workingState.heroLoadouts[heroId] ?? {}),
      [slot]: candidateId,
    },
  };

  const nextInventory = workingState.inventory.map((it) => {
    if (it.id === oldItemId && it.id !== candidateId) return { ...it, equippedBy: null };
    if (it.id === candidateId) return { ...it, equippedBy: heroId };
    return it;
  });

  return {
    ok: true,
    preview,
    state: {
      ...workingState,
      heroLoadouts: nextLoadouts,
      inventory: nextInventory,
    },
  };
}
