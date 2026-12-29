import innerArtsData from '../../data/innerArts.json';
import type {
  GameState,
  HeroInnerArtPassive,
  HeroRoleId,
  InnerArtBaseStatKey,
  InnerArtDef,
  InnerArtExtractionSummary,
  InnerArtInstance,
} from '../types';
import { HERO_MAP, uid } from './constants';
import { createSeededRng } from './battleSim';
import { getHeroDamagePath } from './roleStats';

export const INNER_ARTS = innerArtsData as InnerArtDef[];
export const INNER_ART_MAP = Object.fromEntries(INNER_ARTS.map((a) => [a.id, a])) as Record<string, InnerArtDef>;

export const MAX_INNER_ART_LEVEL = 10;
export const MAX_INNER_ART_STAR = 5;

export const INNER_ART_TIER_MULT: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 1.0,
  2: 1.28,
  3: 1.62,
  4: 2.02,
  5: 2.5,
};

export const INNER_ART_TIER_LABEL: Record<1 | 2 | 3 | 4 | 5, { name: string; color: string; borderCls: string }> = {
  1: { name: 'T1 Dasar', color: '#cbd5e1', borderCls: 'border-slate-500/70' },
  2: { name: 'T2 Sekte', color: '#38bdf8', borderCls: 'border-sky-400/80' },
  3: { name: 'T3 Agung', color: '#c084fc', borderCls: 'border-purple-400/85' },
  4: { name: 'T4 Kaisar', color: '#fbbf24', borderCls: 'border-amber-400' },
  5: { name: 'T5 Abadi', color: '#fb7185', borderCls: 'border-rose-400' },
};

export const INNER_ART_STAT_LABELS: Record<InnerArtBaseStatKey, string> = {
  atkPct: 'ATK Universal',
  defPct: 'DEF Universal',
  hpPct: 'HP',
  critDmg: 'Crit DMG',
  skillDmgPct: 'Skill DMG',
  healingPowerPct: 'Healing Power',
  effectAccPct: 'Akurasi Efek',
};

export function createInnerArtInstance(
  bookId: string,
  tier: 1 | 2 | 3 | 4 | 5 = 1,
  star = 0,
  level = 1,
  equippedHeroId: string | null = null,
): InnerArtInstance {
  const safeId = INNER_ART_MAP[bookId] ? bookId : INNER_ARTS[0].id;
  const safeTier = Math.max(1, Math.min(5, Math.floor(tier))) as 1 | 2 | 3 | 4 | 5;
  return {
    uid: uid('ia'),
    bookId: safeId,
    tier: safeTier,
    level: Math.max(1, Math.min(MAX_INNER_ART_LEVEL, Math.floor(level))),
    star: Math.max(0, Math.min(MAX_INNER_ART_STAR, Math.floor(star))),
    equippedHeroId,
  };
}

/** Grants 6 starter Inner Arts (1 per Role: 4× T1 + 2× T2) so players can immediately test the 7th slot! */
export function createStarterInnerArts(): InnerArtInstance[] {
  return [
    createInnerArtInstance('ia_tank_aegis', 2, 0, 1, null),
    createInnerArtInstance('ia_ass_execute', 2, 0, 1, null),
    createInnerArtInstance('ia_fgt_crush', 1, 0, 1, null),
    createInnerArtInstance('ia_brk_shatter', 1, 0, 1, null),
    createInnerArtInstance('ia_sup_battery', 1, 0, 1, null),
    createInnerArtInstance('ia_ctl_debuff', 1, 0, 1, null),
  ];
}

export function sanitizeInnerArt(raw: unknown): InnerArtInstance | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<InnerArtInstance>;
  if (!r.bookId || !INNER_ART_MAP[r.bookId]) return null;
  const tierNum = Math.max(1, Math.min(5, Math.floor(Number(r.tier) || 1))) as 1 | 2 | 3 | 4 | 5;
  const level = Math.max(1, Math.min(MAX_INNER_ART_LEVEL, Math.floor(Number(r.level) || 1)));
  const star = Math.max(0, Math.min(MAX_INNER_ART_STAR, Math.floor(Number(r.star) || 0)));
  const equippedHeroId =
    typeof r.equippedHeroId === 'string' && HERO_MAP[r.equippedHeroId]?.roleId === INNER_ART_MAP[r.bookId].roleId
      ? r.equippedHeroId
      : null;
  return {
    uid: typeof r.uid === 'string' && r.uid.length > 0 ? r.uid : uid('ia'),
    bookId: r.bookId,
    tier: tierNum,
    level,
    star,
    equippedHeroId,
  };
}

export function canHeroEquipInnerArt(heroId: string, art: InnerArtInstance): boolean {
  const hero = HERO_MAP[heroId];
  const def = INNER_ART_MAP[art.bookId];
  if (!hero || !def) return false;
  return hero.roleId === def.roleId;
}

export function getHeroEquippedInnerArt(state: GameState, heroId: string): InnerArtInstance | null {
  return (state.innerArts ?? []).find((a) => a.equippedHeroId === heroId) ?? null;
}

export function getInnerArtComputedValues(art: InnerArtInstance, heroId?: string): HeroInnerArtPassive {
  const def = INNER_ART_MAP[art.bookId] ?? INNER_ARTS[0];
  const tierMult = INNER_ART_TIER_MULT[art.tier] ?? 1;
  const lvMult = 1 + Math.max(0, art.level - 1) * 0.06;
  const starMult = 1 + Math.max(0, art.star) * 0.14;
  const totalMult = tierMult * lvMult * starMult;

  const statValue = Math.max(1, Math.round(def.baseStatValue * totalMult));
  const passiveValue = Math.max(1, Math.round(def.passiveBaseValue * totalMult));

  let resolvedPathLabel = 'Adaptif (Ikuti Jalur Hero)';
  if (heroId && HERO_MAP[heroId]) {
    const path = getHeroDamagePath(heroId);
    resolvedPathLabel = path === 'magic' ? 'Qi · M.ATK' : 'Fisik · P.ATK';
  }
  const resolvedDesc = def.passiveDescTemplate
    .replace('{val}', String(passiveValue))
    .replace('{path}', resolvedPathLabel);

  return {
    uid: art.uid,
    bookId: def.id,
    name: def.name,
    tier: art.tier,
    level: art.level,
    star: art.star,
    isAdaptive: def.isAdaptive,
    passiveKind: def.passiveKind,
    passiveValue,
    statKey: def.baseStatKey,
    statValue,
    resolvedPathLabel,
    resolvedDesc,
  };
}

export function getInnerArtUpgradeCost(art: InnerArtInstance): {
  maxed: boolean;
  gold: number;
  dust: number;
  skillBooks: number;
} {
  if (art.level >= MAX_INNER_ART_LEVEL) {
    return { maxed: true, gold: 0, dust: 0, skillBooks: 0 };
  }
  const gold = Math.round((450 + art.level * 380) * art.tier);
  const dust = Math.round((15 + art.level * 12) * art.tier);
  const skillBooks = Math.max(1, Math.floor((art.level + art.tier) / 2));
  return { maxed: false, gold, dust, skillBooks };
}

export function getInnerArtSalvageYield(art: InnerArtInstance): { dust: number; gold: number } {
  const tierBase = [0, 20, 48, 110, 240, 520][art.tier] ?? 20;
  const mult = 1 + art.star * 0.6 + (art.level - 1) * 0.12;
  return {
    dust: Math.round(tierBase * mult),
    gold: Math.round(tierBase * 18 * mult),
  };
}

export function equipInnerArtPure(
  state: GameState,
  heroId: string,
  artUid: string,
): { ok: false; error: string } | { ok: true; state: GameState; art: InnerArtInstance } {
  const hero = HERO_MAP[heroId];
  if (!hero) return { ok: false, error: 'Pendekar tidak ditemukan.' };
  const list = state.innerArts ?? [];
  const target = list.find((a) => a.uid === artUid);
  if (!target) return { ok: false, error: 'Kitab Seni Dalam tidak ditemukan.' };
  if (!canHeroEquipInnerArt(heroId, target)) {
    const def = INNER_ART_MAP[target.bookId];
    return {
      ok: false,
      error: `${def?.name ?? 'Kitab'} khusus untuk Role berbeda dan tidak cocok dipakai ${hero.name}.`,
    };
  }
  const nextList = list.map((a) => {
    if (a.uid === artUid) return { ...a, equippedHeroId: heroId };
    if (a.equippedHeroId === heroId) return { ...a, equippedHeroId: null };
    return a;
  });
  return {
    ok: true,
    art: { ...target, equippedHeroId: heroId },
    state: { ...state, innerArts: nextList },
  };
}

export function unequipInnerArtPure(
  state: GameState,
  heroId: string,
): { ok: false; error: string } | { ok: true; state: GameState } {
  const list = state.innerArts ?? [];
  if (!list.some((a) => a.equippedHeroId === heroId)) {
    return { ok: false, error: 'Tidak ada Kitab Seni Dalam yang terpasang.' };
  }
  return {
    ok: true,
    state: {
      ...state,
      innerArts: list.map((a) => (a.equippedHeroId === heroId ? { ...a, equippedHeroId: null } : a)),
    },
  };
}

export function upgradeInnerArtLevelPure(
  state: GameState,
  artUid: string,
  payWith: 'dust' | 'books' = 'dust',
): { ok: false; error: string } | { ok: true; state: GameState; art: InnerArtInstance } {
  const list = state.innerArts ?? [];
  const target = list.find((a) => a.uid === artUid);
  if (!target) return { ok: false, error: 'Kitab Seni Dalam tidak ditemukan.' };
  const cost = getInnerArtUpgradeCost(target);
  if (cost.maxed) return { ok: false, error: 'Kitab Seni Dalam sudah mencapai Level Maksimal (Lv.10).' };
  if (state.gold < cost.gold) {
    return { ok: false, error: `Gold tidak cukup (butuh ${cost.gold.toLocaleString('id-ID')}g).` };
  }

  let nextDust = state.innerArtDust ?? 0;
  let nextBooks = state.skillBooks ?? 0;
  if (payWith === 'dust') {
    if (nextDust < cost.dust) {
      return { ok: false, error: `Debu Kitab tidak cukup (${nextDust}/${cost.dust}).` };
    }
    nextDust -= cost.dust;
  } else {
    if (nextBooks < cost.skillBooks) {
      return { ok: false, error: `Kitab Jurus tidak cukup (${nextBooks}/${cost.skillBooks}).` };
    }
    nextBooks -= cost.skillBooks;
  }

  const upgraded: InnerArtInstance = { ...target, level: target.level + 1 };
  return {
    ok: true,
    art: upgraded,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      innerArtDust: nextDust,
      skillBooks: nextBooks,
      innerArts: list.map((a) => (a.uid === artUid ? upgraded : a)),
    },
  };
}

/**
 * Duplicate Fusion / Ascension:
 * - Consumes 1 identical free duplicate (`bookId === target.bookId && tier === target.tier`)
 * - If `target.star < 5`: raises `star` by `+1`
 * - If `target.star === 5 && target.tier < 5`: promotes `tier + 1` (resets star to `0`, keeps level!)
 */
export function fuseInnerArtDuplicatePure(
  state: GameState,
  targetUid: string,
  fodderUid: string,
): { ok: false; error: string } | { ok: true; state: GameState; art: InnerArtInstance; promotedTier: boolean } {
  if (targetUid === fodderUid) return { ok: false, error: 'Tidak bisa memfusi kitab dengan dirinya sendiri.' };
  const list = state.innerArts ?? [];
  const target = list.find((a) => a.uid === targetUid);
  const fodder = list.find((a) => a.uid === fodderUid);
  if (!target || !fodder) return { ok: false, error: 'Kitab target atau tumbal tidak ditemukan.' };
  if (fodder.equippedHeroId) return { ok: false, error: 'Lepas dulu kitab tumbal dari Hero sebelum fusi!' };
  if (target.bookId !== fodder.bookId || target.tier !== fodder.tier) {
    return { ok: false, error: 'Fusi membutuhkan duplikat Kitab dengan ID dan Tier yang sama persis.' };
  }
  if (target.star >= MAX_INNER_ART_STAR && target.tier >= 5) {
    return { ok: false, error: 'Kitab ini sudah mencapai puncak T5 ★5!' };
  }

  const goldCost = 1200 * target.tier * (target.star + 1);
  if (state.gold < goldCost) {
    return { ok: false, error: `Gold tidak cukup untuk fusi (${goldCost.toLocaleString('id-ID')}g).` };
  }

  const promotedTier = target.star >= MAX_INNER_ART_STAR && target.tier < 5;
  const updated: InnerArtInstance = promotedTier
    ? { ...target, tier: (target.tier + 1) as 1 | 2 | 3 | 4 | 5, star: 0 }
    : { ...target, star: target.star + 1 };

  return {
    ok: true,
    art: updated,
    promotedTier,
    state: {
      ...state,
      gold: state.gold - goldCost,
      innerArts: list
        .filter((a) => a.uid !== fodderUid)
        .map((a) => (a.uid === targetUid ? updated : a)),
    },
  };
}

export function salvageInnerArtPure(
  state: GameState,
  artUid: string,
): { ok: false; error: string } | { ok: true; state: GameState; dustGained: number; goldGained: number } {
  const list = state.innerArts ?? [];
  const target = list.find((a) => a.uid === artUid);
  if (!target) return { ok: false, error: 'Kitab tidak ditemukan.' };
  if (target.equippedHeroId) return { ok: false, error: 'Lepas Kitab dari Hero sebelum melebur!' };
  const yld = getInnerArtSalvageYield(target);
  return {
    ok: true,
    dustGained: yld.dust,
    goldGained: yld.gold,
    state: {
      ...state,
      gold: state.gold + yld.gold,
      innerArtDust: (state.innerArtDust ?? 0) + yld.dust,
      innerArts: list.filter((a) => a.uid !== artUid),
    },
  };
}

export function getInnerArtExtractionCost(
  count: 1 | 10,
  currency: 'gold' | 'abyssCoins',
): number {
  const base = currency === 'gold' ? 3500 : 18;
  return count === 10 ? Math.round(base * 9) : base;
}

/**
 * Workshop Inner Art Extraction (v3.6 Aligned):
 * Daily farming & fusion fodder strictly T1–T3 (10x guarantees >= 1 T3).
 * High-tier T3–T5 Kitab Seni Dalam, Wishlist, & Hard Pity T5 (50) live in Paviliun Gacha!
 */
export function extractInnerArtsPure(
  state: GameState,
  count: 1 | 10,
  focusRole: HeroRoleId | 'all',
  currency: 'gold' | 'abyssCoins',
  seed = 3512,
): { ok: false; error: string } | { ok: true; state: GameState; summary: InnerArtExtractionSummary } {
  const cost = getInnerArtExtractionCost(count, currency);
  if (currency === 'gold' && state.gold < cost) {
    return { ok: false, error: `Gold tidak cukup (${state.gold.toLocaleString('id-ID')}/${cost.toLocaleString('id-ID')}g).` };
  }
  if (currency === 'abyssCoins' && (state.abyssCoins ?? 0) < cost) {
    return { ok: false, error: `Koin Abyss tidak cukup (${state.abyssCoins ?? 0}/${cost}).` };
  }

  const rng = createSeededRng(seed ^ ((state.innerArts?.length ?? 0) * 2654435761) ^ cost);
  const rolePool = focusRole === 'all' ? INNER_ARTS : INNER_ARTS.filter((a) => a.roleId === focusRole);
  const pool = rolePool.length > 0 ? rolePool : INNER_ARTS;

  const obtained: InnerArtInstance[] = [];
  for (let i = 0; i < count; i++) {
    const pick = pool[Math.floor(rng() * pool.length) % pool.length];
    const roll = rng();
    // Strictly T1-T3 workshop fodder; 10-pull guarantees at least 1 T3 on last pull if none rolled yet
    let tier: 1 | 2 | 3 =
      currency === 'abyssCoins'
        ? roll < 0.42
          ? 3
          : 2
        : roll < 0.18
          ? 3
          : roll < 0.56
            ? 2
            : 1;
    if (count === 10 && i === 9 && !obtained.some((b) => b.tier >= 3) && tier < 3) {
      tier = 3;
    }
    obtained.push(createInnerArtInstance(pick.id, tier, 0, 1, null));
  }

  return {
    ok: true,
    summary: {
      count,
      focusRole,
      currency,
      spent: cost,
      obtained,
    },
    state: {
      ...state,
      gold: currency === 'gold' ? state.gold - cost : state.gold,
      abyssCoins: currency === 'abyssCoins' ? (state.abyssCoins ?? 0) - cost : state.abyssCoins,
      innerArts: [...obtained, ...(state.innerArts ?? [])],
    },
  };
}
