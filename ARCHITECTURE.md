# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 7`, v3.5p2 refactor on top of v3.2, offline-first & online-ready). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`, `user-scalable=no`), `Cinzel` display font, obsidian theme-color.
- `vite.config.ts` — Vite + React + Tailwind v4 with `manualChunks` (`react-vendor`, `lucide-vendor`, `game-data`).
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits & mandatory `npm test` + `npm run build`.
- `src/main.tsx` — Mounts `<App />` inside `<GameProvider>` and isolated `<TickProvider>`.
- `src/App.tsx` — Thin lazy-loaded shell (`React.lazy` + `Suspense`), Android lifecycle hooks, slim HUD & BottomNav.
- `src/index.css` — Murim Game Chrome theme: lacquer noise grain, `.rpg-slot` recessed slots, `.rune-spin`, bevel buttons, ambient particles.

## `src/core/` & `src/hooks/` (State, Modular Engine, Actions, Save, Lifecycle & Audio)
- `src/core/types.ts` — Domain models (`GameState`, `Consumables` incl. `starSeal`, `SquadState`, `MarketAuctionListing`, etc.).
- `src/core/engine/` — Pure domain DAG re-exported via `index.ts`:
  - `constants.ts` (maps, save keys v1–v7, `toWebpPath`, titles, tiers, squads)
  - `enhance.ts` (`+90` curve, `getTotalEnhanceStonesInvested`, Spirit Gems & safe T1→T2 fuse)
  - `crafting.ts` (forge rolls, `batchForgePure` 100×, salvage, `sanitizeItem`)
  - `ascension.ts` (strict `same-blueprintId + same-rarity + same-stars` pyramid `★0–★5`, **Star Protection Seal**, 65% Enhance Stone refund)
  - `combat.ts` (Hero Awakening, T4/T5 gem drops, Abyss Tower + `starSeal` floor %10, linear World Boss scaling)
  - `economy.ts` (Shop prices, customers, Relic Chest + `starSeal`, Black Market + `starSeal`, `createInitialState`)
- `src/core/actions/` — Focused state action hooks & background loops (~200–350 LOC each):
  - `types.ts` (`ActionDeps`, `ModalKey`, `ToastItem`)
  - `useForgeActions.ts` (manual/batch forge, enhance, ascension, reforge, gem socket/fuse, salvage)
  - `useShopAuctionActions.ts` (counter sell/negotiate, materials, black market, MMO auction sell/bid/buyout/claim)
  - `useExpeditionActions.ts` (multi-squads, equip/awaken, dungeon raid, Abyss Tower, World Boss)
  - `useLiveOpsActions.ts` (claimAll, alchemy, relic pull, inbox/redeem, upgrades, missions/login/pass/achievements, settings)
  - `useSimulationLoops.ts` (1s main tick, 2.5s Auto-Shop, 2.2s Auto-Climb Abyss)
- `src/core/GameContext.tsx` — Slim composition shell (~220 LOC) exporting `GameProvider` & `useGame()`.
- `src/core/TickContext.tsx` — Isolated 1s clock (`nowTs`) & `worldFeed` context preventing grid re-renders on Android WebView.
- `src/core/saveMigration.ts` — `v1–v6 → v7` deep-merge migration, `.png → .webp` legacy path rewrite, FNV-1a checksum, `MF2:` export/import.
- `src/core/platformHooks.ts` — `useAndroidLifecycle` (`visibilitychange`, `pagehide`, Capacitor `appStateChange` & `backButton`).
- `src/core/audio.ts` — Hybrid Flow Music BGM + Web Audio metallic SFX & `playShatter`.
- `src/hooks/useHoldRepeat.ts` — Universal progressive Hold-to-Repeat pointer hook.

## `src/data/` (Data-Driven JSON Tables, all `.webp`)
- `blueprints.json` (36 T1–T5), `sets.json` (6 sets), `materials.json` (8 materials), `potions.json`, `heroes.json` (12 heroes / 3 squads), `dungeons.json` (5 dungeons), `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts`, `index.ts`, `local/` (`save`, `leaderboard`, `auction` [T4/T5 bridge bundles, 5% tax, 100% outbid refund], `worldFeed`, `worldBoss` [cycleId increments only when HP hits 0]), `remote/README.md`.

## `src/components/` (Shared Game Chrome & Primitives)
- `Header.tsx`, `WorldFeedTicker.tsx`, `BottomNav.tsx`, `ItemSlotTile.tsx` (`React.memo`), `ItemCard.tsx` (`React.memo`), `EquipmentMeta.tsx`.
- `AmbientParticles.tsx`, `HoldRepeatButton.tsx`, `AutoHubModal.tsx`, `UpgradeModal.tsx`, `OfflineRewardModal.tsx`, `ToastStack.tsx`, `MaterialBar.tsx`.

## `src/features/` (Lazy-Loaded Feature Modules)
- `home/` — `HomeScreen.tsx`, `LiveOpsDrawer.tsx`, `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeHubScreen.tsx`: `ForgeScreen.tsx` (100× Batch), `EnhanceStation.tsx`, `AscensionAltar.tsx`, `SocketReforgeStation.tsx`.
- `shop/` — `ShopScreen.tsx` & `AuctionHousePanel.tsx`.
- `inventory/` — `InventoryScreen.tsx`.
- `expedition/` — `ExpeditionScreen.tsx` (3 Squads, 12 Heroes, 5 Dungeons, Abyss Tower, World Boss).
- `alchemy/` — `AlchemyModal.tsx` & `ActiveBuffBar.tsx`.

## `tests/` (Vitest Core Regression Suite — `npm test`)
- `saveMigration.test.ts`, `ascension.test.ts`, `economyAndCombat.test.ts`.

## `public/assets/` (Compressed WebP Media + BGM — 1.42 MB vs 12.58 MB PNG, -88.7%)
- `bg/` (`.webp`), `portraits/` (12 `.webp`), `icons/` (equip + 8 mat `.webp`), `icons/sets/` (18 `.webp`), `icons/gems/` (4 `.webp`), `icons/items/` (6 `.webp`), `audio/bgm_forge.mp3`.
