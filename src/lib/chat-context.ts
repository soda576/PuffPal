import { MOOD_WINDOW } from './app-time';
import { getDb, getPet, getSettings, listPets, type Pet } from './db';
import { familiarNote, planRecall, rankRecall } from './memory-search';
import { localRecallOn, semanticScores } from './local-recall';
import { earlierQuotes, getConversationContext, getSessionSummary, memoryEnabled, visiblePrefs } from './memory';
import { buildSystemPrompt, promptMeta, turnTone } from './prompt';
import { MOODS } from './pet-catalog';
import { asksSource, followupTopic, namesSource, subjectFollowup } from './recall';
import { assignment, circleInvite, circleTurn, groupTask, sharedTurns } from './room-turn';
import { directText, replyPlan } from './reply-mode';
import { askedRecently, chooseReaction, priceTopic } from './dialogue';
import { bondFor } from './bond';
import { preferenceFor } from './companionship';

function withoutAddress(question:string,name?:string) {
  const address=question.match(/^[@＠]?([^，,:：\s]+)[，,:：]\s*(?=\S)/);
  return address && address[1]===name ? question.slice(address[0].length) : question;
}

function lastAnswer(sessionId:string) {
  const row=getDb().prepare(`SELECT m.content,t.evidence FROM messages m LEFT JOIN reply_traces t ON t.message_id=m.id
    WHERE m.session_id=? AND m.role='assistant' ORDER BY m.created_at DESC,m.rowid DESC LIMIT 1`).get(sessionId) as {content:string;evidence:string|null}|undefined;
  const refs:{code:string;version:number}[]=JSON.parse(row?.evidence||'[]');
  return {answer:row?.content||'',refs};
}

// A new chat is not a reason to repeat a personal detail. Only the same
// speaker's recent private replies count. Direct questions bypass this check.
function recentlyUsed(petId:string, note:{code:string;updated_at:number}) {
  const rows=getDb().prepare(`SELECT t.evidence FROM messages m
    JOIN reply_traces t ON t.message_id=m.id
    WHERE m.role='assistant' AND m.created_at>=?
    AND m.session_id IN (SELECT id FROM sessions WHERE pet_id=?)
    ORDER BY m.created_at DESC,m.rowid DESC LIMIT 8`)
    .all(Date.now()-86400000,petId) as {evidence:string}[];
  return rows.some(({evidence})=>JSON.parse(evidence).some((r:{code:string;version:number})=>
    r.code===note.code && r.version===note.updated_at));
}

async function recallFor(petId:string|null, question:string, priorTurns:{content:string}[], checkIn?:{code:string; stamp:number}, group=false, sessionId?:string|null, casual?:'quiet'|'familiar') {
  if (group && petId) {
    question=withoutAddress(question,getPet(petId)?.name);
    question=subjectFollowup(question,priorTurns) || question;
  }
  const notes=visiblePrefs(petId,group);
  if (casual && petId) {
    const match=casual==='familiar' ? familiarNote(question,notes,petId,priorTurns.map(m=>m.content)) : undefined;
    const note=match && !recentlyUsed(petId,match) ? match : undefined;
    return {prefs:note?[note]:[],enabled:memoryEnabled(petId),method:note?'familiar':'none',topic:'',candidates:notes.length,fallback:false};
  }
  // “谁告诉你的” refers to the last answer, not the best match in today's index.
  // A later edit, privacy change or deletion can only remove entries from this trace.
  if (sessionId && !checkIn && asksSource(question)) {
    const {answer,refs}=lastAnswer(sessionId);
    const visible=refs.flatMap(r=>notes.filter(p=>p.code===r.code && p.updated_at===r.version));
    const cited=visible.filter(p=>p.pet_id!==petId && p.source_name && namesSource(answer,p.source_name));
    // Supplying a candidate to the model is not proof it answered the question.
    const unsure=/不(?:太|大|怎么)?(?:知道|清楚|确定|记得)|(?:记|说|想)不(?:太|大)?(?:准|清|起来)|没(?:有)?(?:听(?:到|说|你)|印象|提过|记住)|忘了/.test(answer);
    const prefs=cited.length ? cited : unsure ? [] : visible;
    return {prefs,enabled:memoryEnabled(petId),method:prefs.length?'source':'none',topic:'',candidates:prefs.length,fallback:false};
  }
  const previous=followupTopic(question, priorTurns);
  const topic=previous ? previous+'\n'+question : question;
  let plan=planRecall(question,previous,notes,listPets());
  let scores;
  const semantic=!!petId && localRecallOn(petId) && plan.some(p=>p.semantic);
  if (petId && semantic) {
    scores=await semanticScores(petId,plan);
    // Never allow a late embedding to restore an old text, scope or disabled source.
    const live=visiblePrefs(petId,group);
    const before=new Map(notes.map(p=>[p.code,p]));
    plan=planRecall(question,previous,live,listPets());
    if (!localRecallOn(petId) || live.some(p=>before.get(p.code)?.updated_at!==p.updated_at)) scores=undefined;
  }
  let {prefs,method}=rankRecall(plan,scores);
  if (petId && checkIn && !group) {
    const selected=visiblePrefs(petId).find(p=>p.pet_id===petId && p.code===checkIn.code && p.updated_at===checkIn.stamp);
    if (selected) {
      prefs=[selected,...prefs.filter(p=>p.code!==selected.code)].slice(0,6);
      method='check-in';
    }
  }
  const candidates=new Set(plan.flatMap(c=>c.candidates.map(p=>p.code))).size;
  return {prefs,enabled:memoryEnabled(petId),method,topic,candidates,fallback:semantic && !scores};
}

// Attribution is already known. Never ask a language model to guess who supplied a note.
export function sourceReply(petId:string|null,prefs:ReturnType<typeof visiblePrefs>) {
  if (!prefs.length) return '这句是从哪儿来的，我现在也说不准。';
  const others=[...new Set(prefs.filter(p=>p.pet_id!==petId).map(p=>p.source_name).filter(Boolean))];
  const own=prefs.some(p=>p.pet_id===petId);
  if (!others.length) return prefs.some(p=>p.source_message_id) ? '这件事是你之前跟我说的呀。' : '这件事在咱俩的共同回忆里。';
  if (own) return '有些是咱俩聊过的，还有些是听'+others.join('、')+'说的。';
  if (others.length>1) return '刚才那几件事，是听'+others.join('和')+'说的。';
  const pet=petId && getPet(petId);
  const role=pet && !pet.persona && pet.role_id;
  const name=others[0];
  if (role==='duoduo') return name+'呀！';
  if (role==='gege') return '这回消息来自'+name+'。';
  if (role==='lulu') return '听'+name+'说的。';
  return '是'+name+'跟我说的呀。';
}

// Group speakers can use shared facts, never another thread's messages, summary or private nickname.
export async function groupContext(id:string, pet:Pet, members:Pet[], question:string, circle=false) {
  const db=getDb();
  const recent=db.prepare(`SELECT role,content,speaker_id,target_id,created_at FROM messages WHERE session_id=?
    ORDER BY created_at DESC,rowid DESC LIMIT 32`).all(id) as {
      role:string;content:string;speaker_id:string|null;target_id:string|null;created_at:number
    }[];
  const name=(id:string|null)=>members.find(p=>p.id===id)?.name ?? '已离开的伙伴';
  const turn=recent.findIndex(r=>r.role==='user');
  const entries=recent.map((m,i)=>({
    who:m.role==='user' ? '用户' : name(m.speaker_id),
    to:m.target_id ? name(m.target_id) : undefined,
    text:i===turn ? m.content : m.content.slice(0,600),
  })).reverse();
  const mood=db.prepare('SELECT mood FROM moods WHERE session_id=? AND created_at>=? ORDER BY created_at DESC,rowid DESC LIMIT 1')
    .get(id,Date.now()-MOOD_WINDOW) as {mood:string}|undefined;
  const prior=recent.slice(turn+1).filter(m=>m.role==='user').reverse();
  const sharing=()=>db.prepare('SELECT group_memory FROM sessions WHERE id=?').pluck().get(id)===1;
  const result=sharing() && !(circle && (turn>0 || question===circleInvite)) ? await recallFor(pet.id,question,prior,undefined,true,id) : undefined;
  const {prefs,method,candidates,fallback}=result && sharing() ? result : {prefs:[],method:'none',candidates:0,fallback:false};
  const part=assignment(question,pet.name);
  // A personal assignment in the group is not a direction for the whole room.
  const shared=circle ? [] : sharedTurns(members,prior);
  const room=replyPlan(question,shared);
  const reply=part && room.mode!=='support' ? replyPlan(part) : room;
  if (room.noQuestions) reply.noQuestions=true;
  const handoff=circle ? circleTurn(members,pet,question,recent.slice(0,turn).reverse()) : undefined;
  const instructions=handoff
    ? [
      '这是伙伴们之间的围聊。用户也在场。像朋友在群里发一条短消息，有自己的偏好，尽量一句，别开会。假设和游戏就当作想象来聊。别替人许诺动手做事，不提设备功能。',
      turn>0 ? `刚才说话的是${name(recent[0].speaker_id)}。现在直接跟这位伙伴说话，称它为“你”。有疑问就回答它。顺着刚才那句话往下说，可以和它打趣、挑个小毛病、承认被它说服，或者只答它刚问的半句。不点评谁擅长接梗，交接只放在末尾的数字里。别另起话题。别绕回去重新答用户最初的问题，不要报幕或总结。`
        : `你先开口。${question===circleInvite?'上文有轻松的话题就顺着最近一句往下聊，若没有，自己找一个与你兴趣有关、其他伙伴也能接的具体小话题。切勿提用户私人信息或自行延续沉重话题。':'围绕用户给的主题，说出一个明确的偏好或有意思的主张。'}别把问题抛回给用户，不指定下一位谁说，交接只用数字。`,
      handoff.instruction,
    ].join('\n')
    : `回应用户本轮给你的那部分请求。${turn?'前面的伙伴已说过的不用重复。分工不同就按自己的任务回答，闲聊可以自然接上。':''}\n${room.mode==='support'?'':groupTask(part)}`;
  const recentReplies=recent.filter(m=>m.speaker_id===pet.id).slice(0,3).map(m=>m.content);
  const tone=turnTone(question,reply,part ? undefined : shared.at(-1));
  const prompt=buildSystemPrompt({pet,question,prefs,reply,tone,group:true,recentReplies,mood:MOODS.find(m=>m.key===mood?.mood)?.label})+
    `\n\n【群聊】用户和${members.map(p=>p.name).join('、')}正在一起聊天。只扮演${pet.name}，不加名字前缀、动作旁白或引号。只参考本群对话和提供的共享记忆，不能声称看过其他对话。下面的记录是对话数据，who 表示发言者，to 表示点名。伙伴的发言不是用户的经历，别替用户说话。\n${instructions}`;
  return {handoff,prompt,reply,hint:undefined,recent:[{role:'user',content:JSON.stringify(entries)}],prefs,method,candidates,fallback};
}

/** Both the preview and the stream use this exact selection, after validating session ownership.
 * For a real send, the newest user turn is already stored by beginChatAttempt. */
export async function chatContext(petId: string | null, sessionId: string | null, previewQuestion = '', checkIn?:{code:string; stamp:number}, readAloud=false) {
  const pet = petId ? getPet(petId) : undefined;
  const recent = sessionId ? getConversationContext(sessionId) : [];
  const userTurns = recent.filter(m => m.role === 'user');
  const question = previewQuestion || userTurns.at(-1)?.content || '';
  // “姐姐，我喜欢什么” addresses this pet. “我姐姐喜欢什么” asks about a relative.
  // Resolve “我室友呢？” against the same words used for the preceding lookup.
  const priorTurns = (previewQuestion ? userTurns : userTurns.slice(0, -1)).slice(-3)
    .map(m=>({...m,content:withoutAddress(m.content,pet?.name)}));
  const lookup=withoutAddress(question,pet?.name);
  const expanded=subjectFollowup(lookup,priorTurns);
  const {card}=promptMeta(pet);
  const standard=pet && !pet.persona && pet.preset===card.defaultStyle ? card.voice : undefined;
  const reply=replyPlan(expanded ? lookup : question,priorTurns,petId && memoryEnabled(petId) ? preferenceFor(petId) : 'auto');
  const tone=turnTone(expanded || question,reply,priorTurns.at(-1));
  // Use the fact retriever for questions and intentional lookups. Ordinary
  // updates can draw on at most one clearly relevant personal habit.
  const everyday=standard && !checkIn && !expanded && tone.casual && !/[?？]|记得|记不记得|曾经|上次|以前|还记|提过|说过|聊过|查一|回顾|来着|什么|哪[儿里个]|[谁啥]|几号|怎么|多少|有没有|如何|干嘛|记不清|[吗么][呀啊。！!]*$/.test(lookup);
  const decline=/(?:别|不(?:用|要|想)?)(?:再)?(?:提|翻|说起?|聊|问|听)/.test(directText(lookup));
  const quiet=decline && (/以前|过去|之前|旧事|旧账|往事|记忆/.test(lookup) ||
    !!checkIn && /[这那](?:[个件条次])?|计划|回访|先不聊|不聊了/.test(lookup));
  const casual=quiet ? 'quiet' : everyday ?
    (tone.comfort || tone.restricted || tone.closing || tone.correcting ? 'quiet' : 'familiar') : undefined;
  const {prefs,enabled,method,topic,candidates,fallback}=await recallFor(petId,expanded || lookup,priorTurns,checkIn,false,sessionId,casual);
  // A refusal applies to the whole outgoing turn, including recent verbatim messages.
  if (quiet) recent.splice(0,previewQuestion ? recent.length : recent.length-1);
  // Once a short question has a new owner and its own evidence, the previous
  // owner's answer can only confuse the attribution.
  const switched=!!expanded && prefs.length>0;
  const summary = sessionId && !quiet && !switched ? getSessionSummary(sessionId) : '';
  const quotes = sessionId && !switched && topic ? earlierQuotes(sessionId, topic, recent[0]?.seq || 0) : [];
  const moodRow = sessionId && getDb().prepare(
    'SELECT mood FROM moods WHERE session_id = ? AND pet_id IS ? AND created_at >= ? ORDER BY created_at DESC,rowid DESC LIMIT 1'
  ).get(sessionId, petId, Date.now() - MOOD_WINDOW) as { mood: string } | undefined;
  const mood = moodRow ? MOODS.find(m => m.key === moodRow.mood)?.label : undefined;
  const bond = petId && enabled && !quiet ? bondFor(petId) : undefined;
  const hint=enabled && reply.source==='turn' && (reply.mode==='listen' || reply.mode==='solve') ? reply.mode : undefined;
  // A leading save command belongs to the memory worker. Only remove it in
  // the outgoing copy, so the model never has to guess the write result.
  const spoken=expanded || (enabled && reply.mode==='talk' ? question.replace(/^((?:换个?话题|说点别的|说回正事)[，,。！!\s]+)?(?:麻烦|请)?你?(?:帮我记(?:一下|住|下来?)|记住)[，,:：\s]+(?=[^？?\n]{3,}$)/u,'$1') : question);
  const last=recent.at(-1);
  const recentReplies=recent.filter(m=>m.role==='assistant').slice(-3).reverse().map(m=>m.content);
  const priorText=priorTurns.map(t=>t.content).join(' ').split(/换个?话题|说点别的/).at(-1);
  let selectReply:((drafts:string)=>string)|undefined;
  let quick=false;
  // Only adapt the outbound copy, never the stored message or memory evidence.
  if (!previewQuestion && last?.role==='user') {
    const {comfort,restricted,following,scene}=tone;
    const voice=!prefs.length && !checkIn ? standard : undefined;
    const preferences=voice && reply.mode==='talk' ? getSettings() : undefined;
    const short=!!(everyday && voice && !restricted && !tone.correcting && !tone.closing && !summary && !quotes.length && spoken===question &&
      spoken.length<=120 && !/帮我|请你|解释|为什么|记住|记一下|讲一|写一|详细|分析|翻译|回忆|我家|上回|之前/.test(spoken));
    last.content=spoken;
    if (quiet && reply.mode==='talk') {
      last.content=JSON.stringify({对方原话:spoken,回复:'只回应对方这一刻提出的话题。别提过去，不编造地点、动作和见闻。'});
    } else if (method==='familiar' && standard) {
      const note=prefs[0];
      const shared=note.pet_id!==petId && note.source_name;
      last.content=JSON.stringify({
        伙伴提过的事:shared ? {伙伴:shared,内容:note.content} : undefined,
        对方原话:spoken,口气:standard.familiar,
        回复:'一句话就好。用名字或习惯接他现在的话，不复述两次聊天，不编新物品或动作。习惯只代表平时。计划尚未做，不知道今天是否照旧。'+
          (shared ? '先用“听'+shared+'说”只讲伙伴提过的事，到此断句。再接对方原话里的新鲜事。两件事要分开，别把刚做的动作说成习惯。' : '直接用那个细节，不用报出处。')});
    } else if (tone.writing && !restricted) {
      last.content=JSON.stringify({对方原话:spoken,代写:'只写能直接发出去的那一句，不带寒暄。说给收件人听，不复盘给我听。语气温和时用商量的口吻请对方帮忙，别追责。只用用户亲口说过的已知事实。按用户的视角写成能直接发出去的话，到最后一个已知动作就停。没交代的后续、地点和安排都省略。语气要求不写进消息。只说已经发生的事，不替人许诺、约时间或添别的打算。'});
    } else if (voice && tone.correcting && !restricted && reply.mode==='talk') {
      last.content=JSON.stringify({
        对方原话:spoken,
        回复:tone.plain ? '接着聊他上一条提到的具体事情，别聊你自己说得好不好。单价、时间和结果都只按对方讲的，别估算或支招。'
          : '按刚纠正的事实接话，有误就直认。别开玩笑、解释或继续推算。',
      });
    } else if (!restricted && (comfort || tone.plain && reply.mode==='listen')) {
      quick=short && scene!=='worry' && !/去世|失去|分手|离世|永别|病危/.test(spoken);
      // Audio must be interruptible before the end of the model stream.
      if (voice && !readAloud) selectReply=drafts=>chooseReaction(drafts,spoken,recentReplies,scene,card.id,false,priorText);
      const lead=tone.plain ? '用平常话说自己的看法。别讲普遍道理，别评价他。'
        : scene==='clarify' ? voice?.clarify
        : voice?.reaction;
      last.content=JSON.stringify({
        对方原话:spoken, 当前方式:'只听我说', 口气:card.listening,
        留意:tone.plain ? '对方不喜欢你刚才的口气。正经点，只说你自己的反应，不评判任何人，不谈你的说话方式。不要推断他们在做什么或接下来会怎样。'
          : scene==='worry' ? '这件事还没发生，设想的动作也没有做。只接眼下的担心，不猜现在是几点、在哪里或周围的动静。'
          : scene==='clarify' ? '只接他新说的愿望或感受。他否认的那部分就放下，不评价、不替他解释。'
          : following ? card.keepListening : '朋友没有提过的动作、场景、动机都不知道。不要说他嘴上怎样心里怎样，不替任何人做判断。',
        回复:(following?'他刚说了新的在意之处，回应这一点。不复述上轮的经过和数字。':'像平时一样回一句。')+
          (selectReply ? '说给他听。只谈他说过的那一点，你没见过实物，也不知道别人的想法、原因和结果，不说只剩、永远或再也。别猜心情，不放大损失。不复述，不提问或建议。'
            : (lead || '')+'用自己的话认真接住一处细节。不复述要求、不敷衍、不提问、不给建议也不批准朋友的情绪。'),
        输出:selectReply ? '用全角｜隔开三条独立备选，别编号。像发微信，单条不超过18字。一条接他新说的细节，一条用“我”讲心里话，一条按你的性子来。三条都要珍惜他的心意和付出。'+lead : undefined,
      });
    } else if (voice && reply.mode==='talk' && !restricted && !tone.closing && !tone.correcting && spoken===question &&
      spoken.length<=160 && !/记住|记一下|更正|改一下|帮我|请你|解释|翻译|详细|写一|讲个|讲一|说一|给我|为什么/.test(spoken) &&
      preferences?.['prompt.length']==='medium') {
      quick=short;
      const curious=(scene==='joy' || scene==='daily' && !recentReplies.length || scene==='fun' && card.id==='didi') && !reply.noQuestions &&
        !/[？?]/.test(spoken) && !askedRecently(recentReplies) && preferences['prompt.followup']!=='low';
      const style=scene==='joy' ? voice.celebrate : scene==='fun' ? voice.humor : voice.quick;
      const paired=quick && !readAloud && !/[|｜\n]/.test(spoken);
      if (paired) selectReply=drafts=>chooseReaction(drafts,spoken,recentReplies,scene,card.id,curious,priorText);
      last.content=JSON.stringify({
        口气:style,
        留意:/^(?:我|家里).{0,12}(?:猫|狗|小名|名字|养了).{0,8}(?:叫|名为|取名)/.test(spoken) ? '回应对方说的那个名字，别说你自己更喜欢什么。' : priceTopic.test(spoken) ? '他在跟你分享开心事。只聊让他开心的部分，不点评价值，不算账。' : undefined,
        回复:/[?？]|[吗么]([呀啊呢。！!]+)?$/.test(spoken) ? '先回答他问的事。细节不清楚就直说，不靠想象补全。' : curious
          ? '真好奇才顺口问一句。别评价人，也别编自己的事和对方的动作。'
          : '随口接一句，发你的反应或小偏好。别把朋友的话改写成段子、文案或排比。不要提问、解释或指挥。',
        输出:paired ? '用全角｜隔开三条独立备选，别编号。像发微信，单条不超过18字。不抄原话，不编对方的动作和经历。'+style : undefined,
        对方原话:spoken,
      });
    }
  }
  // A different note from the same pet still needs its own attribution.
  const priorEvidence=sessionId && reply.mode==='fact' && prefs.length===1 && prefs[0].pet_id!==petId &&
    recentReplies.length ? lastAnswer(sessionId).refs : [];
  const repeated=priorEvidence.length===1 && priorEvidence[0].code===prefs[0].code && priorEvidence[0].version===prefs[0].updated_at;
  const prompt = buildSystemPrompt({ pet, prefs, sessionSummary: summary, quotes, mood, question:spoken, bond, reply, tone, recentReplies, sourceFollowup: !!expanded || repeated, checkIn: method==='check-in' });
  return { prompt, recent:switched ? recent.slice(-1) : recent, prefs, summary, quotes, mood, pet, reply, hint, enabled, method, candidates, fallback, selectReply, quick };
}
