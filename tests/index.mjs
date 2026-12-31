import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { writeFileSync } from 'node:fs';
import { lab,listen } from './lab.mjs';
import { activities } from './recall-fixtures.mjs';

async function until(fn,timeout=9000) {
  const start=performance.now();
  while(!fn()) {
    if(performance.now()-start>timeout) assert.fail('等待索引处理超时');
    await wait(25);
  }
}

if(process.env.DUODUO_TEST_EMBED_PORT) {
  await lab(async({first,api,db})=>{
    const petId=(await api('pets',{name:'露露',roleId:'lulu'})).id;
    const fact='我喜欢在图书馆三楼西侧靠窗的位置自习。';
    const count=512;
    await api('memory',{intent:'remember',petId:first,content:fact});
    const add=db.prepare(`INSERT INTO prefs(code,pet_id,kind,topic,confidence,content,status,created_at,updated_at)
        VALUES (?,?,'fact','',1,?,'active',?,?)`);
    db.transaction(()=>{
      for(let i=1;i<count;i++) add.run('D-'+i,first,'社团第'+i+'次活动安排在周末，内容是'+activities[i%activities.length]+'。',Date.now()+i,Date.now()+i);
    })();
    const size=()=>db.prepare('SELECT count(*) FROM memory_vectors').pluck().get();
    const search=(question='我平时喜欢去哪看书？')=>api('prompt',{petId,question});
    await api('settings',{petId,localSemantic:true});
    const start=performance.now();
    const state=()=>api('memory?petId='+petId);
    const progress=(await state()).index;
    assert.equal(progress.total,count);
    assert.ok(progress.done<=progress.total);
    const cold=await search();
    const coldMs=Math.round(performance.now()-start);
    assert.equal(cold.candidates,count);
    assert.deepEqual(cold.notes,[fact],'索引未就绪也要能匹配学习地点');
    await until(()=>size()===count,60000);
    const indexMs=Math.round(performance.now()-start);
    assert.equal((await state()).index,undefined);
    const ms=[];
    for(let i=0;i<20;i++) {
      const then=performance.now();
      const hit=await search('我平时想安静地读几页书会去哪里？');
      ms.push(Math.round(performance.now()-then));
      assert.deepEqual(hit.notes,[fact]);
      assert.equal(hit.method,'semantic');
      assert.equal(hit.sources[0],'朵朵');
    }
    const report={count,coldMs,coldFallback:cold.fallback,indexMs,warmMs:ms,warmP95:[...ms].sort((a,b)=>a-b)[18]};
    if(process.env.INDEX_REPORT) writeFileSync(process.env.INDEX_REPORT,JSON.stringify(report,null,2)+'\n');
    console.log('✓ '+count+' 条真实本机向量，最早记录命中 20/20',JSON.stringify(report));
    await api('settings',{petId,localSemantic:false});
    assert.equal(size(),0);
  });
}

const calls=[];
const vector=Array.from({length:1024},(_,i)=>Number(!i));
let slow=false,broken=false;
const mock=createServer(async(req,res)=>{
  let data='';
  for await(const chunk of req) data+=chunk;
  const {input}=JSON.parse(data);
  calls.push(input);
  if(slow) await wait(360);
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({embeddings:input.map(()=>broken?[1]:vector)}));
});
const port=await listen(mock);
process.env.DUODUO_TEST_EMBED_PORT=String(port);
try {
 await lab(async({first,api,db})=>{
    const petId=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const save=async(content,scope)=>(await api('memory',{intent:'remember',petId:first,content,scope})).pref;
    const note=await save('我的围巾放在藤椅上。');
    await save('我的围巾藏在茶柜里。','private');
    const query=()=>api('prompt',{petId,question:'我的围巾放在哪儿？'});
    const count=()=>db.prepare('SELECT count(*) FROM memory_vectors').pluck().get();
    const edit=patch=>api('memory/'+note.code,patch,'PATCH');
    await api('settings',{petId,localSemantic:true});
    assert.deepEqual((await query()).notes,[note.content]);
    assert.equal(count(),1);
    assert.equal(calls.filter(arr=>arr[0]===note.content).length,1);
    assert.ok(!JSON.stringify(calls).includes('茶柜'));
    const requests=calls.length;
    await query();
    assert.equal(calls.length,requests+1);
    assert.match(calls.at(-1)[0],/Query/);
    await edit({content:'我的围巾放在客厅。'});
    assert.equal(count(),0);
    slow=true;
    const n=calls.length;
    const inFlight=query();
    await until(()=>calls.length>n);
    await edit({scope:'private'});
    assert.deepEqual((await inFlight).notes,[]);
    assert.equal(count(),0);
    slow=false;
    await edit({scope:'shared'});
    broken=true;
    const fallback=await query();
    assert.equal(fallback.fallback,true);
    assert.equal(fallback.method,'lexical');
    assert.match(fallback.notes[0],/客厅/);
    assert.equal(count(),0);
    broken=false;
    await query();
    await edit({status:'paused'});
    assert.equal(count(),0);
    await edit({status:'active'});
    await query();
    await api('settings',{petId:first,memoryEnabled:false});
    assert.equal(count(),0);
    assert.deepEqual((await query()).notes,[]);
    await api('settings',{petId:first,memoryEnabled:true});
    await query();
    assert.equal(count(),1);
    await api('memory/'+note.code,undefined,'DELETE');
    assert.equal(count(),0);
    console.log('✓ 索引复用、权限收回、迟到结果、无效向量回退、编辑暂停与删除同步');
    await save('我的围巾放在衣柜里。');
    await query();
    assert.equal(count(),1);
    await api('settings',{petId:first,localSemantic:true});
    await until(()=>count()===2);
    await api('settings',{petId:first,localSemantic:false});
    assert.equal(count(),1);
    await api('pets/'+petId,undefined,'DELETE');
    assert.equal(count(),0);
    console.log('✓ 删掉最后一位启用语义检索的伙伴，同步清理共享向量缓存');
 });
} finally {mock.close();}
