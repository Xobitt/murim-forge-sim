# Murim Forge — Agent Development Rules

## Wajib Untuk Setiap AI Agent di Masa Depan
1. **SELALU baca `ARCHITECTURE.md` terlebih dahulu sebelum mencari file.**
2. **Untuk tugas update/bugfix pada 1 fitur, HANYA baca dan edit file di dalam folder `src/features/<fitur>/` terkait + modul domain `src/core/engine/<domain>.ts` / `src/core/actions/<hook>.ts` yang benar-benar diperlukan. DILARANG memindai atau membaca seluruh codebase.**
3. **Setiap kali menambah file/folder baru, perbarui 1 baris di `ARCHITECTURE.md`.**
4. **Kemurnian Engine & Thin Actions:** `src/core/engine/*` WAJIB 100% murni tanpa import React/DOM/browser/`services/local`. `src/core/actions/*` WAJIB menjadi lapisan penghubung tipis (*thin glue*): rumus gameplay/biaya/tabel hadiah masuk ke `src/core/engine/*`, dan akses service WAJIB lewat `services.*` (terjaga oleh `tests/enginePurity.test.ts`).

## Aturan Proyek & Isolasi
- Bekerja HANYA di dalam `F:\MyProject\murim-forge`.
- PERTAHANKAN seluruh aset media di `public/assets/` (`bg/`, `portraits/`, `icons/`, `audio/bgm_forge.mp3` — format `.webp` untuk gambar).
- Jangan merusak kompatibilitas save pemain (`src/core/saveMigration.ts`, `schemaVersion: 16`). Setiap penambahan field baru di `GameState` wajib diberi default aman lewat deep-merge di `migrateSaveData()`. Pertahankan sistem 5 Atribut Induk (`VIT/STR/AGI/INT/SPI`), pemisahan jalur Fisik (`P.ATK/P.DEF`) vs. Qi/Magic (`M.ATK/M.DEF`) + `True DMG` langka non-gacha, targeting multi-unit (`Single/Cleave/AoE`), 6 Batu Roh dengan 3 slot socket & 12 Formasi Segel Batu (`gemFormations.ts`), `healingReceivedPct`/`hpRegenPct`, Gacha Sub-Stat maks `2×` duplikat ber-pool Role-aware, Raw Stat tak terpotong di lembar Hero (cap efektif hanya di `battleSim.ts` setelah Stat Anti musuh), dan eksklusivitas 6 Kelas Senjata.
- **WAJIB jalankan `npm test` (Vitest), `npx tsc --noEmit`, dan `npm run build` setelah setiap perubahan fitur/refactor** untuk memastikan seluruh regression test lulus, 0 error TypeScript, dan bundle JS awal tetap ringan (< 300 kB).
- Pertahankan dukungan landscape touch-first (`100dvh`, `env(safe-area-inset-*)`, tombol aksi utama `≥44px`, tanpa overflow di `844×390`).
