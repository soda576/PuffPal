// Real opt-in speech. Uses synthetic text and an isolated database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab } from './lab.mjs';

const roles=['duoduo','jiejie','juanjuan','diandian','taitai','gege','lulu','jingjing','anan','yangyang','didi','wanwan'];
const expressive=!!process.env.PUFFPAL_VOICE_DIR;
const line='等我一下，我也想去看看。';
await lab(async({api})=>{
  assert.equal((await api('settings')).localNarration,false);
  assert.equal((await api('settings')).expressiveVoice,false);
  await api('narration',{roleId:roles[0],text:line},'POST',403);
},{multi:true});
await lab(async({api,base})=>{
  assert.ok((await api('settings')).localNarration,'请先安装本机朗读并设置 XINLIN_ASR_DIR 和 XINLIN_TTS_DIR');
  assert.equal((await api('settings')).expressiveVoice,expressive);
  const synth=(text,roleId,origin=base,natural=expressive)=>fetch(base+'/api/narration',{method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify({roleId,text,expressive:natural})});
  assert.equal((await synth(line,roles[0],'https://other.invalid')).status,403);
  for(const [text,id] of [[line,'missing'],[' ',roles[0]],['……',roles[0]],[line.repeat(10),roles[0]]])
    assert.equal((await synth(text,id)).status,400);
  // The fallback lexicon used to skip our name in mixed sentences and fail on it alone.
  for(const text of ['PuffPal','DeepSeek']) {
    const name=await synth(text,roles[0]);
    assert.equal(name.status,200,text);
    assert.equal(name.headers.get('x-puffpal-voice'),'kokoro');
    assert.ok((await name.arrayBuffer()).byteLength>12000);
  }
  if (expressive) {
    assert.equal((await synth(line,roles[0],base,false)).headers.get('x-puffpal-voice'),'kokoro');
    assert.equal((await synth('Hello, PuffPal!',roles[0])).headers.get('x-puffpal-voice'),'kokoro');
  }
  const fingerprints=new Set(), stats=[];
  const out=process.env.NARRATION_REPORT;
  if(out) mkdirSync(out,{recursive:true});
  for (const id of roles) {
    const before=performance.now();
    const resp=await synth(line,id);
    assert.equal(resp.status,200);
    const engine=resp.headers.get('x-puffpal-voice');
    assert.equal(engine,expressive?'qwen':'kokoro',id);
    assert.equal(resp.headers.get('content-type'),'audio/wav');
    assert.equal(resp.headers.get('cache-control'),'no-store');
    const wav=Buffer.from(await resp.arrayBuffer());
    const ms=Math.round(performance.now()-before);
    assert.equal(wav.subarray(0,4).toString(),'RIFF');
    assert.equal(wav.readUInt32LE(40),wav.length-44);
    assert.equal(wav.readUInt32LE(24),24000);
    const samples=new Int16Array(wav.buffer,wav.byteOffset+44,(wav.length-44)/2);
    assert.ok(samples.length>24000 && samples.length<200000 && samples.some(x=>Math.abs(x)>500));
    fingerprints.add(createHash('sha256').update(wav).digest('hex'));
    let text;
    if ((await api('settings')).localDictation) {
      const audio=Float32Array.from({length:Math.floor(samples.length/1.5)},(_,i)=>samples[Math.floor(i*1.5)]/32768);
      const result=await fetch(base+'/api/dictation',{method:'POST',body:audio,headers:{'Content-Type':'application/octet-stream'}});
      text=(await result.json()).text;
      assert.match(text,/等我.*想去看/);
    }
    stats.push({id,engine,ms,seconds:+(samples.length/24000).toFixed(2),text});
    if(out) writeFileSync(join(out,id+'.wav'),wav);
    console.log('✓',id,ms,'ms',text||'');
  }
  assert.equal(fingerprints.size,roles.length);
  if(out) writeFileSync(join(out,'details.json'),JSON.stringify(stats,null,2));
  console.log('✓ 12 个角色的实际波形，格式、回读、错误输入、跨站和访客限制');
});
