'use client';

import { useState, useRef, type CSSProperties, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Pet } from '@/lib/db';
import { CHARACTERS, EXPRESSIONS, characterOf, normalizeExpression, type Expression } from '@/lib/pet-catalog';
import { FaceChip, PetArtwork } from './pet';

type Props = { pet:Pet; display:Pet; onPreview:(value:Partial<Pet>|null)=>void; onPick:(e:Expression)=>void; onShape:(id:string)=>void };

export function ExpressionWheel({pet,display,onPick,onShape,onPreview}:Props) {
  const setPreview=(expression:Expression|null)=>onPreview(expression?{expression}:null);
  const selected=normalizeExpression(pet.expression);
  const shape=characterOf(pet.character_id);
  const color=display.color||shape.color;
  const scale=Math.min(1.06,Math.sqrt((display.size||100)/100));
  return <div className="orbit-studio" onKeyDown={e=>{
    if(e.key==='Escape' && display!==pet) {
      e.preventDefault(); e.stopPropagation(); onPreview(null);
    }
  }}>
    <div className="expression-orbit">
      <div className="orbit-center" style={{scale}}>
        <PetArtwork pet={display} expr={normalizeExpression(display.expression)} live decorative={false}/>
      </div>
      <div className="orbit-ring" role="group" aria-label="表情选择">
        {EXPRESSIONS.map(({key,label},i)=><div className="orbit-position" key={key}
          style={{'--angle':(i*22.5)+'deg'} as CSSProperties}>
          <div className="orbit-upright">
            <button type="button" className="orbit-face" aria-label={label} title={label} aria-pressed={key===selected}
              onPointerEnter={e=>{if(e.pointerType==='mouse')setPreview(key);}}
              onPointerLeave={()=>setPreview(null)}
              onFocus={()=>setPreview(key)} onBlur={()=>setPreview(null)}
              onKeyDown={e=>{
                const step=['ArrowRight','ArrowDown'].includes(e.key)?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:0;
                if (!step) return;
                e.preventDefault();
                e.currentTarget.closest('.orbit-ring')?.querySelectorAll('button')[(i+step+EXPRESSIONS.length)%EXPRESSIONS.length]?.focus();
              }}
              onClick={()=>{setPreview(null);onPick(key);}}>
              <FaceChip expression={key} color={color}/>
            </button>
          </div>
        </div>)}
      </div>
    </div>
    <ShapeArc id={shape.id} color={color} onShape={id=>{onPreview(null);onShape(id);}}
      preview={id=>onPreview(id?{character_id:id,color,kit:pet.kit||pet.character_id}:null)}/>
  </div>;
}

function ShapeArc({id,color,onShape,preview}:{id:string;color:string;onShape:Props['onShape'];preview:(id?:string)=>void}) {
  const start=useRef<number|null>(null);
  const dragged=useRef(false);
  const [offset,setOffset]=useState(0);
  const wheel=useRef(0);
  const current=CHARACTERS.findIndex(c=>c.id===id);
  const n=CHARACTERS.length;
  const move=(step:number)=>onShape(CHARACTERS[(current+step+n)%n].id);
  const drag=(e:PointerEvent)=>{
    if (start.current==null) return;
    const dx=e.clientX-start.current;
    if (Math.abs(dx)>7 && !dragged.current) { dragged.current=true; preview(); }
    setOffset(Math.max(-2.5,Math.min(2.5,dx/70)));
  };
  const reset=()=>{ start.current=null; setOffset(0); };
  return <div className="arc-wrap">
    <div className={'shape-arc'+(offset?' dragging':'')} role="listbox" tabIndex={0}
      aria-label="选择形状" aria-activedescendant={'shape-'+id}
      onKeyDown={e=>{
        if (e.key==='ArrowLeft'||e.key==='ArrowRight') { e.preventDefault();move(e.key==='ArrowRight'?1:-1); }
        if (e.key==='Home'||e.key==='End') { e.preventDefault();onShape(CHARACTERS[e.key==='Home'?0:n-1].id); }
      }}
      onWheel={e=>{
        if(Math.abs(e.deltaX)>Math.max(Math.abs(e.deltaY),3) && performance.now()-wheel.current>260) {
          wheel.current=performance.now();move(Math.sign(e.deltaX));
        }
      }}
      onPointerDown={e=>{
        if (!e.isPrimary || e.button!==0) return;
        start.current=e.clientX; dragged.current=false;
        (e.target as Element).setPointerCapture(e.pointerId);
      }}
      onPointerMove={drag}
      onPointerUp={()=>{
        if(start.current!=null && dragged.current && Math.abs(offset)>.32) move(-Math.sign(offset)*Math.max(1,Math.round(Math.abs(offset))));
        reset();
      }}
      onPointerCancel={reset}>
      {CHARACTERS.map((shape,i)=>{
        const step=(i-current+n+n/2)%n-n/2;
        if (Math.abs(step)>4) return null;
        const angle=(step+offset)*Math.PI/9;
        return <button type="button" role="option" key={shape.id} id={'shape-'+shape.id} tabIndex={-1}
          title={shape.title} aria-label={shape.title} aria-selected={step===0}
          style={{left:(50+Math.sin(angle)*62.5)+'%',bottom:((1-Math.cos(angle))*205)+'px'}}
          onPointerEnter={e=>{if(e.pointerType==='mouse' && !e.buttons && step!==0) preview(shape.id);}}
          onPointerLeave={()=>preview()}
          onClick={e=>{if (!dragged.current || e.detail===0) onShape(shape.id);}}>
          <PetArtwork pet={{character_id:shape.id,color}} silhouette/>
        </button>;
      })}
    </div>
    <button className="arc-prev" aria-label="上一个形状" onClick={()=>move(-1)}><ChevronLeft size={16}/></button>
    <button className="arc-next" aria-label="下一个形状" onClick={()=>move(1)}><ChevronRight size={16}/></button>
  </div>;
}
