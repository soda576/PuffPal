'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Pet } from '@/lib/db';
import { useToast } from './confirm';

type Entry = {pet:Pet;text:string;soft:boolean;audio?:Promise<AudioBuffer|null>;cancel?:()=>void};

async function synthesize(ctx:AudioContext,entry:Entry,signal:AbortSignal,expressive:boolean) {
  const res=await fetch('/api/narration',{method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({roleId:entry.pet.role_id||'duoduo',text:entry.text,expressive,soft:entry.soft})});
  if (!res.ok) throw new Error('speech');
  return ctx.decodeAudioData(await res.arrayBuffer());
}

// One speaker at a time, with at most one more sentence being synthesized.
export function useNarration(session:string|null, auto:boolean, natural:boolean, expressive:boolean) {
  const toast=useToast();
  const [speaker,setSpeaker]=useState<string>();
  const [preparing,setPreparing]=useState('');
  const current=useRef<Entry>();
  const pending=useRef<Entry[]>([]);
  const context=useRef<AudioContext>();
  const active=useRef('');
  const buffer=useRef('');
  const unavailable=useRef(false);
  const stop=useCallback(()=>{
    active.current='';
    buffer.current='';
    const playing=current.current;
    current.current=undefined;
    playing?.cancel?.();
    pending.current[0]?.cancel?.();
    pending.current=[];
    setSpeaker(undefined);
    setPreparing('');
  },[]);
  const stopPreview=useCallback(()=>{
    if(current.current?.pet.id==='voice-preview') stop();
  },[stop]);

  useEffect(()=>{
    const hide=()=>{ if (document.hidden) stop(); };
    const esc=(e:KeyboardEvent)=>{ if (e.key==='Escape') stop(); };
    window.speechSynthesis?.getVoices();
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',stop);
    window.addEventListener('keydown',esc);
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',stop);
      window.removeEventListener('keydown',esc);
      stop();
      void context.current?.close();
      context.current=undefined;
    };
  },[session,auto,natural,expressive,stop]);

  // Resume on the original click, before waiting for a reply or for local inference.
  const unlock=()=>{
    if(!natural || !window.AudioContext) return;
    try {
      context.current??=new AudioContext();
      void context.current.resume().catch(()=>{});
    } catch { /* The installed system voice remains available. */ }
  };
  const next=async function play() {
    const ctx=context.current;
    const prepare=(entry?:Entry)=>{
      if (!ctx || !entry || entry.audio || unavailable.current) return;
      const controller=new AbortController();
      entry.cancel=()=>controller.abort();
      entry.audio=synthesize(ctx,entry,controller.signal,expressive).catch(()=>null);
    };
    if (current.current) { prepare(pending.current[0]); return; }
    const entry=pending.current.shift();
    if (!entry || document.hidden) { setSpeaker(undefined); setPreparing(''); return; }
    current.current=entry;
    const {pet,text}=entry;
    const end=()=>{
      if(current.current!==entry) return;
      current.current=undefined;
      setSpeaker(undefined);
      void play();
    };
    if (natural && ctx && !unavailable.current) {
      setPreparing(pet.id);
      prepare(entry);
      prepare(pending.current[0]);
      const audio=await entry.audio;
      if (current.current!==entry) return;
      setPreparing('');
      if (audio && ctx.state==='running') {
        const src=ctx.createBufferSource();
        src.buffer=audio;
        src.connect(ctx.destination);
        src.onended=end;
        entry.cancel=()=>{src.onended=null;src.stop();};
        setSpeaker(pet.id);
        src.start();
        return;
      }
    }

    const synth=window.speechSynthesis;
    const voices=synth?.getVoices().filter(v=>v.localService && /^zh(?:[-_]|$)/i.test(v.lang)) || [];
    const voice=voices.find(v=>/^(婷婷|tingting)$/i.test(v.name)) ||
      voices.find(v=>/CN/i.test(v.lang)) || voices[0];
    if (!voice) {
      stop();
      if (!unavailable.current) toast('设备上还没有可用的本机中文语音。');
      unavailable.current=true;
      return;
    }
    if(natural && !unavailable.current) {
      unavailable.current=true;
      toast('角色音色暂时不可用，已切换到系统朗读。');
    }
    const quiet=['quiet','melancholy','gentle','calm'].includes(pet.preset);
    const u=new SpeechSynthesisUtterance(text);
    u.lang=voice.lang; u.voice=voice;
    u.rate=quiet?.91:pet.preset==='lively'?1.06:1;
    u.pitch=quiet?.98:pet.preset==='lively'?1.11:1;
    entry.cancel=()=>synth.cancel();
    u.onstart=()=>{ if(current.current===entry) setSpeaker(pet.id); };
    u.onend=end;
    u.onerror=()=>{ if(current.current===entry){ stop();toast('朗读中断，可以点消息旁的喇叭重试。'); } };
    try { synth.speak(u); } catch { stop();toast('当前设备无法朗读。'); }
  };
  const append=(id:string,pet:Pet|undefined,text:string,end=false,soft=false)=>{
    if (!pet || active.current!==id || document.hidden) return;
    buffer.current+=text;
    while (buffer.current) {
      const input=buffer.current;
      const boundary=natural ? /[。！？!?；\n]|(?<=.{16})[，,]/ : /[。！？!?；\n]/;
      const p=input.search(boundary);
      const limit=natural?46:100;
      if (p<0 && !end && input.length<limit) break;
      const n=Math.min(p>=0?p+1:input.length,limit);
      const sentence=input.slice(0,n).replace(/https?:\/\/\S+|[*#`]|[\p{Extended_Pictographic}\uFE0F]/gu,'').trim();
      buffer.current=input.slice(n);
      if (/[\p{L}\p{N}]/u.test(sentence)) pending.current.push({pet,text:sentence,soft});
    }
    void next();
  };
  const replay=(pet:Pet,text:string,soft=false)=>{
    stop();
    unlock();
    unavailable.current=false;
    active.current='replay';
    append('replay',pet,text,true,soft);
    active.current='';
  };
  const begin=(id:string)=>{
    stop();
    if (session && auto && !document.hidden) {
      unlock();
      unavailable.current=false;
      active.current=id;
    }
  };
  return {speaker,preparing,begin,append,stop,stopPreview,replay};
}
