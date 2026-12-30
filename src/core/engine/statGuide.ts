import type {
  CraftedItem,
  EquipmentRecommendation,
  ForgeSubTab,
  GemFormationId,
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
import { HEROES, HERO_MAP, ROLE_MAP, getSubStatKeysForItem } from './constants';
import { getItemPowerScoreForRole } from './enhance';
import { WEAPON_CLASS_META, getItemWeaponClass } from './roleStats';

export type StatGuideTab = 'contracts' | 'primary' | 'combat' | 'builds';

export interface ArchitectureContractGuide {
  id: string;
  badge: string;
  title: string;
  color: string;
  summary: string;
  bullets: string[];
  navTab?: TabId;
  forgeSubTab?: ForgeSubTab;
  ctaLabel?: string;
}

export interface RoleSynergyGuide {
  id: string;
  name: string;
  req: string;
  color: string;
  effect: string;
}

export interface CombatMechanicGlossaryEntry {
  id: string;
  name: string;
  color: string;
  category: 'counter' | 'damage' | 'control' | 'boss';
  desc: string;
  examples: string;
}

export const ARCHITECTURE_CONTRACTS: ArchitectureContractGuide[] = [
  {
    id: 'fixed_hero',
    badge: 'FIXED PADA HERO',
    title: 'Jalur Fisik vs. Qi & 3 Faksi Murim',
    color: '#fb923c',
    summary: 'Setiap Hero memiliki jalur damage tetap (8 Fisik : 10 Qi) dan Faksi tetap — tidak lagi dikunci kaku oleh Role!',
    bullets: [
      'Atribut induk Hero otomatis mengalir ke jalur Hero: AGI pada Yue Ying (Qi) mendorong M.ATK; STR pada Lei Gang (Qi) mendorong M.ATK; INT pada Mei Zhu (Fisik) mendorong P.ATK.',
      'Ketiga Pelindung (Kael, Tie Shan, Zhen Wu) memiliki P.DEF & M.DEF seimbang — dibedakan lewat mekanik aktif (Perisai Tim vs Self-Heal Duri vs Dispel).',
    ],
    navTab: 'heroes',
    ctaLabel: 'Lihat 18 Pendekar',
  },
  {
    id: 'adaptive_role',
    badge: 'FIXED ROLE · ADAPTIF JALUR',
    title: '6 Kelas Senjata & 18 Kitab Seni Dalam',
    color: '#38bdf8',
    summary: 'Terikat 1-ke-1 ke Role, tetapi stat ATK & efek pasifnya otomatis mengikuti jalur Fisik (P.ATK) atau Qi (M.ATK) Hero pemakainya.',
    bullets: [
      '1 Belati Kembar +90 dapat langsung dipindah antara Vex (menghasilkan P.ATK) dan Yue Ying (otomatis menghasilkan M.ATK) tanpa menempa ulang!',
      'Slot ke-7 Kitab Seni Dalam (Nei Gong T1–T5) juga 100% Adaptif: pasif serangan otomatis memicu damage Fisik pada Hero Fisik dan Qi pada Hero Qi.',
    ],
    navTab: 'forge',
    forgeSubTab: 'socket',
    ctaLabel: 'Kelola Kitab & Relik',
  },
  {
    id: 'universal_gear',
    badge: '100% UNIVERSAL',
    title: '5 Slot Armor, Reforge ATK/DEF% & Progresi Global',
    color: '#34d399',
    summary: 'Helm, Zirah, Sepatu, Cincin, dan Jimat adalah Equipment Universal yang bebas dipindah lintas semua Pendekar.',
    bullets: [
      'Reforge Potensi memakai ATK% & DEF% universal (menaikkan P.ATK/M.ATK dan P.DEF/M.DEF sekaligus) — tidak ada lagi sub-stat jalur mati!',
      'Meridian, Pil Abadi, Kitab Koleksi, Pusaka, Aura ★4 (maks 1×/Role), dan Buff Support otomatis mendongkrak jalur Fisik & Qi secara setara.',
    ],
    navTab: 'forge',
    forgeSubTab: 'reforge',
    ctaLabel: 'Buka Reforge Potensi',
  },
  {
    id: 'adaptive_gems',
    badge: 'ADAPTIF FUNGSI TEMPUR',
    title: '6 Batu Roh & 12 Formasi Segel 100% Adaptif',
    color: '#c084fc',
    summary: 'Seluruh 6 Batu Roh memakai ATK% & DEF% Universal dan dibedakan murni lewat fungsi tempur (0 stat mati lintas jalur Fisik/Qi!).',
    bullets: [
      'Ruby (Burst/Crit), Sapphire (Skill/Penetrasi), Onyx (Tempo/SPD/Akurasi), Jade (Benteng/HP/DEF/Blokir), Amethyst (Tabib/Heal/DEF), Topaz (Qi/Kontrol/Regen).',
      'Gear T4–T5 membuka 3 lubang socket untuk mengaktifkan 12 Formasi Segel Adaptif — termasuk Segel Pembantai (3× Ruby) yang memberi True DMG untuk Fisik & Qi!',
    ],
    navTab: 'forge',
    forgeSubTab: 'socket',
    ctaLabel: 'Pasang Batu Roh',
  },
  {
    id: 'cp_and_caps',
    badge: 'CP ADIL & ANTI-STAT',
    title: 'Aturan Stat Raw >100%, Hard Cap Efektif & Garis CP vs. Non-CP',
    color: '#fbbf24',
    summary: 'Layar Hero menampilkan Stat Mentah (Raw) agar pemain bisa menumpuk bantalan melawan Anti-Stat Boss, sementara mesin membatasi efek puncak agar tidak kebal mutlak.',
    bullets: [
      'Stat Bantalan Anti-Stat (Raw boleh >100%): CRIT (vs Anti-Crit, efektif ≤100%), Akurasi (vs Hindaran), Akurasi Efek (vs Ketahanan CC), Penetrasi (vs Zirah, DEF Pen efektif ≤85%).',
      'Hard Cap Pertahanan & Utilitas: Reduksi DMG ≤75%, Blokir ≤65%, Hindaran ≤60%, Lifesteal ≤25%, Regen HP ≤6%/d, Isi Qi ≤120%.',
      '0 CP (Non-CP): Jalur ATK tidak terpakai (M.ATK di Hero Fisik / P.ATK di Hero Qi), Boss DMG%, Drop+%, dan kelebihan stat di atas batas sehat tidak menciptakan CP palsu.',
    ],
    navTab: 'heroes',
    ctaLabel: 'Cek Stat Pendekar',
  },
];

export const ROLE_SYNERGY_GUIDES: RoleSynergyGuide[] = [
  { id: 'harmoni_enam_jalan', name: 'Harmoni Enam Jalan', req: '6 Role Berbeda (1-1-1-1-1-1)', color: '#fbbf24', effect: '+10% HP · +10% ATK · +10% DEF · +8% Isi Qi · +6% Final DMG' },
  { id: 'benteng_ganda', name: 'Benteng Ganda', req: '2+ Pelindung', color: '#38bdf8', effect: '+10% DEF · +8% HP · +6% Reduksi DMG' },
  { id: 'badai_qi', name: 'Badai Qi', req: '2+ Penghancur', color: '#fb7185', effect: '+12% Skill DMG · +8% Isi Qi · +10% DMG Reaksi Qi' },
  { id: 'taring_kembar', name: 'Taring Kembar', req: '2+ Pembunuh', color: '#c084fc', effect: '+8% CRIT · +16% Crit DMG · +12 SPD' },
  { id: 'barisan_baja', name: 'Barisan Baja', req: '2+ Pejuang', color: '#fb923c', effect: '+10% ATK · +4% Lifesteal · +8% Penetrasi Zirah' },
  { id: 'berkah_abadi', name: 'Berkah Abadi', req: '2+ Tabib', color: '#34d399', effect: '+14% Healing Power · +10% Pemulihan Diterima' },
  { id: 'jerat_takdir', name: 'Jerat Takdir', req: '2+ Pengendali', color: '#2dd4bf', effect: '+14% Akurasi Efek · +8% Final DMG ke target ber-Debuff' },
];

export const COMBAT_MECHANIC_GLOSSARY: CombatMechanicGlossaryEntry[] = [
  {
    id: 'dispel',
    name: 'Dispel (Pelucutan Buff)',
    color: '#22d3ee',
    category: 'counter',
    desc: 'Menghapus Self-Buff Murka Boss (+22% ATK & +18% DEF) seketika & mengikis 20% Perisai aktif lawan. Di Arena 6v6, menghapus Buff tim lawan.',
    examples: 'Zhen Wu (S2/S3) · Counter utama Boss Murka',
  },
  {
    id: 'shield_shatter',
    name: 'Shield-Shatter (Pecah Perisai)',
    color: '#e879f9',
    category: 'counter',
    desc: 'Menghancurkan seluruh Perisai Fase Boss/Musuh seketika sebelum damage masuk sekaligus memicu +35% bonus DMG pada target berperisai!',
    examples: 'Mo Yan (S2/S3) · Counter utama Boss Perisai & Pengawal Perisai',
  },
  {
    id: 'shield_pierce',
    name: 'Shield Pierce (Tembus Perisai)',
    color: '#818cf8',
    category: 'damage',
    desc: 'Mengalirkan sebagian damage (35%–55%+) langsung memotong HP target tanpa tertahan oleh Perisai aktif.',
    examples: 'Yue Ying (S1–S3) · Kitab Jarum Penembus Perisai',
  },
  {
    id: 'qi_drain',
    name: 'Qi Drain & Silence',
    color: '#a78bfa',
    category: 'control',
    desc: 'Menguras Bar Qi Boss/Lawan (berbatas 25 Qi/jurus di Arena 6v6), mentransfer 35% Qi ke regu, dan membungkam Ultimate AoE Boss!',
    examples: 'Mei Zhu (S1–S3) · Kitab Suling Pengisap Qi',
  },
  {
    id: 'detonate_burn',
    name: 'Detonate Burn DoT',
    color: '#fb7185',
    category: 'damage',
    desc: 'Meledakkan seluruh sisa durasi tumpukan Burn DoT seketika dengan pengali 1,2× sebagai burst AoE instan.',
    examples: 'Su Yan (S3 Kiamat Surya)',
  },
  {
    id: 'undying',
    name: 'Undying (Kebal Maut)',
    color: '#34d399',
    category: 'counter',
    desc: 'Mencegah HP turun di bawah 1 selama 3 detik (1× per laga) saat menerima pukulan fatal — memberi ruang bagi Berserk & Heal!',
    examples: 'Lei Gang (Pasif S4/S3)',
  },
  {
    id: 'vulnerability',
    name: 'Vulnerability Mark',
    color: '#fbbf24',
    category: 'damage',
    desc: 'Menandai musuh agar menerima +15%–25% Final DMG ekstra dari seluruh anggota regu (berlaku untuk Fisik maupun Qi).',
    examples: 'Bing Xin (S1–S3) · Qing Yun (S2/S3) · Lin Ying (S2)',
  },
  {
    id: 'cc_immunity',
    name: 'CC Immunity Window (4,5d)',
    color: '#38bdf8',
    category: 'control',
    desc: 'Setelah Freeze/Stun/Silence berakhir, Boss PvE & Hero Arena 6v6 kebal Hard CC selama 4,5 detik (Kroco 2,5d) agar mustahil perma-stun.',
    examples: 'Boss PvE (durasi CC dipangkas 50%) & seluruh Hero Arena 6v6',
  },
  {
    id: 'boss_cycle',
    name: 'Siklus Boss Aktif (v3.5.12b)',
    color: '#f97316',
    category: 'boss',
    desc: 'Boss mengisi Bar Qi 0–100 untuk Ult AoE, membangkitkan Perisai Fase (70%/35% HP atau tiap 16d), dan mengaktifkan Buff Murka tiap 12d.',
    examples: 'Terlihat jelas di kronologi & strip counter BattleReportModal',
  },
  {
    id: 'kroco_roles',
    name: 'Peran Kroco Taktis',
    color: '#94a3b8',
    category: 'boss',
    desc: 'Dukun Darah memulihkan/memberi perisai tiap 3 giliran; Bayangan Kabut mengincar Baris Belakang bila tanpa Taunt; Pengawal Perisai muncul dengan Perisai 12%. Kroco mempan 100% Hard CC!',
    examples: 'Aurelia, Su Yan, Yue Ying, Lin Ying & Xue Ling unggul membersihkan Kroco',
  },
];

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
    weaponTip: 'Perisai & Pedang Berat (khusus Pelindung — Adaptif Fisik/Qi)',
    gemTip: 'Batu Jade (HP% + DEF% Universal + Blokir%) & Amethyst (DEF% Universal + Heal Masuk%)',
    sources: [
      { label: 'Tempa Perisai & Armor', detail: 'Stat induk VIT & DEF dasar pada Perisai & Zirah', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (Maks 2×)', detail: 'Incar hingga 2× VIT% / DEF% Universal / Pemulihan Diterima di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Batu Jade', detail: 'Batu Jade T1–T5 memberi lonjakan HP%, DEF% seimbang (P.DEF & M.DEF), dan Blokir%', navTab: 'forge', forgeSubTab: 'socket' },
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
      'Meningkatkan ATK Adaptif (P.ATK pada Pejuang Fisik, M.ATK pada Lei Gang Qi) & menambah HP duel dekat.',
      'Skala paling efisien pada Pejuang (Tombak Naga) yang menyeimbangkan damage & sustain.',
    ],
    weaponTip: 'Tombak Naga (khusus Pejuang — Adaptif Fisik/Qi)',
    gemTip: 'Batu Ruby (ATK% + CritDMG%) / Sapphire (ATK% + SkillDMG + Pen) + Jade (HP/DEF)',
    sources: [
      { label: 'Tempa Tombak Naga', detail: 'Senjata eksklusif Pejuang Adaptif Fisik/Qi dengan STR & HP tinggi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (STR% / ATK%)', detail: 'Roll STR% & ATK% Universal di Tab Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Batu Roh Adaptif', detail: 'Ruby (Burst/Crit) atau Sapphire (Skill/Pen) 100% adaptif untuk Pejuang Fisik & Qi', navTab: 'forge', forgeSubTab: 'socket' },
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
      'Meningkatkan ATK Adaptif (P.ATK pada Vex/Lin Ying, M.ATK pada Yue Ying Qi!), CRIT%, SPD & Hindaran%.',
      'Pada Pelindung (Tank), bobot konversi AGI sengaja sangat kecil agar Tank tidak berubah jadi Evasion-Tank.',
    ],
    weaponTip: 'Belati Kembar (khusus Pembunuh — 1 Belati Adaptif untuk Vex Fisik & Yue Ying Qi!)',
    gemTip: 'Batu Ruby (ATK% + CritDMG% + CRIT%) & Onyx (SPD + CRIT% + Penetrasi + Akurasi) — 100% Adaptif!',
    sources: [
      { label: 'Tempa Belati Kembar', detail: 'Senjata eksklusif Pembunuh Adaptif Fisik/Qi dengan AGI, CRIT & SPD tinggi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (AGI% / ATK%)', detail: 'Incar AGI%, ATK% Universal, CRIT%, Crit DMG% & Penetrasi% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Ruby & Onyx', detail: 'Ruby + 2× Onyx (Segel Eksekutor) cocok untuk Vex, Lin Ying, maupun Yue Ying Qi!', navTab: 'forge', forgeSubTab: 'socket' },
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
      'Meningkatkan ATK Adaptif (M.ATK pada Penghancur/Pengendali Qi, P.ATK pada Mei Zhu Fisik) & Skill DMG%.',
      'Meningkatkan Akurasi Efek% (tertinggi pada Pengendali) untuk memperpanjang Stun/Bind & Retak Zirah.',
      'Sinergi kuat dengan 5 Reaksi Aliran Qi (Penghancur mendapat pengali reaksi ×1,32).',
    ],
    weaponTip: 'Tongkat Qi (Penghancur) · Suling Segel (Pengendali — Adaptif Fisik/Qi)',
    gemTip: 'Batu Sapphire (ATK% Universal + Skill DMG% + Penetrasi) & Topaz (Akurasi Efek% + Isi Qi%)',
    sources: [
      { label: 'Tempa Tongkat Qi / Suling', detail: 'Senjata eksklusif INT tinggi untuk Penghancur & Pengendali', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (INT% / ATK%)', detail: 'Incar INT%, ATK% Universal, Skill DMG%, Akurasi Efek% & Isi Qi% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Sapphire & Topaz', detail: 'Sapphire (Skill/Pen) & Topaz (Akurasi Efek/Isi Qi) — 100% Adaptif Fisik/Qi', navTab: 'forge', forgeSubTab: 'socket' },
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
    weaponTip: 'Kipas Giok (khusus Tabib — Adaptif untuk Lyra/Hua Ling Qi & Bing Xin Fisik!)',
    gemTip: 'Batu Amethyst (DEF% Universal + Healing+% + Heal Masuk%) + Topaz (Isi Qi% + Regen)',
    sources: [
      { label: 'Tempa Kipas Giok', detail: 'Senjata eksklusif Tabib Adaptif dengan SPI, Healing+ & Isi Qi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat (SPI% / DEF%)', detail: 'Incar SPI%, Healing+%, DEF% Universal, Isi Qi% & Reduksi DMG% di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Socket Amethyst & Topaz', detail: 'Kombinasi Amethyst (Heal/DEF seimbang) & Topaz (Isi Qi/Regen)', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
];

export const COMBAT_STAT_GUIDES: CombatStatGuide[] = [
  {
    key: 'pAtk',
    name: 'P.ATK (Serangan Fisik)',
    color: '#fb923c',
    category: 'core',
    formula: 'Jalur utama 8 Pendekar Fisik (Kael, Tie Shan, Shen Lei, Long Di, Vex, Lin Ying, Bing Xin, Mei Zhu). Menembus P.DEF musuh. Pada Pendekar Qi bernilai 0 CP.',
    enemyCounter: 'P.DEF (Zirah Fisik) Musuh',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Dominan melawan Boss Penghalang Qi (M.DEF tinggi, P.DEF rendah). Semua Senjata, Reforge ATK%, & Batu Ruby/Sapphire otomatis mengalir ke P.ATK pada Hero Fisik!',
    priorityRoles: ['assassin', 'fighter', 'tank'],
    sources: [
      { label: '6 Kelas Senjata Adaptif', detail: 'Semua senjata & ATK% Universal otomatis masuk ke P.ATK pada Hero Fisik', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Ruby & Sapphire Adaptif', detail: 'Ruby (ATK% + CritDMG%) & Sapphire (ATK% + SkillDMG + Pen) 100% Adaptif', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'mAtk',
    name: 'M.ATK (Serangan Qi / Magic)',
    color: '#38bdf8',
    category: 'core',
    formula: 'Jalur utama 10 Pendekar Qi (Aurelia, Mo Yan, Su Yan, Yue Ying, Lei Gang, Zhen Wu, Lyra, Hua Ling, Qing Yun, Xue Ling). Menembus M.DEF musuh. Pada Pendekar Fisik bernilai 0 CP.',
    enemyCounter: 'M.DEF (Ketahanan Qi) Musuh',
    effectiveCapLabel: 'Tanpa Batas',
    overstackBenefit: 'Dominan melawan Boss Zirah Besi (P.DEF tinggi, M.DEF rendah). Semua Senjata, Reforge ATK%, & Batu Ruby/Sapphire otomatis mengalir ke M.ATK pada Hero Qi!',
    priorityRoles: ['breaker', 'controller', 'support'],
    sources: [
      { label: '6 Kelas Senjata Adaptif', detail: 'Semua senjata & ATK% Universal otomatis masuk ke M.ATK pada Hero Qi', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Sapphire & Ruby Adaptif', detail: 'Sapphire (ATK% + SkillDMG) & Ruby (ATK% + CritDMG + True DMG 3× Ruby) 100% Adaptif', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'pDef',
    name: 'P.DEF (Zirah Fisik)',
    color: '#34d399',
    category: 'core',
    formula: 'Mitigasi standar RPG menahan serangan Fisik musuh: P.DEF / (P.DEF + SkalaMusuh). Ketiga Pelindung (Kael, Tie Shan, Zhen Wu) memiliki P.DEF & M.DEF seimbang.',
    enemyCounter: 'Penetrasi Zirah Musuh Fisik',
    effectiveCapLabel: 'Diminishing alami (maks ~82% mitigasi)',
    overstackBenefit: 'Helm, Zirah, Perisai, Reforge DEF% Universal, & Batu Jade/Amethyst menaikkan P.DEF & M.DEF sekaligus.',
    priorityRoles: ['tank', 'fighter'],
    sources: [
      { label: 'Helm, Zirah & Perisai', detail: 'Slot utama DEF tinggi + Gacha sub-stat DEF% Universal', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Jade & Segel Dinding Besi', detail: 'Jade memberi HP% + DEF% Universal + Blokir%; 3× Jade = +5% Mitigasi Semua', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'mDef',
    name: 'M.DEF (Ketahanan Qi)',
    color: '#c084fc',
    category: 'core',
    formula: 'Mitigasi standar RPG menahan serangan Qi/Magic musuh: M.DEF / (M.DEF + SkalaMusuh). Ketiga Pelindung memiliki P.DEF & M.DEF seimbang.',
    enemyCounter: 'Penetrasi Qi Musuh Magic',
    effectiveCapLabel: 'Diminishing alami (maks ~82% mitigasi)',
    overstackBenefit: 'Jimat, Kipas Giok, Reforge DEF% Universal, & Batu Jade/Amethyst menjaga ketahanan Qi & Fisik secara seimbang!',
    priorityRoles: ['tank', 'support', 'controller'],
    sources: [
      { label: 'Jimat & Kipas Giok', detail: 'Slot utama M.DEF tinggi + Gacha sub-stat DEF% Universal', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Batu Amethyst & Segel Roh Suci', detail: 'Amethyst memberi DEF% Universal + Healing+%; 3× Amethyst = +10% Heal/Perisai +4% Mitigasi', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'trueDmg',
    name: 'True DMG (Damage Murni — Langka)',
    color: '#f43f5e',
    category: 'offense',
    formula: 'Menembus P.DEF, M.DEF, dan Reduksi DMG musuh 100% langsung ke Perisai & HP. Tidak muncul di Gacha Sub-Stat!',
    enemyCounter: 'Hanya ditahan oleh Perisai & HP Maksimum',
    effectiveCapLabel: 'Terbatas pada mekanik khusus & Segel Pembantai 3× Ruby (maks +20% Adaptif)',
    overstackBenefit: 'Hadir pada Eksekusi Vex/Lin Ying (<40% HP), Pemecah Zirah Long Di, Duri Tie Shan, & Formasi 3× Ruby (100% Adaptif untuk Hero Fisik maupun Qi!).',
    priorityRoles: ['assassin', 'fighter', 'breaker'],
    sources: [
      { label: 'Jurus Khusus & Segel 3× Ruby', detail: 'Pasang 3× Ruby di gear T4–T5 untuk Segel Pembantai (+5% True DMG Adaptif Fisik/Qi)', navTab: 'forge', forgeSubTab: 'socket' },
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
      { label: 'Sepatu & Batu Onyx', detail: 'Sepatu memberi SPD datar; Onyx & Segel Kilat Bayangan memberi SPD + AGI%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Gacha Sub-Stat (Sepatu & Cincin)', detail: 'Roll SPD pada Sepatu, Cincin, atau Senjata cepat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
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
      { label: 'Belati Kembar & Batu Ruby/Onyx', detail: 'Sumber Crit DMG besar untuk Pembunuh & Pejuang/Penghancur', navTab: 'forge', forgeSubTab: 'craft' },
      { label: 'Gacha Sub-Stat & Pil Pedang', detail: 'Roll Crit DMG% (T5 SSS 18–19%) pada Senjata, Cincin & Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
    ],
  },
  {
    key: 'armorPen',
    name: 'Penetrasi Zirah',
    color: '#fb7185',
    category: 'offense',
    formula: 'Penetrasi Mentah mengurangi Zirah musuh dulu sebagai bantalan; kelebihan di atas Zirah memicu bonus Retak Zirah (maks +25%), sementara penetrasi DEF efektif maks 85%.',
    enemyCounter: 'Zirah / Reduksi DMG Musuh (T5: 35%, Abyss: 45%)',
    effectiveCapLabel: 'DEF Pen Efektif Maks 85% (Raw >85% tetap bantu bantalan Zirah)',
    overstackBenefit: 'Menumpuk 100%–125% menembus Zirah tebal Boss & tetap memicu bonus Shatter maksimal.',
    priorityRoles: ['assassin', 'breaker', 'fighter'],
    sources: [
      { label: 'Batu Sapphire, Onyx & Sub-Stat', detail: 'Sapphire/Onyx T3–T5 & roll Penetrasi pada Senjata/Cincin', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Segel Pemutus Mantra & Kitab', detail: 'Formasi Segel 3-Socket + Awakening Merah Pembunuh/Pejuang', navTab: 'forge', forgeSubTab: 'socket' },
    ],
  },
  {
    key: 'bossDmg',
    name: 'Boss DMG (Non-CP)',
    color: '#f59e0b',
    category: 'offense',
    formula: 'Bonus pengali damage situasional khusus melawan Boss Dungeon, Menara Abyss, Raid, dan World Boss (bernilai 0 CP agar CP Arena 6v6 tetap adil).',
    enemyCounter: 'Tidak berlaku pada kroco biasa & Arena 6v6',
    effectiveCapLabel: 'Tanpa Cap Mati · 0 CP (Situasional)',
    overstackBenefit: 'Sangat efektif untuk mengejar rekor 60 detik World Boss & Raid Mingguan.',
    priorityRoles: ['breaker', 'assassin', 'fighter'],
    sources: [
      { label: 'Senjata & Pasif Awakening ★2–★10', detail: 'Base stat Tongkat/Tombak/Belati & pasif Boss DMG Hero', navTab: 'heroes' },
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
    effectiveCapLabel: 'Hard Cap Efektif 75% di battle (anti-kebal mutlak)',
    overstackBenefit: 'Menumpuk Reduksi hingga 95%–115% pada Pelindung tetap bernilai penuh untuk menahan Boss dengan Penetrasi 30–40%!',
    priorityRoles: ['tank', 'support', 'fighter'],
    sources: [
      { label: 'Perisai & Zirah + Gacha', detail: 'Perisai T1–T5 & sub-stat Reduksi pada Armor/Helm/Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
      { label: 'Sinergi Benteng Ganda & Pil Giok', detail: 'Sinergi 2+ Pelindung (+6% Reduksi) & Pil Giok Permanen', navTab: 'heroes' },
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
      { label: 'Tongkat Qi & Batu Sapphire', detail: 'INT tinggi + Sapphire & Segel Aliran Deras mengangkat Skill DMG%', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Kitab Seni Dalam & Jimat', detail: 'Kitab Penghancur + roll Skill DMG% pada Jimat di Reforge Potensi', navTab: 'forge', forgeSubTab: 'reforge' },
    ],
  },
  {
    key: 'healingPowerPct',
    name: 'Healing Power%',
    color: '#4ade80',
    category: 'tactical',
    formula: 'Mengalikan seluruh pemulihan HP & kapasitas Perisai Overheal milik Tabib.',
    enemyCounter: 'Anti-Heal Musuh',
    effectiveCapLabel: 'Tanpa Cap Mati (CP soft-cap 260%)',
    overstackBenefit: 'Memastikan Overheal Tabib rutin membentuk Perisai 35% Max HP untuk seluruh regu (khusus Lyra & Hua Ling; Bing Xin tidak fokus Healing+).',
    priorityRoles: ['support'],
    sources: [
      { label: 'Kipas Giok & Batu Amethyst', detail: 'SPI tinggi + Amethyst & Segel Roh Suci mendorong Healing Power% & DEF Universal', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Kitab Tabib & Jimat', detail: 'Kitab Embun Kelopak Abadi + roll Healing Power% pada Jimat', navTab: 'forge', forgeSubTab: 'reforge' },
    ],
  },
  {
    key: 'effectAccPct',
    name: 'Akurasi Efek%',
    color: '#2dd4bf',
    category: 'tactical',
    formula: '0–120% memperkuat 4 tingkat Retak Zirah, Vulnerability, Freeze, Silence & Curi Qi. Kelebihan >120% (s/d 240%) otomatis dikonversi jadi +0,5% Skill DMG (maks +60%) & +0,2% Penetrasi (maks +24%)!',
    enemyCounter: 'Ketahanan Kontrol Boss (hingga 55%)',
    effectiveCapLabel: 'CC Maks 120% · >120% Konversi → +Skill DMG & +Penetrasi',
    overstackBenefit: 'Tidak pernah rugi! Kelebihan di atas 120% (Resonansi Segel) otomatis menaikkan Skill DMG, Penetrasi, & CP secara nyata di pertarungan.',
    priorityRoles: ['controller'],
    sources: [
      { label: 'Suling Segel & Batu Topaz', detail: 'Suling Segel + Topaz & Segel Pengendali Takdir / Pemutus Mantra', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Kitab Pengendali & Helm/Cincin', detail: 'Kitab Pengendali + roll Akurasi Efek% pada Helm/Cincin (aman overstack hingga 240%)', navTab: 'forge', forgeSubTab: 'reforge' },
    ],
  },
  {
    key: 'qiGainPct',
    name: 'Isi Qi%',
    color: '#c084fc',
    category: 'tactical',
    formula: '0–120% mempercepat pengisian Bar Qi (0 → 100). Kelebihan >120% (s/d 220%) otomatis dikonversi jadi +0,4% Healing Power (Tabib) atau +0,4% Skill DMG (Role lain, maks +40%)!',
    enemyCounter: 'Curi Qi (Qi Drain) & Silence Lawan',
    effectiveCapLabel: 'Isi Qi Maks 120% · >120% Konversi → +Skill DMG / +Healing',
    overstackBenefit: 'Aliran Qi Berlebih menjaga build Topaz tetap bernilai penuh tanpa stat terbuang.',
    priorityRoles: ['support', 'breaker', 'controller'],
    sources: [
      { label: 'Batu Topaz & Gacha Isi Qi%', detail: 'Topaz T1–T5 & roll Isi Qi% pada Cincin/Jimat', navTab: 'forge', forgeSubTab: 'socket' },
      { label: 'Pusaka Lonceng Giok', detail: 'Memberi +15 Qi & Perisai Tim tiap 14 detik', navTab: 'heroes' },
    ],
  },
];

export const ROLE_BUILD_GUIDES: RoleBuildGuide[] = [
  {
    roleId: 'tank',
    title: 'Pelindung (Seimbang P.DEF & M.DEF · 2 Fisik / 1 Qi)',
    color: '#38bdf8',
    primaryAttr: 'vit',
    weaponClass: 'shieldblade',
    weaponName: 'Perisai & Pedang Berat (Adaptif Fisik/Qi)',
    recommendedSubStats: ['VIT% (maks 2×)', 'DEF% Universal', 'Reduksi% & Blokir%', 'HealRecv% & Regen HP'],
    recommendedGems: ['3× Jade (Segel Dinding Besi — DEF/Blokir/Mitigasi)', '2× Jade + Amethyst (Segel Keseimbangan)'],
    coreStatsFocus: 'VIT · P.DEF & M.DEF Seimbang · Reduksi · HealRecv · Kitab Benteng/Duri',
    formationTip: 'Kael = Perisai Tim + AoE Guard; Tie Shan = Self-Heal + Duri (cocok bersama Bing Xin tanpa healer murni!); Zhen Wu (Qi) = Dispel Buff Boss & -ATK!',
  },
  {
    roleId: 'assassin',
    title: 'Pembunuh (2 Fisik · 1 Qi AoE)',
    color: '#c084fc',
    primaryAttr: 'agi',
    weaponClass: 'twin_daggers',
    weaponName: 'Belati Kembar (Adaptif: Vex/Lin Ying Fisik · Yue Ying Qi)',
    recommendedSubStats: ['AGI%', 'ATK% Universal', 'CRIT% & Crit DMG%', 'Penetrasi Zirah%'],
    recommendedGems: ['Ruby + 2× Onyx (Segel Eksekutor — 100% Adaptif Fisik/Qi!)', '3× Ruby (Segel Pembantai True DMG Adaptif)'],
    coreStatsFocus: 'ATK Adaptif · AGI · SPD · CRIT 130%+ · Crit DMG · Penetrasi',
    formationTip: 'Vex = Eksekusi True DMG Boss; Lin Ying = Pemburu HP terendah & Kill-Reset; Yue Ying (Qi) = AoE Kipas + Shield Pierce menembus Perisai Boss!',
  },
  {
    roleId: 'breaker',
    title: 'Penghancur (Murni Qi · 3 Qi)',
    color: '#fb7185',
    primaryAttr: 'int',
    weaponClass: 'spirit_staff',
    weaponName: 'Tongkat Qi (M.ATK / INT / Skill DMG)',
    recommendedSubStats: ['INT%', 'ATK% Universal', 'Skill DMG% & Boss DMG%', 'Isi Qi% & Crit DMG%'],
    recommendedGems: ['3× Sapphire (Segel Badai Qi — AoE & Reaksi)', '2× Sapphire + Topaz (Segel Aliran Deras) atau 3× Ruby (True DMG)'],
    coreStatsFocus: 'M.ATK · INT · Skill DMG% · Boss DMG% · Isi Qi% · Reaksi Qi ×1,32',
    formationTip: 'Mo Yan = Nuker Tunggal + Ignore M.DEF & Shield-Shatter; Aurelia = AoE Petir + +Qi/target; Su Yan = AoE Burn DoT + Detonate!',
  },
  {
    roleId: 'support',
    title: 'Tabib & Penopang (2 Qi · 1 Fisik Buffer)',
    color: '#34d399',
    primaryAttr: 'spi',
    weaponClass: 'jade_fan',
    weaponName: 'Kipas Giok (Adaptif: Lyra/Hua Ling Qi · Bing Xin Fisik)',
    recommendedSubStats: ['SPI%', 'Healing Power%', 'Isi Qi%', 'DEF% Universal / HP% / Reduksi%'],
    recommendedGems: ['3× Amethyst (Segel Roh Suci)', '2× Amethyst + Topaz (Segel Tabib Abadi)'],
    coreStatsFocus: 'SPI · Healing Power% · Isi Qi% · DEF Universal · HP',
    formationTip: 'Lyra = Burst Heal + Overheal Perisai + Darurat <45%; Hua Ling = Cleanse + HoT + Baterai Qi + potong CD S2; Bing Xin (Fisik) = Buffer ATK/Crit/Pen + Vulnerability!',
  },
  {
    roleId: 'fighter',
    title: 'Pejuang (2 Fisik · 1 Qi Berserk)',
    color: '#fb923c',
    primaryAttr: 'str',
    weaponClass: 'dragon_glaive',
    weaponName: 'Tombak Naga (Adaptif: Shen Lei/Long Di Fisik · Lei Gang Qi)',
    recommendedSubStats: ['STR%', 'ATK% Universal', 'Lifesteal%', 'Penetrasi% / HP%'],
    recommendedGems: ['3× Ruby (Segel Pembantai True DMG Adaptif)', 'Ruby + Jade + Topaz (Segel Pendekar Tangguh — 100% Adaptif!)'],
    coreStatsFocus: 'ATK Adaptif · STR · HP · Lifesteal · Penetrasi',
    formationTip: 'Shen Lei = Off-Tank Cleave + Perisai <50% HP; Long Di = Armor Crush + True %MaxHP Boss; Lei Gang (Qi) = AoE Berserk + Undying 3 detik!',
  },
  {
    roleId: 'controller',
    title: 'Pengendali (2 Qi · 1 Fisik Disruptor)',
    color: '#2dd4bf',
    primaryAttr: 'int',
    weaponClass: 'seal_flute',
    weaponName: 'Suling Segel (Adaptif: Qing Yun/Xue Ling Qi · Mei Zhu Fisik)',
    recommendedSubStats: ['INT%', 'ATK% Universal', 'Akurasi Efek%', 'SPD & Isi Qi%'],
    recommendedGems: ['3× Topaz (Segel Pengendali Takdir)', 'Sapphire + Topaz + Onyx (Segel Pemutus Mantra — 100% Adaptif!)'],
    coreStatsFocus: 'ATK Adaptif · INT · Akurasi Efek 65%+ · SPD · Isi Qi%',
    formationTip: 'Qing Yun = AoE Dual Shred (-P.DEF/-M.DEF) + Vulnerability; Xue Ling = AoE Freeze + Bonus Beku; Mei Zhu (Fisik) = Qi Drain + Silence penunda Ult Boss!',
  },
];

const PRIMARY_KEY_SET = new Set<string>(['vit', 'str', 'agi', 'int', 'spi']);

export function resolveStatGuideTarget(statKey?: string): { tab: StatGuideTab; highlightKey: string } {
  if (!statKey || statKey === 'contracts') {
    return { tab: 'contracts', highlightKey: '' };
  }
  if (statKey === 'builds') {
    return { tab: 'builds', highlightKey: '' };
  }
  if (PRIMARY_KEY_SET.has(statKey)) {
    return { tab: 'primary', highlightKey: statKey };
  }
  if (COMBAT_STAT_GUIDES.some((g) => g.key === statKey)) {
    return { tab: 'combat', highlightKey: statKey };
  }
  return { tab: 'contracts', highlightKey: '' };
}

// ============================================================================
// v3.5.8 PURE ROLE & HERO RECOMMENDATION ENGINE
// ============================================================================

const ALL_ROLE_IDS: HeroRoleId[] = ['tank', 'assassin', 'breaker', 'support', 'fighter', 'controller'];

export const ROLE_IDEAL_SUBSTAT_PRIORITY: Record<HeroRoleId, SubStat['key'][]> = {
  tank: ['vitPct', 'defPct', 'dmgRed', 'hpPct', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'qiGainPct', 'spd', 'effectAccPct'],
  assassin: ['agiPct', 'atkPct', 'critDmg', 'crit', 'armorPen', 'bossDmg', 'spd', 'eva', 'acc', 'qiGainPct', 'hpPct', 'dmgRed', 'defPct', 'hpRegenPct'],
  breaker: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg', 'bossDmg', 'armorPen', 'qiGainPct', 'crit', 'spd', 'acc', 'hpPct', 'dmgRed', 'defPct', 'healingReceivedPct'],
  support: ['spiPct', 'healingPowerPct', 'qiGainPct', 'spd', 'defPct', 'hpPct', 'dmgRed', 'healingReceivedPct', 'hpRegenPct', 'effectAccPct', 'atkPct'],
  fighter: ['strPct', 'atkPct', 'lifesteal', 'armorPen', 'critDmg', 'crit', 'bossDmg', 'hpPct', 'dmgRed', 'defPct', 'hpRegenPct', 'spd', 'acc'],
  controller: ['intPct', 'effectAccPct', 'atkPct', 'qiGainPct', 'spd', 'acc', 'skillDmgPct', 'armorPen', 'hpPct', 'dmgRed', 'defPct', 'eva'],
};

export interface HeroBuildProfile {
  heroId: string;
  archetypeSummary: string;
  statBreakpoints: string;
  subStatPriority: SubStat['key'][];
  bestInnerArtId: string;
  altInnerArtId?: string;
  bestGemFormationIds: GemFormationId[];
  synergyHeroIds: string[];
  synergyNote: string;
  adaptiveNote?: string;
}

export interface TeamCompGuide {
  id: string;
  name: string;
  modeTag: string;
  color: string;
  heroIds: string[];
  synergySummary: string;
  whyItWorks: string;
}

/**
 * Per-Hero Skill-Aligned Build Profiles for all 18 Heroes (v3.6.2c — plug-and-play for v3.7+ Heroes!).
 * Drives HeroScreen build cards, ReforgeStation per-Hero presets, and StatGuideModal 18-Hero guide.
 */
export const HERO_BUILD_PROFILES: HeroBuildProfile[] = [
  // --- 3 TANKS (Pelindung) ---
  {
    heroId: 'kael',
    archetypeSummary: 'Perisai Tim (%Max HP) + AoE Guard 35%',
    statBreakpoints: 'HP & VIT tinggi · Reduksi ≥95% · Isi Qi 60–100%',
    subStatPriority: ['vitPct', 'hpPct', 'defPct', 'dmgRed', 'qiGainPct', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'spd'],
    bestInnerArtId: 'ia_tank_aegis',
    altInnerArtId: 'ia_tank_dispel',
    bestGemFormationIds: ['seal_iron_wall', 'seal_equilibrium'],
    synergyHeroIds: ['lyra', 'aurelia', 'qing_yun'],
    synergyNote: 'Double Shield bersama Lyra & inti Naga Kaisar 4/6 bersama Aurelia + Qing Yun.',
  },
  {
    heroId: 'tie_shan',
    archetypeSummary: 'Tank Mandiri Self-Heal 30% + Pantul Duri %DEF True DMG',
    statBreakpoints: 'DEF & VIT maks · Blokir ≥65% · Heal Masuk tinggi',
    subStatPriority: ['defPct', 'vitPct', 'hpPct', 'healingReceivedPct', 'blockPct', 'dmgRed', 'hpRegenPct', 'qiGainPct', 'spd'],
    bestInnerArtId: 'ia_tank_thorns',
    altInnerArtId: 'ia_tank_aegis',
    bestGemFormationIds: ['seal_iron_wall', 'seal_equilibrium'],
    synergyHeroIds: ['bing_xin', 'hua_ling', 'long_di'],
    synergyNote: 'Self-Heal deras membuatnya pasangan ideal Bing Xin (tanpa butuh healer murni!).',
  },
  {
    heroId: 'zhen_wu',
    archetypeSummary: 'Tank Qi Dispel Self-Buff Boss + Pelemah -24% ATK Boss',
    statBreakpoints: 'VIT & DEF seimbang · Isi Qi 70–110% · SPD cukup cepat',
    subStatPriority: ['vitPct', 'defPct', 'dmgRed', 'qiGainPct', 'spd', 'hpPct', 'blockPct', 'healingReceivedPct', 'effectAccPct'],
    bestInnerArtId: 'ia_tank_dispel',
    altInnerArtId: 'ia_tank_aegis',
    bestGemFormationIds: ['seal_equilibrium', 'seal_iron_wall'],
    synergyHeroIds: ['mo_yan', 'bing_xin', 'mei_zhu'],
    synergyNote: 'Pilar Gerhana 4/6 anti-Boss: lucuti buff Boss sebelum Mei Zhu menguras Qi Boss.',
    adaptiveNote: 'Jalur Qi · P.DEF & M.DEF seimbang (tetap pakai Perisai Adaptif).',
  },

  // --- 3 FIGHTERS (Pejuang) ---
  {
    heroId: 'shen_lei',
    archetypeSummary: 'Off-Tank Cleave Fisik + Perisai Pribadi <50% HP + Retak P.DEF',
    statBreakpoints: 'STR & HP seimbang · Lifesteal ≥25% · Reduksi 55%+',
    subStatPriority: ['strPct', 'hpPct', 'atkPct', 'lifesteal', 'dmgRed', 'armorPen', 'defPct', 'hpRegenPct', 'crit', 'spd'],
    bestInnerArtId: 'ia_fgt_vanguard',
    altInnerArtId: 'ia_fgt_fury',
    bestGemFormationIds: ['seal_warlord', 'seal_slaughter'],
    synergyHeroIds: ['kael', 'aurelia', 'qing_yun'],
    synergyNote: 'Menjaga garis depan bersama Kael & aktifkan Faksi Naga Kaisar 4/6.',
  },
  {
    heroId: 'long_di',
    archetypeSummary: 'Penghancur Zirah Tunggal (-38% P.DEF) + True DMG %Max HP Boss',
    statBreakpoints: 'STR & ATK tinggi · Penetrasi 90%+ · CRIT 100%+',
    subStatPriority: ['strPct', 'atkPct', 'armorPen', 'crit', 'critDmg', 'bossDmg', 'lifesteal', 'hpPct', 'dmgRed', 'defPct'],
    bestInnerArtId: 'ia_fgt_crush',
    altInnerArtId: 'ia_fgt_fury',
    bestGemFormationIds: ['seal_slaughter', 'seal_executor'],
    synergyHeroIds: ['vex', 'lin_ying', 'bing_xin'],
    synergyNote: 'Armor Crush -38% P.DEF membuka jalan bagi burst Fisik Vex & Lin Ying.',
  },
  {
    heroId: 'lei_gang',
    archetypeSummary: 'Pejuang Qi AoE Berserk (+45% DMG sekarat) + Undying 3 detik',
    statBreakpoints: 'STR% (→M.ATK) + ATK% · Crit DMG & CRIT tinggi · Lifesteal',
    subStatPriority: ['strPct', 'atkPct', 'critDmg', 'crit', 'lifesteal', 'armorPen', 'hpPct', 'bossDmg', 'dmgRed', 'defPct'],
    bestInnerArtId: 'ia_fgt_fury',
    altInnerArtId: 'ia_fgt_vanguard',
    bestGemFormationIds: ['seal_slaughter', 'seal_qi_storm'],
    synergyHeroIds: ['bing_xin', 'zhen_wu', 'mo_yan'],
    synergyNote: 'Berserk + Undying bersinar bersama Bing Xin & inti Gerhana 4/6 tanpa overheal penuh.',
    adaptiveNote: 'Jalur Qi (M.ATK): STR% di Tombak Naga otomatis mengalir penuh ke M.ATK!',
  },

  // --- 3 ASSASSINS (Pembunuh) ---
  {
    heroId: 'vex',
    archetypeSummary: 'Eksekutor Tunggal Fisik 650% P.ATK + True DMG (<40% HP)',
    statBreakpoints: 'CRIT 130–150% (overflow→CritDMG) · Penetrasi 100%+ · Crit DMG tinggi',
    subStatPriority: ['agiPct', 'atkPct', 'crit', 'critDmg', 'armorPen', 'bossDmg', 'spd', 'eva', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_ass_execute',
    altInnerArtId: 'ia_ass_eagle',
    bestGemFormationIds: ['seal_executor', 'seal_slaughter'],
    synergyHeroIds: ['long_di', 'bing_xin', 'qing_yun'],
    synergyNote: 'Kombo mematikan vs Boss tunggal setelah Long Di / Qing Yun meretakkan zirah.',
  },
  {
    heroId: 'lin_ying',
    archetypeSummary: 'Pemburu HP Terendah + Tanda Maut (+18% Vuln) + Kill-Reset CD',
    statBreakpoints: 'CRIT 130%+ · Crit DMG & ATK tinggi · SPD tinggi untuk panen kill',
    subStatPriority: ['agiPct', 'atkPct', 'critDmg', 'crit', 'spd', 'armorPen', 'eva', 'bossDmg', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_ass_eagle',
    altInnerArtId: 'ia_ass_execute',
    bestGemFormationIds: ['seal_executor', 'seal_shadow_flash'],
    synergyHeroIds: ['aurelia', 'su_yan', 'kael'],
    synergyNote: 'AoE Aurelia/Su Yan melemahkan wave kroco sehingga Lin Ying terus memicu Kill-Reset!',
  },
  {
    heroId: 'yue_ying',
    archetypeSummary: 'Pembunuh Qi AoE Kipas + 55% Shield Pierce (tembus langsung ke HP)',
    statBreakpoints: 'AGI% (→M.ATK) + ATK% · CRIT 130%+ · Crit DMG & SPD tinggi',
    subStatPriority: ['agiPct', 'atkPct', 'crit', 'critDmg', 'spd', 'armorPen', 'eva', 'bossDmg', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_ass_pierce',
    altInnerArtId: 'ia_ass_eagle',
    bestGemFormationIds: ['seal_executor', 'seal_slaughter'],
    synergyHeroIds: ['mo_yan', 'su_yan', 'hua_ling'],
    synergyNote: 'Counter mutlak Boss berperisai tebal & aktifkan Giok Abadi 4/6 bersama Hua Ling/Su Yan.',
    adaptiveNote: 'Jalur Qi (M.ATK): AGI% di Belati Kembar otomatis mengalir penuh ke M.ATK!',
  },

  // --- 3 BREAKERS (Penghancur) ---
  {
    heroId: 'aurelia',
    archetypeSummary: 'Nuker AoE Qi Petir (+Qi/target) + Retak M.DEF + Burst Window',
    statBreakpoints: 'INT & ATK tinggi · Skill DMG% · Crit DMG · Isi Qi ≤120%',
    subStatPriority: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg', 'qiGainPct', 'crit', 'armorPen', 'bossDmg', 'spd', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_brk_reaction',
    altInnerArtId: 'ia_brk_shatter',
    bestGemFormationIds: ['seal_qi_storm', 'seal_torrent'],
    synergyHeroIds: ['qing_yun', 'hua_ling', 'kael'],
    synergyNote: 'Qi Guntur Aurelia + Qi Embun Qing Yun memicu Reaksi Qi AoE beruntun + Naga 4/6.',
  },
  {
    heroId: 'mo_yan',
    archetypeSummary: 'Nuker Tunggal Qi 650% M.ATK + Ignore 25% M.DEF + Shield-Shatter',
    statBreakpoints: 'INT & ATK maks · Skill DMG% · Crit DMG · Boss DMG',
    subStatPriority: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg', 'bossDmg', 'crit', 'armorPen', 'qiGainPct', 'spd', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_brk_shatter',
    altInnerArtId: 'ia_brk_reaction',
    bestGemFormationIds: ['seal_qi_storm', 'seal_slaughter'],
    synergyHeroIds: ['qing_yun', 'bing_xin', 'zhen_wu'],
    synergyNote: 'Penghancur Boss & Perisai terkuat — padukan dengan Dual Shred Qing Yun + Buff Bing Xin.',
  },
  {
    heroId: 'su_yan',
    archetypeSummary: 'Penghancur AoE Burn DoT + Detonate Burn + Pengali Reaksi Qi↑',
    statBreakpoints: 'INT & ATK tinggi · Skill DMG% · Isi Qi 80–120% (cepat Detonate)',
    subStatPriority: ['intPct', 'atkPct', 'skillDmgPct', 'qiGainPct', 'bossDmg', 'critDmg', 'armorPen', 'crit', 'spd', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_brk_burn',
    altInnerArtId: 'ia_brk_reaction',
    bestGemFormationIds: ['seal_qi_storm', 'seal_torrent'],
    synergyHeroIds: ['xue_ling', 'yue_ying', 'hua_ling'],
    synergyNote: 'Embun (Xue Ling/Yue Ying) + Bara (Su Yan) memicu reaksi ledakan besar + Giok Abadi 4/6.',
  },

  // --- 3 CONTROLLERS (Pengendali) ---
  {
    heroId: 'qing_yun',
    archetypeSummary: 'AoE Dual Shred (-42% P/M.DEF) + Vulnerability +22% + Burst Window',
    statBreakpoints: 'Akurasi Efek ≥120% (>120% konversi→Skill DMG & Pen!) · SPD & Isi Qi tinggi',
    subStatPriority: ['spd', 'qiGainPct', 'intPct', 'atkPct', 'skillDmgPct', 'effectAccPct', 'armorPen', 'crit', 'hpPct', 'dmgRed', 'defPct'],
    bestInnerArtId: 'ia_ctl_debuff',
    altInnerArtId: 'ia_ctl_echo',
    bestGemFormationIds: ['seal_spellbreaker', 'seal_torrent'],
    synergyHeroIds: ['aurelia', 'mo_yan', 'vex'],
    synergyNote: 'Support debuff paling universal — melipatgandakan damage seluruh DPS Fisik maupun Qi!',
  },
  {
    heroId: 'xue_ling',
    archetypeSummary: 'AoE Freeze/Stun Hard CC 3d + Bonus +30% DMG ke Target Beku',
    statBreakpoints: 'Akurasi Efek 100–120% (wajib tembus resist Boss!) · SPD & Isi Qi tinggi',
    subStatPriority: ['effectAccPct', 'spd', 'qiGainPct', 'intPct', 'atkPct', 'skillDmgPct', 'acc', 'hpPct', 'dmgRed', 'defPct'],
    bestInnerArtId: 'ia_ctl_echo',
    altInnerArtId: 'ia_ctl_debuff',
    bestGemFormationIds: ['seal_fate_weaver', 'seal_spellbreaker'],
    synergyHeroIds: ['su_yan', 'hua_ling', 'aurelia'],
    synergyNote: 'Ratu kontrol wave Menara Abyss & Raid — Hua Ling mempercepat spam Freeze S2/Ult!',
  },
  {
    heroId: 'mei_zhu',
    archetypeSummary: 'Pengendali Fisik Tunggal: Curi 48 Qi Boss + Silence 4,5d + Slow',
    statBreakpoints: 'SPD tinggi · Isi Qi 80–120% · Akurasi Efek 90–120% · ATK%/CRIT/Pen',
    subStatPriority: ['spd', 'qiGainPct', 'atkPct', 'effectAccPct', 'intPct', 'armorPen', 'crit', 'acc', 'hpPct', 'dmgRed'],
    bestInnerArtId: 'ia_ctl_siphon',
    altInnerArtId: 'ia_ctl_debuff',
    bestGemFormationIds: ['seal_spellbreaker', 'seal_fate_weaver'],
    synergyHeroIds: ['zhen_wu', 'mo_yan', 'vex'],
    synergyNote: 'Kunci Boss tunggal agar gagal melancarkan Ultimate + pilar Gerhana 4/6.',
    adaptiveNote: 'Jalur Fisik (P.ATK): INT% di Suling Segel otomatis mengalir penuh ke P.ATK!',
  },

  // --- 3 SUPPORTS (Tabib & Penopang) ---
  {
    heroId: 'lyra',
    archetypeSummary: 'Burst Heal 44% + Overheal Perisai 35% + Heal Darurat <45% HP',
    statBreakpoints: 'SPI & Healing+ tinggi · Isi Qi 80–120% · DEF/HP tahan AoE',
    subStatPriority: ['spiPct', 'healingPowerPct', 'qiGainPct', 'hpPct', 'defPct', 'dmgRed', 'spd', 'healingReceivedPct'],
    bestInnerArtId: 'ia_sup_overheal',
    altInnerArtId: 'ia_sup_battery',
    bestGemFormationIds: ['seal_sacred_spirit', 'seal_immortal_healer'],
    synergyHeroIds: ['kael', 'aurelia', 'qing_yun'],
    synergyNote: 'Kombo paling aman di Abyss tinggi bersama Kael (Perisai + Overheal + Naga 4/6).',
  },
  {
    heroId: 'hua_ling',
    archetypeSummary: 'Baterai +26 Qi Tim + Cleanse Debuff + HoT Regen + Pangkas CD S2 (-2d)',
    statBreakpoints: 'SPD & Isi Qi 90–120% · SPI & Healing+ · DEF/HP bertahan',
    subStatPriority: ['spd', 'qiGainPct', 'spiPct', 'healingPowerPct', 'defPct', 'hpPct', 'dmgRed', 'healingReceivedPct'],
    bestInnerArtId: 'ia_sup_battery',
    altInnerArtId: 'ia_sup_overheal',
    bestGemFormationIds: ['seal_immortal_healer', 'seal_sacred_spirit'],
    synergyHeroIds: ['aurelia', 'su_yan', 'xue_ling'],
    synergyNote: 'Mesin spam Ultimate untuk tim AoE Qi & inti Giok Abadi 4/6.',
  },
  {
    heroId: 'bing_xin',
    archetypeSummary: 'Buffer Ofensif Fisik: ATK +30%, CritDMG +38%, Pen +18%, Vuln +25%',
    statBreakpoints: 'SPD tinggi · Isi Qi 90–120% · DEF/HP/Reduksi (TIDAK perlu Healing+!)',
    subStatPriority: ['spd', 'qiGainPct', 'defPct', 'hpPct', 'dmgRed', 'spiPct', 'effectAccPct', 'atkPct', 'healingReceivedPct'],
    bestInnerArtId: 'ia_sup_hymn',
    altInnerArtId: 'ia_sup_battery',
    bestGemFormationIds: ['seal_immortal_healer', 'seal_fate_weaver'],
    synergyHeroIds: ['tie_shan', 'vex', 'mo_yan', 'lei_gang'],
    synergyNote: 'Heal cuma 18% — pasangkan dengan Tie Shan / Lei Gang untuk speedrun Boss & Gerhana 4/6!',
    adaptiveNote: 'Jalur Fisik: fokus spam S2/Ult buff tim (SPD + Isi Qi + bertahan), bukan Healing Power!',
  },
];

export const HERO_BUILD_PROFILE_MAP = Object.fromEntries(
  HERO_BUILD_PROFILES.map((p) => [p.heroId, p]),
) as Record<string, HeroBuildProfile>;

export function getHeroBuildProfile(heroId: string): HeroBuildProfile | undefined {
  return HERO_BUILD_PROFILE_MAP[heroId];
}

/**
 * Hero-specific Skill-Aligned Sub-Stat recommendations filtered cleanly to any Equipment slot pool.
 * Merges the Hero's custom skill priority FIRST, then their Role's survival priorities — guarantees
 * >= 3 valid keys on every slot so 4/4 Auto-Lock presets always succeed without blind Tank fallbacks!
 */
export function getHeroRecommendedSubStatKeys(
  heroId: string,
  slot: SlotId,
  weaponClass?: WeaponClass,
): SubStat['key'][] {
  const hero = HERO_MAP[heroId];
  const roleId: HeroRoleId = hero?.roleId ?? 'fighter';
  const pool = getSubStatKeysForItem(slot, weaponClass);
  const poolSet = new Set(pool);
  const heroPri = HERO_BUILD_PROFILE_MAP[heroId]?.subStatPriority ?? [];
  const rolePri = ROLE_IDEAL_SUBSTAT_PRIORITY[roleId] ?? ROLE_IDEAL_SUBSTAT_PRIORITY.fighter;
  const merged = Array.from(new Set<SubStat['key']>([...heroPri, ...rolePri]));
  const matched = merged.filter((k) => poolSet.has(k));
  if (matched.length > 0) return matched.slice(0, 5);
  return pool.slice(0, 4);
}

export const TEAM_COMP_GUIDES: TeamCompGuide[] = [
  {
    id: 'comp_naga_allround',
    name: 'Harmoni Naga Kaisar (Serba Guna & Aman)',
    modeTag: 'Abyss · Dungeon · Arena',
    color: '#fbbf24',
    heroIds: ['kael', 'shen_lei', 'lin_ying', 'aurelia', 'qing_yun', 'lyra'],
    synergySummary: 'Harmoni 6 Role + Naga Kaisar 6/6 (+14% ATK/HP, +12% Final DMG, +12% Qi)',
    whyItWorks: 'Double Shield Kael + Lyra sangat aman; Qing Yun Dual Shred + Aurelia AoE Guntur memicu Reaksi Qi & membuka Kill-Reset Lin Ying.',
  },
  {
    id: 'comp_boss_eclipse',
    name: 'Pemburu Boss Gerhana (Rekor 60d World Boss & Raid)',
    modeTag: 'World Boss · Raid Mingguan',
    color: '#c084fc',
    heroIds: ['zhen_wu', 'long_di', 'vex', 'mo_yan', 'mei_zhu', 'bing_xin'],
    synergySummary: 'Harmoni 6 Role + Ordo Gerhana 4/6 (+10% Crit, +15% CritDMG, +10% Pen)',
    whyItWorks: 'Zhen Wu Dispel + Mei Zhu Curi Qi menunda Ult Boss; Long Di Armor Crush + Bing Xin Buff + Vex & Mo Yan nuking tunggal memaksimalkan DPS 60 detik!',
  },
  {
    id: 'comp_jade_wave',
    name: 'Badai Giok Abadi (Sapu Wave & Spam Ultimate)',
    modeTag: 'Menara Abyss · Raid Harian',
    color: '#34d399',
    heroIds: ['tie_shan', 'lei_gang', 'yue_ying', 'su_yan', 'xue_ling', 'hua_ling'],
    synergySummary: 'Harmoni 6 Role + Giok Abadi 4/6 (+10% Isi Qi, +10% Healing+, +10% Reduksi)',
    whyItWorks: 'Hua Ling memangkas CD & menyuntik Qi agar Xue Ling spam Freeze, Su Yan Detonate Burn + Reaksi Embun-Bara, dan Yue Ying menembus Perisai!',
  },
  {
    id: 'comp_no_healer_rush',
    name: 'Serbuan Cepat Tanpa Healer Murni (Tie Shan + Bing Xin)',
    modeTag: 'Speedrun Boss · Arena Ofensif',
    color: '#fb7185',
    heroIds: ['tie_shan', 'long_di', 'vex', 'aurelia', 'qing_yun', 'bing_xin'],
    synergySummary: 'Harmoni 6 Role + Naga 2/6 + Giok 2/6 + Gerhana 2/6',
    whyItWorks: 'Tie Shan bertahan mandiri lewat Self-Heal 30% + Duri, sehingga slot Tabib bisa diisi Bing Xin untuk +30% ATK, +38% CritDMG, & +25% Vulnerability!',
  },
];

const GEM_RECOMMENDED_ROLES: Record<GemKind, HeroRoleId[]> = {
  ruby: ['assassin', 'fighter', 'breaker'],
  sapphire: ['breaker', 'controller', 'fighter'],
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
    if (['atkPct', 'crit', 'critDmg', 'armorPen', 'bossDmg', 'skillDmgPct', 'strPct', 'agiPct', 'intPct', 'lifesteal'].includes(sub.key)) {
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
 * Deterministic Function-Based Adaptive Hero recommendation for each Spirit Gem color (v3.6.2):
 * ALL 6 Spirit Gems use Universal ATK%/DEF% so Physical & Qi Heroes share them cleanly by combat role!
 * - Ruby → Burst & Crit (Pembunuh, Pejuang, Penghancur — Fisik & Qi)
 * - Sapphire → Skill & Penetrasi (Penghancur, Pengendali, Pejuang — Fisik & Qi)
 * - Onyx → Tempo, CRIT & Akurasi (Pembunuh, Pejuang, Pengendali)
 * - Jade → Benteng HP, DEF Seimbang & Blokir (Pelindung, Pejuang)
 * - Amethyst → Tabib, DEF Seimbang & Sustain (Tabib, Pelindung)
 * - Topaz → Kontrol, Baterai Qi & Regen (Pengendali, Tabib, Penghancur)
 */
export function getGemRecommendationPure(
  kind: GemKind,
  heroes: HeroDef[] = HEROES,
): GemRecommendation {
  const roleIds = GEM_RECOMMENDED_ROLES[kind] ?? ['fighter'];
  const roleNames = roleIds.map((r) => ROLE_MAP[r].name);
  const heroNames = roleIds.flatMap((r) => getHeroNamesForRole(r, heroes));
  const previewHeroes = roleIds.flatMap((r) => getHeroNamesForRole(r, heroes).slice(0, 2)).slice(0, 4);
  const roleText = roleNames.join(' · ');
  return {
    kind,
    roleIds,
    roleNames,
    heroNames,
    shortLabel: `Adaptif · ${roleText} (${previewHeroes.join(', ')})`,
    detailLabel: `100% Adaptif Fisik/Qi · ${roleText} • ${heroNames.join(', ')}`,
  };
}
