import skillsData from '../../data/skills.json';
import type {
  GameState,
  HeroSkillDef,
  HeroSkillKit,
  QiElement,
  QiReactionDef,
  QiReactionId,
  SectLegionBonus,
} from '../types';
import { HEROES, HERO_MAP, MAX_HERO_STARS } from './constants';
import { getRoleCombatProfile } from './roleStats';

export const SKILL_KITS = skillsData as HeroSkillKit[];
export const SKILL_KIT_MAP = Object.fromEntries(SKILL_KITS.map((k) => [k.heroId, k])) as Record<string, HeroSkillKit>;

export const MAX_SKILL_LEVEL = 10;
export const QI_REACTION_COOLDOWN_SEC = 2.5;

export const QI_ELEMENT_META: Record<QiElement, { name: string; color: string; bgCls: string; desc: string }> = {
  bara: {
    name: 'Bara',
    color: '#f97316',
    bgCls: 'border-orange-400/70 bg-orange-950/60 text-orange-200',
    desc: 'Api pembakar — pemicu Uap Meleleh, Guntur Murka, & Api Neraka.',
  },
  embun: {
    name: 'Embun',
    color: '#38bdf8',
    bgCls: 'border-sky-400/70 bg-sky-950/60 text-sky-200',
    desc: 'Kabut dingin — pemicu Uap Meleleh & Pecah Zirah (-35% DEF).',
  },
  guntur: {
    name: 'Guntur',
    color: '#a855f7',
    bgCls: 'border-purple-400/70 bg-purple-950/60 text-purple-200',
    desc: 'Kilat petir — pemicu Pecah Zirah & Guntur Murka (Stun/Bind 2d).',
  },
  bayangan: {
    name: 'Bayangan',
    color: '#fb7185',
    bgCls: 'border-rose-400/70 bg-rose-950/60 text-rose-200',
    desc: 'Kutukan malam — pemicu Api Neraka (DoT + Anti-Heal musuh).',
  },
  langit: {
    name: 'Langit',
    color: '#34d399',
    bgCls: 'border-emerald-400/70 bg-emerald-950/60 text-emerald-200',
    desc: 'Qi murni — memicu Resonansi Giok (+20 Qi seluruh regu + Perisai).',
  },
};

export const QI_REACTIONS: Record<QiReactionId, QiReactionDef> = {
  uap_meleleh: {
    id: 'uap_meleleh',
    name: 'Uap Meleleh',
    elementsLabel: 'Bara + Embun',
    color: '#fb923c',
    desc: 'Ledakan damage ×1,55 & menghancurkan Perisai musuh seketika.',
    damageMult: 1.55,
  },
  pecah_zirah: {
    id: 'pecah_zirah',
    name: 'Pecah Zirah',
    elementsLabel: 'Embun + Guntur',
    color: '#38bdf8',
    desc: 'Meretakkan -35% DEF & Reduksi DMG musuh selama 8 detik.',
    damageMult: 1.25,
  },
  guntur_murka: {
    id: 'guntur_murka',
    name: 'Guntur Murka',
    elementsLabel: 'Bara + Guntur',
    color: '#c084fc',
    desc: 'Ledakan AoE + Bind/Stun 2 detik membuka Burst Window (+20% Final DMG).',
    damageMult: 1.38,
  },
  api_neraka: {
    id: 'api_neraka',
    name: 'Api Neraka',
    elementsLabel: 'Bayangan + Bara',
    color: '#fb7185',
    desc: 'Membakar DoT 6 detik & memotong pemulihan HP musuh.',
    damageMult: 1.32,
  },
  resonansi_giok: {
    id: 'resonansi_giok',
    name: 'Resonansi Giok',
    elementsLabel: 'Langit + Elemen Lain',
    color: '#34d399',
    desc: '+20 Qi ke seluruh regu & membangkitkan Perisai Giok tipis.',
    damageMult: 1.18,
  },
};

/** Resolves which of the 5 Qi Reactions triggers when incoming Qi hits an existing aura */
export function resolveQiReaction(aura: QiElement | null, incoming: QiElement): QiReactionId | null {
  if (!aura || aura === incoming) return null;
  if (aura === 'langit' || incoming === 'langit') return 'resonansi_giok';
  const pair = [aura, incoming].sort().join('+');
  if (pair === 'bara+embun') return 'uap_meleleh';
  if (pair === 'embun+guntur') return 'pecah_zirah';
  if (pair === 'bara+guntur') return 'guntur_murka';
  if (pair === 'bara+bayangan') return 'api_neraka';
  return null;
}

export function getHeroSkillLevels(state: GameState, heroId: string): [number, number, number] {
  const raw = state.heroSkillLevels?.[heroId];
  if (Array.isArray(raw) && raw.length === 3) {
    return [
      Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(raw[0] || 1))),
      Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(raw[1] || 1))),
      Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(raw[2] || 1))),
    ];
  }
  return [1, 1, 1];
}

/**
 * Returns the exact combat attribute label used by `battleSim.ts` for a Hero skill:
 * - `P.ATK`, `M.ATK`, `P.DEF`, `M.DEF`, `P.DEF+M.DEF` (Kael All-Rounder), `SPI` (Support), or `HP`.
 */
export function getSkillScaleLabel(heroId: string, skill: HeroSkillDef): string {
  if (skill.scalingStat === 'spi') return 'SPI';
  if (skill.scalingStat === 'hp') return 'HP';
  if (skill.scalingStat === 'def') {
    if (heroId === 'zhen_wu') return 'M.DEF';
    if (heroId === 'tie_shan') return 'P.DEF';
    return 'P.DEF+M.DEF';
  }
  const roleId = HERO_MAP[heroId]?.roleId ?? 'fighter';
  const dt = skill.damageType ?? getRoleCombatProfile(roleId).damagePath;
  return dt === 'magic' ? 'M.ATK' : 'P.ATK';
}

/** Computes effective Skill% multiplier & Cooldown reduction (-1s at Lv.5, -2s at Lv.10) */
export function getSkillEffectiveValues(skill: HeroSkillDef, level: number): {
  multPct: number;
  cooldownSec: number;
  effectValue: number;
} {
  const lv = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(level)));
  const multPct = Math.round(skill.baseMultPct * (1 + (lv - 1) * 0.12));
  const cdDrop = lv >= 10 ? 2 : lv >= 5 ? 1 : 0;
  const cooldownSec = skill.cooldownSec > 0 ? Math.max(3, skill.cooldownSec - cdDrop) : 0;
  const effectValue = skill.effectValue ? Math.round(skill.effectValue * (1 + (lv - 1) * 0.05)) : 0;
  return { multPct, cooldownSec, effectValue };
}

export function getSkillUpgradeCost(currentLevel: number): { books: number; gold: number; maxed: boolean } {
  const lv = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(currentLevel)));
  if (lv >= MAX_SKILL_LEVEL) return { books: 0, gold: 0, maxed: true };
  const booksTable = [0, 1, 2, 3, 4, 6, 7, 9, 10, 12];
  const goldTable = [0, 220, 420, 720, 1150, 1750, 2400, 3100, 3900, 4800];
  return { books: booksTable[lv] ?? 12, gold: goldTable[lv] ?? 4800, maxed: false };
}

/** Returns the unique list of Qi Reactions achievable from a squad's Hero elements */
export function getSquadPossibleReactions(heroIds: string[]): QiReactionId[] {
  const elems = Array.from(
    new Set(heroIds.map((id) => HEROES.find((h) => h.id === id)?.qiElement).filter((e): e is QiElement => Boolean(e))),
  );
  const found = new Set<QiReactionId>();
  for (let i = 0; i < elems.length; i++) {
    for (let j = i + 1; j < elems.length; j++) {
      const r = resolveQiReaction(elems[i], elems[j]);
      if (r) found.add(r);
    }
  }
  return Array.from(found);
}

/** Pure skill upgrade transition using Kitab Jurus (skillBooks) + Gold */
export function upgradeHeroSkillPure(
  state: GameState,
  heroId: string,
  slotIndex: 0 | 1 | 2,
): { ok: false; error: string } | { ok: true; state: GameState; newLevel: number; skillName: string } {
  const kit = SKILL_KIT_MAP[heroId];
  if (!kit) return { ok: false, error: 'Kit jurus Hero tidak ditemukan.' };
  const levels = getHeroSkillLevels(state, heroId);
  const curLv = levels[slotIndex];
  const cost = getSkillUpgradeCost(curLv);
  if (cost.maxed) return { ok: false, error: 'Jurus sudah mencapai Lv.10 maksimum.' };
  if ((state.skillBooks ?? 0) < cost.books) {
    return { ok: false, error: `Butuh ${cost.books} Kitab Jurus (milik ${state.skillBooks ?? 0}).` };
  }
  if (state.gold < cost.gold) {
    return { ok: false, error: `Butuh ${cost.gold.toLocaleString('id-ID')}g untuk upgrade jurus.` };
  }

  const nextLevels: [number, number, number] = [...levels] as [number, number, number];
  nextLevels[slotIndex] = curLv + 1;
  return {
    ok: true,
    newLevel: curLv + 1,
    skillName: kit.skills[slotIndex].name,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      skillBooks: (state.skillBooks ?? 0) - cost.books,
      heroSkillLevels: {
        ...(state.heroSkillLevels ?? {}),
        [heroId]: nextLevels,
      },
    },
  };
}

/**
 * Sect Legion System (18-Hero global roster synergy):
 * Every unlocked Hero across the 18-Hero roster reaching ★3 or ★5+ grants permanent global bonuses!
 */
export function calcSectLegionBonus(state: GameState): SectLegionBonus {
  let activeHeroes = 0;
  let hpPct = 0;
  let atkPct = 0;
  let critPct = 0;
  let critDmgPct = 0;
  let dmgRedPct = 0;
  let armorPenPct = 0;
  let accPct = 0;
  let lifestealPct = 0;
  let finalDmgPct = 0;
  let qiGainPct = 0;

  const contributors: SectLegionBonus['contributors'] = [];

  HEROES.forEach((h) => {
    const stars = Math.max(0, Math.min(MAX_HERO_STARS, state.heroAwakening?.[h.id]?.stars ?? 0));
    const tier: 0 | 3 | 5 = stars >= 5 ? 5 : stars >= 3 ? 3 : 0;
    let bonusLabel = stars < 1 ? 'Terkunci (★0)' : 'Buka di ★3';

    if (tier > 0) activeHeroes += 1;

    switch (h.roleId) {
      case 'tank':
        if (tier === 5) {
          hpPct += 12;
          dmgRedPct += 5;
          bonusLabel = '+12% HP · +5% Reduksi';
        } else if (tier === 3) {
          hpPct += 5;
          dmgRedPct += 2;
          bonusLabel = '+5% HP · +2% Reduksi';
        } else {
          bonusLabel = '★3: +5% HP, +2% Reduksi';
        }
        break;
      case 'fighter':
        if (tier === 5) {
          atkPct += 14;
          lifestealPct += 4;
          bonusLabel = '+14% P.ATK & M.ATK · +4% Lifesteal';
        } else if (tier === 3) {
          atkPct += 6;
          bonusLabel = '+6% P.ATK & M.ATK';
        } else {
          bonusLabel = '★3: +6% P.ATK & M.ATK';
        }
        break;
      case 'assassin':
        if (tier === 5) {
          critDmgPct += 35;
          critPct += 5;
          bonusLabel = '+35% CritDMG · +5% CRIT';
        } else if (tier === 3) {
          critDmgPct += 15;
          bonusLabel = '+15% CritDMG';
        } else {
          bonusLabel = '★3: +15% CritDMG';
        }
        break;
      case 'breaker':
        if (tier === 5) {
          finalDmgPct += 12;
          armorPenPct += 6;
          bonusLabel = '+12% Final DMG · +6% Pen';
        } else if (tier === 3) {
          finalDmgPct += 5;
          bonusLabel = '+5% Final DMG';
        } else {
          bonusLabel = '★3: +5% Final DMG';
        }
        break;
      case 'controller':
        if (tier === 5) {
          qiGainPct += 18;
          accPct += 10;
          bonusLabel = '+18% Isi Qi · +10% Akurasi';
        } else if (tier === 3) {
          qiGainPct += 8;
          bonusLabel = '+8% Isi Qi';
        } else {
          bonusLabel = '★3: +8% Isi Qi';
        }
        break;
      case 'support':
        if (tier === 5) {
          qiGainPct += 18;
          hpPct += 10;
          bonusLabel = '+18% Isi Qi · +10% HP';
        } else if (tier === 3) {
          qiGainPct += 8;
          hpPct += 4;
          bonusLabel = '+8% Isi Qi · +4% HP';
        } else {
          bonusLabel = '★3: +8% Isi Qi, +4% HP';
        }
        break;
    }

    contributors.push({
      heroId: h.id,
      name: HERO_MAP[h.id].name,
      roleId: h.roleId,
      stars,
      tier,
      bonusLabel,
    });
  });

  return {
    activeHeroes,
    totalHeroes: HEROES.length,
    hpPct,
    atkPct,
    critPct,
    critDmgPct,
    dmgRedPct,
    armorPenPct,
    accPct,
    lifestealPct,
    finalDmgPct,
    qiGainPct,
    contributors,
  };
}
