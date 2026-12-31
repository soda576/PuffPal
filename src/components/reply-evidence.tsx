'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { dayKey } from '@/lib/app-time';
import type { evidenceFor } from '@/lib/reply-trace';

const methods:Record<string,string>={
  none:'未引用长期记忆',source:'上条回复的来源',familiar:'相关日常',lexical:'关键词匹配',semantic:'语义匹配',hybrid:'综合匹配','check-in':'回访',calendar:'本机日历',
};

export function ReplyEvidence({id,name,close}:{id:string;name:string;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [trace,setTrace]=useState<ReturnType<typeof evidenceFor>>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    let ctrl:AbortController;
    const read=()=>{
      ctrl?.abort();
      ctrl=new AbortController();
      const {signal}=ctrl;
      setTrace(undefined);
      setFailed(false);
      void fetch('/api/evidence/'+encodeURIComponent(id),{signal,cache:'no-store'}).then(async r=>{
        if (!r.ok) throw new Error();
        const data=await r.json();
        if (!signal.aborted) setTrace(data);
      }).catch(()=>{ if(!signal.aborted) setFailed(true); });
    };
    read();
    window.addEventListener('focus',read);
    return ()=>{window.removeEventListener('focus',read);ctrl.abort();el.close();};
  },[id]);
  return <dialog ref={dialog} className="modal trace-dialog" aria-label="回复依据" onCancel={close}
    onClick={e=>{if (e.target===dialog.current) {
      const b=e.currentTarget.getBoundingClientRect();
      if (e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom) close();
    }}}>
    <div className="modal-head"><h3>{name} · 回复依据</h3>
      <button className="icon-btn" aria-label="关闭回复依据" onClick={close}><X size={16}/></button>
    </div>
    {failed ? <span role="alert">这条回复的记录暂不可用。</span> : !trace ? <span>正在读取…</span> : <>
      <small>{trace.reason} · {methods[trace.method]}{trace.fallback?' · 本机语义暂不可用':''}</small>
      {trace.notes.map((n,i)=><section key={i}>
        <div><b>{n.name}</b><time>{dayKey(n.day)}</time>{n.link&&<a href={n.link}>回到原句</a>}</div>
        <p>{n.content}</p>
      </section>)}
      {trace.method==='calendar'?<p>日历请求在本机处理，没有调用对话模型。</p>:
        trace.method!=='none' && <small>{trace.notes.length?'以上记忆已提供给模型，回复可能只用到其中一部分。':'相关记忆已变化或不再共享。'}</small>}
      <details><summary>本轮耗时</summary>
        <p>准备上下文 {trace.retrievalMs} ms · 首字 {trace.firstMs} ms · 合计 {trace.totalMs} ms</p>
        {trace.tokens && <p>输入 {trace.tokens.input} tokens · 输出 {trace.tokens.output} tokens</p>}
        {trace.retries>0 && <p>本轮重试 {trace.retries} 次</p>}
        <small>请求编号 {trace.requestId}</small>
      </details>
    </>}
  </dialog>;
}
