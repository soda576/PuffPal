'use client';

import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { Pet } from '@/lib/db';
import { characterOf, kitFor, normalizeExpression, expressionLabel, AVATAR_DEFAULT, type Expression, type AccessoryKind } from '@/lib/pet-catalog';
import { CharacterAccessory as ArtA } from './accessories-a';
import { CharacterAccessory as ArtB } from './accessories-b';
import { useEffects } from './effects';
import { paintSolid, paintEyes, eyeInk, SHAPES } from './solids';
import { HABITS, sampleHabit } from './idle-motion';
import type { RoleId } from '@/lib/roles';

export { EXPRESSIONS, MOODS, moodLabel, CHARACTERS, VISIBLE_CHARACTERS, characterOf, accessoryName, expressionLabel } from '@/lib/pet-catalog';
export type { Expression } from '@/lib/pet-catalog';

const CHAR_FACE: Record<string, { x: number; y: number; d: number }> = {
  duoduo: { x: 197.5, y: 173.5, d: 67 },
  juanjuan: { x: 183, y: 173, d: 62 },
  diandian: { x: 182.5, y: 158, d: 76 },
  taitai: { x: 218, y: 220, d: 63 },
  gege: { x: 169.5, y: 143.5, d: 77 },
  lulu: { x: 192.5, y: 177, d: 46 },
};

function CharacterAccessory({ characterId, kind, value, expr }: { characterId: string; kind: AccessoryKind; value: string; expr?: string }) {
  const cid = kitFor(characterId);
  if (cid === 'duoduo' || cid === 'juanjuan' || cid === 'diandian') {
    return <ArtA characterId={cid} kind={kind} value={value} expr={expr} />;
  }
  return <ArtB characterId={cid} kind={kind} value={value} expr={expr} />;
}

const ACC_BOX: Record<string, string> = {
  'diandian-face-1': '231 157 77 71',
  'diandian-face-2': '231 163 68 67',
  'diandian-face-3': '232 166 60 60',
  'diandian-face-4': '238 166 60 60',
  'diandian-face-5': '243 170 62 60',
  'diandian-face-6': '241 171 62 60',
  'diandian-glasses-1': '79 105 176 88',
  'diandian-glasses-2': '78 124 178 68',
  'diandian-glasses-3': '51 122 232 72',
  'diandian-glasses-4': '74 117 188 77',
  'diandian-glasses-5': '80 124 174 68',
  'diandian-glasses-6': '78 124 178 68',
  'diandian-hat-1': '84 60 192 74',
  'diandian-hat-2': '130 13 144 119',
  'diandian-hat-3': '80 44 192 78',
  'diandian-hat-4': '119 64 131 74',
  'diandian-hat-5': '84 28 192 94',
  'diandian-hat-6': '82 30 196 90',
  'duoduo-face-1': '256 166 52 66',
  'duoduo-face-2': '252 164 76 68',
  'duoduo-face-3': '248 167 68 60',
  'duoduo-face-4': '242 173 78 60',
  'duoduo-face-5': '102 183 192 32',
  'duoduo-face-6': '244 201 56 23',
  'duoduo-glasses-1': '108 139 179 69',
  'duoduo-glasses-2': '108 142 179 63',
  'duoduo-glasses-3': '107 131 182 79',
  'duoduo-glasses-4': '108 140 179 67',
  'duoduo-glasses-5': '110 145 174 60',
  'duoduo-glasses-6': '86 140 220 68',
  'duoduo-hat-1': '72 52 212 92',
  'duoduo-hat-2': '72 61 212 97',
  'duoduo-hat-3': '76 63 205 94',
  'duoduo-hat-4': '75 77 193 84',
  'duoduo-hat-5': '96 2 176 138',
  'duoduo-hat-6': '86 38 191 94',
  'gege-face-1': '222 172 60 60',
  'gege-face-2': '231 171 62 62',
  'gege-face-3': '227 178 47 46',
  'gege-face-4': '218 174 56 56',
  'gege-face-5': '222 173 69 63',
  'gege-face-6': '221 174 60 64',
  'gege-glasses-1': '54 102 231 83',
  'gege-glasses-2': '68 107 202 73',
  'gege-glasses-3': '71 107 219 66',
  'gege-glasses-4': '68 102 203 78',
  'gege-glasses-5': '69 103 201 81',
  'gege-glasses-6': '50 106 221 76',
  'gege-hat-1': '86 62 227 77',
  'gege-hat-2': '97 35 202 82',
  'gege-hat-3': '76 72 256 60',
  'gege-hat-4': '70 54 252 80',
  'gege-hat-5': '76 41 240 91',
  'gege-hat-6': '104 62 184 78',
  'juanjuan-face-1': '195 163 90 88',
  'juanjuan-face-2': '209 174 62 62',
  'juanjuan-face-3': '203 177 74 60',
  'juanjuan-face-4': '199 179 82 64',
  'juanjuan-face-5': '207 169 74 74',
  'juanjuan-face-6': '216 176 63 76',
  'juanjuan-glasses-1': '93 131 175 81',
  'juanjuan-glasses-2': '84 124 192 91',
  'juanjuan-glasses-3': '93 134 174 60',
  'juanjuan-glasses-4': '87 123 187 90',
  'juanjuan-glasses-5': '92 124 176 88',
  'juanjuan-glasses-6': '93 133 175 77',
  'juanjuan-hat-1': '47 68 270 84',
  'juanjuan-hat-2': '54 55 226 92',
  'juanjuan-hat-3': '54 70 275 86',
  'juanjuan-hat-4': '62 65 232 78',
  'juanjuan-hat-5': '88 60 180 87',
  'juanjuan-hat-6': '84 56 188 86',
  'lulu-face-1': '256 172 55 56',
  'lulu-face-2': '258 172 56 63',
  'lulu-face-3': '263 184 46 56',
  'lulu-face-4': '262 171 62 60',
  'lulu-face-5': '254 180 56 39',
  'lulu-face-6': '259 171 60 60',
  'lulu-glasses-1': '113 138 160 78',
  'lulu-glasses-2': '123 139 139 76',
  'lulu-glasses-3': '120 145 146 67',
  'lulu-glasses-4': '121 137 140 74',
  'lulu-glasses-5': '113 138 160 78',
  'lulu-glasses-6': '124 138 138 76',
  'lulu-hat-1': '88 60 244 118',
  'lulu-hat-2': '64 79 265 60',
  'lulu-hat-3': '252 50 88 84',
  'lulu-hat-4': '70 46 192 82',
  'lulu-hat-5': '84 42 224 82',
  'lulu-hat-6': '254 19 64 87',
  'taitai-face-1': '269 203 62 72',
  'taitai-face-2': '266 193 66 71',
  'taitai-face-3': '252 199 88 82',
  'taitai-face-4': '270 210 57 62',
  'taitai-face-5': '270 214 59 58',
  'taitai-face-6': '266 210 44 64',
  'taitai-glasses-1': '131 184 174 72',
  'taitai-glasses-2': '131 188 174 64',
  'taitai-glasses-3': '132 189 172 62',
  'taitai-glasses-4': '133 186 170 54',
  'taitai-glasses-5': '129 184 180 74',
  'taitai-glasses-6': '133 182 169 76',
  'taitai-hat-1': '80 96 200 97',
  'taitai-hat-2': '137 128 168 64',
  'taitai-hat-3': '168 138 167 60',
  'taitai-hat-4': '139 102 97 82',
  'taitai-hat-5': '195 119 74 80',
  'taitai-hat-6': '156 143 124 60',
};

export function AccessoryOnly({ characterId, kind, value }: { characterId: string; kind: AccessoryKind; value: string }) {
  const cid = kitFor(characterId);
  const f = CHAR_FACE[cid] || CHAR_FACE.duoduo;
  const box = ACC_BOX[`${cid}-${value}`] || (
    kind === 'hat'
      ? '14 10 332 200'
      : kind === 'glasses'
        ? `${f.x - 100} ${f.y - 64} 200 120`
        : `${f.x + 18} ${f.y - 22} 118 118`
  );
  return (
    <svg viewBox={box} preserveAspectRatio="xMidYMid meet" style={{ position: 'relative', width: '100%', height: '100%', display: 'block' }} aria-hidden="true">
      <CharacterAccessory characterId={cid} kind={kind} value={value} />
    </svg>
  );
}
type Appearance = Partial<Pick<Pet,'name'|'character_id'|'color'|'expression'|'hat'|'glasses'|'face'|'kit'>>;
type Motion = {look?: {x:number; y:number}; blink?:boolean; idle?:RoleId; slot?:number; preview?:boolean};

function placement(shape:typeof SHAPES[keyof typeof SHAPES],kit:string,kind:AccessoryKind,value:string) {
  const [x,y,w,h] = ACC_BOX[kit+'-'+value].split(' ').map(Number);
  const mid=shape.eyeX??100;
  const ratio=shape.width || 1;
  if (kind==='glasses') {
    const anchor=CHAR_FACE[kit];
    const angle=({juanjuan:5, gege:2,lulu:-3} as Record<string,number>)[kit]||0;
    const gap=kit==='taitai'?66:anchor.d;
    const scale=40*ratio/gap;
    const center=kit==='diandian'?167:kit==='juanjuan'?180.5:anchor.x;
    return `translate(${mid} ${shape.eyeY}) scale(${scale}) rotate(${angle}) translate(${-center} ${-anchor.y})`;
  }
  if (kind==='hat') {
    const small=w<148;
    const width=small?57:kit==='lulu' && value==='hat-1'?155:119;
    const arch=kit==='lulu' && value==='hat-4' || kit==='juanjuan' && (value==='hat-3'||value==='hat-4');
    const brim=shape.crown+(arch?14:3);
    const scale=Math.min(width/w,(brim+2)/h)*ratio;
    const offset=small ? 12:0;
    return `translate(${mid+offset} ${brim}) scale(${scale}) translate(${-x-w/2} ${-y-h+6})`;
  }
  const blush=kit==='duoduo' && value==='face-5';
  const scale=ratio*(blush?102/w:30/Math.max(w,h));
  return `translate(${mid+(blush?0:31)*ratio} ${shape.eyeY+29*ratio}) scale(${scale}) translate(${-x-w/2} ${-y-h/2})`;
}

export function PetArtwork({pet,expr,className='',style,motion,live=false,silhouette=false,decorative=true}:{
  pet?:Appearance | null; expr?: Expression; className?:string; style?:CSSProperties;
  motion?:Motion; live?:boolean; silhouette?:boolean; decorative?:boolean;
}) {
  const char=characterOf(pet?.character_id);
  const id=char.id;
  const kit=kitFor(pet?.kit||id);
  const expression=normalizeExpression(expr ?? pet?.expression ?? char.expression);
  const color=pet?.color||char.color;
  const canvas=useRef<HTMLCanvasElement>(null);
  const extras=useRef<SVGGElement>(null);
  const effects=useEffects();
  const moving=(live || !!motion) && !effects.reduced && effects.motion;
  const showHat=!!pet?.hat;
  const decorated=!!(pet?.hat || pet?.glasses || pet?.face);
  const gaze=useRef({x:0,y:0,blink:0});
  const hasGlasses=!!pet?.glasses;
  const state=useRef({expression,motion});
  state.current={expression,motion};
  // One animation loop per large preview. List, calendar and miniature icons draw once.
  useLayoutEffect(()=>{
    const el=canvas.current!;
    const ctx=el.getContext('2d');
    if (!ctx) return;
    const edge=Math.ceil(Math.max((live||motion)?192:56,el.clientWidth)*Math.max(2,devicePixelRatio));
    el.width=el.height=Math.min(540,edge);
    let frame=0,last=0;
    const body=el.parentElement!;
    let idle:RoleId|undefined, next=0;
    const rest=()=>{
      if (!body.dataset.habit) return;
      delete body.dataset.habit;
      body.style.removeProperty('translate');
      body.style.removeProperty('scale');
    };
    const visibility=()=>{ idle=undefined; rest(); };
    const target={x:0,y:0};
    const view=gaze.current;
    const move=(event:PointerEvent)=>{
      if (event.pointerType==='touch') return;
      const box=el.getBoundingClientRect();
      target.x=Math.tanh((event.clientX-box.x-box.width/2)/190);
      target.y=Math.tanh((event.clientY-box.y-box.height/2)/190);
    };
    const leave=()=>{target.x=0;target.y=0;};
    const draw=(time:number)=>{
      if (moving) frame=requestAnimationFrame(draw);
      if (last && time-last<26) return;
      last=time;
      const {motion:pose,expression:current}=state.current;
      const slot=pose?.slot||0;
      const t=moving?time/1000+slot*1.43:0;
      const role=moving && !document.hidden ? pose?.idle : undefined;
      if (role!==idle) {
        idle=role;
        next=pose?.preview ? time+140 : time+3400+slot*1650+Math.random()*750;
      }
      const habit=role && HABITS[role];
      const phase=habit ? (time-next)/habit.duration : -1;
      const gesture=habit && phase>=0 && phase<1 ? sampleHabit(habit,phase) : null;
      if (gesture && habit) {
        body.dataset.habit=habit.name;
        body.style.translate=`${gesture.x}% ${gesture.y}%`;
        body.style.scale=`${1-gesture.stretch*.54} ${1+gesture.stretch}`;
      } else {
        rest();
        if (phase>=1) next=pose?.preview ? Infinity : time+6300+Math.random()*5100;
      }
      const glance=pose?.look;
      view.x=moving?view.x*.8+.2*target.x:0;
      view.y=moving?view.y*.8+.2*target.y:0;
      const closing=moving && (pose?.blink ?? (t%5.4)<.145) ? 1:0;
      view.blink=moving?view.blink+(closing-view.blink)*.68:0;
      const x=view.x,y=view.y;
      const turn=moving ? .13*Math.sin(t*.84)+.06*Math.sin(t*1.5):0;
      const transform=paintSolid(ctx,{
        id,color,expr:silhouette?undefined:gesture?.face??current,glasses:hasGlasses,hat:showHat,blink:view.blink,
        yaw:(moving?-.19:-.25)+x*.38+turn+(gesture?.yaw||0),
        pitch:.12-y*.32+(moving ? .13*Math.sin(t*.91+1.2):0)+(gesture?.pitch||0),
        tilt:-.067+x*.045+(moving ? .042*Math.sin(t*1.25):0)+(gesture?.roll||0),
        glanceX:hasGlasses?0:x*4+(glance?.x||0),
        glanceY:hasGlasses?0:y*4+(glance?.y||0),
        textured:effects.grain,
      });
      extras.current?.setAttribute('transform','matrix('+transform.join(' ')+')');
    };
    draw(performance.now());
    if (moving) document.addEventListener('visibilitychange',visibility);
    if (moving && effects.follow) {
      window.addEventListener('pointermove',move,{passive:true});
      document.addEventListener('pointerleave',leave);
    }
    return ()=>{
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',visibility);
      rest();
      window.removeEventListener('pointermove',move);
      document.removeEventListener('pointerleave',leave);
    };
  },[id,color,moving,effects.follow,effects.grain,showHat,hasGlasses,decorated,silhouette,moving?null:expression]);

  return <span className={'pet-art solid-pet '+className} style={style}
      role={decorative?undefined:'img'} aria-label={decorative?undefined:(pet?.name||char.name)+'，'+expressionLabel(expression)}
      data-shape={id} data-color={color} data-expression={expression}>
    <canvas ref={canvas} aria-hidden="true"/>
    {decorated && <svg viewBox="0 0 200 200" aria-hidden="true" className="solid-extras">
      <g ref={extras}>{(['face','glasses','hat'] as const).map(kind=>{
        const value=pet?.[kind];
        if (!value || !ACC_BOX[kit+'-'+value]) return null;
        return <g key={kind+'-'+value} transform={placement(SHAPES[id],kit,kind,value)} data-slot={kind}>
          <g><CharacterAccessory characterId={kit} kind={kind} value={value}/></g>
        </g>;
      })}</g>
    </svg>}
  </span>;
}

export function PetAvatar({pet,expr,size='md',className=''}:{pet?:Appearance|null;expr?:Expression;size?:'sm'|'md'|'lg';className?:string}) {
  return <span className={`avatar ${size} ${className}`}><PetArtwork pet={pet} expr={expr}/></span>;
}

export function CharacterArt({id,expr,live=false}:{id:string;expr?:Expression;live?:boolean}) {
  return <PetArtwork pet={{character_id:id}} expr={expr} live={live}/>;
}

export function UserAvatar({avatar,pets}:{avatar:string;pets:Pet[]}) {
  const pet=pets.find(p=>p.id===avatar);
  const preset=avatar.startsWith('pet-')?AVATAR_DEFAULT:avatar;
  return <span className="profile-avatar">
    {pet ? <PetArtwork pet={pet}/> : <CharacterArt id={preset} expr={preset===AVATAR_DEFAULT?'wink':undefined}/>}
  </span>;
}

export function FaceChip({expression,color,size=34}:{expression:Expression;color:string;size?:number}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const ctx=ref.current!.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,100,100);
    ctx.translate(50,55);
    ctx.rotate(-.083);
    ctx.scale(1.16,1.16);
    paintEyes(ctx,expression,0,eyeInk(color));
  },[expression,color]);
  return <canvas aria-hidden="true" ref={ref} className="face-chip" width={100} height={100}
    style={{width:size,height:size,backgroundColor:'color-mix(in srgb, '+color+', white 17%)'}}/>;
}
const moods:Record<string,[Expression,string]>={
  happy:['happy','#f8c45b'],calm:['calm','#9cdec9'],sad:['sad','#90b7fa'],
  anxious:['worried','#ed9fc4'],angry:['angry','#f58c78'],tired:['sleepy','#baaadd']
};
export function MoodSticker({mood,size=24}:{mood:string;size?:number}) {
  const [expression,color]=moods[mood]||moods.calm;
  return <span className="mood-sticker" style={{width:size,height:size}}>
    <FaceChip expression={expression} color={color} size={size}/>
  </span>;
}
