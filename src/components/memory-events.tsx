'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, BookHeart, ChevronDown, Undo2, X } from 'lucide-react';
import { dayKey, dayLabel } from '@/lib/app-time';
import { scopeLabel } from '@/lib/memory-scope';
import type { Pref } from '@/lib/memory';
import { useToast } from './confirm';

type Note = Pick<Pref,'code'|'pet_id'|'content'|'updated_at'|'check_in_version'|'check_in_day'|'due_at'>;
type Props = {note:Note; reload:()=>Promise<void>};
type Change = {undo:true} | {day:string|null;opened?:boolean} | {accept:boolean; messageId:string};

function useChange(reload:Props['reload']) {
  const [busy,setBusy] = useState(false);
  const toast = useToast();
  async function apply(note: Note & {change_id?:string|null}, change:Change) {
    if (busy) return false;
    setBusy(true);
    try {
      const body = 'accept' in change ? {intent:'choose',...change} : 'undo' in change
        ? {intent:'undo', changeId:note.change_id}
        : {intent:'check-in', stamp:note.updated_at, version:note.check_in_version, previous:note.check_in_day ?? null, day:change.day,opened:change.opened};
      const res = await fetch('/api/memory/'+encodeURIComponent(note.code),{
        method:'PATCH', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...body,petId:note.pet_id}),
      });
      const result=await res.json();
      if (!res.ok) { toast(result.error || '操作未完成，请刷新重试。','danger'); return false; }
      return true;
    } catch {
      toast('没有连上服务，请重试。','danger');
      return false;
    } finally { await reload(); setBusy(false); }
  }
  return {busy,apply,toast};
}

export function UndoMemory({note,reload}:{note:Pref; reload:Props['reload']}) {
  const {busy,apply,toast}=useChange(reload);
  return <button className="undo-memory" disabled={busy} onClick={async()=>{
    if (await apply(note,{undo:true})) toast(note.previous?'已恢复之前的记忆':'已撤销这条新记忆');
  }}><Undo2 size={13}/>{note.previous?'撤销更新':'撤销记忆'}</button>;
}

export function CheckInPicker({note,reload}:Props) {
  const current=note.check_in_day;
  const today=dayKey();
  const suggestion=note.due_at && dayKey(note.due_at)>=today ? dayKey(note.due_at) : dayKey(Date.now()+86400000);
  const [date,setDate]=useState<string|null>(null);
  const picker=useRef<HTMLFormElement>(null);
  const open=date!==null;
  useEffect(()=>{
    if (!open || !picker.current) return;
    const form=picker.current;
    (form.closest('.receipt-ops') || form).scrollIntoView({block:'nearest'});
  },[open]);
  const {busy,apply,toast}=useChange(reload);
  async function save(day:string|null) {
    if (await apply(note,{day})) {
      setDate(null);
      toast(day?'已约好 '+day+' 再聊':'已取消回访');
    }
  }
  return <div className="check-picker">
    {open ? <form ref={picker} onSubmit={e=>{e.preventDefault();if(date)void save(date);}}>
      <label>哪天再聊？<input aria-label="回访日期" type="date" required min={today} value={date}
        onChange={e=>setDate(e.target.value)} /></label>
      <small>按北京时间，到期后在聊天页提示，不发通知。</small>
      <div><button type="button" disabled={busy} onClick={()=>setDate(null)}>返回</button>
        <button className="check-save" disabled={busy || !date} type="submit">约好这天</button></div>
    </form> : <>
      <button className="plan-link" disabled={busy} onClick={()=>setDate(current && current>=today?current:suggestion)}>
        <Bell size={13}/>{current ? current+' 再聊 · 改期' : '到时再聊'}</button>
      {current && <button className="cancel-plan" disabled={busy} onClick={()=>save(null)}>取消回访</button>}
    </>}
  </div>;
}

export function PreferenceChoice({note,reload}:{note:Pref;reload:Props['reload']}) {
  const {busy,apply,toast}=useChange(reload);
  async function choose(accept:boolean) {
    if (note.pending_message_id && await apply(note,{accept,messageId:note.pending_message_id}))
      toast(accept?'已按这次的说法更新':'已保留原来的偏好');
  }
  return <div className="preference-choice">
    <strong>以后按哪条记？</strong>
    <p><small>原来</small>{note.content}</p>
    <p><small>这次</small>{note.pending_content}</p>
    <div className="check-actions">
      <button disabled={busy} onClick={()=>choose(false)}>保留原来</button>
      <button disabled={busy} onClick={()=>choose(true)}>用这次的</button>
    </div>
  </div>;
}

export function MemoryReceipt({note,reload,pending}:{note:Pref; reload:Props['reload'];pending:boolean}) {
  return <details className="memory-receipt" onToggle={e=>{
    if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:'nearest'});
  }}>
    <summary><BookHeart size={13}/>{pending?'确认偏好':note.previous?'已更新记忆':'已记住'}{note.kind==='event'?' · 日程':''}{note.scope!=='shared'?' · '+scopeLabel(note.scope,note.source_name||'当前伙伴'):''}<ChevronDown size={12}/></summary>
    {pending ? <div className="receipt-body"><PreferenceChoice note={note} reload={reload}/></div>
    : <div className="receipt-body">
      {note.previous && <p><small>之前</small>{note.previous}</p>}
      <p><small>{note.previous?'现在':'内容'}</small>{note.content}</p>
      {note.evidence && <p className="receipt-quote"><small>原话</small>{note.evidence}</p>}
      <div className="receipt-ops"><CheckInPicker note={note} reload={reload}/><UndoMemory note={note} reload={reload}/></div>
    </div>}
  </details>;
}

export function CheckInCard({name,invitation,notes,reload,current,onOpen}:{
  name:string; invitation:string; notes:Pref[]; reload:Props['reload']; current?:Pref; onOpen:(note?:Pref)=>void;
}) {
  const {busy,apply,toast}=useChange(reload);
  if (current) return <div className="check-banner opened">
    <div><small>{current.due_at ? '原定'+dayLabel(current.due_at)+' · ' : ''}下一句会参考这条记忆</small>
      <p>{current.due_at && !current.manual && current.evidence ? '「'+current.evidence+'」' : current.content}</p>
      {current.source_session_id && current.source_message_id &&
        <a href={'/?'+new URLSearchParams({pet:current.pet_id!,session:current.source_session_id,at:current.source_message_id})}>回到原句</a>}</div>
    <button aria-label="收起回访" onClick={()=>onOpen()}><X size={16}/></button>
  </div>;
  const note=notes.filter(n=>n.check_in_day && n.check_in_day<=dayKey()).sort((a,b)=>a.check_in_day!.localeCompare(b.check_in_day!))[0];
  if (!note) return null;
  return <div className="check-banner" role="region" aria-label="约好的回访">
    <div><small><Bell size={13}/>{name} · {invitation}</small><p>{note.content}</p></div>
    <div className="check-actions">
      <button disabled={busy} onClick={async()=>{if(await apply(note,{day:null,opened:true}))onOpen(note);}}>聊聊</button>
      <button disabled={busy} onClick={async()=>{if(await apply(note,{day:dayKey(Date.now()+86400000)}))toast('明天再问');}}>明天再说</button>
      <button disabled={busy} onClick={async()=>{if(await apply(note,{day:null}))toast('不会再问这件事了');}}>不再问</button>
    </div>
  </div>;
}
