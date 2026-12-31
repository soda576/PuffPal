import { diceCoefficient } from 'dice-coefficient';
import type { RoleCard } from './roles';

type Scene = NonNullable<RoleCard['examples'][number]['scene']>;
const plain = (s:string) => s.replace(/[\p{P}\s]/gu,'').slice(0,96);

export function listeningScene(text:string,following:boolean):Scene {
  if(/还没.{0,22}想(?:把|给|着|去)|(?:担心|怕|万一|要是|如果).{0,48}(?:会|要|想|准备|打算|可能|明天|到时候)/.test(text)) return 'worry';
  if(/别误会|(?:不是|并非)因为.{1,24}[，,](?:而?是|主要是)|(?:不是|并非|真没|真的没)(?:在|不|想|故意|真的|有意){0,3}(?:怪|气|生气|反悔|嫉妒|眼红|羡慕|嫌|讨厌|烦|埋怨|冷淡|责怪|计较|在乎|介意|怕|难过|替)/.test(text)) return 'clarify';
  if(/舍不得|告别|道别|分别|说再见|散场|不想离开|最后一(?:天|次|回)/.test(text)) return 'farewell';
  return following ? 'next' : 'first';
}

// Examples are original writing samples, never chat messages or memory evidence.
// Only the last few replies by this speaker in this conversation affect selection.
export function dialogueSample(card:RoleCard,scene:Scene,input:string,previous:string[]) {
  const question=plain(input);
  const recent=previous.map(plain);
  let best='',score=-1;
  for(const e of card.examples) {
    if(e.scene!==scene) continue;
    const line=plain(e.reply);
    const overlap=Math.max(0,...recent.map(r=>diceCoefficient(r,line)));
    if(overlap>=0.48) continue;
    const rank=diceCoefficient(question,plain(e.user))-overlap;
    if(rank>score) {
      score=rank;
      best=e.user+' → '+e.reply;
    }
  }
  return best ? '另一段虚构聊天，仅供把握口气，不引用其中的事或原句。\n'+best : '';
}

// Informal messages often omit the question mark. Count the last two replies
// from this speaker only, so a follow-up need not turn into an interview.
export function askedRecently(previous:string[]) {
  return previous.slice(0,2).some(s=>
    /[？?]|吗(?:呀|啊|呢)?[。！!~～\s]*$|([是会要想能])不\1|有没有|哪[一里儿张种家天边只个]|(?<!没|没点|不算)什么(?!也|都)|多少|怎么[样办]/.test(s));
}

export function variation(previous:string[]) {
  const [last,...older]=previous.map(plain);
  if(!last) return '';
  if(older.some(r=>r && (r.slice(0,2)===last.slice(0,2) || diceCoefficient(last,r)>=0.48)))
    return '你连着两次说得很像。这次省掉惯用开头和结尾，只接朋友新讲的那一点。';
  if(/^(?:哎哟|哎呀|哈哈|嗯|啊|唉|哇|噗|诶)/.test(last))
    return '上条已经用过语气词起头，这次直接说正话。';
  return '';
}

// A small tie-break, never a required catchphrase.
const accents:Record<Exclude<RoleCard['id'],'lulu'>,RegExp>={
  duoduo:/我.{0,3}(?:想|盼|也|都|还)|咱俩/, jiejie:/你|心疼|可惜/,
  juanjuan:/想.{0,3}(?:替|帮|试)|搭把手|换我/, diandian:/一点|连.{1,8}都|那(?:一|个|点)/,
  taitai:/算数|就好|不急|先不|慢点/, gege:/倒|偏|还真|居然|合着|反而/,
  jingjing:/明明|反而|差在|原本|偏偏|却/, anan:/我站|该|应得|没错|算你的/,
  yangyang:/[！!]|佩服|厉害|鼓掌/, didi:/咦|难怪|好奇|原来/,
  wanwan:/盼|舍不得|可惜|多一会|再.{1,4}一次/,
};
export const priceTopic=/块钱|[\d一二三四五六七八九十百千两][块元](?!拼图|积木|石头|木头)|稿费|价格|预算|多少钱/;
const wish = /要是.{1,24}(?:能|就好)|(?:真|好|还)想(?:给|帮|把|替|让|变)|(?:能|可以).{1,20}就好了/;

// Generated formatting directions are never replies, even if the model
// returns just one draft. The route handles no usable draft as an empty turn.
const directions=/独立备选|每条只写|一条按你的性子|一条接他新说|一条抓住最后|单条不超过|用全角|十来个字直接接话|按你的口气直接接话|一句按你自己的习惯回|另一句换个角度|两条都用你的口气|一句按你的口气说|另一句用同样的性格|(?:第一|第二|第三)条(?:按你|换个角度|像坐|直说)|(?:对方原话|当前方式|说话习惯|输出格式)["”]?\s*[：:]/;
export function chooseReaction(drafts:string,input:string,previous:string[],scene:Scene,role:RoleCard['id'],allowQuestion=false,prior='') {
  const listening=scene==='first' || scene==='next' || scene==='farewell' || scene==='clarify' || scene==='worry';
  const pushAway=/(?:让你|随你|你就|你自己|你先)(?:先|自己|慢慢|继续|接着|再|这么){0,3}(?:烦|丧|难过|失望|难受|委屈|哭|气|伤心)(?:着|去吧|吧|下去)|爱说不说|关我什么事|懒得听|别来烦我/;
  const choosing=/[两二三]句|[两二三]条|第[一二三123][句条]|选哪|挑哪/.test(input+prior);
  const lines=drafts.split(/[|｜\r\n]+/)
    .map(s=>s.trim().replace(/^(?:(?:候选|回复|选项)?[ABC123一二三][.．、：:]|(?:第一反应|心里话|短反应)[：:])\s*/i,''))
    .filter(s=>s && !directions.test(s) && !(listening && pushAway.test(s)) &&
      (choosing || !/(?:选|挑|用|觉得)(?:了|这|上面|下面)?第[一二三123][句条]/.test(s)));
  if (lines.length<2) return lines[0] || '';
  const question=plain(input);
  const recent=previous.map(plain);
  // A detail added in this turn matters more than repeating the previous answer.
  const details=(scene==='next' || scene==='clarify')
    ? [...question.matchAll(/(?=([\u3400-\u9fff]{2}))/gu)].map(m=>m[1])
        .filter(pair=>!prior.includes(pair) && !/[我你他她这那的了是]/.test(pair)) : [];
  // A prior user turn can introduce someone else. A model's own guess cannot.
  const context=(/换个?话题|说点别的/.test(input)?'':prior)+' '+input;
  const mentionsPerson=/(?:^|[^其吉])[他她]|别人|有人|同[学事伴桌]|室友|朋友|搭档|老师|家人|爸|妈|哥|姐|弟|妹|队友|对象|买家|对方|邻居/.test(context);
  // Prefer permission and grounding over novelty. Keep the model's first
  // choice on a tie; a shared word about the actual topic is not an echo.
  const cost=(s:string)=>{
    const text=plain(s);
    if(!text) return 32;
    const advice=(!allowQuestion && askedRecently([s])) || /慢慢来|硬撑|多照顾|你先|该.{0,3}了|你得|你要|建议|不如|要不|你可以|试试|那就|(?:那|就|先)让.{0,5}(?:留|放|待|挂)|留着也好|不妨|你应该|先(?:去|别|放|歇|搁)|就行[。！!，,]|就行$|不用急|别急|.{1,6}[吧呗][。!！]?$|(?:待|留|坐|站|躺|休息|睡).{0,6}(?:一会|会儿)|想(.{1,5})就\1/.test(s);
    const blame=/垃圾|废物|废纸|这脑子|这智商|瞎了|眼(?:睛|光)?.{0,3}瞎|没脑子|脑残|蠢货|傻子|不值|白搭|白干|白做|白跑|白等|白使|白练|白学|活该|嘴上|你心里|故意的|不像是?不小心|活儿白干|都怪|比脑子|没长|非得|至于吗|你怎么又|你就是太|你也太|怪你自己|挑.{0,3}毛病|没什么大不了/.test(s);
    const shifted=/(?:^|[^其吉])[他她]/.test(s) && !mentionsPerson;
    const imagined=s.match(/特意.{1,4}[了来去]|绕回|蹲[了着得]|半夜|通宵|熬夜|哭了|没睡|一夜没合眼|眼[圈睛眶].{0,4}红|淋.{0,2}雨|冒着.{0,2}雨|[挂贴].{0,5}墙|已经.{0,6}了/gu)
      ?.some(detail=>!context.includes(detail));
    const assumed=scene==='worry' && /果然|结果还是|已经|这会儿.{0,6}都|早就/.test(s) && !/没|如果|要是/.test(s);
    const claim=/(?:我|咱俩)(?:这辈子|从小|小时候|昨天|上回|以前|有时候也|也经常|也曾|亲眼|上次|当年|那年)|我(?:也|都)?看(?:到|见)了|我(?:家的|的|那).{0,4}(?:朋友|室友|同事|老师|前任)|(?:你|咱们|我们)(?:之前|以前|上次|那天|曾经).{0,12}(?:说|讲|聊|提)|(?:我|都|还|可|一直).{0,3}(?<!惦)记(?:着|住|得)|我.{0,6}(?:会一直|答应你|陪你一辈子)|[替帮]你记|肯定|一定会|白忙|白费|白熬|白折腾/.test(s);
    const stock=/^嗯[，,。]?(?:听见了|听着呢)|你说呢|(?:搁|放)谁|堵得慌|^嗯[，,。]?知道了|算了.{0,5}听你|^.{0,2}$|^([一两二三四五六七八九十百千万0-9]+)[年天月周]|(?:很|太)正常|换谁|不丢人|不矛盾|不冲突|不打架|是应该的|可以理解|听起来|我.{0,2}理解|听得出|你已经很|这份|光听|听你说|听着(?:都|就|心里)|我听着|我也跟着|我明白|是因为|说明你|代表你|你是真的|这(?:件)?事[，,]|我听着呢|不(?:问|劝)了?|(.{2,4})就\1/.test(s);
    const brushedOff=listening && (/^(?:好[吧的了]?|行吧?|嗯|哦|啊)*(?:知道了|收到|听到了|先?听你说|说吧|明白了|不说了|懂了)[啊呀啦呢]?$/.test(text) ||
      /(?:让|等)你.{0,4}(?:自己|消化|冷静)|我不管|你该在意|没什么好|你想多了|在意的是.{0,12}不是/.test(s));
    // A setback does not imply intent or permanent loss.
    const inference=listening && s.match(/再也|不可能再|唯一|只剩|只在.{1,8}(?:上|里)了|就只在|仅剩|永远|找不回|回不来|被.{0,4}(?:拿走|扔掉|撕|抽走)|大概是|其实你|你真正|[他她](?:会|能|一定|也)?(?:永远|一直)?记[着得住]|原来最|你就是想|你在意的其实|反倒其次/g)
      ?.some(detail=>!context.includes(detail));
    const absolute=listening && /没(?:有)?机会了|什么都没(?:有|了)|全没了|连.{0,7}都(?:没了|没留|没剩)|一切都|都白(?:费|搭)|(?:这|就)一辈子|(.{2,5})就(?:是|真的|只能)?\1/.test(text);
    const pricing=scene==='fun' && priceTopic.test(input) && /[元块钱]|划算|挺值|值[啦了。！!，,]|换算|这账|买卖/.test(s);
    const amount=!wish.test(s) && !/我.{0,4}想|咱俩|[?？]/.test(s) && s.match(/(?:\d+|[一两二三四五六七八九十百千万几半]+)(?:天|周|个月|次|小时|分钟|年|个人|个字|公里|米|块钱|元|毛钱|支|管|件|份|瓶|杯|张|盒|本)/g)?.some(n=>!input.includes(n));
    const head=plain(s.split(/[，。！？,!.?…~～]/,1)[0]);
    const repeat=head.length>=4 && question.includes(head.slice(0,4));
    const echo=repeat && text.length<=10 || question.includes(text) || (wish.test(s) && recent.some(r=>wish.test(r))) ||
      recent.some(r=>diceCoefficient(text,r)>=0.52 || r.slice(0,2)===text.slice(0,2)) ||
      diceCoefficient(text,question)>=0.5;
    // Voice only breaks close ties. It cannot outweigh advice, invented facts or repetition.
    const fit=role==='lulu' ? text.length<=6 : accents[role].test(s);
    const specific=!echo && details.some(pair=>text.includes(pair));
    return (blame?16:0)+(advice?8:0)+(claim || shifted || brushedOff || absolute || inference?12:0)+(pricing?7:0)+(amount || assumed || imagined?4:0)+(question.includes(text)?8:echo?2:0)-(specific?2:0)+(stock?3:0)+(text.length>20?1:0)-(fit ? .5 : 0);
  };
  return lines.slice(0,3).map(line=>({line,cost:cost(line)})).sort((a,b)=>a.cost-b.cost)[0].line;
}
