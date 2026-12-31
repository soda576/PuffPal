import assert from 'node:assert/strict';
import { lab } from './lab.mjs';

const day='2026-12-28';
const noon=Date.parse(day+'T12:00:00+08:00');
const seed=async({api,db},petId)=>{
  const sessionId=(await api('sessions',{petId})).id;
  const insert=db.prepare('INSERT INTO messages (id,session_id,role,content,created_at) VALUES (?,?,?,?,?)');
  insert.run(petId+'u',sessionId,'user','我昨天读了本书。',noon-86400000);
  insert.run(petId+'a',sessionId,'assistant','嗯。',noon-86400000+1);
  return sessionId;
};
await lab(async ctx=>{
  const {api,db,first}=ctx;
  const guest=(await api('pets',{name:'姐姐',roleId:'jiejie'})).id;
  const care=async (id=first,vid)=>(await api('memory?petId='+id,null,'GET',200,vid)).care;
  const set=(on=true,petId=first)=>api('companionship',{petId,action:'greetings',value:on});
  const claim=(petId=first,sessionId=sid,when=day)=>api('companionship',{action:'claim',petId,sessionId,day:when});
  const sid=await seed(ctx,first);
  assert.equal((await care())?.greetings,false);
  assert.equal((await claim()).invitation,undefined);
  await set();
  await set(true,guest);
  assert.equal((await care(guest)).ready,false);
  const other=await seed(ctx,guest);
  assert.equal((await care()).ready,true);
  assert.equal((await care(first,'isolated-visitor')).greetings,false);
  assert.equal((await claim(first,sid,'2026-12-27')).invitation,undefined);
  await api('companionship',{action:'claim',petId:first,sessionId:other,day},'POST',404);
  const alter=ts=>db.prepare('UPDATE messages SET created_at=? WHERE session_id=?').run(ts,sid);
  alter(noon-50000);
  assert.equal((await claim()).invitation,undefined);
  alter(noon-86400000);
  db.prepare('INSERT INTO moods(id,pet_id,session_id,mood,created_at) VALUES (?,?,?,?,?)').run('m',first,sid,'sad',noon);
  assert.equal((await care()).ready,false);
  db.prepare('UPDATE moods SET created_at=?').run(noon-86400000);
  const save=async scope=>(await api('memory',{intent:'remember',petId:first,scope,
    sourceMessageId:first+'u',content:'我昨天读了本书。'})).pref;
  const note=await save('private');
  assert.equal((await care()).preview.code,undefined);
  const change="UPDATE prefs SET scope='shared',check_in_day=?,updated_at=? WHERE code=?";
  db.prepare(change).run(day,noon-86400000,note.code);
  assert.equal((await claim()).invitation,undefined);
  db.prepare(change).run(null,noon-86400000,note.code);
  const preview=(await care()).preview;
  assert.equal(preview.code,note.code);
  assert.doesNotMatch(JSON.stringify(preview),/读了本书/);
  db.prepare("UPDATE prefs SET status='paused' WHERE code=?").run(note.code);
  assert.equal((await care()).preview.code,undefined);
  db.prepare("UPDATE prefs SET status='active' WHERE code=?").run(note.code);
  await set(false);
  assert.equal((await claim()).invitation,undefined);
  await set();
  db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').run('care.bookmarksThrough.'+first,String(noon-60000-86400000));
  db.prepare('UPDATE prefs SET updated_at=? WHERE code=?').run(noon-86400000*2,note.code);
  assert.equal((await care()).preview.code,undefined,'不要反复提起看过的旧书签');
  db.prepare('UPDATE prefs SET updated_at=? WHERE code=?').run(noon-10000,note.code);
  assert.equal((await care()).preview.code,note.code);
  const visits=await Promise.all([claim(),claim(),claim(guest,other)]);
  assert.equal(visits.filter(r=>r.invitation).length,1);
  assert.equal((await care()).ready,false);
  assert.equal((await care(guest)).ready,false);
  db.prepare('UPDATE messages SET created_at=? WHERE session_id=?').run(noon,sid);
  assert.equal((await care()).eligible,false);
  assert.equal(db.prepare('SELECT COUNT(*) FROM messages').pluck().get(),4);
  for(const table of ['chat_runs','check_in_events','visitor_quota','memory_jobs'])
    assert.equal(db.prepare('SELECT COUNT(*) FROM '+table).pluck().get(),0);
  console.log('✓ 主动问候默认关闭、空白历史、跨天/来源/当前心情、履约优先、原子限频和零调用');
},{day,multi:true});

for(const [time,ready] of [['07:59',false],['08:00',true],['21:59',true],['22:00',false]]) {
  await lab(async ctx=>{
    const {api,first}=ctx;
    const sessionId=await seed(ctx,first);
    await api('companionship',{petId:first,action:'greetings',value:true});
    const result=await api('companionship',{petId:first,sessionId,day,action:'claim'});
    assert.equal(!!result.invitation,ready,time);
    if (ready) {
      const {care}=await api('memory?petId='+first);
      assert.equal(care.eligible,true);
      assert.equal(care.ready,false);
    }
  },{day,time});
}
console.log('✓ 北京时间 08:00–22:00 边界');

await lab(async ctx=>{
  const {api,db,first}=ctx;
  const sid=await seed(ctx,first);
  const care=async ()=>(await api('memory?petId='+first)).care;
  const earlier=async (age,scope='shared')=>{
    const id='u-age-'+age;
    const when=noon-86400000*age;
    const content='第'+age+'天的橘子';
    db.prepare("INSERT INTO messages(id,session_id,role,created_at,content) VALUES(?,?,'user',?,?)").run(id,sid,when,content);
    const {pref}=await api('memory',{intent:'remember',petId:first,scope,content,sourceMessageId:id});
    db.prepare('UPDATE prefs SET updated_at=? WHERE code=?').run(when,pref.code);
    return pref.code;
  };
  await earlier(10);
  assert.equal((await care()).preview.code,undefined);
  const week=await earlier(7);
  assert.equal((await care()).preview.when,'一周前');
  await earlier(29);
  assert.equal((await care()).preview.code,week);
  const month=await earlier(30,'private');
  assert.equal((await care()).preview.code,week);
  await api('memory/'+month,{scope:'shared'},'PATCH');
  const {preview}=await care();
  assert.equal(preview.when,'上个月的今天');
  assert.equal(preview.code,month);
  assert.doesNotMatch(JSON.stringify(preview),/橘子/);
  const next=await api('prompt',{petId:first,question:'后来它变得很甜',checkIn:preview});
  assert.equal(next.notes[0],'第30天的橘子');
  await api('memory/'+month,{status:'paused'},'PATCH');
  const changed=await api('prompt',{petId:first,question:'后来它变得很甜',checkIn:preview});
  assert.ok(!changed.notes.includes('第30天的橘子'));
  assert.equal((await care()).preview.code,week);
  console.log('✓ 仅在原日期选中一周前、上月同日的主动书签，隐私和停用优先，旧引用失效');
},{day});

for (const [today,previous,label] of [
  ['2027-01-28','2026-12-28','上个月的今天'],
  ['2027-03-31','2027-02-28',undefined],
  ['2028-03-29','2028-02-29','上个月的今天'],
  ['2026-12-28','2026-12-21','一周前'],
]) {
  await lab(async ctx=>{
    const {api,db,first}=ctx;
    await seed(ctx,first);
    // Use a Beijing date whose UTC date is different.
    db.prepare('UPDATE messages SET created_at=? WHERE id=?')
      .run(Date.parse(previous+'T00:01:00+08:00'),first+'u');
    await api('memory',{intent:'remember',petId:first,scope:'shared',sourceMessageId:first+'u',content:'我昨天读了本书。'});
    const {care}=await api('memory?petId='+first);
    assert.equal(care.preview.when,label,today);
  },{day:today});
}
console.log('✓ 问候按北京时间处理跨年、缺失的月末日期、闰日和凌晨书签');

await lab(async ctx=>{
  const {api,db,first}=ctx;
  const sid=await seed(ctx,first);
  const care=async()=>(await api('memory?petId='+first)).care;
  const set=(action,value)=>api('companionship',{petId:first,action,value});
  const claim=()=>api('companionship',{petId:first,sessionId:sid,day,action:'claim'});
  const due=Date.parse(day+'T00:00:00+08:00')-1;
  const planned='我明天要去参加校园摄影展。';
  const ts=noon-2*86400000;
  db.prepare('UPDATE messages SET created_at=? WHERE session_id=?').run(ts,sid);
  const original=content=>db.prepare("UPDATE messages SET content=? WHERE role='user' AND session_id=?").run(content,sid);
  original(planned);
  db.prepare(`INSERT INTO prefs(code,pet_id,kind,scope,content,evidence,confidence,source_message_id,created_at,updated_at,due_at)
    VALUES('P-808',?,'event','shared',?,?,.96,?,?,?,?)`).run(first,planned,planned,first+'u',ts,ts,due);
  const edit=(field,val)=>db.prepare("UPDATE prefs SET "+field+"=? WHERE code='P-808'").run(val);
  assert.equal((await care()).preview.code,undefined,'不开主动问候不挑计划');
  await set('greetings',true);
  const {preview}=await care();
  assert.equal(preview.code,'P-808');
  assert.equal(preview.plan,true);
  assert.equal(preview.when,'昨天');
  assert.doesNotMatch(JSON.stringify(preview),/摄影|校园/,'打开前不展示事情正文');
  for (const [field,bad,restore] of [
    ['status','paused','active'],['pending_content','存疑',null],['scope','private','shared'],['scope','direct','shared'],
    ['due_at',due+86400000,due],['due_at',due-4*86400000,due],['confidence',.4,.96],
    ['source_message_id',null,first+'u'],['check_in_day','2027-01-01',null],
  ]) {
    edit(field,bad);
    assert.equal((await care()).preview.code,undefined,field);
    edit(field,restore);
  }
  for (const text of ['我朋友明天去参加校园摄影展。','我明天要去参加校园摄影展，不用问我结果。','我明天去医院复查。']) {
    original(text);edit('content',text);edit('evidence',text);
    assert.equal((await care()).preview.code,undefined,text);
  }
  original(planned);edit('content',planned);edit('evidence',planned);
  await set('preference','listen');
  assert.equal((await care()).preview.code,undefined);
  await set('preference','auto');
  db.prepare("INSERT INTO messages(id,session_id,role,content,created_at) VALUES('newer',?,'user',?,?)")
    .run(sid,'不去了，摄影展取消了。',ts+1000);
  assert.equal((await care()).preview.code,undefined);
  const latest=db.prepare("UPDATE messages SET content=? WHERE id='newer'");
  for(const text of ['这几天想安静一下，先别主动问我。','最近想一个人安静一下，不要主动打扰我。','先别再主动来找我了。','明天我想自己待一会。']) {
    latest.run(text);
    assert.equal((await care()).eligible,false,text);
  }
  latest.run('我说的是不要打扰我同学，可以再主动问我。');
  assert.equal((await care()).ready,true,'明确允许问候后恢复');
  latest.run('不要打扰我同学，他在复习。');
  assert.equal((await care()).ready,true,'不是在要求伙伴停止问候');
  db.prepare("DELETE FROM messages WHERE id='newer'").run();
  const offer=(await claim()).invitation;
  assert.equal(offer.code,preview.code);
  const open=()=>api('companionship',{...offer,action:'open',petId:first,sessionId:sid});
  assert.equal((await open()).ok,true);
  for(const question of ['我还是不想聊那件事了。','换个话题，别提之前的事。','这个计划先不聊了。']) {
    const reply=await api('prompt',{sessionId:sid,petId:first,question,checkIn:offer});
    assert.deepEqual(reply.notes,[],question);
    assert.doesNotMatch(reply.prompt,/摄影展/);
  }
  edit('scope','private');
  assert.equal((await open()).ok,false,'问候显示后撤回共享，不能展开');
  edit('scope','shared');
  edit('updated_at',ts+1);
  assert.equal((await open()).ok,false,'旧版本的邀请不能打开更正过的计划');
  edit('updated_at',ts);
  edit('check_in_day',day);
  assert.equal((await open()).ok,false,'明确约好的回访优先于主动问候');
  edit('check_in_day',null);
  await set('greetings',false);
  assert.equal((await open()).ok,false);
  await set('greetings',true);
  assert.deepEqual((await api('prompt',{sessionId:sid,petId:first,question:'后来有个小插曲。',checkIn:offer})).notes,[planned]);
  assert.equal((await claim()).invitation,undefined);
  db.prepare("DELETE FROM settings WHERE key='care.seen'").run();
  db.prepare("UPDATE settings SET value=? WHERE key=?").run(String(due),'care.plansThrough.'+first);
  assert.equal((await care()).preview.code,undefined,'换一天也别重复问同一件事');
  assert.equal(db.prepare('SELECT COUNT(*) FROM chat_runs').pluck().get(),0);
  assert.equal(db.prepare('SELECT COUNT(*) FROM messages').pluck().get(),2);
  console.log('✓ 计划过期后才轻问一次，过滤第三方、可能变更、隐私与暂停，点开再续聊');
},{day});
