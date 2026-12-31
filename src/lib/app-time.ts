// Conversations, mood entries, calendar days and quota all use the same day boundary.
export const MOOD_WINDOW = 6 * 3600_000;

export function dayKey(ts = Date.now()) {
  return new Date(ts + 8 * 3600_000).toISOString().slice(0, 10);
}

export function clockLabel(ts: number) {
  return new Date(ts + 8 * 3600_000).toISOString().slice(11, 16);
}

export function dayLabel(ts?: number, useTime = false): string {
  if (!ts) return useTime ? '' : '今天';
  const key = dayKey(ts);
  const today = dayKey();
  if (key === today) return useTime ? clockLabel(ts) : '今天';
  if (key === dayKey(Date.now() - 86400_000)) return '昨天';
  const [year, month, day] = key.split('-');
  return (year === today.slice(0, 4) ? '' : year + '年') + Number(month) + '月' + Number(day) + '日';
}
