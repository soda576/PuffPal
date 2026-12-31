import { getDb, getSettings, setSettings } from './db';
import { messageScope } from './memory-scope';
import { directText, preferences, type Preference } from './reply-mode';
import { bondFor, type Bond } from './bond';
import { dayKey, dayLabel, MOOD_WINDOW } from './app-time';

export function preferenceFor(petId:string):Preference {
  const saved=getSettings()['care.preference.'+petId];
  return saved==='listen' || saved==='solve' ? saved : 'auto';
}

// Keep the latest explicit choice for each Beijing day. A changed choice breaks the pattern.
function suggestionFor(petId:string) {
  const rows=getDb().prepare(`WITH days AS (
    SELECT m.id,m.session_id AS sessionId,m.created_at AS ts,m.care_hint AS preference,
      ROW_NUMBER() OVER (PARTITION BY (m.created_at+28800000)/86400000
        ORDER BY m.created_at DESC,m.rowid DESC) AS latest
    FROM messages m JOIN sessions s ON s.id=m.session_id
    WHERE s.pet_id=? AND m.care_hint IS NOT NULL AND m.created_at>=?
  ) SELECT * FROM days WHERE latest=1 ORDER BY ts DESC LIMIT 2`)
    .all(petId,Date.now()-30*86400000) as {id:string;sessionId:string;ts:number;preference:'listen'|'solve'}[];
  if (rows.length<2 || rows[0].preference!==rows[1].preference) return;
  return {preference:rows[0].preference,token:rows.map(r=>r.id).join('.'),
    sources:rows.map(({id,sessionId,ts})=>({id,sessionId,ts}))};
}

// A plan is not proof of attendance. Only use an explicit, low-stakes
// plan from this partner's last user turn. Later messages can supersede it.
function recentPlan(petId:string, now:number, through:number) {
  const start=Date.parse(dayKey(now)+'T00:00:00+08:00');
  const row=getDb().prepare(`SELECT p.code,p.updated_at AS stamp,p.due_at AS due,m.content,p.evidence
    FROM prefs p JOIN messages m ON m.id=p.source_message_id AND m.role='user'
    JOIN sessions s ON s.id=m.session_id AND s.pet_id=p.pet_id
    WHERE p.pet_id=? AND p.kind='event' AND p.status='active' AND p.scope='shared'
    AND p.confidence>=0.85 AND p.manual=0 AND p.pending_content IS NULL AND p.check_in_day IS NULL
    AND p.due_at BETWEEN ? AND ? AND m.created_at<p.due_at
    AND NOT EXISTS (SELECT 1 FROM check_in_events e WHERE e.code=p.code)
    AND NOT EXISTS (SELECT 1 FROM messages later WHERE later.role='user'
      AND later.session_id IN (SELECT id FROM sessions WHERE pet_id=p.pet_id)
      AND (later.created_at,later.rowid)>(m.created_at,m.rowid))
    ORDER BY p.due_at DESC LIMIT 1`)
    .get(petId,Math.max(start-3*86400000,through+1),start-1) as
      {code:string;stamp:number;due:number;content:string;evidence:string|null}|undefined;
  if (!row?.evidence || messageScope(row.content)!=='shared' || !directText(row.content).includes(row.evidence)) return;
  const text=row.evidence;
  if (!/我(?!的|朋友|同学|室友|同事|爸|妈|哥|姐|弟|妹|对象|家人)/.test(text) ||
      !/看展|展览|摄影展|画展|音乐节|演出|排练|看电影|聚餐|爬山|郊游|露营|社团|骑行|跑步|球赛|打球|游泳|羽毛球|旅行|出游/.test(text) ||
      /(?:不|别|没).{0,8}(?:问|聊|提|去|参加|打扰|提醒)|取消|改期|如果|可能|也许|生病|医院|复查|手术|难受|失眠|分手|去世|不想活/.test(row.content)) return;
  return {code:row.code,stamp:row.stamp,when:dayLabel(row.due)};
}

function wantsSpace(petId:string,now:number) {
  const recent=getDb().prepare(`SELECT content FROM messages WHERE role='user' AND created_at>=?
    AND session_id IN (SELECT id FROM sessions WHERE pet_id=?) ORDER BY created_at DESC,rowid DESC LIMIT 8`)
    .all(now-3*86400000,petId) as {content:string}[];
  for (const {content} of recent) {
    const text=directText(content);
    if (/(?<!不)(?:可以|欢迎|继续)(?:再)?主动来?(?:找我|问我|问候|打招呼)/.test(text)) return false;
    if (/(?:别|不要|不用|不必|不可以)再?(?:(?:主动)?来?打扰我(?!的|同学|室友|朋友|家人|同事|们)|主动来?(?:找我|问我|问候|打招呼))/.test(text) ||
        /(?:这几天|最近|明天).{0,4}想(?:一个人)?(?:静一静|安静一[下会]|自己待)/.test(text)) return true;
  }
  return false;
}

// Give a bookmark a second life only after a deliberate save. The invitation contains no excerpt.
function visitFor(petId:string,bond:Bond,preference:Preference) {
  const now=Date.now(), day=dayKey(now), hour=(new Date(now).getUTCHours()+8)%24;
  const period=hour<12?'上午':hour<18?'下午':'晚上';
  const db=getDb();
  const s=getSettings();
  const through=Number(s['care.bookmarksThrough.'+petId] || 0);
  const week=dayKey(now-7*86400000);
  // A missing date (e.g. February 31) cannot match any source. Never roll it into March.
  const month=dayKey(Date.parse(day.slice(0,7)+'-01')-86400000).slice(0,7)+day.slice(7);
  const note=db.prepare(`SELECT p.code,p.updated_at AS stamp,
      date(m.created_at/1000,'unixepoch','+8 hours') AS origin FROM prefs p
    JOIN messages m ON m.id=p.source_message_id AND m.role='user' JOIN sessions s ON s.id=m.session_id
    WHERE s.pet_id=? AND p.pet_id=s.pet_id AND p.status='active' AND p.scope='shared' AND p.manual=1
    AND p.pending_content IS NULL AND p.check_in_day IS NULL AND (origin>=? OR origin=?) AND p.updated_at>?
    AND NOT EXISTS (SELECT 1 FROM check_in_events e WHERE e.code=p.code)
    ORDER BY origin=? DESC,origin=? DESC,m.created_at DESC,m.rowid DESC LIMIT 1`)
    .get(petId,week,month,dayKey(through)===day ? 0 : through,month,week) as {code:string;stamp:number;origin:string}|undefined;
  const bookmark=note && {code:note.code,stamp:note.stamp,when:note.origin===month?'上个月的今天':note.origin===week?'一周前':dayLabel(Date.parse(note.origin))};
  const kind=preference==='listen' ? 'listen' : preference==='solve' ? 'help'
    : bond.last && now-bond.last>=7*86400000 ? 'back' : bond.usual===period ? 'usual' : 'hello';
  const greetings=s['care.greetings.'+petId]==='on';
  const plansThrough=Number(s['care.plansThrough.'+petId] || 0);
  const plan=greetings && preference==='auto' && !bookmark
    ? recentPlan(petId,now,dayKey(plansThrough)===day ? 0 : plansThrough) : undefined;
  const preview={day,kind,period,plan:!!plan,...(preference==='auto' ? bookmark || plan : undefined)};
  const eligible=!!(greetings && bond.last && dayKey(bond.last)<day && hour>=8 && hour<22 && !wantsSpace(petId,now) &&
    !db.prepare('SELECT 1 FROM messages WHERE role=\'user\' AND created_at>=? LIMIT 1').get(Date.parse(day+'T00:00:00+08:00')) &&
    !db.prepare('SELECT 1 FROM chat_locks WHERE expires_at>? LIMIT 1').get(now) &&
    !db.prepare(`SELECT 1 FROM prefs WHERE pet_id=? AND status='active' AND check_in_day<=? LIMIT 1`).get(petId,day) &&
    !db.prepare(`SELECT 1 FROM moods WHERE created_at>=? AND mood IN ('sad','anxious','angry','tired') LIMIT 1`).get(now-MOOD_WINDOW));
  return {greetings,preview,eligible,ready:eligible && s['care.seen']!==day};
}

export function careFor(petId:string,bond=bondFor(petId)) {
  const preference=preferenceFor(petId);
  return {preference,suggestion:preference==='auto'?suggestionFor(petId):undefined,...visitFor(petId,bond,preference)};
}
export type Care=ReturnType<typeof careFor>;

export function changeCare(petId:string,body:Record<string,unknown>) {
  const {action,value}=body;
  if (action==='greetings' && typeof value==='boolean') {
    setSettings({['care.greetings.'+petId]:value?'on':'off'});
    return Response.json({ok:true});
  }
  if (action==='claim' || action==='open') {
    if (typeof body.sessionId!=='string' || !getDb().prepare('SELECT 1 FROM sessions WHERE pet_id=? AND id=?').get(petId,body.sessionId))
      return Response.json({error:'请选择这位伙伴的私聊。'},{status:404});
    const {ready,eligible,preview}=careFor(petId);
    // Consent, dates and source versions may change while the invitation is on screen.
    if (action==='open') {
      return Response.json({ok:!!(eligible && !ready && preview.code && preview.day===body.day &&
        preview.code===body.code && preview.stamp===body.stamp && preview.plan===body.plan)});
    }
    if (!ready || preview.day!==body.day) return Response.json({});
    const cursor=(preview.plan?'care.plansThrough.':'care.bookmarksThrough.')+petId;
    setSettings({'care.seen':preview.day,...(preview.code ? {[cursor]:String(Date.now())} : {})});
    return Response.json({invitation:preview});
  }
  let preference:Preference;
  if (action==='preference' && typeof value==='string' && Object.hasOwn(preferences,value)) {
    preference=value as Preference;
  } else if (action==='accept' || action==='dismiss') {
    const {suggestion}=careFor(petId);
    if (!suggestion || suggestion.token!==body.token)
      return Response.json({error:'建议已更新，请重新查看。'},{status:409});
    preference=action==='accept' ? suggestion.preference : 'auto';
  } else return Response.json({error:'请选择相处方式。'},{status:400});

  setSettings({['care.preference.'+petId]:preference});
  getDb().prepare(`UPDATE messages SET care_hint=NULL WHERE care_hint IS NOT NULL
    AND session_id IN (SELECT id FROM sessions WHERE pet_id=?)`).run(petId);
  return Response.json({ok:true});
}
