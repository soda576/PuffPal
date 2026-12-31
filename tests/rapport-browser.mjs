import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { lab } from './lab.mjs';

const dir=resolve(process.env.QA_DIR||'output/playwright/PuffPal-v12');
mkdirSync(dir,{recursive:true});
const day='2026-12-28';
await lab(async({api,first,base,db})=>{
  for (const [roleId,name] of Object.entries({jiejie:'姐姐',juanjuan:'卷卷',diandian:'点点',taitai:'苔苔',gege:'格格',lulu:'露露',jingjing:'晶晶',anan:'安安',yangyang:'洋洋',didi:'滴滴',wanwan:'弯弯'}))
    await api('pets',{roleId,name,characterId:roleId});
  const story='今天在小区门口碰到一只白猫，尾巴尖是黑的。';
  const talks=[
    ['第一次沿河走这么远。','河岸探险，今天开张啦！'],
    ['之前都坐车，走路才看到这些。','车窗错过的小彩蛋。'],
    ['一会儿想说说最近烦心的事。','好啊，听你说。'],
    ['今天只想吐槽，你先听我说。','好，今天主意都先收起来。'],
    ['今天去了学校旁边的旧书店。','淘到什么宝了吗？'],
    ['翻到一本旧地图册。','一翻页就可以出发。'],
    ['想起以前一起看地图的人了。','嗯，想起那个人了。'],
    ['先听我说说吧。','你说，我在听。'],
    ['今天提前出门，想慢慢走回去。','今天走散步专线呀。'],
    ['路过花店，门口摆满了小雏菊。','这条路长出了一点春天。'],
    ['拐过去就是小区了。','散步专线快到站了。'],
    [story,'那就叫它「蘸墨」吧，尾巴像刚点了一下墨水。'],
  ];
  const insert=db.prepare('INSERT INTO messages(id,session_id,role,content,created_at,care_hint) VALUES (?,?,?,?,?,?)');
  let sid;
  for (let i=0;i<12;i++) {
    if(i%4===0) sid=(await api('sessions',{petId:first})).id;
    const ts=Date.parse(day+'T15:30:00+08:00')-(3-Math.floor(i/4))*86400000+i*90000;
    const listen=i===3||i===7;
    insert.run('u'+i,sid,'user',talks[i][0],ts,listen?'listen':null);
    insert.run('a'+i,sid,'assistant',talks[i][1],ts+5000,null);
    db.prepare('UPDATE sessions SET title=?,updated_at=? WHERE id=?').run(i<4?'河边的散步':i<8?'旧书店':'回家路上的小猫',ts,sid);
  }
  const original=await api('memory',{intent:'remember',petId:first,content:story,sourceMessageId:'u11',scope:'shared'});
  const edited='小区门口有只尾巴尖是黑色的白猫。';
  await api('memory/'+original.pref.code,{content:edited},'PATCH');
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
  const context=await browser.newContext({viewport:{width:1432,height:880}});
  const page=await context.newPage();
  const url=base+'/?pet='+first+'&session='+sid;
  const errors=[];
  let chats=0;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=500)errors.push(r.status()+' '+r.url().split('?')[0]);});
  page.on('request',r=>{if(r.url().endsWith('/api/chat'))chats++;});
  page.setDefaultTimeout(6500);
  const btn=name=>page.getByRole('button',{name,exact:true});
  const field=page.getByRole('textbox',{name:'消息输入'});
  const card=page.getByRole('region',{name:'主动问候'});
  const switcher=page.getByRole('switch',{name:'主动问候'});
  const bond=page.getByRole('region',{name:'相处记录'});
  const shot=async name=>{
    await wait(320);
    await page.screenshot({path:join(dir,name+'.png')});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  };
  const open=async()=>{
    await page.goto(url);
    await field.waitFor();
    await page.getByText(story,{exact:true}).first().waitFor();
  };
  const openPanel=async name=>{
    if(!await page.locator('.appearance-panel.open').count()) await btn('打开朵朵的外观与性格').click();
    await page.locator('.settings-rows .row-item').filter({hasText:name}).click();
  };
  try {
    await open();
    await openPanel('性格');
    const role=page.getByRole('region',{name:'性格预览'});
    await role.getByRole('button',{name:'先听我说'}).click();
    await shot('01-listen');
    const samples=new Set(),gestures=new Set();
    for (const chip of await role.getByRole('group',{name:'性格',exact:true}).locator('button').all()){
      await chip.click();
      samples.add(await role.locator('.sample-answer').innerText());
      const replay=role.getByRole('button',{name:/重播动作/});
      await replay.click();
      const art=role.locator('.role-profile [data-habit]');
      await art.waitFor();
      const name=await art.getAttribute('data-habit');
      assert.equal(await replay.getAttribute('aria-label'),'重播动作 '+name);
      const before=await art.evaluate(el=>el.style.translate+' '+el.style.scale);
      await page.waitForFunction(b=>{
        const el=document.querySelector('.role-profile [data-habit]');
        return el && el.style.translate+' '+el.style.scale!==b;
      },before);
      gestures.add(name);
    }
    assert.equal(samples.size,12);
    for(const scene of ['随口聊','一起想办法']) {
      await role.getByRole('button',{name:scene}).click();
      const questions=new Set(),replies=new Set();
      for(const chip of await role.getByRole('group',{name:'性格',exact:true}).locator('button').all()) {
        await chip.click();
        questions.add(await role.locator('.role-sample p').first().innerText());
        replies.add(await role.locator('.sample-answer').innerText());
      }
      assert.equal(questions.size,1,scene+'切换角色时保留同一个问题');
      assert.equal(replies.size,12);
      if (scene==='随口聊') await shot('12-talk');
    }
    assert.equal(gestures.size,12);
    assert.equal(chats,0);
    assert.equal((await api('pets')).pets.find(p=>p.id===first).role_id,'duoduo');
    await role.getByRole('button',{name:'行动派'}).click();
    await shot('02-example');
    assert.doesNotMatch(await role.locator('.role-description').innerText(),/^你|说清做到/);
    await btn('用这种性格').click();
    await page.locator('.row-item').filter({hasText:'行动派'}).waitFor();
    await page.reload();
    await page.locator('.row-item').filter({hasText:'行动派'}).waitFor();
    await openPanel('性格');
    await role.getByRole('button',{name:'活泼爱接梗'}).click();
    await btn('用这种性格').click();
    console.log('✓ 同一场景比较十二种性格，12 种动作逐个重播并比对位移和缩放，明确应用、刷新保留');

    await openPanel('相处记录');
    await btn('按这个来').waitFor();
    assert.equal(await bond.locator('.bond-timeline a').count(),3);
    await shot('03-bond');
    await btn('按这个来').click();
    await bond.locator('button[aria-pressed=true]').filter({hasText:'先听我说'}).waitFor();
    const emptyId=(await api('sessions',{petId:first})).id;
    await page.goto(base+'/?pet='+first+'&session='+emptyId);
    await page.locator('.starters').waitFor();
    await page.locator('.starters').getByText('先听我说说').waitFor();
    assert.doesNotMatch(await page.locator('.welcome strong').innerText(),/[？?]/);
    await shot('11-quiet');
    await open();
    await openPanel('相处记录');
    await btn('顺着聊').click();
    await bond.locator('button[aria-pressed=true]').filter({hasText:'顺着聊'}).waitFor();
    await btn('预览问候').click();
    await bond.locator('.visit-preview').getByText(/接着聊/).waitFor();
    assert.equal(await switcher.getAttribute('aria-checked'),'false');
    await switcher.click();
    await bond.locator('[role=switch][aria-checked=true]').waitFor();
    await shot('04-invite-preview');
    assert.equal(await card.count(),0);
    await btn('返回').click();
    await field.fill('我写到一半了');
    await wait(2700);
    assert.equal(await card.count(),0);
    assert.equal(await field.inputValue(),'我写到一半了');
    await field.fill('');
    await card.waitFor();
    // A second tab can revoke sharing after this tab has rendered the offer.
    await api('memory/'+original.pref.code,{scope:'private'},'PATCH');
    await card.getByRole('button',{name:'接着聊'}).click();
    await card.waitFor({state:'hidden'});
    assert.equal(await page.locator('.check-banner.opened').count(),0,'旧问候不能打开已收回的书签');
    assert.equal(chats,0);
    await api('memory/'+original.pref.code,{scope:'shared'},'PATCH');
    db.prepare("DELETE FROM settings WHERE key='care.seen'").run();
    await open();
    await card.waitFor();
    console.log('✓ 邀请出现后撤回共享，旧页面不能展开记忆');
    await shot('05-invite');
    await card.getByRole('button',{name:'接着聊'}).click();
    await page.locator('.check-banner.opened').waitFor();
    assert.equal(await page.locator('.check-banner.opened p').innerText(),edited);
    assert.equal(await field.inputValue(),'');
    await btn('收起回访').click();
    await open();
    await wait(2700);
    assert.equal(await card.count(),0);
    await openPanel('相处记录');
    await field.fill('后来，我又看到了它。');
    await bond.getByRole('button',{name:'接着聊'}).click();
    assert.equal(await field.inputValue(),'后来，我又看到了它。');
    assert.equal(await page.locator('.check-banner.opened p').innerText(),edited);
    await btn('收起回访').click();
    await field.fill('');
    await openPanel('相处记录');
    await bond.locator('.bond-timeline a').first().click();
    await page.locator('.located').waitFor();
    assert.equal(await page.locator('.located .bubble').innerText(),talks[0][1]);
    console.log('✓ 接受建议、切回自动、问候预览、草稿避让、接续书签、整天限频和旧对话跳转');

    db.prepare("DELETE FROM settings WHERE key='care.seen'").run();
    db.prepare("UPDATE prefs SET status='paused'").run();
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:390,height:844});
    await open();
    await card.waitFor();
    await shot('06-phone-invite');
    await card.getByRole('button',{name:'聊聊'}).click();
    assert.ok(await field.inputValue());
    assert.equal(chats,0);
    await openPanel('相处记录');
    await switcher.click();
    await bond.locator('[role=switch][aria-checked=false]').waitFor();
    await shot('07-phone-bond');
    await btn('返回').click();
    await openPanel('性格');
    await role.getByRole('button',{name:'先听我说'}).focus();
    await page.keyboard.press('Space');
    await shot('08-phone-role');
    assert.equal(await role.getByRole('button',{name:/重播动作/}).isDisabled(),true);
    await btn('返回').click();
    await page.setViewportSize({width:320,height:620});
    await api('pets/'+first,{callMe:'一个很爱在路边散步的人啊'},'PATCH');
    await open();
    await openPanel('相处记录');
    await btn('预览问候').click();
    await shot('09-mini-bond');
    assert.ok(await bond.locator('.bond-name input').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'专属称呼需要能看到所有字符');
    for (const selector of ['.bond-panel','.bond-timeline','.care-tabs','.visit-preview','.bond-name']) {
      const overflow=await page.locator(selector).evaluate(el=>el.scrollWidth-el.clientWidth);
      assert.ok(overflow<=1,selector+' 溢出 '+overflow);
    }
    await btn('返回').click();
    await openPanel('性格');
    await role.getByRole('button',{name:'坚定可靠'}).click();
    await btn('用这种性格').scrollIntoViewIfNeeded();
    await shot('10-mini-role');
    assert.ok(await role.evaluate(el=>el.scrollWidth-el.clientWidth<=1));
    await page.setViewportSize({width:1320,height:820});
    await field.fill('');
    await api('companionship',{action:'greetings',petId:first,value:true});
    db.prepare("DELETE FROM settings WHERE key='care.seen'").run();
    const tab=await context.newPage();
    tab.setDefaultTimeout(6000);
    await Promise.all([open(),tab.goto(url)]);
    await tab.bringToFront();
    const offers=()=>Promise.all([page,tab].map(p=>p.getByRole('region',{name:'主动问候'}).count()));
    await wait(3300);
    const counts=await offers();
    assert.equal(counts[0]+counts[1],1);
    await (counts[1]?tab:page).getByRole('button',{name:'今天先不了'}).click();
    await page.bringToFront();
    await wait(2500);
    assert.deepEqual(await offers(),[0,0]);
    await tab.close();
    console.log('✓ 320 像素长称呼、双标签页只出现一次、跳过后不再打扰');
    assert.equal(chats,0);
    assert.deepEqual(errors,[]);
    console.log('✓ 手机视图、键盘、减少动态、只填草稿、主动问候关闭');
  } catch(e){
    await page.screenshot({path:join(dir,'failure.png')});
    throw e;
  } finally {
    await browser.close();
  }
},{day});
