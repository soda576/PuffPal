import { getDb, getPet } from './db';
import { chatComplete, getLlmConfig, needsApiKey } from './llm';
import { dayKey } from './app-time';
export { dayKey } from './app-time';

export type CheckIn = { code:string; pet_id:string; content:string; check_in_day:string; check_in_version:number; updated_at:number };
export type Review = {
  sent:number; replies:number; groupTurns:number;
  partners:{id:string;name:string;turns:number;days:number}[];
  moods:Record<string,number>;
  changes:{id:number;code:string;petId:string;sourcePetId:string|null;sessionId:string|null;source:string|null;
    operation:'create'|'move'|'cancel'|'open';content:string;at:number;before:string|null;day:string|null}[];
  quotes:{day:string;sessionId:string;petId:string|null;name:string;group:boolean;id:string;text:string}[];
};

function rangeOfDay(day: string): [number,number] {
  const start = Date.parse(day + 'T00:00:00+08:00');
  return [start, start + 86400000];
}

export function listMonth(month: string) {
  const [y,m] = month.split('-').map(Number);
  const start = Date.UTC(y, m - 1, 1) - 8 * 3600000;
  const end = Date.UTC(y, m, 1) - 8 * 3600000;

  const rows = getDb()
    .prepare(
      `SELECT m.id,m.role,m.session_id,s.title,s.group_ids IS NOT NULL AS in_group,
              p.id AS pet_id,p.name AS pet_name,m.created_at,
              CASE WHEN m.role='user' THEN substr(m.content,1,96) END AS quote
       FROM messages m
       JOIN sessions s ON s.id = m.session_id
       LEFT JOIN pets p ON p.id = coalesce(m.speaker_id,s.pet_id)
       WHERE m.created_at >= ? AND m.created_at < ?
       ORDER BY m.created_at DESC, m.rowid DESC`
    )
    .all(start, end) as {
    session_id: string;
    id:string;role:string;title:string;in_group:number;quote:string|null;
    pet_id: string | null;
    pet_name: string | null;
    created_at: number;
  }[];

  const map = new Map<string, { day: string; count: number; mood?: string; pets: Map<string, string>; checkIns?: CheckIn[] }>();
  const review:Review={sent:0,replies:0,groupTurns:0,partners:[],moods:{},quotes:[],changes:[]};
  const partners=new Map<string,{id:string;name:string;turns:number;dates:Set<string>}>();
  const quotes=new Map<string,Review['quotes'][number]>();
  for (const r of rows) {
    const key = dayKey(r.created_at);
    const entry = map.get(key) || { day: key, count: 0, pets: new Map<string, string>() };
    entry.count++;
    if (r.pet_id) entry.pets.set(r.pet_id,r.pet_name || '');
    if (r.role==='user') {
      review.sent++;
      if (r.in_group) review.groupTurns++;
      const previous=quotes.get(key);
      if (r.quote && (!previous || (previous.text.length<8 && r.quote.length>=8))) {
        quotes.set(key,{day:key,sessionId:r.session_id,petId:r.pet_id,name:r.pet_name||r.title,
          group:Boolean(r.in_group),id:r.id,text:r.quote});
      }
    } else if (r.role==='assistant') {
      review.replies++;
      if (r.pet_id) {
        const partner=partners.get(r.pet_id) || {id:r.pet_id,name:r.pet_name||'',turns:0,dates:new Set<string>()};
        partner.turns++;
        partner.dates.add(key);
        partners.set(r.pet_id,partner);
      }
    }
    map.set(key, entry);
  }

  const moods = getDb().prepare(`SELECT mood, created_at FROM moods WHERE created_at >= ? AND created_at < ?
    ORDER BY created_at DESC, rowid DESC`).all(start, end) as {mood:string; created_at:number}[];
  for (const m of moods) {
    review.moods[m.mood]=(review.moods[m.mood]||0)+1;
    const day = dayKey(m.created_at);
    const entry = map.get(day) || {day, count:0, pets:new Map<string,string>()};
    if (!entry.mood) entry.mood = m.mood;
    map.set(day, entry);
  }
  review.changes=getDb().prepare(`SELECT e.id,e.code,e.operation,e.created_at AS at,e.day,e.before_day AS before,
    f.content,f.pet_id AS petId,s.pet_id AS sourcePetId,m.id AS source,m.session_id AS sessionId FROM check_in_events e
    JOIN prefs f ON f.code=e.code AND f.status='active'
    LEFT JOIN messages m ON m.id=CASE WHEN e.operation='open' THEN e.source ELSE COALESCE(e.source,f.source_message_id) END AND m.role='user'
    LEFT JOIN sessions s ON s.id=m.session_id
    WHERE e.created_at>=? AND e.created_at<? AND NOT EXISTS
    (SELECT 1 FROM settings WHERE key='memory.enabled.'||f.pet_id AND value='off')
    ORDER BY e.created_at DESC,e.id DESC`).all(start,end) as Review['changes'];
  const planned = getDb().prepare(`SELECT code,pet_id,content,check_in_day,check_in_version,updated_at
    FROM prefs WHERE check_in_day LIKE ? AND status='active'
    AND NOT EXISTS (SELECT 1 FROM settings WHERE key='memory.enabled.'||prefs.pet_id AND value='off')
    ORDER BY updated_at`).all(month+'-%') as CheckIn[];
  for (const plan of planned) {
    const day = plan.check_in_day;
    if (!map.has(day)) map.set(day, {day, count:0, pets:new Map()});
    const entry = map.get(day)!;
    (entry.checkIns ??= []).push(plan);
  }
  review.quotes=[...quotes.values()];
  review.partners=[...partners.values()].map(({dates,...p})=>({...p,days:dates.size}))
    .sort((a,b)=>b.turns-a.turns || b.days-a.days);
  const days=[...map.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((e) => ({
      day: e.day,
      count: e.count,
      mood: e.mood,
      checkIns: e.checkIns,
      pets: [...e.pets.entries()].map(([id, name]) => ({ id, name })),
    }));
  return {days,review};
}

const DIARY_PROMPT = `把下面这段对话概括成一句话，不超过 30 个字，用中文。
只陈述用户说了什么或做了什么，不要评价、不要编造、不要加引号。
例如：主人说西瓜很好吃；聊了周五答辩，有点紧张。`;

const OVERVIEW_PROMPT = `下面是用户同一天和几位陪伴伙伴的聊天摘要。请用一句自然的中文概括这一天，不超过 34 个字。
只依据给出的内容，不评价、不编造、不加引号。
例如：上午聊了答辩的紧张，晚上说起想早点休息。`;

/** 校验模型摘要输出；空值、空白、JSON 片段、[] / {} 等都视为无效，交给回退逻辑。 */
export function cleanDiaryText(raw: string | null | undefined, maxLen: number): string {
  const text = (raw || '').trim().replace(/^["「『']+|["」』']+$/g, '').trim();
  if (!text) return '';
  if (/^[\[\]{}()（）,，.。;；:：\s"'“”‘’]+$/.test(text)) return '';
  if (/^(null|undefined|none|nan|n\/a|\[.*\]|\{.*\})$/is.test(text)) return '';
  if (/^\[.*\]$/.test(text) || /^\{.*\}$/.test(text)) return '';
  return text.slice(0, maxLen);
}

function sessionSignature(day: string, sessionId: string): string {
  const [start, end] = rangeOfDay(day);
  const r = getDb()
    .prepare('SELECT COUNT(*) AS c, COALESCE(MAX(created_at),0) AS m FROM messages WHERE session_id = ? AND created_at >= ? AND created_at < ?')
    .get(sessionId, start, end) as { c: number; m: number };
  return `${r.c}:${r.m}`;
}

function daySignature(day: string): string {
  const [start, end] = rangeOfDay(day);
  const r = getDb()
    .prepare('SELECT COUNT(*) AS c, COALESCE(MAX(created_at),0) AS m FROM messages WHERE created_at >= ? AND created_at < ?')
    .get(start, end) as { c: number; m: number };
  return `${r.c}:${r.m}`;
}

async function summarizeSession(day: string, sessionId: string, signature: string): Promise<string> {
  const [start, end] = rangeOfDay(day);
  // 长会话取最近的，而不是"最早的 40 条再取后 20 条"。
  const rows = getDb()
    .prepare(
      `SELECT role, content FROM messages
       WHERE session_id = ? AND created_at >= ? AND created_at < ?
       ORDER BY created_at DESC, rowid DESC LIMIT 24`
    )
    .all(sessionId, start, end) as { role: string; content: string }[];
  rows.reverse();

  if (!rows.length) return '';

  let modelText = '';
  try {
    const convo = rows
      .map((r) => `${r.role === 'user' ? '用户' : '宠物'}：${r.content}`)
      .join('\n')
      .slice(-1600);
    const raw = await chatComplete(
      [
        { role: 'system', content: DIARY_PROMPT },
        { role: 'user', content: convo },
      ],
      getLlmConfig(),
      { maxTokens: 600, temperature: 0.3, timeoutMs: 30000, thinking: false }
    );
    modelText = cleanDiaryText(raw, 40);
  } catch {
    modelText = '';
  }

  const text = modelText;
  // 只在拿到有效模型摘要时缓存；异常输出与统计兜底都不写入缓存，下次仍可重试
  if (modelText) {
    const db = getDb();
    // 写入前核对会话仍存在且签名未变化，避免已删除会话的小结回流
    db.transaction(() => {
      const row = db.prepare('SELECT pet_id FROM sessions WHERE id = ?').get(sessionId) as
        | { pet_id: string | null }
        | undefined;
      if (!row) return false;
      if (sessionSignature(day, sessionId) !== signature) return false;
      db.prepare(
        `INSERT INTO day_summaries (day, session_id, pet_id, text, signature, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(day, session_id) DO UPDATE SET text = excluded.text, signature = excluded.signature, created_at = excluded.created_at`
      ).run(day, sessionId, row.pet_id ?? null, modelText, signature, Date.now());
      return true;
    })();
  }

  return text;
}

function statLine(items: { petId: string | null; petName: string }[], totalMsgs: number) {
  if (items.some(i=>!i.petId)) return `聊了 ${items.length} 段，共 ${totalMsgs} 句`;
  const petCount = new Set(items.map((i) => i.petId || i.petName)).size;
  return `和 ${petCount} 位伙伴聊了 ${items.length} 段，共 ${totalMsgs} 句`;
}

async function summarizeDay(day: string, items: { petName: string; summary: string }[]): Promise<string> {
  const material = items.map((i) => `${i.petName}：${i.summary}`).join('\n').slice(0, 1200);
  try {
    const raw = await chatComplete(
      [
        { role: 'system', content: OVERVIEW_PROMPT },
        { role: 'user', content: material },
      ],
      getLlmConfig(),
      { maxTokens: 600, temperature: 0.3, timeoutMs: 30000, thinking: false }
    );
    return cleanDiaryText(raw, 46);
  } catch {
    return '';
  }
}

/** 某一天的详情：一句可追溯的总览、和哪些宠物聊过、每段会话的摘要与真实心情。 */
export async function getDay(day: string, preview = false, signal?: AbortSignal) {
  const [start, end] = rangeOfDay(day);
  const db = getDb();

  const config = getLlmConfig();
  const canSummarize = !needsApiKey(config.baseUrl, config.apiKey);
  const signature = daySignature(day);
  const sessions = db
    .prepare(
      `SELECT s.id, s.pet_id, s.title, p.name AS pet_name, MAX(m.created_at) AS last_at,
              json_group_array(DISTINCT speaker.name) FILTER (WHERE speaker.id IS NOT NULL) AS speakers,
              COUNT(m.id) AS msg_count,
              (SELECT id FROM messages WHERE session_id=s.id AND created_at>=? AND created_at<?
               ORDER BY created_at ASC,rowid ASC LIMIT 1) AS first_id
       FROM sessions s
       JOIN messages m ON m.session_id = s.id
       LEFT JOIN pets p ON p.id = s.pet_id
       LEFT JOIN pets speaker ON speaker.id = m.speaker_id
       WHERE m.created_at >= ? AND m.created_at < ?
       GROUP BY s.id ORDER BY last_at DESC`
    )
    .all(start, end, start, end) as {
    id: string;
    first_id: string;
    speakers:string;
    pet_id: string | null;
    title: string;
    pet_name: string | null;
    last_at: number;
    msg_count: number;
  }[];

  const cached = db
    .prepare('SELECT session_id, text, signature FROM day_summaries WHERE day = ?')
    .all(day) as { session_id: string; text: string; signature: string | null }[];
  const cacheMap = new Map(cached.map((c) => [c.session_id, c]));

  const excerpt = db.prepare(`SELECT id, substr(content,1,56) AS text FROM messages WHERE session_id = ?
    AND role = 'user' AND created_at >= ? AND created_at < ? ORDER BY created_at DESC,rowid DESC LIMIT 1`);
  let pending = false;
  const items = [];
  for (const s of sessions) {
    const sig = s.msg_count + ':' + s.last_at;
    const hit = cacheMap.get(s.id);
    let text = hit && hit.signature === sig ? cleanDiaryText(hit.text, 40) : '';
    if (!text && hit && hit.signature === sig) {
      // 旧版本可能把 [] / {} / 空白缓存成成功摘要，读到时立刻清掉
      db.prepare('DELETE FROM day_summaries WHERE day = ? AND session_id = ?').run(day, s.id);
    }
    if (!text && canSummarize && preview) pending = true;
    if (!text && canSummarize && !preview && !signal?.aborted) text = await summarizeSession(day, s.id, sig);
    const quote = text ? undefined : excerpt.get(s.id,start,end) as { id: string; text: string } | undefined;
    items.push({
      sessionId: s.id,
      anchorId: quote?.id || s.first_id,
      petId: s.pet_id,
      petName: s.pet_name || s.title,
      speakers:s.pet_id ? undefined : JSON.parse(s.speakers) as string[],
      title: s.title,
      msgCount: s.msg_count,
      lastAt: s.last_at,
      summary: text || (quote ? '「' + quote.text + '」' : '聊了 ' + s.msg_count + ' 句'),
      excerpt: !text,
    });
  }

  let summary = '';
  if (items.length) {
    const cachedOverview = db.prepare('SELECT text, signature FROM day_overview WHERE day = ?').get(day) as
      | { text: string; signature: string | null }
      | undefined;
    const cachedText =
      cachedOverview && cachedOverview.signature === signature
        ? cleanDiaryText(cachedOverview.text, 46)
        : '';
    if (cachedText) {
      summary = cachedText;
    } else if (items.length === 1) {
      summary = items[0].summary;
    } else if (preview || !canSummarize || items.some(i => i.excerpt) || signal?.aborted) {
      pending ||= preview && canSummarize;
      summary = statLine(items, items.reduce((n, i) => n + i.msgCount, 0));
    } else {
      summary = await summarizeDay(day, items);
      // 只有真实模型摘要才缓存；失败时用统计兜底，避免把统计永久当成摘要。
      if (summary) {
        const currentSignature = daySignature(day);
        const stillHasSessions = (
          db
            .prepare(
              `SELECT COUNT(*) AS c FROM sessions s JOIN messages m ON m.session_id = s.id
               WHERE m.created_at >= ? AND m.created_at < ?`
            )
            .get(start, end) as { c: number }
        ).c;
        if (stillHasSessions > 0 && currentSignature === signature) {
          db.prepare(
            `INSERT INTO day_overview (day, text, signature, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(day) DO UPDATE SET text = excluded.text, signature = excluded.signature, updated_at = excluded.updated_at`
          ).run(day, summary, signature, Date.now());
        }
      } else {
        summary = statLine(items, items.reduce((n, i) => n + i.msgCount, 0));
      }
    }
  }

  const moods = db
    .prepare('SELECT pet_id, mood, created_at FROM moods WHERE created_at >= ? AND created_at < ? ORDER BY created_at ASC, rowid ASC')
    .all(start, end) as { pet_id: string | null; mood: string; created_at: number }[];

  return {
    day,
    pending,
    summary,
    items,
    moods: moods.map((m) => ({
      petId: m.pet_id,
      petName: m.pet_id ? getPet(m.pet_id)?.name ?? '' : '',
      mood: m.mood,
      at: m.created_at,
    })),
  };
}
