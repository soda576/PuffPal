import assert from 'node:assert/strict';
import {lab} from './lab.mjs';
await lab(async({api,first,db})=>{
 const id=(await api('pets',{roleId:'juanjuan',name:'卷卷'})).id;

 const seat='我每次去图书馆都坐三楼靠窗的座位。',cat='我家的猫叫豆包。', h='我每周六早上都会去青禾书店画水彩。',coffee='我去咖啡店一般只喝热拿铁。';
 const seed=[seat,cat,h,coffee,'我很喜欢用蓝色钢笔写日记。','我每天去操场跑步都会戴耳机。','用户养了一只小狗，名叫年糕。'];
 for(const content of seed) await api('memory',{intent:'remember',petId:first,scope:'shared',content});
 const cases=[
  [1,['我又进图书馆啦','刚进了图书馆。','我又去图书馆自习了。','这会儿在图书馆自习。','到图书馆啦！','回到图书馆了。','换个话题，图书馆，我又来了！']],
  [0,['今天图书馆闭馆了。','早上刷到了图书馆的视频。','我去图书馆门口等人。','我去图书馆旁边吃了饭。','我听朋友说图书馆搬了','我帮室友把书送到了图书馆。','我今天看了本关于图书馆的书。','我今天发现图书馆官网崩了。','我今天看见同学也进了图书馆。','我到图书馆了，今天没打算坐下。','不聊过去，我又去图书馆了。','今天图书馆人多，我就不进去了。','我又到图书馆了，但想换个位置。']],
  [1,['我到图书馆了，准备看书。','我在图书馆写论文。','刚还完书，我又进图书馆自习了。','我去图书馆找座位啦！']],
  [0,['我到图书馆了，今天只还本书就走。','我刚进图书馆，给室友送把钥匙。','我去图书馆借书。','我来图书馆接人。','刚到图书馆，来拿快递。','我刚在图书馆外面买了个面包。','我到图书馆了，马上就走。','我到图书馆了但没进去。','我今天去图书馆看了场展览。','我刚去图书馆，现在已经出来了。','我今天去图书馆办借书证。','明天我打算去图书馆。','我想去图书馆。','我去图书馆还完书准备回家了。','我到图书馆啦，今天不自习。','我去图书馆帮忙整理旧书。','我到了图书馆，和朋友碰头。']],
  [7,['我家小狗跑过来蹭我的手了。','我养的小狗打了个滚。','我家的狗在晒太阳。']],
  [0,['我家狗粮又用完了。','我家小狗不叫年糕了。','我室友养的小狗今天过生日。']],
  [2,['我家猫又翻箱倒柜了。','家里的猫又爬上柜子了。','家里那只猫又在玩毛线了。','我养的那只猫又打翻了水杯。','我家小猫今天粘着我。']],
  [0,['我家的猫已经不叫豆包了。','我家另一只猫也在晒太阳。','我家的猫粮卖完了！','我家的猫砂快用光了。','我家猫咖楼下开了家店。','我家的猫今天走丢了。','我家猫看完医生回来了。','我家猫已经走了，心里很空。','我朋友家的猫又来了。','今天去了家新书店。','我第一次到白桦书店。','我在白桦书店画水彩。','我到操场看球啦。','我玩了个操场跑步的游戏。','我今天写了个日记本应用。','我改喝冰美式了，咖啡店真香。','我又到了咖啡店，今天想换换口味。']],
  [3,['我又来青禾书店了。','刚到青禾书店。','我这会儿在青禾书店画水彩。']],
  [4,['我到了咖啡店。','我刚坐进咖啡馆。']],
  [5,['我开始写日记了。']],[6,['现在去操场跑步啦！']],
 ];
 const preview=async(question,petId=id,sessionId)=>api('prompt',{petId,question,sessionId});
 const misses=[];
 for(const [n,questions] of cases) for(const q of questions) {
   const {notes,sources}=await preview(q);
   if(n ? notes.length!==1 || notes[0]!==seed[n-1] || sources[0]!=='朵朵' : notes.length)
     misses.push({q,want:n,got:notes.map(s=>seed.indexOf(s)+1)});
 }
 assert.deepEqual(misses,[]);
 console.log('✓ '+cases.reduce((n,[,qs])=>n+qs.length,0)+' 个主动联想场景区分本人、地点、活动、改口和宠物名');

 const {prefs}=await api('memory?petId='+first);
 const note=prefs.find(p=>p.content===seat);
 // The memory worker can put the habit marker after the place or omit the pronoun.
 const editSeat=db.prepare('UPDATE prefs SET content=? WHERE code=?');
 for (const variant of ['用户去图书馆自习时习惯坐四楼靠窗的那一排。','用户每次去图书馆自习都习惯坐四楼靠窗的那一排。','去图书馆自习时，习惯坐四楼靠窗。']) {
   editSeat.run(variant,note.code);
   for(const question of ['我到图书馆了，今天只还本书就走。','我刚进图书馆，给室友送把钥匙。','我刚从图书馆出来，准备去吃饭啦。','我去了图书馆，今天是看展。','我去图书馆还书，回寝室自习。'])
     assert.deepEqual((await preview(question)).notes,[],variant+question);
   assert.deepEqual((await preview('刚到图书馆自习啦！')).notes,[variant]);
 }
 editSeat.run(seat,note.code);
 console.log('✓ 3 种提取语序分别核对到馆自习与还书、送物、离开、看展、换地点');
 const last=(await api('sessions',{petId:id})).id;
 const now=Date.now(), again='我今天又到图书馆啦。';
 db.prepare("INSERT INTO messages(id,session_id,role,content,created_at) VALUES('t',?,'assistant',?,?)")
   .run(last,'听朵朵说过，你在三楼有个老位置。',now-10000);
 db.prepare(`INSERT INTO reply_traces(run_id,pet_id,message_id,outcome,reason,method,candidates,evidence,fallback,total_ms)
   VALUES(?,?,'t','done','','familiar',1,?,0,10)`).run('trace',id,JSON.stringify([{code:note.code,version:note.updated_at}]));
 const fresh=(await api('sessions',{petId:id})).id;
 assert.deepEqual((await preview(again,id,fresh)).notes,[],'同一位伙伴短时间换会话也不要反复展示同一条记忆');
 assert.deepEqual((await preview(again,first)).notes,[seat],'别的伙伴照常接话');
 assert.deepEqual((await preview('我以前去图书馆一般坐哪来着？',id,fresh)).notes,[seat]);
 db.prepare('UPDATE prefs SET updated_at=updated_at+1 WHERE code=?').run(note.code);
 assert.deepEqual((await preview(again,id,fresh)).notes,[seat],'改过的记忆可以再提');
 db.prepare("UPDATE prefs SET pending_message_id='q',pending_content='另一说法' WHERE code=?").run(note.code);
 assert.deepEqual((await preview(again,id,fresh)).notes,[],'待确认的内容不主动引用');
 db.prepare("UPDATE prefs SET pending_message_id=NULL,pending_content=NULL,updated_at=? WHERE code=?").run(note.updated_at,note.code);
 db.prepare("UPDATE messages SET created_at=? WHERE id='t'").run(now-25*3600000);
 assert.deepEqual((await preview(again,id,fresh)).notes,[seat]);
 await api('memory/'+note.code,{scope:'private'},'PATCH');
 assert.deepEqual((await preview(again,id,fresh)).notes,[]);
 assert.deepEqual((await preview(again,first)).notes,[seat]);
 console.log('✓ 同一伙伴跨会话联想降频，显式查询、更正、争议、过期和私密边界');
});

await lab(async({api,first,db})=>{
 const misses=[];
 const petId=(await api('pets',{roleId:'jingjing',name:'晶晶'})).id;
 const seat='用户去图书馆看书时习惯坐西区二楼靠窗的位置。',home='用户养了一只名叫梅子的猫。',other='用户的室友养了一只叫栗子的猫。';
 for(const content of [seat,home,other])await api('memory',{petId:first,scope:'shared',content,intent:'remember'});
 const groups=[
  [seat,['刚到图书馆，打算复习一会儿。','我又在图书馆看书了！','我到图书馆啦，准备写份作业。','我在图书馆准备看书。','我到图书馆了，打算自习。','我又走进了图书馆。','我在图书馆复习啦。','我以前在哪儿坐着看书？','我去图书馆总喜欢坐在哪个位置？']],
  [home,['我家的小猫刚才把水杯推下去了。','我的猫今早把我叫醒了。','家里那只猫一直要我抱。','我家小猫又来占我的鼠标了。','我家的猫叫什么呀？']],
  [other,['我室友的猫叫什么名字？']],
  [null,['今天带室友去图书馆。','我早上去图书馆交了申请。','我刚到图书馆，今天不看书。','我在图书馆买的书终于寄到了。','我到图书馆啦，今天只还书，不自习。','刚到图书馆，准备取书，晚饭吃什么好？','去图书馆办证要带什么呀？','我在图书馆找了把伞。','我去图书馆当志愿者，教孩子们看书。','我想问图书馆几点开门？','我在图书馆门前拍了照。','我家小猫碗打翻了。','小区的猫今天又来门口啦。','我同学说我家猫昨天很凶。','我家的猫咪不舒服，准备去看病。','我准备再养一只猫。','我家猫最近不吃东西，有点担心。','我家的猫昨天跑丢了。','我家猫咪咖啡杯在漏水。','我家猫猫头抱枕到啦！','我不想再听以前的事，今天到图书馆啦。','图书馆有暖气吗？','你知道我上次在图书馆见到的是谁吗？','我说过我家猫的生日吗？']]
 ];
 for(const [wanted,qs] of groups){
  for(const question of qs){
   const {notes}=await api('prompt',{petId,question});
   const ok=wanted ? notes.length===1 && notes[0]===wanted : notes.length===0;
   if(!ok) misses.push({question,wanted,notes});
  }
 }
 assert.deepEqual(misses,[]);
 const s=(await api('sessions',{petId})).id;
 const insert=db.prepare('INSERT INTO messages(id,session_id,role,content,created_at) VALUES(?,?,?,?,?)');
 insert.run('owner',s,'user','我家的猫叫什么呀？',Date.now()-250);
 insert.run('pet',s,'assistant','听朵朵说，你家的猫叫梅子。',Date.now()-200);
 for(const question of ['那室友的呢？','那我室友呢？']) {
   const p=await api('prompt',{petId,question,sessionId:s});
   assert.equal(p.reply.mode,'fact');
   assert.deepEqual(p.notes,[other]);
 }
 insert.run('other',s,'user','我今天买了个水杯。',Date.now()-100);
 assert.equal((await api('prompt',{petId,question:'那室友的呢？',sessionId:s})).reply.mode,'talk');
 for(const variant of ['用户家养了一只猫，名叫梅子。','用户的猫咪名叫梅子。','我家里养的猫叫梅子。','家里有一只叫梅子的小猫。','用户养了一只宠物猫，名字是梅子。']) {
   db.prepare('UPDATE prefs SET content=? WHERE pet_id=? AND content LIKE ?').run(variant,first,'%梅子%');
   assert.deepEqual((await api('prompt',{petId,question:'我家猫又来踩键盘了。'})).notes,[variant]);
 }
 console.log('✓ 跨对象追问只补全上一个问题，五种自动整理的动物姓名写法均能唤起');
 console.log('✓ '+groups.reduce((n,[,qs])=>n+qs.length,0)+' 个场景区分座位习惯、场馆信息、养宠归属和拒绝回忆');
});
