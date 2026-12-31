import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { lab, listen } from './lab.mjs';

const prompts=[];
let interrupt=false;
const mock=createServer(async(req,res)=>{
  let input='';
  for await(const data of req) input+=data;
  const body=JSON.parse(input);
  const prompt=body.messages[0].content;
  prompts.push(prompt);
  const cut=interrupt && prompt.includes('你的名字是「卷卷」');
  if(cut) interrupt=false;
  res.setHeader('Content-Type','text/event-stream');
  res.end('data: '+JSON.stringify({choices:[{delta:{content:'听你说。'},finish_reason:cut?'length':'stop'}]})+
    '\n\ndata: '+JSON.stringify({choices:[],usage:{prompt_tokens:33,completion_tokens:4}})+'\n\ndata: [DONE]\n\n');
});
const port=await listen(mock);
try {
  await lab(async({api,db,first})=>{
    const sister=(await api('pets',{name:'姐姐',roleId:'jiejie'})).id;
    const action=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const members=[first,sister,action];
    const room=(await api('sessions',{members})).id;
    await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'unit-test'});
    const send=(content,patch={})=>api('chat',{sessionId:room,content,replyMode:'auto',...patch});
    const speakers=events=>events.filter(e=>e.type==='speaker').map(e=>e.speakerId);
    const cases=[
      ['姐姐，今天能不能只有你回我？',[sister]],
      ['我今天有点累，只要一个人听我说就好。',[sister]],
      ['不用给建议，别追问，听我说就好。',[sister]],
      ['帮我列一个可执行的小计划。',[action]],
      ['接着说。',[action]],
      ['逗我笑笑吧',[first]],
      ['@卷卷，帮我看看。',[action]],
      ['今天跟姐姐去吃饭了，帮我拆成三个步骤吧。',[action]],
      ['我想听听大家的意见。',members],
      ['你们每个人都说一句吧',members],
      ['我想听两个不同的角度。',[first,sister]],
      ['先请姐姐安慰我，然后让卷卷帮我计划。',[sister,action]],
      ['大家都说说吧。',[sister],{targetId:sister}],
      ['姐姐，你说呢？',members,{replyMode:'all'}],
    ];
    const start=prompts.length;
    for(const [q,expected,patch] of cases) {
      const events=await send(q,patch);
      assert.equal(events.at(-1).type,'done');
      assert.deepEqual(speakers(events),expected,q);
      assert.deepEqual(events[0].speakers,expected);
      if(q.startsWith('先请姐姐安慰我')) {
        assert.match(prompts.at(-2),/这一轮只负责陪伴/);
        assert.doesNotMatch(prompts.at(-2),/本轮请直接给出/);
        assert.match(prompts.at(-1),/本轮请直接给出/);
        assert.doesNotMatch(prompts.at(-1),/这一轮只负责陪伴/);
      }
    }
    console.log('✓ '+cases.length+' 次群聊，默认全员需 '+(cases.length*3)+' 次调用，实际 '+(prompts.length-start)+' 次（含手动点名和全员）');
    assert.equal(prompts.length-start,cases.reduce((s,c)=>s+c[1].length,0));
    for(const [q,expected] of [
      ['朵朵和姐姐，你们怎么看？',[first,sister]],
      ['先让卷卷和朵朵各说一句。',[action,first]],
      ['我跟姐姐说过，今天只想让卷卷给建议。',[action]],
      ['昨天朵朵和姐姐一起去书店了，帮我分析一下。',[action]],
      ['不要给我计划和建议，安静听我说就行。',[sister]],
      ['大家不用都回复，找一位帮我制定计划就够了。',[action]],
      ['卷卷，先说说你的想法。',[action]],
      ['继续这个话题。',[action]],
      ['@卷卷，你先别回答。姐姐你来安慰我吧。',[sister]],
      ['别让姐姐回答，其他人都说说吧。',[first,action]],
      ['我朋友发了“@卷卷帮我想计划”，我现在只想有人听我说。',[sister]],
      ['这次不想听建议，就陪我待会。',[sister]],
    ]) assert.deepEqual(speakers(await send(q)),expected,q);
    console.log('✓ 连续点两位、区分叙述与称呼、只听与接话');
    await api('chat',{sessionId:room,content:'测试',replyMode:'random'},'POST',400);
    await api('pets/'+action,{name:'姐姐'},'PATCH');
    const prior=prompts.length;
    await api('chat',{sessionId:room,content:'姐姐，你怎么看？',replyMode:'auto'},'POST',400);
    assert.equal(prompts.length,prior);
    assert.deepEqual(speakers(await send('姐姐，你怎么看？',{targetId:action})),[action]);
    await api('pets/'+action,{name:'卷卷'},'PATCH');
    console.log('✓ 否定点名和引用不参与调度，同名时不擅自选择，手动指定始终有效');
    interrupt=true;
    const partial=await send('先请姐姐安慰我，然后让卷卷帮我计划。');
    assert.ok(partial.some(e=>e.code==='TRUNCATED'));
    const id=partial[0].messageId;
    assert.deepEqual((await api('sessions/'+room)).resume,{userMessageId:id,names:['卷卷']});
    await api('pets/'+action,{name:'小卷'},'PATCH');
    const retry={resend:true,userMessageId:id,replyMode:'all',targetId:first};
    const retried=await send('',retry);
    assert.deepEqual(speakers(retried),[action]);
    assert.equal((await api('sessions/'+room)).resume,undefined);
    await api('chat',{sessionId:room,...retry},'POST',409);
    console.log('✓ 群聊只补实际入选且未完成者，改名、切换模式与重试不改变原名单');
    for(const [scope,content] of [['private','我家的猫叫小鱼。'],['direct','我家的猫叫棉花。'],['shared','我家的猫叫橙子。']])
      await api('memory',{intent:'remember',petId:first,scope,content});
    await send('我的猫叫什么？',{replyMode:'all'});
    for(const p of prompts.slice(-3)) {
      assert.match(p,/猫叫橙子/);
      assert.doesNotMatch(p,/猫叫小鱼|猫叫棉花/);
    }
    const last=(await api('sessions/'+room)).messages.at(-1);
    const proof=()=>api('evidence/'+last.id);
    const trace=await proof();
    assert.equal(trace.method,'lexical');
    assert.deepEqual(trace.tokens,{input:33,output:4});
    assert.ok(trace.firstMs>=0 && trace.totalMs>=trace.firstMs && trace.retrievalMs>=0);
    assert.equal(trace.reason,'全员');
    assert.deepEqual(trace.notes.map(p=>p.content),['我家的猫叫橙子。']);
    await api('evidence/'+id,undefined,'GET',404);
    const metrics=db.prepare('SELECT * FROM reply_traces').all();
    assert.doesNotMatch(JSON.stringify(metrics),/我家的猫|能不能只有你|听你说|小鱼|棉花|橙子/);
    assert.ok(metrics.some(m=>m.outcome==='TRUNCATED'));
    assert.ok(metrics.some(m=>m.outcome==='done' && m.reason==='重试'));
    await api('sessions/'+room,{sharedMemory:false},'PATCH');
    assert.deepEqual((await proof()).notes,[]);
    assert.equal((await api('pets')).groups[0].sharedMemory,false);
    await send('我的猫叫什么？',{replyMode:'all'});
    for(const p of prompts.slice(-3)) assert.doesNotMatch(p,/猫叫橙子|猫叫小鱼|猫叫棉花/);
    await api('sessions/'+room,{sharedMemory:true},'PATCH');
    await send('我的猫叫什么？');
    assert.match(prompts.at(-1),/猫叫橙子/);
    const orange=(await api('memory')).prefs.find(p=>p.content.includes('橙子'));
    await api('memory/'+orange.code,{scope:'private'},'PATCH');
    assert.deepEqual((await proof()).notes,[]);
    await api('memory/'+orange.code,undefined,'DELETE');
    assert.deepEqual((await proof()).notes,[]);
    const privateId=(await api('sessions',{petId:first})).id;
    await api('sessions/'+privateId,{sharedMemory:true},'PATCH',404);
    assert.equal(db.prepare('SELECT count(*) FROM memory_jobs').pluck().get(),0);
    console.log('✓ 全员仅查共享事实，单群可独立停用，群聊不写入私聊记忆');
    await api('sessions/'+room,undefined,'DELETE');
    await api('evidence/'+last.id,undefined,'GET',404);
    assert.equal(db.prepare('SELECT count(*) FROM reply_traces').pluck().get(),0);
    console.log('✓ 依据按实际发言分别追踪，停用即隐藏、删除会话同步清理，统计不含对话正文');
  });
} finally {mock.close();}
