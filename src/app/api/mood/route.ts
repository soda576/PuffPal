import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { addMood } from '@/lib/memory';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

const ALLOWED = ['happy', 'calm', 'sad', 'anxious', 'angry', 'tired'];

export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = await req.json().catch(() => ({}));
  const mood = String(body.mood || '');
  const sessionId = body.sessionId ? String(body.sessionId) : null;
  if (!ALLOWED.includes(mood)) {
    return NextResponse.json({ error: '不支持的心情' }, { status: 400 });
  }

  let petId: string | null = null;
  if (sessionId) {
    const row = getDb().prepare('SELECT pet_id FROM sessions WHERE id = ?').get(sessionId) as
      | { pet_id: string | null }
      | undefined;
    if (!row) return NextResponse.json({ error: '会话不存在' }, { status: 404 });
    petId = row.pet_id ?? null;
  } else {
    return NextResponse.json({ error: '缺少会话' }, { status: 400 });
  }

  addMood(mood, petId, sessionId);
  return NextResponse.json({ ok: true });
}
