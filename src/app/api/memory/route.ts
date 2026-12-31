import { NextResponse } from 'next/server';
import {
  extractAndSave,
  rememberNote,
  listMemoryJobs,
  listPrefs,
  memoryEnabled,
  queueMemoryExtraction,
} from '@/lib/memory';
import { getDb, getPet, isMultiVisitorMode } from '@/lib/db';
import { calendarDraft, appointments } from '@/lib/check-ins';
import { libraryState } from '@/lib/library';
import { validScope } from '@/lib/memory-scope';
import { indexProgress, localRecallOn } from '@/lib/local-recall';
import { bondFor } from '@/lib/bond';
import { careFor } from '@/lib/companionship';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return withVisitor(req, () => handleGet(req));
}

async function handleGet(req: Request) {
  const params = new URL(req.url).searchParams;
  const petId = params.get('petId');
  const sessionId = params.get('sessionId');
  const session = sessionId ? getDb().prepare('SELECT pet_id FROM sessions WHERE id = ?')
    .get(sessionId) as { pet_id: string } | undefined : null;
  if (sessionId && (!session?.pet_id || (petId && session.pet_id !== petId))) {
    return NextResponse.json({ error: '会话不存在' }, { status: 404 });
  }
  const owner = petId || session?.pet_id || null;
  if (owner && !getPet(owner)) return NextResponse.json({error:'宠物不存在'}, {status:404});
  const enabled=memoryEnabled(owner);
  const bond=owner ? bondFor(owner,enabled) : undefined;
  const data = {
    prefs: listPrefs(null, true),
    library: isMultiVisitorMode() ? undefined : libraryState(getDb()),
    enabled,
    care: owner && enabled ? careFor(owner,bond) : undefined,
    bond,
    index: indexProgress(owner),
    localSemantic: isMultiVisitorMode() ? undefined : localRecallOn(owner),
  };
  if (!sessionId) return NextResponse.json(data);
  const summary = getDb().prepare('SELECT text, status, updated_at FROM session_summaries WHERE session_id = ?').get(sessionId);
  return NextResponse.json({ ...data, appointments:owner?appointments(sessionId,owner):[],
    calendar:owner?calendarDraft(sessionId,owner):undefined, jobs: listMemoryJobs(sessionId).map(({status, attempts, updated_at}) =>
    ({status, attempts, updated_at})), summary: summary ?? null });
}

/** 兼容旧的 sessionId-only 调用，也支持聊天服务端按来源用户消息 ID 入队。 */
export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = (await req.json().catch(() => ({}))) || {};
  if (body.intent === 'remember') {
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content || content.length > 240 || typeof body.petId !== 'string' ||
        (body.sourceMessageId && typeof body.sourceMessageId !== 'string')) {
      return NextResponse.json({ error: '记忆内容需要 1 至 240 字' }, { status: 400 });
    }
    if (body.scope !== undefined && !validScope(body.scope)) return NextResponse.json({error:'请选择可见范围'}, {status:400});
    const pref = rememberNote(body.petId, content, body.sourceMessageId, body.scope);
    if (!pref) return NextResponse.json({ error: '记忆已暂停或来源已失效' }, { status: 409 });
    return NextResponse.json({ ok: true, pref });
  }
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
  if (!sessionId) return NextResponse.json({ error: '缺少 sessionId' }, { status: 400 });
  if (!getDb().prepare('SELECT 1 FROM sessions WHERE id=? AND pet_id IS NOT NULL').get(sessionId))
    return NextResponse.json({error:'请选择一段私聊'}, {status:400});
  const sourceMessageId =
    typeof body.sourceMessageId === 'string'
      ? body.sourceMessageId
      : typeof body.messageId === 'string'
        ? body.messageId
        : '';
  try {
    const result = sourceMessageId
      ? await queueMemoryExtraction(sessionId, sourceMessageId)
      : await extractAndSave(sessionId);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 200 });
  }
}
