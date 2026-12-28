import type { WorldFeedItem } from '../../core/types';
import type { IWorldFeedService } from '../types';

const SIMULATED_EVENTS: Omit<WorldFeedItem, 'id' | 'at'>[] = [
  { tag: 'Dunia', text: 'Master Shen menembus +15 pada Jade Dragon Halberd [MYTHIC]!', color: '#fb7185' },
  { tag: 'Bursa', text: 'Permintaan Zirah Crimson melonjak +35% di wilayah Selatan.', color: '#fbbf24' },
  { tag: 'Lelang', text: 'Paviliun Giok membeli Asura War Helm [LEGENDARY] seharga 2.480g.', color: '#c084fc' },
  { tag: 'Boss', text: 'Sekte Kunlun mencatat 185.000 damage terhadap Tian Mo — Iblis Langit!', color: '#f97316' },
  { tag: 'Dunia', text: 'Bengkel Naga Hitam menaklukkan Lantai 30 Menara Abyss.', color: '#38bdf8' },
  { tag: 'Bursa', text: 'Pedagang gelap baru saja menyuplai Enhancement Stabilizer di Black Market.', color: '#10b981' },
  { tag: 'Dunia', text: 'Empu Zhao menempa Iron Wolf Broadsword [LEGENDARY] kualitas 96%!', color: '#fbbf24' },
  { tag: 'Boss', text: 'Klan Qilin bergabung mengepung Iblis Langit di Gerhana Merah.', color: '#ef4444' },
  { tag: 'Lelang', text: 'Bangsawan Zhao menawar 1.620g untuk Crimson Demon-Eye Ring.', color: '#c084fc' },
];

let feed: WorldFeedItem[] = SIMULATED_EVENTS.slice(0, 4).map((ev, i) => ({
  ...ev,
  id: `init_${i}`,
  at: Date.now() - (4 - i) * 15000,
}));
const listeners = new Set<(items: WorldFeedItem[]) => void>();
let timer: number | null = null;
let cursor = 4;

function emit() {
  const snapshot = [...feed];
  listeners.forEach((fn) => fn(snapshot));
}

export const localWorldFeedService: IWorldFeedService = {
  subscribeFeed(listener) {
    listeners.add(listener);
    listener([...feed]);
    return () => {
      listeners.delete(listener);
    };
  },
  broadcastEvent(item) {
    const entry: WorldFeedItem = {
      ...item,
      id: `wf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      at: Date.now(),
    };
    feed = [entry, ...feed].slice(0, 12);
    emit();
  },
  getRecentFeed() {
    return [...feed];
  },
  startSimulatedTicker() {
    if (timer !== null) return;
    timer = window.setInterval(() => {
      const next = SIMULATED_EVENTS[cursor % SIMULATED_EVENTS.length];
      cursor += 1;
      this.broadcastEvent(next);
    }, 16_000);
  },
  stopSimulatedTicker() {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  },
};
