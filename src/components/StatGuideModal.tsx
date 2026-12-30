import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Compass, Layers, Shield, Sparkles, Swords, X } from 'lucide-react';
import {
  ARCHITECTURE_CONTRACTS,
  COMBAT_MECHANIC_GLOSSARY,
  COMBAT_STAT_GUIDES,
  FACTIONS,
  GEM_FORMATIONS,
  GEM_FORMATION_MAP,
  HERO_BUILD_PROFILES,
  HERO_MAP,
  INNER_ART_MAP,
  MIXED_GEM_RESONANCE,
  PRIMARY_ATTR_GUIDES,
  ROLE_BUILD_GUIDES,
  ROLE_MAP,
  ROLE_SYNERGY_GUIDES,
  SUBSTAT_POOL_MAP,
  TEAM_COMP_GUIDES,
  WEAPON_CLASS_META,
  computeHeroStats,
  getHeroRequiredWeaponClass,
  getRoleCombatProfile,
  resolveStatGuideTarget,
  type StatGuideTab,
} from '../core/engine';
import type { ForgeSubTab, GameState, HeroComputedStats, TabId } from '../core/types';

interface Props {
  statKey?: string;
  heroId?: string;
  state: GameState;
  onNavigate: (tab: TabId, forgeSubTab?: ForgeSubTab) => void;
  onApplyTeamComp?: (heroIds: string[], compName: string) => boolean;
  onClose: () => void;
}

const CATEGORY_META: Record<'core' | 'offense' | 'defense' | 'tactical', { label: string; cls: string }> = {
  core: { label: 'Stat Inti', cls: 'border-zinc-700 bg-zinc-900 text-zinc-200' },
  offense: { label: 'Serangan', cls: 'border-rose-500/45 bg-rose-950/45 text-rose-200' },
  defense: { label: 'Pertahanan', cls: 'border-sky-500/45 bg-sky-950/45 text-sky-200' },
  tactical: { label: 'Taktis & Qi', cls: 'border-emerald-500/45 bg-emerald-950/45 text-emerald-200' },
};

function formatHeroStatValue(stats: HeroComputedStats, key: string): string | null {
  switch (key) {
    case 'vit': return stats.vit.toLocaleString('id-ID');
    case 'str': return stats.str.toLocaleString('id-ID');
    case 'agi': return stats.agi.toLocaleString('id-ID');
    case 'int': return stats.int.toLocaleString('id-ID');
    case 'spi': return stats.spi.toLocaleString('id-ID');
    case 'atk': return stats.atk.toLocaleString('id-ID');
    case 'pAtk': return (stats.pAtk ?? stats.atk).toLocaleString('id-ID');
    case 'mAtk': return (stats.mAtk ?? stats.atk).toLocaleString('id-ID');
    case 'def': return stats.def.toLocaleString('id-ID');
    case 'pDef': return (stats.pDef ?? stats.def).toLocaleString('id-ID');
    case 'mDef': return (stats.mDef ?? stats.def).toLocaleString('id-ID');
    case 'hp': return stats.hp.toLocaleString('id-ID');
    case 'spd': return stats.spd.toLocaleString('id-ID');
    case 'crit': return `${stats.crit}%`;
    case 'critDmg': return `${stats.critDmg}%`;
    case 'armorPen': return `${stats.armorPen}%`;
    case 'bossDmg': return `+${stats.bossDmg}%`;
    case 'dmgRed': return `${stats.dmgRed}%`;
    case 'blockPct': return `${stats.blockPct}%`;
    case 'eva': return `${stats.eva}%`;
    case 'lifesteal': return `${stats.lifesteal}%`;
    case 'acc': return `${stats.acc}%`;
    case 'skillDmgPct': return `+${stats.skillDmgPct}%`;
    case 'healingPowerPct': return `+${stats.healingPowerPct}%`;
    case 'healingReceivedPct': return `+${stats.healingReceivedPct}%`;
    case 'hpRegenPct': return `+${stats.hpRegenPct}%/d`;
    case 'effectAccPct': return `+${stats.effectAccPct}%`;
    case 'qiGainPct': return `+${stats.qiGainPct}%`;
    case 'finalDmgPct': return `+${stats.finalDmgPct}%`;
    default: return null;
  }
}

export const StatGuideModal: React.FC<Props> = ({ statKey, heroId, state, onNavigate, onApplyTeamComp, onClose }) => {
  const initial = useMemo(() => resolveStatGuideTarget(statKey), [statKey]);
  const [tab, setTab] = useState<StatGuideTab>(initial.tab);
  const [selectedKey, setSelectedKey] = useState<string>(initial.highlightKey);

  useEffect(() => {
    const resolved = resolveStatGuideTarget(statKey);
    setTab(resolved.tab);
    setSelectedKey(resolved.highlightKey);
  }, [statKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const hero = heroId ? HERO_MAP[heroId] : undefined;
  const heroStats = useMemo(
    () => (hero ? computeHeroStats(state, hero.id) : null),
    [hero, state],
  );
  const heroProfile = hero ? getRoleCombatProfile(hero.roleId) : null;
  const heroWeaponMeta = hero ? WEAPON_CLASS_META[getHeroRequiredWeaponClass(hero.id)] : null;

  const focusedLiveValue = useMemo(() => {
    if (!heroStats) return null;
    const key = selectedKey || heroProfile?.primaryAttr || 'vit';
    const val = formatHeroStatValue(heroStats, key);
    return val ? { key, val } : null;
  }, [heroProfile?.primaryAttr, heroStats, selectedKey]);

  const isPriorityForHero = useMemo(() => {
    if (!hero || !selectedKey) return null;
    const primary = PRIMARY_ATTR_GUIDES.find((p) => p.key === selectedKey);
    if (primary) return primary.mainRoles.includes(hero.roleId);
    const combat = COMBAT_STAT_GUIDES.find((c) => c.key === selectedKey);
    if (combat) return combat.priorityRoles.includes(hero.roleId);
    return null;
  }, [hero, selectedKey]);

  const jumpTo = (navTab?: TabId, forgeSubTab?: ForgeSubTab) => {
    if (!navTab) return;
    onClose();
    onNavigate(navTab, forgeSubTab);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2 sm:p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Panduan Stat & Build Murim"
        className="murim-ornate flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 bg-[#121018] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/25 bg-[#181421] px-3.5 py-2.5 shrink-0">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-amber-200">
              <BookOpen className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate">Panduan Arsitektur, Sinergi 6-Slot &amp; Mekanik Murim</span>
            </h2>
            <p className="text-[9.5px] text-zinc-400">
              Fixed vs Adaptif · Sinergi Role &amp; 3 Faksi · Glosarium Mekanik Baru · Kitab Seni Dalam
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup Panduan Stat"
            onClick={onClose}
            className="btn-murim-obsidian flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Hero Context Strip */}
        {hero && heroStats && heroProfile && heroWeaponMeta && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-amber-950/20 px-3.5 py-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={hero.portrait}
                alt={hero.name}
                className={`h-9 w-9 shrink-0 rounded-lg border-2 object-cover object-top ${
                  (hero.rarityTier ?? 'SSR') === 'SSR' ? 'border-amber-400/85' : 'border-purple-400/80'
                }`}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#f2ece1]">
                  <span>{hero.name}</span>
                  <span
                    className={`rounded border px-1 py-0.2 text-[8px] font-black tracking-wider ${
                      (hero.rarityTier ?? 'SSR') === 'SSR'
                        ? 'border-amber-400/80 bg-amber-500/25 text-amber-200'
                        : 'border-purple-400/75 bg-purple-950/75 text-purple-200'
                    }`}
                  >
                    {hero.rarityTier ?? 'SSR'}
                  </span>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[9px] text-amber-300 border border-amber-400/40">
                    {heroProfile.title}
                  </span>
                  <span className="text-[9px] font-semibold" style={{ color: heroWeaponMeta.color }}>
                    · {heroWeaponMeta.name}
                  </span>
                </div>
                <div className="text-[9.5px] text-zinc-400">
                  Atribut Utama:{' '}
                  <strong className="text-amber-300 uppercase">{heroProfile.primaryAttr}</strong> · CP{' '}
                  <strong className="text-zinc-200">{heroStats.cp.toLocaleString('id-ID')}</strong>
                </div>
              </div>
            </div>
            {focusedLiveValue && (
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-black/55 px-2.5 py-1 text-[10px]">
                <span className="text-zinc-400">Nilai Saat Ini:</span>
                <strong className="text-amber-300">{focusedLiveValue.val}</strong>
                {isPriorityForHero !== null && (
                  <span
                    className={`rounded px-1.5 py-0.2 text-[8.5px] font-bold border ${
                      isPriorityForHero
                        ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {isPriorityForHero ? 'Prioritas Role' : 'Sekunder'}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* 4-Tab Navigation */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-zinc-800/80 bg-[#14111b] px-3 py-2 sm:grid-cols-4 shrink-0">
          <button
            type="button"
            onClick={() => setTab('contracts')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-2 text-[10px] font-bold transition-colors ${
              tab === 'contracts'
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Kontrak &amp; Sinergi</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('primary')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-2 text-[10px] font-bold transition-colors ${
              tab === 'primary'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">5 Atribut Induk</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('combat')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-2 text-[10px] font-bold transition-colors ${
              tab === 'combat'
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Swords className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Stat &amp; Mekanik</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('builds')}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-2 text-[10px] font-bold transition-colors ${
              tab === 'builds'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-black/45 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Build 18 Hero &amp; Regu</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-0">
          {tab === 'contracts' && (
            <div className="space-y-3">
              {/* 4-Card Fixed vs Adaptive & Universal vs Specific Contract */}
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {ARCHITECTURE_CONTRACTS.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-1.5"
                    style={{ borderColor: `${c.color}55` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="rounded-md border px-2 py-0.5 text-[8.5px] font-black uppercase tracking-wide"
                        style={{ borderColor: `${c.color}77`, color: c.color, backgroundColor: `${c.color}18` }}
                      >
                        {c.badge}
                      </span>
                      {c.navTab && c.ctaLabel && (
                        <button
                          type="button"
                          onClick={() => jumpTo(c.navTab, c.forgeSubTab)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2 py-0.5 text-[9px] font-bold text-amber-200 hover:border-amber-400"
                        >
                          <span>{c.ctaLabel}</span>
                          <ArrowRight className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                    <h3 className="font-display text-xs font-bold text-[#f2ece1]">{c.title}</h3>
                    <p className="text-[10px] text-zinc-200 leading-snug">{c.summary}</p>
                    <ul className="space-y-0.5 text-[9.5px] text-zinc-400 leading-snug">
                      {c.bullets.map((b, i) => (
                        <li key={i}>• {b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {/* 6-Slot Squad Role Synergies */}
              <div className="rounded-xl border border-amber-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-amber-200">
                    ✦ Sinergi Formasi Role (Regu Utama 6 Slot)
                  </div>
                  <span className="text-[9px] text-zinc-400">Harmoni 6 Role atau Sinergi Ganda (2+ Role sama)</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {ROLE_SYNERGY_GUIDES.map((rs) => (
                    <div key={rs.id} className="rounded-lg border border-zinc-800 bg-black/60 p-2 text-[9.5px] space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold truncate" style={{ color: rs.color }}>
                          {rs.name}
                        </span>
                        <span className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.2 text-[8px] font-bold text-zinc-300">
                          {rs.req}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-300 leading-snug">{rs.effect}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 Murim Factions (2 / 4 / 6) */}
              <div className="rounded-xl border border-purple-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-purple-200">
                    ✦ Sinergi 3 Faksi Murim (2 / 4 / 6 Pendekar)
                  </div>
                  <span className="text-[9px] text-zinc-400">Kombinasi 2+2+2, 4+2, atau 6/6 aktif otomatis</span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {FACTIONS.map((fac) => (
                    <div
                      key={fac.id}
                      className="rounded-xl border bg-black/60 p-2.5 space-y-1.5"
                      style={{ borderColor: `${fac.color}55` }}
                    >
                      <div>
                        <div className="font-display text-xs font-bold" style={{ color: fac.color }}>
                          {fac.name}
                        </div>
                        <div className="text-[9px] text-zinc-400">{fac.tagline}</div>
                      </div>
                      <div className="space-y-1 text-[9.5px]">
                        {fac.bonuses.map((bt) => (
                          <div key={bt.pieces} className="rounded-lg border border-zinc-800/90 bg-black/50 px-2 py-1">
                            <span className="font-black mr-1" style={{ color: fac.color }}>
                              ({bt.pieces})
                            </span>
                            <span className="text-zinc-200">{bt.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {tab === 'primary' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {PRIMARY_ATTR_GUIDES.map((attr) => {
                const isFocused = selectedKey === attr.key;
                const liveVal = heroStats ? formatHeroStatValue(heroStats, attr.key) : null;
                return (
                  <div
                    key={attr.key}
                    onClick={() => setSelectedKey(attr.key)}
                    className={`rounded-xl border p-3 space-y-2 transition-colors cursor-pointer ${
                      isFocused
                        ? 'border-amber-400 bg-amber-950/25'
                        : 'border-zinc-800 bg-black/45 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-lg border px-2 py-0.5 font-display text-xs font-black"
                          style={{
                            borderColor: `${attr.color}88`,
                            color: attr.color,
                            backgroundColor: `${attr.color}18`,
                          }}
                        >
                          {attr.code}
                        </span>
                        <div>
                          <div className="font-display text-xs font-bold text-[#f2ece1]">{attr.name}</div>
                          <div className="text-[9.5px] text-zinc-400">{attr.mainRolesLabel}</div>
                        </div>
                      </div>
                      {liveVal && (
                        <span className="rounded-lg border border-zinc-700 bg-black/60 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {liveVal}
                        </span>
                      )}
                    </div>

                    <ul className="space-y-1 text-[10px] text-zinc-300 leading-snug">
                      {attr.effects.map((ef, idx) => (
                        <li key={idx}>• {ef}</li>
                      ))}
                    </ul>

                    <div className="grid grid-cols-1 gap-1 rounded-lg border border-zinc-800/80 bg-black/50 p-2 text-[9.5px]">
                      <div className="text-zinc-300">
                        <span className="text-zinc-500">Senjata:</span> <strong>{attr.weaponTip}</strong>
                      </div>
                      <div className="text-zinc-300">
                        <span className="text-zinc-500">Batu Roh:</span> <strong className="text-emerald-300">{attr.gemTip}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {attr.sources.map((src, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpTo(src.navTab, src.forgeSubTab);
                          }}
                          title={src.detail}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2 py-1 text-[9.5px] font-bold text-amber-200 hover:border-amber-400"
                        >
                          <span>{src.label}</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'combat' && (
            <div className="space-y-2">
              <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 px-3 py-2 text-[10px] text-sky-100 leading-snug">
                <strong className="text-sky-300">Sistem Raw Stat vs Stat Anti Musuh:</strong> Lembar Hero selalu menampilkan{' '}
                <strong>Raw Stat murni tanpa cap mati</strong>. Saat masuk pertempuran, sistem mengurangi{' '}
                <em>Stat Anti Musuh</em> terlebih dahulu (Anti-Crit, Penetrasi Musuh, Akurasi Musuh, Anti-Heal), lalu baru
                menerapkan <strong>Batas Efektif Pertempuran</strong> (CRIT ≤ 100%, Reduksi ≤ 75%, Blokir ≤ 65%, Hindaran ≤ 60%, Lifesteal ≤ 25%).
              </div>

              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {COMBAT_STAT_GUIDES.map((st) => {
                  const isFocused = selectedKey === st.key;
                  const cat = CATEGORY_META[st.category];
                  const liveVal = heroStats ? formatHeroStatValue(heroStats, st.key) : null;
                  return (
                    <div
                      key={st.key}
                      onClick={() => setSelectedKey(st.key)}
                      className={`rounded-xl border p-2.5 space-y-1.5 transition-colors cursor-pointer ${
                        isFocused
                          ? 'border-amber-400 bg-amber-950/25'
                          : 'border-zinc-800 bg-black/45 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-xs font-bold truncate" style={{ color: st.color }}>
                            {st.name}
                          </span>
                          <span className={`shrink-0 rounded border px-1.5 py-0.2 text-[8px] font-bold ${cat.cls}`}>
                            {cat.label}
                          </span>
                        </div>
                        {liveVal && (
                          <span className="shrink-0 rounded border border-zinc-700 bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                            {liveVal}
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-zinc-200 leading-snug">{st.formula}</p>

                      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-zinc-800/80 bg-black/50 p-1.5 text-[9px]">
                        <div>
                          <div className="text-zinc-500">Stat Anti Musuh</div>
                          <div className="font-semibold text-rose-300">{st.enemyCounter}</div>
                        </div>
                        <div>
                          <div className="text-zinc-500">Batas Efektif Battle</div>
                          <div className="font-semibold text-amber-200">{st.effectiveCapLabel}</div>
                        </div>
                      </div>

                      <p className="text-[9.5px] text-emerald-200/90 leading-snug">
                        <strong className="text-emerald-300">Overstack:</strong> {st.overstackBenefit}
                      </p>

                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {st.sources.map((src, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              jumpTo(src.navTab, src.forgeSubTab);
                            }}
                            title={src.detail}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2 py-0.5 text-[9px] font-bold text-amber-200 hover:border-amber-400"
                          >
                            <span>{src.label}</span>
                            <ArrowRight className="h-2.5 w-2.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Glosarium Mekanik Tempur Baru & Siklus Boss/Kroco (v3.5.12) */}
              <div className="rounded-xl border border-cyan-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-cyan-200">
                    ✦ Glosarium Mekanik Tempur, Counter &amp; Siklus Boss/Kroco
                  </div>
                  <span className="text-[9px] text-zinc-400">Aktif di PvE 6-Slot &amp; Arena 6v6</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {COMBAT_MECHANIC_GLOSSARY.map((gm) => (
                    <div
                      key={gm.id}
                      className="rounded-lg border border-zinc-800 bg-black/60 p-2 text-[9.5px] space-y-0.5"
                    >
                      <div className="font-bold" style={{ color: gm.color }}>
                        {gm.name}
                      </div>
                      <p className="text-zinc-300 leading-snug">{gm.desc}</p>
                      <div className="text-[8.5px] text-amber-200/90 font-semibold">{gm.examples}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 12 Stone Seal Formations Reference Grid */}
              <div className="rounded-xl border border-purple-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-purple-200">
                    ✦ 12 Formasi Segel Batu (Aktif saat 3 Slot Terisi di Gear T4–T5)
                  </div>
                  <span className="text-[9px] text-zinc-400">6 Murni (3 Warna Sama) · 6 Hibrida Taktis</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {GEM_FORMATIONS.map((fm) => (
                    <div
                      key={fm.id}
                      className="rounded-lg border border-zinc-800 bg-black/60 p-2 text-[9.5px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold truncate" style={{ color: fm.color }}>
                          ✦ {fm.name}
                        </span>
                        <span className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.2 text-[8px] font-bold text-zinc-300">
                          {fm.recipeLabel}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-300 leading-snug">{fm.effectLabel}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-slate-600/45 bg-slate-950/60 px-2.5 py-1.5 text-[9.5px] text-slate-200">
                  <strong className="text-slate-100">✦ {MIXED_GEM_RESONANCE.name} (3 Batu Bebas di Luar 12 Resep):</strong>{' '}
                  {MIXED_GEM_RESONANCE.effectLabel} — tidak pernah zonk 0 bonus! (12 Resep Utama di atas tetap ~1,7–2× lebih kuat dengan efek khusus).
                </div>
              </div>
            </div>
          )}

          {tab === 'builds' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 text-[10px] text-emerald-100 leading-snug">
                <strong className="text-emerald-300">Arsitektur v3.6.2c (Set Netral T1–T5 + Build Spesifik 18 Hero):</strong>{' '}
                Set equipment T1–T5 kini memakai bonus universal berjenjang (0 konflik T4 vs T5); seluruh identitas build hidup di{' '}
                <strong>Sub-Stat 6 Slot</strong>, <strong>12 Formasi Segel Batu</strong>, dan <strong>18 Kitab Seni Dalam</strong>!
              </div>

              {/* 4 Meta 6-Slot Team Comps */}
              <div className="rounded-xl border border-amber-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-amber-200">
                    ✦ 4 Komposisi Regu 6-Slot Terbaik (Sinergi Skill &amp; Faksi)
                  </div>
                  <span className="text-[9px] text-zinc-400">Sesuaikan dengan mode Boss, Abyss, atau Arena</span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {TEAM_COMP_GUIDES.map((comp) => {
                    const unlockedCount = comp.heroIds.filter(
                      (hid) => (state.heroAwakening?.[hid]?.stars ?? 0) >= 1,
                    ).length;
                    return (
                    <div
                      key={comp.id}
                      className="rounded-xl border border-zinc-800 bg-black/60 p-2.5 space-y-1.5"
                      style={{ borderColor: `${comp.color}55` }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-[11px] font-bold" style={{ color: comp.color }}>
                          {comp.name}
                        </span>
                        <span className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 text-[8px] font-bold text-zinc-300">
                          {comp.modeTag}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {comp.heroIds.map((hid) => {
                          const mh = HERO_MAP[hid];
                          if (!mh) return null;
                          const rMeta = ROLE_MAP[mh.roleId];
                          const isUnlocked = (state.heroAwakening?.[hid]?.stars ?? 0) >= 1;
                          return (
                            <span
                              key={hid}
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${
                                isUnlocked
                                  ? 'border-zinc-700/80 bg-zinc-950/90 text-zinc-200'
                                  : 'border-zinc-800/70 bg-black/50 text-zinc-500 opacity-65'
                              }`}
                            >
                              <img src={mh.portrait} alt={mh.name} className="h-3.5 w-3.5 rounded-full object-cover object-top" />
                              <span>{mh.name}</span>
                              <span className="text-[7.5px]" style={{ color: rMeta.color }}>
                                ({rMeta.name.slice(0, 3)})
                              </span>
                            </span>
                          );
                        })}
                      </div>
                      <div className="text-[9px] font-semibold text-emerald-300">{comp.synergySummary}</div>
                      <p className="text-[9px] text-zinc-300 leading-snug">{comp.whyItWorks}</p>
                      {onApplyTeamComp && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
                          <span className="text-[8.5px] font-bold text-zinc-400">
                            Pendekar dimiliki: <strong className={unlockedCount === 6 ? 'text-emerald-300' : 'text-amber-300'}>{unlockedCount}/6</strong>
                          </span>
                          <button
                            type="button"
                            disabled={unlockedCount === 0}
                            onClick={() => onApplyTeamComp(comp.heroIds, comp.name)}
                            className="inline-flex min-h-[24px] items-center gap-1 rounded-lg border border-emerald-400/70 bg-emerald-500/20 px-2 text-[9px] font-bold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-40"
                          >
                            <Sparkles className="h-2.5 w-2.5" /> Terapkan ke Regu Utama
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* Per-Hero Build Guide Grid (18 Heroes, active Hero surfaced first) */}
              <div className="rounded-xl border border-sky-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-sky-200">
                    ★ Panduan Build Spesifik 18 Hero (Sesuai Skill S1–S4)
                  </div>
                  <span className="text-[9px] text-zinc-400">Otomatis dipakai oleh tombol Preset Hero di Reforge Potensi</span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {[...HERO_BUILD_PROFILES]
                    .sort((a, b) => (a.heroId === hero?.id ? -1 : b.heroId === hero?.id ? 1 : 0))
                    .map((p) => {
                      const hDef = HERO_MAP[p.heroId];
                      if (!hDef) return null;
                      const rMeta = ROLE_MAP[hDef.roleId];
                      const bestArt = INNER_ART_MAP[p.bestInnerArtId];
                      const isCurrent = hero?.id === p.heroId;
                      return (
                        <div
                          key={p.heroId}
                          className={`rounded-xl border p-2.5 space-y-1.5 ${
                            isCurrent ? 'border-amber-400 bg-amber-950/30' : 'border-zinc-800 bg-black/55'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <img
                              src={hDef.portrait}
                              alt={hDef.name}
                              className={`h-9 w-9 shrink-0 rounded-lg border-2 object-cover object-top ${
                                (hDef.rarityTier ?? 'SSR') === 'SSR' ? 'border-amber-400/85' : 'border-purple-400/80'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-display text-xs font-bold text-[#f2ece1]">{hDef.name}</span>
                                <span
                                  className={`rounded border px-1 py-0.2 text-[7.5px] font-black tracking-wider ${
                                    (hDef.rarityTier ?? 'SSR') === 'SSR'
                                      ? 'border-amber-400/80 bg-amber-500/25 text-amber-200'
                                      : 'border-purple-400/75 bg-purple-950/75 text-purple-200'
                                  }`}
                                >
                                  {hDef.rarityTier ?? 'SSR'}
                                </span>
                                <span
                                  className="rounded border px-1 py-0.2 text-[8px] font-bold"
                                  style={{ borderColor: `${rMeta.color}66`, color: rMeta.color, backgroundColor: `${rMeta.color}18` }}
                                >
                                  {rMeta.name}
                                </span>
                                <span className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.2 text-[8px] font-bold text-zinc-300">
                                  {hDef.damageType === 'qi' ? 'Qi · M.ATK' : 'Fisik · P.ATK'}
                                </span>
                                {isCurrent && (
                                  <span className="rounded border border-amber-400/70 bg-amber-500/25 px-1 py-0.2 text-[8px] font-black text-amber-200">
                                    AKTIF
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] text-zinc-400 truncate">{p.archetypeSummary}</div>
                            </div>
                          </div>
                          <div className="text-[9px] text-amber-200 font-semibold">Target: {p.statBreakpoints}</div>
                          {p.adaptiveNote && (
                            <div className="text-[8.5px] font-semibold text-cyan-300">{p.adaptiveNote}</div>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {p.subStatPriority.slice(0, 6).map((k) => (
                              <span
                                key={k}
                                className="rounded border border-amber-500/35 bg-amber-950/30 px-1.5 py-0.2 text-[8.5px] font-bold text-amber-200"
                              >
                                {SUBSTAT_POOL_MAP[k]?.label ?? k}
                              </span>
                            ))}
                          </div>
                          <div className="text-[9px] text-zinc-300 space-y-0.5">
                            {bestArt && (
                              <div>
                                <span className="text-zinc-400">Kitab:</span>{' '}
                                <strong style={{ color: bestArt.color }}>{bestArt.name}</strong>
                              </div>
                            )}
                            <div>
                              <span className="text-zinc-400">Segel Batu:</span>{' '}
                              <strong className="text-purple-300">
                                {p.bestGemFormationIds
                                  .map((fid) => {
                                    const fm = GEM_FORMATION_MAP[fid];
                                    return fm ? `${fm.name} (${fm.recipeLabel})` : fid;
                                  })
                                  .join(' / ')}
                              </strong>
                            </div>
                            <div>
                              <span className="text-zinc-400">Sinergi:</span>{' '}
                              <strong className="text-sky-300">
                                {p.synergyHeroIds.map((id) => HERO_MAP[id]?.name ?? id).join(', ')}
                              </strong>{' '}
                              — <span className="text-zinc-400">{p.synergyNote}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {ROLE_BUILD_GUIDES.map((b) => {
                const isHeroRole = hero?.roleId === b.roleId;
                return (
                  <div
                    key={b.roleId}
                    className={`rounded-xl border p-3 space-y-2 ${
                      isHeroRole ? 'border-amber-400 bg-amber-950/25' : 'border-zinc-800 bg-black/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Shield className="h-4 w-4 shrink-0" style={{ color: b.color }} />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-xs font-bold" style={{ color: b.color }}>
                              {b.title}
                            </span>
                            {isHeroRole && (
                              <span className="rounded bg-amber-500/25 px-1.5 py-0.2 text-[8px] font-black text-amber-200 border border-amber-400/60">
                                HERO AKTIF
                              </span>
                            )}
                          </div>
                          <div className="text-[9.5px] text-zinc-400">
                            Atribut Utama: <strong className="uppercase text-zinc-200">{b.primaryAttr}</strong> · Senjata:{' '}
                            <strong className="text-zinc-200">{b.weaponName}</strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-zinc-800 bg-black/55 px-2 py-1.5 text-[9.5px] text-amber-200 font-semibold">
                      Fokus Target: {b.coreStatsFocus}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[9.5px]">
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold uppercase text-zinc-400">4 Sub-Stat SSS Terbaik</div>
                        <div className="flex flex-wrap gap-1">
                          {b.recommendedSubStats.map((sub) => (
                            <span
                              key={sub}
                              className="rounded border border-amber-500/40 bg-amber-950/35 px-1.5 py-0.5 text-[9px] font-bold text-amber-200"
                            >
                              {sub}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold uppercase text-zinc-400">Batu Roh Wajib</div>
                        <div className="space-y-0.5 text-emerald-300 font-semibold">
                          {b.recommendedGems.map((gm) => (
                            <div key={gm}>• {gm}</div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <p className="text-[9.5px] text-zinc-300 leading-snug">
                      <strong className="text-sky-300">Tips Formasi:</strong> {b.formationTip}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => jumpTo('forge', 'craft')}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2 py-1 text-[9px] font-bold text-amber-200 hover:border-amber-400"
                      >
                        <span>Tempa {b.weaponName}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpTo('forge', 'socket')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2 py-1 text-[9px] font-bold text-emerald-200 hover:border-emerald-400"
                      >
                        <span>Socket &amp; Gacha Stat</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
              </div>

              {/* 12 Stone Seal Formations Reference Grid */}
              <div className="rounded-xl border border-purple-500/35 bg-black/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-display text-xs font-bold text-purple-200">
                    ✦ 12 Formasi Segel Batu (Aktif saat 3 Slot Terisi di Gear T4–T5)
                  </div>
                  <span className="text-[9px] text-zinc-400">6 Murni (3 Warna Sama) · 6 Hibrida Taktis</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {GEM_FORMATIONS.map((fm) => (
                    <div
                      key={fm.id}
                      className="rounded-lg border border-zinc-800 bg-black/60 p-2 text-[9.5px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold truncate" style={{ color: fm.color }}>
                          ✦ {fm.name}
                        </span>
                        <span className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.2 text-[8px] font-bold text-zinc-300">
                          {fm.recipeLabel}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-300 leading-snug">{fm.effectLabel}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-slate-600/45 bg-slate-950/60 px-2.5 py-1.5 text-[9.5px] text-slate-200">
                  <strong className="text-slate-100">✦ {MIXED_GEM_RESONANCE.name} (3 Batu Bebas di Luar 12 Resep):</strong>{' '}
                  {MIXED_GEM_RESONANCE.effectLabel} — tidak pernah zonk 0 bonus! (12 Resep Utama di atas tetap ~1,7–2× lebih kuat dengan efek khusus).
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
