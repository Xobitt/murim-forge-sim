import type {
  BlueprintDef,
  CraftedItem,
  DamagePath,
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
// 1. COMBAT EFFECTIVE CAPS (v3.5.6 RAW STAT vs ENEMY COUNTER-STAT SYSTEM)
//    Hero sheet displays UNCAPPED Raw Stats; battleSim subtracts Enemy Counter-Stats
//    FIRST, then clamps to COMBAT_EFFECTIVE_CAPS!
// ============================================================================

export const COMBAT_EFFECTIVE_CAPS = {
  crit: 100,
  critDmgMin: 120,
  dmgRed: 75,
  eva: 60,
  lifesteal: 25,
  blockPct: 65,
  armorPen: 85,
  acc: 200,
  hpRegenPct: 6,
} as const;

/** Reference ceiling table (retained for backward compatibility & Arena rival synthesis) */
export const STAT_HARD_CAPS = {
  crit: 100,
  critDmgMin: 150,
  critDmgMax: 450,
  dmgRed: 75,
  eva: 60,
  lifesteal: 25,
  blockPct: 65,
  armorPen: 85,
  acc: 200,
  effectAccPct: 140,
  skillDmgPct: 180,
  healingPowerPct: 220,
  qiGainPct: 90,
  bossDmg: 160,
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
    damagePath: 'physical',
    color: '#38bdf8',
    primaryStatsLabel: 'VIT · DEF · ATK Adaptif · Blokir',
  },
  twin_daggers: {
    id: 'twin_daggers',
    name: 'Belati Kembar',
    shortName: 'Belati',
    roleId: 'assassin',
    roleLabel: 'Khusus Pembunuh',
    damagePath: 'physical',
    color: '#c084fc',
    primaryStatsLabel: 'AGI · ATK Adaptif · CRIT · SPD',
  },
  spirit_staff: {
    id: 'spirit_staff',
    name: 'Tongkat Qi',
    shortName: 'Tongkat Qi',
    roleId: 'breaker',
    roleLabel: 'Khusus Penghancur',
    damagePath: 'magic',
    color: '#fb7185',
    primaryStatsLabel: 'INT · ATK Adaptif · Skill DMG · Isi Qi',
  },
  jade_fan: {
    id: 'jade_fan',
    name: 'Kipas Giok',
    shortName: 'Kipas Giok',
    roleId: 'support',
    roleLabel: 'Khusus Tabib',
    damagePath: 'magic',
    color: '#34d399',
    primaryStatsLabel: 'SPI · ATK Adaptif · DEF · Healing+',
  },
  dragon_glaive: {
    id: 'dragon_glaive',
    name: 'Tombak Naga',
    shortName: 'Tombak',
    roleId: 'fighter',
    roleLabel: 'Khusus Pejuang',
    damagePath: 'physical',
    color: '#f97316',
    primaryStatsLabel: 'STR · ATK Adaptif · HP · Lifesteal',
  },
  seal_flute: {
    id: 'seal_flute',
    name: 'Suling Segel',
    shortName: 'Suling',
    roleId: 'controller',
    roleLabel: 'Khusus Pengendali',
    damagePath: 'magic',
    color: '#2dd4bf',
    primaryStatsLabel: 'INT · ATK Adaptif · Akurasi Efek · SPD',
  },
};

// ============================================================================
// 3. 6 ROLE COMBAT PROFILES (PRIMARY ATTRIBUTES, DAMAGE PATH, SCALING & IDENTITY)
// ============================================================================

export const ROLE_COMBAT_PROFILES: Record<HeroRoleId, RoleCombatProfile> = {
  tank: {
    roleId: 'tank',
    title: 'Pelindung',
    damagePath: 'physical',
    weaponClass: 'shieldblade',
    primaryAttr: 'vit',
    primaryStatsLabel: 'VIT + P.DEF/M.DEF + HP + Blokir',
    dmgCoef: 0.42,
    hpMult: 1.42,
    defMult: 1.48,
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
    attrWeights: { vit: 1.35, str: 0.45, agi: 0.12, int: 0.15, spi: 0.35 },
  },
  assassin: {
    roleId: 'assassin',
    title: 'Pembunuh',
    damagePath: 'physical',
    weaponClass: 'twin_daggers',
    primaryAttr: 'agi',
    primaryStatsLabel: 'AGI + P.ATK + CRIT + Crit DMG + SPD',
    dmgCoef: 1.32,
    hpMult: 0.65,
    defMult: 0.6,
    aggroWeight: 1,
    reactionBonusMult: 1.05,
    executeThreshold: 0.38,
    executeBonusPct: 38,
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
    attrWeights: { vit: 0.25, str: 0.3, agi: 1.3, int: 0.2, spi: 0.15 },
  },
  breaker: {
    roleId: 'breaker',
    title: 'Penghancur',
    damagePath: 'magic',
    weaponClass: 'spirit_staff',
    primaryAttr: 'int',
    primaryStatsLabel: 'INT + M.ATK + Skill DMG% + Reaksi Qi',
    dmgCoef: 1.24,
    hpMult: 0.6,
    defMult: 0.55,
    aggroWeight: 1,
    reactionBonusMult: 1.32,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 6,
    baseCritDmg: 24,
    baseArmorPen: 14,
    baseDmgRed: 2,
    baseAcc: 10,
    baseEva: 3,
    baseLifesteal: 0,
    baseBossDmg: 14,
    baseSkillDmg: 28,
    baseHealingPower: 0,
    baseEffectAcc: 6,
    baseQiGain: 18,
    baseBlockPct: 0,
    attrWeights: { vit: 0.25, str: 0.2, agi: 0.22, int: 1.3, spi: 0.25 },
  },
  support: {
    roleId: 'support',
    title: 'Tabib',
    damagePath: 'magic',
    weaponClass: 'jade_fan',
    primaryAttr: 'spi',
    primaryStatsLabel: 'SPI + M.ATK + M.DEF + Healing+%',
    dmgCoef: 0.36,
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
    attrWeights: { vit: 0.55, str: 0.15, agi: 0.18, int: 0.45, spi: 1.35 },
  },
  fighter: {
    roleId: 'fighter',
    title: 'Pejuang',
    damagePath: 'physical',
    weaponClass: 'dragon_glaive',
    primaryAttr: 'str',
    primaryStatsLabel: 'STR + P.ATK + HP + Lifesteal%',
    dmgCoef: 1.36,
    hpMult: 1.15,
    defMult: 1.1,
    aggroWeight: 4,
    reactionBonusMult: 1.05,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 14,
    baseCritDmg: 24,
    baseArmorPen: 10,
    baseDmgRed: 7,
    baseAcc: 8,
    baseEva: 3,
    baseLifesteal: 8,
    baseBossDmg: 8,
    baseSkillDmg: 10,
    baseHealingPower: 0,
    baseEffectAcc: 0,
    baseQiGain: 6,
    baseBlockPct: 6,
    attrWeights: { vit: 0.7, str: 1.25, agi: 0.35, int: 0.15, spi: 0.2 },
  },
  controller: {
    roleId: 'controller',
    title: 'Pengendali',
    damagePath: 'magic',
    weaponClass: 'seal_flute',
    primaryAttr: 'int',
    primaryStatsLabel: 'INT + M.ATK + Akurasi Efek% + SPD',
    dmgCoef: 1.05,
    hpMult: 0.85,
    defMult: 0.8,
    aggroWeight: 1,
    reactionBonusMult: 1.2,
    executeThreshold: 0,
    executeBonusPct: 0,
    overhealShieldCapPct: 0,
    teamDmgBuffPct: 0,
    baseCrit: 4,
    baseCritDmg: 12,
    baseArmorPen: 8,
    baseDmgRed: 6,
    baseAcc: 18,
    baseEva: 6,
    baseLifesteal: 0,
    baseBossDmg: 4,
    baseSkillDmg: 14,
    baseHealingPower: 0,
    baseEffectAcc: 28,
    baseQiGain: 15,
    baseBlockPct: 0,
    attrWeights: { vit: 0.4, str: 0.15, agi: 0.55, int: 1.2, spi: 0.45 },
  },
};

export function getRoleCombatProfile(roleId: HeroRoleId): RoleCombatProfile {
  return ROLE_COMBAT_PROFILES[roleId] ?? ROLE_COMBAT_PROFILES.fighter;
}

/** Data-driven per-Hero Damage Path (v3.5.12a): reads `heroes.json` `damageType` ('physical' | 'qi') */
export function getHeroDamagePath(heroId: string): DamagePath {
  const hero = HERO_MAP[heroId];
  if (hero?.damageType === 'qi') return 'magic';
  if (hero?.damageType === 'physical') return 'physical';
  return hero ? getRoleCombatProfile(hero.roleId).damagePath : 'physical';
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

/**
 * Normalized Role CP Formula (v3.5.6):
 * Weighs each Role's true combat stats fairly so Tank, Assassin, Breaker, Support, Fighter,
 * and Controller produce comparable CP on equal gear investment (eliminates Tank 2x DPS inflation).
 */
export function computeRoleNormalizedCp(
  s: {
    atk: number;
    pAtk?: number;
    mAtk?: number;
    def: number;
    pDef?: number;
    mDef?: number;
    hp: number;
    vit: number;
    str: number;
    agi: number;
    int: number;
    spi: number;
    crit: number;
    critDmg: number;
    armorPen: number;
    dmgRed: number;
    blockPct: number;
    acc: number;
    eva: number;
    spd: number;
    bossDmg: number;
    lifesteal: number;
    skillDmgPct: number;
    healingPowerPct: number;
    healingReceivedPct?: number;
    hpRegenPct?: number;
    effectAccPct: number;
    qiGainPct: number;
  },
  roleId: HeroRoleId,
  multPct = 0,
  damagePath?: DamagePath,
): number {
  const effPath = damagePath ?? getRoleCombatProfile(roleId).damagePath;
  const effPAtk = s.pAtk ?? s.atk;
  const effMAtk = s.mAtk ?? s.atk;
  const effMainAtk = effPath === 'magic' ? effMAtk : effPAtk;
  const effDef = s.pDef !== undefined && s.mDef !== undefined ? Math.round((s.pDef + s.mDef) / 2) : s.def;
  const critScore = Math.min(160, s.crit);
  const critDmgScore = Math.min(450, Math.max(0, s.critDmg - 150));
  const dmgRedScore = Math.min(120, s.dmgRed);
  const blockScore = Math.min(100, s.blockPct);
  const evaScore = Math.min(90, s.eva);
  const penScore = Math.min(120, s.armorPen);
  const lsScore = Math.min(45, s.lifesteal);
  const accScore = Math.min(120, Math.max(0, s.acc - 100));
  const healRecvScore = Math.min(120, s.healingReceivedPct ?? 0);
  const regenScore = Math.min(12, s.hpRegenPct ?? 0);

  let core = 0;
  switch (roleId) {
    case 'tank':
      core =
        effMainAtk * 0.95 +
        effDef * 0.77 +
        s.hp * 0.128 +
        s.vit * 0.6 +
        dmgRedScore * 24 +
        blockScore * 22 +
        healRecvScore * 28 +
        regenScore * 280 +
        s.spd * 3.5 +
        s.effectAccPct * 6 +
        s.qiGainPct * 8;
      break;
    case 'assassin':
      core =
        effMainAtk * 3.15 +
        effDef * 1.45 +
        s.hp * 0.3 +
        s.agi * 1.25 +
        critScore * 24 +
        critDmgScore * 14 +
        penScore * 24 +
        evaScore * 22 +
        accScore * 10 +
        s.spd * 7 +
        s.bossDmg * 10;
      break;
    case 'breaker':
      core =
        effMainAtk * 2.66 +
        effDef * 1.42 +
        s.hp * 0.29 +
        s.int * 1.08 +
        s.skillDmgPct * 24 +
        s.qiGainPct * 20 +
        penScore * 20 +
        critScore * 16 +
        critDmgScore * 10 +
        s.bossDmg * 12 +
        accScore * 8 +
        s.spd * 5;
      break;
    case 'support':
      core =
        effMainAtk * 0.88 +
        (s.mDef ?? effDef) * 1.48 +
        effDef * 0.55 +
        s.hp * 0.31 +
        s.spi * 2.7 +
        s.healingPowerPct * 56 +
        healRecvScore * 24 +
        regenScore * 200 +
        s.qiGainPct * 36 +
        dmgRedScore * 24 +
        s.spd * 6 +
        s.effectAccPct * 8;
      break;
    case 'fighter':
      core =
        effMainAtk * 1.82 +
        effDef * 1.32 +
        s.hp * 0.22 +
        s.str * 0.82 +
        lsScore * 32 +
        regenScore * 220 +
        penScore * 20 +
        critScore * 16 +
        critDmgScore * 10 +
        dmgRedScore * 16 +
        s.bossDmg * 10 +
        s.spd * 5;
      break;
    case 'controller':
      core =
        effMainAtk * 2.82 +
        effDef * 1.48 +
        s.hp * 0.29 +
        s.int * 2.22 +
        s.effectAccPct * 44 +
        accScore * 18 +
        s.qiGainPct * 32 +
        s.spd * 18 +
        critScore * 14 +
        penScore * 18 +
        s.skillDmgPct * 24;
      break;
  }
  return Math.round(core * (1 + multPct / 100));
}

export const PRIMARY_ATTR_LABELS: Record<PrimaryAttrKey, string> = {
  vit: 'VIT (Daya Tahan)',
  str: 'STR (Tenaga)',
  agi: 'AGI (Kelincahan)',
  int: 'INT (Daya Qi)',
  spi: 'SPI (Daya Roh)',
};
