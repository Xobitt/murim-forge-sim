import type {
  CraftedItem,
  GameState,
  GemExtractionSummary,
  GemFormationCombatBonus,
  GemFormationDef,
  GemFormationId,
  GemKind,
  GemTransmuteSummary,
  SpiritGem,
  Stats,
} from '../types';
import { SLOT_ORDER, uid } from './constants';
import { GEM_KINDS, GEM_META, getItemMaxSockets } from './enhance';

// ============================================================================
// 1. 12 STONE SEAL FORMATIONS ("FORMASI SEGEL BATU") — ACTIVE WHEN 3 SLOTS FULL
// ============================================================================

export const GEM_FORMATIONS: GemFormationDef[] = [
  // --- 6 Pure Formations (3x Same Color, 100% Adaptive Physical/Qi) ---
  {
    id: 'seal_slaughter',
    name: 'Segel Pembantai',
    kind: 'pure',
    recipes: [['ruby', 'ruby', 'ruby']],
    recipeLabel: '3× Ruby',
    color: '#fb7185',
    effectLabel: 'ATK +6% · +5% True DMG Adaptif (Fisik/Qi)',
    statBonus: { atkPct: 6 },
    combatBonus: { trueDmgAdaptivePct: 5 },
  },
  {
    id: 'seal_qi_storm',
    name: 'Segel Badai Qi',
    kind: 'pure',
    recipes: [['sapphire', 'sapphire', 'sapphire']],
    recipeLabel: '3× Sapphire',
    color: '#38bdf8',
    effectLabel: 'ATK +6% · +12% DMG AoE & Reaksi Qi',
    statBonus: { atkPct: 6 },
    combatBonus: { aoeAndReactionPct: 12 },
  },
  {
    id: 'seal_shadow_flash',
    name: 'Segel Kilat Bayangan',
    kind: 'pure',
    recipes: [['onyx', 'onyx', 'onyx']],
    recipeLabel: '3× Onyx',
    color: '#a1a1aa',
    effectLabel: 'SPD +12 · +10% DMG Target Tunggal & Basic',
    statBonus: { spd: 12 },
    combatBonus: { singleAndBasicPct: 10 },
  },
  {
    id: 'seal_iron_wall',
    name: 'Segel Dinding Besi',
    kind: 'pure',
    recipes: [['jade', 'jade', 'jade']],
    recipeLabel: '3× Jade',
    color: '#34d399',
    effectLabel: 'DEF +8% · Blokir +4% · +5% Mitigasi Semua',
    statBonus: { defPct: 8, blockPct: 4 },
    combatBonus: { allMitPct: 5 },
  },
  {
    id: 'seal_sacred_spirit',
    name: 'Segel Roh Suci',
    kind: 'pure',
    recipes: [['amethyst', 'amethyst', 'amethyst']],
    recipeLabel: '3× Amethyst',
    color: '#c084fc',
    effectLabel: 'DEF +6% · Healing +8% · +10% Heal/Perisai · +4% Mitigasi',
    statBonus: { defPct: 6, healingPowerPct: 8 },
    combatBonus: { healShieldPct: 10, allMitPct: 4 },
  },
  {
    id: 'seal_fate_weaver',
    name: 'Segel Pengendali Takdir',
    kind: 'pure',
    recipes: [['topaz', 'topaz', 'topaz']],
    recipeLabel: '3× Topaz',
    color: '#fbbf24',
    effectLabel: 'Isi Qi +6% · Akurasi Efek +10% · +6% Amp CC/Debuff',
    statBonus: { qiGainPct: 6, effectAccPct: 10 },
    combatBonus: { ccDebuffAmpPct: 6 },
  },

  // --- 6 Hybrid Tactical Formations (2+1 / 1+1+1, 100% Adaptive Physical/Qi) ---
  {
    id: 'seal_executor',
    name: 'Segel Eksekutor',
    kind: 'hybrid',
    recipes: [['ruby', 'onyx', 'onyx']],
    recipeLabel: 'Ruby + 2× Onyx',
    color: '#f43f5e',
    effectLabel: 'ATK +5% · CRIT +4% · +10% Eksekusi (<40% HP)',
    statBonus: { atkPct: 5, crit: 4 },
    combatBonus: { executeDmgPct: 10 },
  },
  {
    id: 'seal_torrent',
    name: 'Segel Aliran Deras',
    kind: 'hybrid',
    recipes: [['sapphire', 'sapphire', 'topaz']],
    recipeLabel: '2× Sapphire + Topaz',
    color: '#0ea5e9',
    effectLabel: 'ATK +5% · Isi Qi +5% · +8% Skill & Ultimate DMG',
    statBonus: { atkPct: 5, qiGainPct: 5 },
    combatBonus: { skillUltDmgPct: 8 },
  },
  {
    id: 'seal_equilibrium',
    name: 'Segel Keseimbangan',
    kind: 'hybrid',
    recipes: [
      ['jade', 'jade', 'amethyst'],
      ['jade', 'amethyst', 'amethyst'],
      ['jade', 'amethyst', 'topaz'],
    ],
    recipeLabel: '2× Jade + Amethyst (atau +Topaz)',
    color: '#2dd4bf',
    effectLabel: 'DEF +6% · HP +5% · Heal Masuk +5% · +4% Mitigasi Semua',
    statBonus: { defPct: 6, hpPct: 5, healingReceivedPct: 5 },
    combatBonus: { allMitPct: 4 },
  },
  {
    id: 'seal_warlord',
    name: 'Segel Pendekar Tangguh',
    kind: 'hybrid',
    recipes: [['ruby', 'jade', 'topaz']],
    recipeLabel: 'Ruby + Jade + Topaz',
    color: '#fb923c',
    effectLabel: 'ATK +4% · HP +5% · Lifesteal +3% · Regen +0,4%/d',
    statBonus: { atkPct: 4, hpPct: 5, lifesteal: 3, hpRegenPct: 0.4 },
    combatBonus: {},
  },
  {
    id: 'seal_immortal_healer',
    name: 'Segel Tabib Abadi',
    kind: 'hybrid',
    recipes: [['amethyst', 'amethyst', 'topaz']],
    recipeLabel: '2× Amethyst + Topaz',
    color: '#a855f7',
    effectLabel: 'Healing +10% · Isi Qi +6% · +4 Qi Sekutu saat Heal',
    statBonus: { healingPowerPct: 10, qiGainPct: 6 },
    combatBonus: { healAllyQiBonus: 4 },
  },
  {
    id: 'seal_spellbreaker',
    name: 'Segel Pemutus Mantra',
    kind: 'hybrid',
    recipes: [['sapphire', 'topaz', 'onyx']],
    recipeLabel: 'Sapphire + Topaz + Onyx',
    color: '#eab308',
    effectLabel: 'ATK +5% · Akurasi Efek +8% · Pen +6% · +8% vs Debuff',
    statBonus: { atkPct: 5, effectAccPct: 8, armorPen: 6 },
    combatBonus: { debuffedTargetDmgPct: 8 },
  },
];

/**
 * Universal Mixed 3-Gem Fallback ("Resonansi Qi Bebas" — v3.6.3b):
 * Active whenever 3 Spirit Gems are socketed in a combination outside the 12 named recipes,
 * so creative mixes NEVER get "0 bonus" (~55% strength of named recipes; 12 named recipes stay clearly stronger!).
 */
export const MIXED_GEM_RESONANCE: GemFormationDef = {
  id: 'seal_mixed_resonance',
  name: 'Resonansi Qi Bebas',
  kind: 'mixed',
  recipes: [],
  recipeLabel: '3 Batu Campuran',
  color: '#94a3b8',
  effectLabel: 'ATK +3% · HP +4% · DEF +4% · +3% Skill/Ult DMG · +2% Mitigasi Semua',
  statBonus: { atkPct: 3, hpPct: 4, defPct: 4 },
  combatBonus: { skillUltDmgPct: 3, allMitPct: 2 },
};

export const GEM_FORMATION_MAP: Record<GemFormationId, GemFormationDef> = {
  ...(Object.fromEntries(GEM_FORMATIONS.map((f) => [f.id, f])) as Record<GemFormationId, GemFormationDef>),
  seal_mixed_resonance: MIXED_GEM_RESONANCE,
};

function canonicalKey(kinds: GemKind[]): string {
  return [...kinds].sort().join('+');
}

const RECIPE_LOOKUP = new Map<string, GemFormationDef>();
for (const def of GEM_FORMATIONS) {
  for (const recipe of def.recipes) {
    RECIPE_LOOKUP.set(canonicalKey(recipe), def);
  }
}

/** Resolves the active Stone Seal Formation on an item (requires 3 socketed gems; falls back to Resonansi Qi Bebas for non-recipe mixes) */
export function resolveItemGemFormation(gems?: SpiritGem[] | null): GemFormationDef | null {
  if (!gems || gems.length < 3) return null;
  const key = canonicalKey(gems.slice(0, 3).map((g) => g.kind));
  return RECIPE_LOOKUP.get(key) ?? MIXED_GEM_RESONANCE;
}

export function getGemRankScore(g: Pick<SpiritGem, 'tier' | 'stars'>): number {
  return g.tier * 100 + Math.max(0, Math.min(5, Math.floor(g.stars ?? 0))) * 10;
}

export type GemFormationEquipStatus = 'ready' | 'upgrade' | 'already_best' | 'missing' | 'no_3_sockets';

export interface GemFormationEquipPreview {
  formation: GemFormationDef;
  canEquip: boolean;
  status: GemFormationEquipStatus;
  pickedGems: SpiritGem[];
  missingKinds: GemKind[];
  summaryLabel: string;
}

/**
 * Pure 1-Click Gem Formation Preview:
 * - Combines item's currently socketed gems + bag gems into 1 lossless pool.
 * - Evaluates all recipe variants (e.g. Segel Keseimbangan's 3 variants) and picks the highest Tier -> Star set!
 */
export function previewGemFormationEquipPure(
  item: CraftedItem | undefined | null,
  bagGems: SpiritGem[],
  formationId: GemFormationId,
): GemFormationEquipPreview {
  const def = GEM_FORMATION_MAP[formationId] ?? GEM_FORMATIONS[0];
  if (!item || getItemMaxSockets(item.rarity, item.tier) < 3 || def.recipes.length === 0) {
    return {
      formation: def,
      canEquip: false,
      status: 'no_3_sockets',
      pickedGems: [],
      missingKinds: [],
      summaryLabel: 'Butuh 3 Slot (T4–T5)',
    };
  }

  const currentGems = item.gems ?? [];
  // Pool = currently socketed on this item + bag gems, sorted strictly by Tier desc -> Stars desc -> socketed first (stability)
  const socketedIds = new Set(currentGems.map((g) => g.id));
  const pool = [...currentGems, ...bagGems].sort((a, b) => {
    const diff = getGemRankScore(b) - getGemRankScore(a);
    if (diff !== 0) return diff;
    const aCur = socketedIds.has(a.id) ? 1 : 0;
    const bCur = socketedIds.has(b.id) ? 1 : 0;
    if (aCur !== bCur) return bCur - aCur;
    return a.id.localeCompare(b.id);
  });

  let bestFullPick: SpiritGem[] | null = null;
  let bestFullScore = -1;
  let bestMissing: GemKind[] | null = null;

  for (const recipe of def.recipes) {
    const usedIds = new Set<string>();
    const picked: SpiritGem[] = [];
    const missing: GemKind[] = [];
    for (const kind of recipe) {
      const found = pool.find((g) => g.kind === kind && !usedIds.has(g.id));
      if (found) {
        usedIds.add(found.id);
        picked.push(found);
      } else {
        missing.push(kind);
      }
    }
    if (missing.length === 0) {
      const score = picked.reduce((s, g) => s + getGemRankScore(g), 0);
      if (score > bestFullScore) {
        bestFullScore = score;
        bestFullPick = picked;
      }
    } else if (!bestMissing || missing.length < bestMissing.length) {
      bestMissing = missing;
    }
  }

  if (!bestFullPick) {
    const missing = bestMissing ?? [];
    const counts: Partial<Record<GemKind, number>> = {};
    for (const k of missing) counts[k] = (counts[k] ?? 0) + 1;
    const label = (Object.entries(counts) as [GemKind, number][])
      .map(([k, c]) => `${c}× ${GEM_META[k].name}`)
      .join(' + ');
    return {
      formation: def,
      canEquip: false,
      status: 'missing',
      pickedGems: [],
      missingKinds: missing,
      summaryLabel: `Kurang ${label}`,
    };
  }

  const activeNow = resolveItemGemFormation(currentGems);
  const currentScore = currentGems.slice(0, 3).reduce((s, g) => s + getGemRankScore(g), 0);
  const allSameTierStar =
    bestFullPick.every((g) => g.tier === bestFullPick![0].tier && (g.stars ?? 0) === (bestFullPick![0].stars ?? 0));
  const summaryLabel = allSameTierStar
    ? `3× T${bestFullPick[0].tier}${(bestFullPick[0].stars ?? 0) > 0 ? `★${bestFullPick[0].stars}` : ''}`
    : bestFullPick
        .map((g) => `T${g.tier}${(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}`)
        .join('·');

  if (activeNow?.id === def.id) {
    if (bestFullScore > currentScore) {
      return {
        formation: def,
        canEquip: true,
        status: 'upgrade',
        pickedGems: bestFullPick,
        missingKinds: [],
        summaryLabel,
      };
    }
    return {
      formation: def,
      canEquip: false,
      status: 'already_best',
      pickedGems: bestFullPick,
      missingKinds: [],
      summaryLabel,
    };
  }

  return {
    formation: def,
    canEquip: true,
    status: 'ready',
    pickedGems: bestFullPick,
    missingKinds: [],
    summaryLabel,
  };
}

/**
 * Pure 1-Click Gem Formation Equip (Atomic · 0% Loss · Total Account Gems 100% Conserved):
 * Equips the 3 highest Tier -> Star gems matching `formationId` onto `itemId`,
 * returning any replaced gems safely to `state.gems`.
 */
export function equipGemFormationPure(
  state: GameState,
  itemId: string,
  formationId: GemFormationId,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; formation: GemFormationDef; pickedGems: SpiritGem[]; status: 'ready' | 'upgrade' } {
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Equipment tidak ditemukan.' };
  const preview = previewGemFormationEquipPure(item, state.gems, formationId);
  if (!preview.canEquip) {
    if (preview.status === 'already_best') {
      return { ok: false, error: `${preview.formation.name} sudah aktif dengan batu terbaik!` };
    }
    return { ok: false, error: `${preview.formation.name}: ${preview.summaryLabel}.` };
  }

  const pickedIds = new Set(preview.pickedGems.map((g) => g.id));
  const oldItemGems = item.gems ?? [];
  const returnedToBag = oldItemGems.filter((g) => !pickedIds.has(g.id));
  const remainingBag = state.gems.filter((g) => !pickedIds.has(g.id));
  const nextBag = [...returnedToBag, ...remainingBag];

  return {
    ok: true,
    formation: preview.formation,
    pickedGems: preview.pickedGems,
    status: preview.status === 'upgrade' ? 'upgrade' : 'ready',
    state: {
      ...state,
      gems: nextBag,
      inventory: state.inventory.map((it) => (it.id === itemId ? { ...it, gems: preview.pickedGems } : it)),
    },
  };
}

/** Pure 1-Click Unsocket All Gems from an item back into `state.gems`. */
export function unsocketAllGemsPure(
  state: GameState,
  itemId: string,
): { ok: false; error: string } | { ok: true; state: GameState; removedCount: number } {
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Equipment tidak ditemukan.' };
  const oldGems = item.gems ?? [];
  if (oldGems.length === 0) return { ok: false, error: 'Tidak ada Batu Roh terpasang di item ini.' };
  return {
    ok: true,
    removedCount: oldGems.length,
    state: {
      ...state,
      gems: [...oldGems, ...state.gems],
      inventory: state.inventory.map((it) => (it.id === itemId ? { ...it, gems: [] } : it)),
    },
  };
}

/**
 * Pure 1-Click Hero-Wide Gem Formation Equip:
 * Applies `formationId` using highest Tier -> Star gems across all 3-socket equipped gears of `heroId`
 * in deterministic `SLOT_ORDER` (weapon -> helm -> armor -> boots -> ring -> amulet).
 */
export function equipGemFormationOnHeroPure(
  state: GameState,
  heroId: string,
  formationId: GemFormationId,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      formation: GemFormationDef;
      equippedCount: number;
      alreadyBestCount: number;
      totalEligibleSlots: number;
      skippedShortageCount: number;
    } {
  const def = GEM_FORMATION_MAP[formationId];
  if (!def || def.recipes.length === 0) {
    return { ok: false, error: 'Resep Formasi Segel tidak valid.' };
  }
  const loadout = state.heroLoadouts[heroId] ?? {};
  const eligibleIds: string[] = [];
  for (const slot of SLOT_ORDER) {
    const id = loadout[slot];
    if (!id) continue;
    const it = state.inventory.find((x) => x.id === id);
    if (it && getItemMaxSockets(it.rarity, it.tier) >= 3) {
      eligibleIds.push(it.id);
    }
  }
  if (eligibleIds.length === 0) {
    return { ok: false, error: 'Hero ini belum memakai equipment T4–T5 (3 slot socket).' };
  }

  let curState = state;
  let equippedCount = 0;
  let alreadyBestCount = 0;
  let skippedShortageCount = 0;

  for (const id of eligibleIds) {
    const it = curState.inventory.find((x) => x.id === id);
    if (!it) continue;
    const prev = previewGemFormationEquipPure(it, curState.gems, formationId);
    if (prev.status === 'already_best') {
      alreadyBestCount += 1;
      continue;
    }
    if (!prev.canEquip) {
      skippedShortageCount += 1;
      continue;
    }
    const res = equipGemFormationPure(curState, id, formationId);
    if (res.ok) {
      curState = res.state;
      equippedCount += 1;
    } else {
      skippedShortageCount += 1;
    }
  }

  if (equippedCount === 0) {
    if (alreadyBestCount === eligibleIds.length) {
      return { ok: false, error: `Seluruh ${alreadyBestCount} gear Hero sudah aktif ${def.name} dengan batu terbaik!` };
    }
    return { ok: false, error: `Stok Batu Roh di Tas tidak cukup untuk resep ${def.name} (${def.recipeLabel}).` };
  }

  return {
    ok: true,
    state: curState,
    formation: def,
    equippedCount,
    alreadyBestCount,
    totalEligibleSlots: eligibleIds.length,
    skippedShortageCount,
  };
}

export interface GemFormationHint {
  formation: GemFormationDef;
  matchedCount: number;
  missingKinds: GemKind[];
}

/** Live 1/3 -> 2/3 -> 3/3 recipe hint matcher for SocketReforgeStation UI */
export function getItemGemFormationHints(gems?: SpiritGem[] | null): {
  active: GemFormationDef | null;
  candidates: GemFormationHint[];
} {
  const list = gems ?? [];
  const active = resolveItemGemFormation(list);
  if (active) return { active, candidates: [] };
  if (list.length === 0 || list.length >= 3) return { active: null, candidates: [] };

  const installedCounts: Partial<Record<GemKind, number>> = {};
  for (const g of list) {
    installedCounts[g.kind] = (installedCounts[g.kind] ?? 0) + 1;
  }

  const hints: GemFormationHint[] = [];
  for (const def of GEM_FORMATIONS) {
    let bestMissing: GemKind[] | null = null;
    for (const recipe of def.recipes) {
      const remCounts: Partial<Record<GemKind, number>> = { ...installedCounts };
      const missing: GemKind[] = [];
      let allInstalledUsed = true;
      const neededCopy: Partial<Record<GemKind, number>> = {};
      for (const rk of recipe) neededCopy[rk] = (neededCopy[rk] ?? 0) + 1;

      for (const [ik, ic] of Object.entries(installedCounts) as [GemKind, number][]) {
        if ((neededCopy[ik] ?? 0) < ic) {
          allInstalledUsed = false;
          break;
        }
      }
      if (!allInstalledUsed) continue;

      for (const rk of recipe) {
        const have = remCounts[rk] ?? 0;
        if (have > 0) remCounts[rk] = have - 1;
        else missing.push(rk);
      }
      if (!bestMissing || missing.length < bestMissing.length) {
        bestMissing = missing;
      }
    }
    if (bestMissing) {
      hints.push({
        formation: def,
        matchedCount: list.length,
        missingKinds: bestMissing,
      });
    }
  }

  return {
    active: null,
    candidates: hints.sort((a, b) => a.missingKinds.length - b.missingKinds.length),
  };
}

/** Aggregates all active Stone Seal Formation stats & combat bonuses across a Hero's equipped items */
export function computeHeroGemFormationSummary(equippedItems: CraftedItem[]): {
  activeFormations: { id: GemFormationId; name: string; count: number; color: string; effectLabel: string }[];
  statTotals: Stats;
  combatTotals: GemFormationCombatBonus;
} {
  const counts = new Map<GemFormationId, number>();
  const statTotals: Stats = {};
  const combatTotals: GemFormationCombatBonus = {};

  for (const item of equippedItems) {
    const fm = resolveItemGemFormation(item.gems);
    if (!fm) continue;
    counts.set(fm.id, (counts.get(fm.id) ?? 0) + 1);
    (Object.entries(fm.statBonus) as [keyof Stats, number][]).forEach(([k, v]) => {
      if (typeof v !== 'number') return;
      if (k === 'hpRegenPct') {
        statTotals.hpRegenPct = Math.round(((statTotals.hpRegenPct ?? 0) + v) * 10) / 10;
      } else {
        statTotals[k] = (statTotals[k] ?? 0) + v;
      }
    });
    (Object.entries(fm.combatBonus) as [keyof GemFormationCombatBonus, number][]).forEach(([k, v]) => {
      if (typeof v !== 'number') return;
      combatTotals[k] = (combatTotals[k] ?? 0) + v;
    });
  }

  // Healthy caps on stacked combat formation procs so 6x identical seals stay strong without breaking combat!
  if (combatTotals.trueDmgAdaptivePct) combatTotals.trueDmgAdaptivePct = Math.min(20, combatTotals.trueDmgAdaptivePct);
  if (combatTotals.trueDmgPhysPct) combatTotals.trueDmgPhysPct = Math.min(20, combatTotals.trueDmgPhysPct);
  if (combatTotals.physMitPct) combatTotals.physMitPct = Math.min(24, combatTotals.physMitPct);
  if (combatTotals.magicMitPct) combatTotals.magicMitPct = Math.min(24, combatTotals.magicMitPct);
  if (combatTotals.allMitPct) combatTotals.allMitPct = Math.min(22, combatTotals.allMitPct);
  if (combatTotals.healAllyQiBonus) combatTotals.healAllyQiBonus = Math.min(16, combatTotals.healAllyQiBonus);

  const activeFormations = Array.from(counts.entries()).map(([id, count]) => {
    const def = GEM_FORMATION_MAP[id];
    return {
      id,
      name: def.name,
      count,
      color: def.color,
      effectLabel: def.effectLabel,
    };
  });

  return { activeFormations, statTotals, combatTotals };
}

// ============================================================================
// 2. SPIRIT GEM EXTRACTION (GACHA 1x / 10x + FOCUS RATE-UP) & TRANSMUTATION (3->1)
// ============================================================================

export function getGemExtractionCost(count: 1 | 10, currency: 'gold' | 'abyssCoins'): number {
  if (currency === 'abyssCoins') {
    return count === 10 ? 225 : 25;
  }
  return count === 10 ? 10_800 : 1_200;
}

export function getGemTransmuteGoldCost(tier: number, count: number): number {
  return Math.max(1, Math.floor(count)) * Math.max(1, Math.floor(tier)) * 150;
}

function rollExtractionKind(focusKind: GemKind | 'all', rng: () => number): GemKind {
  if (focusKind !== 'all' && rng() < 0.5) return focusKind;
  return GEM_KINDS[Math.floor(rng() * GEM_KINDS.length) % GEM_KINDS.length];
}

/**
 * Workshop Spirit Gem Extraction (v3.6 Aligned):
 * Focused strictly on daily farming & fusion fodder (T1–T3; 10x guarantees T3).
 * High-tier T3–T5 Spirit Gems, Focus Rate-Up, Hard Pity 50, & Inti Pusaka live in Paviliun Gacha!
 */
function rollExtractionTier(currency: 'gold' | 'abyssCoins', isGuaranteedSlot: boolean, rng: () => number): number {
  const r = rng() * 100;
  if (currency === 'abyssCoins') {
    if (isGuaranteedSlot) return 3; // 10x Abyss Coin pull guarantees T3 (no T4/T5 cannibalization)
    return r < 45 ? 3 : 2;
  }
  // Gold pool (T1–T3, 10x guarantees T3!)
  if (isGuaranteedSlot) return 3;
  if (r < 18) return 3;
  if (r < 56) return 2;
  return 1;
}

/**
 * Pure atomic 1x / 10x Spirit Gem Extraction (Gacha) with optional Focus Color Rate-Up (50%)
 * and 10x high-tier guarantee. Strictly preserves non-negative Gold / Abyss Coin balances.
 */
export function extractSpiritGemsPure(
  state: GameState,
  count: 1 | 10,
  focusKind: GemKind | 'all' = 'all',
  currency: 'gold' | 'abyssCoins' = 'gold',
  rng: () => number = Math.random,
): { ok: false; error: string } | ({ ok: true; state: GameState } & GemExtractionSummary) {
  const costPaid = getGemExtractionCost(count, currency);
  if (currency === 'gold') {
    if (state.gold < costPaid) {
      return { ok: false, error: `Gold tidak cukup! Butuh ${costPaid.toLocaleString('id-ID')}g.` };
    }
  } else {
    if ((state.abyssCoins ?? 0) < costPaid) {
      return { ok: false, error: `Koin Abyss tidak cukup! Butuh ${costPaid} Koin Abyss.` };
    }
  }

  const batchPrefix = uid('gext');
  const gemsGained: SpiritGem[] = [];
  let highestTier = 1;
  let hasGuaranteeHit = false;
  const minGuaranteeTier = 3;

  for (let i = 0; i < count; i++) {
    const isLastPity = count === 10 && i === count - 1 && !hasGuaranteeHit;
    const tier = rollExtractionTier(currency, isLastPity, rng);
    if (tier >= minGuaranteeTier) hasGuaranteeHit = true;
    if (tier > highestTier) highestTier = tier;
    const kind = rollExtractionKind(focusKind, rng);
    gemsGained.push({ id: `${batchPrefix}_${i}`, kind, tier, stars: 0 });
  }

  const nextState: GameState = {
    ...state,
    gold: currency === 'gold' ? Math.max(0, state.gold - costPaid) : state.gold,
    abyssCoins:
      currency === 'abyssCoins' ? Math.max(0, (state.abyssCoins ?? 0) - costPaid) : (state.abyssCoins ?? 0),
    gems: [...gemsGained, ...state.gems],
  };

  return {
    ok: true,
    state: nextState,
    count,
    currency,
    costPaid,
    focusKind,
    gemsGained,
    highestTier,
  };
}

/**
 * Pure atomic Spirit Gem Transmutation (3 unwanted gems of same kind & tier -> 1 gem of chosen targetKind or random non-same color).
 * Preserves starred (★1+) gems untouched and guarantees non-negative Gold & gem inventory.
 */
export function transmuteSpiritGemsPure(
  state: GameState,
  tier: number,
  sourceKind: GemKind,
  targetKind: GemKind | 'random',
  requestedCount = 1,
  rng: () => number = Math.random,
): { ok: false; error: string } | ({ ok: true; state: GameState } & GemTransmuteSummary) {
  const t = Math.max(1, Math.min(5, Math.floor(tier)));
  if (!GEM_META[sourceKind]) return { ok: false, error: 'Jenis batu sumber tidak valid.' };
  if (targetKind !== 'random' && targetKind === sourceKind) {
    return { ok: false, error: 'Pilih warna tujuan yang berbeda dari batu sumber!' };
  }

  const matching: SpiritGem[] = [];
  const rest: SpiritGem[] = [];
  for (let i = 0; i < state.gems.length; i++) {
    const g = state.gems[i];
    if (g.kind === sourceKind && g.tier === t && (g.stars ?? 0) === 0) matching.push(g);
    else rest.push(g);
  }

  const maxByGems = Math.floor(matching.length / 3);
  if (maxByGems < 1) {
    return {
      ok: false,
      error: `Butuh minimal 3× ${GEM_META[sourceKind].name} T${t} (★0) untuk Transmutasi.`,
    };
  }

  const count = Math.max(1, Math.min(maxByGems, Math.floor(requestedCount)));
  const goldPaid = getGemTransmuteGoldCost(t, count);
  if (state.gold < goldPaid) {
    return { ok: false, error: `Gold tidak cukup! Butuh ${goldPaid.toLocaleString('id-ID')}g.` };
  }

  const otherKinds = GEM_KINDS.filter((k) => k !== sourceKind);
  const batchPrefix = uid('gtmx');
  const gemsCreated: SpiritGem[] = [];
  for (let i = 0; i < count; i++) {
    const outKind =
      targetKind === 'random'
        ? otherKinds[Math.floor(rng() * otherKinds.length) % otherKinds.length]
        : targetKind;
    gemsCreated.push({ id: `${batchPrefix}_${i}`, kind: outKind, tier: t, stars: 0 });
  }

  const consumedCount = count * 3;
  const remainingMatching = matching.slice(consumedCount);
  const nextGems = [...gemsCreated, ...remainingMatching, ...rest];

  return {
    ok: true,
    state: {
      ...state,
      gold: Math.max(0, state.gold - goldPaid),
      gems: nextGems,
    },
    tier: t,
    sourceKind,
    targetKind,
    consumedCount,
    goldPaid,
    gemsCreated,
  };
}
