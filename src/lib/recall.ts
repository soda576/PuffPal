export const ageQuestion=/几岁|年龄|年纪|(?:我|今年|现在|他|她|它|猫|狗|姐|哥|妹|弟)多大(?:了|吗|啦|呀|呢|来着|[?？]|$)|多大了/;
export const ageEvidence=/岁|年龄|年纪|出生|生于|满月|个月大/;

/** Lightweight offline matching. Shared conversational filler is never a hit on its own. */
export const fruits=/水果|鲜果|香蕉|苹果|葡萄|橙子|橘子|芒果|蓝莓|草莓|樱桃|车厘子|山竹|西瓜|荔枝|榴莲|猕猴桃|火龙果|水蜜桃|柚子|梨|桃子|哈密瓜|菠萝|枇杷/;
export const fear=/怕(?!是|要)|恐惧|畏惧|担心/;
export const walking=/散步|走走|慢慢走|走几圈|走两圈|遛弯|溜达|逛一圈/;
const concepts = [
  /家务|负责倒垃圾|负责洗|负责扫/, /二手|旧东西|旧物|淘到|淘来/,
  /房租|租金|月租/, /合租|一起租/, /菜市场|菜场/, /飞机|航班|航空/,
  /住宿|住处|民宿|酒店|旅馆|宾馆/, /过年|春节|新年/, /最看重|最在乎|要求是|要求就是/,
  /最擅长|最拿手|做得最好|做的最好|拿手菜/, /定价|标价|售价|一个卖|单价/,
  /种了|种的|种着|种植/, /借了|借来|借的|借给|找谁借/, /跟着.{1,6}学|谁教我/,
  /值班|排班|轮值|轮班|值日/,
  /不喜欢吃|不爱吃|讨厌吃|吃不惯|不吃/,
  /早餐|早饭/, /午饭|午餐/, /晚饭|晚餐/,
  /甜度|多甜|几分糖|[全半少无零三五七]糖|[三五七]分糖/,
  /哪个铺|上铺|下铺|床位/,
  /备份|保存到|存在哪|存在了|存放|存到|存进|存储/,
  /截图|截的图|截屏/,
  /第一(?:回|次|份|个|件|家)|最初|刚开始|最早|头一[次回]/,
  /哪家公司|什么公司|实习单位|工作单位|就职于|供职于/, /泳姿|蛙泳|仰泳|自由泳|蝶泳/,
  /木料|木材|[松榆橡榉杉梨枫胡桃]木|木头/,
  /(?:放|摆|收|藏)(?:到|在)?哪|(?:放|摆|收|藏)(?:进|在|到)了?/,
  /考完|考试结束|考后/, /挂科|挂掉|不及格/,
  /复试|复面|二面/, /录用|录取|offer|聘用/i,
  /收到|接到/, /盒子|盒里|盒中|盒内/, /开心|高兴|好消息/, /担心|发愁|忧虑/,
  /忘(?:记)?带|没带/, /进馆|进的馆|进了图书馆/, /分不清|弄混|搞混/,
  /旧书|二手书|淘书/, /周末|周六|周日|星期[六天日]/,
  /雨后|下过雨|雨停|下完雨/, /气味|味道|味儿|闻.{1,6}味/, /排的戏|那部戏|剧名|戏名/,
  /书名|哪本书|什么书|那本书/, /组名|这组|我们组|小组/,
  /我爸|爸爸|父亲/, /我妈|妈妈|母亲/,
  /看管|保管|代管/,
  walking,
  /缓解压力|放松|解压|减压|舒缓|心烦的时候|压力大的时候/,
  /找工作|求职|秋招|春招|投简历|面试|实习申请/,
  /答辩|毕业设计|毕业论文|毕设/,
  /睡觉|睡前|入睡|睡眠|睡不着|失眠/,
  /称呼我|称呼为|叫我|喊我|我叫|我的名字|怎么叫我|用户的名字|用户叫|用户的?昵称|昵称|小名|绰号|外号/,
  /咖啡|拿铁|美式|卡布奇诺/,
  /过敏|忌口|不能吃/,
  /考试|备考|期末考|复习/,
  /跑步|晨跑|夜跑|慢跑/,
  /图书馆|自习室|自习座位|在哪(?:儿|里)?学习/,
  /喜欢吃|爱吃|最常吃|喜欢的食物|最爱的菜|偏爱的食物/,
  /甜品|甜点/,
  /生日|出生日期|哪天出生/,
  /开头|片头|开场/,
  /收官|最后一(?:场|站|次|幕|轮|天|期)/,
  /听歌|听音乐|歌单|喜欢的歌/,
  /论文|毕业设计|毕设|交稿|初稿|盲审/,
  /宿舍|室友|舍友|寝室/,
  /专业|学的是什么|学什么的|读什么系/,
  /家乡|老家|哪里人|什么地方人|来自哪里|家在哪/,
  /书店|书屋|书城/,
  /坐在?哪(?:里|儿|个位置|[？?]|$)|坐什么位置|喜欢坐(?!车|地铁|公交)|靠窗|坐的座位|坐位|坐.{1,6}哪个位置|靠走[廊道]|靠过道/,
  /坐车时|车上|火车上|乘车时|车里/, /鞋码|码数|尺码|几码|[零一二两三四五六七八九十\d]码/, /跑鞋|跑步.{0,4}鞋/,
  /面试|面谈|复试/,
  /生日礼物|送礼|选礼物/,
  /最喜欢的颜色|喜欢什么颜色|喜欢哪种颜色|最爱的颜色|喜欢的颜色/,
  /自习|自修/,
  /乌龙茶|红茶|绿茶|花茶|普洱|白茶|喝哪种茶|喝什么茶/,
  /编程语言|程序语言|常用的语言/,
  /姥姥|外婆/, /姥爷|外公/, /祖父|爷爷/, /祖母(?!绿)|奶奶/,
];
const filler = /我自己|自己|你还|记不记得|还记得|记得|你知道|以前说过|上次|之前|刚才|刚刚|喜欢|最爱|平时|平常|通常|一般会|最常|有时|常去|经常|一般|有时候|的时候|什么|怎么|为什么|那个|这个|一共|总共|合计|可以|一下|用户|我的|你的|今天|明天|昨天|现在|最近|叫什么|名字|叫啥|已经|有点|觉得|想要|其实|还是|事情|告诉|说过|应该|有没有|对方|能不能|一个|一点|真的|我们|你们|\s+/gu;

export function tokens(text: string) {
  const words = new Set<string>();
  const clean = text.toLowerCase().replace(filler, ' ');
  for (const part of clean.match(/[a-z0-9]+|[\u3400-\u9fff]+/gu) || []) {
    if (/^[a-z0-9]/.test(part)) {
      if (part.length >= 2) words.add(part);
      continue;
    }
    for (let i = 0; i < part.length - 1; i++) {
      const pair = part.slice(i, i + 2);
      if (pair==='吉他' || pair.endsWith('费') || !/[的了我你他她它们是在和与也都就很还又而但吗呢吧啊这那有会要为对把被给让从到着过得]/.test(pair)) words.add(pair);
    }
  }
  return words;
}

export function recallMatcher(text: string) {
  const query = tokens(text);
  const related = concepts.filter(re => re.test(text));
  // Short questions like “赢了几局” lose the decisive verb when tokenised into bigrams.
  const verb=text.match(/([拍丢捡赢输弹])(?:掉)?了?(?:什么|啥|几|多少)/)?.[1];
  if (verb) related.push(new RegExp(verb));
  if (/(?:准备|打算|想)学什么/.test(text)) related.push(/(?:准备|打算|想).{0,6}学/);
  if (/(?:害怕|最怕)(?:什么|啥)/.test(text)) related.push(fear);
  if(ageQuestion.test(text)) related.push(ageEvidence);
  if (/(?:店|铺|馆|民宿)(?:的)?(?:名字|叫(?:什么|啥))/.test(text)) related.push(/店|铺|馆|民宿/);
  if (/住.{0,5}店/.test(text)) related.push(/民宿|酒店|旅馆|住|宾馆/);
  if (/带(?:上|了|着)?(?:什么|哪些|啥)/.test(text)) related.push(/带|背着|随身/);
  if (/(?:最常点|点了|爱点)(?:什么|哪一?道)菜/.test(text)) related.push(/点.{0,5}菜|最常点|爱点/);
  if (/几点(?:钟)?(?:见|碰头)/.test(text)) related.push(/见面|碰头|约好|约在|会面/);
  const timed=text.match(/([读学睡练走跑看聊])(?:多久|多长时间|几分钟|多少分钟)/)?.[1];
  if (timed) related.push(new RegExp((timed==='走'?'(?:走|散步|遛弯|溜达)':timed)+'.{0,8}(?:分钟|小时|钟头|秒)'));
  if (/哪条街|哪条路/.test(text)) related.push(/[\u3400-\u9fff](?:路(?!上|灯|牌|线|径)|街|大道|巷|石阶|台阶|步道)/);
  if (/谁(?:帮|替|给)我拍/.test(text)) related.push(/(?:给我|帮我|替我|为我|帮忙|负责)拍/);
  if (/负责(?:做|干)?什么/.test(text)) related.push(/负责|分工|担任/);
  if (/给谁(?:做|写|画)/.test(text)) related.push(/(?:给|为|替).{1,12}(?:做|写|画)/);
  const target=text.match(/(?:喜欢|最爱)(?:哪种|什么)([\u3400-\u9fff])(?:呢|来着)?[？?。]*$/)?.[1];
  if(target) related.push(new RegExp(target));
  if (/喜欢(?:哪种|什么)颜色/.test(text)) related.push(/[红绿黄蓝紫黑白橙粉灰]色/);
  if (/(?:和谁|跟谁|同谁|与谁).{0,6}一起|谁陪我/.test(text)) related.push(/和.{1,10}一起|一起|陪同|陪我|独自|单独|一个人/);
  // Match a general question to a specific drink, but never infer the reverse.
  if (/什么喝的|(?:喝|常点|会点)(?:的是|的|点)?(?:啥|什么|哪些|哪种)(?:饮料|饮品|的)?(?:来着|呢|呀|啊|吗)?[？?。！!]*$|饮料|饮品/.test(text.trim())) {
    related.push(/爱喝|喜欢喝|常喝|饮料|饮品|咖啡|拿铁|美式|牛奶|豆浆|可可|奶茶|绿茶|红茶|乌龙茶|果茶|果汁|汽水|气泡水/);
  }
  if (/水果|鲜果|(?:爱吃|喜欢吃|常吃)(?:的是|的)?(?:什么|啥|哪些)(?:食物|东西)?(?:来着|呢|呀|啊|吗)?[？?。！!]*$/.test(text.trim())) {
    related.push(fruits);
  }
  // A place to read should stay discoverable while the local vector index is warming up.
  if (/(?:哪里|哪儿|去哪|在哪).{0,6}(?:看书|读书)|(?:看书|读书).{0,7}(?:去哪|在哪|哪里)/.test(text)) related.push(/自习|图书馆|书店|书屋|阅读室|读书(?!会)|看书/);
  // Keep the subject of a naming question separate from the user’s preferred name.
  // A colloquial suffix ("摊子", "箱子") can disappear in a compound noun.
  const thing=text.match(/([摊箱柜包袋盒铺瓶杯桌椅])子(?:是|叫|的|放|在|有|哪)/)?.[1];
  if(thing) related.push(new RegExp(thing));
  const subject = text.includes('猫') && !text.includes('狗') ? /猫/ :
    /狗|犬/.test(text) && !text.includes('猫') ? /狗|犬/ : null;
  const askingName = /叫(?:什么|啥)|取的名|起的名|名字|怎么称呼/.test(text);
  const schedule = /日程|有(?:什么|啥|哪些)安排|接下来.*(?:计划|要做)|这几天.*(?:做什么|要做|要忙)|近期.*(?:计划|要做)|还有什么事要/.test(text);
  // Accept a broad request for remembered facts only if the entire question
  // asks for this. “你还记得我喜欢什么音乐吗” must stay a music question.
  const request = text.trim().match(/^你?(?:都|还)?(?:记得|记住|记不记得|了解)了?(.+?)$/u)?.[1];
  const scope = request?.replace(/关于|之前|以前|上次|和你|跟你|说过|告诉过你|聊过|都|的|吗|呢|呀|[？?。！!\s]/gu,'');
  const broad = !!scope && /^(?:我|我?事(?:情)?|我?(?:什么|哪些)(?:我?事(?:情)?)?)$/.test(scope);
  const preference = /我(?:平时|最|一般|都)?(?:喜欢|爱好|偏好)(?:什么|啥|哪些)[？?。！!]*$/.test(text);
  return {
    broad, preference, schedule, verb,
    hasTerms: Boolean(subject || query.size || related.length),
    score(candidate: string) {
      if (subject && askingName && !subject.test(candidate)) return 0;
      const sameSubject = subject?.test(candidate);
      const named = askingName && sameSubject && /叫|取名|起名|名字/.test(candidate);
      const matched = related.filter(re => re.test(candidate)).length + (sameSubject ? (named ? 2 : 1) : 0);
      if (!matched && !query.size) return 0;
      if (!matched && query.size < 16) {
        const lower = candidate.toLowerCase();
        let any = false;
        for (const token of query) if (lower.includes(token)) { any = true; break; }
        if (!any) return 0;
      }
      const terms = tokens(candidate);
      let common = 0;
      for (const word of query) if (terms.has(word)) common++;
      if (!common && !matched) return 0;
      return matched * 1.5 + common + common / Math.sqrt(Math.max(1, terms.size * query.size));
    },
  };
}

// Only deduplicate the context sent to the model. Keep user notes intact and
// preserve negations, dates and quantities when removing incidental wording.
export function recallKey(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s，。！？、,!?“”‘’]|\.(?!\d)/gu, '')
    .replace(/(?:这|那)(?:个|只|一只|位|一位)|的|了|小(?=猫|狗)/gu, '');
}

// “那室友呢？” changes the person but keeps the attribute. Stop at the
// first unrelated turn, and never carry over free-form story text or quotes.
export function subjectFollowup(question:string,prior:{content:string}[]) {
  const short=/^(?:那(?:么)?)?(我|我?室友|我?舍友|我?同桌|我?搭档|我?同事|我?妈妈|我?爸爸|我?姐姐|我?哥哥|我?弟弟|我?妹妹|我?[堂表][哥姐弟妹])的?呢[？?。]*$/;
  const person=question.trim().match(short)?.[1];
  if (!person) return;
  const last=prior.slice(-3).reverse().find(m=>!short.test(m.content.trim()));
  const animal=last?.content.trim().match(/^(?:你?还?记得)?(?:我家|我|我?(?:室友|舍友|同桌|搭档|同事|妈妈|爸爸|姐姐|哥哥|弟弟|妹妹|[堂表][哥姐弟妹]))的?(小?(?:猫咪?|狗|犬))(?:叫(?:什么|啥)(?:名字)?|的名字是(?:什么|啥))[啊呀呢？?。]*$/)?.[1];
  if (animal) return person+'的'+animal+'叫什么？';
  const attribute=last?.content.trim().match(/^(?:你?还?记得)?我?(?:室友|舍友|同桌|搭档|同事|妈妈|爸爸|姐姐|哥哥|弟弟|妹妹|[堂表][哥姐弟妹])?的?((?:在.{1,8}(?:喜欢|习惯)|最?喜欢|最?爱|生日|老家|专业|今年|几岁|对什么过敏|负责|平时|叫什么)[^，。；！？?]{0,18})[？?]*$/)?.[1];
  if (attribute && /[？?]|什么|哪|几|多少|吗|谁|啥/.test(last!.content)) return person+attribute;
}

export function followupTopic(question: string, prior: { content: string }[]) {
  if (!isFollowup(question)) return '';
  // If the user says “它今天来蹭我了” the noun can be one turn further back.
  // Only use the current session's last three user turns. A new explicit topic
  // stops the search even when that topic has no saved note.
  const recent = prior.slice(-3).reverse().filter(m => !isFollowup(m.content));
  const last = recent[0]?.content ?? '';
  if (/它/.test(question) && /^(?:[^，。！？,!?]{1,4}[，。！？,!?]\s*)?它/.test(last) && !/猫|狗|犬/.test(last)) {
    return recent[1]?.content || last;
  }
  return last;
}

export function namesSource(answer:string, name:string) {
  return answer.includes('听'+name+'说') || answer.includes(name+'跟我说') || answer.includes(name+'告诉我');
}

export function asksSource(question:string) {
  // Strip only anaphora. A new name or claim is not a request about the last answer.
  const q=question.trim().replace(/^(?:它的名字|[这那]个名字)[，,\s]*(?=你|是?谁)/u,'')
    .replace(/(告诉你|跟你说|听谁说)它叫[这那]个(?:名字)?(?=的[呢啊呀嘛哦？?。！!\s]*$)/u,'$1');
  return /^(?:那|所以|哦|那这事|对了|刚才)?[，,\s]*(?:这(?:件事|事|个|句话|些|些事|些话)?|刚才那句)?[，,\s]*(?:是?你是?)?(?:是?听谁(?:说|讲|提)(?:的|的呀)?|怎么知道的?|从哪[儿里]听(?:来|说)的|是?谁(?:跟你说|和你说|给你说|跟你讲|告诉你|说给你听|说|讲)的|消息来源是(?:谁|哪儿))[呢啊呀吗嘛哦？?。！!\s]*$/u.test(q);
}

function isFollowup(content: string) {
  if (asksSource(content)) return true;
  // An explicit topic change like “那游泳呢” must not reuse the last subject.
  if (/^(?:那|所以|对了)?[，,\s]*(?:你?(?:还记得|记得|记不记得|知道))?(?:它|他|她)(?:的名字是|叫|住在|在哪|喜欢)(?:什么|啥|哪儿|哪里)?(?:名字)?(?:来着)?[呢啊呀吗吧？?。！!\s]*$/u.test(content.trim())) return true;
  return /^(?:那|那么|然后|嗯|对呀|所以|好呀|好的|这个|那个|它|他|她)?[，,\s]*(?:再说说|继续说|后来|接着|还有|然后|继续|怎么办|怎么做|为什么|接下来|真的吗|真的|再说一点|怎么样了|是什么|刚才说的|再讲讲)?[呢啊呀吗吧哦啦？?。！!…\s]*$/u.test(content.trim()) && /[\u3400-\u9fff]/u.test(content);
}
