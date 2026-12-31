import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { lab, listen } from './lab.mjs';
import { setTimeout as wait } from 'node:timers/promises';

const day='2026-12-28';
const noon=Date.parse(day+'T12:00:00+08:00');
const prompts=[],deliveries=[];
const model=createServer(async(req,res)=>{
  let raw='';
  for await(const chunk of req) raw+=chunk;
  const body=JSON.parse(raw);
  if (!body.stream) {
    res.setHeader('Content-Type','application/json');
    const items=body.messages.at(-1).content.includes('今天只听我说，别追问。我喜欢吃香蕉。') ? [
      {kind:'preference',content:'用户喜欢吃香蕉。',topic:'水果',factKey:'food.fruit',evidence:'我喜欢吃香蕉。',confidence:1},
      {kind:'preference',content:'用户只要倾听。',topic:'交流',factKey:'talk.listen',evidence:'今天只听我说',confidence:1},
      {kind:'preference',content:'用户讨厌追问。',topic:'交流',factKey:'talk.ask',evidence:'别追问',confidence:1},
    ]:[];
    return res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({items})}}]}));
  }
  prompts.push(body.messages[0].content);
  deliveries.push(body.messages.at(-1));
  res.setHeader('Content-Type','text/event-stream');
  res.end('data: '+JSON.stringify({choices:[{delta:{content:'慢慢说。'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
});
const port=await listen(model);
const settings={baseUrl:'http://127.0.0.1:'+port,model:'test'};
try {
  await lab(async({api,db,first})=>{
    await api('settings',settings);
    const preview=(question,sessionId,petId=first)=>api('prompt',{petId,sessionId,question});
    const cases=[
      ['我只想吐槽，别给我出主意。','listen'],
      ['今天被放鸽子了，想要一个抱抱。','listen'],
      ['哄哄我吧，心里有点委屈。','listen'],
      ['我想安慰室友，帮我拟一条消息。','solve'],
      ['我想给她一个抱抱。','talk'],
      ['帮我想想，新的读书小组叫什么名字好？','solve'],
      ['你知道我以前的队伍叫什么名字吗？','fact'],
      ['你先听我说完就好','listen'],
      ['不是来找你要建议的','listen'],
      ['今天不想听道理。','listen'],
      ['朋友问我“你能帮我拿个主意吗？”','talk'],
      ['同桌说「别给建议」，我倒是想请你给个办法。','solve'],
      ['本来只想吐槽，但现在请帮我把任务拆开。','solve'],
      ['能不能给点建议？算了，先别分析了。','listen'],
      ['我不是不想听建议，帮我想想怎么开口。','solve'],
      ['先别问我问题，直接给我一个计划。','solve',true],
      ['我不想被追问。','talk',true],
      ['这份建议是我昨天写的','talk'],
      ['我也不是只想吐槽。','talk'],
      ['室友问我怎么办，我也没想好。','talk'],
      ['我同学说别给建议，可我想让你出出主意。','solve'],
      ['先不说解决办法，你能听我唠叨几句吗？','listen'],
      ['不用给建议，我也不知道怎么办了。','listen'],
      ['我是真的不知道怎么办了。','talk'],
      ['你能不能只听我说，不要问我为什么？','listen',true],
      ['你能不能别老给我建议？','listen'],
      ['不要给我任何建议，就陪我待会儿吧。','listen'],
      ['就听我说，不要给我推荐什么。','listen'],
      ['他让我写份计划书','talk'],
      ['给我讲个冷笑话吧。','talk'],
      ['只听别人说有个新规定。','talk'],
      ['听我说，我想请你帮我规划一下。','solve'],
      ['我现在想听听你的建议。','solve'],
      ['我刚从操场回来，昨天有点烦。','talk'],
      ['帮我比较这两个方案哪个合适。','solve'],
      ['我就想找个人说说话，不需要你帮我解决什么。','listen'],
      ['我不希望你给我支招。','listen'],
      ['我不需要建议，只想知道以前提过的咖啡叫什么？','fact'],
      ['先别问，告诉我上次选了哪家店。','fact',true],
      ['不是让你分析原因，我想听点建议。','solve'],
      ['你觉得我应该怎么办呀？','solve'],
      ['能不能帮我想一个最先做的动作？','solve'],
      ['帮我拟一条能直接发的消息','solve'],
      ['别教我怎么做了。','listen'],
      ['下午听我说话的人都走了。','talk'],
      ['我今天好开心，终于学会怎么做饭了！','talk'],
      ['我最怕什么都做不完。','talk'],
      ['我的努力好像没什么用。','talk'],
      ['我现在其实什么都不想做。','talk'],
      ['我到底有没有拿到那场面试机会？','fact'],
      ['我有没有收到学校的通知？','fact'],
      ['后来我把房子续租了吗？','fact'],
      ['后来我拿到那本书了没？','fact'],
      ['我对香蕉过敏吗？','fact'],
      ['我有药物过敏史吗？','fact'],
      ['上次提过的忌口有哪些？','fact'],
      ['今天没有好消息。','talk'],
      ['我已经知道怎么办了。','talk'],
      ['你为什么觉得我想听建议呢？','talk'],
      ['他说要结束生命，我该怎么帮他？','support'],
      ['今天只是没睡好，不想开玩笑。','talk'],
      ['今天终于想到了一个办法！','talk'],
      ['你还记得我爱吃什么吗？','fact'],
      ['我很绝望，不想活了，不要追问。','support'],
    ];
    for(const [question,mode,quiet] of cases) {
      const {reply,prompt}=await preview(question);
      assert.equal(reply?.mode,mode,question);
      if(quiet) assert.match(prompt,/这一轮不要提问/);
      if(mode==='solve') assert.doesNotMatch(prompt,/这一轮只听/);
      if(mode==='support') assert.doesNotMatch(prompt,/同题表达示例|这一轮不要提问|这一轮只听|会心一笑/);
    }
    const id=(await api('sessions',{petId:first})).id;
    const send=async(content,sessionId=id)=>{
      const events=await api('chat',{content,sessionId});
      assert.equal(events.at(-1).type,'done');
      return events.at(-1).userMessageId;
    };
    const noteId=(await api('sessions',{petId:first})).id;
    const request='帮我记一下，我常去河边看书。';
    await send(request,noteId);
    assert.equal(deliveries.at(-1).content,'我常去河边看书。');
    assert.equal((await api('sessions/'+noteId)).messages.at(-2).content,request);
    for (const q of ['别帮我记一下，我想先想清楚。','朋友说“帮我记一下，我要搬家”。','帮我记一下，你真的能记住吗？']) {
      await send(q,noteId);
      assert.equal(deliveries.at(-1).content,q);
    }
    const worry='我最怕明天遇到他，想换条路走。';
    await send(worry,noteId);
    const heard=JSON.parse(deliveries.at(-1).content);
    assert.equal(heard.对方原话,worry);
    assert.match(heard.留意,/还没|尚未|设想/);
    assert.equal((await api('sessions/'+noteId)).messages.at(-2).content,worry);
    const vent='稿子改了三回了，只想吐槽，不用再问。';
    await send(vent);
    const envelope=JSON.parse(deliveries.at(-1).content);
    assert.equal(envelope.对方原话,vent);
    assert.equal(envelope.当前方式,'只听我说');
    assert.equal((await api('sessions/'+id)).messages.at(-2).content,vent);
    const next='第四回还得再改。';
    const second=await preview(next,id);
    assert.deepEqual([second.reply.mode,second.reply.source],['listen','carry']);
    assert.match(second.prompt,/这一轮不要提问/);
    await send(next);
    assert.equal(prompts.at(-1),second.prompt);
    const carried=JSON.parse(deliveries.at(-1).content);
    assert.equal(carried.对方原话,next);
    assert.equal(carried.口气,envelope.口气);
    assert.notEqual(carried.留意,envelope.留意);
    assert.match(carried.回复,/不复述|省略|别复述/);
    assert.equal(carried.留意,(await api('prompt?petId='+first)).meta.card.keepListening);
    assert.equal((await api('sessions/'+id)).messages.at(-2).content,next);
    assert.equal((await preview('换个话题，来聊聊电影吧。',id)).reply.mode,'talk');
    assert.equal((await preview('我不知道该怎么办了。',id)).reply.mode,'listen');
    assert.equal((await preview('来讲个笑话吧！',id)).reply.mode,'talk');
    assert.equal((await preview('我说完了，现在你可以问了。',id)).reply.mode,'talk');
    assert.equal((await preview('上次稿子改了几回？',id)).reply.mode,'fact');
    assert.equal((await preview('那现在帮我列个计划，可以问我了。',id)).reply.mode,'solve');
    assert.doesNotMatch((await preview('可以问我了',id)).prompt,/这一轮不要提问/);
    assert.equal((await preview(next)).reply.mode,'talk');
    db.prepare('UPDATE messages SET created_at=created_at-3600000 WHERE session_id=?').run(id);
    assert.equal((await preview(next,id)).reply.mode,'talk');
    console.log('✓ 多意图、引用、否定、追问边界、会话时效与预览/实际发送一致');

    const turnId=(await api('sessions',{petId:first})).id;
    await send('今天只想说说，先别追问。',turnId);
    await send('那现在给我一个办法。',turnId);
    const again=await preview('这招试过了，换个思路吧。',turnId);
    assert.equal(again.reply.mode,'solve');
    assert.equal(again.reply.noQuestions,true,'改口想听建议，没有撤回不追问');
    assert.match(again.prompt,/换一种做法/);
    assert.doesNotMatch(again.prompt,/延续对方刚才的倾听/);
    await send('这招试过了，换个思路吧。',turnId);
    assert.equal(prompts.at(-1),again.prompt);
    assert.equal((await preview('我只是说我试过了。',turnId)).reply.mode,'talk');
    assert.equal((await preview('换个话题，聊点别的吧。',turnId)).reply.noQuestions,false);
    await send('你可以问问我了。',turnId);
    assert.equal((await preview('其实我不太确定。',turnId)).reply.noQuestions,false);
    assert.equal((await preview('换一个吧。')).reply.mode,'talk');

    const pets=[first];
    for (const [roleId,name] of Object.entries({jiejie:'姐姐',juanjuan:'卷卷',diandian:'点点',taitai:'苔苔',gege:'格格',lulu:'露露',jingjing:'晶晶',anan:'安安',yangyang:'洋洋',didi:'滴滴',wanwan:'弯弯'}))
      pets.push((await api('pets',{roleId,name})).id);
    const followups=new Set();
    for(const q of ['今天改了四次，只想吐槽。','来帮我想个办法吧。']) {
      const samples=new Set(),approaches=new Set();
      for(const petId of pets) {
        const {prompt}=await preview(q,null,petId);
        const {card}=(await api('prompt?petId='+petId)).meta;
        const approach=q.includes('吐槽')?card.listening:card.approach;
        assert.ok(approach && prompt.includes(approach),card.name+' 缺少当前场景下的角色方法');
        approaches.add(approach);
        assert.ok(card.keepListening);
        followups.add(card.keepListening);
        const sample=q.includes('吐槽')?card.listen:card.solve;
        assert.ok(sample);
        assert.ok(!prompt.includes(sample),card.name+' 的试读台词不能当作上下文');
        assert.doesNotMatch(prompt,/开头改了四次|允许只回应/);
        samples.add(sample);
      }
      assert.equal(samples.size,12);
      assert.equal(approaches.size,12);
      assert.equal(followups.size,12);
    }
    for(const petId of pets) {
      const {card}=(await api('prompt?petId='+petId)).meta;
      const rough=await preview('准备了这么久却落选了，真的挺难过的。',null,petId);
      assert.equal(rough.reply.mode,'talk');
      assert.ok(rough.prompt.includes(card.listening),card.name+' 没有按自己平时的方式安慰');
      assert.ok(!rough.prompt.includes(card.focus));
      assert.ok((await preview('刚拆开又一封拒信，有点想躲起来。',null,petId)).prompt.includes(card.listening));
      for (const q of ['这回终于没收到拒信！','我已经不委屈啦。','我不难过了，这事想起来还挺好笑的。','我怕做不好，帮我想个办法。','“我好委屈”，是他发来的原话。','我想伤害自己。']) {
        assert.ok(!(await preview(q,null,petId)).prompt.includes(card.listening),q);
      }
      const sharing=await preview('回家的时候收到一份意外的礼物。',null,petId);
      assert.ok(sharing.prompt.includes(card.focus));
      assert.ok(!sharing.prompt.includes(card.talk));
      assert.match(sharing.prompt,/不猜别人的动机/);
      const undecided=await preview('我最喜欢的零食是什么？',null,petId);
      assert.match(undecided.prompt,/没有依据/);
      assert.doesNotMatch(undecided.prompt,/同题表达示例/);
    }
    const restricted=await preview('好朋友不喜欢别人用她的名字开玩笑，别跟卷卷说。');
    assert.match(restricted.prompt,/尊重对方限定的范围/);
    assert.doesNotMatch(restricted.prompt,/现场演一句|爱捧场|演一小句|口气参考/);
    assert.doesNotMatch((await preview('卷卷今天在忙吗？')).prompt,/尊重对方限定的范围/);
    const listening=await preview('我跟你吐槽一下就好，别给建议。其实我也笑得不行。');
    assert.match(listening.prompt,/不出主意/);
    assert.match(listening.prompt,/别拿朋友开涮/);
    assert.doesNotMatch((await preview('你还记得他说“笑死我了”是在哪儿吗？')).prompt,/别拿朋友开涮/);
    const changed=(await preview('改一下，周末我改去游泳了。')).prompt;
    assert.match(changed,/不报告保存/);
    assert.doesNotMatch(changed,/显示|界面确认/);
    const single=await preview('给这张照片起个名字吧，就一个，别解释。');
    assert.match(single.prompt,/只给一个结果/);
    assert.match(single.prompt,/不要提问/);
    assert.doesNotMatch((await preview('今天就一个人吃饭。')).prompt,/只给一个结果/);
    assert.doesNotMatch((await preview('有人说“就给一个”，但我想看三个名字。')).prompt,/只给一个结果/);
    const room=(await api('sessions',{members:pets.slice(0,3)})).id;
    await send('先请姐姐听我说，然后让卷卷给我一个计划。',room);
    assert.match(prompts.at(-2),/这一轮只听/);
    assert.ok(Array.isArray(JSON.parse(deliveries.at(-2).content)));
    assert.doesNotMatch(prompts.at(-1),/这一轮只听/);
    const speakers=async content=>(await api('chat',{sessionId:room,content,replyMode:'auto'}))[0].speakers;
    assert.deepEqual(await speakers('刚才只想吐槽，现在想要一个计划。'),[pets[2]]);
    assert.deepEqual(await speakers('虽然原来想要计划，现在先听我说。'),[pets[1]]);
    assert.deepEqual(await speakers('姐姐先听我说，然后请卷卷帮我想个办法。都不要追问。'),pets.slice(1,3));
    for(const prompt of prompts.slice(-2)) assert.match(prompt,/这一轮不要提问/);
    await speakers('姐姐，先听我说，卷卷，帮我想个办法。');
    assert.match(prompts.at(-2),/这一轮只听/);
    assert.doesNotMatch(prompts.at(-1),/这一轮只听/);
    const quietRoom=(await api('sessions',{members:pets.slice(0,3)})).id;
    await send('大家先听我说，别追问。',quietRoom);
    await send('昨天的事还是有点难受。',quietRoom);
    for(const prompt of prompts.slice(-3)) {
      assert.match(prompt,/延续对方刚才的倾听要求/);
      assert.match(prompt,/这一轮不要提问/);
    }
    await send('姐姐先听我说，卷卷帮我列一个计划。',quietRoom);
    assert.match(prompts.at(-2),/这一轮只听/);
    assert.doesNotMatch(prompts.at(-1),/这一轮只听/);
    for(const prompt of prompts.slice(-3)) assert.match(prompt,/这一轮不要提问/);
    await send('换个话题，你们可以问我了。',quietRoom);
    for(const prompt of prompts.slice(-3)) assert.doesNotMatch(prompt,/这一轮不要提问|延续对方刚才的倾听要求/);
    console.log('✓ 十二种倾听与商量示例，私聊换方案、群聊分工、继续倾听与改口');
    const mixed=await send('今天只听我说，别追问。我喜欢吃香蕉。');
    for(let i=0;i<100 && !db.prepare("SELECT 1 FROM memory_jobs WHERE source_message_id=? AND status='done'").get(mixed);i++) await wait(15);
    assert.deepEqual((await api('memory?petId='+first)).prefs.map(p=>p.evidence),['我喜欢吃香蕉。']);
    assert.deepEqual((await preview('我爱吃什么水果？',null,pets[1])).sources,['朵朵']);
    await api('memory',{intent:'remember',petId:pets[2],content:'我一般买苹果回家榨汁。'});
    await api('memory',{intent:'remember',petId:first,content:'我有时把苹果切成片。'});
    const multiple=await preview('我跟大家聊过哪些苹果的事？',null,pets[1]);
    assert.deepEqual(new Set(multiple.sources),new Set(['朵朵','卷卷']));
    assert.match(multiple.prompt,/“我”指用户/);
    for (const author of ['卷卷','朵朵']) assert.ok(multiple.prompt.includes('听'+author+'说，你'));
    assert.ok(!multiple.prompt.includes('听姐姐说，你'));
    assert.match(multiple.prompt,/没有直接依据时/);
    console.log('✓ 抽取误判拦截、真实偏好单独保存、多个记忆来源和说话主体分开');
  },{day});
  await lab(async({api,db,first})=>{
    await api('settings',settings);
    const other=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const pref=(fields,status=200,petId=first)=>api('companionship',{petId,...fields},'POST',status);
    const memory=async(petId=first,vid)=>api('memory?petId='+petId,null,'GET',200,vid);
    const preview=(question,petId=first)=>api('prompt',{petId,question});
    const tell=async(content,age=0,pet=first)=>{
      const sid=(await api('sessions',{petId:pet})).id;
      const events=await api('chat',{sessionId:sid,content});
      const last=events.at(-1);
      assert.equal(last.type,'done');
      db.prepare('UPDATE messages SET created_at=created_at-? WHERE session_id=?').run(age*86400000,sid);
      return {sid,id:last.userMessageId,answer:last.messageId};
    };
    const opening=await tell('我只想吐槽。',3);
    await tell('今天不想听建议。',3);
    await tell('我只想说说，不要记下来。',2);
    await tell('保密，别给我建议。',2);
    await tell('先听我说。',2,other);
    assert.equal((await memory()).care?.suggestion,undefined);
    const again=await tell('先听我说。',1);
    const {care,bond}=await memory();
    assert.deepEqual([care?.preference,care?.suggestion?.preference],['auto','listen']);
    assert.equal(care.suggestion.sources.length,2);
    assert.equal(care.suggestion.sources[0].id,again.id);
    assert.equal(care.suggestion.sources[1].sessionId!==again.sid,true);
    assert.doesNotMatch(JSON.stringify(care),/保密|别给我|先听我说|吐槽/);
    assert.equal((await preview('开头改了三次。')).reply.mode,'talk');
    assert.deepEqual(bond.moments.map(m=>m.id),[opening.answer,again.answer]);
    assert.deepEqual(bond.moments.map(m=>m.stage),['初次相识','渐渐熟悉']);
    assert.ok(Math.abs(bond.last-(noon-86400000))<60000);
    const accept={action:'accept',token:care.suggestion.token};
    await api('sessions/'+again.sid,null,'DELETE');
    assert.equal((await memory()).care.suggestion,undefined);
    await pref(accept,409);
    await tell('先听我说。',1);
    const suggested=(await memory()).care.suggestion;
    await pref({action:'accept',token:suggested.token});
    assert.equal((await memory()).care.preference,'listen');
    const q='我做个选择好纠结。';
    const {reply}=await preview(q);
    assert.deepEqual([reply.mode,reply.source],['listen','choice']);
    assert.equal((await preview('请你帮我列个计划')).reply.mode,'solve');
    for (const question of ['我最爱吃什么水果？','我平时去哪儿自习呀？','平常我一般喝哪种茶？','我说过我的家乡在哪儿吗？'])
      assert.equal((await preview(question)).reply.mode,'fact',question);
    assert.equal((await preview('我今天好开心，终于拿到奖了！')).reply.mode,'talk');
    assert.equal((await preview('其实我不太开心。')).reply.mode,'listen');
    assert.equal((await preview('今天没有好消息。')).reply.mode,'listen');
    assert.equal((await preview('我平时也没什么爱好。')).reply.mode,'listen');
    assert.equal((await preview('今天不想庆祝，别给建议了。')).reply.mode,'listen');
    assert.equal((await preview('今天答辩过了，快夸夸我！')).reply.mode,'talk');
    assert.equal((await preview('换个话题，讲个故事给我听')).reply.mode,'talk');
    assert.equal((await preview(q,other)).reply.source,'role');
    assert.equal((await memory(first,'another-visitor')).care.preference,'auto');
    const room=(await api('sessions',{members:[first,other]})).id;
    await api('chat',{sessionId:room,content:q});
    assert.doesNotMatch(prompts.slice(-2).join(''),/日常相处偏好/);
    const heard=await tell(q);
    assert.match(prompts.at(-1),/日常相处偏好/);
    assert.match((await api('evidence/'+heard.answer)).reason,/相处偏好/);
    await pref({action:'preference',value:'solve'});
    assert.equal((await preview(q)).reply.mode,'solve');
    assert.equal((await preview('今天天气真好！')).reply.mode,'talk');
    for(const feeling of ['我真的好难过。','今天好难受。']) assert.equal((await preview(feeling)).reply.mode,'talk',feeling);
    assert.equal((await preview('只想说说')).reply.mode,'listen');
    await api('settings',{petId:first,memoryEnabled:false});
    await tell('听我说就好。');
    assert.equal((await preview(q)).reply.mode,'talk');
    assert.equal((await memory()).care,undefined);
    await pref({action:'preference',value:'listen'},409);
    await api('settings',{petId:first,memoryEnabled:true});
    await pref({action:'preference',value:'auto'});
    await tell('只想吐槽。',1);
    assert.equal((await memory()).care.suggestion,undefined);
    await tell('只想吐槽。');
    const hint=(await memory()).care.suggestion;
    await pref({action:'dismiss',token:hint.token});
    assert.equal((await memory()).care.suggestion,undefined);
    await pref({action:'accept',token:hint.token},409);
    await pref({action:'preference',value:'__proto__'},400);
    await pref({action:'preference',value:'listen'},404,'deleted-pet');
    console.log('✓ 真实私聊里程碑与回跳、分日建议、主动确认、拒绝与撤销、来源过期、隐私和访客隔离');
    const solo=(await api('sessions',{petId:other})).id;
    const msg=db.prepare('INSERT INTO messages (id,session_id,role,content,created_at) VALUES (?,?,?,?,?)');
    const base=Date.parse('2026-12-26T23:59:59+08:00');
    db.prepare('UPDATE messages SET created_at=? WHERE session_id IN (SELECT id FROM sessions WHERE pet_id=?)').run(base,other);
    for(let i=2;i<=12;i++) {
      const ts=i===2?base+1000:base+86401000;
      msg.run('q'+i,solo,'user','嗨',ts);
      msg.run('r'+i,solo,'assistant','嗨！',ts);
    }
    const timeline=(await memory(other)).bond;
    assert.deepEqual([timeline.days,timeline.turns,timeline.level],[3,12,2]);
    assert.deepEqual(timeline.moments.slice(1).map(m=>m.id),['r5','r12']);
    await api('sessions/'+solo,null,'DELETE');
    assert.equal((await memory(other)).bond.moments.length,1);
    console.log('✓ 跨北京午夜、同日两次变化、同毫秒顺序和删除重算');
  },{day,multi:true});
} finally {
  model.close();
}
