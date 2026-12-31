import type { Pet } from './db';
import { roleCard } from './roles';
import { directText, endsTopic, needsComfort, replyPlan } from './reply-mode';

export type ReplyMode = 'chat' | 'auto' | 'all';
export const circleLimit=6;
export const circleInvite='你们聊，我听着';
type Partner = Pick<Pet,'id'|'name'|'role_id'>;

// An explicit selection always wins. No extra model call, and no use of private profiles or history.
const interests:[RegExp,string[],string][]=[
  [/(?:别|不用|不要|不想|不需要).{0,8}建议|别追问|听我说|只想说|倾诉|吐槽|就听|安慰|有点累|难受|抱抱|不开心|陪着我/,['jiejie','lulu','diandian','anan','wanwan','taitai'],'倾听'],
  [/比较|权衡|选哪个|分析|利弊|怎么选|纠结/,['jingjing','taitai','gege','juanjuan'],'分析'],
  [/计划|安排|步骤|清单|怎么做|拆解|行动|第一步|建议|办法|支招/,['juanjuan','jingjing','anan','gege'],'行动'],
  [/庆祝|加油|鼓励|夸夸|做到了|好消息/,['yangyang','duoduo','anan','diandian'],'鼓劲'],
  [/玩笑|笑话|逗我|开心|好玩|趣事|接梗/,['duoduo','gege','didi'],'轻松聊'],
  [/灵感|好奇|想象|脑洞|发现/,['didi','wanwan','duoduo'],'好奇'],
  [/想念|回忆|怀念|遗憾|舍不得/,['wanwan','diandian','jiejie'],'回忆'],
];

function addressed<T extends Partner>(members:T[],text:string) {
  const order=members.filter(p=>p.name).sort((a,b)=>b.name.length-a.name.length);
  const speakers:T[]=[],excluded=new Set<T>();
  // Parse adjacent names as a unit so “朵朵和姐姐，你们说呢” calls both, but
  // “昨天朵朵和姐姐一起去书店了” doesn't address either of them.
  for (let i=0;i<text.length;i++) {
    const first=order.find(p=>text.startsWith(p.name,i));
    if (!first) continue;
    const before=text.slice(Math.max(0,i-5),i);
    const denied=/(?:别|不要|不用|不想|不必)(?:再|先)?(?:让|请|问|听)[@＠]?$/.test(before);
    const called=denied || /[@＠]$|(?:请|想让|先让|再让|然后让|只让|只有|就让|只问|想听|换成|轮到)$/.test(before);
    if (!called && before && !/[，、,。！!？?\s]$/.test(before)) continue;
    const names=[first];
    let end=i+first.name.length;
    while(end<text.length) {
      const join=text.slice(end).match(/^\s*(?:和|与|跟|还有|以及|、)\s*[@＠]?/)?.[0];
      if (!join) break;
      const next=order.find(p=>text.startsWith(p.name,end+join.length));
      if (!next) break;
      names.push(next);
      end+=join.length+next.name.length;
    }
    const silent=/^[，,\s]*(?:你们?|大家)?(?:都|先|这次|暂时|请|就)*(?:别|不要|不用|不必|无需)(?:再|来|一起)?(?:回|说话|发言|出声|接话|开口|说了)/.test(text.slice(end));
    if (denied || silent) names.forEach(p=>excluded.add(p));
    else if (called || /^(?:$|[，、,。！!？?\s]|你|呢|来|帮我|说说|回答|怎么看|先说|先听|听我|安慰我|各说|都说|分别|两位)/.test(text.slice(end))) {
      for (const p of names) if (!speakers.includes(p)) speakers.push(p);
    }
    i=end-1;
  }
  return {called:speakers.filter(p=>!excluded.has(p)),eligible:members.filter(p=>!excluded.has(p))};
}

type Turn={content:string;created_at?:number;target_id?:string|null};
export function sharedTurns(members:Partner[],prior:Turn[]) {
  return prior.slice(-3).filter(m=>!m.target_id && !members.some(p=>assignment(m.content,p.name)))
    .map(m=>({content:m.content,created_at:m.created_at??Date.now()}));
}

// Only the opener is known before anyone has spoken.
function circle<T extends Partner>(participants:T[]) {
  return {speakers:participants.slice(0,1),reason:'围聊'};
}

const inviteCircle=/(?:你们|大家|你俩|他俩|它们|咱们).{0,8}(?:聊|讨论|辩论|辩一辩|说说话|商量|接龙|接话|开个头|帮我想|帮忙想|来想|出出主意|怎么看|觉得)|(?:自己|互相|相互|自由|接着|一起)(?:先|再)?(?:聊|讨论|接话|商量|辩论)|我(?:就|想|先)?听你们/;

// Use the room's stable numbering even when some members may not speak.
// The reply and its private handoff come from the same model call.
export function circleTurn(members:Pet[], speaker:Pet, question:string, past:{speaker_id:string|null;content:string}[]) {
  const text=directText(question);
  const {called,eligible}=addressed(members,text);
  const options=(called.length>=2?called:eligible).filter(p=>p.id!==speaker.id);
  const requested=text.match(/(?:最多|至多|一共|只聊|聊个?|就说|只说|接)([两二三四五六1-6一])句/)?.[1];
  const limit=requested ? Number(requested)||' 一二三四五六'.indexOf(requested.replace('两','二')) : circleLimit;
  const last=past.length+1>=limit || !options.length;
  const restart=!past.length && inviteCircle.test(text);
  const mayPass=past.length>0;
  const spoken=[...past.map(r=>r.speaker_id).filter((s):s is string=>!!s),speaker.id];
  const choices=options.map(p=>{
    const card=roleCard(p.role_id);
    return `${members.indexOf(p)+1}=${p.name}（${card.trait}，${spoken.includes(p.id)?'已发言':'未发言'}，喜欢${card.interests}）`;
  }).join('、');
  const instruction=[
    '消息后必须加全角竖线和一个数字，格式为 正文｜数字。数字只表示下一步，不对外显示。不要输出名字前缀、理由或其他格式。',
    last ? '这一句收尾，不提问，末尾用｜0。'
      : `${choices}。${restart?'对方邀请大家互动，先给一位伙伴留个能接的话头。':'0=说到这儿。有了答案、包袱落地或只剩附和就选0，正文也别再点人。'}有争议、还差一步、有人能补个不同角度或这梗能接下去时，选那位最想接的伙伴。反驳对方时让它有机会接回来。别重复立场，也不必轮遍所有人。别为了接话硬提问。`,
    !last && past.length && options.some(p=>!spoken.includes(p.id))
      ? '还有伙伴没说话。若前两种主意有分歧、缺人试试或梗还接得上，优先把话递给能带来新角度且未发言的伙伴。别替它答，也不用念它的性格。'
      : '',
    mayPass ? '先判断自己要不要接。话题已说透、接下来只会重复或附和，直接只发｜0，保持安静。对方在等你回答或有新话时才说。' : '你是第一位，必须有正文，不能只发数字或竖线。',
  ].join('\n');
  function next(reply:string,mark?:string) {
    if(last || (mark==='0' && !restart) || past.some(m=>m.content===reply) || /(?:就这么定了|先聊到这|到此为止|晚安)[呀吧啦啊。！!~～]*$/.test(reply)) return;
    const to=addressed(options,directText(reply)).called[0];
    const tagged=mark && /^[1-9]$/.test(mark) ? members[Number(mark)-1] : undefined;
    if(to && options.filter(p=>p.name===to.name).length===1) return to;
    if(tagged && options.includes(tagged)) return tagged;
    if(restart || (mark===undefined && !past.length && /[?？]$/.test(reply)))
      return options.find(p=>members.indexOf(p)>members.indexOf(speaker)) || options[0];
  }
  return {instruction,next,mayPass,spoken};
}

export function planTurn<T extends Partner>(members:T[], input:string, mode:ReplyMode, target?:string, last?:string, prior:Turn[]=[]) {
  if (target) return {speakers:members.filter(p=>p.id===target),reason:'点名'};
  if (mode==='all' || !members.length) return {speakers:members,reason:'全员'};
  const text=directText(input);
  const {called,eligible}=addressed(members,text);
  if (!eligible.length || called.some(p=>members.some(m=>m!==p && m.name===p.name)))
    return {speakers:[],reason:'请点选一位伙伴再发送'};
  members=eligible;
  const invite=inviteCircle.test(text);
  const hush=endsTopic(text) || needsComfort(text) || /今天先到这|先聊到这|到这就好|先别说|就这样吧|(?:别|不要|不用|不想|先停|不许|不必|不要再).{0,6}(?:聊|商量|讨论|接话|起哄)|想安静|别吵|停一下|够了|想静静|不舒服|难过|不开心|睡不着|难受|害怕|有点累|心情不好|很绝望|陪我待|不想说话/.test(text);
  const request=replyPlan(text,sharedTurns(members,prior)).mode;
  const safe=!(hush || request==='fact' || request==='support' || request==='listen' && (!invite || replyPlan(text).mode==='listen'));
  if (called.length) return invite && safe && called.length>=2 ? circle(called) : {speakers:called,reason:'点名'};
  const justOne=/只(?:要|请|需|想听)?一(?:个|位)|一个人(?:讲|说|来|回答|回我)|一个就|一位就|不要一起|别都|不用都|不需要都|就一位|只要一/.test(text);
  if (!justOne && invite && safe && members.length>1 && !/每个人|各自|各说|分别/.test(text)) {
    const start=(members.findIndex(p=>p.id===last)+1)%members.length;
    return circle(members.slice(start).concat(members.slice(0,start)));
  }
  if (!justOne && /每个[人伙伴]|每一?位|各说一句|各自|轮流|所有人|全员|其他人都|大家.{0,4}(都|一起|说说|回答|轮流|的意见|的看法)|你们.{0,3}(?:都|一起|分别|各说)/.test(text))
    return {speakers:members,reason:'全员'};
  const pair=!justOne && /两(?:种|个|位|人|份|条).{0,5}(?:想法|意见|建议|说|答|回应|来|观点|角度|聊聊)|不同的?(?:角度|观点|看法)|一位.+一位/.test(text);
  const focus=request==='listen' || request==='support' ? interests[0]
    : request==='solve' ? (interests[1][0].test(text) ? interests[1] : interests[2])
    : interests.find(([re])=>re.test(text));
  const follow=/^(?:再|继续|接着|然后|还有|那接下来|后来|那你|你呢|所以呢|为什么|是吗|怎么说)/.test(text);
  const same=members.findIndex(p=>p.id===last);
  const start=same<0?0:(same+1)%members.length;
  const rotated=members.slice(start).concat(members.slice(0,start));
  const score=(p:T)=>{
    const index=focus?.[1].indexOf(p.role_id||'') ?? -1;
    if (index>=0) return 20-index;
    if (follow && last===p.id) return 10;
    return 0;
  };
  const order=rotated.sort((a,b)=>score(b)-score(a));
  if (mode==='chat' && safe && request==='talk' && !justOne && !pair && order.length>1 && !follow && !/^(?:好|嗯|行|谢谢|晚安|拜拜|再见|知道了|算了|停|哦|好吧|好的)[呀啊哦。！!…]*$/.test(text))
    return circle(order);
  const speakers=order.slice(0,1);
  if (pair && order.length>1) speakers.push(order.slice(1).find(p=>p.role_id!==order[0].role_id) || order[1]);
  return {speakers,reason:pair?'不同角度':focus?.[2] || (follow && same>=0 ? '接着聊':'轮换')};
}

// Keep natural-language assignments as data. Emit only fixed, app-owned instructions.
export function assignment(input:string,name:string) {
  const parts=directText(input).split(/[，,。；;\n]|然后(?:让|请)|再请|再让/).filter(Boolean);
  const task=/听我|劝我|安慰|鼓励|抱抱|帮我|计划|分析|建议|步骤|安排|办法|比较|权衡/;
  for (const [index,part] of parts.entries()) {
    if (!part.includes(name)) continue;
    if (task.test(part)) return part;
    if (part.trim().endsWith(name) && task.test(parts[index+1]||'')) return parts[index+1];
  }
}

export function groupTask(part?:string) {
  if (!part) return '';
  if (replyPlan(part).mode==='listen' || /安慰|抱抱|听我/.test(part))
    return '这一轮只负责陪伴。用一句话回应对方的感受，不劝休息，不提计划，不向其他人交接。';
  if (/计划|步骤|安排|行动|第一步|清单/.test(part))
    return '本轮请直接给出一个现在就能做的具体动作和一个完成标准。对方本轮明确需要计划，之前的倾听要求不应覆盖本轮的请求。不要推迟到以后，也不要点评其他伙伴。';
  if (/分析|比较|权衡/.test(part)) return '本轮点明一个真正影响选择的差别，别重复他人的意见。';
  return '';
}
