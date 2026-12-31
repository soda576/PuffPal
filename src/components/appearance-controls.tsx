'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, CircleSlash, Glasses, HatGlasses, Flower2 } from 'lucide-react';
import type { Pet } from '@/lib/db';
import { ACCESSORIES, MAX_SIZE, MIN_SIZE, PALETTE, accessoryName, characterOf, validColor, type AccessoryKind } from '@/lib/pet-catalog';
import { AccessoryOnly } from './pet';

function hsv(hex:string) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const v=Math.max(r,g,b), d=v-Math.min(r,g,b);
  const h=!d?0:v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d;
  return {h:(h*60+360)%360,s:v?d/v:0,v};
}

type Paint = ReturnType<typeof hsv>;
function rgb({h,s,v}:Paint) {
  return '#'+[5,3,1].map(n=>{
    const x=(n+h/60)%6;
    return Math.round(255*v*(1-s*Math.max(0,Math.min(1,x,4-x)))).toString(16).padStart(2,'0');
  }).join('');
}

export function Palette({color,onChange,onPreview}:{color:string; onChange:(c:string)=>void; onPreview:(c?:string)=>void}) {
  const [custom,setCustom]=useState(false);
  const [paint,setPaint]=useState(()=>hsv(color));
  const [text,setText]=useState(color);
  const root=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  const preview=useRef(onPreview);
  preview.current=onPreview;
  const close=()=>{setCustom(false);preview.current();};
  useEffect(()=>{
    if (!custom) return;
    // Bring the face back into view even when the user started at the bottom of the drawer.
    const panel = root.current?.querySelector('.color-panel');
    panel?.scrollIntoView({block:panel.closest('.appearance-panel')?'end':'nearest'});
    const outside=(e:Event)=>{ if (!root.current?.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[custom]);
  const update=(value:Paint)=>{
    setPaint(value); setText(rgb(value)); onPreview(rgb(value));
  };
  const apply=()=>{ if(validColor(text)){close();onChange(text.toLowerCase());toggle.current?.focus({preventScroll:true});} };
  const pick=(e:PointerEvent)=>{
    const r=e.currentTarget.getBoundingClientRect();
    const clamp=(n:number)=>Math.max(0,Math.min(1,n));
    update({...paint,s:clamp((e.clientX-r.left)/r.width),v:clamp(1-(e.clientY-r.top)/r.height)});
  };
  const isCustom=!PALETTE.some(([,v])=>color===v);
  return <div className="paint-bar" role="group" aria-label="选择颜色" ref={root}
    onKeyDown={e=>{ if(e.key==='Escape' && custom) {e.preventDefault();e.stopPropagation();close();toggle.current?.focus({preventScroll:true});} }}>
    {PALETTE.map(([name,hex,light,dark])=><button type="button" key={hex} aria-label={name} title={name}
      aria-pressed={color===hex} style={{background:'radial-gradient(circle closest-side,'+light+','+dark+')'}}
      onPointerEnter={e=>{if(!custom && e.pointerType==='mouse' && !e.buttons) onPreview(hex);}}
      onFocus={e=>{if(!custom && e.target.matches(':focus-visible')) onPreview(hex);}}
      onBlur={()=>{if(!custom) onPreview();}} onPointerLeave={()=>{if(!custom) onPreview();}}
      onKeyDown={e=>{if(!custom && e.key==='Escape'){e.preventDefault();onPreview();}}}
      onClick={()=>{close();onChange(hex);}}/>)}
    <button type="button" className="paint-custom" ref={toggle} aria-label="自定义颜色" title="自定义颜色"
      aria-expanded={custom} aria-pressed={isCustom} onClick={()=>{
        if (custom) close();
        else { setPaint(hsv(color));setText(color);setCustom(true); }
      }}/>
    {custom && <div className="color-panel" role="dialog" aria-label="自定义颜色">
      <div className="sv-field" role="slider" tabIndex={0} aria-label="饱和度和亮度" aria-valuenow={Math.round(paint.s*100)}
        aria-valuetext={`饱和度 ${Math.round(paint.s*100)}%，亮度 ${Math.round(paint.v*100)}%`}
        style={{backgroundColor:'hsl('+paint.h+' 100% 50%)'}}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e);}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pick(e);}}
        onKeyDown={e=>{
          if(!e.key.startsWith('Arrow'))return;
          e.preventDefault();
          const clamp=(v:number)=>Math.min(1,Math.max(0,v));
          update({...paint,s:clamp(paint.s+(e.key==='ArrowLeft'?-.01:e.key==='ArrowRight'?.01:0)),v:clamp(paint.v+(e.key==='ArrowDown'?-.01:e.key==='ArrowUp'?.01:0))});
        }}>
        <i style={{left:paint.s*100+'%',top:(1-paint.v)*100+'%',background:rgb(paint)}}/>
      </div>
      <input type="range" className="hue" aria-label="色相" min={0} max={359} value={Math.round(paint.h)}
        onChange={e=>update({...paint,h:Number(e.target.value)})}/>
      <div className="hex-bar" onKeyDown={e=>{ if(e.key==='Enter'){e.preventDefault();apply();} }}>
        <i style={{background:rgb(paint)}}/>
        <input aria-label="十六进制颜色" value={text} maxLength={7} spellCheck={false} autoComplete="off"
          onChange={e=>{
            const value=e.target.value;setText(value);
            if (validColor(value)) {setPaint(hsv(value));onPreview(value);}
          }}/>
        <button type="button" onClick={apply} aria-label="应用颜色" disabled={!validColor(text)}><Check size={17}/></button>
      </div>
      {!validColor(text) && <small>请输入 # 和六位十六进制色值</small>}
    </div>}
  </div>;
}

const slots = [
  {kind:'hat',label:'帽子',icon:HatGlasses},
  {kind:'glasses',label:'眼镜',icon:Glasses},
  {kind:'face',label:'脸饰',icon:Flower2},
] as const;
type Change = Partial<Pick<Pet,'size'|'color'|'hat'|'glasses'|'face'>>;

export function AppearanceControls({pet,onChange,onPreview,initialGroup}:{
  pet:Pet; onChange:(p:Change)=>void; onPreview:(p:Change|null)=>void; initialGroup:string|null;
}) {
  const [group,setGroup]=useState<AccessoryKind|null>(slots.find(s=>s.kind===initialGroup)?.kind||null);
  const kit=pet.kit||pet.character_id||'duoduo';
  const size=pet.size??100;
  const sliding=useRef(false);
  return <>
    <Palette color={pet.color||characterOf(pet.character_id).color}
      onChange={color=>onChange({color})} onPreview={color=>onPreview(color?{color}:null)}/>
    <div className="shape-tools">
      <label className="scale-control">大小
        <input type="range" aria-label="宠物大小" aria-valuetext={size+'%'} min={MIN_SIZE} max={MAX_SIZE} step={5} value={size}
          onPointerDown={()=>{sliding.current=true;}}
          onChange={e=>{
            const next={size:Number(e.target.value)};
            if(sliding.current)onPreview(next);else onChange(next);
          }}
          onLostPointerCapture={e=>{
            if(sliding.current){sliding.current=false;onChange({size:Number(e.currentTarget.value)});}
          }}
          onPointerUp={e=>{sliding.current=false;onChange({size:Number(e.currentTarget.value)});}}
          onPointerCancel={()=>{sliding.current=false;onPreview(null);}}/>
      </label>
      <button className="reset-size" onClick={()=>onChange({size:100})} title="恢复默认大小" aria-label="恢复默认大小">{size}%</button>
      {slots.map(({kind,label,icon:Icon})=><button key={kind} aria-expanded={group===kind} title={label}
        className="slot" aria-label={'选择'+label} onClick={()=>setGroup(group===kind?null:kind)}>
        {pet[kind]?<AccessoryOnly characterId={kit} kind={kind} value={pet[kind] as string}/>:<Icon size={18}/>}
      </button>)}
    </div>
    {group && <div className="slot-options" role="group" aria-label={slots.find(s=>s.kind===group)?.label}>
      <button aria-label="取下当前配饰" aria-pressed={!pet[group]} onClick={()=>onChange({[group]:null})}><CircleSlash size={18}/></button>
      {ACCESSORIES[group].map(({id})=>{
        const name=accessoryName(kit,group,id);
        return <button key={id} title={name} aria-label={name} aria-pressed={pet[group]===id}
          onPointerEnter={e=>{if(e.pointerType==='mouse' && !e.buttons) onPreview({[group]:id});}}
          onFocus={e=>{if(e.target.matches(':focus-visible')) onPreview({[group]:id});}}
          onPointerLeave={()=>onPreview(null)} onBlur={()=>onPreview(null)}
          onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();onPreview(null);}}}
          onClick={()=>onChange({[group]:pet[group]===id?null:id})}>
          <AccessoryOnly characterId={kit} kind={group} value={id}/>
        </button>;
      })}
    </div>}
  </>;
}
