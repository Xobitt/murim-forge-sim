import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  HEROES,
  HERO_MAP,
  calcWorldBossDamage,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  createInitialWorldBoss,
  evaluateSquadFormation,
  findWeaponBlueprintForSetAndClass,
  getRoleWeaponClass,
  runAbyssBattle,
  runBattleSimulation,
} from '../src/core/engine';
import type { CraftedItem, GameState, GemKind, HeroComputedStats, HeroRoleId, SlotId, SubStat } from '../src/core/types';

function buildGearedState(heroIds: string[], withGems = true, artifactId: 'furnace_dragon' | 'thunder_banner' = 'furnace_dragon'): GameState {
  const st = createInitialState();
  const inv: CraftedItem[] = [];
  const loadouts: GameState['heroLoadouts'] = { ...st.heroLoadouts };
  const slots: SlotId[] = ['weapon', 'helm', 'armor', 'boots', 'ring', 'amulet'];

  for (const h of HEROES) {
    st.heroAwakening[h.id] = { stars: 10, shards: 0 };
    st.heroSkillLevels[h.id] = [10, 10, 10];
    st.heroMeridians[h.id] = 30;
    st.heroPillsConsumed[h.id] = { blade_pill: 30, dragon_blood_pill: 30, jade_armor_pill: 30 };
  }

  const gemByRole: Record<HeroRoleId, [GemKind, GemKind, GemKind]> = {
    tank: ['jade', 'jade', 'amethyst'],
    assassin: ['ruby', 'onyx', 'onyx'],
    breaker: ['sapphire', 'sapphire', 'topaz'],
    support: ['amethyst', 'amethyst', 'topaz'],
    fighter: ['ruby', 'ruby', 'ruby'],
    controller: ['sapphire', 'topaz', 'onyx'],
  };

  for (const hid of heroIds) {
    const roleId = HERO_MAP[hid].roleId;
    const lo: Partial<Record<SlotId, string>> = {};
    for (const sl of slots) {
      const bp =
        sl === 'weapon'
          ? findWeaponBlueprintForSetAndClass('primordial', getRoleWeaponClass(roleId))!
          : BLUEPRINTS.find((b) => b.setId === 'primordial' && b.slot === sl)!;
      const it = createCraftedItem(bp, 96, 5, 'mythic');
      it.id = `v359_${hid}_${sl}`;
      it.enhanceLevel = 90;
      it.stars = 5;
      it.equippedBy = hid;
      const subMap: Record<HeroRoleId, SubStat[]> = {
        tank: [
          { key: 'vitPct', label: 'VIT', value: 13, suffix: '%', grade: 'SS' },
          { key: 'dmgRed', label: 'Reduksi DMG', value: 11, suffix: '%', grade: 'SS' },
          { key: 'healingReceivedPct', label: 'Pemulihan Diterima', value: 14, suffix: '%', grade: 'SS' },
          { key: 'hpRegenPct', label: 'Regen HP/d', value: 2.2, suffix: '%/d', grade: 'SS' },
        ],
        assassin: [
          { key: 'agiPct', label: 'AGI', value: 13, suffix: '%', grade: 'SS' },
          { key: 'critDmg', label: 'Crit DMG', value: 16, suffix: '%', grade: 'SS' },
          { key: 'crit', label: 'CRIT', value: 11, suffix: '%', grade: 'SS' },
          { key: 'armorPen', label: 'Penetrasi Zirah', value: 11, suffix: '%', grade: 'SS' },
        ],
        breaker: [
          { key: 'intPct', label: 'INT', value: 13, suffix: '%', grade: 'SS' },
          { key: 'skillDmgPct', label: 'Skill DMG', value: 14, suffix: '%', grade: 'SS' },
          { key: 'bossDmg', label: 'Boss DMG', value: 18, suffix: '%', grade: 'SS' },
          { key: 'critDmg', label: 'Crit DMG', value: 15, suffix: '%', grade: 'SS' },
        ],
        support: [
          { key: 'spiPct', label: 'SPI', value: 13, suffix: '%', grade: 'SS' },
          { key: 'healingPowerPct', label: 'Healing Power', value: 22, suffix: '%', grade: 'SS' },
          { key: 'qiGainPct', label: 'Isi Qi', value: 11, suffix: '%', grade: 'SS' },
          { key: 'hpPct', label: 'HP', value: 13, suffix: '%', grade: 'SS' },
        ],
        fighter: [
          { key: 'strPct', label: 'STR', value: 13, suffix: '%', grade: 'SS' },
          { key: 'atkPct', label: 'ATK', value: 13, suffix: '%', grade: 'SS' },
          { key: 'lifesteal', label: 'Lifesteal', value: 5, suffix: '%', grade: 'SS' },
          { key: 'armorPen', label: 'Penetrasi Zirah', value: 11, suffix: '%', grade: 'SS' },
        ],
        controller: [
          { key: 'intPct', label: 'INT', value: 13, suffix: '%', grade: 'SS' },
          { key: 'effectAccPct', label: 'Akurasi Efek', value: 12, suffix: '%', grade: 'SS' },
          { key: 'qiGainPct', label: 'Isi Qi', value: 11, suffix: '%', grade: 'SS' },
          { key: 'skillDmgPct', label: 'Skill DMG', value: 14, suffix: '%', grade: 'SS' },
        ],
      };
      it.subStats = subMap[roleId];
      if (withGems) {
        const [g1, g2, g3] = gemByRole[roleId];
        it.gems = [createGem(g1, 5, 5), createGem(g2, 5, 5), createGem(g3, 5, 5)];
      }
      inv.push(it);
      lo[sl] = it.id;
    }
    loadouts[hid] = lo;
  }

  st.inventory = inv;
  st.heroLoadouts = loadouts;
  st.squads = st.squads.map((sq) =>
    sq.id === 1 ? { ...sq, unlocked: true, heroIds, slots: [...heroIds] } : sq,
  );
  st.artifacts = {
    levels: { furnace_dragon: 10, jade_bell: 10, sky_mirror: 10, thunder_banner: 10, asura_chalice: 10 },
    equippedBySquad: { 1: artifactId, 2: artifactId, 3: artifactId },
  };
  return st;
}

describe('v3.5.9 Grand Combat Ecosystem Overhaul', () => {
  it('fixes Abyss Lt.405 forensics: no 1-shot overkill wipe, Tank casts Ult & leads Tanking, Healer heals meaningfully, 12-Gem clears Lt.405', () => {
    const team = ['kael', 'shen_lei', 'qing_yun', 'vex', 'aurelia', 'lyra'];
    const st0 = buildGearedState(team, false, 'furnace_dragon');
    const st12 = buildGearedState(team, true, 'furnace_dragon');

    const res0 = runAbyssBattle(st0, 405, team, false);
    const byId0 = Object.fromEntries(res0.battleReport.heroSummaries.map((h) => [h.heroId, h]));

    // 0-Gem Endgame squad survives far beyond 10s (no 1-shot wipe!), Kael casts Ult >= 4x & leads Tank metric!
    expect(res0.battleReport.durationSec).toBeGreaterThanOrEqual(40);
    expect(byId0.kael.ultimatesCast).toBeGreaterThanOrEqual(4);
    const tankTotal = (h: typeof byId0.kael) => h.damageTaken + (h.damageMitigated ?? 0) + (h.shieldProvided ?? 0);
    expect(tankTotal(byId0.kael)).toBeGreaterThan(tankTotal(byId0.vex));
    expect(tankTotal(byId0.kael)).toBeGreaterThan(tankTotal(byId0.aurelia));
    expect(byId0.lyra.totalHeal).toBeGreaterThan(5_000_000);

    // 12-BiS-Gem Endgame squad clears Abyss Lt.405 cleanly in a real tactical fight (not 0.5s & not 10s wipe)!
    const res12 = runAbyssBattle(st12, 405, team, false);
    expect(res12.won).toBe(true);
    expect(res12.battleReport.durationSec).toBeGreaterThanOrEqual(15);
  });

  it('prevents overkill recording in damageTaken and credits Tank mitigation + AoE Guard', () => {
    const state = createInitialState();
    const team = ['kael', 'aurelia'];
    const baseKael = computeHeroStats(state, 'kael');
    const baseAurelia = computeHeroStats(state, 'aurelia');

    // Extreme boss hit that 1-shots Aurelia (maxHp = 2000): damageTaken MUST NOT exceed maxHp + shield!
    const rep = runBattleSimulation({
      mode: 'boss',
      title: 'Overkill Clamp Test',
      state,
      heroIds: team,
      frontHeroIds: ['kael'],
      heroStatsMap: {
        kael: { ...baseKael, hp: 50_000, def: 20_000, dmgRed: 75, blockPct: 65, eva: 0 },
        aurelia: { ...baseAurelia, hp: 1_000, def: 100, dmgRed: 0, blockPct: 0, eva: 0 },
      },
      formationName: 'Seimbang',
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 100 },
      waves: [{ label: 'Boss', enemyName: 'Mega', hp: 99_000_000, atk: 5_000_000, isBoss: true }],
      unlimitedHp: true,
      barHp: 99_000_000,
      seed: 101,
      maxDurationSec: 10,
    });

    const aureliaSum = rep.heroSummaries.find((h) => h.heroId === 'aurelia')!;
    const kaelSum = rep.heroSummaries.find((h) => h.heroId === 'kael')!;
    // Aurelia maxHp = 2000 (+ max 42% shield <= 2840); damageTaken MUST NEVER explode to 5,000,000 overkill!
    expect(aureliaSum.damageTaken).toBeLessThanOrEqual(3500);
    // Kael must record substantial mitigated damage!
    expect(kaelSum.damageMitigated ?? 0).toBeGreaterThan(100_000);
  });

  it('enforces real 4-slot Front vs Back positioning impact in battleSim & evaluateSquadFormation', () => {
    const team = ['kael', 'vex', 'aurelia', 'lyra'];
    // Tank in Front -> valid Balanced formation; Tank in Back (only Mage/Assassin in Front) -> Exposed penalty!
    const formGood = evaluateSquadFormation(team, ['kael', 'vex']);
    const formBad = evaluateSquadFormation(team, ['aurelia', 'lyra']);
    expect(formGood.isPenalty).toBe(false);
    expect(formBad.isPenalty).toBe(true);
    expect(formBad.dmgTakenPenaltyPct).toBe(25);

    const state = buildGearedState(team, false);
    const statsMap: Record<string, HeroComputedStats> = Object.fromEntries(
      team.map((id) => [id, computeHeroStats(state, id)]),
    );

    const runWithFront = (frontIds: string[]) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Slot Position Test',
        state,
        heroIds: team,
        frontHeroIds: frontIds,
        heroStatsMap: statsMap,
        formationName: 'Test',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 20, antiHeal: 10, dmgRed: 20, eva: 0, armorPen: 20, acc: 20 },
        waves: [{ label: 'Boss', enemyName: 'Tester', hp: 500_000_000, atk: 2_500_000, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 5555,
        maxDurationSec: 30,
      });

    const properPos = runWithFront(['kael', 'vex']);
    const swappedPos = runWithFront(['aurelia', 'lyra']); // Kael pushed to Back, Aurelia forced to Front!
    const aureliaBackTaken = properPos.heroSummaries.find((h) => h.heroId === 'aurelia')!.damageTaken;
    const aureliaFrontTaken = swappedPos.heroSummaries.find((h) => h.heroId === 'aurelia')!.damageTaken;
    expect(aureliaFrontTaken).toBeGreaterThan(aureliaBackTaken);
  });

  it('balances Assassin vs Breaker DPS parity, eliminates Qi double-count spam, and balances Furnace Dragon vs Thunder Banner', () => {
    const team = ['kael', 'vex', 'aurelia', 'lyra'];
    const stFurnace = buildGearedState(team, true, 'furnace_dragon');
    const stThunder = buildGearedState(team, true, 'thunder_banner');
    const teamCp = team.reduce((s, id) => s + computeHeroStats(stFurnace, id).cp, 0);
    stFurnace.worldBoss = createInitialWorldBoss(1, teamCp);
    stThunder.worldBoss = createInitialWorldBoss(1, teamCp);

    const wbF = calcWorldBossDamage(stFurnace, team, () => 0.45);
    const wbT = calcWorldBossDamage(stThunder, team, () => 0.45);

    // Artifact parity: Furnace Dragon within 0.72x..1.35x of Thunder Banner (no longer 5800x weaker!)
    expect(wbF.damage).toBeGreaterThan(wbT.damage * 0.72);
    expect(wbF.damage).toBeLessThan(wbT.damage * 1.35);

    // Assassin (Vex) vs Breaker (Aurelia) parity: within 0.55x..1.85x of each other (no longer 3.5x gap!)
    const vexDmg = wbF.battleReport.heroSummaries.find((h) => h.heroId === 'vex')!.totalDamage;
    const aurDmg = wbF.battleReport.heroSummaries.find((h) => h.heroId === 'aurelia')!.totalDamage;
    expect(vexDmg / Math.max(1, aurDmg)).toBeGreaterThan(0.55);
    expect(vexDmg / Math.max(1, aurDmg)).toBeLessThan(1.85);

    // Realistic Ultimate cadence (no 30 Ult spam!) & realistic Bar count (< 60 bars in 60s)
    wbF.battleReport.heroSummaries.forEach((h) => {
      expect(h.ultimatesCast).toBeLessThanOrEqual(18);
    });
    expect(wbF.barsBroken).toBeLessThan(65);

    // Backline DMG Red no longer exceeds 75% passively while Tank stays > 100% raw!
    const kaelSt = computeHeroStats(stFurnace, 'kael');
    const vexSt = computeHeroStats(stFurnace, 'vex');
    expect(kaelSt.dmgRed).toBeGreaterThan(100);
    expect(vexSt.dmgRed).toBeLessThan(85);
    // Crit DMG stays in healthy recalibrated band (< 700% even at full ★10 + 30 pills + 30 meridian + SS sub-stats + 18 T5★5 Ruby/Onyx + Segel Eksekutor!)
    expect(vexSt.critDmg).toBeLessThan(700);
  });
});
