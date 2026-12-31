'use client';

import { useEffect, useRef, useState } from 'react';
import { AtSign, Check, ChevronRight, Plus, X } from 'lucide-react';
import { circleLimit } from '@/lib/room-turn';
import { roleCard } from '@/lib/roles';
import { normalizeExpression } from '@/lib/pet-catalog';
import { responseFor } from '@/lib/reaction';
import { PetArtwork, PetAvatar } from './pet';
import type { PetRow } from './sidebar';

export function GroupCreator({pets,initial,close,create,add}:{
  pets:PetRow[]; initial?:string; close:()=>void; add:()=>void;
  create:(members:string[],title:string)=>Promise<void>;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [ids,setIds]=useState<string[]>(initial?[initial]:[]);
  const [title,setTitle]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const selected=ids.map(id=>pets.find(p=>p.id===id)!).filter(Boolean);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="modal new-pet-modal room-dialog" ref={dialog} aria-labelledby="room-title"
    onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <div className="modal-head"><h3 id="room-title">新建群聊</h3>
      <button aria-label="关闭" onClick={close} disabled={busy}><X size={18}/></button>
    </div>
    <form className="create-form" onSubmit={async e=>{
      e.preventDefault();
      if (busy || ids.length<2) return;
      setBusy(true);
      try {await create(ids,title.trim())}
      catch(e) {setBusy(false);setError(e instanceof Error ? e.message : '创建失败，请重试')}
    }}>
      <div className="modal-scroll">
        <label className="field-label">群聊名称
          <input className="form-input" value={title} maxLength={24} placeholder={selected.length>1 ? selected.map(p=>p.name).join('、') : '选填'}
            onChange={e=>setTitle(e.target.value)} disabled={busy} />
        </label>
        <div className="room-subhead">选择伙伴 · 2–4 位 <span aria-live="polite">{ids.length} / 4</span></div>
        <div className="room-grid">
          {pets.map(p=>{
            const idx=ids.indexOf(p.id);
            return <button type="button" key={p.id} aria-pressed={idx>=0} disabled={busy || (idx<0 && ids.length===4)}
              onClick={()=>setIds(idx<0?[...ids,p.id]:ids.filter(id=>id!==p.id))}>
              <PetArtwork pet={p}/><b>{p.name}</b><small>{roleCard(p.role_id).trait}</small>
              {idx>=0 && <i>{idx+1}</i>}
            </button>;
          })}
          {pets.length<2 && <button type="button" onClick={add}><Plus size={22}/>新建宠物</button>}
        </div>
        <p className="room-caption">伙伴自己决定何时接话，每轮最多调用 {circleLimit} 次模型。</p>
        {error && <p role="alert" className="inline-error">{error}</p>}
      </div>
      <div className="modal-foot"><button type="submit" className="btn-save" disabled={busy||ids.length<2}>
        {busy?'正在创建…':'开始群聊'}
      </button></div>
    </form>
  </dialog>;
}

type MembersProps={
  members:PetRow[]; target?:string; onTarget:(p?:PetRow)=>void; busy:boolean;
};

export function GroupStage({members,target,onTarget,busy,compact,speaker,thinking,soft,question,idle,planned}:MembersProps & {
  planned?:PetRow[]; compact:boolean; speaker?:string; thinking:boolean; soft:boolean; question:string; idle:boolean;
}) {
  const index=members.findIndex(p=>p.id===speaker);
  const largest=Math.max(100,...members.map(p=>p.size||100));
  return <section aria-label="群聊舞台" className={'pet-stage room-stage'+(compact?' compact':'')}>
    {members.map((pet,i)=>{
      const role=roleCard(pet.role_id);
      const active=index===i;
      const cue=responseFor(question,['calm','quiet','melancholy'].includes(role.defaultStyle),soft);
      const chosen=target===pet.id;
      const next=planned?.findIndex(p=>p.id===pet.id)??-1;
      const centre=index>=0 ? index : members.findIndex(p=>p.id===(target||planned?.[0]?.id));
      const look=centre>=0 && centre!==i ? {x:centre>i?6:-6,y:0}:undefined;
      return <button key={pet.id} className={'room-actor'+(active?' active':'')+(next>=0?' waiting':'')}
        disabled={busy||members.length<2} aria-pressed={chosen}
        aria-label={(chosen?'取消点名':'点名')+pet.name}
        onClick={()=>onTarget(chosen?undefined:pet)}>
        <span className={`stage-pet pose-idle char-${pet.character_id} ${active?thinking?'thinking':'speaking':''}`}>
          <PetArtwork pet={pet} style={{width:`min(${100*(pet.size||100)/largest}%, var(--stage-size) * ${.69*(pet.size||100)/100})`}}
            motion={{idle:idle&&!chosen?role.id:undefined,slot:i,look}}
            expr={active?thinking?'thinking':cue.face : chosen?'happy':normalizeExpression(pet.expression)}/>
        </span>
        <span className="actor-name">{(active || next>=0) && <i/>}{chosen?'@':''}{pet.name}</span>
      </button>;
    })}
    {!members.length && <span className="room-caption">伙伴们都离开了</span>}
  </section>;
}

export function GroupDetails({members,target,onTarget,busy,onPrivate,remove,sharing,toggleSharing}:MembersProps & {
  onPrivate:(pet:PetRow)=>void; remove:()=>void; sharing:boolean; toggleSharing:()=>void;
}) {
  return <div className="room-details">
    <div className="room-subhead">群聊成员 <span>{members.length} 位</span></div>
    <div className="room-members">
      {members.map(p=>{
        const role=roleCard(p.role_id);
        return <div key={p.id}>
          <button className="room-person" title={'和'+p.name+'单聊'} onClick={()=>onPrivate(p)}>
            <PetAvatar pet={p}/><span><strong>{p.name}</strong><small>{role.trait}</small></span>
            <ChevronRight size={15}/>
          </button>
          <button className="icon-btn" aria-label={'请'+p.name+'回应'} aria-pressed={target===p.id} disabled={busy||members.length<2}
            onClick={()=>onTarget(target===p.id?undefined:p)}>{target===p.id?<Check size={16}/>:<AtSign size={16}/>}</button>
        </div>;
      })}
    </div>
    <div className="memory-control room-memory">
      <div className="toggle-row"><span>本群读取共享记忆</span>
        <button role="switch" aria-checked={sharing} aria-label="本群读取共享记忆" disabled={busy}
          className={'toggle'+(sharing?' on':'')} onClick={toggleSharing}/>
      </div>
    </div>
    <button className="room-delete" onClick={remove}>删除群聊</button>
  </div>;
}
