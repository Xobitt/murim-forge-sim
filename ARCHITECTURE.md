# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 6`, v3.1 offline-first & online-ready). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`), `Cinzel` display font, and app entry.
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits.
- `src/main.tsx` — Mounts `<App />` wrapped in `<GameProvider>`.
- `src/App.tsx` — Thin layout shell composing HUD, active feature screen, BottomNav, and modals.
- `src/index.css` — Custom Murim dark-lacquer theme, `.murim-ornate` brackets, sculpted bevel buttons, animations.

## `src/core/` & `src/hooks/` (Shared State, Logic, Save, Audio & Hooks)
- `src/core/types.ts` — Domain models (`GameState`, `SquadState`, `MarketAuctionListing`, `BatchForgeSummary`, `ForgeSubTab`, `InventorySubTab`).
- `src/core/engine.ts` — Pure rules: 6 sets (T1–T5), 12 heroes / 3 squads, `batchForgePure` (100×), pyramid Ascension (`★0–★5`, max `+90`), Abyss/Boss scaling.
- `src/core/saveMigration.ts` — `v1–v5 → v6` deep-merge migration, FNV-1a checksum, `MF2:` Base64 export/import.
- `src/core/audio.ts` — Hybrid Flow Music BGM + Web Audio metallic SFX & `playShatter`.
- `src/core/GameContext.tsx` — Global `GameProvider` & `useGame()`: parallel multi-squad auto-raids, MMO auction ticks/refunds, batch forge, hold-repeat handlers.
- `src/hooks/useHoldRepeat.ts` — Universal progressive Hold-to-Repeat pointer hook.

## `src/data/` (Data-Driven JSON Tables)
- `blueprints.json` (36 blueprints, T1–T5), `sets.json` (6 sets), `materials.json` (8 materials), `potions.json`, `heroes.json` (12 heroes / 3 squads), `dungeons.json` (5 dungeons), `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts`, `index.ts`, `local/` (`save`, `leaderboard`, `auction` [MMO bot sell/buyout/market/outbid refund], `worldFeed`, `worldBoss`), `remote/README.md`.

## `src/components/` (Shared Chrome & Primitives)
- `Header.tsx`, `MaterialBar.tsx` (8 materials), `BottomNav.tsx`, `WorldFeedTicker.tsx`, `AutoHubModal.tsx`, `UpgradeModal.tsx`, `OfflineRewardModal.tsx`, `ToastStack.tsx` (top-right, non-blocking), `ItemCard.tsx`, `EquipmentMeta.tsx` (`DIPAKAI: <Hero>`, `BEBAS`, filter tabs), `HoldRepeatButton.tsx`.

## `src/features/` (Self-Contained Feature Modules)
- `home/` — `HomeScreen.tsx`, `LiveOpsDrawer.tsx`, `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeHubScreen.tsx`: `ForgeScreen.tsx` (6 sets + 100× Batch Forge), `EnhanceStation.tsx`, `AscensionAltar.tsx`, `SocketReforgeStation.tsx`.
- `shop/` — `ShopScreen.tsx` (Toko Bawaan, Black Market) & `AuctionHousePanel.tsx` (MMO Bot Auction House: Jual 6 Slot / Bursa Lelang / Riwayat).
- `inventory/` — `InventoryScreen.tsx` (4-category RPG Bag with Workshop shortcuts & clarity badges).
- `expedition/` — `ExpeditionScreen.tsx` (3 Independent Squads, 12 Heroes, 5 Dungeons, Abyss Tower, World Boss).
- `alchemy/` — `AlchemyModal.tsx` & `ActiveBuffBar.tsx`.

## `public/assets/` (Media Assets)
- `bg/` (`bg_forge.png`, `bg_shop.png`, `bg_altar.png`), `portraits/` (12 hero portraits), `icons/` (equipment + 8 mat PNGs), `icons/sets/` (18 T4/T5 set PNGs), `icons/gems/` (4 gems), `icons/items/` (6 alchemy/relic PNGs), `audio/bgm_forge.mp3`.
