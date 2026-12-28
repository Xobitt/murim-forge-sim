# Murim Forge — Architecture Map

Compact feature-sliced layout (`schemaVersion: 4`, offline-first & online-ready). Read this first before exploring files.

## Root
- `index.html` — Viewport (`100dvh`, `viewport-fit=cover`) and app entry.
- `RULES.md` — Strict AI agent rules for fast, token-lean feature edits.
- `src/main.tsx` — Mounts `<App />` wrapped in `<GameProvider>`.
- `src/App.tsx` — Thin layout shell composing HUD, active feature screen, BottomNav, and modals.
- `src/index.css` — Tailwind v4 theme, safe-area padding, glow animations, landscape compact rules.

## `src/core/` (Shared State, Logic, Save & Audio)
- `types.ts` — All TypeScript domain models (`GameState`, `CraftedItem`, `TabId`, `AutomationSettings`, etc.).
- `engine.ts` — Pure game rules: crafting, rarity, `+0..+90`, Star Ascension (`★0–★5`), reforge, risky gems, abyss, bosses.
- `saveMigration.ts` — `v1/v2/v3 → v4` deep-merge migration, FNV-1a checksum, `MF2:` Base64 export/import.
- `audio.ts` — Hybrid Flow Music BGM (`public/assets/audio/bgm_forge.mp3`) + Web Audio metallic SFX synth.
- `GameContext.tsx` — Global `GameProvider` & `useGame()`: state, persistence, automation loops, modal flags, handlers.

## `src/data/` (Data-Driven JSON Tables)
- `blueprints.json`, `sets.json`, `materials.json`, `potions.json`, `heroes.json`, `dungeons.json`, `events.json`.

## `src/services/` (Offline-First → Online-Ready Layer)
- `types.ts` — `ISaveService`, `ILeaderboardService`, `IAuctionService`, `IWorldFeedService`, `IWorldBossService`.
- `index.ts` — `APP_MODE: 'offline' | 'online'` switch and service registry.
- `local/` — Simulated live-ops providers (`save`, `leaderboard`, `auction`, `worldFeed`, `worldBoss`).
- `remote/README.md` — Guide & schema template for swapping to Firebase / Supabase.

## `src/components/` (Shared Chrome & Primitives)
- `Header.tsx` — Clean single-row HUD (Workshop Name & Rank, Gold, Rep, Auto Hub, Inbox badge, Mute).
- `MaterialBar.tsx` — Persistent 6-material bar under Header with tap/hover source tooltips.
- `BottomNav.tsx` — 5-tab bar (`Beranda | Tempa | Toko | Inventori | Ekspedisi`).
- `WorldFeedTicker.tsx` — Collapsible live announcement marquee.
- `AutoHubModal.tsx` — Centralized 7-feature automation control panel.
- `UpgradeModal.tsx` — Workshop upgrades (Tungku, Paron, Rak, Murid).
- `OfflineRewardModal.tsx` — Idle offline reward claim modal.
- `ToastStack.tsx` — Bottom-center non-blocking toast stack.
- `ItemCard.tsx` — Reusable item card, jade tint icon & `+5/+10/+15` glow helpers.

## `src/features/` (Self-Contained Feature Modules)
- `home/` — `HomeScreen.tsx` (Balai Murim lobby), `LiveOpsDrawer.tsx`, `LeaderboardModal.tsx`, `RelicChestModal.tsx`, `InboxModal.tsx`, `SettingsModal.tsx`.
- `forge/` — `ForgeScreen.tsx` (2D Canvas heat/hammer/quench, `milik/butuh` counts, `Beli / Cari Bahan`, Auto-Forge).
- `shop/` — `ShopScreen.tsx` (Counter, 24 unique customers, Rumah Lelang 45s, Black Market, Auto-Shop).
- `inventory/` — `InventoryScreen.tsx` (Filter, `+90` Enhance, high-stakes Star Ascension, Reforge, Gem Socket/Risky Fuse/T5 Ascend).
- `expedition/` — `ExpeditionScreen.tsx` (Hero Awakening ★1–★5, Dungeons, Auto-Raid `1x/2x`, Abyss Tower, World Boss).
- `alchemy/` — `AlchemyModal.tsx` (5 potions craft/buy/drink) & `ActiveBuffBar.tsx` (live elixir countdown strip).

## `public/assets/` (Preserved Media)
- `bg/` (`bg_forge.png`, `bg_shop.png`), `portraits/` (4 heroes), `icons/` (18 transparent 256px PNGs), `icons/gems/` (`gem_{ruby,sapphire,jade,onyx}.png`), `audio/bgm_forge.mp3`.
