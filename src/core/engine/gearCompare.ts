import type { CraftedItem, Stats, SubStat, SubStatGrade } from '../types';
import { HERO_MAP, SUBSTAT_GRADE_META } from './constants';
import {
  getBossDmgEnhanceMultiplier,
  getBossDmgStarMultiplier,
  getCritDmgEnhanceMultiplier,
  getCritDmgStarMultiplier,
  getDampedRateEnhanceMultiplier,
  getDampedRateStarMultiplier,
  getEnhanceMultiplier,
  getItemPowerScore,
  getStarStatMultiplier,
} from './enhance';
import { resolveItemGemFormation } from './gemFormations';
import { canHeroEquipItem } from './roleStats';
import { getHeroBuildProfile } from './statGuide';

export interface StatDisplayMeta {
  key: keyof Stats;
  label: string;
  suffix: string;
}

/** Complete ordered catalog of ALL 26 active RPG equipment stats (zero hidden stats!) */
export const ALL_EQUIPMENT_STAT_META: StatDisplayMeta[] = [
  { key: 'atk', label: 'ATK', suffix: '' },
  { key: 'atkPct', label: 'ATK %', suffix: '%' },
  { key: 'def', label: 'DEF', suffix: '' },
  { key: 'defPct', label: 'DEF %', suffix: '%' },
  { key: 'hp', label: 'HP', suffix: '' },
  { key: 'hpPct', label: 'HP %', suffix: '%' },
  { key: 'vit', label: 'VIT', suffix: '' },
  { key: 'vitPct', label: 'VIT %', suffix: '%' },
  { key: 'str', label: 'STR', suffix: '' },
  { key: 'strPct', label: 'STR %', suffix: '%' },
  { key: 'agi', label: 'AGI', suffix: '' },
  { key: 'agiPct', label: 'AGI %', suffix: '%' },
  { key: 'int', label: 'INT', suffix: '' },
  { key: 'intPct', label: 'INT %', suffix: '%' },
  { key: 'spi', label: 'SPI', suffix: '' },
  { key: 'spiPct', label: 'SPI %', suffix: '%' },
  { key: 'crit', label: 'CRIT', suffix: '%' },
  { key: 'critDmg', label: 'CRIT DMG', suffix: '%' },
  { key: 'skillDmgPct', label: 'Skill DMG', suffix: '%' },
  { key: 'armorPen', label: 'Penetrasi', suffix: '%' },
  { key: 'acc', label: 'Akurasi', suffix: '%' },
  { key: 'effectAccPct', label: 'Akurasi Efek', suffix: '%' },
  { key: 'dmgRed', label: 'Reduksi DMG', suffix: '%' },
  { key: 'blockPct', label: 'Blokir', suffix: '%' },
  { key: 'eva', label: 'Hindaran', suffix: '%' },
  { key: 'lifesteal', label: 'Lifesteal', suffix: '%' },
  { key: 'healingPowerPct', label: 'Healing+', suffix: '%' },
  { key: 'healingReceivedPct', label: 'Heal Masuk', suffix: '%' },
  { key: 'hpRegenPct', label: 'Regen HP', suffix: '%/d' },
  { key: 'qiGainPct', label: 'Isi Qi+', suffix: '%' },
  { key: 'spd', label: 'SPD', suffix: '' },
  { key: 'bossDmg', label: 'Boss DMG', suffix: '%' },
];

const CORE_FLAT_KEYS = new Set<keyof Stats>([
  'atk',
  'pAtk',
  'mAtk',
  'def',
  'pDef',
  'mDef',
  'hp',
  'vit',
  'str',
  'agi',
  'int',
  'spi',
]);

/**
 * Pure scaled BASE STATS ONLY (excludes Sub-Stats and Spirit Gems!):
 * Used in EnhanceStation & GearCompare so players can clearly see what comes from
 * the item's own Base Stats (+Enhance & ★Stars) vs Sub-Stats vs Spirit Gems.
 */
export function getScaledBaseStatsOnly(item: CraftedItem): Partial<Record<keyof Stats, number>> {
  const lv = item.enhanceLevel ?? 0;
  const stars = item.stars ?? 0;
  const coreMult = getEnhanceMultiplier(lv) * getStarStatMultiplier(stars);
  const critDmgMult = getCritDmgEnhanceMultiplier(lv) * getCritDmgStarMultiplier(stars);
  const bossDmgMult = getBossDmgEnhanceMultiplier(lv) * getBossDmgStarMultiplier(stars);
  const rateMult = getDampedRateEnhanceMultiplier(lv) * getDampedRateStarMultiplier(stars);

  const out: Partial<Record<keyof Stats, number>> = {};
  (Object.entries(item.baseStats ?? {}) as [keyof Stats, number][]).forEach(([k, v]) => {
    if (typeof v !== 'number' || v <= 0) return;
    if (k === 'hpRegenPct') {
      out[k] = Math.round(v * rateMult * 10) / 10;
      return;
    }
    const mult = CORE_FLAT_KEYS.has(k)
      ? coreMult
      : k === 'critDmg'
        ? critDmgMult
        : k === 'bossDmg'
          ? bossDmgMult
          : rateMult;
    out[k] = Math.round(v * mult);
  });
  return out;
}

export interface HeroItemMatchScore {
  heroId: string;
  heroName: string;
  compatible: boolean;
  matchScore: number; // 0..100 (or -1 if incompatible weaponClass)
  matchedLines: number;
  totalLines: number;
  highGradeMatches: number; // SS/SSS lines that match Hero priority
  sssMatches: number;
  shortBadge: string; // e.g. "3/4★" or "4/4★" or "×"
  verdictLabel: string;
  matchedLineIndices: number[];
}

const GRADE_SCORE_WEIGHT: Record<SubStatGrade, number> = {
  B: 10,
  A: 14,
  S: 18,
  SS: 22,
  SSS: 25,
};

const RARITY_MATCH_BONUS: Record<CraftedItem['rarity'], number> = {
  common: 0,
  rare: 2,
  epic: 5,
  legendary: 9,
  mythic: 14,
};

/**
 * Pure Smart Hero Equipment Matcher (v3.6.3c):
 * Evaluates how well an equipment's Sub-Stats, Quality Q%, Tier, & Rarity fit a specific Hero's
 * skill-aligned build profile (`HERO_BUILD_PROFILES`), letting players spot the top 3 rolls
 * instantly out of 50+ identical-looking T5 Mythic items!
 */
export function scoreItemForHeroPure(item: CraftedItem, heroId: string): HeroItemMatchScore {
  const hero = HERO_MAP[heroId];
  const heroName = hero?.name ?? heroId;
  if (!hero) {
    return {
      heroId,
      heroName,
      compatible: true,
      matchScore: 0,
      matchedLines: 0,
      totalLines: item.subStats?.length ?? 0,
      highGradeMatches: 0,
      sssMatches: 0,
      shortBadge: '',
      verdictLabel: '',
      matchedLineIndices: [],
    };
  }

  const compatible = canHeroEquipItem(heroId, item);
  const subs = item.subStats ?? [];
  const totalLines = subs.length;
  if (!compatible) {
    return {
      heroId,
      heroName,
      compatible: false,
      matchScore: -1,
      matchedLines: 0,
      totalLines,
      highGradeMatches: 0,
      sssMatches: 0,
      shortBadge: '×',
      verdictLabel: `Bukan senjata ${heroName}`,
      matchedLineIndices: [],
    };
  }

  const profile = getHeroBuildProfile(heroId);
  const priorityList = profile?.subStatPriority ?? [];
  const priorityIndex = new Map<SubStat['key'], number>();
  priorityList.forEach((k, idx) => priorityIndex.set(k, idx));

  const matchedLineIndices: number[] = [];
  let subPoints = 0;
  let highGradeMatches = 0;
  let sssMatches = 0;

  subs.forEach((line, idx) => {
    const rankPos = priorityIndex.get(line.key);
    const grade = line.grade ?? 'B';
    if (rankPos !== undefined) {
      matchedLineIndices.push(idx);
      const posMult = rankPos <= 2 ? 1.0 : rankPos <= 4 ? 0.9 : 0.78;
      subPoints += GRADE_SCORE_WEIGHT[grade] * posMult;
      if (grade === 'SS' || grade === 'SSS') highGradeMatches += 1;
      if (grade === 'SSS') sssMatches += 1;
    } else {
      // Unmatched lines contribute a tiny baseline only if SSS so 4/4 matched always wins decisively
      subPoints += grade === 'SSS' ? 2 : 0;
    }
  });

  // Normalize sub-stat points to 0..76 + Quality (0..10) + Rarity/Tier bonus (0..14) -> 0..100
  const maxSubPoints = Math.max(1, totalLines) * 25;
  const subNorm = (subPoints / maxSubPoints) * 76;
  const qualityPts = (Math.min(100, Math.max(0, item.qualityScore ?? 0)) / 100) * 10;
  const tierRarityPts =
    (RARITY_MATCH_BONUS[item.rarity] ?? 0) * (0.6 + Math.min(5, item.tier) * 0.08);
  const matchScore = Math.max(0, Math.min(100, Math.round(subNorm + qualityPts + tierRarityPts)));

  const matchedLines = matchedLineIndices.length;
  const shortBadge =
    totalLines > 0
      ? `${matchedLines}/${totalLines}${highGradeMatches > 0 ? '★' : ''}`
      : `Q${Math.round(item.qualityScore ?? 0)}`;

  let verdictLabel = 'Bahan Reforge';
  if (totalLines > 0 && matchedLines === totalLines && highGradeMatches >= Math.min(3, totalLines)) {
    verdictLabel = `Sempurna (${matchedLines}/${totalLines} · ${highGradeMatches}× SS+)`;
  } else if (matchedLines >= Math.max(2, totalLines - 1)) {
    verdictLabel = `Sangat Cocok (${matchedLines}/${totalLines}${highGradeMatches > 0 ? ` · ${highGradeMatches}× SS+` : ''})`;
  } else if (matchedLines >= 1) {
    verdictLabel = `Cocok Sebagian (${matchedLines}/${totalLines})`;
  } else if ((item.qualityScore ?? 0) >= 95 && item.rarity === 'mythic') {
    verdictLabel = `Kualitas Q${Math.round(item.qualityScore)}% · Bahan Reforge`;
  }

  return {
    heroId,
    heroName,
    compatible: true,
    matchScore,
    matchedLines,
    totalLines,
    highGradeMatches,
    sssMatches,
    shortBadge,
    verdictLabel,
    matchedLineIndices,
  };
}

export interface CompareStatRow {
  key: keyof Stats;
  label: string;
  suffix: string;
  left: number;
  right: number;
  delta: number; // right - left
}

export interface AnnotatedSubStat {
  sub: SubStat;
  grade: SubStatGrade;
  matchesHero: boolean;
  gradeColor: string;
}

export interface GearComparisonReport {
  baseStatRows: CompareStatRow[];
  baseStatsIdentical: boolean;
  scaledBaseRows: CompareStatRow[];
  qualityLeft: number;
  qualityRight: number;
  qualityDelta: number;
  leftCp: number;
  rightCp: number;
  cpDelta: number;
  leftSubs: AnnotatedSubStat[];
  rightSubs: AnnotatedSubStat[];
  leftSealName: string | null;
  rightSealName: string | null;
  leftHeroMatch: HeroItemMatchScore | null;
  rightHeroMatch: HeroItemMatchScore | null;
  /** True when Left (Donor) has lower enhance or stars than Right (Recipient) — helps prevent inverted inheritance */
  donorWeakerThanTarget: boolean;
}

/**
 * Pure 3-Block Side-by-Side Gear Comparison (`leftItem` vs `rightItem`):
 * - Block 1: Pure unenhanced `baseStats` (shows clearly whether two Q100 Mythics have IDENTICAL base stats!)
 * - Block 2: 4 Sub-Stat lines annotated with Hero build priority match (`★ Cocok`)
 * - Block 3: Spirit Gems, Active Stone Seal, & CP delta
 */
export function compareTwoItemsPure(
  leftItem: CraftedItem,
  rightItem: CraftedItem,
  heroId?: string | null,
): GearComparisonReport {
  const baseStatRows: CompareStatRow[] = [];
  const scaledLeft = getScaledBaseStatsOnly(leftItem);
  const scaledRight = getScaledBaseStatsOnly(rightItem);
  const scaledBaseRows: CompareStatRow[] = [];

  for (const meta of ALL_EQUIPMENT_STAT_META) {
    const lRaw = leftItem.baseStats?.[meta.key] ?? 0;
    const rRaw = rightItem.baseStats?.[meta.key] ?? 0;
    if (lRaw > 0 || rRaw > 0) {
      const delta = meta.key === 'hpRegenPct' ? Math.round((rRaw - lRaw) * 10) / 10 : rRaw - lRaw;
      baseStatRows.push({
        key: meta.key,
        label: meta.label,
        suffix: meta.suffix,
        left: lRaw,
        right: rRaw,
        delta,
      });
    }

    const lSc = scaledLeft[meta.key] ?? 0;
    const rSc = scaledRight[meta.key] ?? 0;
    if (lSc > 0 || rSc > 0) {
      const delta = meta.key === 'hpRegenPct' ? Math.round((rSc - lSc) * 10) / 10 : rSc - lSc;
      scaledBaseRows.push({
        key: meta.key,
        label: meta.label,
        suffix: meta.suffix,
        left: lSc,
        right: rSc,
        delta,
      });
    }
  }

  const baseStatsIdentical =
    leftItem.tier === rightItem.tier &&
    leftItem.rarity === rightItem.rarity &&
    baseStatRows.length > 0 &&
    baseStatRows.every((r) => r.delta === 0);

  const leftHeroMatch = heroId ? scoreItemForHeroPure(leftItem, heroId) : null;
  const rightHeroMatch = heroId ? scoreItemForHeroPure(rightItem, heroId) : null;
  const leftMatchSet = new Set(leftHeroMatch?.matchedLineIndices ?? []);
  const rightMatchSet = new Set(rightHeroMatch?.matchedLineIndices ?? []);

  const annotate = (subs: SubStat[] | undefined, matchSet: Set<number>): AnnotatedSubStat[] =>
    (subs ?? []).map((sub, idx) => {
      const grade = sub.grade ?? 'B';
      return {
        sub,
        grade,
        matchesHero: matchSet.has(idx),
        gradeColor: SUBSTAT_GRADE_META[grade]?.color ?? '#a1a1aa',
      };
    });

  const leftCp = getItemPowerScore(leftItem);
  const rightCp = getItemPowerScore(rightItem);
  const qualityLeft = Math.round(leftItem.qualityScore ?? 0);
  const qualityRight = Math.round(rightItem.qualityScore ?? 0);
  const donorWeakerThanTarget =
    (leftItem.enhanceLevel ?? 0) < (rightItem.enhanceLevel ?? 0) ||
    ((leftItem.enhanceLevel ?? 0) === (rightItem.enhanceLevel ?? 0) &&
      (leftItem.stars ?? 0) < (rightItem.stars ?? 0));

  return {
    baseStatRows,
    baseStatsIdentical,
    scaledBaseRows,
    qualityLeft,
    qualityRight,
    qualityDelta: qualityRight - qualityLeft,
    leftCp,
    rightCp,
    cpDelta: rightCp - leftCp,
    leftSubs: annotate(leftItem.subStats, leftMatchSet),
    rightSubs: annotate(rightItem.subStats, rightMatchSet),
    leftSealName: resolveItemGemFormation(leftItem.gems)?.name ?? null,
    rightSealName: resolveItemGemFormation(rightItem.gems)?.name ?? null,
    leftHeroMatch,
    rightHeroMatch,
    donorWeakerThanTarget,
  };
}
