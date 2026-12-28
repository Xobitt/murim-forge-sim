# Remote Service Providers (Firebase / Supabase Ready)

`Murim Forge` isolates every external-facing capability behind TypeScript interfaces in `src/services/types.ts`:

- `ISaveService` — cloud save / cross-device sync
- `ILeaderboardService` — global Top 50 workshop rankings
- `IAuctionService` — real-time player-to-player auction house
- `IWorldFeedService` — global broadcast ticker (Realtime / WebSocket)
- `IWorldBossService` — shared Primordial Demon HP & damage leaderboard

## Switching from Offline (`local`) to Online (`remote`)

1. Implement one or more providers in this folder matching `src/services/types.ts`:
   ```ts
   // src/services/remote/saveService.ts
   import type { ISaveService } from '../types';

   export const remoteSaveService: ISaveService = {
     load() { /* fetch cloud snapshot or fallback to local cache */ },
     save(state) { /* upsert to Supabase table `saves` or Firestore doc */ },
     exportJson(state) { /* reuse saveMigration helpers */ },
     exportCode(state) { /* reuse saveMigration helpers */ },
     parseImport(raw) { /* reuse saveMigration helpers */ },
     syncTimestamp(state) { /* return server timestamp */ },
     clear() { /* clear local + optionally cloud draft */ },
   };
   ```
2. Update `src/services/index.ts` and flip `APP_MODE`:
   ```ts
   export const APP_MODE: AppMode = 'online';
   ```
3. Zero changes are required in `src/components/` or `src/game/engine.ts`.

## Suggested Tables (Supabase / PostgreSQL)
- `player_saves (user_id uuid pk, schema_version int, payload jsonb, updated_at timestamptz)`
- `leaderboard (user_id uuid pk, workshop_name text, title text, score bigint, power bigint)`
- `auctions (id uuid pk, seller_id uuid, item jsonb, current_bid bigint, highest_bidder text, ends_at timestamptz)`
- `world_boss (cycle_id int pk, current_hp bigint, max_hp bigint, ends_at timestamptz)`
- `world_boss_damage (cycle_id int, user_id uuid, damage bigint, primary key(cycle_id, user_id))`
