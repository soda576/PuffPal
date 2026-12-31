import { spawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { canDictateLocally, transcribe } from './dictation';
import type { RoleId } from './roles';

const root=process.env.PUFFPAL_VOICE_DIR;
const script=process.env.PUFFPAL_VOICE_WORKER;
const python=root && path.join(root,'venv/bin/python');

export function canUseExpressiveVoice(req:Request) {
  return !!root && !!script && !!python && canDictateLocally(req) && fs.existsSync(script) && fs.existsSync(python)
    && ['model.safetensors','speech_tokenizer/model.safetensors'].every(file=>fs.existsSync(path.join(root,'model',file)));
}

let worker:ChildProcessByStdio<Writable,Readable,null>|undefined;
let idle:NodeJS.Timeout|undefined;

// Called inside the narration queue. One sentence in flight, no listener or audio files on disk.
function synthesize(text:string,role:RoleId,signal:AbortSignal,soft:boolean) {
  clearTimeout(idle);
  if (!worker) {
    const child=spawn(python!,['-I','-u',script!,root!],{
      stdio:['pipe','pipe','ignore'],
      env:{NODE_ENV:process.env.NODE_ENV,HOME:process.env.HOME,PATH:'/usr/bin:/bin',HF_HUB_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'},
    });
    child.on('error',()=>child.kill());
    child.stdin.on('error',()=>child.kill());
    child.on('close',()=>{if(worker===child) worker=undefined;});
    worker=child;
  }
  const child=worker;
  return new Promise<Float32Array|null>(resolve=>{
    let data='';
    const cancel=()=>{child.kill('SIGKILL');};
    const timeout=setTimeout(cancel,25000);
    const close=()=>finish(null);
    const finish=(samples:Float32Array|null)=>{
      clearTimeout(timeout);
      signal.removeEventListener('abort',cancel);
      child.off('close',close);
      child.stdout.off('data',read);
      if (samples) idle=setTimeout(()=>{worker=undefined;child.stdin.end();},90000).unref();
      resolve(samples);
    };
    const read=(chunk:Buffer)=>{
      data+=chunk.toString('ascii');
      if (!data.endsWith('\n')) return;
      const bytes=Buffer.from(data,'base64');
      if (!bytes.length || bytes.length%4) return cancel();
      finish(new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4));
    };
    signal.addEventListener('abort',cancel,{once:true});
    child.once('close',close);
    child.stdout.on('data',read);
    child.stdin.write(JSON.stringify({text,role,soft})+'\n');
  });
}

const han=(s:string)=>s.replace(/[^\p{Script=Han}]/gu,'').replace(/([这那哪会点边块])儿/g,'$1');
let readings:Map<string,string>|undefined;
function reading(char:string) {
  if (!readings) {
    // Reuse the local lexicon. ASR often renders 室友 as 事有 or 拒信 as 巨信.
    const entries=fs.readFileSync(path.join(process.env.XINLIN_TTS_DIR!,'lexicon-zh.txt'),'utf8');
    readings=new Map();
    for (const line of entries.split('\n')) if (line[1]===' ') readings.set(line[0],line.slice(2).trim());
  }
  return readings.get(char) ?? char;
}

// A local read-back catches missing or extra phrases. Don't relax negations or numbers.
function matches(expected:string,heard:string) {
  if (expected.length!==heard.length) return false;
  let diff=0;
  for (let i=0;i<expected.length;i++) {
    const a=expected[i],b=heard[i];
    if (a===b) continue;
    if (/[不没别无未勿零一二两三四五六七八九十百千万]/.test(a+b)) return false;
    if (reading(a)!==reading(b)) diff++;
  }
  return diff<=Math.floor(expected.length/10);
}

export async function expressiveSpeech(text:string,role:RoleId,signal:AbortSignal,soft:boolean) {
  const expected=han(text);
  if (!expected || /[a-z0-9]/i.test(text) || text.length>46) return;
  const samples=await synthesize(text,role,signal,soft);
  signal.throwIfAborted();
  if (!samples || samples.length>24000*(2+expected.length*.56)) return;
  const frames=Math.floor(samples.length/1.5);
  const audio=new Float32Array(frames+5600);
  for(let i=0;i<frames;i++) audio[i]=samples[Math.floor(i*1.5)];
  const heard=han(await transcribe(audio));
  if (matches(expected,heard)) return {sampleRate:24000,samples};
}
