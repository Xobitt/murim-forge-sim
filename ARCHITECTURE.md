# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 5`, v3.0 offline-first & online-ready). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`), `Cinzel` display font, and app entry.
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits.
- `src/main.tsx` — Mounts `<App />` wrapped in `<GameProvider>`.
- `src/App.tsx` — Thin layout shell composing HUD, active feature screen, BottomNav, and modals.
- `src/index.css` — Custom Murim dark-lacquer theme, `.murim-ornate` brackets, sculpted bevel buttons, animations.

## `src/core/` & `src/hooks/` (Shared State, Logic, Save, Audio & Hooks)
- `src/core/types.ts` — All TypeScript domain models (`GameState`, `CraftedItem`, `ForgeSubTab`, `InventorySubTab`, etc.).
- `src/core/engine.ts` — Pure game rules: pyramid same-star Ascension (`★0–★5`, max `+90`), risky gem fuse, Abyss/Boss scaling, `ITEM_ICONS`, `formatDurationCompact`.
- `src/core/saveMigration.ts` — `v1/v2/v3/v4 → v5` deep-merge migration, FNV-1a checksum, `MF2:` Base64 export/import.
- `src/core/audio.ts` — Hybrid Flow Music BGM (`public/assets/audio/bgm_forge.mp3`) + Web Audio metallic SFX & `playShatter`.
- `src/core/GameContext.tsx` — Global `GameProvider` & `useGame()`: sync ref-backed repeatable handlers, cross-tab Forge routing, automation loops.
- `src/hooks/useHoldRepeat.ts` — Universal progressive Hold-to-Repeat pointer hook (PC + touch, safe auto-stop).

## `src/data/` (Data-Driven JSON Tables)
- `blueprints.json`, `sets.json`, `materials.json`, `potions.json`, `heroes.json`, `dungeons.json`, `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts`, `index.ts`, `local/` (`save`, `leaderboard`, `auction`, `worldFeed`, `worldBoss`), `remote/README.md`.

## `src/components/` (Shared Chrome & Primitives)
- `Header.tsx`, `MaterialBar.tsx`, `BottomNav.tsx`, `WorldFeedTicker.tsx`, `AutoHubModal.tsx`, `UpgradeModal.tsx`, `OfflineRewardModal.tsx`, `ToastStack.tsx`, `ItemCard.tsx`, `HoldRepeatButton.tsx`.

## `src/features/` (Self-Contained Feature Modules)
- `home/` — `HomeScreen.tsx` (Balai Murim lobby), `LiveOpsDrawer.tsx`, `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeHubScreen.tsx` (4 sub-tabs): `ForgeScreen.tsx` (Tempa Baru 2D Canvas), `EnhanceStation.tsx` (`+90` Hold-to-Repeat), `AscensionAltar.tsx` (Pyramid ★0–★5 Equipment & T5 Gem), `SocketReforgeStation.tsx` (Socket, Safe/Risky Fuse, Reforge).
- `shop/` — `ShopScreen.tsx` (Counter, 24 customers, Lelang 45s, Black Market, Hold-to-Repeat restok).
- `inventory/` — `InventoryScreen.tsx` (4-category RPG Bag: `Equipment | Batu Roh | Material | Ramuan & Lain` with Workshop shortcuts & direct Drink).
- `expedition/` — `ExpeditionScreen.tsx` (Hero Awakening ★1–★5, Dungeons, Auto-Raid `1x/2x`, Abyss Tower, World Boss).
- `alchemy/` — `AlchemyModal.tsx` (Hold-to-Repeat Racik/Beli/Minum + Flow PNG icons) & `ActiveBuffBar.tsx` (compact formatted timers).

## `public/assets/` (Preserved & Generated Media)
- `bg/` (`bg_forge.png`, `bg_shop.png`, `bg_altar.png`), `portraits/` (4 heroes), `icons/` (18 equipment/mat PNGs), `icons/gems/` (4 gem PNGs), `icons/items/` (6 alchemy/relic/stabilizer PNGs), `audio/bgm_forge.mp3`.
