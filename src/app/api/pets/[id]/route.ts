import { NextResponse } from 'next/server';
import { getDb, getPet } from '@/lib/db';
import { characterOf, normalizeExpression, validAppearance } from '@/lib/pet-catalog';
import { validRoleOptions } from '@/lib/roles';
import { clearUnusedVectors } from '@/lib/local-recall';
import { dayKey } from '@/lib/diary';
import { abortActiveChatsForSessions } from '@/lib/chat-lock';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  return withVisitor(req, () => handlePatch(req, params.id));
}

async function handlePatch(req: Request, id: string) {
  const body = await req.json().catch(() => null);
  if (!body || !validAppearance(body)) return NextResponse.json({ error: '请检查外观设置' }, { status: 400 });
  const pet = getPet(id);
  if (!pet) return NextResponse.json({ error: 'not found' }, { status: 404 });

  if (!validRoleOptions(body)) {
    return NextResponse.json({ error: '未知的性格或语气' }, { status: 400 });
  }
  if (body.callMe !== undefined && (typeof body.callMe !== 'string' || body.callMe.trim().length > 12 || /[\r\n]/.test(body.callMe))) {
    return NextResponse.json({ error: '称呼请用 12 字以内的单行文字' }, { status: 400 });
  }
  const callMe = body.callMe === undefined ? pet.call_me : body.callMe.trim() || null;
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 12) : pet.name;
  const preset = typeof body.preset === 'string' ? body.preset : pet.preset;
  const persona = typeof body.persona === 'string' ? body.persona.slice(0, 200) : pet.persona;
  const roleId = body.roleId ?? pet.role_id;
  const characterId = body.characterId ?? pet.character_id;
  const color = body.color === undefined ? pet.color ?? characterOf(pet.character_id).color : body.color;
  const expression = normalizeExpression(body.expression ?? pet.expression);
  const pick = (key: 'hat' | 'glasses' | 'face') => body[key] === undefined ? pet[key] : body[key] || null;

  getDb()
    .prepare("UPDATE pets SET name = ?, preset = ?, persona = ?, role_id = ?, kit = COALESCE(kit, character_id, 'duoduo'), character_id = ?, color = ?, size = ?, expression = ?, hat = ?, glasses = ?, face = ?, call_me = ? WHERE id = ?")
    .run(name || pet.name, preset, persona, roleId, characterId, color, body.size ?? pet.size, expression, pick('hat'), pick('glasses'), pick('face'), callMe, id);

  return NextResponse.json({ ok: true, pet: getPet(id) });
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  return withVisitor(req, () => handleDelete(params));
}

function handleDelete(params: { id: string }) {
  const db = getDb();
  if (!getPet(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const remaining = (db.prepare('SELECT COUNT(*) AS c FROM pets').get() as { c: number }).c;
  if (remaining <= 1) {
    return NextResponse.json({ error: '至少保留一位伙伴' }, { status: 400 });
  }

  const petSessionIds = (
    db.prepare('SELECT id FROM sessions WHERE pet_id = ?').all(params.id) as { id: string }[]
  ).map((r) => r.id);
  const rooms=db.prepare(`SELECT s.id FROM sessions s,json_each(s.group_ids) j WHERE j.value=?`)
    .all(params.id) as {id:string}[];
  abortActiveChatsForSessions([...petSessionIds,...rooms.map(r=>r.id)]);

  const result = db.transaction(() => {
    // 受影响日期：该宠物所有会话（含已不存在会话的遗留小结）与消息日期
    const daySet = new Set<string>();
    const summaryDays = db
      .prepare(
        `SELECT DISTINCT day FROM day_summaries
         WHERE pet_id = ? OR session_id IN (SELECT id FROM sessions WHERE pet_id = ?)`
      )
      .all(params.id, params.id) as { day: string }[];
    for (const d of summaryDays) daySet.add(d.day);
    const msgTimes = db
      .prepare(
        `SELECT created_at FROM messages
         WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)`
      )
      .all(params.id) as { created_at: number }[];
    for (const m of msgTimes) daySet.add(dayKey(m.created_at));

    // A shared fact can have a pending correction or an older version from this partner.
    db.prepare(`UPDATE prefs SET pending_message_id=NULL,pending_content=NULL
      WHERE pending_message_id IN (SELECT m.id FROM messages m JOIN sessions s ON s.id=m.session_id
      WHERE s.pet_id=?)`).run(params.id);
    db.prepare(`UPDATE prefs SET change_id=NULL,before_change=NULL
      WHERE json_extract(before_change,'$.pet_id')=?`).run(params.id);
    // 长期记忆随宠物一起删除；其他宠物记忆若引用这些消息，也清掉原句证据
    db.prepare(
      `UPDATE prefs SET source_msg = NULL, evidence = NULL
       WHERE source_message_id IN (
         SELECT id FROM messages WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)
       )`
    ).run(params.id);

    const messages = db
      .prepare(
        'DELETE FROM messages WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)'
      )
      .run(params.id).changes;
    const sessionSummaries = db
      .prepare(
        'DELETE FROM session_summaries WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)'
      )
      .run(params.id).changes;
    const daySummaries = db
      .prepare(
        `DELETE FROM day_summaries
         WHERE pet_id = ? OR session_id IN (SELECT id FROM sessions WHERE pet_id = ?)`
      )
      .run(params.id, params.id).changes;
    const memoryJobs = db
      .prepare(
        `DELETE FROM memory_jobs
         WHERE pet_id = ? OR session_id IN (SELECT id FROM sessions WHERE pet_id = ?)`
      )
      .run(params.id, params.id).changes;
    const moods = db
      .prepare(
        `DELETE FROM moods
         WHERE pet_id = ? OR session_id IN (SELECT id FROM sessions WHERE pet_id = ?)`
      )
      .run(params.id, params.id).changes;
    const prefs = db
      .prepare('DELETE FROM prefs WHERE pet_id = ?')
      .run(params.id).changes;
    const memoryForgetions = db
      .prepare('DELETE FROM memory_forgetions WHERE pet_id = ?')
      .run(params.id).changes;
    const chatLocks = db
      .prepare('DELETE FROM chat_locks WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)')
      .run(params.id).changes;
    const chatRuns = db
      .prepare('DELETE FROM chat_runs WHERE session_id IN (SELECT id FROM sessions WHERE pet_id = ?)')
      .run(params.id).changes;
    const sessions = db
      .prepare('DELETE FROM sessions WHERE pet_id = ?')
      .run(params.id).changes;
    const settings = db
      .prepare("DELETE FROM settings WHERE key = ? OR key LIKE ?")
      .run(`memory.enabled.${params.id}`, `%.${params.id}`).changes;
    clearUnusedVectors(params.id);
    for (const day of daySet) {
      db.prepare('DELETE FROM day_overview WHERE day = ?').run(day);
    }
    db.prepare("DELETE FROM settings WHERE key='user.avatar' AND value=?").run(params.id);
    db.prepare('DELETE FROM pets WHERE id = ?').run(params.id);

    return {
      messages,
      sessionSummaries,
      daySummaries,
      memoryJobs,
      moods,
      prefs,
      memoryForgetions,
      sessions,
      chatLocks,
      chatRuns,
      settings,
      dayOverviewsCleared: daySet.size,
    };
  })();

  return NextResponse.json({ ok: true, deleted: result });
}
