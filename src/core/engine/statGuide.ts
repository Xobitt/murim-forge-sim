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
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Incar hingga 2× VIT% / P.DEF% / Pemulihan Diterima pada Perisai, Armor & Cincin', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (STR%)', detail: 'Roll STR% & P.ATK% di Tab Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (AGI%)', detail: 'Incar AGI%, P.ATK%, CRIT%, Crit DMG% & Penetrasi% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (INT%)', detail: 'Incar INT%, M.ATK%, Skill DMG%, Akurasi Efek% & Isi Qi% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (SPI%)', detail: 'Incar SPI%, Healing+%, M.DEF%, Isi Qi% & Reduksi DMG% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Sapphire & Jade', detail: 'Kombinasi Sapphire (Heal/Qi) & Jade (VIT/HP/DEF)', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
];

export const COMBAT_STAT_GUIDES: CombatStatGuide[] = [
  {
    key: 'pAtk',
    name: 'P.ATK (Serangan Fisik)',
    color: '#fb923c',
    category: 'core',
    formula: 'Jalur utama Pejuang (STR), Pembunuh (AGI), & Pelindung (VIT). Menembus Zirah Fisik (P.DEF) musuh dengan tempo SPD & Basic Attack tajam.',
    enemyCounter: 'P.DEF (Zirah Fisik) Musuh',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Dominan melawan Boss Penghalang Qi (M.DEF tinggi, P.DEF rendah) dan duel panjang target tunggal.',
    priorityRoles: ['assassin', 'fighter', 'tank'],
    sources: [
      { label: 'Belati, Tombak & Perisai', detail: '3 kelas senjata eksklusif jalur Fisik (+Cincin netral)', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Ruby & Segel Pembantai', detail: 'Ruby menaikkan STR% + P.ATK% + CritDMG; 3× Ruby memicu True DMG Fisik', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'mAtk',
    name: 'M.ATK (Serangan Qi / Magic)',
    color: '#38bdf8',
    category: 'core',
    formula: 'Jalur utama Penghancur (INT), Pengendali (INT), & Tabib (SPI). Menembus Ketahanan Qi (M.DEF) musuh dengan Ultimate & Reaksi Qi terbesar.',
    enemyCounter: 'M.DEF (Ketahanan Qi) Musuh',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Dominan melawan Boss Zirah Besi (P.DEF tinggi, M.DEF rendah) dan gelombang multi-musuh lewat AoE.',
    priorityRoles: ['breaker', 'controller', 'support'],
    sources: [
      { label: 'Tongkat Qi, Suling & Kipas', detail: '3 kelas senjata eksklusif jalur Qi/Magic (+Cincin netral)', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Sapphire & Segel Badai Qi', detail: 'Sapphire menaikkan INT% + M.ATK% + SkillDMG; 3× Sapphire +12% AoE/Reaksi', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'pDef',
    name: 'P.DEF (Zirah Fisik)',
    color: '#34d399',
    category: 'core',
    formula: 'Mitigasi standar RPG khusus menahan serangan Fisik musuh: P.DEF / (P.DEF + SkalaMusuh). Tie Shan unggul sebagai Benteng Anti-Fisik.',
    enemyCounter: 'Penetrasi Zirah Musuh Fisik',
    effectiveCapLabel: 'Diminishing alami (maks ~82% mitigasi)',
    overstackBenefit: 'Helm, Zirah, Perisai & Batu Jade (3× Jade = Segel Dinding Besi) adalah sumber P.DEF utama.',
    priorityRoles: ['tank', 'fighter'],
    sources: [
      { label: 'Helm, Zirah & Perisai', detail: 'Slot utama P.DEF tinggi + Gacha sub-stat P.DEF%', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Jade & Segel Dinding Besi', detail: 'Jade memberi VIT% + HP% + P.DEF% + Blokir%; 3× Jade +6% Mitigasi Fisik', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'mDef',
    name: 'M.DEF (Ketahanan Qi)',
    color: '#c084fc',
    category: 'core',
    formula: 'Mitigasi standar RPG khusus menahan serangan Qi/Magic musuh: M.DEF / (M.DEF + SkalaMusuh). Zhen Wu unggul sebagai Benteng Anti-Qi.',
    enemyCounter: 'Penetrasi Qi Musuh Magic',
    effectiveCapLabel: 'Diminishing alami (maks ~82% mitigasi)',
    overstackBenefit: 'Jimat, Kipas Giok & Batu Amethyst (3× Amethyst = Segel Roh Suci) melindungi regu dari Boss Qi!',
    priorityRoles: ['tank', 'support', 'controller'],
    sources: [
      { label: 'Jimat & Kipas Giok', detail: 'Slot utama M.DEF tinggi + Gacha sub-stat M.DEF%', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Amethyst & Segel Roh Suci', detail: 'Amethyst memberi SPI% + M.DEF% + Heal%; 3× Amethyst +5% Mitigasi Qi', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'trueDmg',
    name: 'True DMG (Damage Murni — Langka)',
    color: '#f43f5e',
    category: 'offense',
    formula: 'Menembus P.DEF, M.DEF, dan Reduksi DMG musuh 100% langsung ke Perisai & HP. Tidak muncul di Gacha Sub-Stat!',
    enemyCounter: 'Hanya ditahan oleh Perisai & HP Maksimum',
    effectiveCapLabel: 'Terbatas hanya pada mekanik khusus & Segel Pembantai (maks +18%)',
    overstackBenefit: 'Hadir pada Eksekusi Vex/Lin Ying (<40% HP), Pemecah Zirah Long Di, Pantulan Zhen Wu, & Formasi 3× Ruby.',
    priorityRoles: ['assassin', 'fighter', 'tank'],
    sources: [
      { label: 'Jurus Khusus & Segel 3× Ruby', detail: 'Pasang 3× Ruby di gear T4–T5 untuk Segel Pembantai (+5% True DMG Fisik)', navTab: 'forge', forgeSubTab: 'socket' },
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
      { label: 'Gacha Sub-Stat (CRIT%)', detail: 'Incar CRIT% pada Senjata, Cincin & Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat & Pil Pedang', detail: 'Roll Crit DMG% (T5 SSS hingga +28%) di Reforge Potensi & Pil Pedang Dewa', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (Boss DMG%)', detail: 'Roll Boss DMG% pada Senjata, Cincin & Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Perisai & Zirah + Gacha', detail: 'Perisai T1–T5 & sub-stat Reduksi pada Armor/Helm/Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (Hindaran%)', detail: 'Tersedia pada Sepatu & Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Roll Pemulihan Diterima (T5 SSS +10–18%) di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Roll Regen HP/d (T5 SSS +1,5–3,0%/d) di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Suling Segel & Gacha Stat', detail: 'INT Pengendali + roll Akurasi Efek% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
    title: 'Pelindung (Fisik / Anti-Qi)',
    color: '#38bdf8',
    primaryAttr: 'vit',
    weaponClass: 'shieldblade',
    weaponName: 'Perisai & Pedang Berat (P.ATK / VIT / P.DEF)',
    recommendedSubStats: ['VIT% (bisa 2×)', 'P.DEF% / M.DEF%', 'Reduksi% & Blokir%', 'HealRecv% & Regen HP'],
    recommendedGems: ['3× Jade (Segel Dinding Besi — Tie Shan)', '3× Amethyst / 2× Jade+Amethyst (Segel Keseimbangan — Kael/Zhen Wu)'],
    coreStatsFocus: 'VIT · P.DEF (Tie Shan) / M.DEF (Zhen Wu) / Seimbang (Kael) · Reduksi · HealRecv',
    formationTip: 'Pasang 1–2 di Garis Depan; Tie Shan menahan Boss Fisik, Zhen Wu menahan Boss Qi + Pantul True DMG, Kael serba bisa!',
  },
  {
    roleId: 'assassin',
    title: 'Pembunuh (Jalur Fisik)',
    color: '#c084fc',
    primaryAttr: 'agi',
    weaponClass: 'twin_daggers',
    weaponName: 'Belati Kembar (P.ATK / AGI / CRIT / SPD)',
    recommendedSubStats: ['AGI%', 'P.ATK%', 'CRIT% & Crit DMG%', 'Penetrasi Zirah%'],
    recommendedGems: ['Ruby + 2× Onyx (Segel Eksekutor)', '3× Onyx (Segel Kilat Bayangan) / 3× Ruby (Segel Pembantai)'],
    coreStatsFocus: 'P.ATK · AGI · SPD · CRIT 130%+ · Crit DMG · Penetrasi',
    formationTip: 'Vex & Lin Ying spesialis Single-Target + True Execute melawan Boss Penghalang Qi; Yue Ying spesialis AoE Fan untuk gelombang kroco!',
  },
  {
    roleId: 'breaker',
    title: 'Penghancur (Jalur Qi / Magic)',
    color: '#fb7185',
    primaryAttr: 'int',
    weaponClass: 'spirit_staff',
    weaponName: 'Tongkat Qi (M.ATK / INT / Skill DMG)',
    recommendedSubStats: ['INT%', 'M.ATK%', 'Skill DMG% & Boss DMG%', 'Isi Qi% & Crit DMG%'],
    recommendedGems: ['3× Sapphire (Segel Badai Qi)', '2× Sapphire + Topaz (Segel Aliran Deras)'],
    coreStatsFocus: 'M.ATK · INT · Skill DMG% · Boss DMG% · Isi Qi% · Reaksi Qi ×1,32',
    formationTip: 'Mo Yan = Single-Target Magic Nuker penembus Boss Zirah Besi; Aurelia = AoE Burst; Su Yan = AoE Burn DoT & Reaksi Qi!',
  },
  {
    roleId: 'support',
    title: 'Tabib (Jalur Qi / Roh)',
    color: '#34d399',
    primaryAttr: 'spi',
    weaponClass: 'jade_fan',
    weaponName: 'Kipas Giok (M.ATK / SPI / M.DEF / Heal+)',
    recommendedSubStats: ['SPI%', 'Healing Power%', 'Isi Qi%', 'M.DEF% / HP% / Reduksi%'],
    recommendedGems: ['3× Amethyst (Segel Roh Suci)', '2× Amethyst + Topaz (Segel Tabib Abadi)'],
    coreStatsFocus: 'SPI · M.DEF · Healing Power% · Isi Qi% · HP',
    formationTip: 'Lyra = Burst Heal + Perisai; Bing Xin = Buffer P.ATK/M.ATK/CritDMG; Hua Ling = HoT + Cleanse + Baterai Qi untuk regu Mage!',
  },
  {
    roleId: 'fighter',
    title: 'Pejuang (Jalur Fisik)',
    color: '#fb923c',
    primaryAttr: 'str',
    weaponClass: 'dragon_glaive',
    weaponName: 'Tombak Naga (P.ATK / STR / Lifesteal)',
    recommendedSubStats: ['STR%', 'P.ATK%', 'Lifesteal%', 'Penetrasi% / HP%'],
    recommendedGems: ['3× Ruby (Segel Pembantai — True DMG)', 'Ruby + Jade + Topaz (Segel Pendekar Tangguh)'],
    coreStatsFocus: 'P.ATK · STR · HP · Lifesteal · Penetrasi',
    formationTip: 'Shen Lei = Off-Tank Cleave; Long Di = Single-Target Armor Crusher + True DMG; Lei Gang = Berserk AoE Bruiser!',
  },
  {
    roleId: 'controller',
    title: 'Pengendali (Jalur Qi / Kontrol)',
    color: '#2dd4bf',
    primaryAttr: 'int',
    weaponClass: 'seal_flute',
    weaponName: 'Suling Segel (M.ATK / INT / Akurasi Efek)',
    recommendedSubStats: ['INT%', 'M.ATK%', 'Akurasi Efek%', 'SPD & Isi Qi%'],
    recommendedGems: ['3× Topaz (Segel Pengendali Takdir)', 'Sapphire + Topaz + Onyx (Segel Pemutus Mantra)'],
    coreStatsFocus: 'M.ATK · INT · Akurasi Efek 65%+ · SPD · Isi Qi%',
    formationTip: 'Qing Yun = AoE Dual Shred (-P.DEF & -M.DEF) untuk semua DPS; Xue Ling = AoE Freeze/Stun; Mei Zhu = Boss Disruptor Silence+Slow!',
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
  tank: ['vitPct', 'defPct', 'dmgRed', 'hpPct', 'healingReceivedPct', 'hpRegenPct', 'blockPct', 'qiGainPct'],
  assassin: ['agiPct', 'atkPct', 'critDmg', 'crit', 'armorPen', 'bossDmg', 'eva', 'spd'],
  breaker: ['intPct', 'atkPct', 'skillDmgPct', 'bossDmg', 'critDmg', 'armorPen', 'qiGainPct', 'crit'],
  support: ['spiPct', 'healingPowerPct', 'defPct', 'qiGainPct', 'hpPct', 'dmgRed', 'healingReceivedPct', 'vitPct'],
  fighter: ['strPct', 'atkPct', 'lifesteal', 'armorPen', 'hpPct', 'critDmg', 'hpRegenPct', 'crit'],
  controller: ['intPct', 'atkPct', 'effectAccPct', 'qiGainPct', 'acc', 'skillDmgPct', 'spd', 'hpPct'],
};

const GEM_RECOMMENDED_ROLES: Record<GemKind, HeroRoleId[]> = {
  ruby: ['assassin', 'fighter'],
  sapphire: ['breaker', 'controller'],
  onyx: ['assassin', 'fighter', 'controller'],
  jade: ['tank', 'fighter'],
  amethyst: ['support', 'tank'],
  topaz: ['controller', 'support', 'breaker'],
};

function getHeroNamesForRole(roleId: HeroRoleId, heroes: HeroDef[]): string[] {
  return heroes.filter((h) => h.roleId === roleId).map((h) => h.name);
}

function getBuildDirectionForUniversalItem(item: CraftedItem): string {
  let offScore = 0;
  let defScore = 0;
  let utilScore = 0;
  for (const sub of item.subStats ?? []) {
    if (['atkPct', 'crit', 'critDmg', 'armorPen', 'bossDmg', 'skillDmgPct', 'strPct', 'agiPct', 'lifesteal'].includes(sub.key)) {
      offScore += 1;
    } else if (['defPct', 'hpPct', 'vitPct', 'dmgRed', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'eva'].includes(sub.key)) {
      defScore += 1;
    } else {
      utilScore += 1;
    }
  }
  if (defScore > offScore && defScore >= utilScore) return 'Pertahanan / Sustain';
  if (offScore > defScore && offScore >= utilScore) return 'Serangan / Burst';
  if (utilScore > 0 && utilScore >= offScore && utilScore >= defScore) return 'Qi / Kontrol / Tabib';
  if (item.slot === 'ring') return 'Serangan / Serba Guna';
  if (item.slot === 'boots') return 'Tempo / Mobilitas';
  if (item.slot === 'amulet') return 'Qi / Pertahanan';
  return 'Pertahanan / Serba Guna';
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
 * Deterministic Role & Hero recommendation for any Equipment item (v3.5.12a):
 * - Weapon: strictly recommends its exclusive WeaponClass Role + all 3 Heroes of that Role (path-adaptive!).
 * - 5 Non-Weapon Slots (Helm, Armor, Boots, Ring, Amulet): marked as 100% `Equipment Universal`
 *   with a dynamic build-direction hint instead of misleading Role lock labels!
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
      isUniversalEquipment: false,
      primaryRoleId: roleId,
      primaryRoleName: roleMeta.name,
      primaryRoleColor: roleMeta.color,
      roles: [roleEntry],
      heroNames,
      shortLabel: `Khusus ${roleMeta.name} • ${heroNames.join(', ')}`,
      detailLabel: `Khusus ${roleMeta.name} (${heroNames.join(', ')}) · Jalur Adaptif Fisik/Qi`,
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
  const direction = getBuildDirectionForUniversalItem(item);

  return {
    isExclusiveWeapon: false,
    isUniversalEquipment: true,
    buildDirectionLabel: direction,
    primaryRoleId: primary.roleId,
    primaryRoleName: 'Universal',
    primaryRoleColor: '#38bdf8',
    roles,
    heroNames,
    shortLabel: `Equipment Universal · ${direction}`,
    detailLabel: `Equipment Universal (Semua Pendekar) · Arah: ${direction}`,
    recommendedSubStats: getRoleRecommendedSubStatKeys(primary.roleId, item.slot),
  };
}

/**
 * Deterministic Path- & Role-aware Hero recommendation for each Spirit Gem color (v3.5.12a):
 * - Ruby → Physical Path Heroes (Vex, Lin Ying, Shen Lei, Long Di, Bing Xin, Mei Zhu)
 * - Sapphire → Qi Path Heroes (Aurelia, Mo Yan, Su Yan, Yue Ying, Lei Gang, Qing Yun)
 * - Onyx → Universal Tempo & Penetration (Pembunuh, Pejuang, Pengendali)
 * - Jade → Physical Fortress (Pelindung, Pejuang)
 * - Amethyst → Anti-Qi & Pemulihan (Tabib, Pelindung)
 * - Topaz → Kontrol, Baterai Qi & Sustain (Pengendali, Tabib, Penghancur)
 */
export function getGemRecommendationPure(
  kind: GemKind,
  heroes: HeroDef[] = HEROES,
): GemRecommendation {
  if (kind === 'ruby') {
    const physDps = heroes.filter((h) => h.damageType === 'physical' && h.roleId !== 'tank');
    const heroNames = physDps.map((h) => h.name);
    const preview = heroNames.slice(0, 4);
    return {
      kind,
      roleIds: ['assassin', 'fighter'],
      roleNames: ['Jalur Fisik'],
      heroNames,
      shortLabel: `Jalur Fisik (${preview.join(', ')}${heroNames.length > 4 ? ', ...' : ''})`,
      detailLabel: `Jalur Fisik Murni • ${heroNames.join(', ')}`,
    };
  }
  if (kind === 'sapphire') {
    const qiDps = heroes.filter((h) => h.damageType === 'qi' && h.roleId !== 'tank');
    const heroNames = qiDps.map((h) => h.name);
    const preview = heroNames.slice(0, 4);
    return {
      kind,
      roleIds: ['breaker', 'controller'],
      roleNames: ['Jalur Qi'],
      heroNames,
      shortLabel: `Jalur Qi (${preview.join(', ')}${heroNames.length > 4 ? ', ...' : ''})`,
      detailLabel: `Jalur Qi/Magic Murni • ${heroNames.join(', ')}`,
    };
  }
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
