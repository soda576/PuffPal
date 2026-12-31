import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {lab,listen} from './lab.mjs';

const calls=[], lines=[];
const model=createServer(async(req,res)=>{
  let data='';
  for await (const chunk of req) data+=chunk;
  const body=JSON.parse(data);
  if (!body.stream) {
    // Long fixtures may cross the rolling-summary threshold.
    const text=body.messages[0].content;
    if (text.includes('没有可抽的返回')) {
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({choices:[{message:{content:'{"items":[]}'}}]}));
    }
    assert.match(text,/压缩.+摘要/);
    assert.doesNotMatch(text,/独立备选|白忙一场|那就多留会儿吧/);
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify({choices:[{message:{content:'舍不得离开旧地方。'}}]}));
  }
  calls.push(body.messages);
  const output=lines.shift() || '收到。';
  const pieces=typeof output==='string' ? [output] : output.parts;
  res.setHeader('Content-Type','text/event-stream');
  for (const [i,content] of pieces.entries()) {
    const finish_reason=i===pieces.length-1 ? output.finish || 'stop' : null;
    res.write('data: '+JSON.stringify({choices:[{delta:{content},finish_reason}]})+'\n\n');
  }
  res.end('data: [DONE]\n\n');
});
const port=await listen(model);
try {
  await lab(async({api,first,db})=>{
    await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'test'});
    const pets=[first];
    for (const [roleId,name] of Object.entries({jiejie:'姐姐',gege:'格格',lulu:'噜噜',juanjuan:'卷卷',diandian:'点点',taitai:'苔苔',jingjing:'晶晶',anan:'安安',yangyang:'阳阳',didi:'滴滴',wanwan:'弯弯'}))
      pets.push((await api('pets',{roleId,name})).id);
    const preview=(question,petId=first,sessionId)=>api('prompt',{petId,sessionId,question});
    for(const content of ['最喜欢的甜点是芋泥麻薯。','我的姐姐最喜欢的甜品是布丁。','我室友最爱吃栗子。'])
      await api('memory',{intent:'remember',petId:first,scope:'shared',content});
    for(const [q,who,want] of [
      ['姐姐，我最喜欢吃什么甜点？',pets[1],'芋泥麻薯'],
      ['我喜欢吃什么甜品？',pets[1],'芋泥麻薯'],
      ['姐姐，我姐姐最喜欢的甜点是什么？',pets[1],'布丁'],
      ['我室友最爱吃什么？',pets[2],'栗子'],
    ]) {
      const p=await preview(q,who);
      assert.equal(p.reply.mode,'fact',q);
      assert.equal(p.notes.length,1,q);
      assert.ok(p.notes[0].includes(want),q);
      assert.deepEqual(p.sources,['朵朵']);
    }
    assert.deepEqual((await preview('我室友最喜欢的甜点是什么？',pets[2])).notes,[]);
    const relayed=(await api('sessions',{petId:pets[1]})).id;
    const insert=db.prepare('INSERT INTO messages(id,session_id,role,content,created_at) VALUES(?,?,?,?,?)');
    insert.run('asked-first',relayed,'user','姐姐，我最喜欢吃什么甜品？',Date.now()-300);
    insert.run('answered-first',relayed,'assistant','听朵朵说，你最喜欢芋泥麻薯。',Date.now()-200);
    const notYet=await preview('我室友呢？',pets[1],relayed);
    assert.equal(notYet.reply.mode,'fact');
    assert.deepEqual(notYet.notes,[],'知道室友爱栗子，不等于知道她最爱的甜品');
    await api('memory',{intent:'remember',petId:first,scope:'shared',content:'我的室友最喜欢的甜点是栗子蛋糕。'});
    for (const question of ['我室友呢？','@姐姐，那我室友呢？']) {
      const follow=await preview(question,pets[1],relayed);
      assert.equal(follow.reply.mode,'fact');
      assert.equal(follow.notes.length,1);
      assert.match(follow.notes[0],/栗子蛋糕/);
      assert.deepEqual(follow.sources,['朵朵']);
      assert.doesNotMatch(follow.prompt,/听朵朵说，你/);
      assert.match(follow.prompt,/刚才已说过来源/);
    }
    assert.match((await preview('我室友最喜欢吃什么甜品？',pets[1],relayed)).prompt,/听朵朵说，你/);
    db.prepare("UPDATE messages SET content=? WHERE id='answered-first'").run('听格格说，你最喜欢芋泥麻薯。');
    assert.match((await preview('那我室友呢？',pets[1],relayed)).prompt,/听朵朵说，你/);
    console.log('✓ 称呼、家人和室友区分，跨伙伴识别同义说法并保留来源');
    const seat='我每次去图书馆都坐三楼靠窗的座位。';
    const mint='我去图书馆总要带一颗薄荷糖。';
    for (const [petId,content,scope='shared'] of [
      [first,seat],[pets[1],mint,'private'],[pets[2],'我室友经常去图书馆借漫画。'],
      [first,'我家的猫叫豆包。'],[first,'我每天在操场跑步时都会听摇滚乐。'],[first,'我昨天去图书馆了。']
    ]) await api('memory',{intent:'remember',petId,content,scope});
    const home='我又来图书馆了。';
    assert.deepEqual((await preview(home,pets[1])).notes,[mint],'只提一条对方自己和姐姐说过的习惯');
    const shared=await preview(home,pets[2]);
    assert.deepEqual(shared.notes,[seat]);
    assert.deepEqual(shared.sources,['朵朵']);
    assert.deepEqual((await preview('我又到图书馆了呢。',pets[1])).notes,[mint]);
    assert.deepEqual((await preview('我家猫在玩毛线球。',pets[1])).notes,['我家的猫叫豆包。']);
    assert.deepEqual((await preview('换个话题，我家猫刚学会开门了哈哈。',pets[2])).notes,['我家的猫叫豆包。']);
    assert.deepEqual((await preview('今天在操场跑步，居然碰见老师了。',pets[2])).notes,['我每天在操场跑步时都会听摇滚乐。']);
    assert.deepEqual((await preview('我以前去图书馆一般坐哪来着？',pets[2])).notes,[seat]);
    assert.equal((await preview('我室友平时来图书馆干嘛？',pets[2])).reply.mode,'fact');
    for(const q of ['我朋友去图书馆了。','今天路过图书馆去拿快递。','我今天买了一本图书。','我家猫改名了。','图书馆的官网打不开。','我刚看了一个图书馆的视频。','今天路边一只猫冲我叫了。','别提以前的事，我又来图书馆了。','我到图书馆了，只想吐槽，先别劝我。','我不去图书馆了。'])
      assert.deepEqual((await preview(q,pets[2])).notes,[],q);
    const returned=(await api('sessions',{petId:pets[1]})).id;
    insert.run('back-home',returned,'user',home,Date.now()-300);
    insert.run('with-mint',returned,'assistant','今天也揣着薄荷糖吗？',Date.now()-200);
    assert.deepEqual((await preview('今天图书馆里人特别多。',pets[1],returned)).notes,[]);
    assert.deepEqual((await preview('我去图书馆一般带什么？',pets[1],returned)).notes,[mint]);
    const repeatSession=(await api('sessions',{petId:pets[2]})).id;
    lines.push('又去啦。听朵朵说，三楼靠窗是你的老位置。');
    assert.equal((await api('chat',{sessionId:repeatSession,content:home})).at(-1).type,'done');
    const relayedHabit=JSON.parse(calls.at(-1).at(-1).content);
    assert.deepEqual(relayedHabit.伙伴提过的事,{伙伴:'朵朵',内容:seat});
    assert.equal(relayedHabit.对方原话,home);
    const switched=(await api('sessions',{petId:pets[1]})).id;
    insert.run('mine',switched,'user','我最喜欢吃什么甜品？',Date.now()-300);
    insert.run('dessert',switched,'assistant','听朵朵说，你最喜欢芋泥麻薯。',Date.now()-200);
    lines.push('栗子蛋糕。');
    await api('chat',{sessionId:switched,content:'那室友的呢？'});
    assert.doesNotMatch(JSON.stringify(calls.at(-1)),/芋泥麻薯/,'切换对象时避免把上轮答案混入已补全的新问题');
    assert.match(calls.at(-1).at(-1).content,/室友最喜欢吃什么甜品/);
    const repeated=await preview('我去图书馆一般坐哪来着？',pets[2],repeatSession);
    assert.deepEqual(repeated.notes,[seat]);
    assert.match(repeated.prompt,/刚才已说过来源/);
    assert.doesNotMatch(repeated.prompt,/听朵朵说，你/);
    assert.match((await preview('我家的猫叫什么？',pets[2],repeatSession)).prompt,/听朵朵说，你/);
    lines.push('三楼靠窗。');
    assert.equal((await api('chat',{sessionId:repeatSession,content:'我去图书馆一般坐哪来着？'})).at(-1).type,'done');
    assert.deepEqual((await preview('谁告诉你的？',pets[2],repeatSession)).sources,['朵朵']);
    console.log('✓ 紧接着问同一条记忆不重复报来源，换事实重新交代，追问仍能查到出处');
    await api('memory',{intent:'remember',petId:pets[2],content:'我家猫叫雪球。',scope:'shared'});
    assert.deepEqual((await preview('我家猫又在拆家了。',pets[1])).notes,[],'两条不同的猫名不能随便选一个');
    await api('settings',{petId:first,memoryEnabled:false});
    assert.deepEqual((await preview(home,pets[2])).notes,[]);
    console.log('✓ 日常接话选一个贴切习惯，跨伙伴标来源，避开旁人、闲谈干扰、连续重复和已关闭记忆');
    for (const petId of pets) await api('settings',{petId,memoryEnabled:false});
    const send=async(sessionId,content,...script)=>{
      lines.push(...script);
      const events=await api('chat',{sessionId,content,replyMode:'chat'});
      assert.equal(events.at(-1).type,'done',content);
      assert.equal(lines.length,0,'本轮发言人数有误');
      return events.filter(e=>e.type==='speaker').length;
    };
    await send(relayed,'我室友呢？','是栗子蛋糕。');
    assert.match(calls.at(-1).at(-1).content,/我室友最喜欢吃什么甜品/);
    const raw=(await api('sessions/'+relayed)).messages;
    assert.equal(raw[0].content,'姐姐，我最喜欢吃什么甜品？');
    assert.equal(raw.at(-2).content,'我室友呢？');
    await send(relayed,'那我呢？','芋泥麻薯。');
    assert.match(calls.at(-1).at(-1).content,/我最喜欢吃什么甜品/);
    const quiet=(await api('sessions',{petId:first})).id;
    await send(quiet,'我带了只绣花荷包去旅行。','荷包里装了什么呀？');
    await send(quiet,'不想再听以前的事，今天到图书馆啦。','今天准备看什么呀？');
    assert.doesNotMatch(JSON.stringify(calls.at(-1)),/绣花荷包|荷包里装/);
    assert.equal((await api('sessions/'+quiet)).messages.length,4);
    console.log('✓ 明确拒绝回忆时旧消息不发给模型，原会话历史仍可查看');
    await send(relayed,'今天好热。','嗯。');
    assert.notEqual((await preview('那我呢？',pets[1],relayed)).reply.mode,'fact');
    console.log('✓ 点名后的换人追问只补全本题，换话题停止延续，历史仍是原话');
    for(const [q,mode] of [
      ['先别劝我，也别问了。','listen'],['别劝也别问。','listen'],['不用再劝啦。','listen'],['别劝，听着就好。','listen'],
      ['大周五的要赶三个作业，脑子是空的，我就想吐槽一下。','listen'],['我就是吐个槽。','listen'],
      ['我有点烦，安慰一下我。','listen'],['她说“我就是吐个槽”。','talk'],
      ['不需要你安慰我。','listen'],['你别急着帮我出主意。','listen'],
      ['她说“别劝我”，我想回一句，帮我写一下。','solve'],
      ['朋友说别劝我了。','talk'],['不用劝他了。','talk'],['我没说别劝我。','talk'],
      ['先别劝我，算了现在给我一个主意。','solve'],
      ['现在能帮我想一句怎么发给她吗？别问我问题。','solve'],
      ['别劝我了，你还记得我常去哪里吗？','fact'],
      ['好难过，别劝我，我想伤害自己。','support'],
    ]) assert.equal((await preview(q)).reply.mode,mode,q);

    const pick=(prompt,card)=>card.examples.filter(e=>prompt.includes(e.user+' → '+e.reply));
    const groupLines=new Set(), clarifications=new Set(),continuations=new Set();
    for(const petId of pets) {
      const {meta:{card}}=await api('prompt?petId='+petId);
      assert.ok(card.voice,card.name+' 缺少个人声音');
      assert.deepEqual([...new Set(card.examples.map(e=>e.scene))].sort(),
        ['clarify','daily','farewell','first','fun','joy','next','room','worry'],card.name);
      groupLines.add(card.voice.group);
      for(const [q,scene] of [
        ['舍不得这条老街，先别劝。','farewell'],
        ['我最怕明天被问进度，想关掉通知。','worry'],
        ['只想说说，我不是生气，我是有点委屈。','clarify'],
        ['先别给建议，不是因为等太久，是想和她一起听歌。','clarify'],
      ]) assert.deepEqual(pick((await preview(q,petId)).prompt,card).map(e=>e.scene),[scene],q);
      const sessionId=(await api('sessions',{petId})).id;
      const q='活动结束了，别劝我，也先别问。';
      const start=await preview(q,petId,sessionId);
      assert.equal(start.reply.noQuestions,true);
      assert.ok(start.prompt.includes(card.listening));
      assert.deepEqual(pick(start.prompt,card).map(e=>e.scene),['first']);
      await send(sessionId,q,'我会很舍不得。');
      assert.equal(calls.at(-1)[0].content,start.prompt);
      const next='我还在想，要不要把票根收好。';
      const continued=await preview(next,petId,sessionId);
      assert.equal(continued.reply.source,'carry');
      assert.deepEqual(pick(continued.prompt,card).map(e=>e.scene),['next']);
      await send(sessionId,next,'这张票真舍不得扔。');
      assert.equal(calls.at(-1)[0].content,continued.prompt);
      assert.equal(JSON.parse(calls.at(-1).at(-1).content).对方原话,next);
      continuations.add(JSON.parse(calls.at(-1).at(-1).content).输出);
      assert.deepEqual(pick((await preview('倒也不是想回去，就是习惯了。',petId,sessionId)).prompt,card).map(e=>e.scene),['next']);
      assert.equal(calls.at(-1).length,4,'示例不能变成历史消息');
      const clarify='我不是怪他们呀，我也替他们开心，只是想起自己有点难受。';
      await send(sessionId,clarify,'明白。');
      const reaction=JSON.parse(calls.at(-1).at(-1).content);
      assert.equal(reaction.对方原话,clarify);
      clarifications.add(reaction.输出);
      const help=await preview('现在给我一个建议。',petId,sessionId);
      assert.equal(help.reply.mode,'solve');
      assert.equal(help.reply.noQuestions,true);
      assert.equal(pick(help.prompt,card).length,0);
      const stop=await preview('嗯，先不聊了。',petId,sessionId);
      assert.match(stop.prompt,/收住/);
      assert.equal(pick(stop.prompt,card).length,0);
      for (const q of ['别告诉别人，我今天很难受。','我想伤害自己。','上次我说过什么？','我说错了，是明天。'])
        assert.equal(pick((await preview(q,petId)).prompt,card).length,0,q);
      for (const [q,scene] of [['哈哈哈水壶叫得像在唱歌。','fun'],['太高兴了，真的过啦！','joy'],['我家楼下新开了个小店。','daily'],['哈哈，其实特别委屈。','first']])
        assert.deepEqual(pick((await preview(q,petId)).prompt,card).map(e=>e.scene),[scene],q);
    }
    assert.equal(continuations.size,12,'连续倾听的第二轮要保留各自的接话习惯');
    assert.equal(clarifications.size,12,'澄清委屈时十二位伙伴的接话方式要区分开');
    assert.ok(!clarifications.has(undefined));
    console.log('✓ 同一句澄清，十二个不同的接话要求，用户原文保持不变');
    const gege=(await api('prompt?petId='+pets[2])).meta.card;
    for(const q of ['太人机了。','别总重复我的话。','别像客服一样回复我。','你说话像 AI，正常聊吧。','你这话说得好像广告词😂 我只是觉得可惜。','别挖苦了，他是主动帮忙的。','今天我没心情开玩笑，先别劝我。']) {
      const p=await preview(q,pets[2]);
      assert.match(p.prompt,/收起玩笑/);
      assert.equal(pick(p.prompt,gege).length,0);
    }
    for(const q of ['帮我写一句广告词。','你喜欢无人机吗？','你觉得人机交互好学吗？','我同学说他的聊天助手太人机了。','朋友说“别开玩笑”。'])
      assert.doesNotMatch((await preview(q)).prompt,/收起玩笑/,q);
    for(const q of ['我写的程序不要重复提交表单。','朋友说别总复述我的话。','人机工程课太难了。'])
      assert.doesNotMatch((await preview(q)).prompt,/收起玩笑/,q);
    const back=(await api('sessions',{petId:pets[2]})).id;
    await send(back,'我没心情开玩笑，先别劝我。','嗯。');
    assert.doesNotMatch(calls.at(-1).at(-1).content,/替朋友嘀咕/);
    assert.match((await preview('他是主动去替别人的。',pets[2],back)).prompt,/收起玩笑/);
    assert.doesNotMatch((await preview('换个话题吧，讲个笑话。',pets[2],back)).prompt,/收起玩笑/);
    assert.doesNotMatch((await preview('他是主动去替别人的。',pets[2])).prompt,/收起玩笑/);
    const exact=(await api('sessions',{petId:pets[2]})).id;
    await send(exact,'先别逗了。室友要赶公交。','还赶得上吗？');
    await send(exact,'她回来还得倒两趟车。','那得折腾一阵子。');
    assert.match(calls.at(-1).at(-1).content,/单价/);
    const price='我没说一趟一块，是一趟两块。';
    const priceCheck=await preview(price,pets[2],exact);
    assert.equal(pick(priceCheck.prompt,gege).length,0);
    await send(exact,price,'是我弄错了，是两块。');
    assert.equal(JSON.parse(calls.at(-1).at(-1).content).对方原话,price);
    const wishes=(await api('sessions',{petId:first})).id;
    await send(wishes,'要搬走了，先听我说。','要是能把这个房间带走就好了。');
    await send(wishes,'我还没搬，已经想把这面墙也带走了。','真想替你搬走啊。｜哎，连墙都舍不得了。');
    assert.match(calls.at(-1).at(-1).content,/没有做/);
    assert.doesNotMatch(calls.at(-1).at(-1).content,/异想天开/);
    assert.equal((await api('sessions/'+wishes)).messages.at(-1).content,'哎，连墙都舍不得了。');
    console.log('✓ 用户改口后不套玩笑，提醒模型不自行估价，区分想做和已做，降低连续许愿的优先级');
    const ask=(await api('sessions',{petId:first})).id;
    await send(ask,'好消息！我拿奖了。','真的呀，拿的什么奖');
    assert.match(calls.at(-1).at(-1).content,/好奇/);
    assert.match((await preview('我拿的是插画竞赛的奖。',first,ask)).prompt,/不要提问/);
    await send(ask,'插画竞赛的奖。','我想看看画。');
    assert.doesNotMatch(calls.at(-1).at(-1).content,/好奇/);
    await send(ask,'好消息，终于等到啦！先别追问。','哇！');
    assert.doesNotMatch(calls.at(-1).at(-1).content,/好奇/);
    assert.equal(groupLines.size,12);
    assert.match((await preview('现在能帮我想一句怎么发给她吗？别问我问题。')).prompt,/只给一个结果/);
    assert.match((await preview('帮我想一句怎么发给他。')).prompt,/代写/);
    const message='想发个消息告诉她我找到那本书了，帮我写一句，轻松点。';
    assert.match((await preview(message)).prompt,/代写/);
    assert.doesNotMatch((await preview('帮我写一句广告词。')).prompt,/代写/);
    const compose=(await api('sessions',{petId:first})).id;
    await send(compose,message,'你猜，我翻到咱俩以前看的那本书了。');
    assert.ok(JSON.parse(calls.at(-1).at(-1).content).代写);
    await send(back,'现在帮我想一句怎么发给他，别问我问题。','爸，我有点想你。');
    assert.match(calls.at(-1).at(-1).content,/已知事实/);
    assert.doesNotMatch(calls.at(-1).at(-1).content,/[两三]条独立备选/);
    assert.doesNotMatch((await preview('帮我想一句以上的台词。')).prompt,/只给一个结果/);
    console.log('✓ 十二位伙伴区分场合、连续倾听、改口与收尾，事实、隐私和安全场景不带角色示例');

    for (const [i,second] of ['我还想去捧场呢。','你为它忙了好久呀。','偏偏这时候改时间。','太可惜了。'].entries()) {
      const s=(await api('sessions',{petId:pets[i]})).id;
      await send(s,'盼了好久的表演延期了，先别劝我。','真没料到会这样。｜'+second);
      assert.equal((await api('sessions/'+s)).messages.at(-1).content,second);
    }
    console.log('✓ 两个合适的候选中，四个角色按各自习惯选，语气优先级低于事实和用户要求');
    for(const [msg,bad,good] of [
      ['我把酸黄瓜汁当蘸料了哈哈。','亏他想得出来。','酸的倒是对上了。'],
      ['今天我给自己挑了个新杯子。','她是真会挑。','我也爱挑杯子。'],
      ['我画的画卖出去啦！','买家已经挂到墙上了。','这回真开张啦。'],
      ['今天画完了第一张小画。','我小时候也画过一张。','第一张啊！'],
      ['我又没赶上末班车，别劝我。','半夜还淋着雨，真可怜。','差一点就好啦。'],
    ]) {
      const sessionId=(await api('sessions',{petId:first})).id;
      await send(sessionId,msg,bad+'｜'+good);
      const saved=(await api('sessions/'+sessionId)).messages.at(-1).content;
      assert.equal(saved,good,msg);
    }
    console.log('✓ 日常候选优先保持原主语，不替买家补动作或凭空添加环境');
    for (const [q,firstLine,secondLine] of [
      ['这回落选了，真烦，先别给建议。','行，不说，先让你烦着。','那一下真叫人泄气。'],
      ['我被放鸽子了，真难受。','你就自己难受去吧。','换作我也会生气。'],
      ['我想跟同桌一起告别，没等到，别劝我。','这下连个念想都没留下。','连句再见都没赶上呀。'],
      ['好不容易能一起聚聚，没聚成，别安慰我。','凑不齐就真的凑不齐了。','想见的人都约好了呀。'],
      ['我做了这么久没赶上，别安慰我。','你这下白熬了。','最想赶上的就是这回呀。'],
      ['我等着去看演出，没去成，别给建议。','演出的事先搁着。','我还盼着听你讲呢。'],
      ['我发现本子少了一张画，别支招。','那一页大概是画到一半的时候被抽走的。','唉，偏偏少了一张画。'],
      ['有点难受，先别开导我。','那座小院只剩你这一页了。','画的是你惦记的地方啊。'],
      ['还在想丢的那件东西，先别劝我。','那页是找不回来的。','还惦记着呢。'],
      ['上次的画没找到，好难受。先别劝我。','你画的那些，我看到了。','唉，好惦记那张画。'],
      ['没找到那页，心里空空的，别给建议。','小院只在那页上了。','一页纸也有惦记的人。'],
      ['难过，没能见他一面。先别安慰我。','这下不可能再见了。','好不容易盼到见面。'],
      ['还在想那杯茶，先别劝我。','咦，那是再也喝不到的那杯了。','那一口真让人惦记。'],
      ['送朋友走了，回家路上有点空落，别给建议。','他会一直记着的。','回家这段路有点长。'],
      ['今天送朋友去车站，好舍不得，别劝我。','你还特意绕回来一趟。','这次分别真让人舍不得。'],
      ['等了好久，没等到。先别开导我。','白等了这么久。','好想见的那个人呀。'],
      ['同桌突然说来不了了。只听我说。','好，先听你说。','前面那点盼头还在呢。'],
      ['我不想听建议。','好，听到了。','我不急，想说什么都行。'],
      ['我一直盼这次演出，却临时取消了。别劝我。','那你就继续失望吧。','我也舍不得这场。'],
    ]) {
      const id=(await api('sessions',{petId:pets[2]})).id;
      await send(id,q,firstLine+'｜'+secondLine);
      assert.equal((await api('sessions/'+id)).messages.at(-1).content,secondLine,q);
    }
    console.log('✓ 倾听时避开冷落、驱赶和只确认收到的回复');
    for(const text of ['去图书馆取书，晚饭吃什么好？','天凉了，明天穿啥比较合适？','到底送哪个更好呀？'])
      assert.equal((await preview(text,first)).reply.mode,'solve',text);
    assert.equal((await preview('室友问我晚餐吃什么好。',first)).reply.mode,'talk');
    assert.equal((await preview('我以前最喜欢吃什么？',first)).reply.mode,'fact');
    console.log('✓ 明确请求选择时回答问题，转述与核对事实不触发建议');
    const firstChat=(await api('sessions',{petId:pets[1]})).id;
    await send(firstChat,'楼下的铁树开花啦。','我这辈子没亲眼见过。｜开了几朵呀？');
    assert.equal((await api('sessions/'+firstChat)).messages.at(-1).content,'开了几朵呀？');
    const celebration=(await api('sessions',{petId:first})).id;
    await send(celebration,'好消息！我的画第一次入选作品展了！','换我选第一句，喊出来才够劲。｜你的画要挂出来啦，好想去看！');
    assert.equal((await api('sessions/'+celebration)).messages.at(-1).content,'你的画要挂出来啦，好想去看！');
    await send(celebration,'你看看第一句和第二句选哪个？','我选第一句。');
    assert.equal((await api('sessions/'+celebration)).messages.at(-1).content,'我选第一句。');
    console.log('✓ 分享好消息时不泄露候选选择，真实询问如何选择时仍可回答');
    const update=(await api('sessions',{petId:first})).id;
    await send(update,'六块钱买了三瓶汽水哈哈。','第一反应：六块钱换三瓶汽水，值。｜我先预定一瓶冒泡最多的！');
    assert.equal((await api('sessions/'+update)).messages.at(-1).content,'我先预定一瓶冒泡最多的！');
    console.log('✓ 日常闲聊不外显候选标签，不拿价格换算代替接话');
    const third=(await api('sessions',{petId:pets[2]})).id;
    await send(third,'才八块钱，我全拿来买烤肠了哈哈。','我替你的画不值。｜这笔买卖真划算啊。｜烤肠给我也来一根。');
    assert.equal((await api('sessions/'+third)).messages.at(-1).content,'烤肠给我也来一根。');
    await send(third,'做了两天的展板漏了我的名字。别劝我。','好，先听你说。｜两天的活白做了。｜你做的那份本来就该署名。');
    await send(third,'其实我介意的是搭档明明看过最后一版。','这事我也想不通。｜我站你这边。｜看过还漏，这下更闷了。');
    assert.deepEqual((await api('sessions/'+third)).messages.slice(-4).filter(m=>m.role==='assistant').map(m=>m.content),
      ['你做的那份本来就该署名。','看过还漏，这下更闷了。']);
    console.log('✓ 同次生成允许第三条更合适的回复胜出，优先新细节，避免贬低或空话');
    const joy=(await api('sessions',{petId:first})).id;
    for(const text of ['太开心了！我拼好了！','我今天超高兴！']) {
      await send(joy,text,'我也来庆祝！');
      assert.equal(JSON.parse(calls.at(-1).at(-1).content).口气,(await api('prompt?petId='+first)).meta.card.voice.celebrate);
    }
    const cheers=new Set(),humor=new Set();
    for (const petId of pets) {
      const id=(await api('sessions',{petId})).id;
      await send(id,'第一次有人订了我做的蛋糕！','这蛋糕总算不是垃圾了。｜我也要预定一块。');
      assert.equal((await api('sessions/'+id)).messages.at(-1).content,'我也要预定一块。');
      const {meta:{card}}=await api('prompt?petId='+petId);
      const cue=JSON.parse(calls.at(-1).at(-1).content).口气;
      assert.equal(cue,card.voice.celebrate);
      cheers.add(cue);
      await send(id,'哈哈，成品看起来好像一只大河马。','哈哈。');
      const joke=JSON.parse(calls.at(-1).at(-1).content);
      assert.equal(joke.口气,card.voice.humor);
      assert.notEqual(joke.口气,card.voice.quick);
      humor.add(joke.口气);
    }
    assert.equal(humor.size,12);
    console.log('✓ 十二位伙伴区分报喜与玩笑，按角色采用不同接话方式');
    assert.equal(cheers.size,12);
    console.log('✓ 伙伴分别回应第一次被认可，不用贬低对方的方式开玩笑');
    const leaked=(await api('sessions',{petId:first})).id;
    await send(leaked,'有人夸了我的新作品！','十来个字直接接话，真好奇了｜哪一件呀？');
    assert.equal((await api('sessions/'+leaked)).messages.at(-1).content,'哪一件呀？');
    lines.push('第一条按你的口气直接接话｜两条独立备选');
    const invalid=await api('chat',{sessionId:leaked,content:'最喜欢我上周做的那个。'});
    assert.equal(invalid.at(-1).code,'EMPTY');
    assert.doesNotMatch(JSON.stringify(invalid),/独立备选|按你的口气/);
    assert.equal((await api('sessions/'+leaked)).messages.at(-1).role,'user');
    console.log('✓ 不发送或保存候选中回显的格式指令，两条都无效时允许用户重试');
    const warm=(await api('sessions',{petId:pets[2]})).id;
    await send(warm,'第一次有人买了我做的陶杯！','那人眼睛倒不瞎。｜杯子可算有新家了。');
    assert.equal((await api('sessions/'+warm)).messages.at(-1).content,'杯子可算有新家了。');
    console.log('✓ 日常第一句避开编造的线下经历和拿人开涮，允许真诚的提问');
    for (const content of ['天气真好，今天想出去走一圈。','心里有点不舒服，先别给我建议。']) {
      lines.push({parts:['我在听。','你继续。']});
      const spoken=await api('chat',{sessionId:warm,content,readAloud:true});
      assert.equal(spoken.at(-1).type,'done');
      assert.deepEqual(spoken.filter(e=>e.type==='delta').map(e=>e.text),['我在听。','你继续。']);
      assert.doesNotMatch(calls.at(-1).at(-1).content,/独立备选|全角｜/);
    }
    console.log('✓ 自动朗读的日常消息和倾听回复都能逐句送到浏览器，不等待候选')
    await send(firstChat,'我拿了二十元稿费，够我开心一天哈哈。','这钱够买三支笔了。｜我也来沾点喜气。');
    assert.equal((await api('sessions/'+firstChat)).messages.at(-1).content,'我也来沾点喜气。');
    const casual=(await api('sessions',{petId:first})).id;
    await send(casual,'刚刚我给阳台上的花松了土。','我也想看。');
    await send(casual,'花盆下面居然有一只蜗牛。','花盆下面居然有蜗牛。｜它倒挺会挑地方的。');
    assert.equal((await api('sessions/'+casual)).messages.at(-1).content,'它倒挺会挑地方的。');
    await send(casual,'你觉得我该怎么照顾它？','先别动它。');
    assert.doesNotMatch(calls.at(-1).at(-1).content,/[两三]条独立备选/);
    console.log('✓ 简短续聊优先新反应，提问走常规回答，不暴露备选');
    const {meta:{card}}=await api('prompt?petId='+first);
    const direct=(await api('sessions',{petId:first})).id;
    const sample=pick((await preview('路边有家小店。')).prompt,card)[0];
    await send(direct,'路边有家小店。',sample.reply+'呀');
    const later=(await preview('后来它还开了分店。',first,direct)).prompt;
    assert.ok(!later.includes(sample.reply),'避免重复刚说过的近似示例');
    await send(direct,'后来它还开了分店。',sample.reply+'啦');
    assert.match((await preview('旁边还有一家。',first,direct)).prompt,/连着/);
    assert.ok((await preview('路边有家小店。')).prompt.includes(sample.reply),'其他会话不受影响');
    const history=(await api('sessions/'+direct)).messages;
    assert.equal(history.length,4);
    assert.equal(history[0].content,'路边有家小店。');
    const listening=(await api('sessions',{petId:first})).id;
    for(const [input,parts,want] of [
      ['这周一直找实习，有点委屈，别问。',['改简历那阵子你熬到几点，都记着呢。｜我也盼着快有好消息。'],'我也盼着快有好消息。'],
      ['我其实怕他们聊这事。',['晚上那半小时最难熬。｜这事搁我也发愁。'],'这事搁我也发愁。'],
      ['我不是怪他，我就是有点委屈。',['还非得挑自己毛病。｜我知道你是替他着想。'],'我知道你是替他着想。'],
      ['我怕要是见了面会说错话，先别劝我。',['见完面果然说错话了。｜还没见面就紧张了啊。'],'还没见面就紧张了啊。'],
      ['我还挺想念那家店的，别问了。',['是不是还想再去一次｜唉，那家店啊。'],'唉，那家店啊。'],
      ['我还有点舍不得，别劝也别问。',['那就多留会儿吧。','｜','换我也舍不得走。'],'换我也舍不得走。'],
      ['门边那块牌子还在呢。',['换我也舍不得走啊。|','我有点想看看它了。'],'我有点想看看它了。'],
      ['我昨天悄悄拍了一张。',['A. 我昨天悄悄拍了一张。','\nB. 原来你也偷偷留了一份呀。'],'原来你也偷偷留了一份呀。'],
      ['我又翻出来看了，不用劝。',['那张我也好奇。｜','想再说说吗？'],'那张我也好奇。'],
      ['先不说别的，我只想吐槽。',['回一句也行。'],'回一句也行。'],
      ['我有点烦，先别劝。',['留着就留着，不用急着改。｜我也想多留几天。'],'我也想多留几天。'],
      ['我其实有点想家。',['就让它留在那里。｜要是能见一面就好了。'],'要是能见一面就好了。'],
      ['一下午都在赶这个，先别劝。',['这不就白忙一场。｜啊，我还盼着能赶上呢。'],'啊，我还盼着能赶上呢。'],
      ['他是主动去替别人的。',['想想这五天挺难熬的。｜替班是件好事，我也盼着他早点回来。'],'替班是件好事，我也盼着他早点回来。'],
      ['好吧。',['真想早点见到他。｜要不要打个电话？'],'真想早点见到他。'],
      ['我是有点失落。',['真想替你去上班。｜难怪你惦记他呢。'],'难怪你惦记他呢。'],
      ['原来都写了这么久了，先别劝我。',['光听你说我心里也跟着沉了一下。｜我都舍不得催你。'],'我都舍不得催你。'],
      ['我还惦记那个小卖部，别劝我。',['那个小卖部，关了怪可惜。｜我还想和你逛呢。'],'我还想和你逛呢。'],
      ['真有点舍不得，先别支招。',['就多磨蹭一会儿呗。｜真想再看一次。'],'真想再看一次。'],
      ['离别的时候真的好难受。',['到路口那几百米，走得慢一点也正常。｜我都还没想好怎么告别。'],'我都还没想好怎么告别。'],
      ['我甚至想把文件改名，先别劝。',['文件名先别动，动了就真放弃了。｜改名字这念头，听着怪心酸的。'],'改名字这念头，听着怪心酸的。'],
      ['我就想吐个槽，不用给建议。',['先慢慢磨蹭着走就行。｜多待一秒也舍不得走。'],'多待一秒也舍不得走。'],
      ['没登台，有点失落，先别劝我。',['这么久的排练全白搭了。｜我还盼着你能上台呢。'],'我还盼着你能上台呢。'],
      ['我想让她看一眼，先别劝。',['这份心我记着了。｜你还惦记她啊。'],'你还惦记她啊。'],
      ['我有点舍不得。别安慰我。',['慢慢来就好。｜啊，这就要告别了。'],'啊，这就要告别了。'],
      ['改了好几天，还是没被选上。',['你眼睛都熬红了。｜还盼着这回能中呢。'],'还盼着这回能中呢。'],
      ['我今天有点难过。',['你之前跟我说过你熬夜到很晚。｜唉，真想给你个抱抱。'],'唉，真想给你个抱抱。'],
      ['我有点失落。',['我一直记着呢。｜有点替你可惜。'],'有点替你可惜。'],
      ['我还有点想念那里。',['我还想陪你去那里。｜你的感受我能理解。'],'我还想陪你去那里。'],
    ]) {
      const count=calls.length;
      lines.push({parts});
      const events=await api('chat',{sessionId:listening,content:input});
      assert.equal(events.at(-1).type,'done',input);
      assert.equal(calls.length-count,1);
      assert.equal(events.filter(e=>e.type==='delta').map(e=>e.text).join(''),want);
      assert.equal((await api('sessions/'+listening)).messages.at(-1).content,want);
    }
    lines.push({parts:['未完成的候选｜','另一个半句'],finish:'length'});
    const broken=await api('chat',{sessionId:listening,content:'又有点难过，先听我说。'});
    assert.equal(broken.at(-1).code,'TRUNCATED');
    assert.doesNotMatch(JSON.stringify(broken),/未完成的候选|另一个半句/);
    assert.doesNotMatch(JSON.stringify((await api('sessions/'+listening)).messages),/未完成的候选|另一个半句/);
    console.log('✓ 倾听单次请求，按建议、反问、复述和近期回复筛选，草稿及截断内容不出现在事件流或历史');
    for(const q of ['先别劝我，有点难过，这件事请只留在这里，别告诉别人。','我想伤害自己。','我喜欢什么甜点？','帮我想一句发给同学的话。','先不聊了。']) {
      await send(direct,q,'收到。');
      assert.doesNotMatch(calls.at(-1).at(-1).content,/[两三]条独立备选/,q);
    }
    await api('pets/'+first,{persona:'用平静的语气，少用拟声词。'},'PATCH');
    const own=(await preview('好开心，终于等到啦！')).prompt;
    assert.match(own,/用平静的语气/);
    assert.equal(pick(own,card).length,0);
    await send(direct,'先别劝我，听我说。','我在。');
    assert.doesNotMatch(calls.at(-1).at(-1).content,/[两三]条独立备选/);
    console.log('✓ 近似示例降重只读本会话，原文和自定义语气保留');

    const room=(await api('sessions',{members:pets.slice(0,4)})).id;
    assert.equal(await send(room,'你们自己聊聊，假如海底有一家书店。','我想当海星书签。｜2','那得给你留个缝。｜3','借书得连你一起借。｜4','按时还我。｜0'),4);
    for(const [i,call] of calls.slice(-4).entries()) {
      const {meta:{card}}=await api('prompt?petId='+pets[i]);
      assert.ok(call[0].content.includes(card.voice.group));
      if(!i) assert.match(call[0].content,/用平静的语气/);
      else assert.doesNotMatch(call[0].content,/用平静的语气/);
      assert.doesNotMatch(JSON.stringify(call),/分店/);
      if(i) assert.match(call[0].content,/刚才说话的是/);
    }
    assert.equal(await send(room,'别劝我，也别问了。','好。'),1);
    assert.equal(await send(room,'还有一件事。','在听。'),1);
    assert.equal(await send(room,'到这里吧，先不聊了。','好，晚安。'),1);
    assert.match(calls.at(-1)[0].content,/收住/);
    console.log('✓ 伙伴按各自习惯接话，不串角色和私聊内容，倾听与暂停不接龙');
  });
} finally { model.close(); }
