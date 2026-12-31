'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { CharacterArt, PetArtwork, VISIBLE_CHARACTERS, characterOf, expressionLabel, type Expression } from './pet';
import { expressionsFor } from '@/lib/pet-catalog';
import { Palette } from './appearance-controls';
import { ROLE_CARDS, STYLE_PRESETS, roleCard, type StyleId } from '@/lib/roles';

export type NewPet = {
  name: string; characterId: string; roleId: string;
  expression: Expression; color:string; preset: StyleId; persona: string;
};

export function RolePicker({value,onChange}:{value:string; onChange:(role:string)=>void}) {
  return <div className="role-switch" role="group" aria-label="性格">
    {ROLE_CARDS.map(r => <button type="button" key={r.id}
      className={value===r.id ? 'on' : ''} aria-pressed={value===r.id}
      title={r.name+' · '+r.trait} onClick={()=>onChange(r.id)}>{r.trait}</button>)}
  </div>;
}

export function PetCreator({busy, onClose, onCreate}:{
  busy: boolean; onClose:()=>void; onCreate:(pet:NewPet)=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [characterId, setCharacter] = useState('duoduo');
  const [expression, setExpression] = useState<Expression>(characterOf('duoduo').expression);
  const [color,setColor]=useState<string>();
  const [preview,setPreview]=useState<string>();
  const [chosenRole, setRole] = useState<string>();
  const [chosenStyle, setStyle] = useState<StyleId>();
  const [name, setName] = useState<string>();
  const [persona, setPersona] = useState('');
  const role = roleCard(chosenRole ?? characterId);
  const preset = chosenStyle ?? role.defaultStyle;
  const character = characterOf(characterId);
  const faces = expressionsFor();
  const nickname=name??character.name;
  const paint=preview||color||character.color;
  const step = (delta:number) => setExpression(faces[(faces.indexOf(expression) + faces.length + delta) % faces.length]);

  useEffect(()=>{
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return <dialog ref={dialog} className="modal new-pet-modal" aria-labelledby="new-pet-title"
    onCancel={e=>{ e.preventDefault(); if (!busy) onClose(); }}
    onMouseDown={e=>{
      if (e.target !== e.currentTarget || busy) return;
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
    }}>
    <div className="modal-head">
      <h3 id="new-pet-title">新建宠物</h3>
      <button type="button" onClick={onClose} disabled={busy} aria-label="关闭"><X size={18}/></button>
    </div>
    <form className="create-form" onSubmit={e=>{
      e.preventDefault();
      if (!busy && nickname.trim() && (preset!=='custom' || persona.trim())) {
        onCreate({name:nickname.trim(),characterId,roleId:role.id,preset,expression,color:color||character.color,persona:preset==='custom'?persona.trim():''});
      }
    }}>
      <div className="modal-scroll">
        <div className="new-pet-view">
          <div className="new-face">
            <PetArtwork pet={{character_id:characterId,color:paint}} expr={expression} live key={characterId}/>
            <div><button type="button" aria-label="上一个表情" onClick={()=>step(-1)}><ChevronLeft size={15}/></button>
              <span aria-live="polite">{expressionLabel(expression)}</span>
              <button type="button" aria-label="下一个表情" onClick={()=>step(1)}><ChevronRight size={15}/></button></div>
          </div>
          <div className="new-name">
            <label className="field-label">名字<input className="form-input" maxLength={12} value={nickname} onFocus={e=>e.target.select()} autoComplete="off"
              placeholder={'例如，'+character.name} onChange={e=>setName(e.target.value)}/></label>
            <div className="creator-quote"><small>{role.trait} · 喜欢{role.interests}</small><p>{role.voice ? role.greeting : role.examples.at(-1)?.reply}</p></div>
          </div>
        </div>
        <div className="field-label">
          <div className="field-head"><span>选择伙伴</span><small>{character.title} · {faces.length} 种表情</small></div>
          <div className="new-character-grid" role="group" aria-label="外观">
            {VISIBLE_CHARACTERS.map(c=><button type="button" key={c.id} className={'new-character'+(characterId===c.id?' on':'')}
              title={c.title} aria-pressed={characterId===c.id} onClick={()=>{
                setCharacter(c.id);
                setExpression(c.expression);
              }}>
              <span><CharacterArt id={c.id}/></span><b>{c.name}</b>
            </button>)}
          </div>
        </div>
        <Palette color={color||character.color} onPreview={setPreview} onChange={setColor}/>
        <div className="field-label">
          <div className="field-head"><span>性格</span>{chosenRole && <button type="button" className="follow-art" onClick={()=>setRole(undefined)}>跟随外观</button>}</div>
          <RolePicker value={role.id} onChange={setRole} />
          <small>{role.identity}</small>
        </div>
        <label className="field-label voice-select">语气
          <select value={chosenStyle ?? ''} onChange={e=>setStyle(e.target.value ? e.target.value as StyleId : undefined)}>
            <option value="">跟随性格 · {STYLE_PRESETS[role.defaultStyle].label}</option>
            {Object.entries(STYLE_PRESETS).map(([key,style])=><option key={key} value={key}>{style.label}</option>)}
          </select>
        </label>
        {preset==='custom' && <textarea aria-label="自定义说话方式" value={persona} maxLength={200}
          onChange={e=>setPersona(e.target.value)} placeholder="希望它怎么和你说话？"/>}
      </div>
      <div className="row modal-foot">
        <button type="button" className="btn-outline" disabled={busy} onClick={onClose}>取消</button>
        <button className="btn-primary" disabled={busy || !nickname.trim() || (preset==='custom' && !persona.trim())}>{busy?'创建中…':'创建'}</button>
      </div>
    </form>
  </dialog>;
}
