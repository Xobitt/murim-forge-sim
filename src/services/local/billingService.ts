import {
  HERO_MAP,
  ITEM_ICONS,
  generateBlackMarketOffers,
  getTodayKey,
  getVipTierInfo,
} from '../../core/engine';
import type { BillingProductDef, GameState, JadeShopItemDef, VipTierInfo } from '../../core/types';
import type { IBillingService } from '../types';

export const BILLING_CATALOG: BillingProductDef[] = [
  {
    id: 'jade_pack_1',
    kind: 'jade_pack',
    title: 'Kantong Giok Kecil',
    subtitle: '120 Giok Abadi (+15 Poin Patron)',
    priceIdr: 15000,
    priceLabel: 'Rp 15.000',
    baseJade: 120,
    firstTimeDouble: true,
    vipPoints: 15,
    accentColor: '#34d399',
  },
  {
    id: 'jade_pack_2',
    kind: 'jade_pack',
    title: 'Kotak Giok Pendekar',
    subtitle: '420 Giok Abadi (+50 Poin Patron)',
    priceIdr: 49000,
    priceLabel: 'Rp 49.000',
    baseJade: 420,
    firstTimeDouble: true,
    vipPoints: 50,
    badge: 'POPULER',
    accentColor: '#38bdf8',
  },
  {
    id: 'jade_pack_3',
    kind: 'jade_pack',
    title: 'Peti Giok Tetua',
    subtitle: '1.380 Giok Abadi (+150 Poin Patron)',
    priceIdr: 149000,
    priceLabel: 'Rp 149.000',
    baseJade: 1380,
    firstTimeDouble: true,
    vipPoints: 150,
    badge: 'HEMAT',
    accentColor: '#c084fc',
  },
  {
    id: 'jade_pack_4',
    kind: 'jade_pack',
    title: 'Khazanah Giok Kaisar',
    subtitle: '3.000 Giok Abadi (+300 Poin Patron)',
    priceIdr: 299000,
    priceLabel: 'Rp 299.000',
    baseJade: 3000,
    firstTimeDouble: true,
    vipPoints: 300,
    badge: 'POPULER',
    accentColor: '#fbbf24',
  },
  {
    id: 'jade_pack_5',
    kind: 'jade_pack',
    title: 'Peti Giok Naga Langit',
    subtitle: '7.800 Giok Abadi (+780 Poin Patron)',
    priceIdr: 749000,
    priceLabel: 'Rp 749.000',
    baseJade: 7800,
    firstTimeDouble: true,
    vipPoints: 780,
    badge: 'NILAI +4%',
    accentColor: '#f59e0b',
  },
  {
    id: 'jade_pack_6',
    kind: 'jade_pack',
    title: 'Brankas Giok Sovereign',
    subtitle: '16.000 Giok Abadi (+1.600 Poin Patron)',
    priceIdr: 1499000,
    priceLabel: 'Rp 1.499.000',
    baseJade: 16000,
    firstTimeDouble: true,
    vipPoints: 1600,
    badge: 'TERBAIK',
    accentColor: '#fb7185',
  },
  {
    id: 'monthly_card',
    kind: 'monthly_card',
    title: 'Kartu Bulanan Murim',
    subtitle: 'Langsung 350 Giok + 30 hari surat harian (80 Giok, 1 Tiket Suplai, 2 Batu+)',
    priceIdr: 79000,
    priceLabel: 'Rp 79.000',
    baseJade: 350,
    firstTimeDouble: false,
    vipPoints: 80,
    monthlyDays: 30,
    badge: '30 HARI',
    accentColor: '#fb7185',
  },
  {
    id: 'daily_craft_bundle',
    kind: 'bundle',
    title: 'Bundel Pengrajin Harian',
    subtitle: '60 Giok + 3 Tiket Suplai + 1 Segel Bintang + 2 Api Naga + 2 Hoki',
    priceIdr: 29000,
    priceLabel: 'Rp 29.000',
    baseJade: 60,
    firstTimeDouble: false,
    dailyLimited: true,
    vipPoints: 30,
    bonusTickets: 3,
    bonusStarSeals: 1,
    bonusElixirs: 2,
    badge: 'BUNDEL',
    accentColor: '#f97316',
  },
];

export const JADE_SHOP_CATALOG: JadeShopItemDef[] = [
  {
    id: 'js_star_seal',
    title: 'Segel Pelindung Bintang',
    desc: 'Lindungi item/batu T5 utama saat gagal Ascension.',
    costJade: 180,
    icon: ITEM_ICONS.star_seal,
    tintStarSeal: true,
    dailyLimit: 2,
    kind: 'star_seal',
  },
  {
    id: 'js_gacha_trio',
    title: 'Paket 3 Tiket Paviliun Gacha',
    desc: '1× Segel Pendekar + 1× Gulungan Seni Dalam + 1× Kunci Relik (hemat 60 Giok!).',
    costJade: 420,
    icon: ITEM_ICONS.relic_chest,
    dailyLimit: 2,
    kind: 'gacha_trio',
  },
  {
    id: 'js_stabilizers_5',
    title: '5× Batu Stabilizer',
    desc: '+20% peluang sukses penguatan tingkat tinggi (+10..+90).',
    costJade: 120,
    icon: ITEM_ICONS.stabilizer,
    kind: 'stabilizers_5',
  },
  {
    id: 'js_elixirs',
    title: 'Paket Elixir (3 Api + 3 Hoki)',
    desc: 'Bonus kualitas tempa & drop dungeon melimpah.',
    costJade: 90,
    icon: ITEM_ICONS.dragon_elixir,
    kind: 'elixirs',
  },
  {
    id: 'js_bm_reset',
    title: 'Scroll Reset Black Market',
    desc: 'Segarkan ulang seluruh stok Black Market seketika.',
    costJade: 60,
    icon: '/assets/icons/mat_blueprint_scroll.webp',
    kind: 'bm_reset',
  },
  {
    id: 'js_hero_shard_chest',
    title: 'Peti Pilihan 10× Hero Shard',
    desc: 'Pilih 1 Hero untuk menerima +10 Shard Awakening.',
    costJade: 150,
    icon: ITEM_ICONS.luck_elixir,
    kind: 'hero_shard_choice',
  },
  {
    id: 'js_skill_books_5',
    title: '5× Kitab Jurus Murim',
    desc: 'Tingkatkan level Jurus S1–S3 Hero hingga Lv.10.',
    costJade: 100,
    icon: ITEM_ICONS.skill_book,
    dailyLimit: 3,
    kind: 'skill_books_5',
  },
];

export const localBillingService: IBillingService = {
  getCatalog(): BillingProductDef[] {
    return BILLING_CATALOG;
  },

  getJadeShopCatalog(): JadeShopItemDef[] {
    return JADE_SHOP_CATALOG;
  },

  canPurchaseToday(state: GameState, productId: string, todayKey = getTodayKey()): boolean {
    const prod = BILLING_CATALOG.find((p) => p.id === productId);
    if (!prod) return false;
    // v3.6.1a: Jade Packs & Monthly Card are unrestricted; only Daily Craft Bundle is 1x/day!
    if (!prod.dailyLimited) return true;
    if (!state.dailyTopUpClaims || state.dailyTopUpClaims.dateKey !== todayKey) return true;
    return !state.dailyTopUpClaims.purchasedProductIds.includes(productId);
  },

  getDailyResetCountdown(nowMs = Date.now()) {
    const now = new Date(nowMs);
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const remainingSec = Math.max(0, Math.ceil((nextMidnight.getTime() - nowMs) / 1000));
    const h = Math.floor(remainingSec / 3600);
    const m = Math.floor((remainingSec % 3600) / 60);
    const s = remainingSec % 60;
    return {
      remainingSec,
      label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    };
  },

  getVipInfo(vipPoints = 0): VipTierInfo {
    return getVipTierInfo(vipPoints);
  },

  purchaseProduct(state: GameState, productId: string, todayKey = getTodayKey(), nowMs = Date.now()) {
    const prod = BILLING_CATALOG.find((p) => p.id === productId);
    if (!prod) return { ok: false, error: 'Paket tidak ditemukan.' };

    const claims =
      state.dailyTopUpClaims?.dateKey === todayKey
        ? state.dailyTopUpClaims
        : { dateKey: todayKey, purchasedProductIds: [] };
    if (prod.dailyLimited && claims.purchasedProductIds.includes(productId)) {
      return { ok: false, error: 'Bundel harian ini sudah dibeli hari ini! Reset besok pukul 00:00.' };
    }

    const firstTimeIds = Array.isArray(state.firstTimeTopUpIds) ? state.firstTimeTopUpIds : [];
    const isFirstTime = prod.firstTimeDouble && !firstTimeIds.includes(productId);
    const jadeGained = isFirstTime ? prod.baseJade * 2 : prod.baseJade;
    const nextFirstTime = isFirstTime ? [...firstTimeIds, productId] : firstTimeIds;

    const nextCons = {
      ...state.consumables,
      starSeal: (state.consumables.starSeal ?? 0) + (prod.bonusStarSeals ?? 0),
    };
    const nextPotions = {
      ...state.potions,
      dragon_elixir: (state.potions.dragon_elixir ?? 0) + (prod.bonusElixirs ?? 0),
      luck_elixir: (state.potions.luck_elixir ?? 0) + (prod.bonusElixirs ?? 0),
    };
    const nextTickets = state.relicChest.tickets + (prod.bonusTickets ?? 0);

    let nextState: GameState = {
      ...state,
      jadeCurrency: (state.jadeCurrency ?? 0) + jadeGained,
      vipPoints: (state.vipPoints ?? 0) + prod.vipPoints,
      monthlyPassDaysLeft: (state.monthlyPassDaysLeft ?? 0) + (prod.monthlyDays ?? 0),
      dailyTopUpClaims: prod.dailyLimited
        ? {
            dateKey: todayKey,
            purchasedProductIds: [...claims.purchasedProductIds, productId],
          }
        : claims,
      firstTimeTopUpIds: nextFirstTime,
      consumables: nextCons,
      potions: nextPotions,
      relicChest: { ...state.relicChest, tickets: nextTickets },
      topUpHistory: [
        {
          id: `tu_${nowMs.toString(36)}_${productId}`,
          productId,
          title: prod.title,
          priceIdr: prod.priceIdr,
          jadeGained,
          vipGained: prod.vipPoints,
          at: nowMs,
        },
        ...(state.topUpHistory ?? []).slice(0, 29),
      ],
    };

    // Immediately deliver day-1 Monthly Pass mail if buying monthly card while not yet claimed today
    if (prod.kind === 'monthly_card') {
      const mailCheck = localBillingService.grantMonthlyPassDailyMailIfDue(nextState, todayKey, nowMs);
      nextState = mailCheck.state;
    }

    return { ok: true, state: nextState, product: prod, jadeGained, doubled: isFirstTime };
  },

  buyJadeShopItem(
    state: GameState,
    itemId: string,
    options?: { chosenHeroId?: string; todayKey?: string; nowMs?: number },
  ) {
    const def = JADE_SHOP_CATALOG.find((x) => x.id === itemId);
    if (!def) return { ok: false, error: 'Item Toko Giok tidak ditemukan.' };
    const todayKey = options?.todayKey ?? getTodayKey();
    const nowMs = options?.nowMs ?? Date.now();
    const jade = state.jadeCurrency ?? 0;
    if (jade < def.costJade) {
      return { ok: false, error: `Giok Abadi tidak cukup (butuh ${def.costJade} Giok).` };
    }

    const dailyClaims =
      state.dailyJadeShopClaims?.dateKey === todayKey
        ? state.dailyJadeShopClaims
        : { dateKey: todayKey, counts: {} };
    const boughtToday = dailyClaims.counts[itemId] ?? 0;
    if (def.dailyLimit !== undefined && boughtToday >= def.dailyLimit) {
      return { ok: false, error: `Batas harian (${def.dailyLimit}/${def.dailyLimit}) tercapai! Reset besok.` };
    }

    let next: GameState = {
      ...state,
      jadeCurrency: jade - def.costJade,
      dailyJadeShopClaims: {
        dateKey: todayKey,
        counts: { ...dailyClaims.counts, [itemId]: boughtToday + 1 },
      },
    };

    if (def.kind === 'star_seal') {
      next = { ...next, consumables: { ...next.consumables, starSeal: (next.consumables.starSeal ?? 0) + 1 } };
    } else if (def.kind === 'gacha_trio') {
      next = {
        ...next,
        heroSeals: (next.heroSeals ?? 0) + 1,
        innerArtScrolls: (next.innerArtScrolls ?? 0) + 1,
        relicKeys: (next.relicKeys ?? 0) + 1,
      };
    } else if (def.kind === 'tickets_10') {
      next = { ...next, relicChest: { ...next.relicChest, tickets: next.relicChest.tickets + 10 } };
    } else if (def.kind === 'stabilizers_5') {
      next = { ...next, consumables: { ...next.consumables, stabilizer: (next.consumables.stabilizer ?? 0) + 5 } };
    } else if (def.kind === 'elixirs') {
      next = {
        ...next,
        potions: {
          ...next.potions,
          dragon_elixir: (next.potions.dragon_elixir ?? 0) + 3,
          luck_elixir: (next.potions.luck_elixir ?? 0) + 3,
        },
      };
    } else if (def.kind === 'bm_reset') {
      next = {
        ...next,
        blackMarket: { nextRestockAt: nowMs + 3 * 60 * 1000, offers: generateBlackMarketOffers(next.day) },
      };
    } else if (def.kind === 'hero_shard_choice') {
      const hid = options?.chosenHeroId && HERO_MAP[options.chosenHeroId] ? options.chosenHeroId : 'kael';
      const cur = next.heroAwakening[hid] ?? { stars: 1, shards: 0 };
      next = {
        ...next,
        heroAwakening: { ...next.heroAwakening, [hid]: { ...cur, shards: cur.shards + 10 } },
      };
    } else if (def.kind === 'skill_books_5') {
      next = { ...next, skillBooks: (next.skillBooks ?? 0) + 5 };
    }

    return { ok: true, state: next, item: def };
  },

  grantMonthlyPassDailyMailIfDue(state: GameState, todayKey = getTodayKey(), nowMs = Date.now()) {
    const daysLeft = state.monthlyPassDaysLeft ?? 0;
    if (daysLeft <= 0 || state.monthlyPassLastClaimDate === todayKey) {
      return { state, granted: false };
    }
    const nextDays = Math.max(0, daysLeft - 1);
    const mail = {
      id: `monthly_${todayKey}_${nowMs.toString(36)}`,
      title: `Hadiah Harian Kartu Bulanan (Sisa ${nextDays} hari)`,
      sender: 'Paviliun Giok',
      body: 'Terima kasih telah mendukung Bengkel Murim! Klaim 80 Giok Abadi, 1 Tiket Suplai, dan 2 Batu Penguatan harianmu.',
      createdAt: nowMs,
      claimed: false,
      rewardJade: 80,
      rewardTickets: 1,
      rewardStones: 2,
    };
    return {
      granted: true,
      state: {
        ...state,
        monthlyPassDaysLeft: nextDays,
        monthlyPassLastClaimDate: todayKey,
        inbox: [mail, ...state.inbox],
      },
    };
  },
};
