import type {
  BlueprintDef,
  CraftedItem,
  HeroRoleId,
  PrimaryAttrKey,
  RoleCombatProfile,
  SlotId,
  StatCapFlags,
  WeaponClass,
  WeaponClassMeta,
} from '../types';
import { BLUEPRINTS, BLUEPRINT_MAP, HERO_MAP } from './constants';

// ============================================================================
// 1. HARD CAPS FOR PERCENTAGE STATS (v3.5.5 PART 1 GRAND STAT RECALIBRATION)
// ============================================================================

export const STAT_HARD_CAPS = {
  crit: 100,
  critDmgMin: 150,
  critDmgMax: 450,
  dmgRed: 65,
  eva: 45,
  lifesteal: 25,
  blockPct: 50,
  armorPen: 80,
  acc: 200,
  effectAccPct: 120,
  skillDmgPct: 160,
  healingPowerPct: 200,
  qiGainPct: 80,
  bossDmg: 150,
} as const;

// ============================================================================
// 2. 6 ROLE-BOUND WEAPON CLASSES
// ============================================================================

export const WEAPON_CLASS_ORDER: WeaponClass[] = [
  'shieldblade',
  'twin_daggers',
  'spirit_staff',
  'jade_fan',
  'dragon_glaive',
  'seal_flute',
];

export const WEAPON_CLASS_META: Record<WeaponClass, WeaponClassMeta> = {
  shieldblade: {
    id: 'shieldblade',
    name: 'Perisai & Pedang Berat',
    shortName: 'Perisai',
    roleId: 'tank',
    roleLabel: 'Khusus Pelindung',
    color: '#38bdf8',
    primaryStatsLabel: 'DEF · HP · Blokir',
  },
  twin_daggers: {
    id: 'twin_daggers',
    name: 'Belati Kembar',
    shortName: 'Belati',
    roleId: 'assassin',
    roleLabel: 'Khusus Pembunuh',
    color: '#c084fc',
    primaryStatsLabel: 'AGI · CRIT · SPD',
  },
  spirit_staff: {
    id: 'spirit_staff',
    name: 'Tongkat Qi',
    shortName: 'Tongkat Qi',
    roleId: 'breaker',
    roleLabel: 'Khusus Penghancur',
    color: '#fb7185',
    primaryStatsLabel: 'INT · Skill DMG · Isi Qi',
  },
  jade_fan: {
    id: 'jade_fan',
    name: 'Kipas Giok',
    shortName: 'Kipas Giok',
    roleId: 'support',
    roleLabel: 'Khusus Tabib',
    color: '#34d399',
    primaryStatsLabel: 'SPI · Healing Power · HP',
  },
  dragon_glaive: {
    id: 'dragon_glaive',
    name: 'Tombak Naga',
    shortName: 'Tombak',
    roleId: 'fighter',
    roleLabel: 'Khusus Pejuang',
    color: '#f97316',
    primaryStatsLabel: 'STR · HP · Lifesteal',
  },
  seal_flute: {
    id: 'seal_flute',
    name: 'Suling Segel',
    shortName: 'Suling',
    roleId: 'controller',
    roleLabel: 'Khusus Pengendali',
    color: '#2dd4bf',
    primaryStatsLabel: 'INT · Akurasi Efek · SPD',
  },
};

// ============================================================================
// 3. 6 ROLE COMBAT PROFILES (PRIMARY ATTRIBUTES, SCALING & BATTLE IDENTITY)
// ============================================================================

export const ROLE_COMBAT_PROFILES: Record<HeroRoleId, RoleCombatProfile> = {
  tank: {
    roleId: 'tank',
    title: 'Pelindung',
    weaponClass: 'shieldblade',
    primaryAttr: 'def',
    primaryStatsLabel: 'DEF + HP + Blokir',
    dmgCoef: 0.4,
    hpMult: 1.45,
    defMult: 1.5,
    aggroWeight: 10,
    reactionBonusMult: 1.0,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 0,
    baseCritDmg: 0,
    baseArmorPen: 0,
    baseDmgRed: 14,
    baseAcc: 4,
    baseEva: 0,
    baseLifesteal: 0,
    baseBossDmg: 0,
    baseSkillDmg: 0,
    baseHealingPower: 0,
    baseEffectAcc: 6,
    baseQiGain: 5,
    baseBlockPct: 14,
    attrWeights: { str: 0.7, agi: 0.2, int: 0.2, spi: 0.5 },
  },
  assassin: {
    roleId: 'assassin',
    title: 'Pembunuh',
    weaponClass: 'twin_daggers',
    primaryAttr: 'agi',
    primaryStatsLabel: 'AGI + CRIT DMG + Penetrasi',
    dmgCoef: 1.3,
    hpMult: 0.65,
    defMult: 0.6,
    aggroWeight: 1,
    reactionBonusMult: 1.05,
    executeThreshold: 0.35,
    executeBonusPct: 35,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 12,
    baseCritDmg: 35,
    baseArmorPen: 12,
    baseDmgRed: 2,
    baseAcc: 12,
    baseEva: 12,
    baseLifesteal: 0,
    baseBossDmg: 6,
    baseSkillDmg: 10,
    baseHealingPower: 0,
    baseEffectAcc: 0,
    baseQiGain: 5,
    baseBlockPct: 0,
    attrWeights: { str: 0.3, agi: 1.2, int: 0.2, spi: 0.15 },
  },
  breaker: {
    roleId: 'breaker',
    title: 'Penghancur',
    weaponClass: 'spirit_staff',
    primaryAttr: 'int',
    primaryStatsLabel: 'INT + Skill DMG% + Isi Qi%',
    dmgCoef: 1.25,
    hpMult: 0.6,
    defMult: 0.55,
    aggroWeight: 1,
    reactionBonusMult: 1.25,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 6,
    baseCritDmg: 20,
    baseArmorPen: 14,
    baseDmgRed: 2,
    baseAcc: 10,
    baseEva: 3,
    baseLifesteal: 0,
    baseBossDmg: 14,
    baseSkillDmg: 24,
    baseHealingPower: 0,
    baseEffectAcc: 6,
    baseQiGain: 15,
    baseBlockPct: 0,
    attrWeights: { str: 0.25, agi: 0.25, int: 1.25, spi: 0.25 },
  },
  support: {
    roleId: 'support',
    title: 'Tabib',
    weaponClass: 'jade_fan',
    primaryAttr: 'spi',
    primaryStatsLabel: 'SPI + Healing Power%',
    dmgCoef: 0.35,
    hpMult: 1.0,
    defMult: 0.95,
    aggroWeight: 1,
    reactionBonusMult: 1.0,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 35,
    teamDmgBuffPct: 25,
    baseCrit: 0,
    baseCritDmg: 0,
    baseArmorPen: 0,
    baseDmgRed: 8,
    baseAcc: 8,
    baseEva: 3,
    baseLifesteal: 0,
    baseBossDmg: 0,
    baseSkillDmg: 0,
    baseHealingPower: 35,
    baseEffectAcc: 8,
    baseQiGain: 16,
    baseBlockPct: 4,
    attrWeights: { str: 0.15, agi: 0.25, int: 0.5, spi: 1.3 },
  },
  fighter: {
    roleId: 'fighter',
    title: 'Pejuang',
    weaponClass: 'dragon_glaive',
    primaryAttr: 'str',
    primaryStatsLabel: 'STR + HP% + Lifesteal%',
    dmgCoef: 0.95,
    hpMult: 1.15,
    defMult: 1.1,
    aggroWeight: 4,
    reactionBonusMult: 1.05,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 5,
    baseCritDmg: 12,
    baseArmorPen: 10,
    baseDmgRed: 7,
    baseAcc: 8,
    baseEva: 3,
    baseLifesteal: 8,
    baseBossDmg: 8,
    baseSkillDmg: 8,
    baseHealingPower: 0,
    baseEffectAcc: 0,
    baseQiGain: 6,
    baseBlockPct: 6,
    attrWeights: { str: 1.2, agi: 0.4, int: 0.2, spi: 0.25 },
  },
  controller: {
    roleId: 'controller',
    title: 'Pengendali',
    weaponClass: 'seal_flute',
    primaryAttr: 'int',
    primaryStatsLabel: 'INT + Akurasi Efek% + SPD',
    dmgCoef: 0.75,
    hpMult: 0.85,
    defMult: 0.8,
    aggroWeight: 1,
    reactionBonusMult: 1.15,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 4,
    baseCritDmg: 10,
    baseArmorPen: 8,
    baseDmgRed: 6,
    baseAcc: 18,
    baseEva: 6,
    baseLifesteal: 0,
    baseBossDmg: 4,
    baseSkillDmg: 12,
    baseHealingPower: 0,
    baseEffectAcc: 28,
    baseQiGain: 14,
    baseBlockPct: 0,
    attrWeights: { str: 0.2, agi: 0.55, int: 1.15, spi: 0.45 },
  },
};

export function getRoleCombatProfile(roleId: HeroRoleId): RoleCombatProfile {
  return ROLE_COMBAT_PROFILES[roleId] ?? ROLE_COMBAT_PROFILES.fighter;
}

export function getRoleWeaponClass(roleId: HeroRoleId): WeaponClass {
  return getRoleCombatProfile(roleId).weaponClass;
}

export function getHeroRequiredWeaponClass(heroId: string): WeaponClass {
  const hero = HERO_MAP[heroId];
  if (!hero) return 'dragon_glaive';
  return getRoleWeaponClass(hero.roleId);
}

export function getWeaponClassForBlueprint(
  bp: Pick<BlueprintDef, 'id' | 'slot' | 'weaponClass'> | undefined,
): WeaponClass | undefined {
  if (!bp || bp.slot !== 'weapon') return undefined;
  if (bp.weaponClass && WEAPON_CLASS_META[bp.weaponClass]) return bp.weaponClass;
  if (bp.id.includes('shieldblade') || bp.id === 'iw_weapon') return 'shieldblade';
  if (bp.id.includes('twin_daggers') || bp.id === 'vp_weapon') return 'twin_daggers';
  if (bp.id.includes('spirit_staff') || bp.id === 'cd_weapon') return 'spirit_staff';
  if (bp.id.includes('jade_fan') || bp.id === 'js_weapon') return 'jade_fan';
  if (bp.id.includes('seal_flute')) return 'seal_flute';
  return 'dragon_glaive';
}

export function getItemWeaponClass(item: Pick<CraftedItem, 'slot' | 'weaponClass' | 'blueprintId'>): WeaponClass | undefined {
  if (item.slot !== 'weapon') return undefined;
  const bp = BLUEPRINT_MAP[item.blueprintId] ?? BLUEPRINTS.find((b) => b.id === item.blueprintId);
  const bpClass = getWeaponClassForBlueprint(bp);
  if (bpClass) return bpClass;
  if (item.weaponClass && WEAPON_CLASS_META[item.weaponClass]) return item.weaponClass;
  return 'dragon_glaive';
}

/**
 * Strict role-bound weapon check:
 * - Armor/Accessory slots (helm, armor, boots, ring, amulet) can be worn by ANY Hero.
 * - Weapon slot MUST match the Hero's Role required `WeaponClass`!
 */
export function canHeroEquipItem(
  heroOrId: string | { id: string; roleId: HeroRoleId },
  item: Pick<CraftedItem, 'slot' | 'weaponClass' | 'blueprintId'>,
): boolean {
  if (item.slot !== 'weapon') return true;
  const required =
    typeof heroOrId === 'string'
      ? getHeroRequiredWeaponClass(heroOrId)
      : getRoleWeaponClass(heroOrId.roleId);
  const actual = getItemWeaponClass(item);
  return actual === required;
}

/** Finds the matching weapon Blueprint for a given `(setId, weaponClass)` */
export function findWeaponBlueprintForSetAndClass(
  setId: string,
  weaponClass: WeaponClass,
): BlueprintDef | undefined {
  return BLUEPRINTS.find(
    (b) => b.slot === 'weapon' && b.setId === setId && getWeaponClassForBlueprint(b) === weaponClass,
  );
}

/** Fallback: finds a weapon Blueprint matching `(tier, weaponClass)` when set lookup misses */
export function findWeaponBlueprintForTierAndClass(
  tier: number,
  weaponClass: WeaponClass,
): BlueprintDef | undefined {
  return (
    BLUEPRINTS.find(
      (b) => b.slot === 'weapon' && b.tier === tier && getWeaponClassForBlueprint(b) === weaponClass,
    ) ?? BLUEPRINTS.find((b) => b.slot === 'weapon' && getWeaponClassForBlueprint(b) === weaponClass)
  );
}

/**
 * Idempotent Equipped-Weapon Sanitizer (safe to run on EVERY save load/import without resetting data):
 * - Ensures every weapon in inventory has a valid `weaponClass` matching its blueprint.
 * - For every weapon currently equipped on a Hero (via `item.equippedBy` OR `heroLoadouts[heroId].weapon`),
 *   verifies `weaponClass === getRoleWeaponClass(hero.roleId)`. If mismatched (legacy or corrupted save),
 *   auto-converts `blueprintId`, `name`, `weaponClass`, and `icon` to the Hero Role's weapon class on the
 *   SAME Set/Tier while preserving 100% of `enhanceLevel`, `stars`, `rarity`, `subStats`, `gems`, and `locked`!
 */
export function sanitizeEquippedWeaponsPure(
  inventory: CraftedItem[],
  heroLoadouts: Record<string, Partial<Record<SlotId, string>>>,
  resanitizeItem: (raw: Partial<CraftedItem>) => CraftedItem,
): { inventory: CraftedItem[]; convertedCount: number } {
  const loadoutOwnerByItemId = new Map<string, string>();
  Object.entries(heroLoadouts ?? {}).forEach(([hid, load]) => {
    if (load?.weapon && HERO_MAP[hid]) {
      loadoutOwnerByItemId.set(load.weapon, hid);
    }
  });

  let convertedCount = 0;
  const nextInventory = inventory.map((item) => {
    if (item.slot !== 'weapon') return item;

    const ownerHeroId =
      (item.equippedBy && HERO_MAP[item.equippedBy] ? item.equippedBy : null) ??
      loadoutOwnerByItemId.get(item.id) ??
      null;

    // Ensure non-equipped weapons still carry accurate weaponClass matching their blueprint
    const curBp = BLUEPRINT_MAP[item.blueprintId];
    const bpClass = getWeaponClassForBlueprint(curBp);
    if (!ownerHeroId) {
      if (bpClass && item.weaponClass !== bpClass) {
        return { ...item, weaponClass: bpClass, icon: curBp.icon, tint: curBp.tint };
      }
      return item;
    }

    const reqClass = getHeroRequiredWeaponClass(ownerHeroId);
    const needsConvert = item.weaponClass !== reqClass || bpClass !== reqClass;
    if (!needsConvert) {
      return item.equippedBy === ownerHeroId ? item : { ...item, equippedBy: ownerHeroId };
    }

    const targetBp =
      findWeaponBlueprintForSetAndClass(item.setId, reqClass) ??
      findWeaponBlueprintForTierAndClass(item.tier, reqClass);
    convertedCount += 1;
    if (!targetBp) {
      return { ...item, weaponClass: reqClass, equippedBy: ownerHeroId };
    }

    return resanitizeItem({
      ...item,
      blueprintId: targetBp.id,
      name: targetBp.name,
      setId: targetBp.setId,
      tier: targetBp.tier,
      weaponClass: reqClass,
      icon: targetBp.icon,
      tint: 'none',
      equippedBy: ownerHeroId,
      baseStats: undefined, // Recompute Role-accurate base stats while keeping 100% of +lv/stars/rarity/subStats/gems/locked!
    });
  });

  return { inventory: nextInventory, convertedCount };
}

/**
 * Standard RPG DEF Mitigation Curve:
 *   defMitigation = effDef / (effDef + enemyScaleK)
 * Armor Penetration cuts Defender's effective DEF up to 70%, so building DEF% on Tanks
 * dramatically slashes incoming Boss hits without ever reaching 100% immunity.
 */
export function computeDefMitigation(
  defenderDef: number,
  enemyScaleK: number,
  attackerArmorPenPct = 0,
): number {
  const penCut = Math.max(0, Math.min(0.7, attackerArmorPenPct / 100));
  const effDef = Math.max(0, defenderDef * (1 - penCut));
  const k = Math.max(120, enemyScaleK);
  return effDef / (effDef + k);
}

export interface RawHeroPctStats {
  crit: number;
  critDmg: number;
  armorPen: number;
  dmgRed: number;
  acc: number;
  eva: number;
  lifesteal: number;
  bossDmg: number;
  skillDmgPct: number;
  healingPowerPct: number;
  effectAccPct: number;
  qiGainPct: number;
  blockPct: number;
}

export interface CappedHeroPctStats extends RawHeroPctStats {
  cappedFlags: StatCapFlags;
  assassinCritOverflowBonus: number;
}

/**
 * Enforces all v3.5.5 Part 1 Hard Caps strictly:
 * - CRIT <= 100% (Assassin converts excess >100% at 0.5x into Crit DMG before Crit DMG cap)
 * - CRIT DMG clamped to 150%..450%
 * - DMG Reduction <= 65%
 * - Evasion <= 45%
 * - Lifesteal <= 25%
 * - Block <= 50%, Armor Pen <= 80%, Acc <= 200%, Skill DMG <= 160%, Healing Power <= 200%, Effect Acc <= 120%, Qi Gain <= 80%
 */
export function applyStatHardCaps(raw: RawHeroPctStats, roleId: HeroRoleId): CappedHeroPctStats {
  const rawCrit = Math.max(0, Math.round(raw.crit));
  const critOverflow = Math.max(0, rawCrit - STAT_HARD_CAPS.crit);
  const assassinCritOverflowBonus = roleId === 'assassin' ? Math.round(critOverflow * 0.5) : 0;

  const crit = Math.min(STAT_HARD_CAPS.crit, rawCrit);
  const rawCritDmg = Math.round(raw.critDmg + assassinCritOverflowBonus);
  const critDmg = Math.max(STAT_HARD_CAPS.critDmgMin, Math.min(STAT_HARD_CAPS.critDmgMax, rawCritDmg));
  const dmgRed = Math.max(0, Math.min(STAT_HARD_CAPS.dmgRed, Math.round(raw.dmgRed)));
  const eva = Math.max(0, Math.min(STAT_HARD_CAPS.eva, Math.round(raw.eva)));
  const lifesteal = Math.max(0, Math.min(STAT_HARD_CAPS.lifesteal, Math.round(raw.lifesteal)));
  const armorPen = Math.max(0, Math.min(STAT_HARD_CAPS.armorPen, Math.round(raw.armorPen)));
  const acc = Math.max(50, Math.min(STAT_HARD_CAPS.acc, Math.round(raw.acc)));
  const bossDmg = Math.max(0, Math.min(STAT_HARD_CAPS.bossDmg, Math.round(raw.bossDmg)));
  const skillDmgPct = Math.max(0, Math.min(STAT_HARD_CAPS.skillDmgPct, Math.round(raw.skillDmgPct)));
  const healingPowerPct = Math.max(0, Math.min(STAT_HARD_CAPS.healingPowerPct, Math.round(raw.healingPowerPct)));
  const effectAccPct = Math.max(0, Math.min(STAT_HARD_CAPS.effectAccPct, Math.round(raw.effectAccPct)));
  const qiGainPct = Math.max(0, Math.min(STAT_HARD_CAPS.qiGainPct, Math.round(raw.qiGainPct)));
  const blockPct = Math.max(0, Math.min(STAT_HARD_CAPS.blockPct, Math.round(raw.blockPct)));

  const cappedFlags: StatCapFlags = {
    crit: rawCrit >= STAT_HARD_CAPS.crit,
    critDmg: rawCritDmg >= STAT_HARD_CAPS.critDmgMax,
    dmgRed: Math.round(raw.dmgRed) >= STAT_HARD_CAPS.dmgRed,
    eva: Math.round(raw.eva) >= STAT_HARD_CAPS.eva,
    lifesteal: Math.round(raw.lifesteal) >= STAT_HARD_CAPS.lifesteal,
    blockPct: Math.round(raw.blockPct) >= STAT_HARD_CAPS.blockPct,
  };

  return {
    crit,
    critDmg,
    armorPen,
    dmgRed,
    acc,
    eva,
    lifesteal,
    bossDmg,
    skillDmgPct,
    healingPowerPct,
    effectAccPct,
    qiGainPct,
    blockPct,
    cappedFlags,
    assassinCritOverflowBonus,
  };
}

export const PRIMARY_ATTR_LABELS: Record<PrimaryAttrKey, string> = {
  str: 'STR (Kekuatan)',
  agi: 'AGI (Kelincahan)',
  int: 'INT (Spirit Qi)',
  spi: 'SPI (Kebijaksanaan)',
  def: 'DEF & HP (Benteng)',
};
