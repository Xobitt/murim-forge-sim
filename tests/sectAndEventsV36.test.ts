import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PRESET_SECTS,
  SEASONAL_EVENT_THEMES,
  SECT_BOSS_MILESTONES,
  SECT_EMBLEMS,
  SECT_SHOP_ITEMS,
  SECT_TECH_CAPS,
  attackSectBossPure,
  buySeasonalShopItemPure,
  buySectShopItemPure,
  challengeSeasonalStagePure,
  claimSeasonalMissionPure,
  claimSectBossMilestonePure,
  computeHeroStats,
  createInitialState,
  createOrJoinSectPure,
  donateSectPure,
  getActiveBuffEffects,
  getActiveSeasonalEventCycle,
  getSectTechBonusesPure,
  incrementQuestProgressPure,
  leaveSectPure,
  upgradeSectTechPure,
} from '../src/core/engine';
import { services } from '../src/services';

describe('v3.6b Murim Sect/Clan System & Rotating Seasonal Events', () => {
  it('1. Validates 100% existing .webp assets across Sect Emblems, Sect Shop, and all 3 Seasonal Event themes', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const emb of SECT_EMBLEMS) {
      expect(fs.existsSync(path.join(publicDir, emb.icon.replace(/^\//, ''))), emb.icon).toBe(true);
    }
    for (const item of SECT_SHOP_ITEMS) {
      expect(fs.existsSync(path.join(publicDir, item.icon.replace(/^\//, ''))), item.icon).toBe(true);
    }
    expect(SEASONAL_EVENT_THEMES).toHaveLength(3);
    for (const theme of SEASONAL_EVENT_THEMES) {
      expect(fs.existsSync(path.join(publicDir, theme.bannerIcon.replace(/^\//, ''))), theme.bannerIcon).toBe(true);
      expect(theme.missions).toHaveLength(5);
      expect(theme.stages).toHaveLength(4);
      expect(theme.shop.length).toBeGreaterThanOrEqual(8);
      for (const sh of theme.shop) {
        expect(fs.existsSync(path.join(publicDir, sh.icon.replace(/^\//, ''))), sh.icon).toBe(true);
      }
    }
  });

  it('2. Sect Creation/Join, Deterministic ID-Based NPC Members, Daily Donations & Safe-Capped Sect Tech in computeHeroStats', () => {
    let st = createInitialState();
    st.gold = 25_000;
    st.consumables.reforgeCrystal = 5;

    const dayKey = '2026-07-01';
    const weekKey = '2026-W27';

    // Create custom Sect
    const created = createOrJoinSectPure(st, {
      mode: 'create',
      name: 'Sekte Naga Langit',
      emblem: 'dragon',
      factionId: 'naga_kaisar',
      dailyKey: dayKey,
      weeklyKey: weekKey,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    st = created.state;
    expect(st.sect.joined).toBe(true);
    expect(st.sect.members).toHaveLength(8); // Player + 7 deterministic NPCs
    expect(st.sect.members[0].isPlayer).toBe(true);
    expect(st.sectCoins).toBe(120); // Welcome bonus

    // Deterministic NPC roster check via ISectService
    const membersA = services.sect.getMembers(st, 15_000, dayKey);
    const membersB = services.sect.getMembers(st, 15_000, dayKey);
    expect(membersA).toEqual(membersB);

    // Daily donations (Gold max 3 + Essence max 2)
    for (let i = 0; i < 3; i++) {
      const d = donateSectPure(st, 'gold', dayKey, weekKey);
      expect(d.ok).toBe(true);
      if (d.ok) st = d.state;
    }
    expect(donateSectPure(st, 'gold', dayKey, weekKey).ok).toBe(false); // Daily cap enforced!

    for (let i = 0; i < 2; i++) {
      const d = donateSectPure(st, 'essence', dayKey, weekKey);
      expect(d.ok).toBe(true);
      if (d.ok) st = d.state;
    }
    expect(donateSectPure(st, 'essence', dayKey, weekKey).ok).toBe(false);
    expect(st.sectCoins).toBe(120 + 3 * 60 + 2 * 110); // 520 Sect Coins
    expect(st.sect.level).toBeGreaterThanOrEqual(2);

    // Upgrade Sect Tech & verify real impact in computeHeroStats + hard Anti-Inflation Caps!
    const beforeKael = computeHeroStats(st, 'kael');
    st.sectCoins = 50_000;
    for (let i = 0; i < 8; i++) {
      const upAtk = upgradeSectTechPure(st, 'atk');
      expect(upAtk.ok).toBe(true);
      if (upAtk.ok) st = upAtk.state;
      const upDef = upgradeSectTechPure(st, 'def');
      expect(upDef.ok).toBe(true);
      if (upDef.ok) st = upDef.state;
    }
    // Attempting level 9 MUST be rejected (strict anti-inflation cap +8%)
    expect(upgradeSectTechPure(st, 'atk').ok).toBe(false);
    expect(upgradeSectTechPure(st, 'def').ok).toBe(false);

    for (let i = 0; i < 10; i++) {
      const upHp = upgradeSectTechPure(st, 'hp');
      if (upHp.ok) st = upHp.state;
      const upLoot = upgradeSectTechPure(st, 'loot');
      if (upLoot.ok) st = upLoot.state;
    }
    const bonuses = getSectTechBonusesPure(st);
    expect(bonuses).toEqual({
      atkPct: SECT_TECH_CAPS.atk,
      defPct: SECT_TECH_CAPS.def,
      hpPct: SECT_TECH_CAPS.hp,
      lootPct: SECT_TECH_CAPS.loot,
    });

    const afterKael = computeHeroStats(st, 'kael');
    expect(afterKael.pAtk).toBeGreaterThan(beforeKael.pAtk);
    expect(afterKael.pDef).toBeGreaterThan(beforeKael.pDef);
    expect(afterKael.hp).toBeGreaterThan(beforeKael.hp);
    expect(getActiveBuffEffects(st).lootMult).toBeCloseTo(1.15, 2);

    // Leave & rejoin preset Sect seamlessly
    const left = leaveSectPure(st);
    expect(left.ok).toBe(true);
    if (!left.ok) return;
    expect(left.state.sect.joined).toBe(false);
    expect(left.state.sectCoins).toBe(st.sectCoins); // Sect coins preserved!
    const rejoined = createOrJoinSectPure(left.state, {
      mode: 'join',
      presetId: PRESET_SECTS[1].id,
      dailyKey: dayKey,
      weeklyKey: weekKey,
    });
    expect(rejoined.ok).toBe(true);
  });

  it('3. 6-Slot Sect Boss (60s battleSim) + Collective HP Milestones + Weekly Sect Shop F2P Tickets', () => {
    let st = createInitialState();
    const dayKey = '2026-07-02';
    const weekKey = '2026-W27';

    const joined = createOrJoinSectPure(st, { mode: 'join', presetId: PRESET_SECTS[0].id, dailyKey: dayKey, weeklyKey: weekKey });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    st = joined.state;

    // Attack Sect Boss with Main 6-Slot Squad (2 daily attempts)
    const atk1 = attackSectBossPure(st, dayKey, weekKey, 7001);
    expect(atk1.ok).toBe(true);
    if (!atk1.ok) return;
    expect(atk1.report.heroSummaries).toHaveLength(6);
    expect(atk1.damage).toBeGreaterThan(0);
    expect(atk1.collectivePct).toBeGreaterThanOrEqual(20); // Player + 7 NPCs cross >=20% collective HP!
    st = atk1.state;

    const atk2 = attackSectBossPure(st, dayKey, weekKey, 7002);
    expect(atk2.ok).toBe(true);
    if (!atk2.ok) return;
    st = atk2.state;
    expect(attackSectBossPure(st, dayKey, weekKey, 7003).ok).toBe(false); // 2/2 cap enforced!

    // Claim 20% Collective Milestone (and prevent double-claim!)
    const ms20 = claimSectBossMilestonePure(st, SECT_BOSS_MILESTONES[0].id, dayKey, weekKey);
    expect(ms20.ok).toBe(true);
    if (!ms20.ok) return;
    expect(ms20.state.jadeCurrency).toBe(st.jadeCurrency + 30);
    expect(claimSectBossMilestonePure(ms20.state, SECT_BOSS_MILESTONES[0].id, dayKey, weekKey).ok).toBe(false);
    st = ms20.state;

    // Weekly Sect Shop F2P Ticket + Targeted Kitab T4 + Gem T4 purchases & weekly stock cap
    st.sectCoins = 2000;
    const prevSeals = st.heroSeals;
    const buySeal1 = buySectShopItemPure(st, 'ss_hero_seal', undefined, dayKey, weekKey);
    expect(buySeal1.ok).toBe(true);
    if (!buySeal1.ok) return;
    expect(buySeal1.state.heroSeals).toBe(prevSeals + 1);

    const buySeal2 = buySectShopItemPure(buySeal1.state, 'ss_hero_seal', undefined, dayKey, weekKey);
    expect(buySeal2.ok).toBe(true);
    if (!buySeal2.ok) return;
    // 3rd purchase in same week MUST fail (weekly limit 2/2!)
    expect(buySectShopItemPure(buySeal2.state, 'ss_hero_seal', undefined, dayKey, weekKey).ok).toBe(false);

    const buyBookT4 = buySectShopItemPure(buySeal2.state, 'ss_inner_t4', 'ia_brk_shatter', dayKey, weekKey);
    expect(buyBookT4.ok).toBe(true);
    if (!buyBookT4.ok) return;
    expect(buyBookT4.state.innerArts[0].bookId).toBe('ia_brk_shatter');
    expect(buyBookT4.state.innerArts[0].tier).toBe(4);

    // Bulk Sect Shop purchase (2× Gulungan Seni Dalam in 1 atomic click, then blocked on exceeding weekly limit!)
    const prevScrolls = buyBookT4.state.innerArtScrolls ?? 0;
    const bulkScrolls = buySectShopItemPure(buyBookT4.state, 'ss_inner_scroll', undefined, dayKey, weekKey, 2);
    expect(bulkScrolls.ok).toBe(true);
    if (!bulkScrolls.ok) return;
    expect(bulkScrolls.count).toBe(2);
    expect(bulkScrolls.state.innerArtScrolls).toBe(prevScrolls + 2);
    expect(buySectShopItemPure(bulkScrolls.state, 'ss_inner_scroll', undefined, dayKey, weekKey, 1).ok).toBe(false);
  });

  it('4. Rotating 3-Theme Seasonal Events, Auto-Tracked Event Missions, 6-Slot Tactical Stages, & Peak T5 Exchange Shop', () => {
    // Deterministic 7-day rotation visits ALL 3 unique themes across 3 consecutive weeks!
    const c1 = getActiveSeasonalEventCycle('2026-07-01');
    const c2 = getActiveSeasonalEventCycle('2026-07-08');
    const c3 = getActiveSeasonalEventCycle('2026-07-15');
    const uniqueThemes = new Set([c1.theme.id, c2.theme.id, c3.theme.id]);
    expect(uniqueThemes.size).toBe(3);
    expect(c1.nextTheme.id).toBe(c2.theme.id);
    expect(c2.nextTheme.id).toBe(c3.theme.id);

    // Pick a date for each theme and verify auto mission tracking, tactical stage simulation, & peak shop redemption!
    const dayKey = '2026-07-01';
    const weekKey = '2026-W27';
    let st = createInitialState();

    // Auto-tracking: normal gameplay quest events ('gacha', 'sect', 'abyss') automatically increment Seasonal Event Missions!
    st = incrementQuestProgressPure(st, 'gacha', 5, dayKey, weekKey);
    st = incrementQuestProgressPure(st, 'sect', 2, dayKey, weekKey);
    const activeTheme = getActiveSeasonalEventCycle(dayKey).theme;
    const gachaMission = activeTheme.missions.find((m) => m.eventType === 'gacha')!;
    expect(st.seasonalEvent.missionProgress[gachaMission.id]).toBe(5);

    const claimM = claimSeasonalMissionPure(st, gachaMission.id, dayKey);
    expect(claimM.ok).toBe(true);
    if (!claimM.ok) return;
    expect(claimM.state.eventCoins).toBe(gachaMission.rewardEventCoins);
    expect(claimM.state.jadeCurrency).toBe(st.jadeCurrency + gachaMission.rewardJade);
    expect(claimSeasonalMissionPure(claimM.state, gachaMission.id, dayKey).ok).toBe(false);
    st = claimM.state;

    // Run Stage 1 with Main 6-Slot Squad via battleSim.ts
    const stage1 = activeTheme.stages[0];
    const run1 = challengeSeasonalStagePure(st, stage1.id, dayKey, 8080);
    expect(run1.ok).toBe(true);
    if (!run1.ok) return;
    expect(run1.report.heroSummaries).toHaveLength(6);
    expect(run1.report.totalDamage).toBeGreaterThan(0);

    // Verify all 3 themes execute Stage 1 cleanly without NaN or crashes (Kroco AoE, Shielded Boss, Enraged Boss)
    for (const d of ['2026-07-01', '2026-07-08', '2026-07-15']) {
      const th = getActiveSeasonalEventCycle(d).theme;
      const r = challengeSeasonalStagePure(createInitialState(), th.stages[0].id, d, 9090);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(Number.isFinite(r.report.totalDamage)).toBe(true);
        expect(r.report.heroSummaries).toHaveLength(6);
      }
    }

    // Event Exchange Shop Peak Prizes: Kitab T5 Mythic Pilihan + Batu Roh T5 Pilihan + Stock Limit guard
    st.eventCoins = 1500;
    const buyT5Book = buySeasonalShopItemPure(st, 'ev_book_t5', 'ia_sup_battery', dayKey);
    expect(buyT5Book.ok).toBe(true);
    if (!buyT5Book.ok) return;
    expect(buyT5Book.state.innerArts[0].bookId).toBe('ia_sup_battery');
    expect(buyT5Book.state.innerArts[0].tier).toBe(5);
    // Stock limit 1/1 enforced!
    expect(buySeasonalShopItemPure(buyT5Book.state, 'ev_book_t5', 'ia_sup_battery', dayKey).ok).toBe(false);

    const buyT5Gem = buySeasonalShopItemPure(buyT5Book.state, 'ev_gem_t5', 'topaz', dayKey);
    expect(buyT5Gem.ok).toBe(true);
    if (!buyT5Gem.ok) return;
    expect(buyT5Gem.state.gems[0].kind).toBe('topaz');
    expect(buyT5Gem.state.gems[0].tier).toBe(5);
  });
});
