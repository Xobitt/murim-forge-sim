import type {
  ActiveExpedition,
  ExpeditionLogEntry,
  GameState,
  HeroComputedStats,
  MaterialId,
  SetId,
  SpiritGem,
  SquadId,
  WorldBossState,
} from '../types';
import {
  DUNGEON_MAP,
  EVENT_MAP,
  HEROES,
  HERO_MAP,
  MARKET_EVENTS,
  SETS,
  SLOT_ORDER,
  getActiveBuffEffects,
  getActiveTitle,
  randInt,
  uid,
} from './constants';
import { GEM_KINDS, createGem, getItemEffectiveStats } from './enhance';

export function getHeroAwakeningCost(stars: number): number {
  const table: Record<number, number> = { 1: 5, 2: 12, 3: 24, 4: 40 };
  return table[stars] ?? 999;
}

export function getHeroAwakeningInfo(state: GameState, heroId: string): {
  stars: number;
  shards: number;
  costNext: number;
  statMult: number;
  passiveLabel: string;
  passiveActive: boolean;
  raidSpeedPct: number;
  rareDropPct: number;
  abyssCpPct: number;
  bossDmgPct: number;
} {
  const entry = state.heroAwakening?.[heroId] ?? { stars: 1, shards: 0 };
  const stars = Math.max(1, Math.min(5, entry.stars));
  const statMult = 1 + (stars - 1) * 0.22;
  const active = stars >= 2;
  const bonusScale = stars >= 5 ? 2.0 : stars >= 4 ? 1.5 : stars >= 3 ? 1.25 : 1.0;

  const passiveMap: Record<string, { label: string; raidSpeedPct?: number; rareDropPct?: number; abyssCpPct?: number; bossDmgPct?: number }> = {
    kael: { label: `Durasi Raid -${active ? 12 + bonusScale * 3 : 15}%`, raidSpeedPct: active ? 12 + bonusScale * 3 : 0 },
    vex: { label: `Drop Langka +${active ? 15 + bonusScale * 5 : 20}%`, rareDropPct: active ? 15 + bonusScale * 5 : 0 },
    lyra: { label: `CP Menara +${active ? 10 + bonusScale * 5 : 15}%`, abyssCpPct: active ? 10 + bonusScale * 5 : 0 },
    aurelia: { label: `DMG World Boss +${active ? 14 + bonusScale * 6 : 20}%`, bossDmgPct: active ? 14 + bonusScale * 6 : 0 },
    shen_lei: { label: `DMG World Boss +${active ? 16 + bonusScale * 6 : 22}%`, bossDmgPct: active ? 16 + bonusScale * 6 : 0 },
    yue_ying: { label: `Drop Langka +${active ? 18 + bonusScale * 6 : 24}%`, rareDropPct: active ? 18 + bonusScale * 6 : 0 },
    qing_yun: { label: `Durasi Raid -${active ? 14 + bonusScale * 3 : 17}%`, raidSpeedPct: active ? 14 + bonusScale * 3 : 0 },
    tie_shan: { label: `CP Menara +${active ? 14 + bonusScale * 5 : 19}%`, abyssCpPct: active ? 14 + bonusScale * 5 : 0 },
    xue_ling: { label: `DMG World Boss +${active ? 22 + bonusScale * 8 : 30}%`, bossDmgPct: active ? 22 + bonusScale * 8 : 0 },
    mo_yan: { label: `Durasi Raid -${active ? 18 + bonusScale * 4 : 22}%`, raidSpeedPct: active ? 18 + bonusScale * 4 : 0 },
    bing_xin: { label: `Drop Langka +${active ? 24 + bonusScale * 8 : 32}%`, rareDropPct: active ? 24 + bonusScale * 8 : 0 },
    long_di: { label: `CP Menara +${active ? 20 + bonusScale * 7 : 27}%`, abyssCpPct: active ? 20 + bonusScale * 7 : 0 },
  };
  const p = passiveMap[heroId] ?? { label: '—' };
  return {
    stars,
    shards: entry.shards,
    costNext: getHeroAwakeningCost(stars),
    statMult,
    passiveLabel: p.label,
    passiveActive: active,
    raidSpeedPct: p.raidSpeedPct ?? 0,
    rareDropPct: p.rareDropPct ?? 0,
    abyssCpPct: p.abyssCpPct ?? 0,
    bossDmgPct: p.bossDmgPct ?? 0,
  };
}

export function computeHeroStats(state: GameState, heroId: string): HeroComputedStats {
  const hero = HERO_MAP[heroId];
  const awk = getHeroAwakeningInfo(state, heroId);
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = new Map(state.inventory.map((it) => [it.id, it]));

  let atk = Math.round(hero.baseStats.atk * awk.statMult);
  let def = Math.round(hero.baseStats.def * awk.statMult);
  let hp = Math.round(hero.baseStats.hp * awk.statMult);
  let crit = hero.baseStats.crit;
  let spd = hero.baseStats.spd;
  let bossDmg = awk.bossDmgPct;
  let lifesteal = 0;

  const setCounts: Record<SetId, number> = {
    ironwolf: 0,
    jadesovereign: 0,
    crimsonasura: 0,
    celestialdragon: 0,
    voidphantom: 0,
    primordial: 0,
  };

  SLOT_ORDER.forEach((slot) => {
    const id = loadout[slot];
    if (!id) return;
    const item = itemById.get(id);
    if (!item) return;
    const s = getItemEffectiveStats(item);
    atk += s.atk;
    def += s.def;
    hp += s.hp;
    crit += s.crit;
    spd += s.spd;
    bossDmg += s.bossDmg;
    lifesteal += s.lifesteal;
    setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
  });

  let atkPct = 0;
  let defPct = 0;
  let hpPct = 0;
  let spdPct = 0;
  let critDmgPct = 0;
  let cpMultPct = 0;
  let expeditionSpeedPct = awk.raidSpeedPct;
  let rareDropPct = awk.rareDropPct;
  const activeSets: HeroComputedStats['activeSets'] = [];

  SETS.forEach((setDef) => {
    const count = setCounts[setDef.id] ?? 0;
    if (count <= 0) return;
    const unlockedBonuses = setDef.bonuses.filter((b) => count >= b.pieces);
    unlockedBonuses.forEach((b) => {
      if (b.allStatPct) {
        atkPct += b.allStatPct;
        defPct += b.allStatPct;
        hpPct += b.allStatPct;
        spdPct += b.allStatPct;
      }
      atkPct += b.atkPct ?? 0;
      defPct += b.defPct ?? 0;
      hpPct += b.hpPct ?? 0;
      hp += b.hpFlat ?? 0;
      crit += b.critPct ?? 0;
      critDmgPct += b.critDmgPct ?? 0;
      spd += b.spdPct ?? 0;
      bossDmg += b.bossDmgPct ?? 0;
      lifesteal += b.lifestealPct ?? 0;
      expeditionSpeedPct += b.expeditionSpeedPct ?? 0;
      rareDropPct += b.rareDropPct ?? 0;
      cpMultPct += b.cpMultPct ?? 0;
    });
    activeSets.push({
      setId: setDef.id,
      name: setDef.name,
      count,
      color: setDef.color,
      unlockedBonuses,
    });
  });

  const titleCpPct = getActiveTitle(state)?.cpPct ?? 0;
  atk = Math.round(atk * (1 + atkPct / 100));
  def = Math.round(def * (1 + defPct / 100));
  hp = Math.round(hp * (1 + hpPct / 100));
  spd = Math.round(spd * (1 + spdPct / 100));
  const rawCp =
    atk * 3.1 + def * 2.4 + hp * 0.48 + crit * 6.5 + critDmgPct * 8 + spd * 2.6 + bossDmg * 5.2 + lifesteal * 7.5;
  const cp = Math.round(rawCp * (1 + (titleCpPct + cpMultPct) / 100));

  return { atk, def, hp, crit, spd, bossDmg, lifesteal, expeditionSpeedPct, rareDropPct, cp, activeSets };
}

export function getTotalRosterCp(state: GameState): number {
  return HEROES.reduce((sum, h) => sum + computeHeroStats(state, h.id).cp, 0);
}

export function buildExpedition(
  state: GameState,
  dungeonId: string,
  heroIds: string[],
  useQiPill = false,
  squadId: SquadId = 1,
): ActiveExpedition {
  const dungeon = DUNGEON_MAP[dungeonId];
  let teamCp = 0;
  let speedBonus = 0;
  heroIds.forEach((hid) => {
    const st = computeHeroStats(state, hid);
    teamCp += st.cp;
    speedBonus += st.expeditionSpeedPct;
  });
  const effectiveCp = Math.round(teamCp * (useQiPill ? 1.2 : 1));
  const ratio = effectiveCp / Math.max(1, dungeon.recommendedCp);
  const baseChance = ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53;
  const winChance = Math.max(20, Math.min(99, Math.round(baseChance + (useQiPill ? 25 : 0))));
  const speedMult = state.automation?.raidSpeed === 2 ? 0.5 : 1;
  const durationSec = Math.max(8, Math.round(dungeon.durationSec * (1 - Math.min(0.45, speedBonus / 100)) * speedMult));

  const logs: ExpeditionLogEntry[] = [
    {
      atProgress: 5,
      text: `Regu (${heroIds.map((h) => HERO_MAP[h].name).join(', ')}) memasuki ${dungeon.name}${useQiPill ? ' [Pil Qi +20% CP]' : ''}.`,
      kind: 'info',
    },
    { atProgress: 28, text: dungeon.waves[0], kind: 'info' },
    { atProgress: 56, text: dungeon.waves[1], kind: 'crit' },
    { atProgress: 84, text: dungeon.waves[2], kind: 'boss' },
  ];

  return {
    id: uid('exp'),
    dungeonId,
    squadId,
    heroIds,
    teamCp: effectiveCp,
    winChance,
    startedAt: Date.now(),
    durationMs: durationSec * 1000,
    completed: false,
    usedQiPill: useQiPill,
    logs,
  };
}

export function resolveExpedition(state: GameState, exp: ActiveExpedition): ActiveExpedition {
  if (exp.completed) return exp;
  const dungeon = DUNGEON_MAP[exp.dungeonId];
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const buffs = getActiveBuffEffects(state);
  let rareDropPct = (event.rareDropBonusPct ?? 0) + (buffs.luckActive ? 30 : 0);
  exp.heroIds.forEach((hid) => {
    rareDropPct += computeHeroStats(state, hid).rareDropPct;
  });

  let won = Math.random() * 100 <= exp.winChance;
  if (!won && exp.usedQiPill && exp.winChance >= 60) won = true;

  const rewardMult = (won ? 1 : 0.4) * buffs.lootMult;
  const rewardGold = Math.round(randInt(dungeon.goldMin, dungeon.goldMax) * rewardMult);
  const rewardMaterials: Partial<Record<MaterialId, number>> = {};

  dungeon.drops.forEach((d) => {
    const chance = Math.min(1, d.chance * (1 + rareDropPct / 100));
    if (won ? Math.random() <= chance : Math.random() <= chance * 0.45) {
      rewardMaterials[d.materialId] = Math.max(1, Math.round(randInt(d.min, d.max) * rewardMult));
    }
  });

  // Bonus Hero Shards, Spirit Gems (T2-T3 in T4, T3-T4 in T5!) & Relic Ticket
  const rewardShards: { heroId: string; amount: number }[] = [];
  const rewardGems: SpiritGem[] = [];
  let rewardTickets = 0;
  if (won) {
    const shardChance = Math.min(0.95, 0.35 + dungeon.tier * 0.14 + (buffs.luckActive ? 0.25 : 0));
    if (Math.random() <= shardChance) {
      const hid = exp.heroIds[randInt(0, exp.heroIds.length - 1)] ?? HEROES[0].id;
      rewardShards.push({ heroId: hid, amount: randInt(1, 1 + dungeon.tier) });
    }
    if (dungeon.tier >= 5) {
      const gemChance = Math.min(0.98, 0.65 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.42 ? 4 : 3));
      }
    } else if (dungeon.tier === 4) {
      const gemChance = Math.min(0.95, 0.55 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.45 ? 3 : 2));
      }
    } else {
      const gemChance = Math.min(0.9, 0.22 + dungeon.tier * 0.12 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], dungeon.tier >= 3 ? 2 : 1));
      }
    }
    if (Math.random() <= (buffs.luckActive ? 0.4 : 0.2)) {
      rewardTickets = 1;
    }
  }

  return {
    ...exp,
    completed: true,
    won,
    rewardGold,
    rewardMaterials,
    rewardShards,
    rewardGems,
    rewardTickets,
    logs: [
      ...exp.logs,
      {
        atProgress: 100,
        text: won ? `Kemenangan! Tim kembali membawa harta ${dungeon.name}.` : `Mundur taktis. Tim hanya menyelamatkan sebagian rampasan.`,
        kind: 'loot',
      },
    ],
  };
}

export function getAbyssFloorInfo(floor: number): {
  floor: number;
  isBoss: boolean;
  enemyName: string;
  enemyCp: number;
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rewardStarSeal: number;
  rareMat?: MaterialId;
  rareQty?: number;
} {
  const isBoss = floor % 5 === 0;
  const enemyCp = Math.round(500 * Math.pow(1.0725, floor - 1) * (isBoss ? 1.22 : 1));
  const bossNames = ['Raja Tulang Besi', 'Naga Giok Kelam', 'Panglima Bara', 'Kaisar Asura', 'Iblis Void'];
  const mobNames = ['Penjaga Abyss', 'Bayangan Menara', 'Roh Pedang Retak', 'Kultivator Sesat'];
  const enemyName = isBoss
    ? `${bossNames[Math.floor((floor / 5) - 1) % bossNames.length]} (Lt. ${floor})`
    : `${mobNames[floor % mobNames.length]} Lt. ${floor}`;
  return {
    floor,
    isBoss,
    enemyName,
    enemyCp,
    rewardGold: Math.round((75 + floor * 34) * (1 + floor * 0.038) * (isBoss ? 2.6 : 1)),
    rewardStones: isBoss ? 3 + Math.floor(floor / 10) : 1 + Math.floor(floor / 18),
    rewardReforge: isBoss ? 1 : 0,
    rewardStabilizer: isBoss && floor % 10 === 0 ? 1 : 0,
    rewardStarSeal: isBoss && floor % 10 === 0 ? 1 : 0,
    rareMat: isBoss ? (floor >= 15 ? 'phoenix_ingot' : floor >= 5 ? 'demon_core' : 'jade_crystal') : undefined,
    rareQty: isBoss ? 1 + Math.floor(floor / 20) : 0,
  };
}

export function runAbyssBattle(
  state: GameState,
  floor: number,
  heroIds: string[],
  useQiPill = false,
): {
  won: boolean;
  isFirstClear: boolean;
  logs: string[];
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rewardStarSeal: number;
  rareMat?: MaterialId;
  rareQty?: number;
  rewardShards: { heroId: string; amount: number }[];
  rewardTicket: number;
} {
  const info = getAbyssFloorInfo(floor);
  let teamCp = 0;
  let teamBossDmg = 0;
  let teamLifesteal = 0;
  let abyssPassivePct = 0;
  heroIds.forEach((hid) => {
    const s = computeHeroStats(state, hid);
    const awk = getHeroAwakeningInfo(state, hid);
    teamCp += s.cp;
    teamBossDmg += s.bossDmg;
    teamLifesteal += s.lifesteal;
    abyssPassivePct += awk.abyssCpPct;
  });

  const effectiveTeamCp = Math.round(
    teamCp *
      (1 + abyssPassivePct / 100) *
      (useQiPill ? 1.2 : 1) *
      (info.isBoss ? 1 + Math.min(0.8, teamBossDmg / 100) : 1) *
      (1 + Math.min(0.35, teamLifesteal / 100)),
  );
  const ratio = effectiveTeamCp / Math.max(1, info.enemyCp);
  const baseChance = ratio >= 1.1 ? 99 : ratio >= 0.9 ? 78 : ratio >= 0.7 ? 45 : 15;
  const winChance = Math.min(99, baseChance + (useQiPill ? 25 : 0));
  let won = Math.random() * 100 <= winChance;
  if (!won && useQiPill && winChance >= 65) won = true;
  const isFirstClear = won && floor > state.abyssTower.highestFloor;

  const rewardShards: { heroId: string; amount: number }[] = [];
  if (won && (info.isBoss || isFirstClear)) {
    const hid = heroIds[randInt(0, heroIds.length - 1)] ?? HEROES[0].id;
    rewardShards.push({ heroId: hid, amount: info.isBoss ? 4 : 1 });
  }

  const names = heroIds.map((h) => HERO_MAP[h].name).join(', ');
  const logs = [
    `[${info.enemyName}] Regu (${names})${useQiPill ? ' [Pil Qi]' : ''} — CP Efektif ${effectiveTeamCp.toLocaleString('id-ID')} vs ${info.enemyCp.toLocaleString('id-ID')}.`,
    `Ronde 1: Gelombang qi bertabrakan! ${heroIds.map((h) => HERO_MAP[h].name)[0]} membuka serangan.`,
    info.isBoss
      ? `Ronde 2: ${info.enemyName} melepaskan aura merah (Boss DMG +${teamBossDmg}%, Lifesteal +${teamLifesteal}%).`
      : `Ronde 2: Regu menekan pertahanan lawan dengan kombo cepat.`,
    won
      ? `VICTORY! ${info.enemyName} tumbang.${isFirstClear ? ' [FIRST CLEAR BONUS!]' : ''}`
      : `DEFEAT! Regu dipaksa mundur dari Lantai ${floor}. Perkuat gear / naikkan Bintang ★ atau gunakan Pil Qi!`,
  ];

  const mult = (isFirstClear ? 1.6 : won ? 0.55 : 0) * getActiveBuffEffects(state).lootMult;
  return {
    won,
    isFirstClear,
    logs,
    rewardGold: Math.round(info.rewardGold * mult),
    rewardStones: won ? Math.max(1, Math.round(info.rewardStones * (isFirstClear ? 1 : 0.5))) : 0,
    rewardReforge: isFirstClear ? info.rewardReforge : 0,
    rewardStabilizer: isFirstClear ? info.rewardStabilizer : 0,
    rewardStarSeal: isFirstClear ? info.rewardStarSeal : 0,
    rareMat: isFirstClear ? info.rareMat : undefined,
    rareQty: isFirstClear ? info.rareQty : 0,
    rewardShards,
    rewardTicket: isFirstClear && info.isBoss ? 1 : 0,
  };
}

/** Controlled linear World Boss scaling (replaces runaway 1.45^cycle exponential curve) */
export function createInitialWorldBoss(cycleId = 1, scaleCp = 0): WorldBossState {
  const names = [
    { name: 'Tian Mo — Iblis Langit', title: 'Penguasa Gerhana Merah' },
    { name: 'Chi Yan — Naga Bara', title: 'Penjaga Tungku Abadi' },
    { name: 'Xue Wang — Raja Abyss', title: 'Pemakan Pedang Pusaka' },
  ];
  const pick = names[(cycleId - 1) % names.length];
  const cycleScale = 1 + Math.max(0, cycleId - 1) * 0.35;
  const maxHp = Math.max(5_000_000, Math.round(5_000_000 * cycleScale), Math.round(scaleCp * 80));
  const rivalScale = maxHp / 5_000_000;
  return {
    cycleId,
    name: pick.name,
    title: pick.title,
    maxHp,
    currentHp: Math.round(maxHp * 0.92),
    endsAt: Date.now() + 30 * 60 * 1000,
    attacksLeft: 3,
    maxAttacks: 3,
    playerDamage: 0,
    claimedCycle: false,
    rivalDamages: [
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: Math.round(185000 * rivalScale) },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: Math.round(124000 * rivalScale) },
      { name: 'Paviliun Giok', sect: 'Timur', damage: Math.round(82000 * rivalScale) },
      { name: 'Lembah Besi', sect: 'Barat', damage: Math.round(29000 * rivalScale) },
    ],
  };
}
