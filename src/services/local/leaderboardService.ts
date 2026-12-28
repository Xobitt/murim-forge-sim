import { TITLE_MAP } from '../../core/engine';
import type { GameState, LeaderboardEntry } from '../../core/types';
import type { ILeaderboardService } from '../types';

// 49 unique Murim rival workshops (paired with player -> Top 50)
const RIVAL_WORKSHOPS: { name: string; sect: string; baseScore: number; basePower: number; title?: string }[] = [
  { name: 'Master Shen', sect: 'Sekte Kunlun', baseScore: 68500, basePower: 22400, title: 'Dewa Tempa' },
  { name: 'Bengkel Naga Hitam', sect: 'Gunung Utara', baseScore: 61200, basePower: 19800, title: 'Grandmaster' },
  { name: 'Paviliun Giok Abadi', sect: 'Lembah Timur', baseScore: 54800, basePower: 18100, title: 'Empu Giok' },
  { name: 'Tungku Phoenix', sect: 'Dinasti Selatan', baseScore: 49300, basePower: 16200, title: 'Master Bara' },
  { name: 'Saudagar Hua', sect: 'Pasar Emas', baseScore: 44100, basePower: 14700 },
  { name: 'Klan Besi Kelam', sect: 'Benteng Barat', baseScore: 39800, basePower: 13200 },
  { name: 'Gua Asura', sect: 'Abyss Merah', baseScore: 36400, basePower: 12100 },
  { name: 'Empu Zhao', sect: 'Menara Pedang', baseScore: 33200, basePower: 11200 },
  { name: 'Bilik Awan Putih', sect: 'Sekte Wudang', baseScore: 30400, basePower: 10400 },
  { name: 'Pandai Bulan Sabit', sect: 'Paviliun Malam', baseScore: 27900, basePower: 9600 },
  { name: 'Forge Harimau Emas', sect: 'Istana Tengah', baseScore: 25600, basePower: 8900 },
  { name: 'Bengkel Teratai', sect: 'Danau Zamrud', baseScore: 23400, basePower: 8300 },
  { name: 'Tuan Bai', sect: 'Gunung Salju', baseScore: 21500, basePower: 7700 },
  { name: 'Lembah Petir', sect: 'Sekte Langit', baseScore: 19800, basePower: 7100 },
  { name: 'Rumah Dao Kuno', sect: 'Kota Tua', baseScore: 18200, basePower: 6600 },
  { name: 'Klan Qilin', sect: 'Lembah Utara', baseScore: 16800, basePower: 6100 },
  { name: 'Tungku Obsidian', sect: 'Tambang Gelap', baseScore: 15500, basePower: 5700 },
  { name: 'Empu Mei', sect: 'Sekte Angin', baseScore: 14300, basePower: 5300 },
  { name: 'Bengkel Serigala', sect: 'Stepa Beku', baseScore: 13100, basePower: 4950 },
  { name: 'Paviliun Kabut', sect: 'Rawa Giok', baseScore: 12000, basePower: 4600 },
  { name: 'Tuan Gu Chen', sect: 'Sekte Pedang', baseScore: 11000, basePower: 4250 },
  { name: 'Loka Perunggu', sect: 'Bukit Batu', baseScore: 10100, basePower: 3950 },
  { name: 'Klan Darah', sect: 'Jurang Merah', baseScore: 9300, basePower: 3680 },
  { name: 'Bara Abadi', sect: 'Kawah Timur', baseScore: 8600, basePower: 3420 },
  { name: 'Empu Tang', sect: 'Kota Racun', baseScore: 7900, basePower: 3180 },
  { name: 'Saudagar Li', sect: 'Pelabuhan Emas', baseScore: 7300, basePower: 2950 },
  { name: 'Bengkel Bambu', sect: 'Hutan Hijau', baseScore: 6750, basePower: 2740 },
  { name: 'Menara Bintang', sect: 'Dataran Tinggi', baseScore: 6250, basePower: 2540 },
  { name: 'Paron Guntur', sect: 'Tebing Barat', baseScore: 5800, basePower: 2360 },
  { name: 'Klan Lentera', sect: 'Kota Malam', baseScore: 5350, basePower: 2200 },
  { name: 'Empu Qiu', sect: 'Gunung Awan', baseScore: 4950, basePower: 2040 },
  { name: 'Bengkel Elang', sect: 'Ngarai Angin', baseScore: 4550, basePower: 1900 },
  { name: 'Tungku Kuno', sect: 'Reruntuhan Han', baseScore: 4200, basePower: 1760 },
  { name: 'Sekte Baja', sect: 'Desa Besi', baseScore: 3850, basePower: 1620 },
  { name: 'Rumah Jarum', sect: 'Paviliun Sunyi', baseScore: 3550, basePower: 1500 },
  { name: 'Tuan Xiao', sect: 'Puncak Kabut', baseScore: 3250, basePower: 1380 },
  { name: 'Bengkel Rusa', sect: 'Lembah Musim', baseScore: 2980, basePower: 1280 },
  { name: 'Klan Batu', sect: 'Gua Selatan', baseScore: 2720, basePower: 1180 },
  { name: 'Empu Su Wan', sect: 'Sekte Alkimia', baseScore: 2480, basePower: 1090 },
  { name: 'Paron Tua', sect: 'Kota Perbatasan', baseScore: 2260, basePower: 1010 },
  { name: 'Bengkel Gagak', sect: 'Hutan Hitam', baseScore: 2060, basePower: 930 },
  { name: 'Tuan Jin', sect: 'Desa Sungai', baseScore: 1880, basePower: 860 },
  { name: 'Lembah Bara', sect: 'Lereng Gunung', baseScore: 1720, basePower: 800 },
  { name: 'Saudagar Mo', sect: 'Pasar Kecil', baseScore: 1580, basePower: 740 },
  { name: 'Klan Angin', sect: 'Padang Rumput', baseScore: 1450, basePower: 690 },
  { name: 'Tungku Perak', sect: 'Desa Utara', baseScore: 1340, basePower: 640 },
  { name: 'Bengkel Sutra', sect: 'Kota Timur', baseScore: 1240, basePower: 600 },
  { name: 'Pandai Pemula', sect: 'Desa Awan', baseScore: 1140, basePower: 560 },
  { name: 'Bara Kecil', sect: 'Pondok Selatan', baseScore: 980, basePower: 480 },
];

function calcPlayerScore(state: GameState, playerTeamCp: number): number {
  return Math.round(
    playerTeamCp * 2.1 +
      state.gold * 0.9 +
      state.reputation * 22 +
      state.abyssTower.highestFloor * 140 +
      state.stats.totalForged * 35 +
      state.stats.highestEnhance * 180,
  );
}

export const localLeaderboardService: ILeaderboardService = {
  getTopRankings(state: GameState, playerTeamCp: number): LeaderboardEntry[] {
    const dayScale = 1 + Math.max(0, state.day - 1) * 0.035;
    const rivals: LeaderboardEntry[] = RIVAL_WORKSHOPS.map((r) => ({
      rank: 0,
      name: r.name,
      sect: r.sect,
      score: Math.round(r.baseScore * dayScale),
      power: Math.round(r.basePower * dayScale),
      title: r.title,
      isPlayer: false,
    }));

    const playerTitle = state.activeTitleId ? TITLE_MAP[state.activeTitleId]?.name : undefined;
    const playerEntry: LeaderboardEntry = {
      rank: 0,
      name: state.workshopName || 'Bengkel Bara Murim',
      sect: 'Bengkel Pemain',
      score: calcPlayerScore(state, playerTeamCp),
      power: playerTeamCp,
      title: playerTitle,
      isPlayer: true,
    };

    const merged = [...rivals, playerEntry].sort((a, b) => b.score - a.score);
    return merged.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  },
  submitPlayerScore(state: GameState, playerTeamCp: number): LeaderboardEntry {
    const rankings = this.getTopRankings(state, playerTeamCp);
    return rankings.find((r) => r.isPlayer) ?? rankings[rankings.length - 1];
  },
  getRankBonusLabel(rank: number): string {
    if (rank === 1) return 'Juara #1: +15% Prestige';
    if (rank <= 5) return 'Top 5: +10% Prestige';
    if (rank <= 15) return 'Top 15: +6% Prestige';
    if (rank <= 30) return 'Top 30: +3% Prestige';
    return 'Top 50: Pendatang Baru';
  },
};
