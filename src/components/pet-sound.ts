'use client';

import { useEffect, useRef } from 'react';
import type { RoleId } from '@/lib/roles';

const pitch: Record<RoleId, number> = {
  duoduo: 525, jiejie: 362, juanjuan: 475, diandian: 582, taitai: 390, gege: 445,
  lulu: 420, jingjing: 555, anan: 340, yangyang: 610, didi: 510, wanwan: 315,
};

// Short rounded pitch sweeps, with no audio files or network requests.
function bubble(ctx:AudioContext, at:number, hz:number, seconds:number, volume:number) {
  const osc=ctx.createOscillator();
  const gain=ctx.createGain();
  osc.frequency.setValueAtTime(hz*.64,at);
  osc.frequency.exponentialRampToValueAtTime(hz*1.38,at+seconds*.27);
  osc.frequency.exponentialRampToValueAtTime(hz,at+seconds);
  gain.gain.setValueAtTime(0,at);
  gain.gain.linearRampToValueAtTime(volume,at+.011);
  gain.gain.exponentialRampToValueAtTime(.0001,at+seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at+seconds+.005);
}

export function usePetSound(enabled:boolean, role:RoleId) {
  const audio=useRef<AudioContext>();
  const allowed=useRef(enabled);
  allowed.current=enabled;
  const last=useRef(-Infinity);

  useEffect(()=>{
    const stop=()=>{
      const ctx=audio.current;
      audio.current=undefined;
      if (ctx) void ctx.close().catch(()=>{});
    };
    const hide=()=>{ if (document.hidden) stop(); };
    if (!enabled) stop();
    document.addEventListener('visibilitychange',hide);
    return ()=>{ document.removeEventListener('visibilitychange',hide); stop(); };
  },[enabled]);

  // Unlock from the user gesture, before the single/double click decision.
  function prime() {
    if (!allowed.current || document.hidden || !window.AudioContext) return;
    try {
      const ctx=audio.current ??= new AudioContext();
      if (ctx.state!=='running') void ctx.resume().catch(()=>{});
    } catch { /* Interaction still works without sound. */ }
  }

  function play(kind:'tap'|'pat'|'hello', soft:boolean, speaker=role) {
    const ctx=audio.current;
    const now=performance.now();
    if (!allowed.current || document.hidden || ctx?.state!=='running' || now-last.current<180) return;
    last.current=now;
    const hz=pitch[speaker]*(soft ? .85 : 1);
    const volume=soft ? .035 : .078;
    const at=ctx.currentTime+.004;
    if (kind==='pat') bubble(ctx,at,hz*.8,.29,volume*.78);
    else if (kind==='hello') {
      bubble(ctx,at,hz*.9,.14,volume*.85);
      bubble(ctx,at+.112,hz*1.16,.19,volume*.74);
    } else bubble(ctx,at,hz,.18,volume);
  }
  return {prime,play};
}
