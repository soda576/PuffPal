import fs from 'node:fs';
import path from 'node:path';
import { isMultiVisitorMode } from './db';
import { expressiveSpeech } from './expressive-voice';
import type { RoleId } from './roles';

const native=process.env.XINLIN_ASR_DIR;
const root=process.env.XINLIN_TTS_DIR;
const rules=['phone-zh.fst','date-zh.fst','number-zh.fst'];
const lexicon=['lexicon-us-en.txt','lexicon-zh.txt'];
// Speaker ids belong to kokoro-multi-lang-v1_1. Keep the actual pitch of each voice.
const voices:Record<RoleId,[number,number]>={
  duoduo:[3,.98], jiejie:[15,1], juanjuan:[61,1.04], diandian:[24,1.01],
  taitai:[63,.97], gege:[36,1.02], lulu:[13,1], jingjing:[10,1.03],
  anan:[80,1], yangyang:[52,.96], didi:[39,1.04], wanwan:[56,.97],
};

export function canNarrateLocally(req:Request) {
  return !!root && !!native && !isMultiVisitorMode() && typeof process.getBuiltinModule==='function'
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.get('host')||'')
    && fs.existsSync(path.join(native,'node_modules/sherpa-onnx-node/package.json'))
    && ['model.onnx','tokens.txt','voices.bin',...rules,...lexicon].every(f=>fs.existsSync(path.join(root,f)));
}

type Wave={samples:Float32Array;sampleRate:number};
type Engine={generateAsync(options:{text:string;sid:number;speed:number}):Promise<Wave>};
let engine:Engine|undefined;
let tail=Promise.resolve();

async function load():Promise<Engine> {
  const localRequire=process.getBuiltinModule('module').createRequire(path.join(native!,'package.json'));
  const {OfflineTts}=localRequire('sherpa-onnx-node');
  const file=(name:string)=>path.join(root!,name);
  return OfflineTts.createAsync({
    model:{kokoro:{model:file('model.onnx'),voices:file('voices.bin'),tokens:file('tokens.txt'),
      lexicon:lexicon.map(file).join(',')},numThreads:2,provider:'cpu'},
    maxNumSentences:1,ruleFsts:rules.map(file).join(','),
  });
}

function wav({samples,sampleRate}:Wave) {
  if (!samples.length) throw new Error('empty speech');
  const out=Buffer.alloc(44+samples.length*2);
  out.write('RIFF'); out.writeUInt32LE(out.length-8,4); out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22);
  out.writeUInt32LE(sampleRate,24); out.writeUInt32LE(sampleRate*2,28);
  out.writeUInt16LE(2,32); out.writeUInt16LE(16,34);
  out.write('data',36); out.writeUInt32LE(samples.length*2,40);
  for(let i=0;i<samples.length;i++) out.writeInt16LE(Math.max(-32767,Math.min(32767,Math.round(samples[i]*32767))),44+2*i);
  return out;
}

// A single optional, local native instance. Do not run overlapping inference or write temporary audio.
export function narrate(text:string,role:RoleId,signal:AbortSignal,expressive:boolean,soft:boolean) {
  const task=tail.then(async()=>{
    signal.throwIfAborted();
    if (expressive) {
      const wave=await expressiveSpeech(text,role,signal,soft).catch(()=>undefined);
      signal.throwIfAborted();
      if (wave) return {data:wav(wave),voice:'qwen'};
    }
    engine??=await load();
    signal.throwIfAborted();
    const [sid,speed]=voices[role];
    // The local English lexicon knows each word separately, but skips the joined names.
    const spoken=text.replace(/\bPuffPal\b/gi,'Puff Pal').replace(/\bDeepSeek\b/gi,'Deep Seek');
    const wave=await engine.generateAsync({text:spoken,sid,speed});
    signal.throwIfAborted();
    return {data:wav(wave),voice:'kokoro'};
  });
  tail=task.then(()=>{},()=>{});
  return task;
}
