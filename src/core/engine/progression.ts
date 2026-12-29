import artifactsData from '../../data/artifacts.json';
import codexData from '../../data/codex.json';
import type {
  ArtifactDef,
  ArtifactId,
  ArtifactsState,
  CodexBonusStats,
  CodexEntryDef,
  CodexState,
  GameState,
  MaterialId,
  PermanentPillDef,
  PermanentPillId,
  SmithTitleDef,
  SquadId,
} from '../types';
import { BLUEPRINTS, HEROES, ITEM_ICONS, MAX_HERO_STARS } from './constants';

interface RawCodexMilestone {
  id: string;
  kind: 'dungeon' | 'abyss';
  targetId?: string;
  targetValue: number;
  title: string;
  desc: string;
  icon: string;
  points: number;
  bonus: Partial<CodexBonusStats>;
}

const rawCodex = codexData as {
  smithTitles: SmithTitleDef[];
  conquestMilestones: RawCodexMilestone[];
};

export const CODEX_SMITH_TITLES: SmithTitleDef[] = rawCodex.smithTitles;
export const CODEX_CONQUEST_MILESTONES: RawCodexMilestone[] = rawCodex.conquestMilestones;

export const ARTIFACTS: ArtifactDef[] = artifactsData as ArtifactDef[];
export const ARTIFACT_MAP = Object.fromEntries(ARTIFACTS.map((a) => [a.id, a])) as Record<ArtifactId, ArtifactDef>;
export const MAX_ARTIFACT_LEVEL = 10;

export const MERIDIAN_REALMS = [
  { index: 0, name: 'Qi Awal', color: '#94a3b8', matId: 'iron_ore' as MaterialId, matQty: 4 },
  { index: 1, name: 'Fondasi', color: '#38bdf8', matId: 'jade_crystal' as MaterialId, matQty: 3 },
  { index: 2, name: 'Inti Emas', color: '#fbbf24', matId: 'demon_core' as MaterialId, matQty: 2 },
  { index: 3, name: 'Jiwa Baru', color: '#c084fc', matId: 'phoenix_ingot' as MaterialId, matQty: 2 },
  { index: 4, name: 'Raja Murim', color: '#f97316', matId: 'dragon_scale' as MaterialId, matQty: 2 },
  { index: 5, name: 'Kaisar Abadi', color: '#fb7185', matId: 'celestial_essence' as MaterialId, matQty: 1 },
] as const;

export const MAX_MERIDIAN_NODE = 30;
export const MAX_PERMANENT_PILLS_PER_HERO = 30;

export const PERMANENT_PILLS: PermanentPillDef[] = [
  {
    id: 'blade_pill',
    name: 'Pil Pedang Bara',
    shortName: 'Pedang Bara',
    icon: ITEM_ICONS.dragon_elixir,
    color: '#fb7185',
    desc: 'Menambah +24 ATK & +2% CRIT DMG secara permanen pada Hero terpilih (maks 30/Hero).',
    statPerPill: { atk: 24, critDmg: 2 },
    craftMaterials: { iron_ore: 6, demon_core: 1 },
    abyssCoinCost: 6,
    goldCost: 350,
  },
  {
    id: 'dragon_blood_pill',
    name: 'Pil Darah Naga',
    shortName: 'Darah Naga',
    icon: ITEM_ICONS.qi_pill,
    color: '#34d399',
    desc: 'Menambah +160 HP & +1% Lifesteal secara permanen pada Hero terpilih (maks 30/Hero).',
    statPerPill: { hp: 160, lifesteal: 1 },
    craftMaterials: { jade_crystal: 4, phoenix_ingot: 1 },
    abyssCoinCost: 6,
    goldCost: 350,
  },
  {
    id: 'jade_armor_pill',
    name: 'Pil Zirah Giok',
    shortName: 'Zirah Giok',
    icon: ITEM_ICONS.luck_elixir,
    color: '#38bdf8',
    desc: 'Menambah +14 DEF & +1% Reduksi DMG secara permanen pada Hero terpilih (maks 30/Hero).',
    statPerPill: { def: 14, dmgRed: 1 },
    craftMaterials: { jade_crystal: 4, enhance_stone: 3 },
    abyssCoinCost: 6,
    goldCost: 350,
  },
];

export const PERMANENT_PILL_MAP = Object.fromEntries(PERMANENT_PILLS.map((p) => [p.id, p])) as Record<
  PermanentPillId,
  PermanentPillDef
>;

export function createDefaultCodexState(): CodexState {
  return { discoveredBlueprints: {}, claimedEntryIds: [] };
}

export function createDefaultHeroMeridians(): Record<string, number> {
  return Object.fromEntries(HEROES.map((h) => [h.id, 0]));
}

export function createDefaultPermanentPills(): Record<PermanentPillId, number> {
  return { blade_pill: 0, dragon_blood_pill: 0, jade_armor_pill: 0 };
}

export function createDefaultHeroPillsConsumed(): Record<string, Record<PermanentPillId, number>> {
  return Object.fromEntries(HEROES.map((h) => [h.id, { blade_pill: 0, dragon_blood_pill: 0, jade_armor_pill: 0 }]));
}

export function createDefaultArtifactsState(): ArtifactsState {
  return {
    levels: {
      furnace_dragon: 1,
      jade_bell: 1,
      sky_mirror: 0,
      thunder_banner: 0,
      asura_chalice: 0,
    },
    equippedBySquad: { 1: 'furnace_dragon', 2: null, 3: null },
  };
}

/**
 * Retroactive Codex scanner: scans inventory, mastery, and existing codex state so legacy v1–v10 saves
 * immediately unlock all previously forged/owned blueprints & Mythic/★3+ milestones.
 */
export function scanCodexRetroactive(state: Pick<GameState, 'inventory' | 'mastery' | 'codex'>): CodexState {
  const prev = state.codex ?? createDefaultCodexState();
  const discovered: Record<string, 1 | 2> = { ...(prev.discoveredBlueprints ?? {}) };

  Object.entries(state.mastery ?? {}).forEach(([bpId, count]) => {
    if (count > 0 && !discovered[bpId]) {
      discovered[bpId] = 1;
    }
  });

  (state.inventory ?? []).forEach((it) => {
    const isStage2 = it.rarity === 'mythic' || (it.stars ?? 0) >= 3;
    const prevStage = discovered[it.blueprintId] ?? 0;
    const nextStage: 1 | 2 = isStage2 ? 2 : 1;
    if (nextStage > prevStage) discovered[it.blueprintId] = nextStage;
  });

  return {
    discoveredBlueprints: discovered,
    claimedEntryIds: Array.isArray(prev.claimedEntryIds) ? [...prev.claimedEntryIds] : [],
  };
}

/** Generates full deterministic Codex entry list across 3 categories (Forge, Heroes, Conquest) */
export function getCodexEntries(state: GameState): CodexEntryDef[] {
  const scanned = scanCodexRetroactive(state);
  const claimedSet = new Set(scanned.claimedEntryIds);
  const entries: CodexEntryDef[] = [];

  // Category 1: Ensiklopedia Tempa (36 Blueprints × 2 Stages)
  BLUEPRINTS.forEach((bp) => {
    const stage = scanned.discoveredBlueprints[bp.id] ?? 0;
    const id1 = `forge_s1_${bp.id}`;
    const id2 = `forge_s2_${bp.id}`;
    const tierAtk = bp.tier >= 4 ? 2 : 1;
    const tierHp = bp.tier >= 3 ? 2 : 1;

    entries.push({
      id: id1,
      category: 'forge',
      title: `${bp.name} (Temukan)`,
      desc: `Tempa atau miliki ${bp.name} (Tier ${bp.tier}) minimal 1×.`,
      icon: bp.icon,
      points: bp.tier,
      bonus: bp.slot === 'weapon' || bp.slot === 'ring' ? { atkPct: tierAtk } : { hpPct: tierHp, defPct: 1 },
      unlocked: stage >= 1,
      claimed: claimedSet.has(id1),
    });

    entries.push({
      id: id2,
      category: 'forge',
      title: `${bp.name} (Mythic / ★3+)`,
      desc: `Raih kualitas Mythic atau Ascension ★3+ untuk ${bp.name}.`,
      icon: bp.icon,
      points: bp.tier * 2,
      bonus:
        bp.slot === 'weapon' || bp.slot === 'amulet'
          ? { critDmgPct: Math.min(3, Math.ceil(bp.tier / 2)), armorPenPct: bp.tier >= 4 ? 2 : 1 }
          : { defPct: 2, hpPct: 2, finalDmgPct: bp.tier >= 5 ? 1 : 0 },
      unlocked: stage >= 2,
      claimed: claimedSet.has(id2),
    });
  });

  // Category 2: Arsip Pendekar (18 Heroes × Unlock ★1 / ★3 / ★5)
  HEROES.forEach((h) => {
    const stars = Math.max(0, Math.min(MAX_HERO_STARS, state.heroAwakening?.[h.id]?.stars ?? 0));
    const heroUnlocked = stars >= 1;
    const idOpen = `hero_open_${h.id}`;
    const idS3 = `hero_s3_${h.id}`;
    const idS5 = `hero_s5_${h.id}`;

    entries.push({
      id: idOpen,
      category: 'heroes',
      title: `Rekrut ${h.name}`,
      desc: `Miliki ${h.name} (★1+) dalam daftar 18 Pendekar Sekte.`,
      icon: h.portrait,
      isPortrait: true,
      points: 2,
      bonus: { atkPct: 1, hpPct: 1 },
      unlocked: heroUnlocked,
      claimed: claimedSet.has(idOpen),
    });
    entries.push({
      id: idS3,
      category: 'heroes',
      title: `${h.name} Awakening ★★★`,
      desc: `Bangkitkan ${h.name} hingga bintang ★3 (Evolusi S2).`,
      icon: h.portrait,
      isPortrait: true,
      points: 4,
      bonus: { critDmgPct: 2, defPct: 2 },
      unlocked: heroUnlocked && stars >= 3,
      claimed: claimedSet.has(idS3),
    });
    entries.push({
      id: idS5,
      category: 'heroes',
      title: `${h.name} Awakening ★★★★★`,
      desc: `Capai Awakening ★5 (Evolusi S3) untuk ${h.name}.`,
      icon: h.portrait,
      isPortrait: true,
      points: 8,
      bonus: { finalDmgPct: 2, armorPenPct: 2, critDmgPct: 3 },
      unlocked: heroUnlocked && stars >= 5,
      claimed: claimedSet.has(idS5),
    });
  });

  // Category 3: Catatan Penaklukan (Dungeon T1–T5 & Abyss Tower Milestones)
  CODEX_CONQUEST_MILESTONES.forEach((m) => {
    const unlocked =
      m.kind === 'dungeon'
        ? Boolean(m.targetId && (state.clearedDungeons?.[m.targetId] ?? 0) >= m.targetValue)
        : (state.abyssTower?.highestFloor ?? 0) >= m.targetValue;
    entries.push({
      id: m.id,
      category: 'conquest',
      title: m.title,
      desc: m.desc,
      icon: m.icon,
      points: m.points,
      bonus: m.bonus,
      unlocked,
      claimed: claimedSet.has(m.id),
    });
  });

  return entries;
}

export function getCodexGlobalBonus(state: GameState): CodexBonusStats & {
  totalPoints: number;
  claimedCount: number;
  claimableCount: number;
  totalEntries: number;
} {
  const entries = getCodexEntries(state);
  const out: CodexBonusStats = {
    atkPct: 0,
    hpPct: 0,
    defPct: 0,
    critDmgPct: 0,
    armorPenPct: 0,
    finalDmgPct: 0,
  };
  let totalPoints = 0;
  let claimedCount = 0;
  let claimableCount = 0;

  entries.forEach((e) => {
    if (e.claimed) {
      claimedCount += 1;
      totalPoints += e.points;
      out.atkPct += e.bonus.atkPct ?? 0;
      out.hpPct += e.bonus.hpPct ?? 0;
      out.defPct += e.bonus.defPct ?? 0;
      out.critDmgPct += e.bonus.critDmgPct ?? 0;
      out.armorPenPct += e.bonus.armorPenPct ?? 0;
      out.finalDmgPct += e.bonus.finalDmgPct ?? 0;
    } else if (e.unlocked) {
      claimableCount += 1;
    }
  });

  return { ...out, totalPoints, claimedCount, claimableCount, totalEntries: entries.length };
}

export function getActiveSmithTitle(state: GameState): {
  current: SmithTitleDef;
  next: SmithTitleDef | null;
  points: number;
} {
  const { totalPoints } = getCodexGlobalBonus(state);
  let current = CODEX_SMITH_TITLES[0];
  let next: SmithTitleDef | null = CODEX_SMITH_TITLES[1] ?? null;
  for (let i = 0; i < CODEX_SMITH_TITLES.length; i++) {
    if (totalPoints >= CODEX_SMITH_TITLES[i].minPoints) {
      current = CODEX_SMITH_TITLES[i];
      next = CODEX_SMITH_TITLES[i + 1] ?? null;
    }
  }
  return { current, next, points: totalPoints };
}

export function claimCodexEntryPure(
  state: GameState,
  entryId: string,
): { ok: false; error: string } | { ok: true; state: GameState; entry: CodexEntryDef } {
  const entries = getCodexEntries(state);
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) return { ok: false, error: 'Entri Kitab Koleksi tidak ditemukan.' };
  if (!entry.unlocked) return { ok: false, error: 'Syarat koleksi ini belum tercapai.' };
  if (entry.claimed) return { ok: false, error: 'Entri koleksi ini sudah diklaim.' };

  const scanned = scanCodexRetroactive(state);
  return {
    ok: true,
    entry,
    state: {
      ...state,
      codex: {
        discoveredBlueprints: scanned.discoveredBlueprints,
        claimedEntryIds: [...scanned.claimedEntryIds, entryId],
      },
    },
  };
}

export function claimAllCodexPure(
  state: GameState,
): { ok: false; error: string } | { ok: true; state: GameState; claimedCount: number; pointsGained: number } {
  const entries = getCodexEntries(state);
  const ready = entries.filter((e) => e.unlocked && !e.claimed);
  if (ready.length === 0) return { ok: false, error: 'Tidak ada entri Kitab Koleksi siap klaim.' };

  const scanned = scanCodexRetroactive(state);
  const pointsGained = ready.reduce((sum, e) => sum + e.points, 0);
  return {
    ok: true,
    claimedCount: ready.length,
    pointsGained,
    state: {
      ...state,
      codex: {
        discoveredBlueprints: scanned.discoveredBlueprints,
        claimedEntryIds: [...scanned.claimedEntryIds, ...ready.map((e) => e.id)],
      },
    },
  };
}

/** Meridian Cultivation (6 Realms × 5 Nodes = 30 levels per Hero) */
export function getHeroMeridianInfo(state: GameState, heroId: string): {
  node: number; // 0..30
  realmIndex: number; // 0..5
  realmName: string;
  realmColor: string;
  nodeInRealm: number; // 0..5
  breakthroughs: number; // 0..6
  isBreakthroughNext: boolean;
  maxed: boolean;
  bonus: { atk: number; hp: number; def: number; critDmg: number; finalDmgPct: number };
} {
  const node = Math.max(0, Math.min(MAX_MERIDIAN_NODE, Math.floor(state.heroMeridians?.[heroId] ?? 0)));
  const breakthroughs = Math.floor(node / 5);
  const realmIndex = Math.min(MERIDIAN_REALMS.length - 1, Math.floor(Math.max(0, node - 1) / 5));
  const displayRealmIdx = node >= MAX_MERIDIAN_NODE ? 5 : Math.min(5, Math.floor(node / 5));
  const realm = MERIDIAN_REALMS[node === 0 ? 0 : realmIndex];
  const nodeInRealm = node === 0 ? 0 : ((node - 1) % 5) + 1;

  // Progressive flat stats per node + huge CritDMG & Final DMG on every 5th node (Realm Breakthrough)
  let atk = 0;
  let hp = 0;
  let def = 0;
  for (let i = 1; i <= node; i++) {
    const r = Math.floor((i - 1) / 5);
    atk += 10 + r * 8;
    hp += 95 + r * 70;
    def += 7 + r * 5;
  }
  const critDmg = breakthroughs * 8; // up to +48% Crit DMG at Kaisar Abadi
  const finalDmgPct = breakthroughs * 3; // up to +18% Final DMG at Kaisar Abadi

  return {
    node,
    realmIndex: displayRealmIdx,
    realmName: node === 0 ? 'Belum Kultivasi' : `${realm.name} (${nodeInRealm}/5)`,
    realmColor: realm.color,
    nodeInRealm,
    breakthroughs,
    isBreakthroughNext: node < MAX_MERIDIAN_NODE && (node + 1) % 5 === 0,
    maxed: node >= MAX_MERIDIAN_NODE,
    bonus: { atk, hp, def, critDmg, finalDmgPct },
  };
}

export function getMeridianUpgradeCost(currentNode: number): {
  maxed: boolean;
  gold: number;
  abyssCoins: number;
  matId: MaterialId;
  matQty: number;
  nextRealmName: string;
  isBreakthrough: boolean;
} {
  const n = Math.max(0, Math.min(MAX_MERIDIAN_NODE, Math.floor(currentNode)));
  if (n >= MAX_MERIDIAN_NODE) {
    return {
      maxed: true,
      gold: 0,
      abyssCoins: 0,
      matId: 'celestial_essence',
      matQty: 0,
      nextRealmName: MERIDIAN_REALMS[5].name,
      isBreakthrough: false,
    };
  }
  const nextNode = n + 1;
  const rIdx = Math.min(5, Math.floor((nextNode - 1) / 5));
  const realm = MERIDIAN_REALMS[rIdx];
  const isBreakthrough = nextNode % 5 === 0;
  const gold = Math.round((240 + n * 160 + rIdx * 450) * (isBreakthrough ? 1.5 : 1));
  const abyssCoins = isBreakthrough ? 10 + rIdx * 6 : 2 + rIdx * 2;
  const matQty = realm.matQty * (isBreakthrough ? 2 : 1);
  return {
    maxed: false,
    gold,
    abyssCoins,
    matId: realm.matId,
    matQty,
    nextRealmName: realm.name,
    isBreakthrough,
  };
}

/** Pure Hero Meridian upgrade (accepts Gold + Abyss Coins OR Gold + Realm Material) */
export function upgradeHeroMeridianPure(
  state: GameState,
  heroId: string,
  payWith: 'abyss' | 'material' = 'material',
): { ok: false; error: string } | { ok: true; state: GameState; newNode: number; breakthrough: boolean; realmName: string } {
  const curNode = Math.max(0, Math.min(MAX_MERIDIAN_NODE, Math.floor(state.heroMeridians?.[heroId] ?? 0)));
  const cost = getMeridianUpgradeCost(curNode);
  if (cost.maxed) return { ok: false, error: 'Meridian Hero sudah mencapai puncak Kaisar Abadi (30/30)!' };
  if (state.gold < cost.gold) {
    return { ok: false, error: `Gold tidak cukup (butuh ${cost.gold.toLocaleString('id-ID')}g).` };
  }

  let nextAbyss = state.abyssCoins ?? 0;
  const nextMats = { ...state.materials };

  if (payWith === 'abyss') {
    if (nextAbyss < cost.abyssCoins) {
      return { ok: false, error: `Koin Abyss tidak cukup (butuh ${cost.abyssCoins}, milik ${nextAbyss}).` };
    }
    nextAbyss -= cost.abyssCoins;
  } else {
    const haveMat = nextMats[cost.matId] ?? 0;
    if (haveMat >= cost.matQty) {
      nextMats[cost.matId] = haveMat - cost.matQty;
    } else if (nextAbyss >= cost.abyssCoins) {
      // Automatic seamless fallback to Abyss Coins if realm material is short
      nextAbyss -= cost.abyssCoins;
    } else {
      return { ok: false, error: `Bahan alam (${cost.matQty}×) atau ${cost.abyssCoins} Koin Abyss tidak cukup.` };
    }
  }

  const newNode = curNode + 1;
  return {
    ok: true,
    newNode,
    breakthrough: cost.isBreakthrough,
    realmName: cost.nextRealmName,
    state: {
      ...state,
      gold: state.gold - cost.gold,
      abyssCoins: nextAbyss,
      materials: nextMats,
      heroMeridians: {
        ...(state.heroMeridians ?? createDefaultHeroMeridians()),
        [heroId]: newNode,
      },
    },
  };
}

/** Pure Permanent Alchemy Pills (Craft & Consume, max 30 per pill per Hero) */
export function craftPermanentPillPure(
  state: GameState,
  pillId: PermanentPillId,
): { ok: false; error: string } | { ok: true; state: GameState; pill: PermanentPillDef } {
  const res = craftPermanentPillBatchPure(state, pillId, 1);
  if (!res.ok) return res;
  return { ok: true, state: res.state, pill: res.pill };
}

/** Pure Batch Permanent Alchemy Pill crafting (1x / 10x / Max) */
export function craftPermanentPillBatchPure(
  state: GameState,
  pillId: PermanentPillId,
  count: number | 'max' = 1,
): { ok: false; error: string } | { ok: true; state: GameState; pill: PermanentPillDef; crafted: number } {
  const pill = PERMANENT_PILL_MAP[pillId];
  if (!pill) return { ok: false, error: 'Resep Pil Abadi tidak ditemukan.' };
  const matEntries = Object.entries(pill.craftMaterials) as [MaterialId, number][];
  let maxByMat = Number.MAX_SAFE_INTEGER;
  for (const [mid, req] of matEntries) {
    if (req <= 0) continue;
    maxByMat = Math.min(maxByMat, Math.floor((state.materials[mid] ?? 0) / req));
  }
  const maxByGold = pill.goldCost > 0 ? Math.floor(state.gold / pill.goldCost) : Number.MAX_SAFE_INTEGER;
  const maxAvail = Math.max(0, Math.min(maxByMat, maxByGold));
  if (maxAvail <= 0) {
    if (state.gold < pill.goldCost) {
      return { ok: false, error: `Gold tidak cukup (butuh ${pill.goldCost.toLocaleString('id-ID')}g).` };
    }
    return { ok: false, error: 'Bahan Dungeon tidak cukup untuk meracik Pil Abadi!' };
  }
  const n = count === 'max' ? maxAvail : Math.min(maxAvail, Math.max(1, Math.floor(count)));

  const nextMats = { ...state.materials };
  matEntries.forEach(([mid, qty]) => {
    nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - qty * n);
  });

  const pills = { ...createDefaultPermanentPills(), ...(state.permanentPills ?? {}) };
  pills[pillId] = (pills[pillId] ?? 0) + n;

  return {
    ok: true,
    pill,
    crafted: n,
    state: {
      ...state,
      gold: state.gold - pill.goldCost * n,
      materials: nextMats,
      permanentPills: pills,
    },
  };
}

/** Detects all ★10 max-awakened Heroes who still hold excess Hero Shards */
export function getOverShardSummary(state: GameState): {
  totalOverShards: number;
  entries: { heroId: string; name: string; portrait: string; shards: number }[];
} {
  const entries: { heroId: string; name: string; portrait: string; shards: number }[] = [];
  let totalOverShards = 0;
  HEROES.forEach((h) => {
    const awk = state.heroAwakening?.[h.id];
    if (awk && awk.stars >= MAX_HERO_STARS && awk.shards > 0) {
      entries.push({ heroId: h.id, name: h.name, portrait: h.portrait, shards: awk.shards });
      totalOverShards += awk.shards;
    }
  });
  return { totalOverShards, entries };
}

/**
 * Pure Hero ★10 Over-Shard Conversion:
 * - Strictly allows ONLY Heroes at ★10 max awakening (rejects stars < 10).
 * - Mode 'skill_book': 2× Over-Shard -> 1× Kitab Jurus Murim.
 * - Mode 'hero_shard': 3× Over-Shard -> 1× Shard Hero Target (must be stars < 10).
 */
export function convertOverShardsPure(
  state: GameState,
  opts: {
    sourceHeroId: string | 'all';
    targetKind: 'skill_book' | 'hero_shard';
    targetHeroId?: string;
    count: number | 'max';
  },
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; shardsSpent: number; rewardQty: number; rewardLabel: string } {
  const rate = opts.targetKind === 'skill_book' ? 2 : 3;

  if (opts.targetKind === 'hero_shard') {
    const targetHero = HEROES.find((h) => h.id === opts.targetHeroId);
    if (!targetHero) return { ok: false, error: 'Pilih Hero tujuan yang valid.' };
    if ((state.heroAwakening?.[targetHero.id]?.stars ?? 0) >= MAX_HERO_STARS) {
      return { ok: false, error: `${targetHero.name} sudah ★${MAX_HERO_STARS} maksimum. Pilih Hero yang belum ★${MAX_HERO_STARS}!` };
    }
    if (opts.sourceHeroId !== 'all' && opts.sourceHeroId === targetHero.id) {
      return { ok: false, error: 'Hero sumber dan tujuan tidak boleh sama.' };
    }
  }

  let available = 0;
  const sources: string[] = [];
  if (opts.sourceHeroId === 'all') {
    HEROES.forEach((h) => {
      const awk = state.heroAwakening?.[h.id];
      if (awk && awk.stars >= MAX_HERO_STARS && awk.shards > 0) {
        available += awk.shards;
        sources.push(h.id);
      }
    });
  } else {
    const awk = state.heroAwakening?.[opts.sourceHeroId];
    if (!awk || awk.stars < MAX_HERO_STARS) {
      return { ok: false, error: `Hanya kelebihan Shard dari Hero ★${MAX_HERO_STARS} (Maks) yang bisa dikonversi!` };
    }
    available = awk.shards;
    if (available > 0) sources.push(opts.sourceHeroId);
  }

  const maxConversions = Math.floor(available / rate);
  if (maxConversions <= 0) {
    return { ok: false, error: `Butuh minimal ${rate}× Over-Shard ★${MAX_HERO_STARS} (tersedia ${available}).` };
  }

  const rewardQty = opts.count === 'max' ? maxConversions : Math.min(maxConversions, Math.max(1, Math.floor(opts.count)));
  const shardsSpent = rewardQty * rate;

  const nextAwk = { ...state.heroAwakening };
  let remainingToDeduct = shardsSpent;
  for (const hid of sources) {
    if (remainingToDeduct <= 0) break;
    const cur = nextAwk[hid];
    if (!cur || cur.shards <= 0) continue;
    const take = Math.min(cur.shards, remainingToDeduct);
    nextAwk[hid] = { ...cur, shards: cur.shards - take };
    remainingToDeduct -= take;
  }

  if (opts.targetKind === 'skill_book') {
    return {
      ok: true,
      shardsSpent,
      rewardQty,
      rewardLabel: `${rewardQty}× Kitab Jurus Murim`,
      state: {
        ...state,
        heroAwakening: nextAwk,
        skillBooks: (state.skillBooks ?? 0) + rewardQty,
      },
    };
  }

  const targetId = opts.targetHeroId!;
  const curTarget = nextAwk[targetId] ?? { stars: 1, shards: 0 };
  nextAwk[targetId] = { ...curTarget, shards: curTarget.shards + rewardQty };
  const tName = HEROES.find((h) => h.id === targetId)?.name ?? targetId;

  return {
    ok: true,
    shardsSpent,
    rewardQty,
    rewardLabel: `${rewardQty}× Shard ${tName}`,
    state: {
      ...state,
      heroAwakening: nextAwk,
    },
  };
}

export function consumePermanentPillPure(
  state: GameState,
  heroId: string,
  pillId: PermanentPillId,
  amount: number | 'max' = 1,
): { ok: false; error: string } | { ok: true; state: GameState; consumed: number; totalForHero: number } {
  const stock = state.permanentPills?.[pillId] ?? 0;
  if (stock <= 0) return { ok: false, error: `Stok ${PERMANENT_PILL_MAP[pillId].name} kosong. Racik dulu di Alkimia!` };

  const curHeroPills: Record<PermanentPillId, number> = {
    ...createDefaultPermanentPills(),
    ...(state.heroPillsConsumed?.[heroId] ?? {}),
  };
  const already = curHeroPills[pillId] ?? 0;
  const room = Math.max(0, MAX_PERMANENT_PILLS_PER_HERO - already);
  if (room <= 0) {
    return { ok: false, error: `Batas maksimum ${MAX_PERMANENT_PILLS_PER_HERO} butir ${PERMANENT_PILL_MAP[pillId].shortName} tercapai untuk Hero ini!` };
  }

  const take = amount === 'max' ? Math.min(stock, room) : Math.min(stock, room, Math.max(1, Math.floor(amount)));
  const nextPills = { ...createDefaultPermanentPills(), ...(state.permanentPills ?? {}), [pillId]: stock - take };
  const nextHeroPills = {
    ...(state.heroPillsConsumed ?? createDefaultHeroPillsConsumed()),
    [heroId]: { ...curHeroPills, [pillId]: already + take },
  };

  return {
    ok: true,
    consumed: take,
    totalForHero: already + take,
    state: {
      ...state,
      permanentPills: nextPills,
      heroPillsConsumed: nextHeroPills,
    },
  };
}

export function getHeroPillBonus(state: GameState, heroId: string): {
  bladeCount: number;
  dragonCount: number;
  jadeCount: number;
  atk: number;
  critDmg: number;
  hp: number;
  lifesteal: number;
  def: number;
  dmgRed: number;
} {
  const c = state.heroPillsConsumed?.[heroId];
  const bladeCount = Math.max(0, Math.min(MAX_PERMANENT_PILLS_PER_HERO, Math.floor(c?.blade_pill ?? 0)));
  const dragonCount = Math.max(0, Math.min(MAX_PERMANENT_PILLS_PER_HERO, Math.floor(c?.dragon_blood_pill ?? 0)));
  const jadeCount = Math.max(0, Math.min(MAX_PERMANENT_PILLS_PER_HERO, Math.floor(c?.jade_armor_pill ?? 0)));
  return {
    bladeCount,
    dragonCount,
    jadeCount,
    atk: bladeCount * (PERMANENT_PILL_MAP.blade_pill.statPerPill.atk ?? 0),
    critDmg: bladeCount * (PERMANENT_PILL_MAP.blade_pill.statPerPill.critDmg ?? 0),
    hp: dragonCount * (PERMANENT_PILL_MAP.dragon_blood_pill.statPerPill.hp ?? 0),
    lifesteal: dragonCount * (PERMANENT_PILL_MAP.dragon_blood_pill.statPerPill.lifesteal ?? 0),
    def: jadeCount * (PERMANENT_PILL_MAP.jade_armor_pill.statPerPill.def ?? 0),
    dmgRed: jadeCount * (PERMANENT_PILL_MAP.jade_armor_pill.statPerPill.dmgRed ?? 0),
  };
}

/** Squad Artifacts (Pusaka Regu — 5 Artifacts, Lv.1..Lv.10, 1 Slot per Squad 1/2/3) */
export function getArtifactEffectiveStats(artifactId: ArtifactId, level: number): {
  atkPct: number;
  hpPct: number;
  critDmg: number;
  dmgRed: number;
  armorPen: number;
  acc: number;
  spd: number;
  bossDmg: number;
  crit: number;
  lifesteal: number;
} {
  const def = ARTIFACT_MAP[artifactId];
  const lv = Math.max(0, Math.min(MAX_ARTIFACT_LEVEL, Math.floor(level)));
  const out = { atkPct: 0, hpPct: 0, critDmg: 0, dmgRed: 0, armorPen: 0, acc: 0, spd: 0, bossDmg: 0, crit: 0, lifesteal: 0 };
  if (!def || lv <= 0) return out;
  const steps = lv - 1;
  (Object.keys(out) as (keyof typeof out)[]).forEach((k) => {
    const base = def.baseStats[k] ?? 0;
    const step = def.perLevelStats[k] ?? 0;
    out[k] = Math.round(base + step * steps);
  });
  return out;
}

export function getArtifactUpgradeCost(artifactId: ArtifactId, currentLevel: number): {
  maxed: boolean;
  isUnlock: boolean;
  gold: number;
  currency: 'abyssCoins' | 'bossMedals';
  currencyCost: number;
  coreCost: number;
} {
  const def = ARTIFACT_MAP[artifactId];
  const lv = Math.max(0, Math.min(MAX_ARTIFACT_LEVEL, Math.floor(currentLevel)));
  if (lv >= MAX_ARTIFACT_LEVEL) {
    return { maxed: true, isUnlock: false, gold: 0, currency: def.unlockCurrency, currencyCost: 0, coreCost: 0 };
  }
  if (lv === 0) {
    return {
      maxed: false,
      isUnlock: true,
      gold: 1200,
      currency: def.unlockCurrency,
      currencyCost: def.unlockCost,
      coreCost: 5,
    };
  }
  return {
    maxed: false,
    isUnlock: false,
    gold: Math.round(700 * Math.pow(1.38, lv - 1)),
    currency: def.unlockCurrency,
    currencyCost: 12 + lv * 8,
    coreCost: 2 + lv,
  };
}

export function upgradeArtifactPure(
  state: GameState,
  artifactId: ArtifactId,
  payWith: 'currency' | 'cores' = 'currency',
): { ok: false; error: string } | { ok: true; state: GameState; newLevel: number; artifact: ArtifactDef; paidWithCores: boolean } {
  const def = ARTIFACT_MAP[artifactId];
  if (!def) return { ok: false, error: 'Pusaka tidak ditemukan.' };
  const levels = { ...createDefaultArtifactsState().levels, ...(state.artifacts?.levels ?? {}) };
  const curLv = levels[artifactId] ?? 0;
  const cost = getArtifactUpgradeCost(artifactId, curLv);
  if (cost.maxed) return { ok: false, error: `${def.name} sudah mencapai Lv.10 maksimum!` };
  if (state.gold < cost.gold) {
    return { ok: false, error: `Gold tidak cukup (butuh ${cost.gold.toLocaleString('id-ID')}g).` };
  }

  let nextAbyss = state.abyssCoins ?? 0;
  let nextMedals = state.bossMedals ?? 0;
  let nextCores = state.artifactCores ?? 0;

  if (payWith === 'cores') {
    if (nextCores < cost.coreCost) {
      return { ok: false, error: `Inti Pusaka tidak cukup (butuh ${cost.coreCost}, milik ${nextCores}).` };
    }
    nextCores -= cost.coreCost;
  } else {
    const curBal = cost.currency === 'abyssCoins' ? nextAbyss : nextMedals;
    if (curBal < cost.currencyCost) {
      const label = cost.currency === 'abyssCoins' ? 'Koin Abyss' : 'Lencana Boss';
      return { ok: false, error: `${label} tidak cukup (butuh ${cost.currencyCost}, milik ${curBal}).` };
    }
    if (cost.currency === 'abyssCoins') nextAbyss -= cost.currencyCost;
    else nextMedals -= cost.currencyCost;
  }

  const newLevel = curLv + 1;
  return {
    ok: true,
    newLevel,
    artifact: def,
    paidWithCores: payWith === 'cores',
    state: {
      ...state,
      gold: state.gold - cost.gold,
      abyssCoins: nextAbyss,
      bossMedals: nextMedals,
      artifactCores: nextCores,
      artifacts: {
        levels: { ...levels, [artifactId]: newLevel },
        equippedBySquad: {
          ...createDefaultArtifactsState().equippedBySquad,
          ...(state.artifacts?.equippedBySquad ?? {}),
        },
      },
    },
  };
}

export function equipSquadArtifactPure(
  state: GameState,
  squadId: SquadId,
  artifactId: ArtifactId | null,
): { ok: false; error: string } | { ok: true; state: GameState } {
  const levels = { ...createDefaultArtifactsState().levels, ...(state.artifacts?.levels ?? {}) };
  const equipped = { ...createDefaultArtifactsState().equippedBySquad, ...(state.artifacts?.equippedBySquad ?? {}) };

  if (artifactId !== null) {
    if ((levels[artifactId] ?? 0) <= 0) {
      return { ok: false, error: `Buka ${ARTIFACT_MAP[artifactId].name} terlebih dahulu!` };
    }
    // Unequip from another squad if already equipped elsewhere (1 unique artifact per squad)
    ([1, 2, 3] as SquadId[]).forEach((sid) => {
      if (sid !== squadId && equipped[sid] === artifactId) equipped[sid] = null;
    });
  }
  equipped[squadId] = artifactId;

  return {
    ok: true,
    state: {
      ...state,
      artifacts: { levels, equippedBySquad: equipped },
    },
  };
}

export function getSquadArtifact(state: GameState, squadId: SquadId): {
  def: ArtifactDef;
  level: number;
  stats: ReturnType<typeof getArtifactEffectiveStats>;
} | null {
  const aid = state.artifacts?.equippedBySquad?.[squadId] ?? null;
  if (!aid || !ARTIFACT_MAP[aid]) return null;
  const lv = state.artifacts?.levels?.[aid] ?? 0;
  if (lv <= 0) return null;
  return {
    def: ARTIFACT_MAP[aid],
    level: lv,
    stats: getArtifactEffectiveStats(aid, lv),
  };
}
