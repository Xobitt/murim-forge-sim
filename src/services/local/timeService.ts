import type { ITimeService } from '../types';

function formatDailyKey(nowMs: number): string {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ISO-8601 week key (YYYY-Www), resetting every Monday 00:00 local time */
function formatWeeklyKey(nowMs: number): string {
  const d = new Date(nowMs);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNum = (target.getDay() + 6) % 7; // Mon=0 .. Sun=6
  target.setDate(target.getDate() - dayNum + 3); // Thursday of ISO week
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const firstDayNum = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDayNum + 3);
  const weekNo = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return `${target.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function msUntilNextLocalMidnight(nowMs: number): number {
  const d = new Date(nowMs);
  const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1000, nextMidnight.getTime() - nowMs);
}

function msUntilNextMondayMidnight(nowMs: number): number {
  const d = new Date(nowMs);
  const dayNum = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const daysToNextMon = 7 - dayNum;
  const nextMon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysToNextMon, 0, 0, 0, 0);
  return Math.max(1000, nextMon.getTime() - nowMs);
}

export const localTimeService: ITimeService = {
  getNowMs(): number {
    return Date.now();
  },
  getDailyKey(nowMs = Date.now()): string {
    return formatDailyKey(nowMs);
  },
  getWeeklyKey(nowMs = Date.now()): string {
    return formatWeeklyKey(nowMs);
  },
  getMsUntilDailyReset(nowMs = Date.now()): number {
    return msUntilNextLocalMidnight(nowMs);
  },
  getMsUntilWeeklyReset(nowMs = Date.now()): number {
    return msUntilNextMondayMidnight(nowMs);
  },
};
