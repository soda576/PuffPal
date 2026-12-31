'use client';

import { useState } from 'react';
import { ArrowUpRight, ChevronLeft } from 'lucide-react';
import type { Pet } from '@/lib/db';
import type { Pref } from '@/lib/memory';
import type { Bond } from '@/lib/bond';
import type { Care } from '@/lib/companionship';
import { preferences, type Preference } from '@/lib/reply-mode';
import { visitCopy } from './visit';
import { dayKey } from '@/lib/app-time';
import type { RoleCard } from '@/lib/roles';
import { PetAvatar } from './pet';
import { useToast } from './confirm';

export function greetingFor(role:RoleCard, bond?:Bond, callMe?:string|null, preference?:Preference) {
  const name = callMe ? callMe+'，' : '';
  if (preference==='listen') return name+role.invite.listen;
  if (preference==='solve') return name+role.invite.help;
  if (!bond?.level) return name+role.greeting;
  const hour=(new Date().getUTCHours()+8)%24;
  const now = hour>=5 && hour<12 ? '上午' : hour>=12 && hour<18 ? '下午' : '晚上';
  const hello = !name && bond.level===2 && bond.usual===now ? (now==='上午'?'早呀，':now+'好，') : '';
  return name+hello+(bond.level===2 ? role.close : role.familiar);
}

export function BondPanel({pet,bond,care,notes,enabled,save,onBack,onMemory,reload,onContinue}:{
  pet:Pet; bond?:Bond; care?:Care; notes:Pref[]; enabled:boolean;
  reload:()=>Promise<void>; onContinue?:(note:Pref)=>void;
  save:(name:string)=>Promise<boolean>; onBack:()=>void; onMemory:()=>void;
}) {
  const [name,setName]=useState(pet.call_me||'');
  const [busy,setBusy]=useState(false);
  const toast=useToast();
  const [preview,setPreview]=useState(false);
  const bookmark=notes.find(n=>n.code===care?.preview.code && n.updated_at===care.preview.stamp);
  const moments=bookmark ? [bookmark,...notes.filter(n=>n!==bookmark)] : notes;
  const link=(m:{sessionId:string;id:string})=>'/?'+new URLSearchParams({pet:pet.id,session:m.sessionId,at:m.id});
  const change=async (action:string,value?:string|boolean)=>{
    if (busy) return;
    setBusy(true);
    try {
      const response=await fetch('/api/companionship',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({petId:pet.id,action,value,token:care?.suggestion?.token})});
      if (!response.ok) toast((await response.json()).error || '没能保存，请重试。','danger');
      await reload();
    } catch { toast('没能保存，请重试。','danger'); }
    finally { setBusy(false); }
  };
  return <section className="panel-view bond-panel" aria-label="相处记录">
    <div className="panel-view-head"><button aria-label="返回" onClick={onBack}><ChevronLeft size={18}/></button><h3>相处记录</h3></div>
    {bond && <div className="bond-overview">
      <PetAvatar pet={pet} expr="happy"/>
      <div><strong>{bond.stage}</strong><p>{bond.usual && enabled ? '你们常在'+bond.usual+'聊天' :
        bond.first ? dayKey(bond.first)+' 第一次聊天' : '从第一句对话开始'}</p></div>
      <div className="bond-stats"><span>聊过 <b>{bond.days}</b> 天</span><span>回应 <b>{bond.turns}</b> 轮</span></div>
      {enabled && bond.moments.length>0 && <div className="bond-timeline">{bond.moments.map(m=>
        <a key={m.id} href={link(m)} title={dayKey(m.ts)+' · 回到对话'}>
          <i/><span>{m.stage}</span><time>{dayKey(m.ts).slice(5).replace('-','/')}</time>
        </a>)}</div>}
    </div>}
    {enabled && care && <>
      <div className="bond-heading"><strong>平时怎么聊</strong></div>
      <div role="group" aria-label="相处偏好" className="care-tabs">
        {(Object.keys(preferences) as Preference[]).map(key=>
          <button key={key} aria-pressed={key===care.preference} disabled={busy}
            onClick={()=>key!==care.preference && change('preference',key)}>{preferences[key]}</button>)}
      </div>
      {care.suggestion && <div className="care-suggestion">
        <p>以后也想让{pet.name}「{preferences[care.suggestion.preference]}」吗？</p>
        <div><small>回看原话</small>{care.suggestion.sources.map(s=>
          <a key={s.id} href={link(s)} title="回到原话">{dayKey(s.ts).slice(5).replace('-','/')} <ArrowUpRight size={12}/></a>)}
        </div>
        <div><button disabled={busy} onClick={()=>change('accept')}>按这个来</button>
          <button disabled={busy} onClick={()=>change('dismiss')}>不用了</button></div>
      </div>}
      <div className="care-visit">
        <div className="toggle-row"><strong>主动问候</strong><button className={'toggle'+(care.greetings?' on':'')}
          role="switch" aria-label="主动问候" aria-checked={care.greetings} disabled={busy}
          onClick={()=>change('greetings',!care.greetings)}/></div>
        <div className="bond-heading"><small>每天最多一次 · 北京时间 8–22 点</small>
          <button aria-expanded={preview} onClick={()=>setPreview(!preview)}>{preview?'收起':'预览问候'}</button></div>
        {preview && <div className="visit-preview"><PetAvatar pet={pet} expr="happy" size="sm"/><p>{visitCopy(pet,care.preview).text}</p></div>}
      </div>
    </>}
    <form className="bond-name" onSubmit={async e=>{
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      const ok=await save(name.trim());
      if(ok)toast(name.trim()?'已保存专属称呼':'已恢复默认称呼');
      setBusy(false);
    }}>
      <label>希望{pet.name}怎么叫你？<input className="form-input" value={name} maxLength={12}
        placeholder="留空使用默认称呼" onChange={e=>setName(e.target.value)}/></label>
      <button className="btn-save" disabled={busy || name.trim()===(pet.call_me||'')}>保存称呼</button>
    </form>
    {enabled ? <>
      <div className="bond-heading"><strong>共同回忆</strong><button onClick={onMemory}>查看记忆</button></div>
      {!notes.length && <p className="mem-note">有想留下的事，可以点自己消息旁的书签。</p>}
      {moments.slice(0,3).map(n=><div key={n.code} className="bond-moment">
        <small>{dayKey(n.source_at || n.updated_at)}{n===bookmark && care?.preview.when && !care.preview.when.endsWith('日') && ' · '+care.preview.when}</small><p>{n.content}</p>
        <div className="bond-heading">{n.source_message_id && n.source_session_id &&
          <a href={'/?'+new URLSearchParams({pet:pet.id,session:n.source_session_id,at:n.source_message_id})}>回到原句 <ArrowUpRight size={13}/></a>}
          {onContinue && !n.pending_message_id && !n.check_in_day && <button onClick={()=>onContinue(n)}>接着聊</button>}
        </div>
      </div>)}
    </> : <p className="mem-note">跨会话记忆已暂停。专属称呼和共同回忆会在重新开启后使用。</p>}
  </section>;
}
