export type SlotId = 'weapon' | 'helm' | 'armor' | 'boots' | 'ring' | 'amulet';

export type SetId = 'ironwolf' | 'jadesovereign' | 'crimsonasura';

export type RarityId = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type MaterialId =
  | 'iron_ore'
  | 'jade_crystal'
  | 'demon_core'
  | 'enhance_stone'
  | 'blueprint_scroll'
  | 'phoenix_ingot';

export type TabId = 'forge' | 'shop' | 'inventory' | 'expedition';

export type WorkshopKey = 'furnace' | 'anvil' | 'rack' | 'apprentice';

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
}

export interface SetBonusDef {
  pieces: 2 | 4 | 6;
  label: string;
  atkPct?: number;
  defPct?: number;
  hpFlat?: number;
  critPct?: number;
  spdPct?: number;
  bossDmgPct?: number;
  lifestealPct?: number;
  expeditionSpeedPct?: number;
  rareDropPct?: number;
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

export interface Stats {
  atk?: number;
  def?: number;
  hp?: number;
  crit?: number;
  spd?: number;
  bossDmg?: number;
  lifesteal?: number;
}

export interface BlueprintDef {
  id: string;
  name: string;
  setId: SetId;
  slot: SlotId;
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
  key: 'atk' | 'def' | 'hp' | 'crit' | 'spd' | 'bossDmg' | 'lifesteal';
  label: string;
  value: number;
  suffix: string;
}

export interface CraftedItem {
  id: string;
  blueprintId: string;
  name: string;
  setId: SetId;
  slot: SlotId;
  tier: number;
  icon: string;
  tint: 'none' | 'jade';
  rarity: RarityId;
  enhanceLevel: number;
  enhancePity: number;
  qualityScore: number;
  baseStats: Stats;
  subStats: SubStat[];
  baseValue: number;
  locked: boolean;
  equippedBy: string | null;
  createdAt: number;
}

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  portrait: string;
  role: string;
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
  waves: string[];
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
  heroIds: string[];
  teamCp: number;
  winChance: number;
  startedAt: number;
  durationMs: number;
  completed: boolean;
  won?: boolean;
  rewardGold?: number;
  rewardMaterials?: Partial<Record<MaterialId, number>>;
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

export interface GameState {
  version: number;
  gold: number;
  reputation: number;
  day: number;
  salesToday: number;
  eventId: string;
  materials: Record<MaterialId, number>;
  inventory: CraftedItem[];
  mastery: Record<string, number>;
  customers: Customer[];
  heroLoadouts: Record<string, Partial<Record<SlotId, string>>>;
  expeditions: ActiveExpedition[];
  upgrades: WorkshopUpgrades;
  audio: AudioSettings;
  stats: {
    totalForged: number;
    totalSold: number;
    totalExpeditions: number;
    highestEnhance: number;
  };
  lastSavedAt: number;
}

export interface HeroComputedStats {
  atk: number;
  def: number;
  hp: number;
  crit: number;
  spd: number;
  bossDmg: number;
  lifesteal: number;
  expeditionSpeedPct: number;
  rareDropPct: number;
  cp: number;
  activeSets: {
    setId: SetId;
    name: string;
    count: number;
    color: string;
    unlockedBonuses: SetBonusDef[];
  }[];
}
