import { getDb } from './db';

/** 线上演示模式下每位访客每天的免费对话条数。 */
export const FREE_DAILY_LIMIT = (() => {
  const n = Number(process.env.DUODUO_FREE_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 30;
})();

/** 以北京时间（UTC+8）切分自然日。 */
export function quotaDay(now = Date.now()): string {
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function getVisitorUsed(vid: string, day = quotaDay()): number {
  const row = getDb()
    .prepare('SELECT used FROM visitor_quota WHERE vid = ? AND day = ?')
    .get(vid, day) as { used: number } | undefined;
  return row?.used ?? 0;
}

export function bumpVisitorUsed(vid: string, day = quotaDay()): number {
  getDb()
    .prepare(
      `INSERT INTO visitor_quota (vid, day, used, updated_at) VALUES (?, ?, 1, ?)
       ON CONFLICT(vid, day) DO UPDATE SET used = used + 1, updated_at = excluded.updated_at`
    )
    .run(vid, day, Date.now());
  return getVisitorUsed(vid, day);
}

/** 匿名访客标识：cookie / middleware 请求头区分浏览器，不需要登录。 */
export function readVisitor(req: Request): { vid: string; isNew: boolean } {
  const headerVid = req.headers.get('x-dd-vid') || '';
  if (/^[a-zA-Z0-9-]{8,64}$/.test(headerVid)) return { vid: headerVid, isNew: false };
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)dd_vid=([a-zA-Z0-9-]{8,64})/);
  if (m) return { vid: m[1], isNew: false };
  return { vid: crypto.randomUUID(), isNew: true };
}

export function visitorCookie(vid: string): string {
  return `dd_vid=${vid}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;
}
