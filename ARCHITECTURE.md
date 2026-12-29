# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 10`, v3.4.2 Part 1 offline-first & online-ready). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`, `user-scalable=no`), `Cinzel` display font, obsidian theme-color.
- `vite.config.ts` — Vite + React + Tailwind v4 with `manualChunks` (`react-vendor`, `lucide-vendor`, `game-data`).
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits, thin actions, & mandatory `npm test` + `npm run build`.
- `src/main.tsx` — Mounts `<App />` inside `<GameProvider>` and isolated `<TickProvider>`.
- `src/App.tsx` — Thin lazy-loaded shell (`React.lazy` + `Suspense`), Android lifecycle hooks, slim HUD & 6-tab BottomNav.
- `src/index.css` — Murim Game Chrome theme: lacquer noise grain, `.rpg-slot` recessed slots, `.rune-spin`, bevel buttons, ambient particles.

## `src/core/` & `src/hooks/` (State, Modular Engine, Thin Actions, Save, Lifecycle & Audio)
- `src/core/types.ts` — Domain models (`GameState` v10, full 12 RPG `Stats`, `EnemyResistances`, `HeroSkillKit`, `QiReactionId`, `SectLegionBonus`, `BattleSimReport`, `SectOrderDef`, `DailyKioskOfferDef`, `ExchangeShopItemDef`, `TransferEnhancePreview`, billing/VIP).
- `src/core/engine/` — Pure domain DAG (0 React/DOM/browser deps) re-exported via `index.ts`:
  - `constants.ts` (maps, save keys v1–v10, `toWebpPath`, `ITEM_ICONS` incl. `skill_book`/`transfer_scroll`, titles, tiers, squads, `VIP_TIERS`/`getVipTierInfo`, `AWAKENING_STAT_MULTIPLIERS`, Pass XP & costs)
  - `enhance.ts` (`+90` 3-tier stat scaling: full ATK/HP/DEF, high CritDMG, damped rates/BossDMG; `enhanceItemPure`, non-destructive `transferEnhanceLevelPure` w/ 80% cap-overflow refund & gem move, Spirit Gems w/ T3–T5 secondary stats, `batchFuseGemPure`, cascading `autoFuseAllGemsPure`)
  - `crafting.ts` (forge rolls, `batchForgePure` 100×, B–SSS Sub-Stat Gacha `rollGachaSubStatsPure` & `executeGachaReforgePure` w/ line locks, `salvageAutoPure`, `sanitizeItem`)
  - `ascension.ts` (strict `same-blueprintId + same-rarity + same-stars` pyramid `★0–★5`, **Star Protection Seal**, 65% Enhance Stone refund, safe `batchAscendItemsPure` & `batchAscendGemsPure`)
  - `skills.ts` (48 Hero skills S1–S4, 5 Qi Elements & 5 Qi Reactions w/ 2.5s CD, `getSkillEffectiveValues` CD -1s@Lv5/-2s@Lv10, `upgradeHeroSkillPure`, `calcSectLegionBonus` 12-Hero global ★3/★5)
  - `battleSim.ts` (pure deterministic 0.5s fixed-step timeline engine `runBattleSimulation`, 7 Damage Buckets, Qi 0–100, S2 CD, Qi Reactions, Bind/Burst Window, 4 Counter-Stats, waves)
  - `combat.ts` (Parallel Hero Awakening `1.00×..2.20×`, 6 Hero Roles & `evaluateSquadFormation`, `evaluateRoleMatchup`, `getAbyssFloorEncounter`, `getEnemyResistances`, `battleSim` integration for Dungeon/Abyss/World Boss)
  - `economy.ts` (Shop prices, `applyShopSalePure`, `applyNegotiationPure`, `bulkSellFreeItemsPure`, Sect Orders `generateSectOrders`/`fulfillSectOrderPure`, `DAILY_KIOSK_OFFERS`/`buyDailyKioskOfferPure`, `EXCHANGE_SHOP_ITEMS`/`buyExchangeShopItemPure`, `rollRelicChestBatchPure` 1×–1000×, Black Market, `createInitialState` v10)
- `src/core/actions/` — Thin state action hooks & background loops (must call `engine/*` & `services.*` only):
  - `types.ts` (`ActionDeps`, `ModalKey` incl. `topUp`, `ToastItem`)
  - `useBillingActions.ts` (daily-locked Top-Up Giok Abadi & Toko Giok Abadi purchases)
  - `useForgeActions.ts` (manual/batch forge, enhance, ascension, reforge, gem socket/fuse, sync auto-salvage)
  - `useShopAuctionActions.ts` (counter sell/negotiate, materials, black market, MMO auction via `services.auction`)
  - `useExpeditionActions.ts` (multi-squads, equip/unequipAll/awaken, dungeon raid, Abyss Tower, World Boss)
  - `useLiveOpsActions.ts` (claimAll incl. `rewardJade`, alchemy, relic pull, inbox/redeem, upgrades, missions/login/pass/achievements)
  - `useSimulationLoops.ts` (1s main tick + Monthly Pass mail + 5s ended auction auto-replace via `services.auction`, 2.5s Auto-Shop, 2.2s highest-CP free-squad Auto-Climb Abyss)
- `src/core/GameContext.tsx` — Slim composition shell with 1.5s debounced auto-save exporting `GameProvider` & `useGame()`.
- `src/core/TickContext.tsx` — Isolated 1s clock (`nowTs`) & `worldFeed` context preventing grid re-renders.
- `src/core/saveMigration.ts` — `v1–v9 → v10` deep-merge migration (`heroSkillLevels`, `skillBooks`, `abyssCoins`, `bossMedals`, `transferScrolls`, `sectOrders`, `dailyKioskClaims`, `exchangeShopClaims`), `computeOfflineReward`, `sanitizeGem`, `.png → .webp`, FNV-1a checksum, `MF2:` export/import.
- `src/core/platformHooks.ts` — `useAndroidLifecycle` (`visibilitychange`, `pagehide`, `beforeunload`, Capacitor `appStateChange` & `backButton`).
- `src/core/audio.ts` — Hybrid Flow Music BGM + Web Audio metallic SFX & `playShatter`.
- `src/hooks/useHoldRepeat.ts` — Universal progressive Hold-to-Repeat pointer hook.

## `src/data/` (Data-Driven JSON Tables, all `.webp`)
- `blueprints.json` (36 T1–T5), `sets.json` (6 sets), `materials.json` (8 materials), `potions.json`, `roles.json` (6 standard Hero Roles), `heroes.json` (12 heroes / 3 squads w/ `roleId` & `qiElement`), `skills.json` (48 skills S1–S4 w/ `animKey`/`vfxKey`), `enemies.json` (11 enemies across 4 castes & 5 archetypes), `dungeons.json` (5 dungeons w/ structured 3-wave encounters), `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts` (full `IAuctionService`, `IBillingService`, `ISaveService`, etc.), `index.ts`, `local/` (`saveService`, `leaderboardService`, `auctionService`, `worldFeedService`, `worldBossService`, `billingService`), `remote/README.md`.

## `src/components/` (Shared Game Chrome & Primitives)
- `Header.tsx` (1-row slim HUD: Gold + Giok Abadi `+` pill + buff icons), `WorldFeedTicker.tsx`, `BottomNav.tsx` (6 tabs incl. Hero).
- `ItemSlotTile.tsx` (`React.memo`), `ItemCard.tsx` (`ItemIcon` & glow helpers), `EnemyPortrait.tsx` (`EnemyPortrait` w/ SVG fallback, `RoleBadge`, `FormationBadge`), `BattleReportModal.tsx` (DPS bars, Qi reactions & 0.5s timeline), `EquipmentMeta.tsx`, `AmbientParticles.tsx`, `HoldRepeatButton.tsx`, `AutoHubModal.tsx`, `UpgradeModal.tsx`, `OfflineRewardModal.tsx`, `ToastStack.tsx` (bottom-right non-blocking).

## `src/features/` (Lazy-Loaded Feature Modules)
- `home/` — `HomeScreen.tsx` (symmetric 4×2 8-card Balai Murim), `LiveOpsDrawer.tsx`, `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeHubScreen.tsx`: `ForgeScreen.tsx` (touch-native labels + VIP Auto-Forge), `EnhanceStation.tsx` (`max-w-2xl` centered), `AscensionAltar.tsx` (`Ganti Tumbal` grid modal + Star Seal), `SocketReforgeStation.tsx`.
- `heroes/` — `HeroScreen.tsx` (12-Hero manager, 3 sub-panels: Stat & Awakening, 4 Jurus S1–S4 & Qi upgrade via Kitab Jurus, Formasi Sekte 12-Hero Legion; 6 gear slots w/ 2-col Inspector + 3 Forge shortcuts).
- `billing/` — `TopUpModal.tsx` (offline daily-locked Top-Up w/ Play Store confirm, Patron VIP bar, Toko Giok Abadi).
- `shop/` — `ShopScreen.tsx` (5 sub-tabs: Kasir & Pesanan Sekte + safe `+0` Rak Pajang & Jual Massal, Kios Harian, Toko Tukar, Lelang, Black Market), `KioskExchangePanels.tsx`, & `AuctionHousePanel.tsx`.
- `inventory/` — `InventoryScreen.tsx`.
- `expedition/` — `ExpeditionScreen.tsx` (3-squad command w/ Formation badges, Boss/Wave encounter cards, Abyss Guardian & World Boss stages, counter-stat badges, `BattleReportModal` trigger).
- `alchemy/` — `AlchemyModal.tsx` & `ActiveBuffBar.tsx`.

## `tests/` (Vitest Core Regression & Purity Suite — `npm test`)
- `enginePurity.test.ts` (0 React/DOM/browser/local-service leaks), `saveMigration.test.ts` (v1–v8 → v9), `ascension.test.ts` (strict blueprint + Seal + 65% refund), `economyAndCombat.test.ts` (batch forge, auction, boss, billing, Parallel Awakening, 4 counter-stats, VIP Offline Gold), `battleSim.test.ts` (5 Qi Reactions, Damage Buckets, Skill Lv.1–10 + CD drop, Sect Legion ★3/★5, seeded determinism).

## `public/assets/` (Compressed WebP Media + BGM)
- `bg/` (`.webp`), `portraits/` (12 `.webp`), `enemies/` (11 `.webp`), `icons/` (equip, 8 mat, `skill_book.webp`), `icons/sets/` (18 `.webp`), `icons/gems/` (4 `.webp`), `icons/items/` (6 `.webp`), `audio/bgm_forge.mp3`.
