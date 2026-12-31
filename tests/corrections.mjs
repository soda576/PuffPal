// A change can concern more than one old fact, including ones in another partner's conversation.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import {lab,listen} from './lab.mjs';

let shown='';
const original=['平时去河西的浅水书屋看书','在浅水书屋最喜欢靠窗的位置'];
const changed=['现在常去城北的晚星图书馆看书','喜欢坐二楼楼梯旁'];
const keys=['reading.place','reading.seat'];
const model=createServer(async(req,res)=>{
  let body='';for await(const data of req)body+=data;
  const {stream,messages}=JSON.parse(body);
  if(stream){
    res.setHeader('Content-Type','text/event-stream');
    return res.end('data: '+JSON.stringify({choices:[{delta:{content:'天晴了。'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
  }
  const prompt=messages.at(-1).content;
  const correction=prompt.includes('更正一下');
  if(correction) shown=prompt.split('已有事实').at(-1);
  const items=(correction?changed:original).map((content,i)=>{
    const targetCode=prompt.split('已有事实').at(-1).split('\n').find(row=>row.includes('factKey='+keys[i]))?.match(/P-\d+/)?.[0];
    return {kind:'preference',content,topic:'阅读',confidence:1,evidence:content,correction:!!targetCode,targetCode,
      targetFactKey:targetCode?keys[i]:undefined,factKey:correction && !targetCode?'changed.'+keys[i]:keys[i]};
  });
  const routine=prompt.match(/当前用户原句：(.+)/)?.[1];
  if (routine?.includes('东操场') || routine?.includes('北操场')) {
    const target=prompt.split('已有事实').at(-1).match(/\[(P-\d+)\] factKey=routine\.run/)?.[1];
    const parts=target ? ['周二自己跑步','换去北操场'] : ['周二和室友在东操场跑步'];
    items.splice(0,items.length,...parts.map(content=>({kind:'preference',content,topic:'锻炼',confidence:1,evidence:content,
      factKey:'routine.run',correction:!!target,targetCode:target,targetFactKey:target?'routine.run':undefined})));
  }
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({items})}}]}));
});
const port=await listen(model);
try {
 await lab(async({api,db,first})=>{
  const two=(await api('pets',{roleId:'juanjuan',name:'卷卷'})).id;
  const three=(await api('pets',{roleId:'jingjing',name:'晶晶'})).id;
  const initial=(await api('sessions',{petId:first})).id;
  const edit=(await api('sessions',{petId:two})).id;
  await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'test'});
  const send=async(sessionId,content)=>{
    const events=await api('chat',{sessionId,content});
    assert.equal(events.at(-1).type,'done');
    for(let i=0;i<150 && db.prepare("SELECT 1 FROM memory_jobs WHERE status!='done'").get();i++)await wait(10);
    return events[0].messageId;
  };
  const mid=await send(initial,'我'+original.join('，')+'。');
  const before=db.prepare('SELECT code FROM prefs ORDER BY code').pluck().all();
  assert.equal(before.length,2);
  await api('memory',{intent:'remember',petId:first,content:'我最喜欢的阅读角在紫藤树下。',scope:'private'});
  await send(edit,'更正一下。浅水书屋搬走了，我'+changed.join('，')+'，不再选靠窗的位置了。');
  assert.doesNotMatch(shown,/紫藤/);
  for(const old of original)assert.ok(shown.includes(old),'未向更正流程提供旧事实 '+old);
  const updated=db.prepare('SELECT code,pet_id,content FROM prefs WHERE scope=? ORDER BY code').all('shared');
  assert.deepEqual(updated,before.map((code,i)=>({code,pet_id:two,content:changed[i]})));
  for(const question of ['我看书通常去哪儿，喜欢坐在哪？','平时我去哪里看书？我喜欢坐哪个位置？','我通常在哪儿看书，平时喜欢坐哪里？']) {
    const result=await api('prompt',{petId:three,question});
    assert.deepEqual(result.notes,changed,question);
    assert.deepEqual(result.sources,['卷卷','卷卷']);
  }
  const earlier=db.prepare("INSERT INTO messages(id,session_id,role,content,created_at) VALUES(?,?,'user',?,?)");
  earlier.run('wrong',initial,'你知道我已经被白鹭公司录用了吗？',Date.now());
  earlier.run('skip',initial,'不用记，我的手账放在粉色箱子里。',Date.now());
  earlier.run('use',initial,'我喜欢画一条街上的各种声音。',Date.now());
  const stamp=Date.now();
  db.prepare("INSERT INTO session_summaries(session_id,text,covered_to,covered_message_id,status,updated_at) VALUES(?,?,?,?,'ready',?)")
    .run(initial,'用户以前在河西的浅水书屋看书，喜欢靠窗。',stamp,'use',stamp);
  earlier.run('recent',initial,'今天天气挺好的。',stamp+1);
  for(const question of ['我被白鹭公司录用了吗？','我平常去哪里看书，坐在哪里？','我把手账放哪儿了？']) {
    const result=await api('prompt',{sessionId:initial,petId:first,question});
    assert.doesNotMatch(JSON.stringify(result.quotes),/浅水书屋|白鹭|粉色箱子/);
    assert.ok(result.hasSummary);
  }
  const other=await api('prompt',{sessionId:initial,petId:first,question:'我喜欢画什么声音？'});
  assert.match(JSON.stringify(other.quotes),/一条街/);
  assert.ok(db.prepare('SELECT 1 FROM messages WHERE id=?').get(mid));
  await send(initial,'我周二和室友在东操场跑步。');
  await send(edit,'我改一下，周二自己跑步，换去北操场。');
  const routine=db.prepare("SELECT content,pet_id,json_extract(before_change,'$.content') AS old FROM prefs WHERE fact_key='routine.run'").get();
  assert.equal(routine.pet_id,two);
  assert.match(routine.content,/周二自己跑步/);
  assert.match(routine.content,/北操场/);
  assert.equal(routine.old,'周二和室友在东操场跑步');
  console.log('✓ 两个更正字段指向同一条旧记录时一次更新，保留全部新值和可撤销的原文');
  console.log('✓ 一次更正两个跨伙伴事实，沿用两条旧编号，旧摘要下仍能召回新地点和座位，历史反问和不记内容不回流为证据');
 });
}finally {model.close();}
