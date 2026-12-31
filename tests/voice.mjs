// macOS integration. Uses a synthesized WAV, no room mic or real playback.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { lab,listen } from './lab.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
assert.ok(process.env.XINLIN_ASR_DIR,'需要本机语音模型目录');
const mock=createServer(async(req,res)=>{
  let data='';
  for await (const raw of req) data+=raw;
  if (!JSON.parse(data).stream) {
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:'{"items":[]}'}}]}));
    return;
  }
  res.setHeader('Content-Type','text/event-stream');
  for (const sentence of ['我在听。','今天发生了什么？']) {
    res.write('data: '+JSON.stringify({choices:[{delta:{content:sentence},finish_reason:null}]})+'\n\n');
    await wait(700);
  }
  res.end('data: [DONE]\n\n');
});
const port=await listen(mock);
try {
 await lab(async({dir,base,api,first,db})=>{
  const audio=join(dir,'speech.wav'),file=join(dir,'mic.wav');
  execFileSync('/usr/bin/say',['-v','Tingting','-r','158','-o',audio,'--file-format=WAVE','--data-format=LEI16@16000','今天天气很好，我想去公园散步。']);
  execFileSync('python3',['-c',`import wave,sys
with wave.open(sys.argv[1]) as f: frames=f.readframes(f.getnframes())
with wave.open(sys.argv[2],"wb") as f:
 f.setparams((1,2,16000,0,"NONE",""))
 f.writeframes(bytes(16000)+frames+bytes(8*32000))`,audio,file]);
  const session=(await api('sessions',{petId:first})).id;
  await api('settings',{baseUrl:'http://127.0.0.1:'+port,model:'local-test'});
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+file]});
  try {
    const page=await browser.newPage({permissions:['microphone'],viewport:{width:1280,height:800}});
    page.setDefaultTimeout(8000);
    const uncaught=[],responses=[];
    page.on('pageerror',e=>uncaught.push(e.message));
    page.on('response',r=>{if(r.url().endsWith('/api/dictation'))responses.push(r.status())});
    await page.addInitScript(()=>{
      localStorage.setItem('xinlin:appearance',JSON.stringify({readAloud:true,naturalVoice:false,pause:true,sound:false}));
      window.spoken=[];
      window.speechSynthesis.getVoices=()=>[{localService:true,lang:'zh-CN',name:'测试中文'}];
      window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
      window.speechSynthesis.speak=u=>{window.spoken.push([u.text,u.rate,u.pitch]);u.onstart?.()};
      window.speechSynthesis.cancel=()=>{window.stopped=performance.now()};
    });
    await page.goto(base+'/?pet='+first+'&session='+session);
    const btn=name=>page.getByRole('button',{name,exact:true});
    const field=page.getByRole('textbox',{name:'消息输入'});
    await btn('语音输入').click();
    await page.locator('[data-voice="listening"]').waitFor();
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="消息输入"]').readOnly &&
      document.querySelector('textarea[aria-label="消息输入"]').value.length>0);
    const interim=await field.inputValue();
    await page.waitForFunction(()=>!document.querySelector('textarea[aria-label="消息输入"]').readOnly);
    const words=await field.inputValue();
    assert.match(words,/公园.*散步/);
    assert.ok(responses.length>=2 && responses.every(s=>s===200));
    assert.equal((await api('sessions/'+session)).messages.length,0);
    console.log('✓ 真实本机识别、停顿后回填、无自动发送。中间结果',interim,'最终',words,'请求',responses.length);
    await btn('发送').click();
    await btn('停止朗读').first().waitFor();
    assert.equal((await page.evaluate(()=>window.spoken))[0][0],'我在听。');
    const before=await page.evaluate(()=>performance.now());
    await btn('语音输入').click();
    await page.locator('[data-voice="listening"]').waitFor();
    const elapsed=await page.evaluate(t=>window.stopped-t,before);
    assert.ok(elapsed>=0 && elapsed<900);
    await btn('取消录音').click();
    await wait(1450);
    assert.equal(await field.inputValue(),'');
    assert.equal(await page.evaluate(()=>window.spoken.length),1);
    assert.equal(db.prepare('SELECT count(*) FROM chat_locks').pluck().get(),0);
    assert.deepEqual((await api('sessions/'+session)).messages.map(m=>m.role),['user']);
    assert.deepEqual(uncaught,[]);
    console.log('✓ 浏览器朗读替身收到首句，麦克风打断触发取消，未朗读后续分句，取消录音未写入。操作至 cancel 约',Math.round(elapsed),'ms');
    if (process.env.REAL_SPEECH) {
      await page.close();
      const p=await browser.newPage({viewport:{width:1280,height:840}});
      p.setDefaultTimeout(7000);
      p.on('pageerror',e=>uncaught.push(e.message));
      await p.addInitScript(()=>{
        localStorage.setItem('xinlin:appearance',JSON.stringify({readAloud:true,naturalVoice:false,pause:true,sound:false}));
        window.events=[];
        const synth=speechSynthesis, speak=synth.speak.bind(synth), cancel=synth.cancel.bind(synth);
        const record=(kind,u)=>window.events.push({kind,at:performance.now(),lang:u?.voice?.lang,local:u?.voice?.localService});
        synth.speak=u=>{
          u.volume=0;
          for(const name of ['start','end','error']) u.addEventListener(name,()=>record(name,u));
          record('queued',u); speak(u);
        };
        synth.cancel=()=>{record('cancel');cancel();};
        document.addEventListener('keydown',e=>{if(e.key==='Escape') record('escape');},true);
        document.addEventListener('click',e=>{
          if(e.target.closest('[aria-label="发送"]'))record('send');
        },true);
      });
      await p.goto(base+'/?pet='+first+'&session='+session);
      await p.waitForFunction(()=>speechSynthesis.getVoices().some(v=>v.localService && /^zh/.test(v.lang)));
      const button=name=>p.getByRole('button',{name,exact:true});
      await p.getByRole('textbox',{name:'消息输入'}).fill('能听我讲两句吗？');
      await button('发送').click();
      await button('停止朗读').waitFor();
      await p.waitForFunction(()=>window.events.filter(e=>e.kind==='end').length===2);
      await button('停止朗读').waitFor({state:'hidden'});
      const replay=button('朗读朵朵的回复');
      const n=10;
      for(let i=0;i<n;i++) {
        await replay.focus();
        await replay.click();
        await button('停止朗读').waitFor();
        await p.keyboard.press('Escape');
        await button('停止朗读').waitFor({state:'hidden'});
        await p.waitForFunction(()=>!speechSynthesis.speaking);
      }
      const events=await p.evaluate(()=>window.events);
      const starts=events.filter(e=>e.kind==='start');
      assert.equal(starts.length,n+2);
      assert.ok(starts.every(e=>e.local && /^zh/.test(e.lang)));
      const cancels=events.filter(e=>e.kind==='cancel');
      const esc=events.filter(e=>e.kind==='escape');
      assert.equal(cancels.length,n);
      const delays=cancels.map((e,i)=>Math.ceil(e.at-esc[i].at)).sort((a,b)=>a-b);
      const timings={voice:starts[0].lang,local:true,sendToStart:Math.round(starts[0].at-events.find(e=>e.kind==='send').at),
        utterances:starts.length,normalEnds:2,escapeToCancel:delays,commandP95:delays[Math.ceil(n*.95)-1]};
      console.log('✓ 真实浏览器本机语音事件（音量为零），分句朗读与 Esc 中断',JSON.stringify(timings));
      if(process.env.VOICE_REPORT) writeFileSync(process.env.VOICE_REPORT,JSON.stringify(timings,null,2)+'\n');
      assert.deepEqual(uncaught,[]);
    }
  } finally { await browser.close(); }
 });
} finally {mock.close();}
