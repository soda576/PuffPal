import crypto from 'node:crypto';
import { messageScope } from './memory-scope';
import { planTurn, type ReplyMode } from './room-turn';
import { getDb, getPet, type Pet } from './db';

export const CHAT_BUSY_MESSAGE = '这个会话正在回复中，请等它结束后再发。';
export const CHAT_BUSY_HINT = '输入框里的草稿已保留，等它回复结束后再发送。';

function lockTtlMs(): number {
  const env = Number(process.env.XINLIN_CHAT_LOCK_TTL_MS);
  return Number.isFinite(env) && env > 1000 ? env : 5 * 60 * 1000;
}

type ActiveEntry = { sessionId: string; controller: AbortController };
const g = globalThis as typeof globalThis & { __xinlinActiveChats?: Map<string, ActiveEntry> };

function activeMap(): Map<string, ActiveEntry> {
  if (!g.__xinlinActiveChats) g.__xinlinActiveChats = new Map();
  return g.__xinlinActiveChats;
}

export function registerActiveChat(runId: string, sessionId: string, controller: AbortController) {
  activeMap().set(runId, { sessionId, controller });
}

export function unregisterActiveChat(runId: string) {
  activeMap().delete(runId);
}

/** 会话/宠物被删除时立刻中止仍在进行的模型请求，让占用尽快释放。 */
export function abortActiveChatsForSessions(sessionIds: Iterable<string>) {
  const targets = new Set(sessionIds);
  if (!targets.size) return;
  for (const entry of activeMap().values()) {
    if (targets.has(entry.sessionId)) {
      try {
        entry.controller.abort();
      } catch {
        // 已结束
      }
    }
  }
}

export type BeginChatInput = {
  sessionId: string;
  content: string;
  resend: boolean;
  targetId?: string;
  replyMode?: ReplyMode;
  userMessageId?: string | null;
};

export type BeginChatResult =
  | {
      ok: true;
      runId: string;
      session: { id: string; title: string; pet_id: string | null };
      members: Pet[];
      speakers: Pet[];
      reason: string;
      circle: boolean;
      userMessageId: string;
      content: string;
      inserted: boolean;
      createdAt: number;
    }
  | { ok: false; status: number; code: string; error: string; hint?: string };

function fail(status: number, code: string, error: string, hint?: string): BeginChatResult {
  return { ok: false, status, code, error, hint };
}

export function groupMembers(ids:string):Pet[] {
  return JSON.parse(ids).map(getPet).filter(Boolean);
}

// Both re-opening a room and retrying it use the stored addressee and actual replies.
export function latestGroupTurn(sessionId:string,members:Pet[]) {
  const db=getDb();
  const last=db.prepare(`SELECT id,target_id,reply_ids,circle,created_at,rowid AS seq FROM messages WHERE session_id=?
    AND role='user' ORDER BY created_at DESC,rowid DESC LIMIT 1`)
    .get(sessionId) as {id:string;target_id:string|null;reply_ids:string|null;circle:number|null;created_at:number;seq:number}|undefined;
  if (!last) return;
  const spoken=db.prepare(`SELECT speaker_id FROM messages WHERE session_id=? AND role='assistant'
    AND (created_at,rowid)>(?,?)`).pluck().all(sessionId,last.created_at,last.seq);
  const planned:string[]=last.reply_ids ? JSON.parse(last.reply_ids) : last.target_id?[last.target_id]:members.map(p=>p.id);
  for (const id of spoken) {
    const i=planned.indexOf(id as string);
    if (i>=0) planned.splice(i,1);
  }
  const waiting=planned.map(id=>members.find(p=>p.id===id)).filter((p):p is Pet=>!!p);
  return {id:last.id,waiting,circle:!!last.circle};
}

/**
 * 会话级原子占位：在写入新用户消息或调用模型之前判断并占用该会话。
 * 占用记录存在 chat_locks（session_id 主键）与 chat_runs（记录本次尝试状态），
 * 重启时由 db.ts 清理历史 running 状态，避免死锁。
 */
export function beginChatAttempt(input: BeginChatInput): BeginChatResult {
  const db = getDb();
  return db.transaction((): BeginChatResult => {
    const session = db
      .prepare('SELECT id, title, pet_id, group_ids FROM sessions WHERE id = ?')
      .get(input.sessionId) as { id: string; title: string; pet_id: string | null; group_ids:string|null } | undefined;
    if (!session) return fail(404, 'SESSION_GONE', '会话不存在');
    const members=session.group_ids ? groupMembers(session.group_ids) : [];
    if (session.group_ids && members.length<2)
      return fail(409, 'ARCHIVED', '群聊成员不足两位，仍可查看历史消息。');
    const selectedId = input.resend ? undefined : input.targetId;
    const last=members.length && !input.resend ? db.prepare(`SELECT speaker_id FROM messages
      WHERE session_id=? AND role='assistant' ORDER BY created_at DESC,rowid DESC LIMIT 1`).pluck().get(input.sessionId) as string|undefined : undefined;
    // Older clients did not send a mode and expected every member to speak.
    const prior=members.length && !input.resend ? db.prepare(`SELECT content,created_at,target_id FROM messages
      WHERE session_id=? AND role='user' ORDER BY created_at DESC,rowid DESC LIMIT 3`).all(input.sessionId).reverse() as {content:string;created_at:number;target_id:string|null}[] : [];
    const plan=planTurn(members,input.content,input.replyMode || 'all',selectedId,last,prior);
    let circle=plan.reason==='围聊';
    let speakers=plan.speakers;
    if (selectedId && !speakers.length) return fail(400,'BAD_REQUEST','点名的伙伴不在群里');
    if (members.length && !input.resend && !speakers.length) return fail(400,'BAD_REQUEST',plan.reason);
    const now = Date.now();

    const lock = db
      .prepare('SELECT request_id, expires_at FROM chat_locks WHERE session_id = ?')
      .get(input.sessionId) as { request_id: string; expires_at: number } | undefined;
    if (lock && lock.expires_at > now) {
      return fail(409, 'SESSION_BUSY', CHAT_BUSY_MESSAGE, CHAT_BUSY_HINT);
    }
    if (lock) {
      // 过期占用（例如异常退出未释放）清理后允许新请求
      db.prepare("UPDATE chat_runs SET status = 'failed', updated_at = ? WHERE session_id = ? AND status = 'running'").run(
        now,
        input.sessionId
      );
      db.prepare('DELETE FROM chat_locks WHERE session_id = ?').run(input.sessionId);
    }

    let userMessageId: string;
    let content: string;
    let inserted = false;
    let createdAt = now;

    if (input.resend) {
      const targetId =
        typeof input.userMessageId === 'string' && input.userMessageId.trim()
          ? input.userMessageId.trim()
          : null;
      let target: { id: string; role: string; content: string; created_at: number } | undefined;
      if (targetId) {
        target = db
          .prepare('SELECT id, role, content, created_at FROM messages WHERE id = ? AND session_id = ?')
          .get(targetId, input.sessionId) as typeof target;
        if (!target || target.role !== 'user') {
          return fail(
            409,
            'RETRY_TARGET_INVALID',
            '这次重试对应的原消息不存在或不属于当前会话。',
            '旧的重试不会回复其他消息，请重新发送。'
          );
        }
      } else {
        // 兼容旧调用：仅当最后一条消息是用户消息时才允许绑定
        const last = db
          .prepare(
            `SELECT id, role, content, created_at FROM messages WHERE session_id = ?
             ORDER BY created_at DESC, rowid DESC LIMIT 1`
          )
          .get(input.sessionId) as typeof target;
        if (!last || last.role !== 'user') {
          return fail(409, 'NO_RETRY', '这条消息已经完成，无需重试。');
        }
        // 未携带目标 ID 的旧调用只允许重试确实失败/中断过的最后一条用户消息
        const prior = db
          .prepare(
            "SELECT 1 FROM chat_runs WHERE user_message_id = ? AND status IN ('failed','aborted') LIMIT 1"
          )
          .get(last.id);
        if (!prior) {
          return fail(
            409,
            'RETRY_TARGET_INVALID',
            '重试需要绑定原用户消息。',
            '请重新发送消息。'
          );
        }
        target = last;
      }

      const doneRun = db
        .prepare("SELECT 1 FROM chat_runs WHERE user_message_id = ? AND status = 'done' LIMIT 1")
        .get(target.id);
      if (doneRun) {
        return fail(
          409,
          'ALREADY_REPLIED',
          '这条消息已经收到过回复，无需重复重试。',
          '请刷新会话查看已完成的回复。'
        );
      }

      const lastMsg = db
        .prepare(
          `SELECT id, role FROM messages WHERE session_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT 1`
        )
        .get(input.sessionId) as { id: string; role: string } | undefined;
      if (!lastMsg) return fail(409, 'NO_RETRY', '没有可重试的消息。');
      const lastQuestion = session.group_ids ? latestGroupTurn(input.sessionId,members) : undefined;
      if (lastMsg.id !== target.id && lastQuestion?.id !== target.id) {
        return fail(
          409,
          'RETRY_STALE',
          '这次重试已过期：原问题之后已有新消息，请重新发送。',
          '旧的重试不会回复新消息。'
        );
      }

      if (lastQuestion) {
        circle=lastQuestion.circle;
        speakers=circle ? lastQuestion.waiting.slice(0,1) : lastQuestion.waiting;
        if (!speakers.length) return fail(409,'NO_RETRY','没有等待回复的伙伴了。');
      }
      userMessageId = target.id;
      content = target.content;
      createdAt = target.created_at;
    } else {
      content = input.content.trim();
      if (!content) return fail(400, 'BAD_REQUEST', '消息内容不能为空');
      userMessageId = crypto.randomUUID();
      const agg = db
        .prepare('SELECT COALESCE(MAX(created_at), 0) AS m, COUNT(*) AS c FROM messages WHERE session_id = ?')
        .get(input.sessionId) as { m: number; c: number };
      // 保证新用户消息时间严格晚于已有历史，避免同毫秒导致历史乱序
      createdAt = Math.max(now, (agg.m || 0) + 1);
      db.prepare(
        'INSERT INTO messages (id, session_id, role, content, created_at, target_id, reply_ids, circle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(userMessageId, input.sessionId, 'user', content, createdAt, selectedId || null,
        members.length ? JSON.stringify(speakers.map(p=>p.id)) : null,circle?1:null);
      db.prepare('UPDATE sessions SET updated_at = ?, title = ? WHERE id = ?').run(
        createdAt,
        !session.group_ids && agg.c === 0 ? content.slice(0, 20) : session.title,
        input.sessionId
      );
      inserted = true;
    }

    const runId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO chat_locks (session_id, request_id, user_message_id, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(input.sessionId, runId, userMessageId, now, now + lockTtlMs());
    db.prepare(
      `INSERT INTO chat_runs (id, session_id, user_message_id, status, created_at, updated_at)
       VALUES (?, ?, ?, 'running', ?, ?)`
    ).run(runId, input.sessionId, userMessageId, now, now);

    return {
      ok: true,
      runId,
      session,
      members,
      speakers,circle,
      reason:input.resend?'重试':members.length?plan.reason:'单聊',
      userMessageId,
      content,
      inserted,
      createdAt,
    };
  })();
}

export function touchChatLock(sessionId: string, runId: string) {
  try {
    getDb()
      .prepare('UPDATE chat_locks SET expires_at = ? WHERE session_id = ? AND request_id = ?')
      .run(Date.now() + lockTtlMs(), sessionId, runId);
  } catch {
    // 锁已释放
  }
}

export type CommitChatResult =
  | { ok: true; messageId: string; createdAt: number }
  | { ok: false; code: 'LOCK_LOST' | 'SESSION_GONE' | 'ALREADY_REPLIED' };

/** 群聊逐条提交，最后一个发言者完成后才结束本轮并释放会话锁。 */
export function commitChatSuccess(args: {
  sessionId: string;
  runId: string;
  userMessageId: string;
  petId: string | null;
  text: string;
  speakerId?:string;
  more?:boolean;
  circleIds?:string[];
  silent?:boolean;
  revisit?:{code:string;updated_at:number};
  hint?:'listen'|'solve';
}): CommitChatResult {
  const db = getDb();
  return db.transaction((): CommitChatResult => {
    const lock = db
      .prepare('SELECT request_id FROM chat_locks WHERE session_id = ?')
      .get(args.sessionId) as { request_id: string } | undefined;
    if (!lock || lock.request_id !== args.runId) return { ok: false, code: 'LOCK_LOST' };

    const cur = db
      .prepare('SELECT pet_id FROM sessions WHERE id = ?')
      .get(args.sessionId) as { pet_id: string | null } | undefined;
    if (!cur || (cur.pet_id ?? null) !== (args.petId ?? null)) {
      return { ok: false, code: 'SESSION_GONE' };
    }
    const src = db
      .prepare("SELECT id, created_at, content FROM messages WHERE id = ? AND session_id = ? AND role = 'user'")
      .get(args.userMessageId, args.sessionId) as { id: string; created_at: number; content: string } | undefined;
    if (!src) return { ok: false, code: 'SESSION_GONE' };

    const run = db
      .prepare(
        "SELECT 1 FROM chat_runs WHERE id = ? AND session_id = ? AND user_message_id = ? AND status = 'running'"
      )
      .get(args.runId, args.sessionId, args.userMessageId);
    if (!run) return { ok: false, code: 'LOCK_LOST' };

    const done = db
      .prepare("SELECT 1 FROM chat_runs WHERE user_message_id = ? AND status = 'done' LIMIT 1")
      .get(args.userMessageId);
    if (done) return { ok: false, code: 'ALREADY_REPLIED' };

    const maxRow = db
      .prepare('SELECT COALESCE(MAX(created_at), 0) AS m FROM messages WHERE session_id = ?')
      .get(args.sessionId) as { m: number };
    const now = Math.max(Date.now(), (maxRow.m || 0) + 1, (src.created_at || 0) + 1);
    const messageId = args.silent ? '' : crypto.randomUUID();
    if (!args.silent) db.prepare(
      'INSERT INTO messages (id, session_id, role, content, created_at, speaker_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(messageId, args.sessionId, 'assistant', args.text, now,args.speakerId || null);
    db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(now, args.sessionId);
    if (args.circleIds) db.prepare('UPDATE messages SET reply_ids=? WHERE id=? AND circle=1').run(JSON.stringify(args.circleIds),src.id);
    if (args.more) return { ok: true, messageId, createdAt: now };
    if (args.hint && args.petId && messageScope(src.content)==='shared') {
      // Only completed, explicitly requested modes can contribute to a suggestion.
      db.prepare(`UPDATE messages SET care_hint=? WHERE id=?
        AND NOT EXISTS (SELECT 1 FROM settings WHERE key='memory.enabled.'||? AND value='off')`)
        .run(args.hint,src.id,args.petId);
    }
    if (args.revisit && args.petId && messageScope(src.content)!=='skip') {
      // Keep only a link to the first completed turn after an explicit open.
      db.prepare(`UPDATE check_in_events SET source=? WHERE id=(
        SELECT id FROM check_in_events WHERE code=? ORDER BY id DESC LIMIT 1)
        AND operation='open' AND source IS NULL AND created_at<=?
        AND EXISTS (SELECT 1 FROM prefs WHERE code=check_in_events.code AND pet_id=? AND updated_at=? AND status='active')
        AND NOT EXISTS (SELECT 1 FROM settings WHERE key='memory.enabled.'||? AND value='off')`)
        .run(args.userMessageId,args.revisit.code,src.created_at,args.petId,args.revisit.updated_at,args.petId);
    }
    db.prepare("UPDATE chat_runs SET status = 'done', updated_at = ? WHERE id = ?").run(now, args.runId);
    db.prepare('DELETE FROM chat_locks WHERE session_id = ? AND request_id = ?').run(
      args.sessionId,
      args.runId
    );
    return { ok: true, messageId, createdAt: now };
  })();
}

/** 失败/断流/超时/中断时释放占用；幂等，不影响已被新请求接管的锁。 */
export function releaseChatAttempt(args: { sessionId: string; runId: string; status: 'failed' | 'aborted' }) {
  try {
    const db = getDb();
    db.transaction(() => {
      db.prepare(
        "UPDATE chat_runs SET status = ?, updated_at = ? WHERE id = ? AND status = 'running'"
      ).run(args.status, Date.now(), args.runId);
      db.prepare('DELETE FROM chat_locks WHERE session_id = ? AND request_id = ?').run(
        args.sessionId,
        args.runId
      );
    })();
  } catch {
    // 数据库已关闭等极端情况，忽略
  }
}
