# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 16`, v3.5.6: 5-Attribute VIT/STR/AGI/INT/SPI System, Raw-vs-Counter Combat Caps, Recalibrated Gacha Sub-Stats & % Spirit Gems, Normalized Role CP & Interactive Stat/Build Guide Modal). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`, `user-scalable=no`), `Cinzel` display font, obsidian theme-color.
- `vite.config.ts` — Vite + React + Tailwind v4 with `manualChunks` (`react-vendor`, `lucide-vendor`, `game-data`, `game-engine`).
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits, thin actions, & mandatory `npm test` + `npm run build`.
- `src/main.tsx` — Mounts `<App />` inside `<GameProvider>` and isolated `<TickProvider>`.
- `src/App.tsx` — Thin lazy-loaded shell (`React.lazy` + `Suspense`), Android lifecycle hooks, slim HUD & 6-tab BottomNav.
- `src/index.css` — Murim Game Chrome theme: lacquer noise grain, `.rpg-slot` recessed slots, `.rune-spin`, bevel buttons, ambient particles.

## `src/core/` & `src/hooks/` (State, Modular Engine, Thin Actions, Save, Lifecycle & Audio)
- `src/core/types.ts` — Domain models (`GameState` v16, `SquadPreset`, `ArenaState`/`ArenaOpponent`/`ArenaLeagueDef`, `RaidsState`/`DailyRaidRoomDef`/`WeeklyRaidPhaseDef`, `GoldExchangeState`, `WeeklyQuestsState`, `ActivityMilestoneDef`, `DungeonDifficulty`, `WorldBossMilestoneDef`, `AbyssMilestoneDef`, full RPG `Stats`, `CodexState`, `PermanentPillDef`, `ArtifactDef`, `BattleSimReport`, `SectOrderDef`, billing/VIP).
- `src/core/engine/` — Pure domain DAG (0 React/DOM/browser deps) re-exported via `index.ts`:
  - `constants.ts` (maps, save keys v1–v16, `MAX_HERO_STARS = 10`, `HERO_AWAKENING_SHARD_COSTS`, `AWAKENING_STAT_MULTIPLIERS` ★0–★10, `STARTER_UNLOCKED/LOCKED_NEW_HEROES`, `getTodayKey`/`getWeekKey`, recalibrated `DUNGEON_DIFFICULTIES`, `toWebpPath`, `ITEM_ICONS`, `ITEM_INFO_CATALOG`, 6-Role `SUBSTAT_POOL`, `createMigrationV15Mail`/`createMigrationV16Mail`, titles, tiers, squads, `VIP_TIERS`, Pass XP & costs)
  - `squads.ts` (v3.5.5 Part 2 Free 4-Slot Tactical Squads: `setSquadSlotHeroPure` w/ cross-squad auto-swap & active-expedition guard, `saveSquadPresetPure`/`applySquadPresetPure` for 3 named Presets `boss`/`abyss`/`arena`, `getSquadTacticalWarnings`, `findHeroSquadAssignment`, `isHeroUnlocked`)
  - `roleStats.ts` (v3.5.6 5-Attribute VIT/STR/AGI/INT/SPI Role Stat Engine: 6 Role Combat Profiles w/ `attrWeights`, `dmgCoef`/`hpMult`/`defMult`/`aggroWeight`, 6 Role-Bound `WeaponClass` metadata, `COMBAT_EFFECTIVE_CAPS`, `computeRoleNormalizedCp`, standard RPG `computeDefMitigation`, `canHeroEquipItem`, `findWeaponBlueprintForSetAndClass`)
  - `statGuide.ts` (v3.5.6 pure catalog for 5 Primary Attributes, 17 Combat Stats w/ Enemy Counter-Stats & Effective Caps, and 6-Role Build Cheat-Sheets)
  - `enhance.ts` (`+90` 3-tier stat scaling, 1.0× Tier-only Sub-Stat scaling w/ `normalizeSubStatValue`, `%` Spirit Gems Jade/Ruby/Sapphire/Onyx, `enhanceItemPure`, non-destructive `transferEnhanceLevelPure` w/ 80% cap-overflow refund & gem move, **O(1) Binomial `sampleBinomialPure`**, crash-proof `batchFuseGemPure` & cascading `autoFuseAllGemsPure`)
  - `crafting.ts` (forge rolls, `batchForgePure` up to `MAX_BATCH_FORGE = 1000` w/ inline auto-salvage up to `≤ Legendary`, B–SSS Sub-Stat Gacha `rollGachaSubStatsPure` & `executeGachaReforgePure` w/ line locks, flexible `salvageBulkItemsPure` up to `≤ Legendary` + `25/50/75/100%`, `salvageAutoPure`, `sanitizeItem`)
  - `ascension.ts` (strict `same-blueprintId + same-rarity + same-stars` pyramid `★0–★5`, **Star Protection Seal**, 65% Enhance Stone refund, single-pass `batchAscendItemsPure` & O(1) Binomial `batchAscendGemsPure`)
  - `skills.ts` (72 Hero skills S1–S4 across 18 Heroes, 5 Qi Elements & 5 Qi Reactions w/ 2.5s CD, `getSquadPossibleReactions`, `getSkillEffectiveValues` CD -1s@Lv5/-2s@Lv10, `upgradeHeroSkillPure`, `calcSectLegionBonus` 18-Hero global ★3/★5+)
  - `progression.ts` (Codex Archive 18-Hero + retroactive scan & Gelar Empu, 30-node Hero Meridian Cultivation, Permanent Alchemy Pills max 30/Hero + `craftPermanentPillBatchPure`, Hero `★10` Over-Shard conversion `convertOverShardsPure`, 5 Squad Artifacts Lv.1–10)
  - `battleSim.ts` (pure deterministic 0.5s fixed-step timeline engine `runBattleSimulation` & 4v4 Hero-vs-Hero `runPvpBattleSimulation`, `★3` S2 Evolution & `★5` S3 Ultimate Evolution, `unlimitedHp` 60s Multi-Bar World Boss/Weekly Raid + Enrage stacks, 7 Damage Buckets, Qi 0–100, S2 CD, Qi Reactions, Squad Artifact active effects & trigger count, per-Hero DPS/Heal/DamageTaken, Bind/Burst Window, 4 Counter-Stats, waves)
  - `combat.ts` (10-Star Awakening ★1–★5 Gold + ★6–★10 Red Transcendence, `calcSquadAwakeningAura` ★4 team aura, Rare Shard Economy 0% Normal/Hard & Abyss first-clear Boss only, Sect Legion stats in `computeHeroStats`, 4 Dungeon Difficulties `Normal..Hell`, Abyss Daily Sweep & 7 Floor Milestones, World Boss 60s Unlimited HP Opsi A, 6 Hero Roles & `evaluateSquadFormation`, `evaluateRoleMatchup`, `getAbyssFloorEncounter`, `getEnemyResistances`, real `battleSim` Dungeon/Abyss victory & unified `applyExpeditionClaimPure`)
  - `economy.ts` (Shop prices, `applyShopSalePure`, `runAutoShopBatchPure` 25/tick up to `≤ Legendary`, `applyNegotiationPure`, `bulkSellFreeItemsPure` up to `≤ Legendary` + `25/50/75/100%`, O(1) `buyBaseMaterialPure`/`buyPotionWithGoldPure`/`useElixirBatchPure`, Sect Orders, Daily Kiosk, Exchange Shop incl. Abyss/Boss/Arena Coins, Alchemy/Transmute, Relic Chest 1×–2000×, `createInitialState` v14)
  - `itemFilters.ts` (pure `filterAndSortEquipment`, `groupEquipmentDisplayEntries` safe `+0` duplicate stacking w/ highest-CP representative, `filterAndSortGems`, `matchesShopCustomerPreference`)
  - `quests.ts` (pure Rep + Abyss scaled Jade→Gold Exchange `getGoldExchangeOffersPure`/`getGoldExchangeScaleMetaPure`/`claimGoldExchangePure` w/ unlimited Standard pack `×N`, 8 Daily Quests + 6 Weekly Quests, Activity Point Bars `20..100` & `25..100` yielding 200 Giok/day & 800 Giok/week, `ensureQuestsResetPure`, `incrementQuestProgressPure`, `claimAllQuestsPure`)
  - `arena.ts` (pure 6-league Murim Arena 4v4 engine, deterministic 3-opponent generator, `fightArenaOpponentPure`, `buyArenaTicketPure`, `claimArenaDailySalaryPure`, `buildArenaLeaderboardPure`)
  - `raids.ts` (pure 3-room Daily Specialist Raids T1–T5 + `Sapu Instan`, 3-Squad Weekly Relay Raid `runWeeklyRaidRelayPure` + 5 Weekly Milestone chests totaling 420 Giok + 3 Segel ★)
- `src/core/actions/` — Thin state action hooks & background loops (must call `engine/*` & `services.*` only):
  - `types.ts` (`ActionDeps`, `ModalKey` incl. `topUp`/`codex`/`goldExchange`, `ToastItem`)
  - `useArenaRaidActions.ts` (thin Arena 4v4 & Daily/Weekly Raid action handlers)
  - `useBillingActions.ts` (daily-locked Top-Up Giok Abadi & Toko Giok Abadi purchases)
  - `useForgeActions.ts` (manual/batch forge, enhance, transfer enhance, ascension, reforge, gem socket/batch/auto-fuse, sync auto-salvage)
  - `useShopAuctionActions.ts` (counter sell/negotiate, Sect Orders, bulk sell, Daily Kiosk, Exchange Shop, black market, MMO auction via `services.auction`)
  - `useExpeditionActions.ts` (multi-squads, equip/unequipAll/awaken/skills, dungeon raid, Abyss Tower, World Boss)
  - `useLiveOpsActions.ts` (claimAll incl. `rewardJade`/`rewardSkillBooks`/`rewardBossMedals`, alchemy, relic pull, inbox/redeem, upgrades, missions/login/pass/achievements)
  - `useProgressionActions.ts` (Codex claim/claimAll, Hero Meridian upgrades, Permanent Pill craft/consume, Squad Artifact upgrade/equip)
  - `useSimulationLoops.ts` (1s main tick + Monthly Pass mail + 5s ended auction auto-replace via `services.auction`, 2.5s Auto-Shop, 2.2s highest-CP free-squad Auto-Climb Abyss)
- `src/core/GameContext.tsx` — Slim composition shell with 1.5s debounced auto-save exporting `GameProvider` & `useGame()`.
- `src/core/TickContext.tsx` — Isolated 1s clock (`nowTs`) & `worldFeed` context preventing grid re-renders.
- `src/core/saveMigration.ts` — `v1–v15 → v16` deep-merge migration (preserves 12 legacy heroes in free 4-slot squads, initializes 3+3 new heroes & 3 presets, compresses legacy flooded shards `>30` w/ cap 350 + 1× fair compensation mail, v14→v15 weaponClass remap) + retroactive Codex & `dungeonClears` scan, `computeOfflineReward`, `sanitizeGem`, `.png → .webp`, FNV-1a checksum, `MF2:` export/import.
- `src/core/platformHooks.ts` — `useAndroidLifecycle` (`visibilitychange`, `pagehide`, `beforeunload`, Capacitor `appStateChange` & `backButton`).
- `src/core/audio.ts` — Hybrid Flow Music BGM + Web Audio metallic SFX & `playShatter`.
- `src/hooks/useHoldRepeat.ts` — Universal progressive Hold-to-Repeat pointer hook.

## `src/data/` (Data-Driven JSON Tables, all `.webp`)
- `blueprints.json` (66 T1–T5 blueprints incl. 6 Role-Bound Weapon Classes mapped to `/assets/weapons/wpn_<class>_t<1-5>.webp`), `sets.json` (6 sets, no universal Lifesteal), `materials.json` (8 materials), `potions.json`, `roles.json` (6 calibrated Hero Roles), `heroes.json` (18 heroes mapped to `/assets/heroes/hero_<id>.webp` — exact 3 per Role w/ `roleId` & `qiElement`), `skills.json` (72 skills S1–S4 w/ `animKey`/`vfxKey`), `codex.json` (5 Gelar Empu + Conquest milestones), `artifacts.json` (5 Squad Artifacts), `enemies.json` (12 enemies incl. `boss_eclipse_emperor` mapped to `/assets/bosses/<portraitKey>.webp`), `dungeons.json` (5 recalibrated dungeons w/ structured 3-wave encounters), `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts` (full `ITimeService`, `IArenaService`, `IRaidService`, `IAuctionService`, `IBillingService`, `ISaveService`, etc.), `index.ts`, `local/` (`timeService`, `arenaService`, `raidService`, `saveService`, `leaderboardService`, `auctionService`, `worldFeedService`, `worldBossService`, `billingService`), `remote/README.md`.

## `src/components/` (Shared Game Chrome & Primitives)
- `Header.tsx` (1-row slim HUD: Gold `+` Exchange pill + Giok Abadi `+` pill + buff icons), `WorldFeedTicker.tsx`, `BottomNav.tsx` (6 tabs incl. Hero).
- `ItemSlotTile.tsx` (`React.memo` w/ primitive `stackCount` ×N badge), `ItemCard.tsx` (`ItemIcon` & orthogonal Rarity/Enhance/Tier helpers), `StatGuideModal.tsx` (lazy interactive 3-tab Stat & Build Guide w/ live Hero context & `Pergi →` shortcuts), `EquipmentFilterBar.tsx` (unified Equipment status/slot/rarity/tier/stars/sort/`Tumpuk +0` bar), `GemFilterBar.tsx` (unified Spirit Gem kind/tier/sort bar), `MaterialInfoModal.tsx` (clickable Material & Item Source Guide + direct `Pergi →` navigation), `EnemyPortrait.tsx` (`EnemyPortrait` w/ SVG fallback, `RoleBadge`, `FormationBadge`), `BattleReportModal.tsx` (DPS bars, Qi reactions & 0.5s timeline), `EquipmentMeta.tsx`, `AmbientParticles.tsx`, `HoldRepeatButton.tsx` (progressive hold-repeat acceleration), `QuantityActionControl.tsx` (universal 2-row numeric input + accelerated hold-repeat control), `AutoHubModal.tsx` (3-Squad Auto-Raid & 4-Difficulty control), `UpgradeModal.tsx`, `OfflineRewardModal.tsx`, `ToastStack.tsx` (bottom-right non-blocking).

## `src/features/` (Lazy-Loaded Feature Modules)
- `home/` — `HomeScreen.tsx` (symmetric 4×2 8-card Balai Murim + Codex header shortcut & Gelar Empu), `GoldExchangeModal.tsx` (lazy Rep+Abyss scaled Jade→Gold modal w/ unlimited Standard pack `QuantityActionControl` & always-visible Jade prices), `CodexModal.tsx` (lazy), `LiveOpsDrawer.tsx` (Daily/Weekly Quests + 20–100 Activity Bars), `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeHubScreen.tsx` (5 sub-tabs): `ForgeScreen.tsx` (touch-native labels + VIP Auto-Forge), `EnhanceStation.tsx` (`max-w-2xl` centered + 2-Pedestal Empty-Start Level Transfer), `AscensionAltar.tsx` (`Ganti Tumbal` grid modal + Star Seal), `SocketReforgeStation.tsx`, `AlchemyStation.tsx` (3 panels: Battle Potions `1×/10×/Max`, Permanent Pills, Material Transmutation + Hero `★5` Over-Shard converter).
- `heroes/` — `HeroScreen.tsx` (18-Hero manager, 10-Star Awakening Gold ★1–★5 & Red ★6–★10, 4 sub-panels: Awakening, Jurus S1–S4 w/ ★3/★5 Evolution badges, Kultivasi & Pil Abadi, Pusaka Regu & Sekte 18-Hero), `SquadSlotEditor.tsx` (Free 4-Slot Tactical Editor + 3 Team Presets + 18-Hero Picker Modal), & `HeroProgressionPanels.tsx`.
- `billing/` — `TopUpModal.tsx` (offline daily-locked Top-Up w/ Play Store confirm, Patron VIP bar, Toko Giok Abadi).
- `shop/` — `ShopScreen.tsx` (5 sub-tabs: Kasir & Pesanan Sekte + safe `+0` Rak Pajang & Jual Massal, Kios Harian, Toko Tukar, Lelang, Black Market), `KioskExchangePanels.tsx`, & `AuctionHousePanel.tsx`.
- `inventory/` — `InventoryScreen.tsx`.
- `expedition/` — `ExpeditionScreen.tsx` (5-tab switcher: Dungeon | Abyss | Boss | Raid | Arena; 3-squad command w/ Formation, Pusaka & Qi Reaction badges), `RaidPanel.tsx` (lazy Daily 3-Room Sweep + Weekly 3-Squad Relay Raid), `ArenaPanel.tsx` (lazy Murim Arena 4v4 PvP + League Leaderboard).

## `tests/` (Vitest Core Regression & Purity Suite — `npm test`)
- `enginePurity.test.ts` (0 React/DOM/browser/local-service leaks), `saveMigration.test.ts` (v1–v15 → v16 + retroactive Codex), `roleRecalibration.test.ts` (v3.5.5 Part 1 6 Roles, Hard Caps, 6 Weapon Classes, Role-scaled battleSim), `squadsAndAwakening.test.ts` (v3.5.5 Part 2 18 Heroes 6×3, Free 4-Slot Squads & Presets, 10-Star Awakening & Evolution, Rare Shard Economy, v15→v16 compression), `ascension.test.ts`, `economyAndCombat.test.ts`, `battleSim.test.ts`, `progression.test.ts`, `itemFilters.test.ts`, `questsAndTime.test.ts`, `arenaAndRaids.test.ts`.

## `public/assets/` (Pruned, 0 Orphans, 108 Total Files: 107 `.webp` + 1 BGM `.mp3`)
- `heroes/` (18 unified `512×512` `<65 KB` Hero portraits `hero_<id>.webp`), `bosses/` (12 unified `512×512` `<65 KB` Boss/Enemy portraits `boss_<id>.webp`), `weapons/` (30 tiered `256×256` `<28 KB` Role weapon icons `wpn_<class>_t<1-5>.webp`), `bg/` (3 `.webp`), `icons/` (10 T1/T3 armor-acc + 8 mat + `skill_book.webp`), `icons/sets/` (15 T4/T5 armor-acc `.webp`), `icons/gems/` (4 `.webp`), `icons/items/` (6 `.webp`), `audio/bgm_forge.mp3`.
