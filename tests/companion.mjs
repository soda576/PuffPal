// Run against a fresh "npm run build". All model responses and chat records are synthetic.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import Database from 'better-sqlite3';

const dir = mkdtempSync(join(tmpdir(), 'duoduo-test-'));
const visitor = 'sample-visitor-a';
const streams = [];
let cutSecond = false;
let attempts = 0;
const fact = '我习惯晚饭后到操场走两圈。';
const correction = '我不再去操场散步了，改成去湖边散步。';
const moved = '我不再去湖边散步了，改成去河堤散步。';
const mismatch = '我改成去山上散步了。';
const alternative = '我通常在江边散步。';
const fruit = '我最喜欢吃香蕉。';
const tell = fruit + '这是其他没保存的原话。';
const update = '更正一下，现在我最喜欢的水果是橙子。';
const model = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  const question = body.messages.at(-1).content;
  const system = body.messages[0].content;
  if (body.stream) {
    streams.push(body.messages);
    res.setHeader('Content-Type', 'text/event-stream');
    if (cutSecond && system.includes('群聊') && system.includes('你的名字是「姐姐」')) {
      cutSecond=false;
      res.end('data: '+JSON.stringify({choices:[{delta:{content:'还没说完'},finish_reason:'length'}]})+'\n\n');
      return;
    }
    const choice = {delta:{content:'好呀，我在听。'}, finish_reason:'stop'};
    res.end('data: '+JSON.stringify({choices:[choice]})+'\n\ndata: [DONE]\n\n');
    return;
  }
  let content = '聊到图书馆和散步。';
  if (system.includes('信息抽取器')) {
    const exact = question.match(/当前用户原句：([^\n]*)/)?.[1] || '';
    const item = {kind:'preference',topic:'散步',confidence:0.96,content:exact,evidence:exact,
      factKey:'walk.place',correction:exact===correction};
    if (exact === '等待中的记忆') await wait(450);
    content = JSON.stringify({items: [fact, correction, alternative, '等待中的记忆'].includes(exact) ? [item] : []});
    if (exact === tell || exact === update) {
      const targetCode=question.match(/\[(P-\d+)\] factKey=food\.fruit/)?.[1];
      content=JSON.stringify({items:[{...item,topic:'水果',evidence:exact===tell ? fruit : update,
        content:exact===tell ? fruit : '我最喜欢吃橙子。',factKey:'food.fruit',correction:exact===update,
        ...(exact===update ? {targetCode,targetFactKey:'food.fruit'} : {})}]});
    }
    if (exact === moved || exact === mismatch) {
      const targetCode = question.match(/\[(P-\d+)\] factKey=walk\.place/)?.[1];
      content = JSON.stringify({items:[{...item, correction:true, targetCode,
        targetFactKey:exact === moved ? 'walk.place' : 'another.place', factKey:'walk.riverbank'}]});
    }
    if (exact === '解析失败') { attempts++; content = '{bad'; }
    if (exact === '无确切证据') content = JSON.stringify({items:[{...item, evidence:'拼接的证据'}]});
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({choices:[{message:{content}}]}));
});

async function testCompanionUpdates(baseUrl) {
  const run=(path,body,method,status)=>api(path,body,method,status,'companions-v8');
  const petId=(await run('pets')).pets[0].id;
  const other=(await run('pets',{name:'姐姐',characterId:'jiejie'})).id;
  const sessionId=(await run('sessions',{petId})).id;
  await run('settings',{baseUrl,model:'local-mock'});
  const memory=()=>run('memory?sessionId='+sessionId);
  const preview=pet=>run('prompt',{petId:pet,question:'我只想吐槽，不要追问，也别给建议。'});
  await run('pets/'+petId,{callMe:'小风铃'},'PATCH');
  await run('pets/'+petId,{callMe:'换行\n换行'},'PATCH',400);
  const withName=await preview(petId);
  assert.match(withName.prompt,/小风铃/);
  assert.match(withName.prompt,/这一轮不要提问/);
  assert.match(withName.prompt,/这一轮只听/);
  assert.doesNotMatch((await preview(other)).prompt,/小风铃/);
  const auto=async text=>{
    const {messageId}=await run('chat',{sessionId,content:text});
    await until(async()=>(await memory()).prefs.some(p=>p.source_message_id===messageId),'未取得回执');
    return (await memory()).prefs[0];
  };
  const original=await auto(fact);
  assert.ok(original.change_id && !original.previous && !original.check_in_day);
  const date=offset=>new Date(Date.now()+8*3600000+offset*86400000).toISOString().slice(0,10);
  const calendar=async day=>(await run('diary?month='+day.slice(0,7))).days.find(x=>x.day===day)?.checkIns||[];
  const plan=(note,day,status=200)=>run('memory/'+note.code,{intent:'check-in',petId,stamp:note.updated_at,previous:note.check_in_day,day},'PATCH',status);
  const undo=(note,status=200,pet=petId)=>run('memory/'+note.code,{intent:'undo',petId:pet,changeId:note.change_id},'PATCH',status);
  await plan(original,date(-1),400);
  await plan(original,'2099-02-30',400);
  await plan(original,date(1));
  await plan(original,date(2),409);
  assert.equal((await calendar(date(1)))[0].content,fact);
  const booked=(await memory()).prefs[0];
  await plan(booked,date(2));
  assert.equal((await calendar(date(1))).length,0);
  await run('settings',{petId,memoryEnabled:false});
  assert.equal((await calendar(date(2))).length,0);
  assert.doesNotMatch((await preview(petId)).prompt,/小风铃/);
  await undo(original,409);
  await run('settings',{petId,memoryEnabled:true});
  await plan((await memory()).prefs[0],null);
  assert.equal((await calendar(date(2))).length,0);
  console.log('✓ 专属称呼隔离、拒绝追问、回访同意、改期、无效日期、冲突、暂停与取消');
  const revised=await auto(correction);
  assert.equal(revised.previous,fact);
  assert.equal(revised.code,original.code);
  assert.notEqual(revised.change_id,original.change_id);
  assert.equal((await memory()).bond.turns,2);
  assert.equal((await memory()).bond.days,1);
  assert.ok(!JSON.stringify(await run('export')).includes('before_change'));
  await undo(revised,409,other);
  await undo(original,409);
  await undo(revised);
  await undo(revised,409);
  const restored=(await memory()).prefs[0];
  assert.deepEqual([restored.content,restored.source_message_id,restored.change_id],[fact,original.source_message_id,null]);
  assert.equal((await preview(other)).notes.length,0);
  const newer=await auto(correction);
  await run('memory/'+newer.code,{content:'我更喜欢清晨散步。'},'PATCH');
  await undo(newer,409);
  await plan(newer,date(1),409);
  assert.equal((await memory()).prefs[0].content,'我更喜欢清晨散步。');
  await run('memory/'+newer.code,undefined,'DELETE');
  const fresh=await auto(fact);
  await undo(fresh);
  assert.equal((await memory()).prefs.length,0);
  await run('memory',{sessionId,sourceMessageId:fresh.source_message_id});
  assert.equal((await memory()).prefs.length,0);
  console.log('✓ 新增与更正回执、撤销原文和归属、重复撤销、手改保护、旧记录不回流');
  const separate=await auto(fact);
  await plan(separate,date(0));
  assert.equal((await calendar(date(0))).length,1);
  await run('sessions/'+sessionId,undefined,'DELETE');
  const cleared=await run('memory?petId='+petId);
  assert.equal(cleared.bond.turns,0);
  assert.equal(cleared.prefs[0].change_id,null);
  assert.equal(cleared.prefs[0].evidence,null);
  assert.equal((await calendar(date(0))).length,0);
  await undo(separate,409);
  console.log('✓ 删除对话后清除回执与回访、重新计算伙伴相处记录');
}

async function testContinuity(baseUrl) {
  const run=(path,body,method,status)=>api(path,body,method,status,'continuity-v8');
  const petId=(await run('pets')).pets[0].id;
  const other=(await run('pets',{name:'弯弯',characterId:'wanwan'})).id;
  await run('settings',{baseUrl,model:'local-mock'});
  const memory=()=>run('memory?petId='+petId);
  const session=async()=> (await run('sessions',{petId})).id;
  const sid=await session();
  const send=async (sessionId,content)=>{
    const {messageId}=await run('chat',{sessionId,content});
    await until(async()=> (await run('memory?sessionId='+sessionId)).jobs[0]?.status==='done','抽取未完成');
    return messageId;
  };
  await send(sid,fact);
  const note=(await memory()).prefs[0];
  const checkIn={code:note.code, stamp:note.updated_at};
  const question='后来怎么样了？';
  const preview=(petId,checkIn)=>run('prompt',{petId,question,checkIn});
  assert.deepEqual((await preview(petId)).notes,[]);
  assert.deepEqual((await preview(other,checkIn)).notes,[]);
  assert.deepEqual((await preview(petId,{...checkIn,stamp:1})).notes,[]);
  const matching=await preview(petId,checkIn);
  assert.equal(matching.method,'check-in');
  assert.deepEqual(matching.notes,[fact]);
  const next=await session();
  const result=await run('chat',{sessionId:next,content:question,checkIn});
  assert.deepEqual(result.recalled,[note.code]);
  assert.equal(streams.at(-1)[0].content,matching.prompt);
  await run('settings',{petId,memoryEnabled:false});
  assert.deepEqual((await preview(petId,checkIn)).notes,[]);
  await run('settings',{petId,memoryEnabled:true});
  console.log('✓ 回访限定所选伙伴和版本，下一句省略主语，实际请求与预览一致，关闭即停用');

  const choose=(messageId,accept,status=200,id=petId)=>run('memory/'+note.code,
    {intent:'choose',petId:id,messageId,accept},'PATCH',status);
  const first=await send(next,alternative);
  const candidate=(await memory()).prefs[0];
  assert.deepEqual([candidate.content,candidate.pending_message_id,candidate.pending_content],[fact,first,alternative]);
  const recalled=await run('prompt',{petId,question:'我通常去哪儿散步？'});
  assert.deepEqual(recalled.notes,[fact]);
  assert.ok(!recalled.prompt.includes('江边'));
  assert.ok(!JSON.stringify(await run('export')).includes('pending_content'));
  await choose(first,true,409,other);
  await choose(first,false);
  await choose(first,true,409);
  assert.equal((await memory()).prefs[0].content,fact);
  const second=await send(next,alternative);
  await choose(first,true,409);
  await choose(second,true);
  const approved=(await memory()).prefs[0];
  assert.deepEqual([approved.content,approved.previous,approved.pending_content],[alternative,fact,null]);
  await run('memory/'+note.code,{intent:'undo',petId,changeId:approved.change_id},'PATCH');
  assert.deepEqual((await preview(petId,checkIn)).notes,[]);
  const last=await send(next,alternative);
  await run('sessions/'+next,undefined,'DELETE');
  await choose(last,true,409);
  assert.equal((await memory()).prefs[0].pending_content,null);
  console.log('✓ 不明确的偏好变化先确认，保留或替换、撤销、拒绝过期确认、删除来源后清理');

  const local=new Database(join(dir,'visitors','continuity-v8.db'),{fileMustExist:true});
  try {
    const insert=local.prepare('INSERT INTO messages (id,session_id,role,content,created_at) VALUES (?,?,?,?,?)');
    const start=Date.parse('2026-09-01T19:00:00+08:00');
    local.prepare('UPDATE messages SET created_at=? WHERE session_id=?').run(start,sid);
    for (let i=1;i<12;i++) {
      const ts=start+Math.floor(i/4)*86400000+i*60000;
      insert.run('u'+i,sid,'user','你好',ts);
      insert.run('a'+i,sid,'assistant','晚上好。',ts+1000);
      if (i===3) assert.equal((await memory()).bond.level,0);
      if (i===4) assert.equal((await memory()).bond.level,1);
    }
    const {bond}=await memory();
    assert.deepEqual([bond.days,bond.turns,bond.level,bond.usual],[3,12,2,'晚上']);
    assert.match((await preview(petId)).prompt,/你们已经多次聊天/);
    assert.doesNotMatch((await preview(other)).prompt,/你们已经多次聊天/);
    await run('settings',{petId,memoryEnabled:false});
    assert.doesNotMatch((await preview(petId)).prompt,/你们已经多次聊天/);
    console.log('✓ 三段熟悉度按北京自然日和已完成轮数更新，常聊时段只在相关伙伴开启记忆时使用');
  } finally {local.close();}
}


async function testSharedMemory(baseUrl) {
  const vid='shared-memory-v10';
  const run=(path,body,method,status)=>api(path,body,method,status,vid);
  const first=(await run('pets')).pets[0].id;
  const second=(await run('pets',{name:'卷卷',roleId:'juanjuan'})).id;
  const third=(await run('pets',{name:'姐姐',roleId:'jiejie'})).id;
  const source=(await run('sessions',{petId:first})).id;
  const target=(await run('sessions',{petId:second})).id;
  const memory=()=>run('memory?petId='+second);
  const preview=(question,petId=second)=>run('prompt',{petId,question});
  const question='我最喜欢吃什么水果？';
  const db=new Database(join(dir,'visitors',vid+'.db'),{fileMustExist:true});
  try {
    await run('settings',{baseUrl,model:'local-mock'});
    const {messageId}=await run('chat',{sessionId:source,content:tell});
    await until(()=>db.prepare("SELECT 1 FROM prefs WHERE source_message_id=?").get(messageId),'自动提取未完成');
    db.prepare('UPDATE messages SET created_at=? WHERE id=?').run(Date.now()-86400000,messageId);
    const found=await preview(question);
    assert.deepEqual(found.notes,[fruit]);
    assert.deepEqual(found.sources,['朵朵']);
    assert.match(found.prompt,/听朵朵说/);
    assert.doesNotMatch((await preview(question,first)).prompt,/听朵朵说/);
    assert.doesNotMatch(found.prompt,/其他没保存的原话/);
    const [note]=(await memory()).prefs;
    assert.equal(note.pet_id,first);
    assert.equal(note.source_session_id,source);
    assert.equal(note.source_name,'朵朵');
    const yesterday=await preview('你知道我昨天和朵朵聊了什么吗？');
    assert.deepEqual(yesterday.notes,[fruit]);
    assert.match(yesterday.prompt,/"用户何时说的":"昨天","用户告诉了":"朵朵"/);
    assert.deepEqual((await preview('我和姐姐聊了什么？')).notes,[]);
    assert.deepEqual((await preview('我今天和朵朵聊了什么？')).notes,[]);
    assert.deepEqual((await preview('想看一场电影')).notes,[]);
    assert.deepEqual((await preview('想聊什么？')).notes,[]);
    assert.deepEqual((await preview('朵朵跟你说过我喜欢吃什么吗？')).notes,[fruit]);
    assert.deepEqual((await preview(question,third)).notes,[fruit]);
    assert.deepEqual((await api('prompt',{petId:first,question})).notes,[]);
    await run('memory?petId=missing',undefined,'GET',404);
    assert.deepEqual((await run('chat',{sessionId:target,content:question})).recalled,[note.code]);
    assert.equal(streams.at(-1)[0].content,found.prompt);
    assert.doesNotMatch(JSON.stringify(streams.at(-1)),/其他没保存的原话/);
    console.log('✓ 朵朵自动记住，卷卷与姐姐跨天找回，来源、日期、其他访客、无关话题、原话隔离及预览一致');

    await run('pets/'+first,{name:'云朵'},'PATCH');
    assert.deepEqual((await preview(question)).sources,['云朵']);
    assert.match((await preview(question)).prompt,/听云朵说/);
    for(const petId of [first,second]) {
      await run('settings',{petId,memoryEnabled:false});
      assert.deepEqual((await preview(question)).notes,[]);
      await run('settings',{petId,memoryEnabled:true});
    }
    await run('memory/'+note.code,{status:'paused'},'PATCH');
    assert.deepEqual((await preview(question)).notes,[]);
    await run('memory/'+note.code,{status:'active'},'PATCH');
    assert.deepEqual((await preview(question)).notes,[fruit]);
    console.log('✓ 改名同步来源，来源和接收方分别停用，单条暂停与恢复');

    const fix=async()=>{
      const {messageId}=await run('chat',{sessionId:target,content:update});
      await until(()=>db.prepare("SELECT 1 FROM memory_jobs WHERE status='done' AND source_message_id=?").get(messageId),'改口提取未完成');
      const {prefs}=await memory();
      assert.equal(prefs.length,1);
      assert.equal(prefs[0].code,note.code);
      assert.equal(prefs[0].previous,fruit);
      assert.equal(prefs[0].source_session_id,target);
      assert.deepEqual((await preview(question,first)).sources,['卷卷']);
      assert.deepEqual((await preview(question,third)).notes,['我最喜欢吃橙子。']);
      return prefs[0];
    };
    const revised=await fix();
    await run('memory/'+note.code,{intent:'undo',petId:second,changeId:revised.change_id},'PATCH');
    assert.deepEqual((await preview(question)).notes,[fruit]);
    assert.deepEqual((await preview(question)).sources,['云朵']);
    await fix();
    await run('pets/'+first,undefined,'DELETE');
    assert.equal((await memory()).prefs[0].change_id,null);
    await run('memory/'+note.code,{content:'我喜欢吃草莓。'},'PATCH');
    assert.deepEqual((await preview(question,third)).notes,['我喜欢吃草莓。']);
    await run('memory/'+note.code,undefined,'DELETE');
    assert.deepEqual((await preview(question,third)).notes,[]);
    console.log('✓ 跨宠物改口保留编号与新来源，撤销还原，删除旧来源清理历史，手动编辑与删除同步');
    const thirdSession=(await run('sessions',{petId:third})).id;
    const say=async(sessionId,content)=>{
      const {messageId}=await run('chat',{sessionId,content});
      await until(()=>db.prepare("SELECT 1 FROM memory_jobs WHERE status='done' AND source_message_id=?").get(messageId),'等候偏好');
      return (await memory()).prefs[0];
    };
    const walking=await say(target,fact);
    const choice=await say(thirdSession,alternative);
    assert.equal(choice.code,walking.code);
    assert.equal(choice.pending_content,alternative);
    assert.deepEqual((await preview('我去哪里散步？')).notes,[fact]);
    await run('memory/'+walking.code,{intent:'choose',petId:second,messageId:choice.pending_message_id,accept:true},'PATCH');
    assert.deepEqual((await preview('我去哪里散步？')).sources,['姐姐']);
    assert.deepEqual((await preview('我去哪里散步？')).notes,[alternative]);
    const same=await run('memory',{intent:'remember',petId:second,content:alternative});
    assert.equal(same.pref.code,walking.code);
    assert.equal((await memory()).prefs.length,1);
    await run('memory',{intent:'remember',petId:second,content:'我最喜欢西瓜。'});
    assert.deepEqual((await preview('我喜欢吃什么？',third)).notes,['我最喜欢西瓜。']);
    assert.deepEqual((await preview('我喜欢吃辣吗？',third)).notes,[]);
    console.log('✓ 跨伙伴冲突确认前保留旧说法，确认后来源同步，重复添加保留一条');
  } finally { db.close(); }
}

async function testGroups(baseUrl) {
  const vid='room-test-visitor';
  const run=(path,body,method,status)=>api(path,body,method,status,vid);
  const petId=(await run('pets')).pets[0].id;
  const sister=(await run('pets',{name:'姐姐',roleId:'jiejie'})).id;
  const other=(await run('pets',{name:'安安',roleId:'anan'})).id;
  await run('settings',{baseUrl,model:'local-mock'});
  await run('pets/'+petId,{callMe:'私下称呼'},'PATCH');
  await run('memory',{intent:'remember',petId,content:'只在私聊出现的猫名小满'});
  const group={members:[petId,sister],title:'树下聊天'};
  for (const members of [[petId],[petId,petId],[petId,'missing'],[petId,sister,other,'x','y']]) {
    await run('sessions',{members},'POST',400);
  }
  const room=(await run('sessions',group)).id;
  assert.equal((await run('sessions',group)).id,room);
  assert.deepEqual((await run('pets')).groups[0].members,group.members);
  assert.equal((await run('sessions?petId='+petId)).sessions.length,0);
  await api('sessions/'+room,undefined,'GET',404);
  await run('memory?sessionId='+room,undefined,'GET',404);
  await run('prompt?sessionId='+room,undefined,'GET',404);
  const history=async()=> (await run('sessions/'+room)).messages;
  await run('chat',{sessionId:room,content:'给别人',targetId:other},'POST',400);
  assert.equal((await history()).length,0);
  const content='你们记得我的猫叫什么名字吗？';
  const askGroup=body=>run('chat',{sessionId:room,...body});
  const {messageId}=await askGroup({content});
  const rows=await history();
  assert.deepEqual(rows.map(x=>x.speaker_id),[null,petId,sister]);
  assert.match(streams.at(-2)[0].content,/你的名字是「朵朵」/);
  assert.match(streams.at(-1)[0].content,/你的名字是「姐姐」/);
  assert.match(JSON.stringify(streams.at(-1)),/好呀，我在听/);
  for (const turn of streams.slice(-2)) {
    assert.match(turn[0].content,/猫名小满/);
    assert.doesNotMatch(JSON.stringify(turn),/私下称呼/);
  }
  await run('memory',{sessionId:room,sourceMessageId:messageId},'POST',400);
  await run('memory',{intent:'remember',petId,sourceMessageId:messageId,content},'POST',409);
  await askGroup({content:'只问姐姐',targetId:sister});
  assert.equal((await history()).at(-1).speaker_id,sister);
  assert.equal((await history()).length,5);
  const match=(await run('sessions/search',{scope:'all',query:'只问姐姐'})).matches[0];
  assert.equal(match.session_id,room);
  assert.equal((await run('sessions/search',{petId,query:'只问姐姐'})).matches.length,0);
  const around=await run('sessions/'+room+'?around='+match.id+'&limit=3');
  assert.equal(around.messages.at(-1).speaker_id,sister);
  console.log('✓ 群聊成员校验、空群去重、依次接话、点名、全局搜索、原句定位、群聊读取共享记忆且不读取专属称呼');
  cutSecond=true;
  const failed=await fetch(host+'/api/chat',{method:'POST',headers:{cookie:'dd_vid='+vid,'Content-Type':'application/json'},
    body:JSON.stringify({sessionId:room,content:'测试第二位中途断开'})});
  const log=await failed.text();
  assert.match(log,/TRUNCATED/);
  const partial=await history();
  assert.equal(partial.length,7);
  const retry={resend:true,userMessageId:partial.at(-2).id,sessionId:room};
  assert.deepEqual((await run('sessions/'+room+'?limit=60')).resume,{
    userMessageId:retry.userMessageId,names:['姐姐'],
  });
  await run('chat',retry);
  assert.deepEqual((await history()).slice(-3).map(x=>x.speaker_id),[null,petId,sister]);
  assert.equal((await run('sessions/'+room)).resume,undefined);
  await run('chat',retry,'POST',409);
  const db=new Database(join(dir,'visitors',vid+'.db'),{fileMustExist:true});
  try {
    assert.equal(db.prepare('SELECT COUNT(*) n FROM memory_jobs').get().n,0);
    const stamp=Date.parse('2026-03-01T00:00:00+08:00');
    db.prepare('UPDATE messages SET created_at=? WHERE session_id=?').run(stamp,room);
    const privateId=(await run('sessions',{petId})).id;
    const insert=db.prepare('INSERT INTO messages(id,session_id,role,content,created_at) VALUES(?,?,?,?,?)');
    insert.run('feb',privateId,'user','二月的最后一毫秒',stamp-1);
    insert.run('march',privateId,'user','三月新的开始',stamp+86400000);
    insert.run('answer',privateId,'assistant','你好',stamp+86400001);
    for(const [i,m] of ['calm','happy','happy'].entries())
      db.prepare('INSERT INTO moods (id,pet_id,session_id,mood,created_at) VALUES (?,?,?,?,?)').run('m'+i,petId,privateId,m,stamp+100+i);
    const month=await run('diary?month=2026-03');
    assert.equal(month.days.length,2);
    assert.deepEqual(month.days[0].pets.map(x=>x.id).sort(),[petId,sister].sort());
    const r=month.review;
    assert.deepEqual([r.sent,r.replies,r.groupTurns],[4,6,3]);
    assert.deepEqual(r.partners.map(p=>[p.id,p.turns,p.days]),[[petId,3,2],[sister,3,1]]);
    assert.deepEqual(r.moods,{happy:2,calm:1});
    assert.ok(r.quotes.some(q=>q.sessionId===room && q.group));
    assert.ok(!JSON.stringify(r).includes('二月'));
    const feb=await run('diary?month=2026-02');
    assert.equal(feb.review.sent,1);assert.equal(feb.review.replies,0);
    assert.equal((await run('diary?month=2026-04')).review.quotes.length,0);
    const day=(await run('diary?date=2026-03-01&preview=1')).items[0];
    assert.equal(day.petName,group.title);
    assert.deepEqual(day.speakers.sort(),['朵朵','姐姐'].sort());
    assert.equal(day.sessionId,room);
    console.log('✓ 群聊半途失败只补缺少的回复、北京月界、群聊计数与发言归属、心情次数和空月');
    await run('pets/'+sister,undefined,'DELETE');
    await run('chat',{sessionId:room,content:'归档后'},'POST',409);
    assert.equal((await history()).length,8);
    await run('sessions/'+room,undefined,'DELETE');
    assert.equal((await run('pets')).groups.length,0);
    assert.equal((await run('diary?month=2026-03')).review.groupTurns,0);
    assert.equal((await run('memory?petId='+petId)).prefs.length,1);
    console.log('✓ 成员不足后群聊只读，删除群聊后回顾同步且保留私聊和记忆');
  } finally {db.close()}
}

async function portFor(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
const port = await portFor(model);
const probe = createServer();
const appPort = await portFor(probe);
probe.close();
const host = 'http://127.0.0.1:' + appPort;
const startServer = multi => spawn(process.execPath, [resolve(process.argv[2] || '.next/standalone/server.js')], {
  env:{...process.env, NODE_ENV:'production', HOSTNAME:'127.0.0.1', PORT:String(appPort),
    XINLIN_DATA_DIR:dir, DUODUO_MULTI_VISITOR:multi?'1':'0', DUODUO_EMBED_PORT:process.env.DUODUO_TEST_EMBED_PORT || '1', DUODUO_LLM_API_KEY:'', NEXT_TELEMETRY_DISABLED:'1'},
  stdio:['ignore','ignore','inherit'],
});
let server = startServer(true);
let db;
async function until(fn, msg) {
  for(let i=0;i<120;i++) {
    if (await fn()) return;
    await wait(50);
  }
  assert.fail(msg);
}
async function api(path, body, method=body?'POST':'GET', status=200, vid=visitor) {
  const res = await fetch(host+'/api/'+path, {method, body:body && JSON.stringify(body),
    headers:{cookie:'dd_vid='+vid,'Content-Type':'application/json'}, signal:AbortSignal.timeout(10000)});
  const text = await res.text();
  assert.equal(res.status,status,path + ': ' + text.slice(0,140));
  if(path!=='chat' || status!==200) return JSON.parse(text);
  const events = text.split('\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
  assert.equal(events.at(-1)?.type,'done',text.slice(-500));
  return events[0];
}
try {
  await until(()=>fetch(host+'/api/pets',{headers:{cookie:'dd_vid='+visitor}}).then(r=>r.ok,()=>false),'启动失败');
  db = new Database(join(dir,'visitors',visitor+'.db'),{fileMustExist:true});
  const petId = (await api('pets')).pets[0].id;
  const styles=(path,body,method,status)=>api(path,body,method,status,'sample-looks');
  const cards=['duoduo','jingjing','anan','taitai','juanjuan','diandian','gege','yangyang','didi','wanwan','lulu','jiejie'];
  const traits=new Set(), greetings=new Set(), invitations=new Set(), interests=new Set(), focuses=new Set();
  for (const characterId of cards) {
    const {id}=await styles('pets',{name:'伙伴',characterId});
    const {meta,prompt}=await styles('prompt?petId='+id);
    assert.equal(meta.card.id,characterId);
    assert.match(prompt,/PuffPal/);
    assert.ok(prompt.includes(meta.card.trait) && prompt.includes(meta.card.rhythm));
    assert.ok(meta.card.checkIn && meta.card.starter && meta.card.familiar);
    assert.ok(prompt.includes(meta.card.interests) && prompt.includes(meta.card.focus));
    invitations.add(meta.card.checkIn); interests.add(meta.card.interests); focuses.add(meta.card.focus);
    traits.add(meta.card.trait); greetings.add(meta.card.greeting);
    await styles('settings',{avatar:characterId});
    assert.equal((await styles('settings')).avatar,characterId);
  }
  assert.equal(traits.size,12); assert.equal(greetings.size,12);
  assert.deepEqual([invitations.size,interests.size,focuses.size],[12,12,12]);
  const one=(await styles('pets')).pets.find(p=>p.character_id==='wanwan');
  const path='pets/'+one.id;
  await styles(path,{color:'#71d4ce',size:130,face:'face-3',hat:'hat-6',glasses:'glasses-5'},'PATCH');
  for (const expression of ['neutral','happy','angry','thinking','shook','curious','wink','sleepy','sad','worried','skeptical','focused','excited','calm','shy','confused']) {
    const {pet}=await styles(path,{characterId:'taitai',expression},'PATCH');
    assert.deepEqual([pet.role_id,pet.kit,pet.character_id,pet.size,pet.color,pet.expression,pet.hat,pet.glasses,pet.face],
      ['wanwan','wanwan','taitai',130,'#71d4ce',expression,'hat-6','glasses-5','face-3']);
  }
  for (const bad of [{size:64},{size:131},{size:'80'},{color:'#fff'},{hat:'face-3'},{face:'face-7'},{expression:'unknown'},{expression:['happy']},{characterId:'none'},{roleId:'none'},{preset:'constructor'},{preset:''}]) {
    await styles(path,bad,'PATCH',400);
    await styles('pets',{name:'伙伴',...bad},'POST',400);
  }
  const saved=(await styles('pets')).pets.find(p=>p.id===one.id);
  assert.equal(saved.size,130); assert.equal(saved.color,'#71d4ce');
  const cleared=(await styles(path,{hat:null,glasses:null,face:null,size:65},'PATCH')).pet;
  assert.deepEqual([cleared.hat,cleared.glasses,cleared.face,cleared.size],[null,null,null,65]);
  await styles('settings',{avatar:one.id});
  assert.equal((await styles('settings')).avatar,one.id);
  await api('settings',{avatar:one.id},'POST',400);
  await styles(path,undefined,'DELETE');
  assert.equal((await styles('settings')).avatar,'jingjing');
  const sentinel='puffpal-test-credential';
  await styles('settings',{apiKey:sentinel});
  assert.equal((await styles('settings')).ownKey,true);
  assert.ok(!JSON.stringify(await styles('settings')).includes(sentinel));
  assert.ok(!JSON.stringify(await styles('export')).includes(sentinel));
  assert.equal((await styles('settings')).localDictation,false);
  await styles('dictation',{},'POST',403);
  console.log('✓ 十二组独立角色、头像跟随与删除恢复、十六种表情、换形保留配饰、尺寸边界和访客语音隔离');
  const other = (await api('pets',{name:'苔苔',characterId:'taitai',roleId:'jiejie'})).id;
  const session = async (id=petId)=>(await api('sessions',{petId:id})).id;
  const blank = await Promise.all(Array.from({length:6},()=>session()));
  assert.equal(new Set(blank).size,1);
  const sid=blank[0], otherId=await session(other);
  await api('sessions/'+sid,undefined,'GET',404,'sample-visitor-b');
  await api('prompt?petId='+other+'&sessionId='+sid,undefined,'GET',404);
  await api('memory?petId='+other+'&sessionId='+sid,undefined,'GET',404);
  console.log('✓ 并发新建去重、访客与宠物隔离');
  await api('settings',{petId,localSemantic:true},'POST',400);
  assert.equal((await api('chat',{sessionId:sid,content:'未连接模型'},'POST',400)).code,'NO_KEY');
  assert.equal((await api('sessions/'+sid)).messages.length,0);
  const baseUrl='http://127.0.0.1:'+port+'/v1';
  await api('settings',{baseUrl,model:'local-mock'});
  const insert=db.prepare('INSERT INTO messages(id,session_id,role,content,created_at) VALUES(?,?,?,?,?)');
  const old=Date.now()-86400000*8;
  db.transaction(()=>{
    for(let i=0;i<164;i++) {
      const text=i===0?'原句'.repeat(900)+'我和阿沐约好 4 月 16 日在银杏书店门口见面。':
        i===1?'宠物虚构的银杏书店和小灰。':'第'+i+'条日常消息。';
      insert.run('m'+i,sid,i%2?'assistant':'user',text,old+Math.floor(i/4));
    }
  })();
  const ids=[];
  let cursor;
  do {
    const r=await api('sessions/'+sid+'?limit=60'+(cursor?'&before='+cursor:''));
    assert.ok(r.messages.length<=60);
    ids.unshift(...r.messages.map(m=>m.id));
    cursor=r.nextBefore;
  } while(cursor);
  assert.deepEqual(ids, Array.from({length:164},(_,i)=>'m'+i));
  await api('sessions/'+otherId+'?limit=60&before=m1',undefined,'GET',404);
  console.log('✓ 164 条消息、同毫秒排序、三页无漏无重、跨会话游标拒绝');
  const found = await api('sessions/search',{petId,query:'第33条日常'});
  assert.deepEqual(found.matches.map(m=>m.id),['m33']);
  assert.equal((await api('sessions/search',{petId:other,query:'日常'})).matches.length,0);
  const allSearch={scope:'all',query:'第33条日常'};
  assert.deepEqual((await api('sessions/search',allSearch)).matches.map(m=>[m.id,m.pet_id]),[['m33',petId]]);
  assert.equal((await styles('sessions/search',allSearch)).matches.length,0);
  await api('sessions/search',{query:'日常'},'POST',400);
  console.log('✓ 跨伙伴搜索、访客隔离和无效范围');
  const many = await api('sessions/search',{petId,query:'日常'});
  assert.equal(many.matches.length,30);
  assert.equal(many.more,true);
  const around = await api('sessions/'+sid+'?limit=60&around=m33');
  assert.deepEqual(around.messages.map(m=>m.id),ids.slice(13,73));
  assert.equal(around.nextBefore,'m13');
  assert.equal(around.nextAfter,'m72');
  const later = await api('sessions/'+sid+'?limit=60&after='+around.nextAfter);
  assert.deepEqual(later.messages.map(m=>m.id),ids.slice(73,133));
  const end = await api('sessions/'+sid+'?limit=60&around=m163');
  assert.equal(end.messages.length,60);
  assert.equal(end.nextAfter,null);
  await api('sessions/'+otherId+'?around=m33',undefined,'GET',404);
  await api('sessions/'+sid+'?before=m11&after=m12',undefined,'GET',400);
  console.log('✓ 搜索与同毫秒锚点、向后翻页、末条上下文、拒绝跨会话定位');
  const day = n=>new Date(n+8*3600_000).toISOString().slice(0,10);
  const d = day(old);
  const detail = await api('diary?date='+d+'&preview=1');
  assert.equal(detail.items[0].anchorId,'m162');
  assert.match(detail.items[0].summary,/第162条日常/);
  assert.equal(detail.pending,true);
  const modelDay=await api('diary?date='+d);
  assert.equal(modelDay.items[0].anchorId,'m0');
  assert.equal(modelDay.items[0].excerpt,false);
  assert.equal((await api('diary?date='+d+'&preview=1')).pending,false);
  await api('diary?date=2026-02-29',undefined,'GET',400);
  const moodTime=Date.parse('2026-02-28T16:01:00Z');
  db.prepare('INSERT INTO moods(id,session_id,pet_id,mood,created_at) VALUES(?,?,?,?,?)').run('mood-earlier',sid,petId,'happy',moodTime);
  assert.equal((await api('diary?date=2026-03-01&preview=1')).moods[0].mood,'happy');
  assert.equal((await api('diary?month=2026-03')).days.find(e=>e.day==='2026-03-01').count,0);
  assert.equal((await api('sessions/'+sid+'?limit=1')).mood,null);
  console.log('✓ 日历摘录回原句、摘要缓存、跨月心情、旧心情不进入当前对话');
  const preview=(sessionId,question)=>api('prompt?'+new URLSearchParams({sessionId,question}));
  const ask=(sessionId,content)=>api('chat',{sessionId,content});
  const prefs=async ()=>(await api('memory?petId='+petId)).prefs;
  const question='我和谁约在银杏书店，约的是几号？';
  await api('mood',{petId,sessionId:sid,mood:'calm'});
  const first=await preview(sid,question);
  assert.ok(first.context.messages.length<=60);
  assert.equal(first.context.mood,'平静');
  assert.match(first.prompt,/阿沐约好 4 月 16 日/);
  assert.doesNotMatch(first.prompt,/宠物虚构/);
  await ask(sid,question);
  assert.equal(streams.at(-1)[0].content,first.prompt);
  await until(()=>db.prepare("SELECT 1 FROM session_summaries WHERE session_id=? AND status='ready'").get(sid),'摘要未生成');
  const context=(await preview(sid,question)).context;
  assert.match(context.summary,/散步/);
  assert.match(context.quotes[0].text,/阿沐/);
  assert.doesNotMatch((await preview(otherId,question)).prompt,/阿沐/);
  console.log('✓ 长文末尾名字和日期、心情、摘要遗漏补回、实际流式请求与预览一致');
  const save=content=>api('memory',{intent:'remember',petId,content,sourceMessageId:'m0'});
  const note=(await save('我现在喝咖啡喜欢点热的燕麦拿铁。')).pref;
  assert.equal((await save(note.content)).pref.code,note.code);
  await api('memory',{intent:'remember',petId:other,content:'错误记录',sourceMessageId:'m0'},'POST',409);
  await api('memory',{intent:'remember',petId,content:'错误记录',sourceMessageId:'m1'},'POST',409);
  assert.equal((await prefs())[0].source_session_id,sid);
  const next=await session();
  const coffee='我平时喜欢喝什么？';
  assert.match((await preview(next,coffee)).prompt,/燕麦拿铁/);
  assert.deepEqual((await preview(next,'我平时爱喝什么？')).memory.used.map(p=>p.code),[note.code]);
  assert.deepEqual((await preview(next,'我喜欢喝的是什么？')).memory.used.map(p=>p.code),[note.code]);
  assert.deepEqual((await preview(next,'我最爱吃什么？')).memory.used,[]);
  assert.doesNotMatch((await preview(next,'想学游泳')).prompt,/燕麦拿铁/);
  const event=await ask(next,coffee);
  assert.deepEqual(event.recalled,[note.code]);
  assert.match(streams.at(-1)[0].content,/燕麦拿铁/);
  assert.doesNotMatch(streams.at(-1)[0].content,/阿沐/);
  await api('memory/'+note.code,{content:'我喜欢喝热牛奶。'},'PATCH');
  assert.match((await preview(next,coffee)).prompt,/热牛奶/);
  assert.doesNotMatch((await preview(next,'拿铁')).prompt,/热牛奶/);
  await api('memory/'+note.code,{status:'paused'},'PATCH');
  assert.deepEqual((await preview(next,coffee)).memory.used,[]);
  await api('memory/'+note.code,{status:'active'},'PATCH');
  await api('settings',{petId,memoryEnabled:false});
  assert.deepEqual((await preview(next,coffee)).memory.used,[]);
  await api('memory',{intent:'remember',petId,content:'暂停时禁止写入'},'POST',409);
  await api('settings',{petId,memoryEnabled:true});
  await api('memory/'+note.code,undefined,'DELETE');
  assert.deepEqual(await prefs(),[]);
  console.log('✓ 原句归属、手动记忆、跨对话相关性、编辑、单条暂停、整体暂停、删除');
  const cat=await save('我给湖边的那只猫起了个名字，叫小满。');
  const identity=await save('我的名字叫小鱼。');
  const catQuestion=await preview(next,'你还记得我的猫叫什么吗？');
  assert.deepEqual(catQuestion.memory.used.map(p=>p.code),[cat.pref.code]);
  assert.deepEqual((await preview(next,'我的名字是什么？')).memory.used.map(p=>p.code),[identity.pref.code]);
  const countBefore = db.prepare('SELECT count(*) AS n FROM messages').get().n;
  const fields = {petId,sessionId:next,question:'你还记得我的猫叫什么吗？'};
  const probe = await api('prompt',fields);
  assert.deepEqual(probe.notes,[cat.pref.content]);
  assert.equal(probe.prompt,catQuestion.prompt);
  assert.doesNotMatch(JSON.stringify(probe),/小鱼/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM messages').get().n,countBefore);
  await api('prompt',{...fields,petId:other},'POST',404);
  await api('prompt',{...fields,question:'长'.repeat(301)},'POST',400);
  console.log('✓ 只读回忆预览与实际检索一致，未写入聊天，也未返回无关记忆');
  const catThread=await session();
  await ask(catThread,'还记得湖边的小猫吗？');
  await ask(catThread,'那后来呢？');
  assert.deepEqual((await preview(catThread,'它叫什么来着？')).memory.used.map(p=>p.code),[cat.pref.code]);
  assert.deepEqual((await preview(catThread,'那狗叫什么来着？')).memory.used,[]);
  assert.deepEqual((await preview(next,'它叫什么来着？')).memory.used,[]);
  console.log('✓ 饮品问法、连续两轮追问、明确切换主题和新会话不借用旧会话的主语');
  // The latest user sentence may itself say “it”. Never use a suggestion in an
  // assistant reply as the source of a saved fact.
  const pronouns=await session();
  const baseTime=Date.now()-5000;
  insert.run('p0',pronouns,'user','今天下课早，去湖边走了一圈。',baseTime);
  insert.run('p1',pronouns,'assistant','你有碰到那只小猫吗？',baseTime+1);
  insert.run('p2',pronouns,'user','碰到了！它今天居然主动跑来蹭我。',baseTime+2);
  insert.run('p3',pronouns,'assistant','它是不是叫一个虚构名字？',baseTime+3);
  const pronoun='你还记得它叫什么吗？';
  assert.deepEqual((await preview(pronouns,pronoun)).memory.used.map(p=>p.code),[cat.pref.code]);
  assert.deepEqual((await ask(pronouns,pronoun)).recalled,[cat.pref.code]);
  assert.doesNotMatch(streams.at(-1)[0].content,/虚构名字/);
  await ask(pronouns,'我刚买了一把吉他，它是蓝色的。');
  assert.deepEqual((await preview(pronouns,'它叫什么？')).memory.used,[]);
  for (const q of ['你都记住了哪些关于我的事？','你还记得我之前说过什么吗','你记得哪些事？']) {
    assert.deepEqual(new Set((await preview(pronouns,q)).memory.used.map(p=>p.code)),new Set([cat.pref.code,identity.pref.code]));
  }
  assert.deepEqual((await preview(pronouns,'你还记得我说过喜欢什么音乐吗？')).memory.used,[]);
  console.log('✓ 多次指代、助手建议不成为记忆、话题切换和泛问范围');
  const alias=await save('我给湖边的小猫起了个名字，叫小满。');
  assert.equal((await prefs()).length,3);
  assert.equal((await preview(next,'你还记得我的猫叫什么吗？')).memory.used.length,1);
  await api('memory/'+alias.pref.code,undefined,'DELETE');
  await api('memory/'+cat.pref.code,undefined,'DELETE');
  await api('memory/'+identity.pref.code,undefined,'DELETE');
  const distances = [await save('我跑步的目标是1.5公里。'), await save('我跑步的目标是15公里。')];
  assert.equal((await preview(next,'我跑步的目标是多少？')).memory.used.length,2);
  for (const d of distances) await api('memory/'+d.pref.code,undefined,'DELETE');
  const schedule = db.prepare("INSERT INTO prefs(code,pet_id,kind,content,due_at,created_at,updated_at) VALUES(?,?,'event',?,?,?,?)");
  const now=Date.now();
  schedule.run('t1',petId,'明天去上课',now+86400000,now,now);
  schedule.run('t2',petId,'下周交报告',now+86400000*7,now,now);
  schedule.run('t3',petId,'上个月的考试',now-86400000*30,now,now);
  assert.deepEqual((await preview(next,'这几天我有什么安排？')).memory.used.map(p=>p.code),['t1','t2']);
  db.prepare("DELETE FROM prefs WHERE code IN ('t1','t2','t3')").run();
  console.log('✓ 区分自己的名字和猫名、按到期日期回忆未来安排');
  await ask(next,fact);
  await until(async ()=>(await prefs())[0]?.content===fact,'未抽取');
  const item=(await prefs())[0];
  assert.notEqual(item.code,note.code);
  await ask(next,correction);
  await until(async ()=>(await prefs())[0]?.content===correction,'未纠正');
  assert.equal((await prefs()).length,1);
  assert.equal((await prefs())[0].code,item.code);
  const follow=await preview(next,'那后来呢？');
  assert.equal(follow.memory.used[0]?.content,correction);
  assert.deepEqual((await preview(next,'那游泳呢？')).memory.used,[]);
  for (const [id,content,updated] of [['conflict',mismatch,0],['moved',moved,1]]) {
    insert.run(id,next,'user',content,Date.now());
    const result=await api('memory',{sessionId:next,sourceMessageId:id});
    assert.deepEqual([result.added,result.updated],[0,updated],id);
  }
  assert.deepEqual((await prefs()).map(p=>[p.code,p.fact_key,p.content,p.source_message_id]),
    [[item.code,'walk.place',moved,'moved']]);
  assert.equal((await preview(await session(),'我现在去哪儿散步？')).memory.used[0]?.content,moved);
  console.log('✓ 明确改口后沿用原记忆编号和属性，新会话读到更正，拒绝目标冲突');
  await api('memory/'+item.code,{content:'晚饭后会去林荫道散步。'},'PATCH');
  await ask(next,correction);
  await until(()=>db.prepare("SELECT 1 FROM memory_jobs WHERE status='done' AND source_message_id=(SELECT id FROM messages WHERE session_id=? AND role='user' ORDER BY rowid DESC LIMIT 1)").get(next),'等待编辑后提取');
  assert.equal((await prefs())[0].content,'晚饭后会去林荫道散步。');
  for (const content of ['无确切证据','解析失败']) {
    insert.run(content,next,'user',content,Date.now());
    await api('memory',{sessionId:next,sourceMessageId:content});
  }
  assert.equal((await prefs()).length,1);
  assert.equal(attempts,1);
  assert.ok(db.prepare("SELECT 1 FROM memory_jobs WHERE status!='done' AND source_message_id='解析失败'").get());
  await api('memory/'+item.code,undefined,'DELETE');
  db.prepare('DELETE FROM memory_jobs WHERE source_message_id=?').run(item.source_message_id);
  await api('memory',{sessionId:next,sourceMessageId:item.source_message_id});
  assert.deepEqual(await prefs(),[]);
  console.log('✓ 自动提取、纠错、指代追问、坏 JSON 重试标记、拒绝无原句、已删记忆不回流');
  insert.run('slow',next,'user','等待中的记忆',Date.now());
  const work = api('memory',{sessionId:next,sourceMessageId:'slow'});
  await until(()=>db.prepare("SELECT 1 FROM memory_jobs WHERE source_message_id='slow' AND status='running'").get(),'任务未开始');
  await api('settings',{petId,memoryEnabled:false});
  await api('settings',{petId,memoryEnabled:true});
  await work;
  assert.deepEqual(await prefs(),[]);
  await api('pets/'+other,undefined,'DELETE');
  await api('sessions/'+otherId,undefined,'GET',404);
  assert.equal((await api('pets')).pets.length,1);
  console.log('✓ 关闭记忆后迟到结果丢弃、删除宠物只清理其会话');
  await testCompanionUpdates(baseUrl);
  await testContinuity(baseUrl);
  await testSharedMemory(baseUrl);
  await testGroups(baseUrl);
  if (process.env.DUODUO_TEST_EMBED_PORT) {
    const closed=once(server,'exit');
    server.kill('SIGTERM');
    await closed;
    server=startServer(false);
    await until(()=>fetch(host+'/api/pets').then(r=>r.ok,()=>false),'本机模式启动失败');
    const localPet=(await api('pets')).pets[0].id;
    const localSession=await session(localPet);
    const localSave=async content=>(await api('memory',{intent:'remember',petId:localPet,content})).pref;
    const study=await localSave('我喜欢在图书馆三楼西侧靠窗的位置自习。');
    await localSave('我给湖边的那只猫起了名字，叫小满。');
    await localSave('我习惯晚饭后戴上耳机去操场走两圈。');
    await localSave('每次交稿之前我都会因为格式问题而焦虑。');
    const reading='我平时喜欢去哪看书？';
    assert.deepEqual((await preview(localSession,reading)).memory.used.map(p=>p.code),[study.code]);
    const q='我平时想安静地读几页书会去哪里？';
    assert.equal((await preview(localSession,q)).memory.method,'none');
    await api('settings',{baseUrl,model:'local-mock',petId:localPet,localSemantic:true});
    assert.deepEqual((await preview(localSession,reading)).memory.used.map(p=>p.code),[study.code]);
    const semantic=(await preview(localSession,q)).memory;
    assert.equal(semantic.method,'semantic');
    assert.deepEqual(semantic.used.map(p=>p.code),[study.code]);
    assert.deepEqual((await ask(localSession,q)).recalled,[study.code]);
    assert.match(streams.at(-1)[0].content,/图书馆三楼/);
    const friend=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const another=await session(friend);
    await api('settings',{petId:friend,localSemantic:true});
    const shared=(await preview(another,q)).memory;
    assert.equal(shared.method,'semantic');
    assert.deepEqual(shared.used.map(p=>p.source_name),['朵朵']);
    const room=(await api('sessions',{members:[friend,localPet]})).id;
    const groupRecall=await api('chat',{sessionId:room,targetId:friend,content:q});
    assert.deepEqual(groupRecall.recalled,[study.code]);
    assert.match(streams.at(-1)[0].content,/图书馆三楼/);
    assert.equal((await preview(localSession,'那我今天打篮球怎么样')).memory.method,'none');
    await api('memory/'+study.code,{status:'paused'},'PATCH');
    assert.equal((await preview(localSession,q)).memory.method,'none');
    await api('memory/'+study.code,{status:'active'},'PATCH');
    await api('settings',{petId:localPet,memoryEnabled:false});
    assert.equal((await preview(localSession,q)).memory.method,'none');
    assert.deepEqual((await preview(another,q)).memory.used,[]);
    console.log('✓ 真实本机嵌入模型：跨伙伴单聊、群聊点名、无共词找回、无关话题、单条暂停和整体暂停');
  }
} finally {
  db?.close();
  if (server.exitCode===null && !server.signalCode) {
    const closed=once(server,'exit');
    server.kill('SIGTERM');
    await closed;
  }
  model.close();
  rmSync(dir,{recursive:true,force:true});
}
