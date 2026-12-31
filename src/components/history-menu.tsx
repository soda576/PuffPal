'use client';

import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Search, X } from 'lucide-react';
import { dayLabel } from '@/lib/app-time';

type Match = { id:string; session_id:string; title:string; role:string; excerpt:string; created_at:number };
type Props = {
  petId:string;
  petName:string;
  sessions:{id:string; title:string; updated_at:number; count?:number}[];
  onOpen:(sid:string,anchor?:string)=>void;
};

export function HistoryMenu({petId,petName,sessions,onOpen}:Props) {
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open,setOpen] = useState(false);
  const [text,setText] = useState('');
  const [matches,setMatches] = useState<Match[]>([]);
  const [message,setMessage] = useState('');
  const term = text.trim();

  useEffect(() => {
    if (!open) return;
    const outside = (event:PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown',outside);
    return () => document.removeEventListener('pointerdown',outside);
  },[open]);

  useEffect(() => {
    if (!open || !term) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/sessions/search',{
          method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({petId,query:term}),
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        setMatches(data.matches);
        setMessage(!data.matches.length ? '没有找到相关消息' : data.more ? '最近 30 条结果，可以换个更具体的词' : '');
      } catch {
        if (!controller.signal.aborted) setMessage('搜索失败，请重新输入');
      }
    },220);
    return () => { clearTimeout(timer); controller.abort(); };
  },[open,term,petId]);

  const choose = (sid:string,id?:string) => { setOpen(false); onOpen(sid,id); };
  return <div ref={root} className="history-menu" onKeyDown={e=>{
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) { setOpen(false); toggle.current?.focus(); }
  }} onBlur={e=>{ if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <button ref={toggle} className="icon-btn" aria-expanded={open} title="查找聊天记录" aria-label="查找聊天记录"
      onClick={()=>{ setText(''); setOpen(!open); }}><Ellipsis size={19}/></button>
    {open && <section className="history-pop" aria-label="聊天记录">
      <div className="history-heading">与{petName}的对话
        <button aria-label="关闭记录" onClick={()=>{setOpen(false);toggle.current?.focus();}}><X size={16}/></button>
      </div>
      <label className="memory-search"><Search size={16}/>
        <input type="search" autoFocus maxLength={80} placeholder="搜索这位伙伴的聊天记录" aria-label="搜索聊天记录"
          value={text} onChange={e=>{
            const value=e.target.value;
            if (term !== value.trim()) { setMatches([]);setMessage('正在查找…'); }
            setText(value);
          }}/>
      </label>
      <div className="history-results">
        {term ? <>
          {message && <small role="status">{message}</small>}
          {matches.map(m=>{
            const index = m.excerpt.toLowerCase().indexOf(term.toLowerCase());
            return <button key={m.id} onClick={()=>choose(m.session_id,m.id)}>
              <span>{m.role === 'user' ? '我' : petName} · {m.title}<time>{dayLabel(m.created_at,true)}</time></span>
              <p>{index<0 ? m.excerpt : <>{m.excerpt.slice(0,index)}<mark>{m.excerpt.slice(index,index+term.length)}</mark>{m.excerpt.slice(index+term.length)}</>}</p>
            </button>;
          })}
        </> : sessions.map(s=><button key={s.id} onClick={()=>choose(s.id)}>
          <span>{s.count ? s.title : '新对话'}{!!s.count && <time>{dayLabel(s.updated_at,true)}</time>}</span>
        </button>)}
      </div>
    </section>}
  </div>;
}
