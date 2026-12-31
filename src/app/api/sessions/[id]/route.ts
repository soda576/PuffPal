import { MOOD_WINDOW } from '@/lib/app-time';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { dayKey } from '@/lib/diary';
import { abortActiveChatsForSessions, groupMembers, latestGroupTurn } from '@/lib/chat-lock';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

type SessionRow = { id: string; pet_id: string | null; group_ids:string|null; title: string; created_at: number; updated_at: number };

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  return withVisitor(req, () => handleGet(req, params.id));
}

function handleGet(req: Request, id: string) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as
    | SessionRow
    | undefined;
  if (!session) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const query = new URL(req.url).searchParams;
  const petIdParam = query.get('petId');
  if (petIdParam && (session.pet_id ?? session.id) !== petIdParam) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const before = query.get('before');
  const after = query.get('after');
  const around = query.get('around');
  const target = before || after || around;
  const limit = query.has('limit') || target ? Math.min(100, Math.max(1, Math.floor(Number(query.get('limit'))) || 60)) : 0;
  if ([before,after,around].filter(Boolean).length > 1) return NextResponse.json({error:'只能指定一个位置'}, {status:400});
  const cursor = target && db.prepare('SELECT created_at, rowid AS seq FROM messages WHERE id = ? AND session_id = ?')
    .get(target,id) as {created_at:number; seq:number} | undefined;
  if (target && !cursor) return NextResponse.json({error:'消息不存在'}, {status:404});

  // Navigate both ways from an exact search result or calendar entry, including tied timestamps.
  const ascending = Boolean(around || after);
  const order = ascending ? 'ASC' : 'DESC';
  const op = around ? '>=' : after ? '>' : '<';
  const fields=`id,role,content,created_at,speaker_id,target_id,
    EXISTS(SELECT 1 FROM reply_traces t WHERE t.message_id=messages.id) AS tracked`;
  const messages = db.prepare(`SELECT ${fields} FROM messages WHERE session_id = ?
    ${cursor ? `AND (created_at, rowid) ${op} (?, ?)` : ''}
    ORDER BY created_at ${order}, rowid ${order} LIMIT ?`)
    .all(id, ...(cursor ? [cursor.created_at, cursor.seq] : []), limit ? limit + 1 : -1) as {id:string}[];
  let earlier = false;
  if (around && cursor) {
    // Reserve context before the highlighted quote. Fill spare space at the end
    // of short chats with older lines, so jumping to the last line still reads naturally.
    const beforeRows = db.prepare(`SELECT ${fields} FROM messages
      WHERE session_id=? AND (created_at,rowid) < (?,?) ORDER BY created_at DESC,rowid DESC LIMIT ?`)
      .all(id,cursor.created_at,cursor.seq,limit) as {id:string}[];
    const headCount = Math.max(Math.floor(limit / 3), limit - messages.length);
    earlier = beforeRows.length > headCount;
    messages.unshift(...beforeRows.slice(0, headCount).reverse());
  }
  const hasMore = limit > 0 && messages.length > limit;
  if (hasMore) messages.length = limit;
  if (!ascending) messages.reverse();
  const nextBefore = earlier || (!ascending && hasMore) ? messages[0].id : null;
  const nextAfter = ascending && hasMore ? messages[messages.length-1].id : null;
  const moodRow = db
    .prepare(
      'SELECT mood FROM moods WHERE session_id = ? AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 1'
    )
    .get(id, Date.now() - MOOD_WINDOW) as { mood: string } | undefined;
  let resume, runningTurn;
  if (session.group_ids && !before && !nextAfter) {
    const members=groupMembers(session.group_ids);
    const turn=members.length>=2 ? latestGroupTurn(id,members) : undefined;
    if (turn?.waiting.length) {
      const status=db.prepare('SELECT status FROM chat_runs WHERE user_message_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1')
        .pluck().get(turn.id);
      if (status==='running' && turn.circle) runningTurn=turn.id;
      if (status==='failed'||status==='aborted') resume={userMessageId:turn.id,names:turn.waiting.map(p=>p.name),
        ...(status==='aborted' && turn.circle ? {paused:true} : {})};
    }
  }
  return NextResponse.json({ session, messages, nextBefore, nextAfter, resume, runningTurn, mood: moodRow?.mood ?? null });
}

export async function PATCH(req:Request,{params}:{params:{id:string}}) {
  const body=await req.json().catch(()=>null);
  if (typeof body?.endCircle==='string') return withVisitor(req,()=>{
    // Only retire this pending turn. A simultaneous retry or a newer turn wins.
    const saved=getDb().prepare(`UPDATE messages SET reply_ids='[]'
      WHERE session_id=? AND id=? AND circle=1 AND reply_ids!='[]'
      AND id=(SELECT id FROM messages WHERE session_id=? AND role='user'
        ORDER BY created_at DESC,rowid DESC LIMIT 1)
      AND (SELECT status FROM chat_runs WHERE user_message_id=messages.id
        ORDER BY created_at DESC,rowid DESC LIMIT 1)='aborted'`)
      .run(params.id,body.endCircle,params.id);
    return saved.changes ? NextResponse.json({ok:true}) : NextResponse.json({error:'这轮围聊已经变化'},{status:409});
  });
  if (typeof body?.sharedMemory!=='boolean') return NextResponse.json({error:'请选择是否读取共享记忆'},{status:400});
  return withVisitor(req,()=>{
    const saved=getDb().prepare('UPDATE sessions SET group_memory=? WHERE id=? AND group_ids IS NOT NULL')
      .run(Number(body.sharedMemory),params.id);
    return saved.changes ? NextResponse.json({ok:true}) : NextResponse.json({error:'群聊不存在'},{status:404});
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  return withVisitor(req, () => handleDelete(params));
}

function handleDelete(params: { id: string }) {
  const db = getDb();
  const result = db.transaction(() => {
    const session = db
      .prepare('SELECT id, pet_id FROM sessions WHERE id = ?')
      .get(params.id) as SessionRow | undefined;
    if (!session) return null;
    abortActiveChatsForSessions([params.id]);

    // 受影响日期：已有当天小结的日期 + 消息发生过的日期
    const daySet = new Set<string>();
    const summaryDays = db
      .prepare('SELECT DISTINCT day FROM day_summaries WHERE session_id = ?')
      .all(params.id) as { day: string }[];
    for (const d of summaryDays) daySet.add(d.day);
    const msgTimes = db
      .prepare('SELECT created_at FROM messages WHERE session_id = ?')
      .all(params.id) as { created_at: number }[];
    for (const m of msgTimes) daySet.add(dayKey(m.created_at));

    // 长期记忆按产品设计独立保留，但清掉来自被删对话的原句证据
    db.prepare(`UPDATE prefs SET pending_message_id=NULL,pending_content=NULL
      WHERE pending_message_id IN (SELECT id FROM messages WHERE session_id=?)`).run(params.id);
    db.prepare(`UPDATE prefs SET change_id=NULL,before_change=NULL
      WHERE json_extract(before_change,'$.source_message_id') IN (SELECT id FROM messages WHERE session_id=?)`).run(params.id);
    db.prepare(
      `UPDATE prefs SET source_msg = NULL, evidence = NULL, change_id=NULL, before_change=NULL, check_in_day=NULL,
       pending_message_id=NULL, pending_content=NULL
       WHERE source_message_id IN (SELECT id FROM messages WHERE session_id = ?)`
    ).run(params.id);

    const messages = db
      .prepare('DELETE FROM messages WHERE session_id = ?')
      .run(params.id).changes;
    const sessionSummaries = db
      .prepare('DELETE FROM session_summaries WHERE session_id = ?')
      .run(params.id).changes;
    const daySummaries = db
      .prepare('DELETE FROM day_summaries WHERE session_id = ?')
      .run(params.id).changes;
    const memoryJobs = db
      .prepare('DELETE FROM memory_jobs WHERE session_id = ?')
      .run(params.id).changes;
    const moods = db
      .prepare('DELETE FROM moods WHERE session_id = ?')
      .run(params.id).changes;
    const chatLocks = db
      .prepare('DELETE FROM chat_locks WHERE session_id = ?')
      .run(params.id).changes;
    const chatRuns = db
      .prepare('DELETE FROM chat_runs WHERE session_id = ?')
      .run(params.id).changes;
    for (const day of daySet) {
      db.prepare('DELETE FROM day_overview WHERE day = ?').run(day);
    }
    db.prepare('DELETE FROM sessions WHERE id = ?').run(params.id);

    return {
      messages,
      sessionSummaries,
      daySummaries,
      memoryJobs,
      moods,
      chatLocks,
      chatRuns,
      dayOverviewsCleared: daySet.size,
    };
  })();

  if (!result) return NextResponse.json({ error: '会话不存在' }, { status: 404 });
  return NextResponse.json({ ok: true, deleted: result });
}
