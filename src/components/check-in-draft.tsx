'use client';

import { useState } from 'react';
import { CalendarDays, ChevronRight } from 'lucide-react';
import type { CheckInDraft } from '@/lib/check-ins';
import { dayKey } from '@/lib/app-time';
import { scopes, scopeLabel, tighterScope, type MemoryScope } from '@/lib/memory-scope';
import { useToast } from './confirm';

export function CalendarAction({draft,petId,name,sessionId,reload}:{
  draft:CheckInDraft;petId:string;name:string;sessionId:string;reload:()=>Promise<void>;
}) {
  const {operation,items,partner}=draft;
  const [content,setContent]=useState(draft.content);
  const [day,setDay]=useState(draft.day||'');
  const [scope,setScope]=useState<MemoryScope>('private');
  const [choice,setChoice]=useState(items.length===1?items[0].code:'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const toast=useToast();
  const selected=items.find(i=>i.code===choice);
  const owner=partner?.name || selected?.ownerName || name;
  const create=operation==='create';
  const cancel=operation==='cancel';
  if (!create && !items.length) return null;
  if (operation==='list') return <section className="calendar-action" aria-label="回访清单">
    {items.map(item=><a key={item.code} href={'/calendar?'+new URLSearchParams({date:item.day,pet:petId,session:sessionId})}>
      <time>{item.day}</time><span>{item.ownerName} · {item.content}</span><ChevronRight size={14}/></a>)}
  </section>;
  async function save(dismiss=false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res=await fetch('/api/check-ins',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:draft.id,operation,petId,sessionId,partnerId:partner?.id,day:cancel?null:day,scope,
          content:content.trim(),code:selected?.code,version:selected?.version,dismiss})});
      if (!res.ok) {
        const result=await res.json();
        if (res.status===409 || res.status===404) await reload();
        throw new Error(result.error);
      }
      if (!dismiss) toast(cancel?'已取消这次回访':'已约好 '+day+' 和'+owner+'再聊');
      await reload();
    } catch(e) { setError(e instanceof Error?e.message:'未能保存，请重试。'); }
    finally { setBusy(false); }
  }
  const title=cancel?'取消回访':create?'约好再聊':'改期';
  return <form className="calendar-action" aria-label={title} onSubmit={e=>{e.preventDefault();void save();}}>
    <strong><CalendarDays size={16}/>{title}<span>{owner}</span></strong>
    {create ? <input aria-label="回访主题" required placeholder="想聊什么？" maxLength={240}
      value={content} onChange={e=>setContent(e.target.value)} disabled={busy}/> :
      <select aria-label="要调整的回访" value={choice} onChange={e=>setChoice(e.target.value)} disabled={busy}>
        <option value="">选择一件事</option>
        {items.map(item=><option key={item.code} value={item.code}>{item.day} · {item.ownerName} · {item.content}</option>)}
      </select>}
    <div>
      {!cancel && <input aria-label="约定日期" type="date" min={dayKey()} value={day} required disabled={busy}
        onChange={e=>setDay(e.target.value)}/>}
      {create ? <select aria-label="回访记忆可见范围" value={scope} disabled={busy}
        onChange={e=>setScope(e.target.value as MemoryScope)}>
        {scopes.filter(s=>tighterScope(draft.minScope,s)===s).map(s=><option key={s} value={s}>{scopeLabel(s,owner)}</option>)}
      </select> : selected && <small>{scopeLabel(selected.scope,owner)}</small>}
    </div>
    {!cancel && <small>{partner ? '只把上面的主题交给'+owner+'，到时在对话里提示。' : '按北京时间，到时在聊天页提示。'}</small>}
    {error && <small role="alert">{error}</small>}
    <footer><button type="button" disabled={busy} onClick={()=>void save(true)}>先不用</button>
      <button type="submit" disabled={busy || (create?!content.trim():!selected) ||
        (!cancel && (!day || day===selected?.day))}>{cancel?'确认取消':create?'确认回访':'确认改期'}</button></footer>
  </form>;
}
