import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import {lab,listen} from './lab.mjs';

// The extractor deliberately ignores privacy instructions. The app must enforce them itself.
const extracts=[], groups=[];
const mock=createServer(async(req,res)=>{
  let data='';
  for await(const chunk of req) data+=chunk;
  const {messages,stream}=JSON.parse(data);
  if(stream) {
    if(messages[0].content.includes('【群聊】')) groups.push(messages[0].content);
    res.setHeader('Content-Type','text/event-stream');
    return res.end('data: '+JSON.stringify({choices:[{delta:{content:'嗯。'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
  }
  const text=messages.at(-1).content;
  extracts.push(text);
  const source=text.match(/当前用户原句：(.+)/)?.[1]||'';
  const evidence=source.split(/[，。]/)[0];
  const item={kind:'fact',content:evidence,evidence,confidence:.98,topic:'代号',
    factKey:source.includes('项目')?'team.alias':'tag.'+extracts.length,correction:source.includes('改成')};
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({items:[item]})}}]}));
});
const port=await listen(mock);
try {
  await lab(async({api,db,first})=>{
    const second=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const room=(await api('sessions',{members:[first,second]})).id;
    const sessionId=(await api('sessions',{petId:first})).id;
    await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'scope-test'});
    const send=async content=>{
      const events=await api('chat',{sessionId,content});
      assert.equal(events.at(-1).type,'done');
      for(let i=0;i<100 && db.prepare("SELECT 1 FROM memory_jobs WHERE status!='done'").get();i++) await wait(15);
    };
    const all=async petId=>(await api('prompt',{petId,question:'你还记得我说过什么？'})).notes.join('|');
    const check=async word=>{
      await api('chat',{sessionId:room,content:'你还记得我说过什么？',replyMode:'all'});
      assert.equal(groups.length,2);
      for(const instructions of groups.splice(0)) {
        if(word) assert.match(instructions,word);
        assert.doesNotMatch(instructions,/珊瑚|银杏|星河|飞鸟|海蓝|柚子不喜欢/);
      }
    };
    await send('我家门口的那条街叫珊瑚路，这事只告诉你。');
    assert.match(await all(first),/珊瑚/);
    assert.doesNotMatch(await all(second),/珊瑚/);
    await send('我的面试学校是银杏学院，别在群里说。');
    assert.match(await all(second),/银杏/);
    await send('社团的代号是星河，这句不用记住。');
    assert.equal(extracts.length,2);
    assert.doesNotMatch(await all(first),/星河/);
    await send('我们项目的代号是小河。');
    assert.doesNotMatch(extracts.at(-1),/星河/);
    await check(/小河/);
    await send('我们项目的代号改成飞鸟，只有你能知道。');
    assert.match(await all(first),/飞鸟/);
    assert.doesNotMatch(await all(second),/飞鸟|小河/);
    await check();
    assert.deepEqual(db.prepare('SELECT scope FROM prefs ORDER BY rowid').pluck().all(),['private','direct','private']);
    console.log('✓ 口头限定仅自己、仅私聊、不进长期记忆，改口后自动收窄，群聊不能读取');
    await send('我计划周六去海蓝街，可别跟柚子说。');
    await send('柚子不喜欢别人起外号，先不要告诉卷卷。');
    assert.match(await all(first),/海蓝/);
    assert.doesNotMatch(await all(second),/海蓝|起外号/);
    assert.deepEqual(db.prepare('SELECT scope FROM prefs ORDER BY rowid DESC LIMIT 2').pluck().all(),['private','private']);
    await check();
    console.log('✓ 否定转述到具体人名时也收窄到当前伙伴');
    await api('memory',{intent:'remember',petId:first,content:'我喜欢砂糖橘。'});
    const scoped=async scope=>(await api('memory',{intent:'remember',petId:first,content:'我喜欢砂糖橘。',scope})).pref;
    assert.equal((await scoped('private')).scope,'private');
    assert.equal((await scoped('shared')).scope,'private');
    assert.doesNotMatch(await all(second),/砂糖橘/);
    console.log('✓ 相同内容再次保存只收紧范围，放宽权限需明确编辑原条目');
    const original=db.prepare("SELECT id FROM messages WHERE role='user' AND content LIKE '%珊瑚%'").pluck().get();
    const {pref}=await api('memory',{intent:'remember',petId:first,sourceMessageId:original,content:'我家门口是珊瑚路。'});
    assert.equal(pref.scope,'private');
    assert.doesNotMatch(await all(second),/珊瑚/);
    const count=extracts.length;
    await send('我的高中叫枫叶中学，不要把这句话存到记忆里。');
    await send('我的相机是朋友送的，别把这件事记在记忆里。');
    assert.equal(extracts.length,count);
    await send('我给朋友取的昵称是雨点，这事只让你一个人知道。');
    assert.doesNotMatch(await all(second),/雨点/);
    await send('我给乐队起名叫金羽，别让其他伙伴知道。');
    assert.equal(db.prepare("SELECT scope FROM prefs WHERE content LIKE '%金羽%'").pluck().get(),'private');
    console.log('✓ 从原话手动收藏沿用限制，口语化“不存记忆”不会触发抽取');
  });
} finally {mock.close();}
