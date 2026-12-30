import type {
  ActiveFactionSynergy,
  ActiveRoleSynergy,
  ArtifactId,
  GameState,
  HeroFactionId,
  HeroRoleId,
  SquadId,
  SquadPreset,
  SquadPresetId,
  SquadState,
  SquadSynergySummary,
} from '../types';
import { FACTIONS, HERO_MAP, MAIN_SQUAD_DEFAULT_SLOTS } from './constants';
import { equipSquadArtifactPure } from './progression';

export const SQUAD_MAX_SLOTS = 6;
export const SQUAD_FRONT_SLOT_COUNT = 3;

export const SQUAD_SLOT_LABELS = [
  'Depan 1',
  'Depan 2',
  'Depan 3',
  'Belakang 1',
  'Belakang 2',
  'Belakang 3',
] as const;

export const SQUAD_PRESET_META: Record<
  SquadPresetId,
  { id: SquadPresetId; name: string; shortName: string; desc: string; color: string }
> = {
  boss: {
    id: 'boss',
    name: 'Preset Boss',
    shortName: 'Boss',
    desc: 'Susunan 6 Pendekar fokus DPS tunggal, Penetrasi & sustain untuk World Boss / Raid Mingguan.',
    color: '#f97316',
  },
  abyss: {
    id: 'abyss',
    name: 'Preset Abyss',
    shortName: 'Abyss',
    desc: 'Susunan 6 Pendekar fokus Tank + Tabib + Kontrol untuk menembus lantai Menara Abyss.',
    color: '#c084fc',
  },
  arena: {
    id: 'arena',
    name: 'Preset Arena',
    shortName: 'Arena',
    desc: 'Susunan 6v6 Burst, SPD & Reaksi Qi cepat untuk duel Arena Murim.',
    color: '#38bdf8',
  },
};

export function createDefaultSquadPresets(): SquadPreset[] {
  const starterSlots = [...MAIN_SQUAD_DEFAULT_SLOTS];
  return [
    {
      id: 'boss',
      name: SQUAD_PRESET_META.boss.name,
      slots: [...starterSlots],
      artifactId: 'furnace_dragon',
      companionId: null,
    },
    {
      id: 'abyss',
      name: SQUAD_PRESET_META.abyss.name,
      slots: [...starterSlots],
      artifactId: 'jade_bell',
      companionId: null,
    },
    {
      id: 'arena',
      name: SQUAD_PRESET_META.arena.name,
      slots: [...starterSlots],
      artifactId: 'furnace_dragon',
      companionId: null,
    },
  ];
}

/**
 * Pure 6-Slot Squad Synergy Evaluator (v3.5.12a):
 * 1) Harmoni Enam Jalan (all 6 distinct Roles): +10% HP, +10% ATK, +10% DEF, +8% Isi Qi, +6% Final DMG
 * 2) 6 Non-Stacking Sinergi Ganda Role (>=2 of a Role triggers 1x ONLY — 4x does NOT double-stack!)
 * 3) 3 Great Murim Factions (2 / 4 / 6 Heroes of same Faction)
 */
export function evaluateSquadSynergiesPure(heroIds: string[]): SquadSynergySummary {
  const roleSynergies: ActiveRoleSynergy[] = [];
  const factionSynergies: ActiveFactionSynergy[] = [];
  const statTotals: SquadSynergySummary['statTotals'] = {
    atkPct: 0,
    hpPct: 0,
    defPct: 0,
    critPct: 0,
    critDmgPct: 0,
    armorPenPct: 0,
    dmgRedPct: 0,
    spd: 0,
    lifestealPct: 0,
    skillDmgPct: 0,
    healingPowerPct: 0,
    healingReceivedPct: 0,
    effectAccPct: 0,
    qiGainPct: 0,
    finalDmgPct: 0,
  };
  const combatBonus: SquadSynergySummary['combatBonus'] = {
    startShieldPct: 0,
    reactionDmgPct: 0,
    executeDmgPct: 0,
    debuffedTargetDmgPct: 0,
  };

  const uniqueHeroes = Array.from(new Set(heroIds))
    .map((id) => HERO_MAP[id])
    .filter(Boolean);

  if (uniqueHeroes.length === 0) {
    return { roleSynergies, factionSynergies, statTotals, combatBonus };
  }

  const roleCounts: Record<HeroRoleId, number> = {
    tank: 0,
    fighter: 0,
    assassin: 0,
    breaker: 0,
    controller: 0,
    support: 0,
  };
  const factionCounts: Record<HeroFactionId, number> = {
    naga_kaisar: 0,
    giok_abadi: 0,
    gerhana_murim: 0,
  };

  for (const h of uniqueHeroes) {
    roleCounts[h.roleId] = (roleCounts[h.roleId] ?? 0) + 1;
    if (h.faction) {
      factionCounts[h.faction] = (factionCounts[h.faction] ?? 0) + 1;
    }
  }

  // 1) Harmoni Enam Jalan (all 6 distinct Roles present)
  const distinctRoles = (Object.values(roleCounts) as number[]).filter((c) => c >= 1).length;
  if (distinctRoles === 6) {
    roleSynergies.push({
      id: 'harmoni_enam_jalan',
      name: 'Harmoni Enam Jalan',
      color: '#fbbf24',
      effectLabel: 'HP +10% · ATK +10% · DEF +10% · Isi Qi +8% · Final DMG +6%',
    });
    statTotals.hpPct += 10;
    statTotals.atkPct += 10;
    statTotals.defPct += 10;
    statTotals.qiGainPct += 8;
    statTotals.finalDmgPct += 6;
  }

  // 2) 6 Non-Stacking Sinergi Ganda Role (each applies max 1x when count >= 2)
  if (roleCounts.tank >= 2) {
    roleSynergies.push({
      id: 'benteng_ganda',
      name: 'Benteng Ganda (2+ Pelindung)',
      color: '#38bdf8',
      effectLabel: 'DEF +10% · HP +8% · Reduksi DMG +6%',
    });
    statTotals.defPct += 10;
    statTotals.hpPct += 8;
    statTotals.dmgRedPct += 6;
  }
  if (roleCounts.breaker >= 2) {
    roleSynergies.push({
      id: 'badai_qi',
      name: 'Badai Qi (2+ Penghancur)',
      color: '#fb7185',
      effectLabel: 'Skill DMG +12% · Isi Qi +8% · Reaksi Qi +10%',
    });
    statTotals.skillDmgPct += 12;
    statTotals.qiGainPct += 8;
    combatBonus.reactionDmgPct += 10;
  }
  if (roleCounts.assassin >= 2) {
    roleSynergies.push({
      id: 'taring_kembar',
      name: 'Taring Kembar (2+ Pembunuh)',
      color: '#c084fc',
      effectLabel: 'CRIT +8% · Crit DMG +16% · SPD +12',
    });
    statTotals.critPct += 8;
    statTotals.critDmgPct += 16;
    statTotals.spd += 12;
  }
  if (roleCounts.fighter >= 2) {
    roleSynergies.push({
      id: 'barisan_baja',
      name: 'Barisan Baja (2+ Pejuang)',
      color: '#f97316',
      effectLabel: 'ATK +10% · Lifesteal +4% · Penetrasi +8%',
    });
    statTotals.atkPct += 10;
    statTotals.lifestealPct += 4;
    statTotals.armorPenPct += 8;
  }
  if (roleCounts.support >= 2) {
    roleSynergies.push({
      id: 'berkah_abadi',
      name: 'Berkah Abadi (2+ Tabib)',
      color: '#34d399',
      effectLabel: 'Healing Power +14% · Pemulihan Diterima +10%',
    });
    statTotals.healingPowerPct += 14;
    statTotals.healingReceivedPct += 10;
  }
  if (roleCounts.controller >= 2) {
    roleSynergies.push({
      id: 'jerat_takdir',
      name: 'Jerat Takdir (2+ Pengendali)',
      color: '#2dd4bf',
      effectLabel: 'Akurasi Efek +14% · Final DMG +8% vs Debuff',
    });
    statTotals.effectAccPct += 14;
    combatBonus.debuffedTargetDmgPct += 8;
  }

  // 3) 3 Great Murim Factions (2 / 4 / 6 highest unlocked tier per Faction)
  for (const fDef of FACTIONS) {
    const count = factionCounts[fDef.id] ?? 0;
    const tier: 2 | 4 | 6 | null = count >= 6 ? 6 : count >= 4 ? 4 : count >= 2 ? 2 : null;
    if (!tier) continue;
    const b = fDef.bonuses.find((x) => x.pieces === tier);
    if (!b) continue;
    factionSynergies.push({
      factionId: fDef.id,
      name: fDef.name,
      shortName: fDef.shortName,
      color: fDef.color,
      count,
      tier,
      effectLabel: b.label,
    });
    statTotals.atkPct += b.atkPct ?? 0;
    statTotals.hpPct += b.hpPct ?? 0;
    statTotals.defPct += b.defPct ?? 0;
    statTotals.critPct += b.critPct ?? 0;
    statTotals.critDmgPct += b.critDmgPct ?? 0;
    statTotals.armorPenPct += b.armorPenPct ?? 0;
    statTotals.spd += b.spd ?? 0;
    statTotals.qiGainPct += b.qiGainPct ?? 0;
    statTotals.healingPowerPct += b.healingPowerPct ?? 0;
    statTotals.effectAccPct += b.effectAccPct ?? 0;
    statTotals.finalDmgPct += b.finalDmgPct ?? 0;
    combatBonus.startShieldPct += b.startShieldPct ?? 0;
    combatBonus.reactionDmgPct += b.reactionDmgPct ?? 0;
    combatBonus.executeDmgPct += b.executeDmgPct ?? 0;
  }

  return { roleSynergies, factionSynergies, statTotals, combatBonus };
}

/** Normalizes a squad's 6-slot array `[Depan 1, Depan 2, Depan 3, Belakang 1, Belakang 2, Belakang 3]` */
export function getSquadSlots(sq: SquadState): (string | null)[] {
  const out: (string | null)[] = [null, null, null, null, null, null];
  const src = Array.isArray(sq.slots) && sq.slots.length > 0 ? sq.slots : sq.heroIds;
  const seen = new Set<string>();
  for (let i = 0; i < SQUAD_MAX_SLOTS; i++) {
    const id = src[i] ?? null;
    if (id && HERO_MAP[id] && !seen.has(id)) {
      out[i] = id;
      seen.add(id);
    }
  }
  return out;
}

export function getSquadFrontHeroIds(sq: SquadState): string[] {
  return getSquadSlots(sq)
    .slice(0, SQUAD_FRONT_SLOT_COUNT)
    .filter((id): id is string => Boolean(id));
}

export function syncSquadFromSlots(sq: SquadState, slots: (string | null)[]): SquadState {
  const clean: (string | null)[] = [null, null, null, null, null, null];
  const seen = new Set<string>();
  const heroIds: string[] = [];
  for (let i = 0; i < SQUAD_MAX_SLOTS; i++) {
    const id = slots[i] ?? null;
    if (id && HERO_MAP[id] && !seen.has(id)) {
      clean[i] = id;
      seen.add(id);
      heroIds.push(id);
    }
  }
  return { ...sq, slots: clean, heroIds };
}

export function findHeroSquadAssignment(
  squads: SquadState[],
  heroId: string,
): { squadId: SquadId; slotIndex: number } | null {
  for (const sq of squads) {
    const slots = getSquadSlots(sq);
    const idx = slots.indexOf(heroId);
    if (idx !== -1) return { squadId: sq.id, slotIndex: idx };
  }
  return null;
}

export function isHeroUnlocked(state: GameState, heroId: string): boolean {
  const entry = state.heroAwakening?.[heroId];
  return Boolean(HERO_MAP[heroId]) && (entry?.stars ?? 0) >= 1;
}

/** Kept for compatibility — Parallel Snapshot Auto-Raid no longer locks the Main Squad from editing or fighting! */
export function isSquadOnActiveExpedition(state: GameState, squadId: SquadId): boolean {
  return (state.expeditions ?? []).some((e) => !e.completed && (e.squadId ?? 1) === squadId);
}

/** Non-blocking tactical hints so players can run any 6-slot combo with clear feedback */
export function getSquadTacticalWarnings(heroIds: string[]): string[] {
  const roles = heroIds.map((id) => HERO_MAP[id]?.roleId).filter(Boolean);
  const warnings: string[] = [];
  if (roles.length === 0) return warnings;
  if (!roles.includes('tank')) {
    warnings.push('Tanpa Pelindung (Tank) — Baris belakang lebih rentan terkena serangan musuh.');
  }
  if (!roles.includes('support')) {
    warnings.push('Tanpa Tabib (Healer) — Ketahanan di pertarungan panjang & AoE Boss berkurang.');
  }
  if (heroIds.length < SQUAD_MAX_SLOTS) {
    warnings.push(`Slot regu terisi ${heroIds.length}/6 — Isi penuh 6 slot untuk mengaktifkan sinergi maksimal.`);
  }
  return warnings;
}

/**
 * Pure free 6-slot assignment for the Main Squad (never blocked by parallel snapshot Auto-Raid!).
 * Allows ANY Role & Faction combination across 6 slots (3 Front + 3 Back).
 */
export function setSquadSlotHeroPure(
  state: GameState,
  squadId: SquadId,
  slotIndex: number,
  heroId: string | null,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; swappedFromSquadId?: SquadId; replacedHeroId?: string | null } {
  if (slotIndex < 0 || slotIndex >= SQUAD_MAX_SLOTS) {
    return { ok: false, error: `Slot regu tidak valid (harus 1–${SQUAD_MAX_SLOTS}).` };
  }
  const targetSquad = state.squads.find((s) => s.id === squadId) ?? state.squads[0];
  if (!targetSquad) return { ok: false, error: 'Regu Utama tidak ditemukan.' };
  if (!targetSquad.unlocked) return { ok: false, error: `Regu ${squadId} belum terbuka!` };

  const targetSlots = getSquadSlots(targetSquad);
  const prevHeroId = targetSlots[slotIndex];

  // Clearing a slot
  if (!heroId) {
    if (!prevHeroId) return { ok: true, state, replacedHeroId: null };
    const filledAfter = targetSlots.filter((id, idx) => idx !== slotIndex && id !== null).length;
    if (filledAfter < 1) {
      return { ok: false, error: 'Regu Utama harus memiliki minimal 1 Pendekar!' };
    }
    const nextTargetSlots = [...targetSlots];
    nextTargetSlots[slotIndex] = null;
    const nextSquads = state.squads.map((sq) => (sq.id === targetSquad.id ? syncSquadFromSlots(sq, nextTargetSlots) : sq));
    const sq1 = nextSquads[0];
    return {
      ok: true,
      replacedHeroId: prevHeroId,
      state: {
        ...state,
        squads: nextSquads,
        automation: sq1 ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] } : state.automation,
      },
    };
  }

  if (!HERO_MAP[heroId]) return { ok: false, error: 'Hero tidak ditemukan.' };
  if (!isHeroUnlocked(state, heroId)) {
    return {
      ok: false,
      error: `${HERO_MAP[heroId].name} masih terkunci (★0). Kumpulkan 30 Shard untuk merekrutnya ke ★1!`,
    };
  }

  if (prevHeroId === heroId) {
    return { ok: true, state, replacedHeroId: prevHeroId };
  }

  const existing = findHeroSquadAssignment(state.squads, heroId);
  let swappedFromSquadId: SquadId | undefined;

  // Same squad slot swap (moves hero between Front/Back slots cleanly)
  if (existing && existing.squadId === targetSquad.id) {
    const nextSlots = [...targetSlots];
    nextSlots[existing.slotIndex] = prevHeroId;
    nextSlots[slotIndex] = heroId;
    const nextSquads = state.squads.map((sq) => (sq.id === targetSquad.id ? syncSquadFromSlots(sq, nextSlots) : sq));
    const sq1 = nextSquads[0];
    return {
      ok: true,
      replacedHeroId: prevHeroId,
      state: {
        ...state,
        squads: nextSquads,
        automation: sq1 ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] } : state.automation,
      },
    };
  }

  // Legacy cross-squad safety swap (if state somehow contains >1 squad)
  if (existing && existing.squadId !== targetSquad.id) {
    const otherSquad = state.squads.find((s) => s.id === existing.squadId)!;
    const otherSlots = getSquadSlots(otherSquad);
    swappedFromSquadId = existing.squadId;
    const nextTargetSlots = [...targetSlots];
    nextTargetSlots[slotIndex] = heroId;
    const nextOtherSlots = [...otherSlots];
    nextOtherSlots[existing.slotIndex] = prevHeroId;

    const nextSquads = state.squads.map((sq) => {
      if (sq.id === targetSquad.id) return syncSquadFromSlots(sq, nextTargetSlots);
      if (sq.id === existing.squadId) return syncSquadFromSlots(sq, nextOtherSlots);
      return sq;
    });
    const sq1 = nextSquads[0];
    return {
      ok: true,
      swappedFromSquadId,
      replacedHeroId: prevHeroId,
      state: {
        ...state,
        squads: nextSquads,
        automation: sq1 ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] } : state.automation,
      },
    };
  }

  // Reserve hero placed into slot
  const nextTargetSlots = [...targetSlots];
  nextTargetSlots[slotIndex] = heroId;
  const nextSquads = state.squads.map((sq) => (sq.id === targetSquad.id ? syncSquadFromSlots(sq, nextTargetSlots) : sq));
  const sq1 = nextSquads[0];
  return {
    ok: true,
    replacedHeroId: prevHeroId,
    state: {
      ...state,
      squads: nextSquads,
      automation: sq1 ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] } : state.automation,
    },
  };
}

export function getSquadPresets(state: GameState): SquadPreset[] {
  if (Array.isArray(state.squadPresets) && state.squadPresets.length === 3) {
    return state.squadPresets.map((p) => {
      const slots: (string | null)[] = [null, null, null, null, null, null];
      for (let i = 0; i < SQUAD_MAX_SLOTS; i++) {
        slots[i] = p.slots?.[i] ?? null;
      }
      return { ...p, slots, companionId: p.companionId ?? null };
    });
  }
  return createDefaultSquadPresets();
}

/** Saves the Main Squad's current 6 slots + equipped Squad Artifact (+ future Companion) into one of the 3 Presets */
export function saveSquadPresetPure(
  state: GameState,
  presetId: SquadPresetId,
  squadId: SquadId = 1,
): { ok: false; error: string } | { ok: true; state: GameState; preset: SquadPreset } {
  const sq = state.squads.find((s) => s.id === squadId) ?? state.squads[0];
  if (!sq || !sq.unlocked) return { ok: false, error: 'Regu Utama belum terbuka.' };
  const slots = getSquadSlots(sq);
  if (slots.every((s) => s === null)) {
    return { ok: false, error: 'Regu kosong tidak bisa disimpan ke Preset.' };
  }
  const artifactId: ArtifactId | null = state.artifacts?.equippedBySquad?.[sq.id] ?? null;
  const existing = getSquadPresets(state);
  const meta = SQUAD_PRESET_META[presetId];
  const updated: SquadPreset = {
    id: presetId,
    name: meta.name,
    slots,
    artifactId,
    companionId: sq.companionId ?? null,
  };
  const nextPresets = existing.map((p) => (p.id === presetId ? updated : p));
  return {
    ok: true,
    preset: updated,
    state: { ...state, squadPresets: nextPresets },
  };
}

/** Applies a saved Preset (6 Hero slots + Squad Artifact + Companion) onto the Main Squad in 1 click */
export function applySquadPresetPure(
  state: GameState,
  presetId: SquadPresetId,
  squadId: SquadId = 1,
): { ok: false; error: string } | { ok: true; state: GameState; preset: SquadPreset; skippedCount: number } {
  const sq = state.squads.find((s) => s.id === squadId) ?? state.squads[0];
  if (!sq || !sq.unlocked) return { ok: false, error: 'Regu Utama belum terbuka.' };
  const preset = getSquadPresets(state).find((p) => p.id === presetId);
  if (!preset) return { ok: false, error: 'Preset tidak ditemukan.' };

  let next = state;
  let skippedCount = 0;

  for (let i = 0; i < SQUAD_MAX_SLOTS; i++) {
    const hid = preset.slots[i] ?? null;
    if (!hid) continue;
    const res = setSquadSlotHeroPure(next, sq.id, i, hid);
    if (res.ok) {
      next = res.state;
    } else {
      skippedCount += 1;
    }
  }
  for (let i = 0; i < SQUAD_MAX_SLOTS; i++) {
    const hid = preset.slots[i] ?? null;
    if (hid !== null) continue;
    const res = setSquadSlotHeroPure(next, sq.id, i, null);
    if (res.ok) next = res.state;
  }

  // Apply companion hook if present
  if (preset.companionId !== undefined) {
    next = {
      ...next,
      squads: next.squads.map((s) => (s.id === sq.id ? { ...s, companionId: preset.companionId ?? null } : s)),
    };
  }

  // Apply preset Squad Artifact if unlocked
  if (preset.artifactId && (next.artifacts?.levels?.[preset.artifactId] ?? 0) >= 1) {
    const artRes = equipSquadArtifactPure(next, sq.id, preset.artifactId);
    if (artRes.ok) next = artRes.state;
  }

  return { ok: true, state: next, preset, skippedCount };
}

/**
 * Pure 1-Click Meta Team Composition Applier (v3.6.3b — from StatGuideModal TEAM_COMP_GUIDES):
 * Places unlocked Heroes (★1+) from `heroIds` into Main Squad Slots 0..5 with ideal Front (tank/fighter -> 0..2)
 * & Back (assassin/breaker/controller/support -> 3..5) positioning in 1 atomic state update.
 */
export function applyMetaTeamCompPure(
  state: GameState,
  heroIds: string[],
  squadId: SquadId = 1,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; appliedCount: number; missingHeroNames: string[] } {
  const sq = state.squads.find((s) => s.id === squadId) ?? state.squads[0];
  if (!sq || !sq.unlocked) return { ok: false, error: 'Regu Utama belum terbuka.' };

  const unique = Array.from(new Set(heroIds)).filter((id) => Boolean(HERO_MAP[id]));
  const unlockedIds: string[] = [];
  const missingHeroNames: string[] = [];
  for (const id of unique) {
    const stars = state.heroAwakening?.[id]?.stars ?? 0;
    if (stars >= 1) unlockedIds.push(id);
    else missingHeroNames.push(HERO_MAP[id]?.name ?? id);
  }
  if (unlockedIds.length === 0) {
    return { ok: false, error: 'Belum ada Pendekar dari komposisi ini yang direkrut (★1+).' };
  }

  // Place frontline roles into 0..2 and backline roles into 3..5 (spill gracefully if >3 in either group)
  const slots: (string | null)[] = [null, null, null, null, null, null];
  const frontCandidates = unlockedIds.filter((id) => {
    const r = HERO_MAP[id]?.roleId;
    return r === 'tank' || r === 'fighter';
  });
  const backCandidates = unlockedIds.filter((id) => !frontCandidates.includes(id));

  let fIdx = 0;
  let bIdx = 3;
  for (const id of frontCandidates) {
    if (fIdx < 3) slots[fIdx++] = id;
    else if (bIdx < 6) slots[bIdx++] = id;
  }
  for (const id of backCandidates) {
    if (bIdx < 6) slots[bIdx++] = id;
    else if (fIdx < 3) slots[fIdx++] = id;
  }
  // Guarantee at least 1 Hero in Front (slot 0) if the team has 0 tanks/fighters unlocked
  if (!slots[0] && !slots[1] && !slots[2]) {
    const firstBack = slots.findIndex((s) => s !== null);
    if (firstBack >= 3) {
      slots[0] = slots[firstBack];
      slots[firstBack] = null;
    }
  }

  const nextSquads = state.squads.map((s) => (s.id === sq.id ? syncSquadFromSlots(s, slots) : s));
  const sq1 = nextSquads[0];
  return {
    ok: true,
    appliedCount: unlockedIds.length,
    missingHeroNames,
    state: {
      ...state,
      squads: nextSquads,
      automation: sq1 ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] } : state.automation,
    },
  };
}
