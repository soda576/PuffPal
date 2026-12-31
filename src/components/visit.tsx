'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Care } from '@/lib/companionship';
import type { Pet } from '@/lib/db';
import { roleCard } from '@/lib/roles';
import { PetAvatar } from './pet';
import { useToast } from './confirm';

type Invitation=Care['preview'];

export function visitCopy(pet:Pet,visit:Invitation) {
  const role=roleCard(pet.role_id);
  const name=pet.call_me ? pet.call_me+'，' : '';
  if (visit.plan) return {text:name+role.invite.plan,draft:''};
  if (visit.code) return {text:name+visit.when+'留了个书签，想接着聊吗？',draft:''};
  if (visit.kind==='listen') return {text:name+role.invite.listen,draft:'这次先听我说说吧。'};
  if (visit.kind==='help') return {text:name+role.invite.help,draft:'我想跟你商量一件事。'};
  if (visit.kind==='back') return {text:name+'好久不见。'+role.familiar,draft:'陪我聊聊最近的事吧。'};
  const hello=visit.kind==='usual' ? (visit.period==='上午'?'早呀，':visit.period+'好，') : '';
  return {text:name+hello+(visit.kind==='usual' ? role.familiar : role.close),draft:role.starter};
}

export function Visit({care,pet,sessionId,onOpen}:{
  care:Care;pet:Pet;sessionId:string;onOpen:(draft:string,note?:{code:string;stamp:number})=>void;
}) {
  const [offer,setOffer]=useState<Invitation>();
  const [closed,close]=useState(false);
  const day=care.preview.day;
  const toast=useToast();
  const opening=useRef<AbortController>();
  useEffect(()=>()=>opening.current?.abort(),[]);
  useEffect(()=>{
    if (!care.ready || closed || offer) return;
    const ctrl=new AbortController();
    let timer:number;
    const idle=()=>{
      window.clearTimeout(timer);
      if (document.hidden || !document.hasFocus()) return;
      timer=window.setTimeout(async()=>{
        if (document.hidden || !document.hasFocus() || document.querySelector('dialog[open],[role=alertdialog]')) return;
        try {
          const res=await fetch('/api/companionship',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({petId:pet.id,sessionId,day,action:'claim'}),signal:ctrl.signal});
          const data=res.ok ? await res.json() : {};
          if (!ctrl.signal.aborted && document.hasFocus() && !document.hidden) setOffer(data.invitation);
        } catch { /* Opening a chat never depends on a greeting. */ }
      },2100);
    };
    idle();
    window.addEventListener('focus',idle);
    document.addEventListener('visibilitychange',idle);
    return ()=>{
      window.clearTimeout(timer);
      ctrl.abort();
      window.removeEventListener('focus',idle);
      document.removeEventListener('visibilitychange',idle);
    };
  },[care.ready,day,closed,offer,pet.id,sessionId]);
  if (!offer || closed || offer.day!==day || !care.eligible ||
    offer.code!==care.preview.code || offer.stamp!==care.preview.stamp || offer.kind!==care.preview.kind || offer.plan!==care.preview.plan) return null;
  const {text,draft}=visitCopy(pet,offer);
  return <section className="visit" aria-label="主动问候">
    <PetAvatar pet={pet} expr={offer.kind==='listen'?'calm':'happy'}/>
    <span role="status">{text}</span>
    <button onClick={async()=>{
      if (opening.current) return;
      if (!offer.code || !offer.stamp) {close(true);onOpen(draft);return;}
      const {code,stamp,plan}=offer;
      const ctrl=new AbortController();
      opening.current=ctrl;
      try {
        const res=await fetch('/api/companionship',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({petId:pet.id,sessionId,day,action:'open',code,stamp,plan}),signal:ctrl.signal});
        const ok=res.ok && (await res.json()).ok;
        if (ctrl.signal.aborted) return;
        close(true);
        if (ok) onOpen(draft,{code,stamp});
        else toast('这次问候已失效。');
      } catch {
        if (!ctrl.signal.aborted) toast('暂时无法确认这条记忆，请重试。','danger');
      } finally { opening.current=undefined; }
    }}>{offer.code?'接着聊':'聊聊'}</button>
    <button title="今天先不了" aria-label="今天先不了" onClick={()=>{opening.current?.abort();close(true);}}><X size={15}/></button>
  </section>;
}
