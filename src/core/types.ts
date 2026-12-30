export type SlotId = 'weapon' | 'helm' | 'armor' | 'boots' | 'ring' | 'amulet';

export type WeaponClass =
  | 'shieldblade'
  | 'twin_daggers'
  | 'spirit_staff'
  | 'jade_fan'
  | 'dragon_glaive'
  | 'seal_flute';

export type PrimaryAttrKey = 'vit' | 'str' | 'agi' | 'int' | 'spi';

export type DamagePath = 'physical' | 'magic';
export type DamageType = 'physical' | 'magic' | 'true';
export type TargetPattern = 'single' | 'cleave' | 'aoe';
export type EnemyAttackType = 'physical' | 'magic' | 'hybrid';
export type EnemyWeakness = 'physical' | 'magic' | 'balanced';

export interface WeaponClassMeta {
  id: WeaponClass;
  name: string;
  shortName: string;
  roleId: HeroRoleId;
  roleLabel: string;
  damagePath: DamagePath;
  color: string;
  primaryStatsLabel: string;
}

export interface RoleCombatProfile {
  roleId: HeroRoleId;
  title: string;
  damagePath: DamagePath;
  weaponClass: WeaponClass;
  primaryAttr: PrimaryAttrKey;
  primaryStatsLabel: string;
  dmgCoef: number;
  hpMult: number;
  defMult: number;
  aggroWeight: number;
  reactionBonusMult: number;
  executeThreshold: number;
  executeBonusPct: number;
  overhealShieldCapPct: number;
  teamDmgBuffPct: number;
  baseCrit: number;
  baseCritDmg: number;
  baseArmorPen: number;
  baseDmgRed: number;
  baseAcc: number;
  baseEva: number;
  baseLifesteal: number;
  baseBossDmg: number;
  baseSkillDmg: number;
  baseHealingPower: number;
  baseEffectAcc: number;
  baseQiGain: number;
  baseBlockPct: number;
  attrWeights: { vit: number; str: number; agi: number; int: number; spi: number };
}

export interface StatCapFlags {
  crit: boolean;
  critDmg: boolean;
  dmgRed: boolean;
  eva: boolean;
  lifesteal: boolean;
  blockPct: boolean;
}

export type SetId =
  | 'ironwolf'
  | 'jadesovereign'
  | 'crimsonasura'
  | 'celestialdragon'
  | 'primordial';

export type RarityId = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type MaterialId =
  | 'iron_ore'
  | 'jade_crystal'
  | 'demon_core'
  | 'enhance_stone'
  | 'blueprint_scroll'
  | 'phoenix_ingot'
  | 'dragon_scale'
  | 'celestial_essence';

export type SquadId = 1 | 2 | 3;

export type DungeonDifficulty = 'normal' | 'hard' | 'nightmare' | 'hell';

export interface DungeonDifficultyDef {
  id: DungeonDifficulty;
  label: string;
  shortLabel: string;
  color: string;
  badgeCls: string;
  cpMult: number;
  counterAddPct: number;
  matMult: number;
  goldMult: number;
  reqPrevClears: number;
  prevDifficulty: DungeonDifficulty | null;
  minGemTierBoost: number;
  abyssCoinsBonus: number;
  bookChanceBonus: number;
  desc: string;
}

export interface WorldBossMilestoneDef {
  id: string;
  label: string;
  threshold: number;
  bossMedals: number;
  skillBooks: number;
  starSeal: number;
  gold: number;
  jade?: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
}

export interface AbyssMilestoneDef {
  floor: number;
  label: string;
  abyssCoins: number;
  starSeal: number;
  skillBooks: number;
  transferScrolls: number;
  gold: number;
  jade?: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
}

export type HeroFactionId = 'naga_kaisar' | 'giok_abadi' | 'gerhana_murim';
export type HeroDamageType = 'physical' | 'qi';
export type HeroTargetStyle = 'single' | 'cleave' | 'aoe' | 'team';
export type HeroSupportStyle = 'healer' | 'buffer' | 'battery';
export type HeroRarityTier = 'SR' | 'SSR';

export interface HeroPassiveAwkDef {
  kind: 'raidSpeed' | 'rareDrop' | 'abyssCp' | 'bossDmg';
  base: number;
  step: number;
}

export interface FactionBonusTier {
  pieces: 2 | 4 | 6;
  label: string;
  atkPct?: number;
  hpPct?: number;
  defPct?: number;
  critPct?: number;
  critDmgPct?: number;
  armorPenPct?: number;
  spd?: number;
  qiGainPct?: number;
  healingPowerPct?: number;
  effectAccPct?: number;
  finalDmgPct?: number;
  startShieldPct?: number;
  reactionDmgPct?: number;
  executeDmgPct?: number;
}

export interface FactionDef {
  id: HeroFactionId;
  name: string;
  shortName: string;
  color: string;
  badgeCls: string;
  tagline: string;
  bonuses: FactionBonusTier[];
}

export type SquadRoleSynergyId =
  | 'harmoni_enam_jalan'
  | 'benteng_ganda'
  | 'badai_qi'
  | 'taring_kembar'
  | 'barisan_baja'
  | 'berkah_abadi'
  | 'jerat_takdir';

export interface ActiveRoleSynergy {
  id: SquadRoleSynergyId;
  name: string;
  color: string;
  effectLabel: string;
}

export interface ActiveFactionSynergy {
  factionId: HeroFactionId;
  name: string;
  shortName: string;
  color: string;
  count: number;
  tier: 2 | 4 | 6;
  effectLabel: string;
}

export interface SquadSynergyCombatBonus {
  startShieldPct: number;
  reactionDmgPct: number;
  executeDmgPct: number;
  debuffedTargetDmgPct: number;
}

export interface SquadSynergySummary {
  roleSynergies: ActiveRoleSynergy[];
  factionSynergies: ActiveFactionSynergy[];
  statTotals: {
    atkPct: number;
    hpPct: number;
    defPct: number;
    critPct: number;
    critDmgPct: number;
    armorPenPct: number;
    dmgRedPct: number;
    spd: number;
    lifestealPct: number;
    skillDmgPct: number;
    healingPowerPct: number;
    healingReceivedPct: number;
    effectAccPct: number;
    qiGainPct: number;
    finalDmgPct: number;
  };
  combatBonus: SquadSynergyCombatBonus;
}

export type InnerArtPassiveKind =
  | 'emergency_shield'
  | 'thorns_reflect'
  | 'dispel_guard'
  | 'execute_adaptive'
  | 'ult_shield_pierce'
  | 'high_hp_crit'
  | 'low_hp_fury'
  | 'armor_crush_proc'
  | 'cleave_vanguard'
  | 'reaction_amp'
  | 'burn_amp'
  | 'shield_breaker_amp'
  | 'ult_qi_battery'
  | 'overheal_surge'
  | 'war_hymn'
  | 'debuff_adaptive_dmg'
  | 'cc_burst_echo'
  | 'qi_siphon_amp';

export type InnerArtBaseStatKey =
  | 'atkPct'
  | 'defPct'
  | 'hpPct'
  | 'critDmg'
  | 'skillDmgPct'
  | 'healingPowerPct'
  | 'effectAccPct';

export interface InnerArtDef {
  id: string;
  name: string;
  roleId: HeroRoleId;
  color: string;
  icon: string;
  isAdaptive: boolean;
  passiveKind: InnerArtPassiveKind;
  baseStatKey: InnerArtBaseStatKey;
  baseStatValue: number;
  passiveBaseValue: number;
  passiveDescTemplate: string;
  tagline: string;
}

export interface InnerArtInstance {
  uid: string;
  bookId: string;
  tier: 1 | 2 | 3 | 4 | 5;
  level: number; // 1..10
  star: number; // 0..5
  equippedHeroId?: string | null;
}

export interface HeroInnerArtPassive {
  uid: string;
  bookId: string;
  name: string;
  tier: 1 | 2 | 3 | 4 | 5;
  level: number;
  star: number;
  isAdaptive: boolean;
  passiveKind: InnerArtPassiveKind;
  passiveValue: number;
  statKey: InnerArtBaseStatKey;
  statValue: number;
  resolvedPathLabel: string;
  resolvedDesc: string;
}

export interface InnerArtExtractionSummary {
  count: 1 | 10;
  focusRole: HeroRoleId | 'all';
  currency: 'gold' | 'abyssCoins';
  spent: number;
  obtained: InnerArtInstance[];
}

export interface SquadSnapshotHeroEntry {
  slotIndex: number;
  heroId: string;
  roleId: HeroRoleId;
  faction: HeroFactionId;
  damageType: HeroDamageType;
  stars: number;
  meridianLevel: number;
  skillLevels: [number, number, number];
  skinId: string;
  equippedItemIds: Partial<Record<SlotId, string>>;
  innerArt?: { bookId: string; tier: number; level: number; star: number } | null;
  cp: number;
}

export interface SquadSnapshotV1 {
  version: 1;
  capturedAt: number;
  workshopName: string;
  squadId: SquadId;
  artifactId: ArtifactId | null;
  artifactLevel: number;
  companionId: string | null;
  slots: (string | null)[];
  heroes: SquadSnapshotHeroEntry[];
  totalCp: number;
  synergies: {
    roleIds: SquadRoleSynergyId[];
    factions: { factionId: HeroFactionId; tier: 2 | 4 | 6 }[];
  };
}

export interface RewardBundle {
  gold?: number;
  jadeCurrency?: number;
  abyssCoins?: number;
  bossMedals?: number;
  arenaCoins?: number;
  skillBooks?: number;
  transferScrolls?: number;
  relicTickets?: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
  starDust?: number;
  artifactCores?: number;
  sectCoins?: number;
  eventCoins?: number;
  stabilizer?: number;
  reforgeCrystal?: number;
  starSeal?: number;
  materials?: Partial<Record<MaterialId, number>>;
  potions?: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  shards?: { heroId: string; amount: number }[];
  gems?: SpiritGem[];
  innerArtDust?: number;
  innerArts?: InnerArtInstance[];
}

export interface SquadState {
  id: SquadId;
  name: string;
  unlocked: boolean;
  heroIds: string[];
  /** Positional 6-slot tactical layout: [Depan 1, Depan 2, Depan 3, Belakang 1, Belakang 2, Belakang 3] */
  slots?: (string | null)[];
  /** Future v3.7 Companion Spirit hook */
  companionId?: string | null;
  autoRaid: boolean;
  autoRaidDungeonId: string;
  autoRaidDifficulty?: DungeonDifficulty;
}

export type SquadPresetId = 'boss' | 'abyss' | 'arena';

export interface SquadPreset {
  id: SquadPresetId;
  name: string;
  slots: (string | null)[];
  artifactId: ArtifactId | null;
  /** Future v3.7 Companion Spirit hook */
  companionId?: string | null;
}

export interface BatchForgeSummary {
  blueprintName: string;
  count: number;
  keptCount: number;
  byRarity: Record<RarityId, number>;
  salvagedCount: number;
  salvageMaxRarity?: SafeBulkRarity;
  salvagedMats: Partial<Record<MaterialId, number>>;
  highlights: CraftedItem[];
}

export type TabId = 'home' | 'forge' | 'heroes' | 'shop' | 'inventory' | 'expedition';

export type ForgeSubTab = 'craft' | 'enhance' | 'ascension' | 'reforge' | 'socket' | 'alchemy';

export type InventorySubTab = 'equipment' | 'gems' | 'materials' | 'consumables';

export type WorkshopKey = 'furnace' | 'anvil' | 'rack' | 'apprentice';

export type MissionKind = 'forge' | 'sell' | 'enhance' | 'expedition' | 'abyss' | 'auction';

export type PotionId = 'qi_pill' | 'dragon_elixir' | 'luck_elixir' | 'merchant_elixir' | 'stabilizer';
export type BuffPotionId = 'dragon_elixir' | 'luck_elixir' | 'merchant_elixir';
export type GemKind = 'ruby' | 'sapphire' | 'jade' | 'onyx' | 'amethyst' | 'topaz';
export type PermanentPillId = 'blade_pill' | 'dragon_blood_pill' | 'jade_armor_pill';

export type GemFormationId =
  | 'seal_slaughter'
  | 'seal_qi_storm'
  | 'seal_shadow_flash'
  | 'seal_iron_wall'
  | 'seal_sacred_spirit'
  | 'seal_fate_weaver'
  | 'seal_executor'
  | 'seal_torrent'
  | 'seal_equilibrium'
  | 'seal_warlord'
  | 'seal_immortal_healer'
  | 'seal_spellbreaker'
  | 'seal_mixed_resonance';

export interface GemFormationCombatBonus {
  /** Adaptive True DMG % (applies to BOTH Physical & Qi paths — v3.6.2) */
  trueDmgAdaptivePct?: number;
  /** @deprecated Legacy alias kept for compatibility; battleSim honors both */
  trueDmgPhysPct?: number;
  aoeAndReactionPct?: number;
  singleAndBasicPct?: number;
  physMitPct?: number;
  magicMitPct?: number;
  healShieldPct?: number;
  ccDebuffAmpPct?: number;
  executeDmgPct?: number;
  skillUltDmgPct?: number;
  allMitPct?: number;
  healAllyQiBonus?: number;
  debuffedTargetDmgPct?: number;
}

export interface GemFormationDef {
  id: GemFormationId;
  name: string;
  kind: 'pure' | 'hybrid' | 'mixed';
  recipes: [GemKind, GemKind, GemKind][];
  recipeLabel: string;
  color: string;
  effectLabel: string;
  statBonus: Partial<Stats>;
  combatBonus: GemFormationCombatBonus;
}

export interface GemExtractionSummary {
  count: 1 | 10;
  currency: 'gold' | 'abyssCoins';
  costPaid: number;
  focusKind: GemKind | 'all';
  gemsGained: SpiritGem[];
  highestTier: number;
}

export interface GemTransmuteSummary {
  tier: number;
  sourceKind: GemKind;
  targetKind: GemKind | 'random';
  consumedCount: number;
  goldPaid: number;
  gemsCreated: SpiritGem[];
}

export type ArtifactId =
  | 'furnace_dragon'
  | 'jade_bell'
  | 'sky_mirror'
  | 'thunder_banner'
  | 'asura_chalice';

export interface SmithTitleDef {
  id: string;
  name: string;
  minPoints: number;
  color: string;
  badgeCls: string;
}

export interface CodexBonusStats {
  atkPct: number;
  hpPct: number;
  defPct: number;
  critDmgPct: number;
  armorPenPct: number;
  finalDmgPct: number;
}

export interface CodexEntryDef {
  id: string;
  category: 'forge' | 'heroes' | 'conquest';
  title: string;
  desc: string;
  icon: string;
  isPortrait?: boolean;
  points: number;
  bonus: Partial<CodexBonusStats>;
  unlocked: boolean;
  claimed: boolean;
}

export interface CodexState {
  /** Blueprint ID -> highest discovered stage (1 = forged/owned, 2 = Mythic or ★3+) */
  discoveredBlueprints: Record<string, 1 | 2>;
  claimedEntryIds: string[];
}

export interface PermanentPillDef {
  id: PermanentPillId;
  name: string;
  shortName: string;
  icon: string;
  color: string;
  desc: string;
  statPerPill: {
    atk?: number;
    critDmg?: number;
    hp?: number;
    lifesteal?: number;
    def?: number;
    dmgRed?: number;
  };
  craftMaterials: Partial<Record<MaterialId, number>>;
  abyssCoinCost: number;
  goldCost: number;
}

export interface ArtifactDef {
  id: ArtifactId;
  name: string;
  title: string;
  icon: string;
  color: string;
  desc: string;
  battleEffectLabel: string;
  baseStats: Partial<Record<'atkPct' | 'hpPct' | 'critDmg' | 'dmgRed' | 'armorPen' | 'acc' | 'spd' | 'bossDmg' | 'crit' | 'lifesteal', number>>;
  perLevelStats: Partial<Record<'atkPct' | 'hpPct' | 'critDmg' | 'dmgRed' | 'armorPen' | 'acc' | 'spd' | 'bossDmg' | 'crit' | 'lifesteal', number>>;
  unlockCurrency: 'abyssCoins' | 'bossMedals';
  unlockCost: number;
}

export interface ArtifactsState {
  levels: Record<ArtifactId, number>; // 0 = locked, 1..10 = unlocked level
  equippedBySquad: Record<SquadId, ArtifactId | null>;
}

export type AutoShopStrategy = 'fast' | 'safe_surcharge' | 'reputation';

export interface PotionDef {
  id: PotionId;
  name: string;
  shortName: string;
  icon: string;
  kind: 'raid' | 'buff' | 'enhance';
  color: string;
  durationSec: number;
  effectLabel: string;
  description: string;
  buyPrice: number;
  craftMaterials: Partial<Record<MaterialId, number>>;
}

export interface SpiritGem {
  id: string;
  kind: GemKind;
  tier: number; // 1..5
  stars: number; // 0..5 (T5 ascension)
}

export interface HeroAwakeningEntry {
  stars: number; // 0 = locked (recruitable for 30 shards), 1..5 = Gold Stars, 6..10 = Red Transcendence Stars
  shards: number;
}

export interface RelicChestState {
  tickets: number;
  pity: number; // 0..10
  totalPulls: number;
}

export type RelicPullKind = 'shard' | 'gem' | 'potion' | 'stabilizer' | 'reforge' | 'material' | 'star_seal' | 'skill_book' | 'inner_art_dust';

export interface RelicPullResult {
  id: string;
  groupKey: string;
  label: string;
  subLabel: string;
  rarity: RarityId;
  kind: RelicPullKind;
  icon: string;
  qty: number;
  badge?: string;
  isPortrait?: boolean;
  tintStarSeal?: boolean;
}

export interface RelicGroupedEntry {
  groupKey: string;
  label: string;
  subLabel: string;
  rarity: RarityId;
  kind: RelicPullKind;
  icon: string;
  totalQty: number;
  pullCount: number;
  badge?: string;
  isPortrait?: boolean;
  tintStarSeal?: boolean;
}

export interface RelicBatchPullSummary {
  count: number;
  currency: 'ticket' | 'gold';
  costPaid: number;
  goldBonus: number;
  byRarity: Record<RarityId, number>;
  rawPulls: RelicPullResult[];
  groupedSummary: RelicGroupedEntry[];
}

export interface BatchAscensionSummary {
  kind: 'equipment' | 'gem';
  label: string;
  attempts: number;
  successes: number;
  failures: number;
  sealsUsed: number;
  goldSpent: number;
  stonesSpent: number;
  refundedStones: number;
  stoppedReason?: string;
  resultsSummary: string;
}

export interface BatchFuseGemResult {
  gems: SpiritGem[];
  attempts: number;
  successes: number;
  broken: number;
  kind: GemKind;
  fromTier: number;
  nextTier: number;
}

export interface AutoFuseGemsSummary {
  updatedGems: SpiritGem[];
  totalAttempts: number;
  totalSuccess: number;
  totalBroken: number;
  maxTargetTier: 2 | 3 | 4 | 5;
  gainedByTier: Record<number, number>;
}

export interface TransferEnhancePreview {
  valid: boolean;
  error?: string;
  mode: 'transfer' | 'swap';
  donorOldLevel: number;
  targetOldLevel: number;
  donorNewLevel: number;
  targetNewLevel: number;
  donorCap: number;
  targetCap: number;
  refundedStones: number;
  goldCost: number;
  stoneCost: number;
  gemsMoved: number;
  gemsReturnedToBag: number;
}

export interface GearInheritanceOptions {
  donorId: string;
  targetId: string;
  transferLevel?: boolean;
  transferGems?: boolean;
  transferSubStats?: boolean;
  transferStars?: boolean;
  /** 'swap' preserves both items' levels (recommended); 'transfer' resets donor to +0 */
  levelMode?: 'swap' | 'transfer';
  useScroll?: boolean;
}

export interface GearInheritancePreview {
  valid: boolean;
  error?: string;
  sameTierRarity: boolean;
  sameWeaponClass: boolean;
  canTransferLevel: boolean;
  canTransferGems: boolean;
  canTransferSubStats: boolean;
  canTransferStars: boolean;
  transferLevel: boolean;
  transferGems: boolean;
  transferSubStats: boolean;
  transferStars: boolean;
  levelMode: 'swap' | 'transfer';
  donorOldLevel: number;
  targetOldLevel: number;
  donorNewLevel: number;
  targetNewLevel: number;
  donorOldStars: number;
  targetOldStars: number;
  donorNewStars: number;
  targetNewStars: number;
  donorNewCap: number;
  targetNewCap: number;
  refundedStones: number;
  starCapWarning?: string;
  gemsMovedToTarget: number;
  gemsMovedToDonor: number;
  gemsReturnedToBag: number;
  freeGemsOnly: boolean;
  scrollCost: number;
  goldCost: number;
  stoneCost: number;
  donorCpBefore: number;
  donorCpAfter: number;
  targetCpBefore: number;
  targetCpAfter: number;
}

export interface SectOrderDef {
  id: string;
  sectName: string;
  title: string;
  slot: SlotId;
  minTier: number;
  minRarity: RarityId;
  requiredQty: number;
  rewardGold: number;
  rewardRep: number;
  rewardSkillBooks: number;
  rewardAbyssCoins: number;
  rewardTransferScrolls: number;
  completed: boolean;
}

export interface DailyKioskOfferDef {
  id: string;
  label: string;
  desc: string;
  icon: string;
  tintStarSeal?: boolean;
  discountPct: number;
  origPrice: number;
  price: number;
  dailyLimit: number;
  kind: 'material' | 'stabilizer' | 'reforge' | 'skill_book' | 'transfer_scroll';
  materialId?: MaterialId;
  qty: number;
  badge: string;
  minTier?: number;
}

export interface ExchangeShopItemDef {
  id: string;
  currency: 'abyssCoins' | 'bossMedals' | 'arenaCoins';
  label: string;
  desc: string;
  icon: string;
  tintStarSeal?: boolean;
  cost: number;
  dailyLimit: number;
  kind:
    | 'hero_shard_5'
    | 'skill_book'
    | 'transfer_scroll'
    | 'reforge'
    | 'enhance_stone_50'
    | 'star_seal'
    | 'gem_chest_t34'
    | 'dragon_scale'
    | 'celestial_essence';
  qty: number;
  badge?: string;
}

export type QiReactionId =
  | 'uap_meleleh'
  | 'pecah_zirah'
  | 'guntur_murka'
  | 'api_neraka'
  | 'resonansi_giok';

export type SkillSlot = 's1' | 's2' | 's3' | 's4';
export type SkillScalingStat = 'atk' | 'def' | 'hp' | 'spi';
export type SkillEffectKind =
  | 'armor_break'
  | 'team_shield'
  | 'atk_buff'
  | 'crit_buff'
  | 'bind'
  | 'anti_heal'
  | 'aoe_sweep'
  | 'team_heal'
  | 'burst_window'
  | 'execute'
  | 'none';

export interface HeroSkillDef {
  slot: SkillSlot;
  name: string;
  desc: string;
  scalingStat: SkillScalingStat;
  damageType?: DamageType;
  targetPattern?: TargetPattern;
  trueDmgPct?: number;
  dualShred?: boolean;
  qiBattery?: number;
  silenceSec?: number;
  /** v3.5.12b Data-Driven Active Mechanics (100% plug-and-play via skills.json!) */
  dispelEnemyBuffs?: boolean;
  weakenAtkPct?: number;
  selfHealPct?: number;
  thornsReflectPct?: number;
  aoeGuardPct?: number;
  shieldPiercePct?: number;
  shieldShatter?: boolean;
  ignoreMDefPct?: number;
  trueMaxHpPct?: number;
  applyBurn?: boolean;
  detonateBurn?: boolean;
  undyingSec?: number;
  berserkScaling?: boolean;
  targetLowestHp?: boolean;
  resetOnKill?: boolean;
  qiDrain?: number;
  vulnerabilityPct?: number;
  teamPenBuffPct?: number;
  reduceAllyCdSec?: number;
  cleanseTeam?: boolean;
  hotRegenSec?: number;
  emergencyHealThreshold?: number;
  personalShieldBelowHpPct?: number;
  qiPerTargetHit?: number;
  bonusDmgVsFrozenPct?: number;
  baseMultPct: number;
  qiGain: number;
  cooldownSec: number;
  qiCost: number;
  appliesQi: boolean;
  effect: SkillEffectKind;
  effectValue?: number;
  effectLabel: string;
  animKey?: string;
  vfxKey?: string;
}

export interface HeroSkillKit {
  heroId: string;
  qiElement: QiElement;
  skills: [HeroSkillDef, HeroSkillDef, HeroSkillDef, HeroSkillDef];
}

export interface QiReactionDef {
  id: QiReactionId;
  name: string;
  elementsLabel: string;
  color: string;
  desc: string;
  damageMult: number;
}

export interface SectLegionBonus {
  activeHeroes: number;
  totalHeroes: number;
  hpPct: number;
  atkPct: number;
  critPct: number;
  critDmgPct: number;
  dmgRedPct: number;
  armorPenPct: number;
  accPct: number;
  lifestealPct: number;
  finalDmgPct: number;
  qiGainPct: number;
  contributors: {
    heroId: string;
    name: string;
    roleId: HeroRoleId;
    stars: number;
    tier: 0 | 3 | 5;
    bonusLabel: string;
  }[];
}

export type BattleTimelineEventKind =
  | 'skill'
  | 'ultimate'
  | 'reaction'
  | 'bind'
  | 'wave'
  | 'mechanic'
  | 'boss_skill'
  | 'result';

export interface BattleTimelineEvent {
  timeSec: number;
  kind: BattleTimelineEventKind;
  actorName: string;
  text: string;
  damage?: number;
  reactionId?: QiReactionId;
  vfxKey?: string;
  animKey?: string;
}

/** 3D-Ready Structured Replay Event Stream (v3.5.12b -> v4.0 Interactive 3D Stage) */
export type CombatReplayEventType =
  | 'hit'
  | 'heal'
  | 'shield'
  | 'buff'
  | 'debuff'
  | 'dispel'
  | 'shield_shatter'
  | 'shield_pierce'
  | 'qi_drain'
  | 'detonate'
  | 'undying'
  | 'cc_immune'
  | 'reaction'
  | 'boss_ult'
  | 'boss_shield'
  | 'boss_buff'
  | 'ko';

export interface CombatReplayEvent {
  t: number;
  type: CombatReplayEventType;
  actorId: string;
  targetIds: string[];
  value?: number;
  damageType?: DamageType;
  vfxKey?: string;
  animKey?: string;
  tag?: string;
}

export interface BattleHeroSummary {
  heroId: string;
  name: string;
  roleId: HeroRoleId;
  qiElement: QiElement;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
  damageMitigated?: number;
  shieldProvided?: number;
  ultimatesCast: number;
  reactionsTriggered: number;
  survived: boolean;
}

export interface BattleSimMechanicsStats {
  bossUltsCast: number;
  bossShieldsRaised: number;
  bossBuffsCast: number;
  dispelsTriggered: number;
  shieldsShattered: number;
  shieldPierceHits: number;
  qiDrainedTotal: number;
  burnsDetonated: number;
  undyingProcs: number;
  killResets: number;
  ccImmunityBlocks: number;
  innerArtProcs?: number;
}

export interface BattleSimReport {
  mode: 'dungeon' | 'abyss' | 'boss' | 'arena' | 'raid';
  title: string;
  victory: boolean;
  durationSec: number;
  totalDamage: number;
  mvpHeroId: string;
  formationName: string;
  reactionsTriggered: number;
  reactionBreakdown: Partial<Record<QiReactionId, number>>;
  unlimitedHp?: boolean;
  barsBroken?: number;
  maxEnragePhase?: number;
  survived?: boolean;
  artifactName?: string;
  artifactTriggers?: number;
  mechanicsStats?: BattleSimMechanicsStats;
  heroSummaries: BattleHeroSummary[];
  timelineEvents: BattleTimelineEvent[];
  replayEvents?: CombatReplayEvent[];
}

export interface InboxMail {
  id: string;
  title: string;
  sender: string;
  body: string;
  createdAt: number;
  claimed: boolean;
  rewardGold?: number;
  rewardStones?: number;
  rewardTickets?: number;
  rewardMaterials?: Partial<Record<MaterialId, number>>;
  rewardPotions?: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  rewardStabilizer?: number;
  rewardReforge?: number;
  rewardStarSeal?: number;
  rewardJade?: number;
  rewardSkillBooks?: number;
  rewardAbyssCoins?: number;
  rewardBossMedals?: number;
  rewardTransferScrolls?: number;
}

export type SafeBulkRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type BulkPercent = 25 | 50 | 75 | 100;

export interface AutomationSettings {
  autoClaim: boolean;
  autoForge: boolean;
  autoForgeBlueprintId: string;
  autoShop: boolean;
  autoShopStrategy: AutoShopStrategy;
  autoShopMaxRarity: SafeBulkRarity;
  autoRaid: boolean;
  autoRaidDungeonId: string;
  autoRaidHeroIds: string[];
  autoClimbAbyss: boolean;
  raidSpeed: 1 | 2;
  autoPotionQi: boolean;
  autoPotionElixirs: Record<BuffPotionId, boolean>;
  autoRestockPotions: boolean;
  autoSalvage: boolean;
  autoSalvageMaxRarity?: SafeBulkRarity;
}

export interface RaidSessionStats {
  dungeonId: string | null;
  runs: number;
  totalGold: number;
  totalMats: number;
  totalShards: number;
  totalGems: number;
}

export type ItemGuideCategory = 'forge' | 'enhance' | 'hero' | 'currency';

export interface ItemSourceLink {
  label: string;
  navTab: TabId;
  forgeSubTab?: ForgeSubTab;
}

export interface ItemInfoDef {
  id: string;
  name: string;
  icon: string;
  tintStarSeal?: boolean;
  category: ItemGuideCategory;
  rarity: RarityId;
  description: string;
  uses: string[];
  sources: ItemSourceLink[];
}

export interface TransmuteRecipeDef {
  id: string;
  group: 'upcycle' | 'recycle';
  label: string;
  desc: string;
  inputKind: 'material' | 'stabilizer';
  inputId: MaterialId | 'stabilizer';
  inputQty: number;
  goldCost: number;
  outputKind: 'material' | 'reforge';
  outputId: MaterialId | 'reforge';
  outputQty: number;
  inputIcon: string;
  outputIcon: string;
}

export interface MaterialDef {
  id: MaterialId;
  name: string;
  shortName: string;
  icon: string;
  description: string;
  buyPrice: number;
  sellPrice: number;
  rarity: RarityId;
  buyable: boolean;
  category?: ItemGuideCategory;
  uses?: string[];
  sources?: ItemSourceLink[];
}

export interface SetBonusDef {
  pieces: 2 | 4 | 6;
  label: string;
  atkPct?: number;
  defPct?: number;
  hpFlat?: number;
  hpPct?: number;
  critPct?: number;
  critDmgPct?: number;
  spdPct?: number;
  bossDmgPct?: number;
  lifestealPct?: number;
  armorPenPct?: number;
  dmgRedPct?: number;
  skillDmgPct?: number;
  healingPowerPct?: number;
  qiGainPct?: number;
  effectAccPct?: number;
  expeditionSpeedPct?: number;
  rareDropPct?: number;
  cpMultPct?: number;
  allStatPct?: number;
  finalDmgPct?: number;
}

export interface SetDef {
  id: SetId;
  name: string;
  tier: number;
  tierLabel: string;
  color: string;
  accentClass: string;
  description: string;
  bonuses: SetBonusDef[];
}

export type SubStatGrade = 'B' | 'A' | 'S' | 'SS' | 'SSS';

export interface Stats {
  atk?: number;
  pAtk?: number;
  mAtk?: number;
  def?: number;
  pDef?: number;
  mDef?: number;
  hp?: number;
  vit?: number;
  str?: number;
  agi?: number;
  int?: number;
  spi?: number;
  atkPct?: number;
  pAtkPct?: number;
  mAtkPct?: number;
  defPct?: number;
  pDefPct?: number;
  mDefPct?: number;
  hpPct?: number;
  vitPct?: number;
  strPct?: number;
  agiPct?: number;
  intPct?: number;
  spiPct?: number;
  crit?: number;
  spd?: number;
  bossDmg?: number;
  lifesteal?: number;
  critDmg?: number;
  armorPen?: number;
  dmgRed?: number;
  acc?: number;
  eva?: number;
  skillDmgPct?: number;
  healingPowerPct?: number;
  healingReceivedPct?: number;
  hpRegenPct?: number;
  effectAccPct?: number;
  qiGainPct?: number;
  blockPct?: number;
}

export interface EnemyResistances {
  critRes: number;
  antiHeal: number;
  dmgRed: number;
  eva: number;
  /** Enemy Armor Penetration cutting Hero DMG Reduction & Block in battleSim */
  armorPen?: number;
  /** Enemy Accuracy cutting Hero Evasion in battleSim */
  acc?: number;
}

export interface BlueprintDef {
  id: string;
  name: string;
  setId: SetId;
  slot: SlotId;
  weaponClass?: WeaponClass;
  tier: number;
  icon: string;
  tint: 'none' | 'jade';
  materials: Partial<Record<MaterialId, number>>;
  baseStats: Stats;
  basePrice: number;
  masteryRequired: number;
  difficulty: number;
}

export interface SubStat {
  key:
    | 'atk'
    | 'def'
    | 'hp'
    | 'atkPct'
    | 'pAtkPct'
    | 'mAtkPct'
    | 'defPct'
    | 'pDefPct'
    | 'mDefPct'
    | 'hpPct'
    | 'vitPct'
    | 'strPct'
    | 'agiPct'
    | 'intPct'
    | 'spiPct'
    | 'crit'
    | 'spd'
    | 'bossDmg'
    | 'lifesteal'
    | 'critDmg'
    | 'armorPen'
    | 'dmgRed'
    | 'acc'
    | 'eva'
    | 'skillDmgPct'
    | 'healingPowerPct'
    | 'healingReceivedPct'
    | 'hpRegenPct'
    | 'effectAccPct'
    | 'qiGainPct'
    | 'blockPct';
  label: string;
  value: number;
  suffix: string;
  grade?: SubStatGrade;
  locked?: boolean;
}

export interface CraftedItem {
  id: string;
  blueprintId: string;
  name: string;
  setId: SetId;
  slot: SlotId;
  weaponClass?: WeaponClass;
  tier: number;
  icon: string;
  tint: 'none' | 'jade';
  rarity: RarityId;
  enhanceLevel: number;
  enhancePity: number;
  stars: number; // 0..5 (unlocks enhance cap up to +90)
  qualityScore: number;
  baseStats: Stats;
  subStats: SubStat[];
  baseValue: number;
  locked: boolean;
  equippedBy: string | null;
  createdAt: number;
  gems?: SpiritGem[];
  pendingReforge?: SubStat[] | null;
}

export type HeroRoleId = 'tank' | 'fighter' | 'assassin' | 'breaker' | 'controller' | 'support';
export type RolePosition = 'front' | 'back';
export type QiElement = 'bara' | 'embun' | 'guntur' | 'bayangan' | 'langit';
export type EnemyCaste = 'minion' | 'elite' | 'miniboss' | 'boss';
export type EnemyArchetypeId = 'brute' | 'skirmisher' | 'hexer' | 'destroyer' | 'overlord';

export interface RoleDef {
  id: HeroRoleId;
  name: string;
  position: RolePosition;
  color: string;
  iconKey: 'shield' | 'swords' | 'zap' | 'flame' | 'sparkles' | 'heart';
  primaryStats: string[];
  description: string;
}

export interface EnemyArchetypeDef {
  id: EnemyArchetypeId;
  name: string;
  color: string;
  weakToRoles: HeroRoleId[];
  description: string;
}

export type EnemyCombatBehavior = 'standard' | 'healer_minion' | 'flanker_minion' | 'shield_minion' | 'boss_standard';

export interface EnemyDef {
  id: string;
  name: string;
  title: string;
  caste: EnemyCaste;
  archetype: EnemyArchetypeId;
  attackType?: EnemyAttackType;
  pDefBias?: number;
  mDefBias?: number;
  weakness?: EnemyWeakness;
  combatBehavior?: EnemyCombatBehavior;
  portraitKey: string;
  modelKey?: string;
  accentColor: string;
}

export interface DungeonWaveEnemy {
  enemyId: string;
  count: number;
  casteOverride?: EnemyCaste;
}

export interface DungeonWaveDef {
  label: string;
  enemies: DungeonWaveEnemy[];
}

export type FormationId = 'balanced' | 'blitz' | 'fortress' | 'exposed' | 'standard';

export interface SquadFormationResult {
  id: FormationId;
  name: string;
  color: string;
  isPenalty: boolean;
  frontCount: number;
  backCount: number;
  dpsCount: number;
  tacticalCount: number;
  hpPct: number;
  atkPct: number;
  critDmgPct: number;
  dmgRedPct: number;
  antiHealResistPct: number;
  raidSpeedPct: number;
  dmgTakenPenaltyPct: number;
  cpMult: number;
  bonusLabel: string;
}

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  portrait: string;
  role: string;
  roleId: HeroRoleId;
  qiElement: QiElement;
  damageType: HeroDamageType;
  faction: HeroFactionId;
  specialtyTag: string;
  targetStyle: HeroTargetStyle;
  supportStyle?: HeroSupportStyle;
  rarityTier?: HeroRarityTier;
  bonusBlockPct?: number;
  modelKey?: string;
  defaultSkinId?: string;
  passiveAwk?: HeroPassiveAwkDef;
  squadId?: SquadId;
  baseStats: Required<Pick<Stats, 'atk' | 'def' | 'hp' | 'crit' | 'spd'>>;
  bio: string;
}

export interface DungeonDropDef {
  materialId: MaterialId;
  min: number;
  max: number;
  chance: number;
}

export interface DungeonDef {
  id: string;
  name: string;
  subtitle: string;
  tier: number;
  durationSec: number;
  recommendedCp: number;
  goldMin: number;
  goldMax: number;
  accentColor: string;
  bossEnemyId: string;
  waves: string[];
  encounterWaves: DungeonWaveDef[];
  drops: DungeonDropDef[];
}

export interface MarketEventDef {
  id: string;
  name: string;
  description: string;
  badge: string;
  color: string;
  slotPriceMult?: Partial<Record<SlotId, number>>;
  highTierMult?: number;
  salvageMult?: number;
  patienceBonusPct?: number;
  epicPriceMult?: number;
  rareDropBonusPct?: number;
}

export type CustomerArchetype = 'Bangsawan Royal' | 'Murid Sekte' | 'Pedagang Pelit' | 'Kolektor';

export interface Customer {
  id: string;
  name: string;
  title: string;
  portrait: string;
  archetype: CustomerArchetype;
  requestedSlot: SlotId;
  requestedSetId: SetId | null;
  minTier: number;
  priceMult: number;
  patience: number;
  maxPatience: number;
  dialogue: string;
  surcharged: boolean;
  discounted: boolean;
}

export interface ExpeditionLogEntry {
  atProgress: number;
  text: string;
  kind: 'info' | 'crit' | 'boss' | 'loot';
}

export interface ActiveExpedition {
  id: string;
  dungeonId: string;
  difficulty?: DungeonDifficulty;
  squadId?: SquadId;
  heroIds: string[];
  teamCp: number;
  winChance: number;
  startedAt: number;
  durationMs: number;
  completed: boolean;
  won?: boolean;
  usedQiPill?: boolean;
  rewardGold?: number;
  rewardMaterials?: Partial<Record<MaterialId, number>>;
  rewardShards?: { heroId: string; amount: number }[];
  rewardGems?: SpiritGem[];
  rewardTickets?: number;
  rewardSkillBooks?: number;
  rewardAbyssCoins?: number;
  rewardReforge?: number;
  rewardTransferScrolls?: number;
  battleReport?: BattleSimReport | null;
  logs: ExpeditionLogEntry[];
}

export interface WorkshopUpgrades {
  furnace: number;
  anvil: number;
  rack: number;
  apprentice: number;
}

export interface AudioSettings {
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface OfflineReward {
  secondsAway: number;
  gold: number;
  materials: Partial<Record<MaterialId, number>>;
}

export interface Consumables {
  stabilizer: number;
  reforgeCrystal: number;
  starSeal: number;
}

export type QuestEventType =
  | 'forge'
  | 'enhance'
  | 'ascension'
  | 'dungeon'
  | 'abyss'
  | 'world_boss'
  | 'shop'
  | 'alchemy'
  | 'arena_or_raid'
  | 'daily_100'
  | 'gacha'
  | 'sect';

export type QuestScope = 'daily' | 'weekly';

export interface DailyMission {
  id: string;
  kind: MissionKind;
  questEvent?: QuestEventType;
  activityPoints?: number;
  title: string;
  target: number;
  progress: number;
  claimed: boolean;
  rewardGold: number;
  rewardStones: number;
  rewardPassXp: number;
}

export interface ActivityMilestoneDef {
  threshold: number;
  label: string;
  goldScaleMult?: number;
  stones?: number;
  jade?: number;
  tickets?: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
  skillBooks?: number;
  reforge?: number;
  transferScrolls?: number;
  starSeal?: number;
}

export interface GoldExchangeOfferDef {
  id: string;
  title: string;
  subtitle: string;
  jadeCost: number;
  goldMult: number;
  goldAmount: number;
  dailyLimit: number;
  isUnlimited?: boolean;
  bonusLabel?: string;
  isFree?: boolean;
}

export interface GoldExchangeScaleMeta {
  repLevel: number;
  abyssMaxFloor: number;
  repBaseUnit: number;
  abyssBonusPct: number;
  abyssBonusMult: number;
  effectiveBaseUnit: number;
  nextRepDeltaPct: number;
  nextRepStandardGain: number;
  nextAbyss10DeltaPct: number;
  nextAbyss10StandardGain: number;
}

export interface GoldExchangeState {
  dateKey: string;
  claims: Record<string, number>;
}

export type ArenaLeagueId = 'bronze' | 'silver' | 'gold' | 'jade' | 'grandmaster' | 'emperor';

export interface ArenaLeagueDef {
  id: ArenaLeagueId;
  name: string;
  minRating: number;
  color: string;
  badgeCls: string;
  dailyJade: number;
  dailyCoins: number;
}

export interface ArenaOpponent {
  id: string;
  sectName: string;
  rating: number;
  leagueId: ArenaLeagueId;
  squadCp: number;
  heroIds: string[];
  artifactId: ArtifactId | null;
  heroStatsMap: Record<string, HeroComputedStats>;
  skillLevels: Record<string, [number, number, number]>;
  estWinDelta: number;
  estLoseDelta: number;
}

export interface ArenaLeaderboardEntry {
  rank: number;
  name: string;
  sect: string;
  rating: number;
  leagueId: ArenaLeagueId;
  cp: number;
  isPlayer?: boolean;
}

export interface ArenaMatchLog {
  id: string;
  opponentName: string;
  won: boolean;
  ratingDelta: number;
  coinsGained: number;
  goldGained: number;
  at: number;
}

export interface ArenaState {
  rating: number;
  highestRating: number;
  wins: number;
  losses: number;
  ticketsLeft: number;
  maxTickets: number;
  lastDailyKey: string;
  extraTicketsBoughtToday: number;
  dailyRewardClaimedDate: string | null;
  attackSquadId: SquadId;
  defenseSquadId: SquadId;
  refreshSeed: number;
  history: ArenaMatchLog[];
}

export type DailyRaidRoomId = 'gold_vault' | 'skill_library' | 'spirit_mine';

export interface DailyRaidRoomDef {
  id: DailyRaidRoomId;
  name: string;
  subtitle: string;
  bossEnemyId: string;
  attackType?: EnemyAttackType;
  weakness?: EnemyWeakness;
  pDefBias?: number;
  mDefBias?: number;
  accentColor: string;
  maxTicketsPerDay: number;
  rewardFocus: string;
}

export interface DailyRaidTierDef {
  tier: 1 | 2 | 3 | 4 | 5;
  label: string;
  recommendedCp: number;
  bossHp: number;
  bossAtk: number;
  gold?: number;
  skillBooks?: number;
  abyssCoins?: number;
  innerArtDust?: number;
  innerArtDropTier?: 1 | 2;
  stones?: number;
  reforge?: number;
  gemTier?: number;
}

export interface WeeklyRaidPhaseDef {
  phase: 1 | 2 | 3;
  squadId: SquadId;
  title: string;
  subtitle: string;
  archetype: EnemyArchetypeId;
  attackType?: EnemyAttackType;
  weakness?: EnemyWeakness;
  pDefBias?: number;
  mDefBias?: number;
  bossName: string;
  bossEnemyId: string;
  barHp: number;
  baseAtk: number;
  resistances: EnemyResistances;
}

export interface WeeklyRaidMilestoneDef {
  id: string;
  scoreThreshold: number;
  label: string;
  jade: number;
  starSeal?: number;
  reforge?: number;
  bossMedals?: number;
  skillBooks?: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
}

export interface RaidsState {
  dailyKey: string;
  dailyTicketsUsed: Record<DailyRaidRoomId, number>;
  dailyClearedMaxTier: Record<DailyRaidRoomId, number>;
  weeklyKey: string;
  weeklyAttemptsUsed: number;
  weeklyMaxAttempts: number;
  weeklyPhaseBestDamage: Record<1 | 2 | 3, number>;
  weeklyBestTotalDamage: number;
  weeklyLastPhaseReports: Partial<Record<1 | 2 | 3, BattleSimReport>>;
  claimedWeeklyMilestones: string[];
}

export interface WeeklyQuestsState {
  weekKey: string;
  quests: DailyMission[];
}

export interface LoginStreakState {
  lastClaimDate: string | null;
  dayIndex: number; // 0..6 (next day to claim)
  claimedDays: number[];
}

export interface ForgePassState {
  xp: number;
  level: number;
  claimedLevels: number[];
}

export interface TitleDef {
  id: string;
  name: string;
  bonusLabel: string;
  goldPct?: number;
  craftLuckPct?: number;
  cpPct?: number;
  color: string;
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  titleId: string;
  rewardGold: number;
  target: number;
  metric: 'forged' | 'sold' | 'enhance' | 'expeditions' | 'abyss' | 'reputation' | 'bossDamage';
}

export interface AchievementsState {
  unlockedIds: string[];
  claimedIds: string[];
}

export interface AbyssTowerState {
  highestFloor: number;
  currentFloor: number;
  lastRunLog: string[];
}

export interface WorldBossRivalDamage {
  name: string;
  sect: string;
  damage: number;
  isPlayer?: boolean;
}

export interface WorldBossState {
  cycleId: number;
  name: string;
  title: string;
  maxHp: number;
  currentHp: number;
  barHp: number;
  endsAt: number;
  attacksLeft: number;
  maxAttacks: number;
  playerDamage: number;
  bestDamage: number;
  claimedMilestones: string[];
  maxEnragePhase: number;
  barsBroken: number;
  claimedCycle: boolean;
  rivalDamages: WorldBossRivalDamage[];
}

export interface AuctionBid {
  bidder: string;
  amount: number;
  at: number;
}

export type AuctionAssetKind = 'equipment' | 'gem' | 'material';
export type MarketCategory = 'equipment' | 'gem' | 'material' | 'potion' | 'shard';

export interface AuctionListing {
  id: string;
  assetKind?: AuctionAssetKind;
  title?: string;
  icon?: string;
  tint?: 'none' | 'jade';
  rarity?: RarityId;
  item?: CraftedItem;
  gem?: SpiritGem;
  materialBundle?: { materialId: MaterialId; qty: number };
  startPrice: number;
  buyoutPrice?: number;
  currentBid: number;
  highestBidder: string;
  startedAt: number;
  endsAt: number;
  settled: boolean;
  sold?: boolean;
  boughtOut?: boolean;
  claimed: boolean;
  bids: AuctionBid[];
}

export interface MarketAuctionListing {
  id: string;
  seller: string;
  category: MarketCategory;
  title: string;
  subtitle: string;
  icon: string;
  tint?: 'none' | 'jade';
  rarity: RarityId;
  item?: CraftedItem;
  gem?: SpiritGem;
  materialBundle?: { materialId: MaterialId; qty: number };
  potionBundle?: { potionId: Exclude<PotionId, 'stabilizer'>; qty: number };
  shardBundle?: { heroId: string; qty: number };
  startPrice: number;
  currentBid: number;
  buyoutPrice: number;
  highestBidder: string;
  playerBidAmount: number;
  startedAt: number;
  endsAt: number;
  settled: boolean;
  claimed: boolean;
  bids: AuctionBid[];
}

export interface AuctionHistoryItem {
  id: string;
  itemName: string;
  soldPrice: number;
  winner: string;
  direction?: 'sell' | 'buy';
  taxPaid?: number;
  at: number;
}

export interface AuctionState {
  listings: AuctionListing[];
  marketListings?: MarketAuctionListing[];
  marketNextRefreshAt?: number;
  history: AuctionHistoryItem[];
}

export interface BlackMarketOffer {
  id: string;
  label: string;
  desc: string;
  icon: string;
  kind: 'material' | 'stabilizer' | 'reforge' | 'chest' | 'star_seal';
  materialId?: MaterialId;
  qty: number;
  price: number;
  stock: number;
  badge?: string;
}

export interface BlackMarketState {
  nextRestockAt: number;
  offers: BlackMarketOffer[];
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  sect: string;
  score: number;
  power: number;
  title?: string;
  isPlayer?: boolean;
}

export interface WorldFeedItem {
  id: string;
  tag: 'Dunia' | 'Bursa' | 'Lelang' | 'Boss' | 'Bengkel';
  text: string;
  color: string;
  at: number;
}

export interface SaveImportPreview {
  workshopName: string;
  schemaVersion: number;
  day: number;
  gold: number;
  reputation: number;
  itemCount: number;
  highestFloor: number;
  savedAt: number;
  checksumValid: boolean;
}

export type BillingProductKind = 'jade_pack' | 'monthly_card' | 'bundle';

export interface BillingProductDef {
  id: string;
  kind: BillingProductKind;
  title: string;
  subtitle: string;
  priceIdr: number;
  priceLabel: string;
  baseJade: number;
  firstTimeDouble: boolean;
  dailyLimited?: boolean;
  vipPoints: number;
  monthlyDays?: number;
  bonusTickets?: number;
  bonusStarSeals?: number;
  bonusElixirs?: number;
  badge?: string;
  accentColor: string;
}

export interface JadeShopItemDef {
  id: string;
  title: string;
  desc: string;
  costJade: number;
  icon: string;
  tintStarSeal?: boolean;
  dailyLimit?: number;
  kind: 'star_seal' | 'tickets_10' | 'gacha_trio' | 'stabilizers_5' | 'elixirs' | 'bm_reset' | 'hero_shard_choice' | 'skill_books_5';
}

export interface VipTierInfo {
  level: number;
  name: string;
  points: number;
  nextThreshold: number | null;
  forgeSpeedBonusPct: number;
  extraAuctionSlots: number;
  auctionTaxRate: number;
  offlineGoldBonusPct: number;
  perkLabel: string;
}

export interface TopUpRecord {
  id: string;
  productId: string;
  title: string;
  priceIdr: number;
  jadeGained: number;
  vipGained: number;
  at: number;
}

export interface GameState {
  version: number;
  schemaVersion: number;
  savedAt: number;
  workshopName: string;
  activeTitleId: string | null;
  gold: number;
  jadeCurrency: number;
  vipPoints: number;
  monthlyPassDaysLeft: number;
  monthlyPassLastClaimDate: string | null;
  dailyTopUpClaims: {
    dateKey: string;
    purchasedProductIds: string[];
  };
  firstTimeTopUpIds: string[];
  dailyJadeShopClaims: {
    dateKey: string;
    counts: Record<string, number>;
  };
  topUpHistory: TopUpRecord[];
  reputation: number;
  day: number;
  salesToday: number;
  eventId: string;
  materials: Record<MaterialId, number>;
  consumables: Consumables;
  inventory: CraftedItem[];
  mastery: Record<string, number>;
  clearedDungeons: Record<string, number>;
  dungeonClears: Record<string, Partial<Record<DungeonDifficulty, number>>>;
  selectedDungeonDifficulty: DungeonDifficulty;
  lastAbyssSweepDate: string | null;
  claimedAbyssMilestones: number[];
  customers: Customer[];
  heroLoadouts: Record<string, Partial<Record<SlotId, string>>>;
  squads: SquadState[];
  squadPresets?: SquadPreset[];
  expeditions: ActiveExpedition[];
  upgrades: WorkshopUpgrades;
  audio: AudioSettings;
  dailyMissions: {
    resetKey: string;
    missions: DailyMission[];
  };
  goldExchange: GoldExchangeState;
  weeklyQuests: WeeklyQuestsState;
  dailyActivityPoints: number;
  claimedDailyMilestones: number[];
  weeklyActivityPoints: number;
  claimedWeeklyMilestones: number[];
  loginStreak: LoginStreakState;
  forgePass: ForgePassState;
  achievements: AchievementsState;
  abyssTower: AbyssTowerState;
  worldBoss: WorldBossState;
  auction: AuctionState;
  blackMarket: BlackMarketState;
  uiPrefs: {
    showTicker: boolean;
  };
  potions: Record<Exclude<PotionId, 'stabilizer'>, number>;
  activeBuffs: Partial<Record<BuffPotionId, number>>;
  gems: SpiritGem[];
  heroAwakening: Record<string, HeroAwakeningEntry>;
  heroSkillLevels: Record<string, [number, number, number]>;
  skillBooks: number;
  abyssCoins: number;
  bossMedals: number;
  arenaCoins: number;
  transferScrolls: number;
  arena: ArenaState;
  raids: RaidsState;
  sectOrders: SectOrderDef[];
  dailyKioskClaims: Record<string, number>;
  dailyKioskDate: string;
  exchangeShopClaims: Record<string, number>;
  codex: CodexState;
  heroMeridians: Record<string, number>; // 0..30 per hero (6 realms × 5 nodes)
  permanentPills: Record<PermanentPillId, number>;
  heroPillsConsumed: Record<string, Record<PermanentPillId, number>>;
  /** Future v3.7 Hero Costume / Skin hook (heroId -> skinId) */
  equippedSkins?: Record<string, string>;
  /** v3.5.12c Adaptive Modular Passive Slot (Kitab Seni Dalam / Nei Gong, T1-T5) */
  innerArts: InnerArtInstance[];
  innerArtDust: number;
  /** v3.6 Gacha Pavilion, Sect & Seasonal Event Currencies */
  heroSeals: number;
  innerArtScrolls: number;
  relicKeys: number;
  starDust: number;
  artifactCores: number;
  sectCoins: number;
  eventCoins: number;
  starterV36Claimed?: boolean;
  gacha: GachaState;
  sect: SectState;
  seasonalEvent: SeasonalEventState;
  artifacts: ArtifactsState;
  lastBattleReport?: BattleSimReport | null;
  relicChest: RelicChestState;
  inbox: InboxMail[];
  redeemedCodes: string[];
  automation: AutomationSettings;
  raidSession: RaidSessionStats;
  stats: {
    totalForged: number;
    totalSold: number;
    totalExpeditions: number;
    highestEnhance: number;
    totalBossDamage: number;
    auctionsWon: number;
  };
  lastSavedAt: number;
}

export interface HeroComputedStats {
  damagePath?: DamagePath;
  atk: number;
  pAtk: number;
  mAtk: number;
  def: number;
  pDef: number;
  mDef: number;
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
  acc: number;
  eva: number;
  spd: number;
  bossDmg: number;
  lifesteal: number;
  skillDmgPct: number;
  healingPowerPct: number;
  healingReceivedPct: number;
  hpRegenPct: number;
  effectAccPct: number;
  qiGainPct: number;
  blockPct: number;
  finalDmgPct: number;
  expeditionSpeedPct: number;
  rareDropPct: number;
  cp: number;
  cappedFlags?: StatCapFlags;
  progressionTips?: {
    codex: string;
    meridian: string;
    pills: string;
    artifact: string;
  };
  activeGemFormations?: {
    id: GemFormationId;
    name: string;
    count: number;
    color: string;
    effectLabel: string;
  }[];
  gemFormationCombat?: GemFormationCombatBonus;
  innerArtPassive?: HeroInnerArtPassive | null;
  activeSets: {
    setId: SetId;
    name: string;
    count: number;
    color: string;
    unlockedBonuses: SetBonusDef[];
  }[];
}

export type AutoReforgeMinGrade = 'A' | 'S' | 'SS' | 'SSS';

export interface AutoReforgeTargetConfig {
  targetKeys: SubStat['key'][];
  minGrade: AutoReforgeMinGrade;
  minMatchCount: number;
  maxRolls: number;
  /** When true, each matched unlocked line auto-locks and rolling continues until all slots match (e.g. 4/4)! */
  autoLockMatched?: boolean;
}

export type AutoReforgeStopReason =
  | 'target_matched'
  | 'all_slots_completed'
  | 'max_rolls_reached'
  | 'insufficient_resources'
  | 'stopped_by_user';

export interface AutoReforgeSummary {
  matched: boolean;
  stopReason: AutoReforgeStopReason;
  rollsUsed: number;
  totalEssence: number;
  totalEnhanceStones: number;
  totalGold: number;
  matchedLineIndices: number[];
  finalSubStats: SubStat[];
  lockedCount?: number;
  lineCount?: number;
  newlyLockedIndices?: number[];
}

export interface RoleRecommendationEntry {
  roleId: HeroRoleId;
  roleName: string;
  color: string;
  score: number;
  heroNames: string[];
}

export interface EquipmentRecommendation {
  isExclusiveWeapon: boolean;
  isUniversalEquipment?: boolean;
  buildDirectionLabel?: string;
  primaryRoleId: HeroRoleId;
  primaryRoleName: string;
  primaryRoleColor: string;
  roles: RoleRecommendationEntry[];
  heroNames: string[];
  shortLabel: string;
  detailLabel: string;
  recommendedSubStats: SubStat['key'][];
}

export interface GemRecommendation {
  kind: GemKind;
  roleIds: HeroRoleId[];
  roleNames: string[];
  heroNames: string[];
  shortLabel: string;
  detailLabel: string;
}

// ============================================================================
// v3.6a PAVILIUN GACHA TYPES
// ============================================================================

export type GachaBannerId = 'hero' | 'inner_art' | 'relic';
export type GachaTicketKey = 'heroSeals' | 'innerArtScrolls' | 'relicKeys';
export type GachaPullGrade = 'common' | 'sr' | 'ssr';
export type GachaPullCount = 1 | 10 | 50 | 100;

export interface GachaBannerDef {
  id: GachaBannerId;
  name: string;
  shortName: string;
  subtitle: string;
  accentColor: string;
  coverIcon: string;
  ticketKey: GachaTicketKey;
  ticketName: string;
  ticketIcon: string;
  jadeCostPerPull: number;
  softPityAt: number;
  hardPityAt: number;
  baseSsrRatePct: number;
  softPityStepPct: number;
  baseSrRatePct: number;
  wishlistMax: number;
  wishlistRateUpPct: number;
  pityLabel: string;
  guarantee10Label: string;
  dupConversionLabel: string;
}

export interface GachaBannerProgress {
  pity: number;
  totalPulls: number;
  wishlist: string[];
  focusGemKind?: GemKind | 'all';
}

export interface GachaPullItemResult {
  id: string;
  bannerId: GachaBannerId;
  grade: GachaPullGrade;
  badgeLabel: string;
  isWishlistHit?: boolean;
  isPityHit?: boolean;
  isNewHero?: boolean;
  kind: 'hero' | 'hero_shard' | 'inner_art' | 'gem' | 'artifact_core' | 'skill_book';
  refId: string;
  name: string;
  subLabel: string;
  icon: string;
  qty: number;
  tier?: number;
  starDustGained: number;
  convertedShards?: number;
}

export interface GachaHistoryEntry {
  id: string;
  bannerId: GachaBannerId;
  at: number;
  grade: GachaPullGrade;
  badgeLabel: string;
  name: string;
  subLabel: string;
  isWishlistHit?: boolean;
  isPityHit?: boolean;
}

export interface GachaState {
  skipAnimation: boolean;
  banners: Record<GachaBannerId, GachaBannerProgress>;
  history: GachaHistoryEntry[];
}

export interface GachaBatchResult {
  bannerId: GachaBannerId;
  count: GachaPullCount;
  ticketsSpent: number;
  jadeSpent: number;
  totalStarDust: number;
  pityAfter: number;
  results: GachaPullItemResult[];
}

export type StarDustShopKind =
  | 'hero_shard_15'
  | 'inner_art_t4'
  | 'inner_art_t5'
  | 'gem_t5'
  | 'artifact_core_5'
  | 'hero_seal_1'
  | 'inner_art_scroll_1'
  | 'relic_key_1';

export interface StarDustShopItemDef {
  id: string;
  label: string;
  desc: string;
  icon: string;
  costStarDust: number;
  kind: StarDustShopKind;
  qty: number;
  badge?: string;
  choiceType?: 'hero' | 'inner_art' | 'gem';
}

// ============================================================================
// v3.6b SISTEM SEKTE / KLAN MURIM (OFFLINE-FIRST, SIAP ONLINE v4.0)
// ============================================================================

export type SectEmblemId = 'dragon' | 'lotus' | 'eclipse' | 'sword' | 'phoenix' | 'shield';
export type SectTechKey = 'atk' | 'def' | 'hp' | 'loot';

export interface SectEmblemDef {
  id: SectEmblemId;
  name: string;
  color: string;
  icon: string;
}

export interface PresetSectDef {
  id: string;
  name: string;
  emblem: SectEmblemId;
  factionId: HeroFactionId;
  level: number;
  motto: string;
  memberCount: number;
}

export interface SectTechDef {
  key: SectTechKey;
  name: string;
  desc: string;
  maxLevel: number;
  perLevelPct: number;
  maxBonusPct: number;
  baseCostCoins: number;
  stepCostCoins: number;
  color: string;
}

export interface SectMemberEntry {
  id: string;
  name: string;
  roleTitle: 'Ketua Sekte' | 'Tetua' | 'Murid Inti' | 'Pendekar';
  isPlayer?: boolean;
  cp: number;
  dailyActivity: number;
  dailyBossDamage: number;
  avatarHeroId: string;
}

export interface SectBossMilestoneDef {
  id: string;
  pctThreshold: number;
  label: string;
  sectCoins: number;
  jade: number;
  heroSeals?: number;
  innerArtScrolls?: number;
  relicKeys?: number;
  innerArtDust?: number;
}

export interface SectShopItemDef {
  id: string;
  label: string;
  desc: string;
  icon: string;
  costSectCoins: number;
  weeklyLimit: number;
  kind:
    | 'hero_seal'
    | 'inner_art_scroll'
    | 'relic_key'
    | 'hero_shard_10'
    | 'inner_art_t4'
    | 'gem_t4'
    | 'star_seal';
  qty: number;
  badge?: string;
  choiceType?: 'hero' | 'inner_art' | 'gem';
}

export interface SectBossState {
  dateKey: string;
  bossName: string;
  bossEnemyId: string;
  maxHp: number;
  playerDamage: number;
  npcDamage: number;
  attemptsUsed: number;
  maxAttempts: number;
  claimedMilestones: string[];
  lastReport?: BattleSimReport | null;
}

export interface SectState {
  joined: boolean;
  sectId: string | null;
  name: string;
  emblem: SectEmblemId;
  factionId: HeroFactionId;
  level: number;
  xp: number;
  dailyDonateKey: string;
  dailyDonateGoldCount: number;
  dailyDonateEssenceCount: number;
  tech: Record<SectTechKey, number>;
  members: SectMemberEntry[];
  boss: SectBossState;
  weeklyShopKey: string;
  weeklyShopClaims: Record<string, number>;
}

// ============================================================================
// v3.6b EVENT MUSIMAN ROTASI (DATA-DRIVEN)
// ============================================================================

export type SeasonalEventThemeId = 'lantern_dragon' | 'jade_tournament' | 'crimson_eclipse';

export interface SeasonalEventMissionDef {
  id: string;
  title: string;
  eventType: QuestEventType;
  target: number;
  rewardEventCoins: number;
  rewardJade: number;
}

export interface SeasonalEventStageDef {
  id: string;
  stageNum: number;
  title: string;
  subtitle: string;
  tacticalHint: string;
  recommendedCp: number;
  bossEnemyId: string;
  attackType: EnemyAttackType;
  pDefBias: number;
  mDefBias: number;
  shieldPct: number;
  minionWaveCount: number;
  minionBehaviors: EnemyCombatBehavior[];
  bossBehavior: EnemyCombatBehavior;
  hpMult: number;
  atkMult: number;
  firstClearEventCoins: number;
  firstClearJade: number;
  repeatEventCoins: number;
}

export interface SeasonalEventShopItemDef {
  id: string;
  label: string;
  desc: string;
  icon: string;
  costEventCoins: number;
  stockLimit: number;
  kind:
    | 'hero_seal'
    | 'inner_art_scroll'
    | 'relic_key'
    | 'inner_art_t4'
    | 'inner_art_t5'
    | 'gem_t5'
    | 'reforge_5'
    | 'inner_art_dust_80';
  qty: number;
  badge?: string;
  choiceType?: 'inner_art' | 'gem';
}

export interface SeasonalEventThemeDef {
  id: SeasonalEventThemeId;
  name: string;
  subtitle: string;
  mechanicFocus: string;
  accentColor: string;
  bannerIcon: string;
  missions: SeasonalEventMissionDef[];
  stages: SeasonalEventStageDef[];
  shop: SeasonalEventShopItemDef[];
}

export interface SeasonalEventState {
  cycleKey: string;
  themeId: SeasonalEventThemeId;
  missionProgress: Record<string, number>;
  claimedMissionIds: string[];
  clearedStageIds: string[];
  dailyStageRunsKey: string;
  dailyStageRunsUsed: number;
  shopClaims: Record<string, number>;
  lastReport?: BattleSimReport | null;
}
