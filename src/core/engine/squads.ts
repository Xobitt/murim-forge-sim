import type { ArtifactId, GameState, SquadId, SquadPreset, SquadPresetId, SquadState } from '../types';
import { HERO_MAP, SQUAD_UNLOCK_CONFIG } from './constants';
import { equipSquadArtifactPure } from './progression';

export const SQUAD_SLOT_LABELS = ['Depan 1', 'Depan 2', 'Belakang 1', 'Belakang 2'] as const;

export const SQUAD_PRESET_META: Record<
  SquadPresetId,
  { id: SquadPresetId; name: string; shortName: string; desc: string; color: string }
> = {
  boss: {
    id: 'boss',
    name: 'Preset Boss',
    shortName: 'Boss',
    desc: 'Susunan DPS tunggal, Penetrasi & sustain untuk World Boss / Raid Mingguan.',
    color: '#f97316',
  },
  abyss: {
    id: 'abyss',
    name: 'Preset Abyss',
    shortName: 'Abyss',
    desc: 'Susunan Tank + Tabib + Kontrol untuk menembus lantai Menara Abyss.',
    color: '#c084fc',
  },
  arena: {
    id: 'arena',
    name: 'Preset Arena',
    shortName: 'Arena',
    desc: 'Susunan Burst 4v4 & Reaksi Qi cepat untuk duel Arena Murim.',
    color: '#38bdf8',
  },
};

export function createDefaultSquadPresets(): SquadPreset[] {
  const starterSlots = [...SQUAD_UNLOCK_CONFIG[1].defaultHeroIds];
  return [
    {
      id: 'boss',
      name: SQUAD_PRESET_META.boss.name,
      slots: [...starterSlots],
      artifactId: 'furnace_dragon',
    },
    {
      id: 'abyss',
      name: SQUAD_PRESET_META.abyss.name,
      slots: [...starterSlots],
      artifactId: 'jade_bell',
    },
    {
      id: 'arena',
      name: SQUAD_PRESET_META.arena.name,
      slots: [...starterSlots],
      artifactId: 'furnace_dragon',
    },
  ];
}

/** Normalizes a squad's 4-slot array `[Front1, Front2, Back1, Back2]` safely from legacy or v16 state */
export function getSquadSlots(sq: SquadState): (string | null)[] {
  const out: (string | null)[] = [null, null, null, null];
  const src = Array.isArray(sq.slots) && sq.slots.length > 0 ? sq.slots : sq.heroIds;
  const seen = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const id = src[i] ?? null;
    if (id && HERO_MAP[id] && !seen.has(id)) {
      out[i] = id;
      seen.add(id);
    }
  }
  return out;
}

export function syncSquadFromSlots(sq: SquadState, slots: (string | null)[]): SquadState {
  const clean: (string | null)[] = [null, null, null, null];
  const seen = new Set<string>();
  const heroIds: string[] = [];
  for (let i = 0; i < 4; i++) {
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

export function isSquadOnActiveExpedition(state: GameState, squadId: SquadId): boolean {
  return (state.expeditions ?? []).some((e) => !e.completed && (e.squadId ?? 1) === squadId);
}

/** Non-blocking tactical hints so players can run any role combo (2 Mage, 0 Tank, etc.) with clear feedback */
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
  return warnings;
}

/**
 * Pure free 4-slot assignment with cross-squad anti-duplicate auto-swap & active-expedition protection.
 * Allows ANY Role combination (e.g., 2 Mage + 1 Tank + 1 Healer, or 2 Assassin + 2 Controller).
 */
export function setSquadSlotHeroPure(
  state: GameState,
  squadId: SquadId,
  slotIndex: number,
  heroId: string | null,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; swappedFromSquadId?: SquadId; replacedHeroId?: string | null } {
  if (slotIndex < 0 || slotIndex > 3) {
    return { ok: false, error: 'Slot regu tidak valid (harus 1–4).' };
  }
  const targetSquad = state.squads.find((s) => s.id === squadId);
  if (!targetSquad) return { ok: false, error: 'Regu tidak ditemukan.' };
  if (!targetSquad.unlocked) return { ok: false, error: `Regu ${squadId} belum terbuka!` };
  if (isSquadOnActiveExpedition(state, squadId)) {
    return { ok: false, error: `Regu ${squadId} sedang bertugas di Ekspedisi! Tunggu selesai dulu.` };
  }

  const targetSlots = getSquadSlots(targetSquad);
  const prevHeroId = targetSlots[slotIndex];

  // Clearing a slot
  if (!heroId) {
    if (!prevHeroId) return { ok: true, state, replacedHeroId: null };
    const filledAfter = targetSlots.filter((id, idx) => idx !== slotIndex && id !== null).length;
    if (filledAfter < 1) {
      return { ok: false, error: `Regu ${squadId} harus memiliki minimal 1 Hero!` };
    }
    const nextTargetSlots = [...targetSlots];
    nextTargetSlots[slotIndex] = null;
    const nextSquads = state.squads.map((sq) => (sq.id === squadId ? syncSquadFromSlots(sq, nextTargetSlots) : sq));
    const sq1 = nextSquads.find((s) => s.id === 1);
    return {
      ok: true,
      replacedHeroId: prevHeroId,
      state: {
        ...state,
        squads: nextSquads,
        automation:
          squadId === 1 && sq1
            ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] }
            : state.automation,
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

  // Same squad slot swap
  if (existing && existing.squadId === squadId) {
    const nextSlots = [...targetSlots];
    nextSlots[existing.slotIndex] = prevHeroId;
    nextSlots[slotIndex] = heroId;
    const nextSquads = state.squads.map((sq) => (sq.id === squadId ? syncSquadFromSlots(sq, nextSlots) : sq));
    const sq1 = nextSquads.find((s) => s.id === 1);
    return {
      ok: true,
      replacedHeroId: prevHeroId,
      state: {
        ...state,
        squads: nextSquads,
        automation:
          squadId === 1 && sq1
            ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] }
            : state.automation,
      },
    };
  }

  // Cross-squad anti-duplicate auto-swap
  if (existing && existing.squadId !== squadId) {
    if (isSquadOnActiveExpedition(state, existing.squadId)) {
      return {
        ok: false,
        error: `${HERO_MAP[heroId].name} sedang bertugas di Ekspedisi Regu ${existing.squadId}! Tunggu selesai dulu.`,
      };
    }
    const otherSquad = state.squads.find((s) => s.id === existing.squadId)!;
    const otherSlots = getSquadSlots(otherSquad);
    const otherRemainingIfNull = otherSlots.filter((id, idx) => idx !== existing.slotIndex && id !== null).length;
    if (!prevHeroId && otherRemainingIfNull < 1 && otherSquad.unlocked) {
      return {
        ok: false,
        error: `Tidak bisa memindahkan ${HERO_MAP[heroId].name} karena Regu ${existing.squadId} akan kosong. Tukar dengan Hero lain!`,
      };
    }
    swappedFromSquadId = existing.squadId;
    const nextTargetSlots = [...targetSlots];
    nextTargetSlots[slotIndex] = heroId;
    const nextOtherSlots = [...otherSlots];
    nextOtherSlots[existing.slotIndex] = prevHeroId;

    const nextSquads = state.squads.map((sq) => {
      if (sq.id === squadId) return syncSquadFromSlots(sq, nextTargetSlots);
      if (sq.id === existing.squadId) return syncSquadFromSlots(sq, nextOtherSlots);
      return sq;
    });
    const sq1 = nextSquads.find((s) => s.id === 1);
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
  const nextSquads = state.squads.map((sq) => (sq.id === squadId ? syncSquadFromSlots(sq, nextTargetSlots) : sq));
  const sq1 = nextSquads.find((s) => s.id === 1);
  return {
    ok: true,
    replacedHeroId: prevHeroId,
    state: {
      ...state,
      squads: nextSquads,
      automation:
        squadId === 1 && sq1
          ? { ...state.automation, autoRaidHeroIds: [...sq1.heroIds] }
          : state.automation,
    },
  };
}

export function getSquadPresets(state: GameState): SquadPreset[] {
  if (Array.isArray(state.squadPresets) && state.squadPresets.length === 3) {
    return state.squadPresets;
  }
  return createDefaultSquadPresets();
}

/** Saves a Squad's current 4 slots + equipped Squad Artifact into one of the 3 named Presets */
export function saveSquadPresetPure(
  state: GameState,
  presetId: SquadPresetId,
  squadId: SquadId,
): { ok: false; error: string } | { ok: true; state: GameState; preset: SquadPreset } {
  const sq = state.squads.find((s) => s.id === squadId);
  if (!sq || !sq.unlocked) return { ok: false, error: `Regu ${squadId} belum terbuka.` };
  const slots = getSquadSlots(sq);
  if (slots.every((s) => s === null)) {
    return { ok: false, error: 'Regu kosong tidak bisa disimpan ke Preset.' };
  }
  const artifactId: ArtifactId | null = state.artifacts?.equippedBySquad?.[squadId] ?? null;
  const existing = getSquadPresets(state);
  const meta = SQUAD_PRESET_META[presetId];
  const updated: SquadPreset = {
    id: presetId,
    name: meta.name,
    slots,
    artifactId,
  };
  const nextPresets = existing.map((p) => (p.id === presetId ? updated : p));
  return {
    ok: true,
    preset: updated,
    state: { ...state, squadPresets: nextPresets },
  };
}

/** Applies a saved Preset (4 Hero slots + Squad Artifact) onto the target Squad in 1 click */
export function applySquadPresetPure(
  state: GameState,
  presetId: SquadPresetId,
  squadId: SquadId,
): { ok: false; error: string } | { ok: true; state: GameState; preset: SquadPreset; skippedCount: number } {
  const sq = state.squads.find((s) => s.id === squadId);
  if (!sq || !sq.unlocked) return { ok: false, error: `Regu ${squadId} belum terbuka.` };
  if (isSquadOnActiveExpedition(state, squadId)) {
    return { ok: false, error: `Regu ${squadId} sedang dalam Ekspedisi! Tunggu selesai dulu.` };
  }
  const preset = getSquadPresets(state).find((p) => p.id === presetId);
  if (!preset) return { ok: false, error: 'Preset tidak ditemukan.' };

  let next = state;
  let skippedCount = 0;

  // Apply non-null hero slots first (auto-swapping cleanly across idle squads)
  for (let i = 0; i < 4; i++) {
    const hid = preset.slots[i] ?? null;
    if (!hid) continue;
    const res = setSquadSlotHeroPure(next, squadId, i, hid);
    if (res.ok) {
      next = res.state;
    } else {
      skippedCount += 1;
    }
  }
  // Clear any slots that were intentionally empty in the preset (if >= 1 hero remains)
  for (let i = 0; i < 4; i++) {
    const hid = preset.slots[i] ?? null;
    if (hid !== null) continue;
    const res = setSquadSlotHeroPure(next, squadId, i, null);
    if (res.ok) next = res.state;
  }

  // Apply preset Squad Artifact if unlocked
  if (preset.artifactId && (next.artifacts?.levels?.[preset.artifactId] ?? 0) >= 1) {
    const artRes = equipSquadArtifactPure(next, squadId, preset.artifactId);
    if (artRes.ok) next = artRes.state;
  }

  return { ok: true, state: next, preset, skippedCount };
}
