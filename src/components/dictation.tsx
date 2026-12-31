'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Square, X } from 'lucide-react';
import { useToast } from './confirm';

type Speech = {
  lang: string; interimResults: boolean;
  start():void; stop():void; abort():void;
  onresult:(e:{ results: SpeechRecognitionResultList })=>void;
  onerror:(e:{ error: string })=>void;
  onend:()=>void;
};
type SpeechWindow = Window & { SpeechRecognition?:new()=>Speech; webkitSpeechRecognition?:new()=>Speech };
type Job = { stop:()=>void; cancel:()=>void };

async function decode(chunks:Blob[], signal:AbortSignal) {
  const file = new Blob(chunks);
  if (!file.size) return '';
  const audio = await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer());
  const samples = audio.getChannelData(0).slice(0,60*16000);
  return transcribe(samples,signal);
}

async function transcribe(samples:Float32Array,signal:AbortSignal) {
  const res = await fetch('/api/dictation', { method:'POST', body:samples.buffer as ArrayBuffer,
    headers:{'content-type':'application/octet-stream'}, signal });
  if (!res.ok) throw new Error();
  return (await res.json()).text as string;
}

// The meter controls only end-of-speech. It never infers mood and never sends a message.
async function liveInput(stream:MediaStream,signal:AbortSignal,autoPause:boolean,
  preview:(s:string)=>void, finish:()=>void) {
  const ctx=new AudioContext({sampleRate:16000});
  const close=()=>{if (ctx.state!=='closed') void ctx.close().catch(()=>{});};
  signal.addEventListener('abort',close,{once:true});
  try {
    await ctx.audioWorklet.addModule('/voice-input.js');
    await ctx.resume();
    if (signal.aborted || ctx.sampleRate!==16000) throw new Error();
    const node=new AudioWorkletNode(ctx,'voice-input');
    const source=ctx.createMediaStreamSource(stream);
    const samples=new Float32Array(16000*60);
    let length=0, voiced=0, silence=0, busy=false, next=16000, closed=false;
    const release=()=>{
      if (closed) return;
      closed=true;
      node.port.onmessage=null;
      node.port.close();
      source.disconnect();node.disconnect();close();
    };
    signal.addEventListener('abort',release,{once:true});
    node.port.onmessage=({data:frame}:{data:Float32Array})=>{
      if (closed || signal.aborted) return;
      if (length+frame.length>samples.length) { finish(); return; }
      samples.set(frame,length);
      length+=frame.length;
      const level=Math.sqrt(frame.reduce((sum,x)=>sum+x*x,0)/frame.length);
      if (level>.014) { voiced+=frame.length; silence=0; }
      else silence+=frame.length;
      if (autoPause && voiced>=4800 && silence>=24000) { finish(); return; }
      if (!busy && voiced && length>=next && silence<12500) {
        busy=true;
        next=length+(length>16000*12?64000:24000);
        void transcribe(samples.slice(0,length),signal).then(text=>{
          if (!closed && !signal.aborted && text) preview(text);
        }).catch(()=>{}).finally(()=>{busy=false;});
      }
    };
    source.connect(node).connect(ctx.destination);
    return ()=>{release();return samples.slice(0,length);};
  } catch { close(); return null; }
}

export function useDictation(session:string|null, local:boolean|null, insert:(text:string)=>void,
  options:{pause:boolean;interrupt:()=>void}) {
  const job = useRef<Job|null>(null);
  const [state,setState] = useState<'idle'|'starting'|'listening'|'decoding'>('idle');
  const [interim,setInterim] = useState('');
  const [seconds,setSeconds] = useState(0);
  const toast = useToast();
  const cancel = useCallback(()=>{
    const prev=job.current;
    job.current=null;
    prev?.cancel();
    setState('idle'); setSeconds(0); setInterim('');
  },[]);
  useEffect(()=>cancel,[session,cancel]);
  useEffect(()=>{
    if (state==='idle') return;
    const hide=()=>{ if (document.hidden) cancel(); };
    const key=(e:KeyboardEvent)=>{ if (e.key==='Escape') cancel(); };
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',cancel);
    window.addEventListener('keydown',key);
    const timer = window.setTimeout(()=>{
      if(state==='listening') job.current?.stop();
      else {cancel(); toast('语音输入超时，请重试');}
    },state==='listening'?60000:20000);
    const clock=state==='listening'?window.setInterval(()=>setSeconds(s=>s+1),1000):undefined;
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',cancel);
      window.removeEventListener('keydown',key);
      clearTimeout(timer); clearInterval(clock);
    };
  },[state,cancel,toast]);

  const start=async()=>{
    if (!session || local===null || job.current) return;
    const current:Job={stop:()=>{},cancel:()=>{}};
    options.interrupt();
    job.current=current;
    setState('starting');
    const done=(text:string,problem?:string)=>{
      if(job.current!==current) return;
      cancel();
      if (text.trim()) insert(text.trim());
      else toast(problem || '没听清，请靠近麦克风再说一次。');
    };
    const denied='麦克风未获授权，请在浏览器里允许使用麦克风。';
    const unsupported='这个浏览器无法转写，请换用支持语音输入的浏览器或启用本机语音。';
    try {
      if(local) {
        if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return done('',unsupported);
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
        const release=()=>stream.getTracks().forEach(track=>track.stop());
        if (job.current!==current) return release();
        const controller=new AbortController();
        current.cancel=()=>{ release(); controller.abort(); };
        const finish=window.AudioContext && window.AudioWorkletNode ?
          await liveInput(stream,controller.signal,options.pause,setInterim,()=>current.stop()) : null;
        if (job.current!==current) {release();controller.abort();return;}
        if (finish) {
          current.stop=()=>{
            current.stop=()=>{};
            const pcm=finish();
            release();setState('decoding');
            void transcribe(pcm,controller.signal).then(s=>done(s)).catch(()=>done('','本机转写失败，请重试。'));
          };
        } else {
          const recorder=new MediaRecorder(stream);
          const chunks:Blob[]=[];
          recorder.ondataavailable=e=>{ if(e.data.size)chunks.push(e.data); };
          recorder.onerror=()=>done('','录音中断，请重试。');
          recorder.onstop=async()=>{
            release();
            if(job.current!==current) return;
            setState('decoding');
            try {done(await decode(chunks,controller.signal));}
            catch {done('','本机转写失败，请重试。');}
          };
          current.stop=()=>{ if(recorder.state!=='inactive') recorder.stop(); };
          recorder.start();
        }
      } else {
        const w=window as SpeechWindow;
        const Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
        if(!Recognition) return done('',unsupported);
        const recognition=new Recognition();
        recognition.lang='zh-CN'; recognition.interimResults=true;
        let text='';
        recognition.onresult=e=>{
          if(job.current!==current)return;
          text=Array.from(e.results,r=>r[0].transcript).join('');
          setInterim(text);
        };
        recognition.onend=()=>done(text);
        recognition.onerror=e=>done('',e.error.includes('not-allowed')?denied:e.error==='no-speech'?undefined:
          e.error==='audio-capture'?'没有可用的麦克风。':'浏览器语音服务不可用，请重试或启用本机语音。');
        current.cancel=()=>recognition.abort();
        current.stop=()=>{setState('decoding');recognition.stop();};
        recognition.start();
      }
      if(job.current===current)setState('listening');
    } catch (e) {
      done('',e instanceof DOMException && e.name==='NotAllowedError'?denied:'无法开启麦克风，请检查设备和权限。');
    }
  };

  const active=state!=='idle', listening=state==='listening';
  const label=listening?'停止并转写':active?'取消语音输入':'语音输入';
  const mode=local?'本机转写':'浏览器转写';
  return { active, interim, state, control:<>
    {active && <div className="speech-status" role="status">
      <span>{state==='starting'?'正在开启麦克风…':listening?
        mode+' · 正在听 '+seconds+' 秒，点方块结束':'正在转成文字…'}</span>
      <button aria-label="取消录音" onClick={cancel}><X size={16}/></button>
    </div>}
    <button className={'dictate'+(listening?' listening':'')} type="button" title={active?label:
      (local?'本机中文转写':'浏览器中文转写，音频可能由浏览器服务处理')+'，确认后发送'}
      aria-label={label} disabled={!session || local===null}
      onClick={()=>listening?job.current?.stop():active?cancel():void start()}>
      {listening?<Square size={15} fill="currentColor"/>:active?<LoaderCircle size={18}/>:<Mic size={19}/>}
    </button>
  </> };
}
