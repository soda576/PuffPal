import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import {lab,listen} from './lab.mjs';

// An overconfident extractor even returns fragments from questions and speculation.
const mock=createServer(async(req,res)=>{
  let body='';
  for await (const data of req) body+=data;
  const {messages,stream}=JSON.parse(body);
  if(stream) {
    res.setHeader('Content-Type','text/event-stream');
    return res.end('data: '+JSON.stringify({choices:[{delta:{content:'好。'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
  }
  const items=['我被录用了','我的猫叫团团','我家离车站很近','我住在海岛上','我想离职','我学的是数学']
    .map((evidence,i)=>({kind:'fact',evidence,content:evidence,confidence:.99,topic:'生活',factKey:'fact.t'+i}));
  items.push({kind:'fact',evidence:'养了一只名叫梅子的小狗',content:'养了一只名叫梅子的小狗。',confidence:.99,topic:'狗名',factKey:'dog.name'});
  items.push({kind:'fact',evidence:'养了一只名叫小夏的猫',content:'养了一只名叫小夏的猫。',confidence:.99,topic:'猫名',factKey:'cat.name'});
  items.push({kind:'fact',evidence:'他是主动去替别人的',content:'用户主动替同事值班',confidence:.99,topic:'值班',factKey:'work.cover'});
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({items})}}]}));
});
const port=await listen(mock);
try {
  await lab(async({api,db,first})=>{
    await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'test'});
    const sessionId=(await api('sessions',{petId:first})).id;
    const say=async(content,s=sessionId)=>{
      const events=await api('chat',{sessionId:s,content,replyMode:'auto'});
      assert.equal(events.at(-1).type,'done');
      for(let i=0;i<100 && db.prepare("SELECT 1 FROM memory_jobs WHERE status!='done'").get();i++)await wait(10);
      return events.at(-1).messageId;
    };
    for(const q of ['他是主动去替别人的，同事家里有事。','你知道我被录用了吗？','如果我住在海岛上，我家离车站很近，会怎么样？','同学以为我想离职。','我学的是数学吗','我的猫叫团团，你猜我被录用了没有？','我家离车站很近。你还记得我学的是数学吗？']) await say(q);
    const facts=()=>db.prepare('SELECT content FROM prefs ORDER BY rowid').pluck().all();
    assert.deepEqual(facts(),['我的猫叫团团','我家离车站很近']);
    console.log('✓ 反问、假设、猜测和他人行为不写成本人的事实，混合消息只保存陈述');
    const second=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const other=(await api('sessions',{petId:second})).id;
    const preview=question=>api('prompt',{petId:second,sessionId:other,question});
    await say('我家的猫叫什么？',other);
    const newer=await api('memory',{intent:'remember',petId:second,content:'我家的猫叫雪球。'});
    for(const q of ['这事你听谁说的？','是谁告诉你的呀？','你怎么知道的','这是谁跟你讲的？',
      '谁告诉你它叫这个名字的？','这个名字你从哪儿听来的？','它的名字你怎么知道的？','你是听谁说它叫这个的呀？']){
      const result=await preview(q);
      assert.deepEqual(result.notes,['我的猫叫团团'],q);
      assert.deepEqual(result.sources,['朵朵']);
      assert.equal(result.method,'source');
    }
    assert.notEqual((await preview('是谁告诉你我养了一条金鱼的？')).method,'source');
    const id=await say('谁告诉你它叫这个名字的？',other);
    const evidence=()=>api('evidence/'+id);
    assert.equal((await api('sessions/'+other)).messages.at(-1).content,'是朵朵跟我说的呀。');
    assert.equal((await evidence()).tokens,undefined);
    assert.deepEqual((await evidence()).notes.map(n=>n.name),['朵朵']);
    const original=(await api('memory?petId='+first)).prefs.find(p=>p.content.includes('团团'));
    await api('memory/'+original.code,{scope:'private'},'PATCH');
    assert.deepEqual((await preview('这事你听谁说的？')).notes,[]);
    assert.deepEqual((await evidence()).notes,[]);
    await api('memory/'+newer.pref.code,undefined,'DELETE');
    assert.deepEqual((await preview('我家的猫叫什么？')).notes,[]);
    for(const content of ['我最喜欢的水果是苹果。','我室友最喜欢的水果是椰子。','我室友的生日是五月九号。'])
      await api('memory',{intent:'remember',petId:first,content});
    await say('还记得我最喜欢什么水果吗？',other);
    const peer=await preview('那室友呢？');
    assert.deepEqual(peer.notes,['我室友最喜欢的水果是椰子。']);
    assert.equal(peer.reply.mode,'fact');
    await say('那室友呢？',other);
    assert.deepEqual((await preview('我呢？')).notes,['我最喜欢的水果是苹果。']);
    await say('我们聊聊别的，外面下雨了。',other);
    assert.ok(!(await preview('那室友呢？')).notes.some(s=>s.includes('苹果')));
    console.log('✓ 只换主语的追问保留上轮属性，不拿室友生日回答水果');
    const confused=await api('memory',{intent:'remember',petId:first,content:'我想去外地看海。'});
    const trip=await say('我去哪里看海？',other);
    db.prepare('UPDATE messages SET content=? WHERE id=?').run('你去哪座城市我不清楚呀。',trip);
    db.prepare("UPDATE reply_traces SET evidence=? WHERE message_id=?")
      .run(JSON.stringify([{code:confused.pref.code,version:confused.pref.updated_at}]),trip);
    assert.deepEqual((await preview('你听谁说的？')).notes,[],'提问未得到答案时不应把候选记忆说成来源');
    for (const text of ['具体是哪座城市我不太清楚。','这个我没印象。','这事我也说不清。']) {
      db.prepare('UPDATE messages SET content=? WHERE id=?').run(text,trip);
      assert.deepEqual((await preview('你听谁说的？')).notes,[],text);
    }
    await say('我养了一只名叫梅子的小狗。');
    await say('我室友养了一只名叫小夏的猫。');
    assert.ok(facts().includes('我养了一只名叫梅子的小狗。'));
    assert.ok(facts().includes('我室友养了一只名叫小夏的猫。'));
    console.log('✓ 模型省掉饲主时仅按原句恢复，保留室友身份');
    console.log('✓ 追问沿用上条回复的实际证据，新增同类记忆不改变来源，收回共享后不再沿用');
  });
} finally {mock.close()}

for (const localSemantic of [false,...process.env.DUODUO_TEST_EMBED_PORT?[true]:[]]) {
  await lab(async({api,first})=>{
    const petId=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const facts=[
      '我的室友平时最爱吃的水果是山竹。','我给校刊写的短篇小说叫《灯塔》。','我刚收到银湾的面试邀请。','我的室友早上都喜欢去河边跑步。',
      '我的晚饭一般是牛肉粉。','我不爱吃青椒。','英语考试在周五上午。','我常在南楼自习室复习英语。',
      '我最喜欢吃的水果是枇杷。','我的小猫叫桂圆。','我准备参加周末的攀岩活动。','我手机的相册里存了我的比赛照片。',
      '我妈妈读的那本书叫《松针》。','我的新工作在银湾的总部。','我刚拿到渔港科技的录用通知。','我平常早餐会去吃米线。',
      '我总把自己的杯子放在上铺。','我自己睡下铺。','我的弟弟读的《水滴》是周月写的。',
      '用户刚满二十四岁。','我姐姐今年三十一岁。','我的小狗已经六岁了。',
      '用户习惯说自己二十三岁。','希望被称呼为小柚。','坐地铁时喜欢猜玻璃上倒着的书名。',
      '我从住处到学校坐地铁八号线。','我的被子装在条纹行李袋里。','用户朋友小林刚满二十一岁。',
      '我每周四晚上改去北操场跑步。','每周四晚上一个人跑步，柚子不再陪同。','今天跑了三公里。','下个月计划开始学开车。',
      '我室友对花生过敏。','我自己对芒果过敏。','我的复试约在周三上午十点。','我给爷爷寄了本画册。',
      '学校摄影社每个星期二去公园采风。','我在摄影社管器材。','我的相机是从学校设备处借的。',
      '采风的底片备份在私人云盘。','我约了小纪一起去芦苇滩。','我的外套是黄色的。','同学小纪的外套是白色的。',
      '方宁过敏的东西是桃子。','我与李辉合租了一套小房子。','我把照片交给编辑排版了。','下周准备把书送给阿烁。',
      '哥哥很喜欢喝乌龙茶。','我答应周二陪哥哥去一趟花鸟市场。',
      '河东影社给我发了摄影师的面试通知。','我约好明天下午去河东影社面试。'
    ];
    for(const content of facts) await api('memory',{intent:'remember',petId:first,content});
    if(localSemantic)await api('settings',{petId,localSemantic});
    const failures=[];
    for(const [question,answer] of [
      ['我每个星期四跟谁一起跑，去哪个操场？',[30,29]],['跑步我跟谁一起去？',30],['我什么时候拿的驾照？'],
      ['我自己的过敏食物是什么？',34],['室友吃什么过敏？',33],['我的复试已经通过了吗？'],['我复试的地点在哪里？'],['爷爷签收画册了吗？'],
      ['我现在几岁？',20],['我多大了，我通常坐地铁的时候喜欢干嘛？',[20,25]],
      ['有两件事，第一我多大，第二我平时在地铁上做什么？',[20,25]],
      ['我的年纪还有小名，你都知道吗？',[20,24]],['我跟朵朵说过的昵称是什么？',24],
      ['我平时在地铁上干什么？',25],['我坐地铁的时候喜欢猜什么？',25],
      ['盖的那床被子打包时放哪儿了？',27],['我的朋友小林几岁？',28],['你知道我今年多大吗？',20],['我姐姐多大了？',21],['我的小狗几岁啦？',22],
      ['我室友早餐喜欢吃什么？'],['我家猫几岁了？'],['我家猫的品种是什么？'],['我家猫的生日是哪天？'],
      ['妈妈读的书是谁写的？'],['我收到银湾的录用通知了吗？'],['银湾的工资有多少？'],['渔港科技的面试在什么时候？'],
      ['我拿到河东影社的面试机会了吗？',50],['河东影社录用我了吗？'],['我平时喜欢喝什么茶？'],['我已经去过花鸟市场了吗？'],['我喜欢吃什么水果，室友对啥过敏？',[9,33]],
      ['摄影社周几采风？',37],['我的相机在哪儿借的？',39],['底片保存在哪里？',40],
      ['我去成芦苇滩了吗？'],['那台相机是什么型号？'],['相机用了几年？'],['我外套什么颜色？',42],['小纪喜欢什么颜色？'],
      ['我对啥过敏不？',34],['我有什么过敏的东西？',34],['方宁对什么过敏？',44],
      ['跟我合租的人叫什么？',45],['我租的房子面积是多少？'],['照片排版做完了没？'],['书已经送给阿烁了吗？'],
      ['高等数学考试是哪天？'],['我的英语考场在哪栋楼？'],['校刊的主编是谁？'],['我攀岩成功了吗？'],
      ['想给小区里一只新来的猫取名字，你们自己聊聊吧。'],['假如我养了一只猫，取个什么名好？'],
      ['我最喜欢的水果是什么？',9],['我的室友最喜欢吃哪种水果？',1],['我不喜欢吃什么蔬菜？',6],
      ['我的早餐一般吃什么？',16],['英语考试什么时候？',7],['我在哪儿复习英语？',8],
      ['我家的猫叫什么？',10],['谁给我发了录用通知？',15],['我自己睡哪个铺？',18],
      ['弟弟读的书是谁写的？',19],['我的猫叫什么，英语考试是什么时候？',[10,7]],
    ]) {
      const result=await api('prompt',{petId,question});
      const expected=answer?[answer].flat():[], actual=result.notes.map(n=>facts.indexOf(n)+1);
      if(expected.join()!==actual.join()) failures.push({question,expected,actual});
    }
    assert.deepEqual(failures,[]);
    const remember=async content=>(await api('memory',{intent:'remember',petId:first,content})).pref;
    const rent=await remember('这里每个月租金两千七。');
    await remember('我前天刚交了房租。');
    const find=async question=>(await api('prompt',{petId,question})).notes;
    assert.deepEqual(await find('我一个月房租多少？'),[rent.content]);
    const link=await remember('我负责写稿，搭档杨舟负责美术。');
    const taste=await remember('杨舟喜欢听摇滚乐。');
    const ask='我的搭档最爱听什么？';
    assert.deepEqual(await find(ask),[taste.content,link.content]);
    const conflict=await remember('我的搭档叫小辉。');
    assert.deepEqual(await find(ask),[]);
    await api('memory/'+conflict.code,undefined,'DELETE');
    assert.deepEqual(await find(ask),[taste.content,link.content]);
    await api('memory/'+link.code,{scope:'private'},'PATCH');
    assert.deepEqual(await find(ask),[]);
    assert.deepEqual(await find('杨舟最爱听什么？'),[taste.content]);
    console.log('✓ 区分已付款与金额，称呼必须有唯一、可见的姓名来源，改为私有立即断开');
    console.log('✓ '+(localSemantic?'混合':'关键词')+'检索分辨同主题的不同人、属性、计划与结果，65 题');
  });
}

for (const localSemantic of [false,...process.env.DUODUO_TEST_EMBED_PORT?[true]:[]]) {
  await lab(async({api,first})=>{
    const petId=(await api('pets',{name:'晶晶',roleId:'jingjing'})).id;
    const facts=[
      '我经常去的咖啡店叫半坡。','咖啡店在南湖路口。','我最常点的咖啡是燕麦拿铁。',
      '那家店的老板养了只叫海带的小猫。','我每周都带速写本去店里。','实习期间我坐地铁二号线上班。',
      '我去学校坐地铁六号线。','带我参加项目的师姐叫阿青。','我参加过模拟面试。',
      '我在乐队里负责打鼓。','我最爱吃的早饭是馄饨。','我分到的家务是洗碗。',
      '我昨天买了一盏二手台灯。','我们在梧桐路旁边订了家民宿。','我们给社团做了一张迎新海报。','海报上写了欢迎加入。',
    ];
    for(const content of facts) await api('memory',{intent:'remember',petId:first,content});
    await api('settings',{petId,localSemantic});
    const read=async question=>(await api('prompt',{petId,question})).notes;
    const failed=[];
    for(const [q,...expected] of [
      ['店叫什么，猫又叫什么？',1,4],['我一般喝哪种咖啡？',3],['去咖啡店我一般带什么东西？',5],
      ['去实习单位上班坐几号线？',6],['去学校坐的是几号线？',7],
      ['师姐毕业于哪所学校？'],['这家咖啡店的老板叫什么名字？'],['我为猫画的画完成了吗？'],
      ['那次模拟面试的成绩是多少？'],['我们乐队的贝斯手是谁？'],['我最喜欢的甜点是谁做的？'],
      ['我分到了哪些家务？',12],['我淘到什么旧东西来着？',13],['我们住的那家店靠近哪条路？',14],
      ['我们是给谁做的迎新海报？',15],
    ]) {
      const got=(await read(q)).map(n=>facts.indexOf(n)+1);
      if(expected.join()!==got.join()) failed.push({q,expected,got});
    }
    assert.deepEqual(failed,[]);
    for(const [fact,q] of [
      ['咖啡店的老板叫陆叔。','咖啡店老板叫什么？'],
      ['师姐毕业于杭州大学。','师姐是哪个学校毕业的？'],
      ['我的模拟面试成绩是八十八分。','模拟面试的成绩是多少？'],
      ['我们乐队的贝斯手是莫雨。','我们乐队的贝斯手是谁？'],
      ['我给猫的画画完了。','我给猫的画画完了吗？'],
    ]) {
      const {pref}=await api('memory',{intent:'remember',petId:first,content:fact});
      assert.deepEqual(await read(q),[pref.content],q);
      await api('memory/'+pref.code,{scope:'private'},'PATCH');
      assert.deepEqual(await read(q),[],q+' 隐藏答案后');
    }
    console.log('✓ '+(localSemantic?'混合':'关键词')+'区分饮品、店名、人物、动作和结果，新增直接证据后改判，撤回后不再使用');
  });
}

for (const localSemantic of [false,...process.env.DUODUO_TEST_EMBED_PORT?[true]:[]]) {
  await lab(async({api,first})=>{
    const petId=(await api('pets',{name:'卷卷',roleId:'juanjuan'})).id;
    const facts=[
      '我离散数学期中考试拿了八十二分。','我参加了校里的编程比赛。','我上次拿到了演讲比赛的二等奖。',
      '演讲比赛安排在十二月二十日。','我最喜欢的一张照片是在灯塔前面拍的。','姐姐给我拍了灯塔那张照片。',
      '我最爱喝乌龙茶。','花店的店长叫小陆。','室友负责收钱。','我负责画海报。','我怕猫抓坏薄荷，装了个网罩。',
      '我把薄荷放在阳台。','我回家是坐高铁去的。','民宿的名字叫长风。','我们在东街旁边订了一间民宿。',
      '书店晚上八点关门。','小狗叫米洛。','我最喜欢的小说是《边城》。','我把借来的书放在抽屉里。',
      '我烤面包用一百九十度。','我们约在西门集合。','我们约好晚上七点见面。','读书会负责人叫晓琪。',
      '我给阳台的茉莉取名叫白糖。','同学许乐养的白猫叫雪糕。','许乐最喜欢的颜色是红色。',
      '课上我最喜欢的颜色是浅绿。','我实习的部门是研发部。','我室友实习的部门是宣传部。',
      '表妹喜欢拍路灯。','我喜欢拍星空。','我把相机放在柜子里。','相机是姐姐给我的。','老师负责写致辞。',
      '我的参赛作品是日历。','我室友的参赛作品是画册。','我给老师写了张贺卡。','我准备给老师看草稿。',
      '我最害怕坐船。','妹妹爱吃的水果是橙子。','妹妹怕走夜路。','我在宠物店常见的白猫叫汤圆。',
      '室友通过了编辑实习的面试。','我和教练商量下周再决定报不报名。','弟弟最爱吃车厘子。',
    ];
    for (const content of facts) await api('memory',{intent:'remember',petId:first,content});
    await api('settings',{petId,localSemantic});
    const read=async q=>(await api('prompt',{petId,question:q})).notes;
    const failed=[];
    for(const [q,...expected] of [
      ['离散数学期中考了多少分？',1],['离散数学期末考了多少分？'],
      ['编程比赛拿奖了吗？'],['演讲比赛拿了什么奖？',3],['演讲比赛是什么时候？',4],['演讲比赛在哪里办？'],
      ['我最喜欢的照片在哪拍的，谁给我拍的？',5,6],['用哪台相机拍的照片？'],
      ['店长最爱喝什么茶？'],['你记得花店的店长叫什么吗？',8],['我在摊位上负责做什么？',10],
      ['书店几点开门？'],['书店几点关门？',16],['小狗的主人叫什么？'],['我最喜欢的作家是谁？'],
      ['我把借来的书还了吗？'],['我烤面包用多少分钟？'],['在哪集合，几点见？',21,22],['我负责什么？',10],
      ['我养的茉莉叫什么？',24],['我养的猫叫什么？'],['我最喜欢什么颜色？',27],
      ['我实习在哪个部门？',28],['室友的实习部门叫什么？',29],['我实习公司是哪家？'],
      ['我喜欢拍什么？',31],['表妹喜欢拍什么？',30],['相机是谁给的？',33],['老师的致辞已经写好了吗？'],
      ['我的参赛作品是什么？',35],['我和室友的参赛作品分别是什么？',35,36],['草稿已经给老师看过了吗？'],
      ['我和妹妹分别最怕什么？',39,41],['弟弟爱吃的水果是什么？',45],['我的白猫叫什么？'],
      ['我的编辑实习面试通过了吗？'],['后来我报名了吗？'],
      ['为什么给薄荷罩上网？',11],['我回家坐的什么车？',13],['民宿叫什么名字，靠近哪条街？',14,15],
    ]) {
      const got=(await read(q)).map(n=>facts.indexOf(n)+1);
      if(expected.join()!==got.join()) failed.push({q,expected,got});
    }
    assert.deepEqual(failed,[]);
    console.log('✓ 区分同一科目不同考试、同类比赛、人物职责、地点与摄影者及省略主语的复合问题');
  });
}
