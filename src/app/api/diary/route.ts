import { NextResponse } from 'next/server';
import { getDay, listMonth } from '@/lib/diary';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return withVisitor(req, () => handleGet(req));
}

async function handleGet(req: Request) {
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const month = url.searchParams.get('month');

  if (date) {
    if (!/^\d{4}-(0[1-9]|1[0-2])-([012]\d|3[01])$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)
      return NextResponse.json({error:'日期无效'}, {status:400});
    return NextResponse.json(await getDay(date, url.searchParams.get('preview') === '1', req.signal));
  }
  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json(listMonth(month));
  }
  return NextResponse.json({ error: '需要 month 或 date' }, { status: 400 });
}
