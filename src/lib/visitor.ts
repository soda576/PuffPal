import { runWithVisitor } from './db';

const VID_RE = /^[a-zA-Z0-9-]{8,64}$/;

/** 从请求中解析访客标识：优先 middleware 注入的 x-dd-vid，其次 Cookie。 */
export function visitorIdFromRequest(req: Request): string {
  const h = req.headers.get('x-dd-vid') || '';
  if (VID_RE.test(h)) return h;
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)dd_vid=([a-zA-Z0-9-]{8,64})/);
  return m ? m[1] : '';
}

/** 在该请求所属访客的数据库上下文中执行（本机模式下等价于默认库）。 */
export function withVisitor<T>(req: Request, fn: () => T): T {
  return runWithVisitor(visitorIdFromRequest(req), fn);
}
