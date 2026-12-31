import assert from 'node:assert/strict';
import { lab } from './lab.mjs';

await lab(async({api,db,first:petId})=>{
  const sessionId=(await api('sessions',{petId})).id;
  const alt=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
  const other=(await api('sessions',{petId:alt})).id;
  const state=async()=>api('memory?sessionId='+sessionId);
  const send=async(content)=>{
    const out=await api('chat',{sessionId,content});
    assert.equal(out.at(-1).type,'done');
    const {calendar}=await state();
    assert.equal(calendar.id,out[0].messageId);
    return calendar;
  };
  const apply=(draft,patch={},status=200,visitor)=>api('check-ins',{
    petId,sessionId,id:draft.id,operation:draft.operation,day:draft.day,content:draft.content,scope:'private',
    ...(draft.items.length===1 ? {code:draft.items[0].code,version:draft.items[0].version}:{}),
    ...patch,
  },'POST',status,visitor);
  const month=()=>api('diary?month=2026-12');
  const calendar=async()=> (await month()).days.flatMap(d=>d.checkIns||[]);
  const draft=await send('明天问问我面试怎么样');
  assert.equal(draft.operation,'create');
  assert.equal(draft.day,'2026-12-29');
  assert.match(draft.content,/面试/);
  assert.equal((await state()).prefs.length,0);
  assert.equal(db.prepare('SELECT count(*) FROM memory_jobs').pluck().get(),0);
  await apply(draft,{day:'2026-11-15'},400);
  await apply(draft,{day:'2027-02-29'},400);
  await apply(draft,{petId:alt},404);
  await apply(draft,{sessionId:other},404);
  await apply(draft,{},404,'other-visitor');
  const results=await Promise.all([apply(draft),apply(draft)]);
  assert.equal(results[0].code,results[1].code);
  assert.equal((await calendar()).length,1);
  assert.equal((await state()).prefs[0].scope,'private');
  await apply(draft,{day:'2026-12-30'},409);
  assert.deepEqual((await api('prompt',{petId:alt,question:'我的面试怎么样？'})).notes,[]);
  const list=await send('我们约了哪些回访？');
  assert.equal(list.operation,'list');
  assert.equal(list.items.length,1);
  assert.equal(list.items[0].day,draft.day);
  console.log('✓ 明天回访、先预览、查日历、并发确认幂等、拒绝假日期和跨会话/伙伴/访客');
  const moved=await send('面试的回访改到后天吧');
  assert.equal(moved.operation,'move');
  assert.equal(moved.day,'2026-12-30');
  await apply(moved,{version:-1},409);
  await apply(moved);
  assert.equal((await calendar())[0].check_in_day,moved.day);
  const later=await send('把面试回访改到下周五');
  assert.equal(later.day,'2027-01-08');
  const [note]=(await state()).prefs;
  await api('memory/'+note.code,{intent:'check-in',stamp:note.updated_at,petId,previous:moved.day,day:draft.day},'PATCH');
  await apply(later,{},409);
  const cancel=await send('取消面试的回访');
  assert.equal(cancel.operation,'cancel');
  await apply(cancel);
  assert.deepEqual(await calendar(),[]);
  const history=(await month()).review.changes;
  assert.deepEqual(history.map(r=>r.operation).sort(),['cancel','create','move','move']);
  assert.ok(history.every(r=>r.code===note.code));
  assert.ok(history.some(r=>r.source===cancel.id));
  const vague=await send('下周再问我论文进度');
  assert.equal(vague.day,null);
  await apply(vague,{},400);
  await apply(vague,{dismiss:true});
  await apply(vague,{day:'2027-01-08'},409);
  assert.deepEqual(await calendar(),[]);
  assert.equal((await state()).prefs.length,1);
  console.log('✓ 跨年、日期不确定、放弃、改期、过期版本保护、取消和月报来源');
  await api('memory/'+note.code,undefined,'DELETE');
  assert.deepEqual((await month()).review.changes,[]);
  const old=await send('明天提醒我排练');
  const fresh=await send('下个星期三提醒我取快递');
  await apply(old,{},409);
  await api('settings',{petId,memoryEnabled:false});
  await apply(fresh,{},409);
  await api('settings',{petId,memoryEnabled:true});
  await apply(fresh,{},409);
  await api('sessions/'+sessionId,undefined,'DELETE');
  await apply(fresh,{},404);
  assert.deepEqual(await calendar(),[]);
  console.log('✓ 不会用旧卡覆盖新请求，禁用、删除同步生效');
  const chat=async content=>{
    await api('chat',{sessionId:other,content});
    return (await api('memory?sessionId='+other)).calendar;
  };
  const applyOther=(d,patch={},status=200)=>api('check-ins',{
    petId:alt,sessionId:other,id:d.id,operation:d.operation,day:d.day,content:d.content,scope:'private',
    ...(d.items.length===1?{code:d.items[0].code,version:d.items[0].version}:{}),...patch
  },'POST',status);
  for(const sentence of ['我明天要问我妈妈去哪儿玩。','明天导师可能会问我哪些问题？',
    '朋友说明天再来问我。','请不要明天再问我面试的事。','他说“明天提醒我比赛”。','明天我应该怎么提醒我朋友？']) {
    const answer=await api('chat',{sessionId:other,content:sentence},'POST',400);
    assert.equal(answer.code,'NO_KEY',sentence);
  }
  const unknownDate=await chat('明天或者后天问问我面试怎么样');
  assert.equal(unknownDate.day,null);
  const twoDays=await chat('两天后再问问我排练结果');
  assert.equal(twoDays.day,'2026-12-30');
  assert.equal(twoDays.content,'排练结果');
  const continuation=await chat('周五有面试，周四提醒我先准备简历');
  assert.equal(continuation.day,'2026-12-31');
  assert.equal(continuation.content,'先准备简历');
  await applyOther(continuation);
  const push=await chat('时间推到下周一了。');
  assert.equal(push.operation,'move');
  assert.equal(push.day,'2027-01-04');
  await applyOther(push);
  console.log('✓ 聊天与提醒意图区分、两个候选日期待补、指定日期归属、跨年接续改期');
  const pass=await chat('周五去银杏学院面试，周四想找朵朵练一次，学校名别在群里说。');
  assert.equal(pass.partner.id,petId);
  assert.equal(pass.day,'2026-12-31');
  assert.equal(pass.content,'面试练习');
  await applyOther(pass,{partnerId:'wrong-pet'},409);
  await applyOther(pass,{partnerId:petId,scope:'shared'},400);
  await applyOther(pass,{partnerId:petId});
  const [task]=await calendar();
  assert.equal(task.pet_id,petId);
  assert.equal(task.content,'面试练习');
  const entry=(await month()).review.changes.find(x=>x.source===pass.id);
  assert.equal(entry.petId,petId);
  assert.equal(entry.sourcePetId,alt);
  const receipt=async()=>(await api('memory?sessionId='+other)).appointments.find(a=>a.name==='朵朵');
  assert.equal((await receipt()).day,pass.day);
  const {messageId}=await receipt();
  assert.ok((await api('sessions/'+other)).messages.some(m=>m.role==='assistant'&&m.id===messageId));
  assert.doesNotMatch(JSON.stringify(await receipt()),/银杏|面试练习/);
  const allowed=await api('prompt',{petId,question:'你还记得我的面试吗？'});
  assert.match(allowed.prompt,/面试练习/);
  assert.doesNotMatch(allowed.prompt,/银杏/);
  const agenda=await api('memory?petId='+petId);
  const reschedule=await chat('时间推到下周一了。');
  const forwarded=reschedule.items.find(i=>i.code===task.code);
  assert.ok(forwarded,'发起对话应能管理本人转交的回访');
  assert.equal(forwarded.ownerName,'朵朵');
  assert.equal(reschedule.items.length,2);
  assert.doesNotMatch(JSON.stringify(reschedule),/银杏/);
  await applyOther(reschedule,{code:task.code,version:forwarded.version});
  assert.equal((await receipt()).day,'2027-01-04');
  const ambiguous=await chat('面试练习的回访改到明天或者后天');
  assert.equal(ambiguous.day,null);
  const alternate=(await api('sessions',{petId:alt})).id;
  assert.notEqual(alternate,other);
  await api('chat',{sessionId:alternate,content:'我们约了哪些回访？'});
  assert.ok(!(await api('memory?sessionId='+alternate)).calendar.items.some(i=>i.code===task.code));
  await api('settings',{memoryEnabled:false,petId});
  const paused=await chat('我们约了哪些回访？');
  assert.ok(!paused.items.some(i=>i.code===task.code));
  await api('settings',{memoryEnabled:true,petId});
  console.log('✓ 跨伙伴改期只开放给原发起会话和赴约方，区分模糊日期，遵守暂停');
  const item=agenda.prefs.find(p=>p.code===task.code);
  assert.equal(item.source_message_id,null);
  assert.equal(item.source_msg,null);
  const open={intent:'check-in',petId,stamp:task.updated_at,previous:'2027-01-04',day:null,opened:true};
  await api('memory/'+task.code,open,'PATCH',400);
  await api('memory/'+task.code,{...open,day:'2026-12-28',opened:false},'PATCH');
  await api('memory/'+task.code,{...open,previous:'2026-12-28'},'PATCH');
  assert.equal((await month()).review.changes[0].operation,'open');
  assert.equal((await receipt()).state,'open');
  await api('memory/'+task.code,undefined,'DELETE');
  assert.equal(await receipt(),undefined);
  console.log('✓ 跨伙伴预约只传确认主题，专属拒绝外传，月报保留正确来源和打开状态');
},{day:'2026-12-28',multi:true});

await lab(async({api,first})=>{
  const sessionId=(await api('sessions',{petId:first})).id;
  for(const [content,expected] of [
    ['一月二号提醒我排练','2027-01-02'],
    ['一月十号提醒我排练','2027-01-10'],
    ['六月二十日提醒我排练','2027-06-20'],
    ['十二月三十日提醒我排练','2026-12-30'],
    ['十二月三十一日提醒我排练','2026-12-31'],
    ['二月三十号提醒我排练',null],
    ['一月二号或者一月三号提醒我排练',null],
  ]) {
    const out=await api('chat',{sessionId,content});
    assert.equal(out.at(-1).type,'done');
    const {calendar}=await api('memory?sessionId='+sessionId);
    assert.equal(calendar.day,expected,content);
    assert.equal(calendar.content,'排练');
  }
  console.log('✓ 中文月份和日期用于回访，识别跨年，遇到两个候选或无效日期留给本人选择');
},{day:'2026-12-28'});
