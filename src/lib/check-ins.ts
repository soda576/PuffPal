import { createHash } from 'node:crypto';
import { dayKey } from './app-time';
import { calendarPeriod } from './calendar-intent';
import { getDb, listPets } from './db';
import { listPrefs, memoryEnabled, rememberNote, setCheckIn } from './memory';
import { messageScope, tighterScope, validScope, type MemoryScope } from './memory-scope';
import { recallMatcher } from './recall';

type Operation = 'create'|'move'|'cancel'|'list';
export type CheckInDraft = {
  id:string; operation:Operation; day:string|null; content:string;
  partner?:{id:string;name:string}; minScope:MemoryScope;
  items:{code:string;content:string;day:string;version:string;scope:MemoryScope;ownerId:string;ownerName:string}[];
};

const moveWords=/换到|改到|改成|改期到?|推迟到?|推到|提前到?|挪到/;
const dateWords=/(?:(?:\d{4})[年./-])?(?:\d{1,2}[./-]\d{1,2}|[\d一二三四五六七八九十]{1,3}月[\d一二三四五六七八九十]{1,3})[日号]?|(?:大后|后|明|今)(?:天|晚|早|日|夜)|(?:下下|下|这|本)?个?(?:周|礼拜|星期)[一二三四五六日天末]?|(?:[一二两三四五六七八九十]|\d{1,3})天(?:以|之)?后|过几天|过两天/g;
const request=/^(?:请你?|帮我|麻烦你|你能不能|能不能|可以|记得|记住|到时(?:候)?|我们|你|到|来|再|就|[，,\s])*(?:提醒我|问问?我|安排.{0,20}回访|约一个|添加.{0,20}回访|新建.{0,20}回访|回访我|跟我聊聊|聊聊?)/;

function creation(text:string) {
  const pieces=text.split(/[，,。；;！!\n]/).map(s=>s.trim()).filter(Boolean);
  const stripDate=(s:string)=>s.replace(dateWords,'').replace(/^(?:或者|还是|或是?|、)/,'');
  const parts=pieces.filter(s=>request.test(stripDate(s)) ||
    /(?:想|打算|准备|希望)(?:找|让|跟|和).{1,12}(?:练|复盘|聊聊)/.test(s));
  if (!parts.length) return;
  const phrase=parts[0], plain=stripDate(phrase);
  const action=plain.match(/^(?:我)?(?:想|打算|准备|希望)(?:找|让|跟|和)(.{1,12}?)(?:一起|帮我|陪我)?(练|复盘|聊聊)(.*)$/);
  let partner:CheckInDraft['partner'];
  let content=plain.replace(request,'').replace(/^(?:一下|关于|回访|再聊聊?)/,'').replace(/[，,。？！?!啊吧呢呀吗\s]+$/g,'').trim();
  if (action) {
    const matches=listPets().filter(p=>p.name===action[1]);
    if (matches.length!==1 || messageScope(text)==='private') return;
    partner={id:matches[0].id,name:matches[0].name};
    // Only transfer the reviewed subject. Never copy an earlier clause into another pet's memory.
    const focus=text.match(/面试|答辩|汇报|演讲|复试|口语|比赛|路演|考试|排练/)?.[0];
    content=action[2]==='练' && focus ? focus+'练习' : action[2]+action[3];
  }
  if (!partner && !request.test(plain)) return;
  const date=(phrase.match(dateWords)||[]).length ? phrase : text;
  const when=parts.length===1 && !/(?:或者|还是|或是?|、)/.test(date) &&
    (date.match(dateWords)||[]).length===1 ? date : '';
  return {content:content.slice(0,240),partner,when};
}

// Only make a proposal for a request directed at a companion. Quoting someone,
// describing tomorrow's plans and declining reminders are ordinary conversation.
export function calendarOperation(text:string,sessionId:string):Operation|undefined {
  if (text.length>300 || /[“”「」"]|比如|假如|举个例子|什么意思|能做什么|(?:不用|不要|别|不想|无需).{0,9}(?:提醒|问我|再聊|回访)/.test(text)
      || messageScope(text)==='skip') return;
  if (/(?:取消|撤掉|删掉|移除|撤销).{0,36}(?:回访|提醒|再聊|约定)|(?:回访|提醒|约定).{0,16}取消/.test(text)) return 'cancel';
  if ((moveWords.test(text) && /回访|提醒|约好|约定|再聊/.test(text)) || /(?:改期|推迟|提前|改一下).{0,20}(?:回访|提醒|约定)/.test(text)) return 'move';
  if (moveWords.test(text) && /^(?:把)?(?:时间|日期|那件事|那就|还是|改到|改成|推到)/.test(text)) {
    const last=getDb().prepare(`SELECT calendar_action FROM messages WHERE session_id=? AND role='user'
      ORDER BY created_at DESC,rowid DESC LIMIT 1`).pluck().get(sessionId);
    if (last && calendarPeriod(text,true)) return 'move';
  }
  if (/(?:查|看看|哪些|什么|有没有|几条|几次|几件|几个).{0,20}(?:回访|提醒|约好|约定)|(?:回访|提醒|约了|约好).{0,16}(?:几号|哪天|什么时候|哪些|什么|有吗)/.test(text)) return 'list';
  if (/(?:提醒我|(?:约一个|安排|添加|新建).{0,20}回访)/.test(text) ||
      calendarPeriod(text,true) || /到时候|过几天|过两天/.test(text)) {
    if (creation(text)) return 'create';
  }
}

export function calendarDraft(sessionId:string,petId:string):CheckInDraft|undefined {
  if (!memoryEnabled(petId)) return;
  const last=getDb().prepare(`SELECT id,content,created_at,calendar_action AS operation FROM messages
    WHERE session_id=? AND role='user' ORDER BY created_at DESC,rowid DESC LIMIT 1`)
    .get(sessionId) as {id:string;content:string;created_at:number;operation:Operation|'closed'|null}|undefined;
  if (!last?.operation || last.operation==='closed') return;
  const {id,operation,content:text}=last;
  const proposal=operation==='create'?creation(text):undefined;
  const when=operation==='move' ? text.split(moveWords).at(-1)! : proposal?.when??text;
  const period=calendarPeriod(when,true,dayKey(last.created_at));
  const uncertain=operation==='move' && ((when.match(dateWords)||[]).length>1 || /或者|还是|或|、/.test(when));
  const day=!uncertain && period && period.start===period.end && period.start>=dayKey() ? period.start:null;
  const match=recallMatcher(text);
  // A hand-off can be managed from its originating conversation. Do not include the
  // other partner's unrelated appointments, or reveal these items to a chat model.
  const entries=operation==='create'?[]:getDb().prepare(`SELECT f.code,f.content,f.check_in_day AS day,f.scope,
    f.pet_id AS ownerId,p.name AS ownerName,f.updated_at||'-'||f.check_in_version AS version
    FROM prefs f JOIN pets p ON p.id=f.pet_id WHERE f.status='active' AND f.check_in_day IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM settings WHERE key='memory.enabled.'||f.pet_id AND value='off')
    AND (f.pet_id=? OR (SELECT m.session_id FROM check_in_events e LEFT JOIN messages m ON m.id=e.source
      WHERE e.code=f.code AND e.operation='create' ORDER BY e.id DESC LIMIT 1)=?)`)
    .all(petId,sessionId) as CheckInDraft['items'];
  const ranked=entries.map(p=>({p,score:match.score(p.content)})).sort((a,b)=>b.score-a.score ||
    a.p.day.localeCompare(b.p.day));
  const items=ranked.filter(({p})=>operation!=='list'|| !period ||
    (p.day>=period.start && p.day<=period.end)).map(({p})=>p);
  const partner=proposal?.partner?.id===petId?undefined:proposal?.partner;
  const scope=messageScope(text);
  if (scope==='skip' || (operation==='create' && !proposal)) return;
  return {id,operation,items,day,partner,minScope:scope,content:proposal?.content||''};
}

export function calendarReply(draft:CheckInDraft) {
  if (draft.operation==='list') return draft.items.length?'这是我们约好再聊的事。':'这段时间我们没有约好再聊的事。';
  if (draft.operation!=='create' && !draft.items.length) return '我们还没有约好的回访。';
  if (draft.operation==='cancel') return '看一下，是要取消这件事吗？';
  if (!draft.day) return '你想约在哪一天？';
  if (draft.partner) return '和'+draft.partner.name+'约在这一天，可以吗？';
  return draft.operation==='move' ? '换到这一天，合适吗？' : '到这天再聊聊，好吗？';
}

export function confirmCheckIn(body:Record<string,unknown>) {
  const {id,operation,petId,sessionId,day,scope,code,version,dismiss,partnerId}=body;
  const content=typeof body.content==='string'?body.content.trim():'';
  const invalid={status:400,error:'请检查日期、主题和可见范围'};
  const stale={status:409,error:'这份安排已变化，请重新发起回访。'};
  if (typeof id!=='string'||typeof petId!=='string'||typeof sessionId!=='string'||typeof operation!=='string') return invalid;
  const db=getDb();
  return db.transaction(()=>{
    const row=db.prepare(`SELECT m.calendar_action FROM messages m JOIN sessions s ON m.session_id=s.id
      WHERE m.id=? AND m.role='user' AND s.id=? AND s.pet_id=?`).get(id,sessionId,petId);
    if (!row) return {status:404,error:'对话不存在'};
    const fingerprint=createHash('sha256').update(JSON.stringify([operation,code,version,content,day,scope,dismiss,partnerId])).digest('hex');
    const saved=db.prepare('SELECT fingerprint,code FROM check_in_events WHERE source=?').get(id) as
      {fingerprint:string;code:string}|undefined;
    if (saved) return saved.fingerprint===fingerprint ? {status:200,code:saved.code} : stale;
    const draft=calendarDraft(sessionId,petId);
    if (!draft || draft.id!==id || draft.operation!==operation || operation==='list') return stale;
    const close=()=>db.prepare("UPDATE messages SET calendar_action='closed' WHERE id=?").run(id);
    if (dismiss===true) { close(); return {status:200}; }
    if (operation!=='cancel' && (typeof day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        day<dayKey() || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)) return invalid;
    const next=operation==='cancel'?null:day as string;
    let note;
    let owner=petId;
    if (operation==='create') {
      if (!content || content.length>240 || !validScope(scope) || tighterScope(draft.minScope,scope)!==scope) return invalid;
      if (partnerId!==draft.partner?.id) return stale;
      if (draft.partner) {
        owner=draft.partner.id;
        if (!memoryEnabled(owner)) return {status:409,error:'这位伙伴已暂停记忆，请先开启。'};
      }
      if (db.prepare('SELECT 1 FROM prefs WHERE pet_id=? AND content=?').get(owner,content))
        return {status:409,error:'这件事已经记过了，请从记忆库中安排或修改回访。'};
      note=rememberNote(owner,content,draft.partner ? undefined : id,scope,true);
      if (!note) return stale;
    } else {
      const item=draft.items.find(i=>i.code===code && i.version===version);
      if (!item || next===item.day) return stale;
      owner=item.ownerId;
      note=listPrefs(owner).find(p=>p.code===code);
      if (!note) return stale;
    }
    if (!setCheckIn(owner,note.code,note.updated_at,note.check_in_day||null,next,{id,fingerprint},note.check_in_version))
      throw new Error('回访写入失败');
    close();
    return {status:200,code:note.code};
  }).immediate();
}

export type Appointment = {messageId:string;name:string;day:string|null;state:'create'|'move'|'cancel'|'open'};

// Resolve from the live schedule so an old confirmation never links to a cancelled date.
export function appointments(sessionId:string,petId:string) {
  if (!memoryEnabled(petId)) return [];
  return getDb().prepare(`SELECT t.message_id AS messageId,p.name,f.check_in_day AS day,
    (SELECT operation FROM check_in_events WHERE code=f.code ORDER BY id DESC LIMIT 1) AS state
    FROM messages m JOIN check_in_events e ON e.source=m.id JOIN prefs f ON f.code=e.code
    JOIN pets p ON p.id=f.pet_id JOIN chat_runs r ON r.user_message_id=m.id
    JOIN reply_traces t ON t.run_id=r.id AND t.message_id IS NOT NULL
    WHERE m.session_id=? AND t.method='calendar' AND f.status='active' AND NOT EXISTS
    (SELECT 1 FROM settings WHERE key='memory.enabled.'||p.id AND value='off')`).all(sessionId) as Appointment[];
}
