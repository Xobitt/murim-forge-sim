import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  LogOut,
  Shield,
  ShoppingBag,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  ENEMY_MAP,
  FACTIONS,
  FACTION_MAP,
  GEM_KINDS,
  GEM_META,
  HEROES,
  HERO_MAP,
  INNER_ARTS,
  MAX_SECT_LEVEL,
  PRESET_SECTS,
  ROLE_MAP,
  SECT_BOSS_MILESTONES,
  SECT_CREATE_GOLD_COST,
  SECT_DONATE_ESSENCE_COST,
  SECT_DONATE_ESSENCE_LIMIT,
  SECT_DONATE_GOLD_COST,
  SECT_DONATE_GOLD_LIMIT,
  SECT_EMBLEMS,
  SECT_SHOP_ITEMS,
  SECT_TECH_DEFS,
  createDefaultSectState,
  getSectTechBonusesPure,
  getSectTechUpgradeCost,
  getSectXpForNextLevel,
} from '../../core/engine';
import { services } from '../../services';
import type { BattleSimReport, GemKind, HeroFactionId, SectEmblemId } from '../../core/types';
import { BattleReportModal } from '../../components/BattleReportModal';
import { QuantityActionControl } from '../../components/QuantityActionControl';

interface Props {
  onClose: () => void;
}

type SectTab = 'hall' | 'tech' | 'boss' | 'shop';

export const SectHallModal: React.FC<Props> = ({ onClose }) => {
  const g = useGame();
  const { state, totalRosterCp } = g;

  const dailyKey = services.time.getDailyKey();
  const weeklyKey = services.time.getWeeklyKey();
  const syncedState = useMemo(
    () => services.sect.syncDailyState(state, totalRosterCp, dailyKey, weeklyKey),
    [dailyKey, state, totalRosterCp, weeklyKey],
  );
  const sect = syncedState.sect ?? createDefaultSectState(dailyKey, weeklyKey);

  const [tab, setTab] = useState<SectTab>('hall');
  const [createName, setCreateName] = useState<string>('Sekte Bara Langit');
  const [createEmblem, setCreateEmblem] = useState<SectEmblemId>('dragon');
  const [createFaction, setCreateFaction] = useState<HeroFactionId>('naga_kaisar');
  const [viewingReport, setViewingReport] = useState<BattleSimReport | null>(null);

  // Sect Shop choices
  const [shopHero, setShopHero] = useState<string>('kael');
  const [shopBook, setShopBook] = useState<string>(INNER_ARTS[0]?.id ?? 'ia_tank_aegis');
  const [shopGem, setShopGem] = useState<GemKind>('ruby');

  const techBonuses = useMemo(() => getSectTechBonusesPure(syncedState), [syncedState]);
  const factionMeta = FACTION_MAP[sect.factionId] ?? FACTIONS[0];
  const emblemMeta = SECT_EMBLEMS.find((e) => e.id === sect.emblem) ?? SECT_EMBLEMS[0];

  const boss = sect.boss;
  const bossTotalDmg = boss.playerDamage + boss.npcDamage;
  const bossPct = Math.min(100, Math.round((bossTotalDmg / Math.max(1, boss.maxHp)) * 100));
  const bossDef = ENEMY_MAP[boss.bossEnemyId];
  const bossPortrait = bossDef ? `/assets/bosses/${bossDef.portraitKey}.webp` : '/assets/bosses/boss_tian_mo.webp';

  const xpNext = getSectXpForNextLevel(sect.level);
  const xpPct = Math.min(100, Math.round((sect.xp / Math.max(1, xpNext)) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-3">
      <div className="obsidian-glass murim-ornate flex h-[92dvh] max-h-[680px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-emerald-400/45 shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/30 bg-[#101414] px-3 py-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-400/60 bg-emerald-500/15 text-emerald-300">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-emerald-200 truncate">
                {sect.joined ? `${sect.name} (Lv.${sect.level})` : 'Balai Sekte & Klan Murim'}
              </h2>
              <p className="text-[10px] text-zinc-400 truncate">
                {sect.joined
                  ? `${factionMeta.name} · ${sect.members.length} Pendekar · Struktur Siap-Online v4.0`
                  : 'Dirikan Sekte sendiri atau bergabung ke salah satu dari 3 Faksi Murim'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/55 px-2 py-1 text-amber-200">
              <Coins className="h-3 w-3 text-amber-300" />
              {(state.sectCoins ?? 0).toLocaleString('id-ID')} Koin Sekte
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Balai Sekte"
              className="btn-murim-obsidian inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {!sect.joined ? (
          /* Onboarding: Join Preset Sect OR Create Custom Sect */
          <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-2 min-h-0">
            {/* Join Preset Sects */}
            <section className="flex flex-col gap-2 rounded-2xl border border-emerald-500/35 bg-black/55 p-3">
              <div>
                <h3 className="font-display text-sm font-bold text-emerald-200">Gabung Sekte Terdaftar (Gratis)</h3>
                <p className="text-[10px] text-zinc-400">
                  Langsung bergabung +120 Koin Sekte, 7 rekan pendekar aktif harian, Boss Sekte 6 Slot, &amp; Toko Sekte Mingguan!
                </p>
              </div>
              <div className="space-y-2">
                {PRESET_SECTS.map((p) => {
                  const emb = SECT_EMBLEMS.find((e) => e.id === p.emblem) ?? SECT_EMBLEMS[0];
                  const fac = FACTION_MAP[p.factionId];
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#121218] p-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <img
                          src={emb.icon}
                          alt={p.name}
                          className="h-10 w-10 shrink-0 rounded-lg border border-amber-400/45 bg-black/70 p-1 object-contain"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-xs font-bold text-[#f2ece1]">{p.name}</span>
                            <span className={`rounded border px-1.5 py-0.2 text-[8.5px] font-bold ${fac.badgeCls}`}>
                              {fac.shortName}
                            </span>
                          </div>
                          <p className="text-[9.5px] text-zinc-400 truncate">{p.motto}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => g.handleCreateOrJoinSect({ mode: 'join', presetId: p.id })}
                        className="btn-murim-jade min-h-[32px] shrink-0 rounded-lg px-3 text-[10px] font-bold"
                      >
                        Gabung
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Create Custom Sect */}
            <section className="flex flex-col justify-between gap-2.5 rounded-2xl border border-amber-500/35 bg-black/55 p-3">
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-display text-sm font-bold text-amber-200 flex items-center gap-1.5">
                    <Crown className="h-4 w-4 text-amber-400" /> Dirikan Sekte Baru
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    Pilih nama, lambang, dan afiliasi Faksi Murim. Biaya pendirian{' '}
                    <strong className="text-amber-300">{SECT_CREATE_GOLD_COST.toLocaleString('id-ID')}g</strong>.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-300">Nama Sekte (3–28 karakter)</label>
                  <input
                    type="text"
                    maxLength={28}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="Contoh: Sekte Bara Langit"
                    className="w-full rounded-xl border border-zinc-700 bg-[#0d0c12] px-3 py-2 text-xs font-bold text-[#f2ece1] focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-zinc-300">Afiliasi Faksi Murim</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {FACTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setCreateFaction(f.id)}
                        className={`rounded-lg border px-2 py-1.5 text-[9.5px] font-bold ${
                          createFaction === f.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                            : 'border-zinc-800 bg-black/50 text-zinc-400'
                        }`}
                      >
                        {f.shortName}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-zinc-300">Pilih Lambang Sekte</div>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {SECT_EMBLEMS.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setCreateEmblem(e.id)}
                        className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[8.5px] font-bold ${
                          createEmblem === e.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                            : 'border-zinc-800 bg-black/55 text-zinc-400'
                        }`}
                      >
                        <img src={e.icon} alt={e.name} className="h-6 w-6 object-contain" />
                        <span className="truncate w-full text-center">{e.name.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={state.gold < SECT_CREATE_GOLD_COST || createName.trim().length < 3}
                onClick={() =>
                  g.handleCreateOrJoinSect({
                    mode: 'create',
                    name: createName,
                    emblem: createEmblem,
                    factionId: createFaction,
                  })
                }
                className="btn-murim-gold min-h-[38px] w-full rounded-xl text-xs font-bold text-black disabled:opacity-35"
              >
                Dirikan Sekte ({SECT_CREATE_GOLD_COST.toLocaleString('id-ID')}g)
              </button>
            </section>
          </div>
        ) : (
          /* Joined Sect Dashboard */
          <>
            {/* Sub-Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-black/55 px-3 py-1.5 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'hall', label: 'Aula & Donasi', icon: <Users className="h-3.5 w-3.5" /> },
                    { id: 'tech', label: 'Teknologi Sekte', icon: <Shield className="h-3.5 w-3.5" /> },
                    { id: 'boss', label: `Boss Sekte (${bossPct}%)`, icon: <Swords className="h-3.5 w-3.5" /> },
                    { id: 'shop', label: 'Toko Sekte (F2P)', icon: <ShoppingBag className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-bold ${
                      tab === t.id
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                        : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={g.handleLeaveSect}
                className="btn-murim-obsidian inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[9.5px] font-bold text-rose-300"
              >
                <LogOut className="h-3 w-3" /> Keluar Sekte
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 min-h-0">
              {tab === 'hall' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1.2fr]">
                  {/* Left: Identity + Daily Donations */}
                  <div className="space-y-2.5">
                    <div className="rounded-2xl border border-emerald-500/35 bg-black/55 p-3 space-y-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={emblemMeta.icon}
                          alt={sect.name}
                          className="h-12 w-12 shrink-0 rounded-xl border border-amber-400/55 bg-black/75 p-1 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-bold text-amber-200">{sect.name}</span>
                            <span className={`rounded border px-1.5 py-0.2 text-[8.5px] font-bold ${factionMeta.badgeCls}`}>
                              {factionMeta.shortName}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[9.5px] text-zinc-400">
                            <span>Level Sekte {sect.level}/{MAX_SECT_LEVEL}</span>
                            <span>{sect.xp}/{xpNext} XP</span>
                          </div>
                          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${xpPct}%` }} />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[9.5px] font-bold pt-1">
                        <span className="rounded bg-rose-950/50 border border-rose-500/40 px-2 py-0.5 text-rose-200">
                          ATK +{techBonuses.atkPct}%
                        </span>
                        <span className="rounded bg-sky-950/50 border border-sky-500/40 px-2 py-0.5 text-sky-200">
                          DEF +{techBonuses.defPct}%
                        </span>
                        <span className="rounded bg-emerald-950/50 border border-emerald-500/40 px-2 py-0.5 text-emerald-200">
                          HP +{techBonuses.hpPct}%
                        </span>
                        <span className="rounded bg-amber-950/50 border border-amber-500/40 px-2 py-0.5 text-amber-200">
                          Loot +{techBonuses.lootPct}%
                        </span>
                      </div>
                    </div>

                    {/* Daily Donations */}
                    <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-3 space-y-2">
                      <div className="font-display text-xs font-bold text-amber-200 flex items-center gap-1.5">
                        <Flame className="h-3.5 w-3.5 text-amber-400" /> Donasi Harian Sekte
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={
                            sect.dailyDonateGoldCount >= SECT_DONATE_GOLD_LIMIT ||
                            state.gold < SECT_DONATE_GOLD_COST
                          }
                          onClick={() => g.handleDonateSect('gold')}
                          className="btn-murim-gold flex flex-col items-start gap-0.5 rounded-xl p-2.5 text-left text-black disabled:opacity-35"
                        >
                          <span className="text-[11px] font-bold">
                            Donasi Gold ({sect.dailyDonateGoldCount}/{SECT_DONATE_GOLD_LIMIT})
                          </span>
                          <span className="text-[9.5px] font-semibold text-amber-950">
                            {SECT_DONATE_GOLD_COST.toLocaleString('id-ID')}g → +60 Koin &amp; +40 XP
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={
                            sect.dailyDonateEssenceCount >= SECT_DONATE_ESSENCE_LIMIT ||
                            (state.consumables.reforgeCrystal ?? 0) < SECT_DONATE_ESSENCE_COST
                          }
                          onClick={() => g.handleDonateSect('essence')}
                          className="btn-murim-jade flex flex-col items-start gap-0.5 rounded-xl p-2.5 text-left disabled:opacity-35"
                        >
                          <span className="text-[11px] font-bold">
                            Donasi Esensi ({sect.dailyDonateEssenceCount}/{SECT_DONATE_ESSENCE_LIMIT})
                          </span>
                          <span className="text-[9.5px] text-emerald-100">
                            1× Reforge Essence → +110 Koin &amp; +80 XP
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: ID-Based Members Roster (Online-ready v4.0) */}
                  <div className="rounded-2xl border border-zinc-800 bg-black/55 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-xs font-bold text-emerald-200">
                        Anggota Sekte ({sect.members.length}/8)
                      </h3>
                      <span className="rounded border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-300">
                        Kontribusi Harian Aktif
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                      {sect.members.map((m) => {
                        const avatar = HERO_MAP[m.avatarHeroId]?.portrait ?? '/assets/heroes/hero_kael.webp';
                        return (
                          <div
                            key={m.id}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10px] ${
                              m.isPlayer
                                ? 'border-amber-400/60 bg-amber-950/30'
                                : 'border-zinc-800 bg-black/50'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={avatar}
                                alt={m.name}
                                className="h-7 w-7 shrink-0 rounded-lg border border-zinc-700 object-cover object-top"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-[#f2ece1] truncate">
                                  {m.name} {m.isPlayer && <span className="text-amber-300">(Anda)</span>}
                                </div>
                                <div className="text-[8.5px] text-zinc-400">
                                  {m.roleTitle} · CP {m.cp.toLocaleString('id-ID')}
                                </div>
                              </div>
                            </div>
                            <div className="text-right text-[9px] shrink-0">
                              <div className="font-bold text-amber-300">
                                Boss: {m.dailyBossDamage.toLocaleString('id-ID')}
                              </div>
                              <div className="text-zinc-400">Aktivitas: {m.dailyActivity}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'tech' && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3 py-2 text-[10.5px] text-emerald-100">
                    <strong>Teknologi Sekte Anti-Inflasi:</strong> Bonus pasif universal masuk langsung ke{' '}
                    <code>computeHeroStats()</code> seluruh 18 Pendekar dengan cap aman (<strong>+8% ATK, +8% DEF, +10% HP, +15% Loot</strong>) agar kalibrasi tempur v3.5.12 tetap seimbang.
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {SECT_TECH_DEFS.map((t) => {
                      const lv = sect.tech[t.key] ?? 0;
                      const cost = getSectTechUpgradeCost(t.key, lv);
                      const curBonus = Math.round(lv * t.perLevelPct * 10) / 10;
                      const canUp = !cost.maxed && (state.sectCoins ?? 0) >= cost.costCoins;
                      return (
                        <div
                          key={t.key}
                          className="flex flex-col justify-between gap-2 rounded-2xl border border-zinc-800 bg-black/60 p-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display text-xs font-bold" style={{ color: t.color }}>
                                {t.name}
                              </span>
                              <span className="rounded bg-black/80 border border-zinc-700 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200">
                                Lv.{lv}/{t.maxLevel}
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-400">{t.desc}</p>
                            <div className="text-[11px] font-bold text-emerald-300">
                              Aktif: +{curBonus}% <span className="text-zinc-500">/ Maks +{t.maxBonusPct}%</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canUp}
                            onClick={() => g.handleUpgradeSectTech(t.key)}
                            className="btn-murim-gold min-h-[32px] w-full rounded-xl text-[10.5px] font-bold text-black disabled:opacity-35"
                          >
                            {cost.maxed ? 'MAX LEVEL' : `Tingkatkan (${cost.costCoins} Koin Sekte)`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'boss' && (
                <div className="space-y-3">
                  {/* Boss Header & Collective HP */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-black/65 p-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={bossPortrait}
                        alt={boss.bossName}
                        className="h-16 w-16 shrink-0 rounded-xl border border-rose-400/60 object-cover object-top"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display text-sm font-bold text-rose-200">{boss.bossName}</h3>
                          <span className="rounded bg-rose-950/70 border border-rose-500/45 px-1.5 py-0.2 text-[9px] font-bold text-rose-200">
                            Regu 6 Slot · 60d · Bar Qi &amp; Perisai Fase
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <span className="text-zinc-300">
                            HP Kolektif Terkikis: <strong className="text-amber-300">{bossPct}%</strong> (Anda:{' '}
                            {boss.playerDamage.toLocaleString('id-ID')} + Rekan NPC:{' '}
                            {boss.npcDamage.toLocaleString('id-ID')})
                          </span>
                          <span className="font-bold text-zinc-400">
                            Target: {boss.maxHp.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
                          <div className="h-full rounded-full bg-rose-500 transition-all" style={{ width: `${bossPct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={boss.attemptsUsed >= boss.maxAttempts}
                        onClick={() => {
                          const res = g.handleAttackSectBoss();
                          if (res.ok) setViewingReport(res.report);
                        }}
                        className="btn-murim-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-black disabled:opacity-35"
                      >
                        <Swords className="h-4 w-4" />
                        Serang ({boss.maxAttempts - boss.attemptsUsed}/{boss.maxAttempts})
                      </button>
                      {boss.lastReport && (
                        <button
                          type="button"
                          onClick={() => setViewingReport(boss.lastReport ?? null)}
                          className="btn-murim-obsidian min-h-[38px] rounded-xl px-3 text-[10.5px] font-bold text-amber-200"
                        >
                          Laporan Tempur
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 5 Collective Milestones */}
                  <div className="space-y-1.5">
                    <h4 className="font-display text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5 text-amber-400" /> Hadiah Milestone Kolektif Sekte
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      {SECT_BOSS_MILESTONES.map((ms) => {
                        const claimed = boss.claimedMilestones.includes(ms.id);
                        const ready = !claimed && bossPct >= ms.pctThreshold;
                        return (
                          <div
                            key={ms.id}
                            className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 text-[10px] ${
                              claimed
                                ? 'border-emerald-500/40 bg-emerald-950/20 opacity-80'
                                : ready
                                  ? 'border-amber-400 bg-amber-950/35'
                                  : 'border-zinc-800 bg-black/55'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between font-bold">
                                <span className="text-amber-300">{ms.pctThreshold}% HP</span>
                                {claimed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                              </div>
                              <div className="text-[9.5px] text-zinc-200 leading-snug">{ms.label}</div>
                            </div>
                            <button
                              type="button"
                              disabled={!ready}
                              onClick={() => g.handleClaimSectBossMilestone(ms.id)}
                              className={`min-h-[28px] w-full rounded-lg text-[9.5px] font-bold disabled:opacity-35 ${
                                ready ? 'btn-murim-gold text-black' : 'btn-murim-obsidian text-zinc-400'
                              }`}
                            >
                              {claimed ? 'Diklaim' : ready ? 'Klaim' : 'Terkunci'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'shop' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-black/55 px-3 py-2 text-xs">
                    <div>
                      <div className="font-display font-bold text-amber-200">Toko Sekte Mingguan (Jalur F2P)</div>
                      <p className="text-[10px] text-zinc-400">
                        Stok reset setiap Senin 00:00 — sumber F2P konsisten untuk 3 Tiket Gacha, Pecahan Hero, Kitab T4, &amp; Batu T4!
                      </p>
                    </div>
                    <span className="rounded-lg border border-amber-400/50 bg-amber-950/55 px-2.5 py-1 font-bold text-amber-200">
                      {(state.sectCoins ?? 0).toLocaleString('id-ID')} Koin Sekte
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {SECT_SHOP_ITEMS.map((item) => {
                      const used = sect.weeklyShopClaims[item.id] ?? 0;
                      const remaining = Math.max(0, item.weeklyLimit - used);
                      const soldOut = remaining <= 0;
                      const maxQty = Math.min(
                        remaining,
                        Math.floor(Math.max(0, state.sectCoins ?? 0) / Math.max(1, item.costSectCoins)),
                      );
                      const choice =
                        item.choiceType === 'hero'
                          ? shopHero
                          : item.choiceType === 'inner_art'
                            ? shopBook
                            : item.choiceType === 'gem'
                              ? shopGem
                              : undefined;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 bg-black/60 p-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start gap-2">
                              <img
                                src={
                                  item.choiceType === 'hero'
                                    ? (HERO_MAP[shopHero]?.portrait ?? item.icon)
                                    : item.choiceType === 'gem'
                                      ? GEM_META[shopGem].icon
                                      : item.icon
                                }
                                alt={item.label}
                                className="h-9 w-9 shrink-0 rounded-lg border border-amber-400/40 bg-black/70 object-cover object-top"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1 text-[8.5px]">
                                  <span className="font-black text-emerald-300">{item.badge}</span>
                                  <span className="text-zinc-400">
                                    {used}/{item.weeklyLimit}
                                  </span>
                                </div>
                                <div className="text-[11px] font-bold text-[#f2ece1] leading-tight">{item.label}</div>
                              </div>
                            </div>
                            <p className="text-[9.5px] text-zinc-400 leading-snug">{item.desc}</p>

                            {item.choiceType === 'hero' && (
                              <select
                                aria-label="Pilih Hero Toko Sekte"
                                value={shopHero}
                                onChange={(e) => setShopHero(e.target.value)}
                                className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-amber-200"
                              >
                                {HEROES.map((h) => (
                                  <option key={h.id} value={h.id}>
                                    {h.name} ({ROLE_MAP[h.roleId]?.name})
                                  </option>
                                ))}
                              </select>
                            )}
                            {item.choiceType === 'inner_art' && (
                              <select
                                aria-label="Pilih Kitab Toko Sekte"
                                value={shopBook}
                                onChange={(e) => setShopBook(e.target.value)}
                                className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-purple-200"
                              >
                                {INNER_ARTS.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name} ({ROLE_MAP[b.roleId]?.name})
                                  </option>
                                ))}
                              </select>
                            )}
                            {item.choiceType === 'gem' && (
                              <select
                                aria-label="Pilih Batu Toko Sekte"
                                value={shopGem}
                                onChange={(e) => setShopGem(e.target.value as GemKind)}
                                className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-sky-200"
                              >
                                {GEM_KINDS.map((k) => (
                                  <option key={k} value={k}>
                                    {GEM_META[k].name} T4
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <QuantityActionControl
                            compact
                            maxQty={maxQty}
                            maxCap={Math.max(1, remaining)}
                            disabled={soldOut}
                            ariaLabelPrefix={item.label}
                            onExecute={(qty) => g.handleBuySectShop(item.id, choice, qty)}
                            formatActionLabel={(qty) =>
                              soldOut
                                ? 'Stok Habis'
                                : `Beli ×${qty} (${(qty * item.costSectCoins).toLocaleString('id-ID')} Koin)`
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {viewingReport && <BattleReportModal report={viewingReport} onClose={() => setViewingReport(null)} />}
    </div>
  );
};
