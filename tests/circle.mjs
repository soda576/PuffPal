import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {lab,listen} from './lab.mjs';

const prompts=[];
let cut=0, script=[];
const model=createServer(async(req,res)=>{
  let data='';
  for await (const chunk of req) data+=chunk;
  const {messages}=JSON.parse(data);
  prompts.push(messages);
  const n=prompts.length;
  const content=script.shift()??'我选红色。';
  res.setHeader('Content-Type','text/event-stream');
  const chunks=content.split(/(?=[|｜])|(?<=[|｜。])/);
  for(const [i,piece] of chunks.entries())
    res.write('data: '+JSON.stringify({choices:[{delta:{content:piece},finish_reason:i===chunks.length-1?(cut===n?'length':'stop'):null}]})+'\n\n');
  res.end('data: [DONE]\n\n');
});
const port=await listen(model);
try {
 await lab(async({api,db,first})=>{
  await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'test'});
  const sister=(await api('pets',{name:'姐姐',roleId:'jiejie'})).id;
  const action=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
  const four=(await api('pets',{name:'阳阳',roleId:'yangyang'})).id;
  const create=async members=>(await api('sessions',{members})).id;
  const room=await create([first,sister,action]);
  const pair=await create([first,action]);
  const full=await create([first,sister,action,four]);
  const send=(content,sessionId=room,opt={})=>api('chat',{sessionId,content,replyMode:'chat',...opt});
  const speakers=events=>events.filter(e=>e.type==='speaker').map(e=>e.speakerId);
  const clean=events=>events.filter(e=>e.type==='delta').map(e=>e.text).join('');
  script=['红色抢眼。｜3','蓝色安静。|0'];
  const short=await send('你们来商量一下。');
  assert.deepEqual(speakers(short),[first,action]);
  assert.deepEqual(short[0].speakers,[first]);
  assert.equal(clean(short),'红色抢眼。蓝色安静。');
  assert.equal(short.at(-1).type,'done');
  const closed=await api('sessions/'+room);
  assert.equal(closed.resume,undefined);
  assert.deepEqual(closed.messages.slice(1).map(m=>m.content),['红色抢眼。','蓝色安静。']);
  await api('chat',{sessionId:room,resend:true,userMessageId:short[0].messageId},'POST',409);
  console.log('✓ 围聊按伙伴的实际选择两句结束，分块标记不出现在前端和历史，结束不可重放');
  script=['我选红色。卷卷，你觉得呢？｜3','红色太显眼，我选浅蓝。｜2','我倒觉得两种都留着。｜1','那就浅蓝配红色。｜0'];
  const a=await send('你们聊，我听着');
  assert.deepEqual(speakers(a),[first,action,sister,first]);
  assert.equal(a.at(-1).type,'done');
  assert.deepEqual((await api('sessions/'+room)).messages.slice(-5).map(m=>m.speaker_id),[null,first,action,sister,first]);
  assert.match(prompts.at(-3)[0].content,/刚才说话的是朵朵/);
  assert.match(prompts.at(-3)[0].content,/姐姐（耐心体贴，未发言/);
  assert.match(prompts.at(-3)[0].content,/朵朵（活泼爱接梗，已发言/);
  assert.match(prompts.at(-3).at(-1).content,/我选红色/);
  assert.match(prompts.at(-2).at(-1).content,/我选浅蓝/);
  assert.ok(prompts.every(row=>!row.at(-1).content.includes('｜')));
  console.log('✓ 伙伴能回应上一位的具体话，点名会调整接话次序，首位能再回一句');
  script=['还差点什么｜2','要加一点天空的颜色｜3','天空有时是橘色｜4','那就日落｜1','我赞成。｜0'];
  const b=await send('一起聊聊吧',full);
  assert.deepEqual(speakers(b),[first,sister,action,four,first]);
  assert.equal(new Set(speakers(b)).size,4);
  script=['第一句｜2','第二句｜1','没说完｜2'];
  cut=prompts.length+3;
  const c=await send('你们两个商量一下吧。',pair);
  assert.equal(c.at(-1).code,'TRUNCATED');
  assert.deepEqual(speakers(c),[first,action,first]);
  assert.deepEqual((await api('sessions/'+pair)).resume.names,['朵朵']);
  script=['第三句｜0'];
  const again=await send('',pair,{resend:true,userMessageId:c[0].messageId,replyMode:'all'});
  assert.deepEqual(speakers(again),[first]);
  assert.ok(clean(again)==='第三句');
  assert.equal((await api('sessions/'+pair)).messages.length,4);
  assert.equal((await api('sessions/'+pair)).resume,undefined);
  console.log('✓ 双人回接与四人五句，中断后只补重复发言者所缺的那一次');
  script=['先说一句｜1','你说呢｜3','还想到一点｜1','又有一个想法｜3','这次接住了｜1','另外还有｜3'];
  const long=await send('你们聊，我听着');
  assert.deepEqual(speakers(long),[sister,first,action,first,action,first]);
  assert.equal((await api('sessions/'+room)).resume,undefined);
  script=['我还想说｜3','我也想接｜1'];
  const capped=await send('你们自己聊，最多两句。');
  assert.equal(speakers(capped).length,2);
  script=['我想听听卷卷的看法｜3','我选粉色｜2'];
  const restricted=await send('朵朵和卷卷，你们自己聊聊吧。');
  assert.deepEqual(speakers(restricted),[first,action]);
  script=['窗边｜3','朵朵，还是听你的。｜0'];
  const stop=await send('朵朵和卷卷，你们自己商量一下吧。');
  assert.deepEqual(speakers(stop),[first,action]);
  script=['A | B 是两个选项。｜3','我选 B。｜0'];
  const bar=await send('你们聊聊备选项。');
  assert.equal(clean(bar),'A | B 是两个选项。我选 B。');
  // A model can omit the separator, or repeat the same selection before it.
  for(const suffix of ['3','3｜3','｜3','｜3|3']) {
    const numbered=await create([first,sister,action]);
    script=['门票是4。4点开场。'+suffix,'我选第2个，答案是4｜0'];
    const streamed=await send('你们接着聊聊。',numbered);
    assert.deepEqual(speakers(streamed),[first,action]);
    assert.equal(clean(streamed),'门票是4。4点开场。我选第2个，答案是4');
    assert.deepEqual((await api('sessions/'+numbered)).messages.slice(1).map(m=>m.content),['门票是4。4点开场。','我选第2个，答案是4']);
  }
  console.log('✓ 围聊漏写分隔符或重复接话编号时不泄露标记，保留正文数字');
  const quiet=await create([first,sister,action]);
  script=['我想留着蓝色。｜2','我调成了天蓝，挺合适的。｜3','｜0'];
  const pass=await send('你们聊聊颜色吧。',quiet);
  assert.equal(pass.at(-1).type,'settled');
  assert.equal(clean(pass),'我想留着蓝色。我调成了天蓝，挺合适的。');
  const quietLog=await api('sessions/'+quiet);
  assert.equal(quietLog.resume,undefined);
  assert.equal(quietLog.messages.length,3);
  await api('chat',{sessionId:quiet,resend:true,userMessageId:pass[0].messageId},'POST',409);
  script=['都有道理。｜1','｜0'];
  assert.equal((await send('窗外的树长新叶了。',quiet)).at(-1).type,'settled');
  script=['我觉得，现在就很好。｜2','｜0'];
  const rest=await send('你们商量一下，要不要改。',await create([first,sister]));
  assert.equal(rest.at(-1).type,'settled');
  script=['完了｜2',''];
  const broken=await send('你们聊聊。',await create([first,sister]));
  assert.equal(broken.at(-1).code,'EMPTY');
  script=['｜0'];
  assert.equal((await send('第一句呢？',quiet)).at(-1).code,'EMPTY');
  script=['一小句｜99'];
  assert.equal(speakers(await send('窗外在飘雪。')).length,1);
  script=['哈哈，又下雨了。'];
  assert.equal(clean(await send('下雨啦。')),'哈哈，又下雨了。');
  console.log('✓ 防止模型循环、用户限制轮数、限定参与者、无效交接与普通文本兼容');
  for(const [q,expected] of [
    ['卷卷，你来定吧。',[action]],
    ['@姐姐，听我说就行。',[sister]],
    ['大家先别聊，我想说件事。',1],
    ['好难过，不想听建议。',1],
    ['还有一点没说完。',1],
    ['换个话题，我喜欢吃什么水果？',1],
    ['你们记得我上次聊过什么吗？',1],
    ['我想伤害自己。',1],
    ['只要一个人回答我就行',1],
    ['我需要你们互相讨论一下。',2],
    ['朵朵和卷卷，你们自己聊聊，要是明天能下糖果雨，几点开始？',[first,action]],
    ['今天想听两种不同想法。',2],
    ['你们帮我想想，给新开的店起个名字吧。',2],
    ['你们帮我想想，如果学校只有一个人的跑步队，叫什么名字好？',2],
    ['你们还记得我家那只狗叫什么名字吗？',1],
    ['我挺委屈的，想要个抱抱。',1],
    ['到这就好，先别说了。',1],
    ['我有点不舒服，想安静一会儿。',1],
    ['想听每一位的意见，大家各说一句。',3],
    ['你们聊，我听着',2],
  ]) {
    const events=await send(q);
    if (q.includes('糖果雨')) assert.equal(events[0].reason,'围聊');
    const out=speakers(events);
    assert.deepEqual(typeof expected==='number'?out.length:out,expected,q);
  }
  const ask=await send('你们自己聊聊吧。',room,{replyMode:'auto'});
  assert.equal(speakers(ask).length,2);
  assert.deepEqual(speakers(await send('你们先聊吧',room,{targetId:action})),[action]);
  assert.equal(db.prepare("SELECT COUNT(*) FROM memory_jobs").pluck().get(),0);
  console.log('✓ 显式分工、低落、倾听延续、事实追问、指定成员及单人边界，群里不自动写入长期记忆');
 });
} finally { model.close(); }
