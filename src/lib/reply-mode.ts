import { asksSource, subjectFollowup } from './recall';

export const preferences = {auto:'顺着聊',listen:'先听我说',solve:'一起想办法'} as const;
export type Preference = keyof typeof preferences;
type Mode = 'talk'|'listen'|'solve'|'fact'|'support';
export type ReplyPlan = {mode:Mode;source:'turn'|'carry'|'choice'|'role';noQuestions:boolean};

export function replyLabel({mode,source,noQuestions}:ReplyPlan) {
  const label={listen:'倾听',solve:'商量',fact:'直接回答',talk:'',support:'认真倾听'}[mode];
  const why=source==='carry'?'延续上文':source==='choice'?'相处偏好':'';
  return [label,why,noQuestions?'不追问':''].filter(Boolean).join(' · ');
}

export const directText=(input:string)=>input.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|‘[^’]*’/g,' ').trim();
const stopAdvice=/(?:别|不(?:想听|希望|需要|要|用|必|想要|要听|说)|无需|不是来)(?:再|老是?|急着|给我|替我|帮我|找你|让你|给|你|要|听|讲|说|提|想|出|任何){0,5}(?:建议|道理|出主意|分析|支招|办法|指导|方案|解决|对策|计划|说教|教我)/;
const noCoaching=/(?<!没说|不是|并非)(?:别|不要|不必|不用|不许|无需|不需要|不想听)(?:你|再|先|急着|一直|来|继续|这么|这样|给我|跟我){0,4}(?:劝(?:说)?|安慰|开导|说教|讲道理)(?:我|也|啦|啊|呀|了|吧|哦|嘛|\s*$)/;
export function endsTopic(input:string) {
  return /(?:^|[，,。！!？?\s])(?:那|好啦|好吧|咱们|我们|今天|这件事|这个话题|这事|先|就){0,4}(?:聊到这[里儿]?|到这[里儿]?|不聊了|别聊了|停一下|打住|晚安|拜拜)(?:就好|了|啦|啊|呀|吧|咯|哦|哈|呢|[。.!！~～\s])*$/.test(directText(input));
}
const listen=/(?:只想|就想|就是|只是)(?:吐个?槽|发泄|倾诉)|只想(?:聊|说|找.{0,6}听)|只要.{0,8}听我说|只听(?:我|着|就|[吧呀]?$)|(?:先|就|请你|好好)听我|听我(?:说完|说就|说说|说[吧呀啊]?$|吐槽|唠叨)|让我说完|陪我待|安慰(?:一下|下)?我|抱抱我|哄哄我|(?:想要?|需要|能不能给我|给我)(?:一?个|人)?抱抱|^抱抱[吧呀嘛啊]?$|陪我一会/;
// An unhappy moment affects the tone, never the user's long-term listening preference.
export function needsComfort(input:string) {
  const text=directText(input).replace(/(?:并不|不是|不再|一点(?:儿)?也不|不|没那么|没有那么|没)(?:太|再|觉得|怎么)?(?:难过|委屈|难受|失落|紧张|孤单|伤心|想哭|害怕|失望|焦虑)/g,'');
  if (/拒信|被拒|落选|没选上/.test(text.replace(/(?:没(?:有)?|不再)(?:收到|拿到|等来)?(?:拒信|被拒|落选)/g,''))) return true;
  return /难过|委屈|心里(?:有点|挺|很|真)?(?:堵|空|酸)|难受|失落|孤单|好孤独|伤心|想哭|害怕|最怕|想躲起来|白忙|被放鸽子|好失望|很失望|好焦虑|有点焦虑|(?:有点|好|很|挺)(?:丧|累|烦)(?!人|琐|赘)|撑不住|心情不好|垂头丧气|泪崩|挺沮丧|好沮丧|有点沮丧/.test(text);
}
const advice=/(?:给|提|来|想要|想听|想找|需要|出)[我个一些点儿几两条小你听具体的]{0,8}(?:建议|意见|主意|方案|计划|办法|对策|思路|步骤)|有(?:没有|什么).{0,5}(?:建议|办法|思路)/;
const assist=/^(?:再写|重写|改写)一句|(?:帮我|一起|替我|陪我|可以|直接|请你|麻烦你).{0,10}(?:想想|想一[个句条]|回一句|想个|想一想|分析|比较|权衡|拿.{0,3}主意|拆|列|规划|安排|出招|支招|计划|拟|写|改)/;
const how=/(?:吃|点|喝|穿|买|选|挑|送|做|去)(?:什么|啥|哪(?:个|件|种|里|儿))(?:比较|才|更)?(?:好|合适)[呀啊呢嘛哦吧~～\s]*$|叫什么(?:名字)?(?:比较|才|更)?(?:好|合适)|该怎么|怎么(?:办|选|做|开口|开始|解决|安排|拒绝)|从哪(?:里)?开始/;
const indirect=/(?:知道|明白|学会|懂了|教过我)(?:了)?(?:该|要)?怎么|为什么.{0,8}(?:觉得|认为)我|(?:朋友|同学|同事|老师|室友|他|她)(?:跟我|对我)?(?:说|问|让我)/;
const hardTime=/不想活|自[残杀]|伤害自己|结束生命|想死|活不下去|轻生|被伤害/;
const questionStop=/(?:别|不用|不要|不想被|不想你|不许|无需|不必)(?:再|继续|一直)?(?:追问|问|提问|打听)|只听(?:我|着|就|[吧呀]?$)|听我说就/;
const personalQuestion=/(?:我(?:室友|舍友|同学|朋友|姐姐|哥哥|妹妹|弟弟|爸爸|妈妈)?(?:的|最|爱|喜欢|常|通常|一般|平时|平常|经常)|平常|平时).{0,18}(?:什么|谁|哪|几号|多少|啥)/;
const alternative=/(?:换|再来|再想)(?:一?个|一?种|另一个)(?:思路|做法|办法|方案|主意|角度|建议|试试|吧|呢|[。！？，?!,.]|$)|还有(?:其他|别的|别种)(?:办法|思路|选择|方案)/;
const related=/纠结|卡(?:在|住|了)|不知(?:道|该)|没(?:有)?头绪|拿不准|好难(?!过|受)|为难|犹豫|犯愁|搞不定|拖了/;

// Separate "don't ask" from "don't advise". A later correction wins within one message.
function request(text:string) {
  const own=directText(text);
  let mode:Mode|undefined, quiet:boolean|undefined;
  const reset=endsTopic(own) || /换个?话题|说点别的|不聊这|先不说这|翻篇|聊点别的|说回正事|我说完了|夸夸我|逗我|一起庆祝|(?<!不|没|没有|不是)(?:好开心|太高兴了|好消息)|(?:说|讲)(?:一)?个.{0,2}(?:故事|笑话)/.test(own);
  for (const part of own.split(/[，,。！!？?；;\n]|但(?:是)?|不过|而是/)) {
    if (indirect.test(part)) continue;
    if (questionStop.test(part)) quiet=true;
    else if (/(?:可以|允许|随便|欢迎你)(?:再|继续)?(?:问|追问)|你问吧/.test(part)) quiet=false;
    if (/(?:并?不是|并非)(?:不想听建议|只想(?:吐槽|说说))/.test(part)) continue;
    if (stopAdvice.test(part) || noCoaching.test(part.trim()) || listen.test(part)) mode='listen';
    else if (assist.test(part) || advice.test(part) || how.test(part)) mode='solve';
    else {
      const fact=part.replace(/(?:没(?:有)?|不算)(?:什么|啥)|(?:什么|啥)(?:也|都)/g,'');
      if (personalQuestion.test(fact) || /我(?:的|现在|今年|刚满|已经)?(?:几岁|多大(?:了|吗|呀|$)|年纪|小名|昵称)|我(?:的?(?:室友|舍友|朋友|同学|同事|搭档))?(?:通常|平时|一般|常常|经常).{0,18}(?:做什么|干嘛|做啥|干什么)/.test(fact) || /还?记得.{0,12}(?:吗|什么|谁|哪|几|多少)|(?:上次|以前|之前|说过|当时|昨天|后来).{0,24}(?:什么|啥|哪|谁|几|多少|吗|了没|了么)|(?:有没有|是否)(?:拿到|收到|通过|获得|被录用)|是什么|几点|多少|叫什么|在哪里|是哪|是谁|来着|谁(?:教|借|负责|送|带)我|(?:做完|拿到|还回去|送到|过了|开店|搬家|答应|合格|拍到).{0,6}(?:没|吗|么)[呀了呢？?]*$|哪个(?:人|地方)|哪(?:一|个)?[层页栋楼]|什么颜色|谁的歌/.test(fact)) mode='fact';
    }
  }
  if(mode==='fact' && /假设|要是|假如|如果|想象/.test(own) && /能|可以|会|想|让|给|咱们|你们/.test(own) &&
     !/记得|说过|提过|之前|上次|以前/.test(own)) mode='talk';
  if(asksSource(text) || /(?:过敏|忌口).{0,12}(?:吗|么|没有|什么|哪些|[？?])/.test(own) || /(?:你(?:知道|记得|听说)|听说过).{0,30}(?:了[吗么]|吗|没有|么)[？?。！!]*$/.test(own) ||
    /(?:我|我的|那场|上次).{0,24}(?:多大了|哪天|几岁|几月|几分|录取了|录用了|通过了|成功了|交了没|到了吗)[吗呀啊？?。！!]*$/.test(own)) mode='fact';
  if(hardTime.test(own)) mode='support';
  return {mode,quiet,reset};
}

export function asksPlain(input:string) {
  const text=directText(input);
  if (/^(?:感觉|我觉得)?(?:还是|也)?(?:太|很|好|有点)?人机(?:感|了|啊|呀|[。！!，,\s]|$)/.test(text)) return true;
  if (/(?:^|[，。！？,\s])(?:请你?|你)?(?:别|不要)(?:再|老是?|总是?|一直)?(?:(?:复述|重复|照搬)(?:我|你|原话|之前|刚|同一|这|上句|了|[，,。！？\s]|$)|学我说话|像客服|像机器人)|你(?:说话|的回复|刚才那句).{0,6}像\s*AI\b/i.test(text)) return true;
  return /(?:别|不要|不想|没.{0,2}心情)(?:再|跟我)?(?:开玩笑|说笑|逗(?:我|了|啦)|挖苦|玩梗|讲道理|灌鸡汤)|说人话|(?:你|这话|刚才).{0,12}(?:(?<!无)人机(?!交互|工程|界面)|像.{0,3}(?:客服|写?文案|广告词|机器人))/.test(text);
}

// A conversational direction is not a shared fact about this person.
export function isReplyDirection(evidence:string) {
  const {mode,quiet}=request(evidence);
  return asksPlain(evidence) || quiet!==undefined || mode==='listen' || (mode==='solve' && advice.test(evidence));
}

type PriorTurn={content:string;created_at:number};
export function replyPlan(text:string,prior:PriorTurn[]=[],preference:Preference='auto'):ReplyPlan {
  const current=request(text);
  if(current.mode!=='support' && subjectFollowup(text,prior)) current.mode='fact';
  if(current.mode==='support') return {mode:'support',source:'turn',noQuestions:false};
  let quiet=current.quiet, previous:Mode|undefined;
  // Asking for advice doesn't grant permission to follow up. Track the two boundaries separately.
  if (!current.reset) for(const turn of prior.slice(-3).reverse()) {
    if (turn.created_at < Date.now()-30*60000) break;
    const past=request(turn.content);
    quiet??=past.quiet;
    previous??=past.mode;
    if (past.reset || past.quiet===false || past.mode==='support' || (previous && quiet!==undefined)) break;
  }
  const noQuestions=!!quiet;
  if (current.mode) return {mode:current.mode,source:'turn',noQuestions};
  if (current.reset || current.quiet===false) return {mode:'talk',source:'turn',noQuestions};
  if (previous==='listen') return {mode:'listen',source:'carry',noQuestions};
  if (previous==='solve' && alternative.test(directText(text))) return {mode:'solve',source:'carry',noQuestions};
  if (preference==='listen' || (preference==='solve' && related.test(directText(text))))
    return {mode:preference,source:'choice',noQuestions};
  return {mode:'talk',source:'role',noQuestions};
}
