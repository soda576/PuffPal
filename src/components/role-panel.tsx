'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, RotateCcw, Volume2, Square } from 'lucide-react';
import type { Pet } from '@/lib/db';
import { roleCard, sampleFor, scenes, type RoleId } from '@/lib/roles';
import { characterOf, PetArtwork } from './pet';
import { HABITS } from './idle-motion';
import { RolePicker } from './pet-creator';
import { useEffects } from './effects';

export function RolePanel({pet,onApply,onShape,onBack,onListen,playing,preparing,stopPreview}:{
  onListen?:(pet:Pet,text:string,soft:boolean)=>void; playing:boolean; preparing:boolean; stopPreview:()=>void;
  pet:Pet;onApply:(id:RoleId)=>Promise<boolean>;onShape:(id:string)=>void;onBack:()=>void;
}) {
  const [id,select]=useState(roleCard(pet.role_id).id);
  const [scene,setScene]=useState<keyof typeof scenes>('talk');
  const [replay,play]=useState(0);
  const [saving,setSaving]=useState(false);
  const effects=useEffects();
  const role=roleCard(id);
  const sample=sampleFor(role,scene);
  useEffect(()=>stopPreview,[id,scene,stopPreview]);
  const changed=roleCard(pet.role_id).id!==id;
  const animated=effects.motion && !effects.reduced;
  return <section className="panel-view role-panel" aria-label="性格预览">
    <div className="panel-view-head"><button aria-label="返回" onClick={onBack}><ChevronLeft size={18}/></button><h3>性格</h3></div>
    <div className="role-profile">
      <PetArtwork key={id+replay} pet={pet} expr={scene==='listen'?'calm':scene==='solve'?'focused':'happy'} motion={{idle:id,preview:true}}/>
      <div><strong>{role.trait}</strong><p>喜欢{role.interests}</p>
        <button disabled={!animated} aria-label={'重播动作 '+HABITS[id].name} onClick={()=>play(n=>n+1)}>
          {animated && <RotateCcw size={12}/>}{HABITS[id].name}
        </button>
      </div>
    </div>
    <RolePicker value={id} onChange={v=>select(roleCard(v).id)}/>
    <p className="role-description">{role.identity}</p>
    <div className="sample-head">说话示例
      {onListen && <button className="sample-play" onClick={()=>playing || preparing ? stopPreview() :
        onListen({...pet,id:'voice-preview',role_id:id,preset:role.defaultStyle},sample.reply,scene==='listen')}>
        {playing || preparing ? <Square size={11} fill="currentColor"/> : <Volume2 size={15}/>}
        {preparing?'准备中 · 取消':playing?'停止试听':'试听声音'}
      </button>}
    </div>
    <div className="care-tabs" role="group" aria-label="试读场景">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(key=>
        <button key={key} aria-pressed={scene===key} onClick={()=>setScene(key)}>{scenes[key]}</button>)}
    </div>
    <div className="role-sample" aria-live="polite">
      <p>{sample.user}</p><p className="sample-answer" key={id+scene}>{sample.reply}</p>
    </div>
    {changed||saving ? <button className="btn-save" disabled={saving} onClick={async()=>{
      setSaving(true);
      const ok=await onApply(id);
      setSaving(false);
      if(ok) onBack();
    }}>用这种性格</button> : role.defaultCharacterId !== pet.character_id &&
      <button className="btn-outline" onClick={()=>onShape(role.defaultCharacterId)}>
        换成{characterOf(role.defaultCharacterId).title}形状
      </button>}
  </section>;
}
