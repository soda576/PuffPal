import { NextResponse } from 'next/server';
import { promptMeta } from '@/lib/prompt';
import { visiblePrefs } from '@/lib/memory';
import { chatContext } from '@/lib/chat-context';
import { getDb, getPet } from '@/lib/db';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  return withVisitor(req, () => preview(params.get('petId'), params.get('sessionId'), (params.get('question') || '').trim()));
}

// The UI keeps typed questions out of URLs and only receives the selected context.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.petId !== 'string' || !body.petId ||
      (body.sessionId != null && typeof body.sessionId !== 'string') ||
      typeof body.question !== 'string' || body.question.length > 300) {
    return NextResponse.json({ error: '请检查宠物和问题长度' }, { status: 400 });
  }
  return withVisitor(req, () => preview(body.petId, body.sessionId || null, body.question.trim(), true, body.checkIn));
}

async function preview(petId: string | null, sessionId: string | null, question: string, compact = false, checkIn?:{code:string;stamp:number}) {
  if (petId && !getPet(petId)) return NextResponse.json({ error: '宠物不存在' }, { status: 404 });
  if (sessionId) {
    const session = getDb()
      .prepare('SELECT pet_id FROM sessions WHERE id = ?')
      .get(sessionId) as { pet_id: string | null } | undefined;
    if (!session?.pet_id) return NextResponse.json({ error: '请选择一段私聊' }, { status: 404 });
    if (petId && (session.pet_id ?? null) !== petId) {
      return NextResponse.json({ error: '会话不属于这只宠物' }, { status: 404 });
    }
    petId = session.pet_id;
  }
  const { pet, enabled: memOn, recent: context, prefs, prompt, reply, summary, quotes, mood, method, candidates, fallback } = await chatContext(petId, sessionId, question, checkIn);
  if (compact) return NextResponse.json({
    prompt, reply, enabled: memOn, method, candidates, fallback, quotes, recent: context.length, hasSummary: Boolean(summary),
    notes: prefs.map(p => p.content), sources: prefs.map(p=>p.source_name),
  }, {headers: {'Cache-Control':'no-store'}});
  const meta = promptMeta(pet);
  return NextResponse.json({
    prompt,
    meta: { card: meta.card, style: meta.style, custom: meta.custom, name: meta.name },
    memory: { enabled: memOn, method, candidates, fallback, used: prefs, all: memOn && petId ? visiblePrefs(petId) : [] },
    context: sessionId ? { summary, quotes, mood, messages: context } : null,
  });
}
