import type {
  CraftedItem,
  EquipmentRecommendation,
  ForgeSubTab,
  GemKind,
  GemRecommendation,
  HeroDef,
  HeroRoleId,
  PrimaryAttrKey,
  RoleRecommendationEntry,
  SlotId,
  SubStat,
  TabId,
  WeaponClass,
} from '../types';
import { HEROES, ROLE_MAP, getSubStatKeysForItem } from './constants';
import { getItemPowerScoreForRole } from './enhance';
import { WEAPON_CLASS_META, getItemWeaponClass } from './roleStats';

export type StatGuideTab = 'primary' | 'combat' | 'builds';

export interface StatSourceLink {
  label: string;
  detail: string;
  navTab?: TabId;
  forgeSubTab?: ForgeSubTab;
}

export interface PrimaryAttrGuide {
  key: PrimaryAttrKey;
  code: string;
  name: string;
  color: string;
  mainRoles: HeroRoleId[];
  mainRolesLabel: string;
  effects: string[];
  weaponTip: string;
  gemTip: string;
  sources: StatSourceLink[];
}

export interface CombatStatGuide {
  key: string;
  name: string;
  color: string;
  category: 'core' | 'offense' | 'defense' | 'tactical';
  formula: string;
  enemyCounter: string;
  effectiveCapLabel: string;
  overstackBenefit: string;
  priorityRoles: HeroRoleId[];
  sources: StatSourceLink[];
}

export interface RoleBuildGuide {
  roleId: HeroRoleId;
  title: string;
  color: string;
  primaryAttr: PrimaryAttrKey;
  weaponClass: WeaponClass;
  weaponName: string;
  recommendedSubStats: string[];
  recommendedGems: string[];
  coreStatsFocus: string;
  formationTip: string;
}

export const PRIMARY_ATTR_GUIDES: PrimaryAttrGuide[] = [
  {
    key: 'vit',
    code: 'VIT',
    name: 'Daya Tahan',
    color: '#38bdf8',
    mainRoles: ['tank', 'fighter'],
    mainRolesLabel: 'Utama: Pelindung · Sekunder: Pejuang',
    effects: [
      'Meningkatkan HP Maksimum & DEF secara signifikan (paling efisien pada Pelindung).',
      'Menambah peluang Blokir% dan memperkuat kapasitas Perisai Tim milik Pelindung.',
      'Pada Role non-Pelindung, konversi Blokir diredam agar identitas Tank tetap murni.',
    ],
    weaponTip: 'Perisai & Pedang Berat (khusus Pelindung — pool Gacha terarah)',
    gemTip: 'Batu Jade (VIT% + HP% + DEF% + Blokir% + Pemulihan Diterima%)',
    sources: [
      { label: 'Tempa Perisai & Armor', detail: 'Stat induk VIT & DEF dasar pada Perisai & Zirah', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Incar hingga 2× VIT% / DEF% / Pemulihan Diterima pada Perisai, Armor & Cincin', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Socket Batu Jade', detail: 'Batu Jade T1–T5 memberi lonjakan VIT%, HP%, DEF%, Blokir% & HealRecv%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'str',
    code: 'STR',
    name: 'Tenaga',
    color: '#fb923c',
    mainRoles: ['fighter', 'tank'],
    mainRolesLabel: 'Utama: Pejuang · Sekunder: Pelindung',
    effects: [
      'Meningkatkan ATK Fisik dan memberi tambahan HP untuk duel jarak dekat.',
      'Skala paling efisien pada Pejuang (Tombak Naga) yang menyeimbangkan damage & sustain.',
    ],
    weaponTip: 'Tombak Naga (khusus Pejuang)',
    gemTip: 'Batu Ruby (STR% + ATK% + CRIT%)',
    sources: [
      { label: 'Tempa Tombak Naga', detail: 'Senjata eksklusif Pejuang dengan STR & HP tinggi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (STR%)', detail: 'Roll STR% & ATK% di Stasiun Socket & Gacha Stat', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Socket Batu Ruby', detail: 'Batu Ruby mendorong STR%, ATK% & CRIT%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'agi',
    code: 'AGI',
    name: 'Kelincahan',
    color: '#c084fc',
    mainRoles: ['assassin'],
    mainRolesLabel: 'Utama: Pembunuh',
    effects: [
      'Meningkatkan ATK Kelincahan, CRIT%, SPD, dan Hindaran% (paling efisien pada Pembunuh).',
      'Pada Pelindung (Tank), bobot konversi AGI sengaja sangat kecil agar Tank tidak berubah jadi Evasion-Tank.',
    ],
    weaponTip: 'Belati Kembar (khusus Pembunuh)',
    gemTip: 'Batu Onyx (AGI% + SPD + Penetrasi% + Akurasi%)',
    sources: [
      { label: 'Tempa Belati Kembar', detail: 'Senjata eksklusif Pembunuh dengan AGI, CRIT & SPD tinggi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (AGI%)', detail: 'Incar AGI%, CRIT%, Crit DMG% & Penetrasi%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Socket Batu Onyx', detail: 'Batu Onyx memacu AGI%, SPD, Penetrasi & Akurasi', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'int',
    code: 'INT',
    name: 'Daya Qi',
    color: '#fb7185',
    mainRoles: ['breaker', 'controller'],
    mainRolesLabel: 'Utama: Penghancur & Pengendali',
    effects: [
      'Meningkatkan ATK Qi dan mendorong Skill DMG% (tertinggi pada Penghancur).',
      'Meningkatkan Akurasi Efek% (tertinggi pada Pengendali) untuk memperpanjang Stun/Bind & Retak Zirah.',
      'Sinergi kuat dengan 5 Reaksi Aliran Qi (Penghancur mendapat pengali reaksi ×1,25).',
    ],
    weaponTip: 'Tongkat Qi (Penghancur) · Suling Segel (Pengendali)',
    gemTip: 'Batu Sapphire (INT% + SPI% + Skill DMG% + Isi Qi%)',
    sources: [
      { label: 'Tempa Tongkat Qi / Suling', detail: 'Senjata eksklusif INT tinggi untuk Penghancur & Pengendali', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (INT%)', detail: 'Incar INT%, Skill DMG%, Akurasi Efek% & Isi Qi%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Socket Batu Sapphire', detail: 'Batu Sapphire mengangkat INT%, Skill DMG% & Isi Qi%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'spi',
    code: 'SPI',
    name: 'Daya Roh',
    color: '#34d399',
    mainRoles: ['support'],
    mainRolesLabel: 'Utama: Tabib & Penopang',
    effects: [
      'Meningkatkan Healing Power%, kapasitas Overheal → Perisai (hingga 35% Max HP sekutu), dan Isi Qi%.',
      'Ikut menambah HP dasar agar Tabib tetap aman dari AoE Boss jangka panjang.',
    ],
    weaponTip: 'Kipas Giok (khusus Tabib)',
    gemTip: 'Batu Sapphire (SPI% + Healing+% + Isi Qi%) + Batu Jade (VIT% + HP%)',
    sources: [
      { label: 'Tempa Kipas Giok', detail: 'Senjata eksklusif Tabib dengan SPI, Healing+ & Isi Qi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (SPI%)', detail: 'Incar SPI%, Healing+%, Isi Qi% & Reduksi DMG%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Socket Sapphire & Jade', detail: 'Kombinasi Sapphire (Heal/Qi) & Jade (VIT/HP/DEF)', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
];

export const COMBAT_STAT_GUIDES: CombatStatGuide[] = [
  {
    key: 'atk',
    name: 'ATK (Serangan)',
    color: '#fb923c',
    category: 'core',
    formula: 'Dasar damage untuk S1–S3 DPS, dikali Koefisien Role (Pembunuh 1,30× · Penghancur 1,25× · Pejuang 0,95×).',
    enemyCounter: 'DEF & Zirah Musuh',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Setiap poin ATK langsung mengangkat seluruh multiplier skill & Reaksi Qi.',
    priorityRoles: ['assassin', 'breaker', 'fighter', 'controller'],
    sources: [
      { label: 'Penguatan +1 s/d +90', detail: 'Upgrade senjata & cincin untuk lonjakan ATK terbesar', navTab: 'forge', forgeSubTab: 'enhance' },
      { label: 'Altar Ascension ★1–★5', detail: 'Bintang equipment melipatgandakan ATK dasar & cap +90', navTab: 'forge', forgeSubTab: 'ascension' },
      { label: 'Batu Ruby & Gacha ATK%', detail: 'Socket Ruby + roll ATK%/STR%/AGI%/INT%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'def',
    name: 'DEF (Pertahanan)',
    color: '#38bdf8',
    category: 'core',
    formula: 'Mitigasi standar RPG: DEF / (DEF + SkalaMusuh). Pelindung juga mengonversi DEF ke damage S1–S3.',
    enemyCounter: 'Penetrasi Zirah Musuh',
    effectiveCapLabel: 'Diminishing alami (maks ~82% mitigasi)',
    overstackBenefit: 'Menahan serangan Boss Fase Murka & mempertebal ketahanan garis depan.',
    priorityRoles: ['tank', 'fighter', 'support'],
    sources: [
      { label: 'Tempa Zirah, Helm & Perisai', detail: 'Slot utama penyumbang DEF & VIT', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Penguatan & Ascension', detail: 'Naikkan Armor & Perisai ke +45/+90 ★5', navTab: 'forge', forgeSubTab: 'enhance' },
      { label: 'Socket Batu Jade', detail: 'Memberi bonus DEF%, VIT%, HP% & Blokir%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'hp',
    name: 'HP (Nyawa)',
    color: '#34d399',
    category: 'core',
    formula: 'Kapasitas bertahan dari serangan AoE Boss & menentukan batas maksimum Perisai Overheal Tabib (35% Max HP).',
    enemyCounter: 'Damage AoE & Fase Murka Boss',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Makin besar HP, makin tebal Perisai Tim Pelindung & Overheal Tabib.',
    priorityRoles: ['tank', 'fighter', 'support'],
    sources: [
      { label: 'Armor, Sepatu & Batu Jade', detail: 'Sumber HP datar + HP% + VIT%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Pil Abadi & Meridian', detail: 'Pil Naga Darah & Kultivasi Meridian menambah HP permanen', navTab: 'heroes' },
    ],
  },
  {
    key: 'spd',
    name: 'SPD (Kecepatan)',
    color: '#2dd4bf',
    category: 'core',
    formula: 'Mempercepat interval giliran aksi (2,0d hingga tercepat 1,0d) sehingga lebih sering mengisi Qi & memicu S2/Ultimate.',
    enemyCounter: 'Stun / Bind Lawan',
    effectiveCapLabel: 'Interval aksi tercepat 1,0 detik',
    overstackBenefit: 'Sangat krusial untuk Pengendali (Stun cepat) & Pembunuh.',
    priorityRoles: ['controller', 'assassin', 'support'],
    sources: [
      { label: 'Sepatu & Batu Onyx', detail: 'Sepatu memberi SPD datar; Onyx memberi SPD + AGI%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Set Void Phantom (2pc)', detail: 'Bonus +22% SPD untuk rotasi cepat', navTab: 'forge', forgeSubTab: 'craft' },
    ],
  },
  {
    key: 'crit',
    name: 'CRIT (Peluang Kritis)',
    color: '#fbbf24',
    category: 'offense',
    formula: 'CRIT Efektif = clamp(CRIT Mentah − Anti-Crit Musuh, 0%, 100%).',
    enemyCounter: 'Anti-Crit Musuh (T5: 45%, Abyss/Boss: s/d 55%+)',
    effectiveCapLabel: 'Efektif Maks 100% di battle',
    overstackBenefit: 'Menumpuk CRIT 130–155% tetap berguna penuh untuk menembus Anti-Crit Boss! Khusus Pembunuh, sisa CRIT > 100% setelah Anti-Crit dikonversi 0,5× jadi bonus Crit DMG (maks +50%).',
    priorityRoles: ['assassin', 'breaker', 'fighter'],
    sources: [
      { label: 'Batu Ruby & Cincin', detail: 'Ruby memberi CRIT% + ATK%; Cincin kaya CRIT', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Gacha Sub-Stat (CRIT%)', detail: 'Incar CRIT% pada Senjata, Cincin & Jimat', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'critDmg',
    name: 'Crit DMG (Kerusakan Kritis)',
    color: '#f97316',
    category: 'offense',
    formula: 'Pengali damage saat serangan Kritis terjadi (dasar 150%).',
    enemyCounter: 'Anti-Crit Musuh (mengurangi frekuensi crit)',
    effectiveCapLabel: 'Tanpa Cap Mati (sehat 220%–450%+)',
    overstackBenefit: 'Tidak ada batas keras di pertempuran — tiap persen Crit DMG terus menambah ledakan damage saat CRIT aktif.',
    priorityRoles: ['assassin', 'breaker', 'fighter'],
    sources: [
      { label: 'Belati Kembar & Set Void 6pc', detail: 'Sumber Crit DMG besar untuk Pembunuh', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat & Pil Pedang', detail: 'Roll Crit DMG% (T5 SSS hingga +28%) & Pil Pedang Dewa', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'armorPen',
    name: 'Penetrasi Zirah',
    color: '#fb7185',
    category: 'offense',
    formula: 'Mengurangi Zirah (Reduksi DMG) musuh secara langsung; kelebihan di atas Zirah musuh memicu bonus Retak Zirah.',
    enemyCounter: 'Zirah / Reduksi DMG Musuh (T5: 35%, Abyss: 45%)',
    effectiveCapLabel: 'Efektif Maks 85% di battle',
    overstackBenefit: 'Tetap tembus Zirah tebal Boss + memicu bonus Shatter saat menembus 0% Zirah.',
    priorityRoles: ['assassin', 'breaker', 'fighter'],
    sources: [
      { label: 'Batu Onyx & Gacha Sub-Stat', detail: 'Onyx T2–T5 & roll Penetrasi pada Senjata/Cincin', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Set Celestial Dragon 6pc', detail: 'Bonus +14% Penetrasi & Boss DMG', navTab: 'forge', forgeSubTab: 'craft' },
    ],
  },
  {
    key: 'bossDmg',
    name: 'Boss DMG',
    color: '#f59e0b',
    category: 'offense',
    formula: 'Bonus pengali damage khusus saat menghadapi Boss Dungeon, Boss Menara Abyss, Raid, dan World Boss Tian Mo.',
    enemyCounter: 'Tidak berlaku pada kroco biasa',
    effectiveCapLabel: 'Tanpa Cap Mati (sehat 40%–180%)',
    overstackBenefit: 'Sangat efektif untuk mengejar rekor 60 detik World Boss & Raid Mingguan.',
    priorityRoles: ['breaker', 'assassin', 'fighter'],
    sources: [
      { label: 'Set Crimson Asura & Celestial Dragon', detail: 'Bonus Set 2pc/4pc/6pc fokus Boss DMG', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (Boss DMG%)', detail: 'Roll Boss DMG% pada Senjata, Cincin & Jimat', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'dmgRed',
    name: 'Reduksi DMG',
    color: '#60a5fa',
    category: 'defense',
    formula: 'Reduksi Efektif = clamp(Reduksi Mentah − Penetrasi Musuh, 0%, 75%).',
    enemyCounter: 'Penetrasi Musuh (T5: 30%, Abyss/Boss: s/d 40%+)',
    effectiveCapLabel: 'Efektif Maks 75% di battle',
    overstackBenefit: 'Menumpuk Reduksi hingga 95%–115% pada Pelindung tetap bernilai penuh untuk menahan Boss dengan Penetrasi 30–40%!',
    priorityRoles: ['tank', 'support', 'fighter'],
    sources: [
      { label: 'Perisai & Zirah + Gacha', detail: 'Perisai T1–T5 & sub-stat Reduksi pada Armor/Helm/Jimat', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Formasi Benteng Besi & Pil Giok', detail: 'Formasi 2 Depan + Penopang memberi +20% Reduksi DMG', navTab: 'expedition' },
    ],
  },
  {
    key: 'blockPct',
    name: 'Blokir (Block%)',
    color: '#38bdf8',
    category: 'defense',
    formula: 'Blokir Efektif = clamp(Blokir Mentah − 0,7×Penetrasi Musuh, 0%, 65%). Saat aktif, memotong 35% damage masuk.',
    enemyCounter: 'Penetrasi Musuh (mengikis peluang Blokir)',
    effectiveCapLabel: 'Efektif Maks 65% di battle',
    overstackBenefit: 'Makin tinggi Blokir mentah & VIT, makin konsisten Pelindung menahan serangan kritikal Boss.',
    priorityRoles: ['tank'],
    sources: [
      { label: 'Perisai & Pedang Berat', detail: 'Stat bawaan eksklusif senjata Pelindung + konversi VIT', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Jade & Gacha Blokir%', detail: 'Jade T3–T5 & sub-stat Blokir% pada Armor/Helm/Perisai', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'eva',
    name: 'Hindaran (Evasion%)',
    color: '#a78bfa',
    category: 'defense',
    formula: 'Hindaran Efektif = clamp(Hindaran Mentah − Akurasi Musuh, 0%, 60%).',
    enemyCounter: 'Akurasi Musuh (T5: 24%, Abyss/Boss: s/d 30%+)',
    effectiveCapLabel: 'Efektif Maks 60% di battle',
    overstackBenefit: 'Pembunuh dengan AGI tinggi menumpuk 70%–85% Hindaran mentah agar tetap lincah melawan Boss akurat.',
    priorityRoles: ['assassin', 'controller'],
    sources: [
      { label: 'Belati Kembar & Sepatu', detail: 'AGI tinggi pada Pembunuh mengonversi ke Hindaran%', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (Hindaran%)', detail: 'Tersedia pada Sepatu & Jimat', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'lifesteal',
    name: 'Lifesteal (Hisap Darah)',
    color: '#f43f5e',
    category: 'defense',
    formula: 'Lifesteal Efektif = clamp(Lifesteal Mentah − Anti-Heal Musuh, 0%, 25%).',
    enemyCounter: 'Anti-Heal Musuh (T5: 22%, Abyss: 30%)',
    effectiveCapLabel: 'Efektif Maks 25% di battle',
    overstackBenefit: 'Stat langka khusus Pejuang (Tombak Naga) + Onyx T5 + sub-stat; menumpuk di atas 25% menembus Anti-Heal Boss.',
    priorityRoles: ['fighter'],
    sources: [
      { label: 'Tombak Naga & Batu Onyx T5', detail: 'Identitas sustain utama Pejuang garis depan', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Pusaka Cawan Asura', detail: 'Memangkas Anti-Heal musuh & memulihkan regu', navTab: 'heroes' },
    ],
  },
  {
    key: 'healingReceivedPct',
    name: 'Pemulihan Diterima (HealRecv%)',
    color: '#34d399',
    category: 'defense',
    formula: 'Pengali Heal Masuk = max(15%, 100% + Healing Power Tabib + Pemulihan Diterima − Anti-Heal Musuh).',
    enemyCounter: 'Anti-Heal Musuh (langsung dilawan 1:1 oleh Pemulihan Diterima!)',
    effectiveCapLabel: 'Tanpa Cap Mati (sangat kuat pada Tank & Tabib)',
    overstackBenefit: 'Memperkuat seluruh Heal & Perisai Overheal dari Tabib serta Pusaka Cawan Asura tanpa bergantung pada Lifesteal.',
    priorityRoles: ['tank', 'support', 'fighter'],
    sources: [
      { label: 'Batu Jade T3–T5', detail: 'Jade T3–T5 memberi +3%/+5%/+8% Pemulihan Diterima (skala ★5)', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Roll Pemulihan Diterima (T5 SSS +10–18%) di Perisai, Armor, Helm, Cincin & Jimat', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'hpRegenPct',
    name: 'Regen HP/detik (HP Regen%)',
    color: '#4ade80',
    category: 'defense',
    formula: 'Tiap 1,0 detik memulihkan Max HP × clamp(Regen HP − 0,04 × Anti-Heal Musuh, 0%, 6%).',
    enemyCounter: 'Anti-Heal Musuh (mengurangi laju regen tipis)',
    effectiveCapLabel: 'Efektif Maks 6%/detik di battle',
    overstackBenefit: 'Sustain pasif sejati bagi Pelindung & Pejuang yang tidak bergantung pada besaran damage — terus pulih meski terkena Stun!',
    priorityRoles: ['tank', 'fighter'],
    sources: [
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Roll Regen HP/d (T5 SSS +1,5–3,0%/d) pada Perisai, Tombak, Armor, Helm, Cincin & Jimat', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'acc',
    name: 'Akurasi (ACC%)',
    color: '#34d399',
    category: 'tactical',
    formula: 'Peluang Kena = clamp(Akurasi − Hindaran Musuh, 30%, 100%). Serangan meleset turun menjadi 45% damage.',
    enemyCounter: 'Hindaran Musuh (T5: 22%, Abyss: 28%)',
    effectiveCapLabel: 'Peluang kena efektif maks 100%',
    overstackBenefit: 'Akurasi 125%–140% menjamin serangan tidak pernah meleset di Abyss lantai tinggi & Arena.',
    priorityRoles: ['assassin', 'controller', 'breaker'],
    sources: [
      { label: 'Batu Onyx & Gacha Akurasi%', detail: 'Onyx memberi Akurasi% + Penetrasi%', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'skillDmgPct',
    name: 'Skill DMG%',
    color: '#fb7185',
    category: 'tactical',
    formula: 'Memperkuat multiplier jurus Aktif (S2) dan Pamungkas/Ultimate (S3) secara langsung.',
    enemyCounter: 'Zirah & DEF Musuh',
    effectiveCapLabel: 'Tanpa Cap Mati (sehat 60%–200%)',
    overstackBenefit: 'Sumber ledakan utama Penghancur bersama Reaksi Aliran Qi.',
    priorityRoles: ['breaker', 'controller'],
    sources: [
      { label: 'Tongkat Qi & Batu Sapphire', detail: 'INT tinggi + Sapphire mengangkat Skill DMG%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Set Celestial Dragon 2pc & Asura 6pc', detail: 'Bonus Skill DMG% langsung', navTab: 'forge', forgeSubTab: 'craft' },
    ],
  },
  {
    key: 'healingPowerPct',
    name: 'Healing Power%',
    color: '#4ade80',
    category: 'tactical',
    formula: 'Mengalikan seluruh pemulihan HP & kapasitas Perisai Overheal milik Tabib.',
    enemyCounter: 'Anti-Heal Musuh',
    effectiveCapLabel: 'Tanpa Cap Mati (sehat 80%–240%)',
    overstackBenefit: 'Memastikan Overheal Tabib rutin membentuk Perisai 35% Max HP untuk seluruh regu.',
    priorityRoles: ['support'],
    sources: [
      { label: 'Kipas Giok & Batu Sapphire', detail: 'SPI tinggi + Sapphire mendorong Healing Power%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Set Jade Sovereign 6pc', detail: 'Bonus +20% Healing Power', navTab: 'forge', forgeSubTab: 'craft' },
    ],
  },
  {
    key: 'effectAccPct',
    name: 'Akurasi Efek%',
    color: '#2dd4bf',
    category: 'tactical',
    formula: 'Memperpanjang durasi Stun/Bind (+0,5d di ≥30%, +1,0d di ≥65%) & Retak Zirah (+2d di ≥35%).',
    enemyCounter: 'Ketahanan Kontrol Boss',
    effectiveCapLabel: 'Breakpoint utama di 35% & 65%+',
    overstackBenefit: 'Kunci bagi Pengendali untuk mengunci Boss dan membuka Burst Window +20% Final DMG.',
    priorityRoles: ['controller', 'breaker'],
    sources: [
      { label: 'Suling Segel & Gacha Stat', detail: 'INT Pengendali + roll Akurasi Efek% pada Senjata/Jimat', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Set Void Phantom 6pc', detail: 'Bonus +22% Akurasi Efek', navTab: 'forge', forgeSubTab: 'craft' },
    ],
  },
  {
    key: 'qiGainPct',
    name: 'Isi Qi%',
    color: '#c084fc',
    category: 'tactical',
    formula: 'Mempercepat pengisian Bar Qi (0 → 100) tiap giliran agar Ultimate (S3) lebih cepat & sering aktif.',
    enemyCounter: 'Tidak ada counter langsung',
    effectiveCapLabel: 'Tanpa Cap Mati (sehat 20%–90%)',
    overstackBenefit: 'Sangat vital untuk Tabib (Heal Ultimate), Penghancur & Pengendali.',
    priorityRoles: ['support', 'breaker', 'controller'],
    sources: [
      { label: 'Batu Sapphire & Gacha Isi Qi%', detail: 'Sapphire T3–T5 & roll Isi Qi% pada Cincin/Jimat', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Pusaka Lonceng Giok', detail: 'Memberi +15 Qi & Perisai Tim tiap 14 detik', navTab: 'heroes' },
    ],
  },
];

export const ROLE_BUILD_GUIDES: RoleBuildGuide[] = [
  {
    roleId: 'tank',
    title: 'Pelindung',
    color: '#38bdf8',
    primaryAttr: 'vit',
    weaponClass: 'shieldblade',
    weaponName: 'Perisai & Pedang Berat',
    recommendedSubStats: ['VIT% (bisa 2×)', 'DEF% / Reduksi%', 'Pemulihan Diterima%', 'Regen HP/d'],
    recommendedGems: ['Batu Jade (Wajib: VIT/DEF/HP/HealRecv)', 'Batu Sapphire (Isi Qi)'],
    coreStatsFocus: 'VIT · DEF · HP · Reduksi 95%+ · Pemulihan Diterima & Regen HP',
    formationTip: 'Pasang 1–2 di Garis Depan untuk menyerap ~75% aggro; padukan Pemulihan Diterima + Regen HP dengan Tabib!',
  },
  {
    roleId: 'assassin',
    title: 'Pembunuh',
    color: '#c084fc',
    primaryAttr: 'agi',
    weaponClass: 'twin_daggers',
    weaponName: 'Belati Kembar',
    recommendedSubStats: ['AGI%', 'CRIT%', 'Crit DMG%', 'Penetrasi Zirah%'],
    recommendedGems: ['Batu Ruby (CRIT/ATK)', 'Batu Onyx (AGI/SPD/Pen)'],
    coreStatsFocus: 'AGI · CRIT 130%+ · Crit DMG 350%+ · Penetrasi',
    formationTip: 'Taruh di Garis Belakang; manfaatkan eksekusi <35% HP & konversi kelebihan CRIT > 100% jadi Crit DMG.',
  },
  {
    roleId: 'breaker',
    title: 'Penghancur',
    color: '#fb7185',
    primaryAttr: 'int',
    weaponClass: 'spirit_staff',
    weaponName: 'Tongkat Qi',
    recommendedSubStats: ['INT%', 'Skill DMG%', 'Boss DMG%', 'Isi Qi%'],
    recommendedGems: ['Batu Sapphire (INT/Skill/Qi)', 'Batu Ruby (ATK/CRIT)'],
    coreStatsFocus: 'INT · Skill DMG% · Boss DMG% · Isi Qi%',
    formationTip: 'Pasangkan dengan elemen Qi berbeda agar memicu Reaksi Qi (pengali ×1,25 khusus Penghancur).',
  },
  {
    roleId: 'support',
    title: 'Tabib',
    color: '#34d399',
    primaryAttr: 'spi',
    weaponClass: 'jade_fan',
    weaponName: 'Kipas Giok',
    recommendedSubStats: ['SPI%', 'Healing Power%', 'Isi Qi%', 'HP% / Reduksi%'],
    recommendedGems: ['Batu Sapphire (SPI/Heal/Qi)', 'Batu Jade (VIT/HP/DEF)'],
    coreStatsFocus: 'SPI · Healing Power% · Isi Qi% · HP',
    formationTip: 'Wajib di World Boss 60d & Abyss tinggi: Overheal jadi Perisai 35% Max HP + buff +25% DMG tim.',
  },
  {
    roleId: 'fighter',
    title: 'Pejuang',
    color: '#fb923c',
    primaryAttr: 'str',
    weaponClass: 'dragon_glaive',
    weaponName: 'Tombak Naga',
    recommendedSubStats: ['STR%', 'ATK%', 'Lifesteal%', 'Penetrasi% / HP%'],
    recommendedGems: ['Batu Ruby (STR/ATK)', 'Batu Onyx T5 (Pen/LS) atau Jade (HP)'],
    coreStatsFocus: 'STR · ATK · HP · Lifesteal 25–35% · Penetrasi',
    formationTip: 'Garis depan pendamping Pelindung; tahan banting sekaligus menjaga DPS stabil saat Raid panjang.',
  },
  {
    roleId: 'controller',
    title: 'Pengendali',
    color: '#2dd4bf',
    primaryAttr: 'int',
    weaponClass: 'seal_flute',
    weaponName: 'Suling Segel',
    recommendedSubStats: ['INT%', 'Akurasi Efek%', 'SPD', 'Isi Qi%'],
    recommendedGems: ['Batu Sapphire (INT/Qi)', 'Batu Onyx (SPD/Akurasi)'],
    coreStatsFocus: 'INT · Akurasi Efek 65%+ · SPD · Isi Qi%',
    formationTip: 'Buka pertarungan cepat dengan Bind/Stun + Retak Zirah (-30% DEF) & Burst Window +20% Final DMG.',
  },
];

const PRIMARY_KEY_SET = new Set<string>(['vit', 'str', 'agi', 'int', 'spi']);

export function resolveStatGuideTarget(statKey?: string): { tab: StatGuideTab; highlightKey: string } {
  if (!statKey || statKey === 'builds') {
    return { tab: 'builds', highlightKey: '' };
  }
  if (PRIMARY_KEY_SET.has(statKey)) {
    return { tab: 'primary', highlightKey: statKey };
  }
  if (COMBAT_STAT_GUIDES.some((g) => g.key === statKey)) {
    return { tab: 'combat', highlightKey: statKey };
  }
  return { tab: 'primary', highlightKey: 'vit' };
}

// ============================================================================
// v3.5.8 PURE ROLE & HERO RECOMMENDATION ENGINE
// ============================================================================

const ALL_ROLE_IDS: HeroRoleId[] = ['tank', 'assassin', 'breaker', 'support', 'fighter', 'controller'];

export const ROLE_IDEAL_SUBSTAT_PRIORITY: Record<HeroRoleId, SubStat['key'][]> = {
  tank: ['vitPct', 'dmgRed', 'defPct', 'hpPct', 'healingReceivedPct', 'hpRegenPct', 'blockPct', 'qiGainPct'],
  assassin: ['agiPct', 'critDmg', 'crit', 'armorPen', 'atkPct', 'bossDmg', 'eva', 'acc'],
  breaker: ['intPct', 'skillDmgPct', 'bossDmg', 'critDmg', 'armorPen', 'qiGainPct', 'atkPct', 'crit'],
  support: ['spiPct', 'healingPowerPct', 'qiGainPct', 'hpPct', 'dmgRed', 'healingReceivedPct', 'vitPct', 'defPct'],
  fighter: ['strPct', 'atkPct', 'lifesteal', 'armorPen', 'hpPct', 'critDmg', 'hpRegenPct', 'crit'],
  controller: ['intPct', 'effectAccPct', 'qiGainPct', 'acc', 'skillDmgPct', 'eva', 'hpPct', 'dmgRed'],
};

const GEM_RECOMMENDED_ROLES: Record<GemKind, HeroRoleId[]> = {
  jade: ['tank', 'support'],
  ruby: ['assassin', 'fighter', 'breaker'],
  sapphire: ['support', 'breaker', 'controller'],
  onyx: ['assassin', 'controller', 'fighter'],
};

function getHeroNamesForRole(roleId: HeroRoleId, heroes: HeroDef[]): string[] {
  return heroes.filter((h) => h.roleId === roleId).map((h) => h.name);
}

/**
 * Returns the Role's ideal sub-stat keys strictly filtered to the valid Gacha pool
 * for the given equipment slot (and weaponClass if weapon).
 */
export function getRoleRecommendedSubStatKeys(
  roleId: HeroRoleId,
  slot: SlotId,
  weaponClass?: WeaponClass,
): SubStat['key'][] {
  const pool = getSubStatKeysForItem(slot, weaponClass);
  const poolSet = new Set(pool);
  const priority = ROLE_IDEAL_SUBSTAT_PRIORITY[roleId] ?? ROLE_IDEAL_SUBSTAT_PRIORITY.fighter;
  const matched = priority.filter((k) => poolSet.has(k));
  if (matched.length > 0) return matched.slice(0, 5);
  return pool.slice(0, 4);
}

/**
 * Deterministic Role & Hero recommendation for any Equipment item:
 * - Weapon: strictly recommends its exclusive WeaponClass Role + all 3 Heroes of that Role.
 * - Armor/Accessory: scores all 6 Roles via `getItemPowerScoreForRole` (base + sub-stats + gems)
 *   and returns the top 1–2 best fitting Roles + their Hero names + ideal sub-stats.
 */
export function getEquipmentRecommendationPure(
  item: CraftedItem,
  heroes: HeroDef[] = HEROES,
): EquipmentRecommendation {
  if (item.slot === 'weapon') {
    const wc = getItemWeaponClass(item) ?? 'dragon_glaive';
    const meta = WEAPON_CLASS_META[wc] ?? WEAPON_CLASS_META.dragon_glaive;
    const roleId = meta.roleId;
    const roleMeta = ROLE_MAP[roleId];
    const heroNames = getHeroNamesForRole(roleId, heroes);
    const score = getItemPowerScoreForRole(item, roleId);
    const roleEntry: RoleRecommendationEntry = {
      roleId,
      roleName: roleMeta.name,
      color: roleMeta.color,
      score,
      heroNames,
    };
    return {
      isExclusiveWeapon: true,
      primaryRoleId: roleId,
      primaryRoleName: roleMeta.name,
      primaryRoleColor: roleMeta.color,
      roles: [roleEntry],
      heroNames,
      shortLabel: `${roleMeta.name} • ${heroNames.join(', ')}`,
      detailLabel: `Khusus ${roleMeta.name} (${heroNames.join(', ')})`,
      recommendedSubStats: getRoleRecommendedSubStatKeys(roleId, 'weapon', wc),
    };
  }

  const scored: RoleRecommendationEntry[] = ALL_ROLE_IDS.map((roleId) => {
    const roleMeta = ROLE_MAP[roleId];
    return {
      roleId,
      roleName: roleMeta.name,
      color: roleMeta.color,
      score: getItemPowerScoreForRole(item, roleId),
      heroNames: getHeroNamesForRole(roleId, heroes),
    };
  }).sort((a, b) => b.score - a.score);

  const primary = scored[0];
  const secondary = scored[1];
  const includeSecondary =
    secondary && primary.score > 0 && secondary.score >= primary.score * 0.9;
  const roles = includeSecondary ? [primary, secondary] : [primary];
  const heroNames = roles.flatMap((r) => r.heroNames);
  const shortHeroes = includeSecondary
    ? [...primary.heroNames.slice(0, 2), ...secondary.heroNames.slice(0, 2)]
    : primary.heroNames;
  const rolesJoined = roles.map((r) => r.roleName).join(' & ');

  return {
    isExclusiveWeapon: false,
    primaryRoleId: primary.roleId,
    primaryRoleName: primary.roleName,
    primaryRoleColor: primary.color,
    roles,
    heroNames,
    shortLabel: `${rolesJoined} • ${shortHeroes.join(', ')}`,
    detailLabel: `${rolesJoined} (${heroNames.join(', ')})`,
    recommendedSubStats: getRoleRecommendedSubStatKeys(primary.roleId, item.slot),
  };
}

/**
 * Deterministic Role & Hero recommendation for each Spirit Gem color.
 */
export function getGemRecommendationPure(
  kind: GemKind,
  heroes: HeroDef[] = HEROES,
): GemRecommendation {
  const roleIds = GEM_RECOMMENDED_ROLES[kind] ?? ['fighter'];
  const roleNames = roleIds.map((r) => ROLE_MAP[r].name);
  const heroNames = roleIds.flatMap((r) => getHeroNamesForRole(r, heroes));
  const previewHeroes = roleIds.flatMap((r) => getHeroNamesForRole(r, heroes).slice(0, 2)).slice(0, 4);
  const roleText = roleNames.join(' & ');
  return {
    kind,
    roleIds,
    roleNames,
    heroNames,
    shortLabel: `${roleText} (${previewHeroes.join(', ')}${heroNames.length > previewHeroes.length ? ', ...' : ''})`,
    detailLabel: `${roleText} • ${heroNames.join(', ')}`,
  };
}
