import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const VID_COOKIE = 'dd_vid';
const VID_RE = /^[a-zA-Z0-9-]{8,64}$/;

/** 给每个浏览器分配匿名访客标识（Cookie + 请求头），用于隔离各自的会话与记忆。 */
export function middleware(req: NextRequest) {
  const existing = req.cookies.get(VID_COOKIE)?.value;
  const vid = existing && VID_RE.test(existing) ? existing : crypto.randomUUID();
  const headers = new Headers(req.headers);
  headers.set('x-dd-vid', vid);
  const res = NextResponse.next({ request: { headers } });
  if (!existing || !VID_RE.test(existing)) {
    res.cookies.set(VID_COOKIE, vid, {
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      httpOnly: true,
      sameSite: 'lax',
    });
  }
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
