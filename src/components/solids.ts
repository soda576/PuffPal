import type { CharacterId, Expression } from '@/lib/pet-catalog';

// Every solid has the same 200-unit camera. Eyes and accessories use local
// coordinates on the front plane, including while the body turns.
type Shape = { outline:string; eyeY:number; eyeX?:number; crown:number; width?:number };
function lobes(count:number, inside:number, round:number) {
  const points = Array.from({length:count*2}, (_,i) => {
    const a = Math.PI * i/count - Math.PI/2;
    const r = i%2 ? inside : 98;
    return [100+Math.cos(a)*r,100+Math.sin(a)*r];
  });
  return points.map(([x,y],i)=>{
    const f = i%2 ? .32 : round;
    const before = points[(i+points.length-1)%points.length];
    const next = points[(i+1)%points.length];
    return (i ? 'L' : 'M') + [x+(before[0]-x)*f,y+(before[1]-y)*f] +
      'Q' + [x,y,x+(next[0]-x)*f,y+(next[1]-y)*f];
  }).join('')+'Z';
}
export const SHAPES: Record<CharacterId, Shape> = {
  duoduo: {
    outline:'M52 165C23 165 8 147 8 124C7 102 23 84 45 82C39 58 58 40 83 46C94 16 143 34 144 70C171 60 190 81 191 115C193 144 174 163 150 164Q97 167 52 165Z',
    eyeY:113, crown:60,
  },
  taitai: {
    outline:'M39 37C52 19 105 11 141 21C176 30 172 70 161 99C153 122 174 138 157 164C143 185 87 193 59 175C35 161 13 74 39 37Z',
    eyeY:98, crown:44,
  },
  juanjuan: {
    outline:'M21 58Q24 29 53 26C91 22 134 22 157 29Q182 36 182 68L178 141Q176 169 145 173C99 177 68 177 47 171Q19 165 18 132Z',
    eyeY:96, crown:49,
  },
  diandian: {
    outline:'M99 15C136 13 177 73 179 111C181 153 157 185 101 185C47 185 15 150 22 104C28 65 64 18 99 15Z',
    eyeY:105, crown:43,
  },
  jingjing: {
    outline:'M92 17Q100 7 109 18L179 91Q189 101 179 111L109 182Q100 193 90 182L21 111Q11 101 21 91Z',
    eyeY:101, crown:36,
  },
  anan: {
    outline:'M91 17Q100 9 110 17C134 37 148 40 172 46Q182 48 181 61L178 108C176 142 151 157 111 182Q100 189 89 182C49 157 24 142 22 108L19 61Q18 48 28 46Q66 38 91 17Z',
    eyeY:98, crown:40,
  },
  jiejie: {
    outline:'M100 48C140 0 194 28 183 85C176 120 138 155 109 178Q100 186 91 178C57 152 17 119 15 80C12 29 61 6 100 48Z',
    eyeY:96, crown:53,
  },
  lulu: {
    outline:'M81 27Q100 -7 119 27L134 58Q137 65 146 66L171 68C197 69 198 91 183 105L157 128Q152 133 154 142L158 168C161 194 139 190 128 183L106 169Q100 165 94 169L69 184C54 193 36 185 41 165L47 139Q49 132 41 126L17 106C0 91 5 69 27 69L57 66Q65 65 69 56Z',
    eyeY:107, crown:37,
  },
  gege: { outline:lobes(7,65,.57), eyeY:100, crown:39 },
  yangyang: { outline:lobes(11,65,.31), eyeY:100, crown:34 },
  didi: {
    outline:'M88 23Q100 5 112 23C137 52 171 81 171 119C171 160 140 186 100 186C60 186 29 160 29 119C29 81 63 52 88 23Z',
    eyeY:114, crown:40,
  },
  wanwan: {
    outline:'M114 17C123 18 125 25 119 31C79 72 125 134 175 113Q193 104 186 126C170 177 119 198 68 177C23 157 2 106 25 61C43 26 79 11 114 17Z',
    eyeX:69, eyeY:112, crown:45, width:.82,
  },
};

// width, height, incline, arch and eyebrow slant of each eye
type Eye = [number,number,number?,number?,number?];
const eyes: Record<Expression,[Eye,Eye]> = {
  neutral: [[18,33,-.07],[18,33,-.07]],
  happy: [[23,9,0,12],[23,9,0,12]],
  angry: [[21,22,0,0,.35],[21,22,0,0,-.35]],
  thinking: [[18,31,-.09,0,-.11],[17,21,.07,0,.11]],
  shook: [[19,40,0,0,-.08],[19,40,0,0,.08]],
  curious: [[15,18,-.05,0,.1],[17,36,.23,0,.48]],
  wink: [[17,32,-.07],[19,10,-.12]],
  sleepy: [[19,10,.12],[19,10,.07]],
  sad: [[17,20,0,0,-.51],[17,20,0,0,.51]],
  worried: [[17,31,.14,0,-.23],[15,22,-.09,0,.32]],
  skeptical: [[19,11,.16,0,.02],[18,22,.1,0,-.11]],
  focused: [[23,13,.13,0,.19],[23,13,-.13,0,-.19]],
  excited: [[21,9,0,15,-.12],[21,9,0,15,.12]],
  calm: [[23,7,0,5],[23,7,0,5]],
  shy: [[14,23,.29],[14,23,-.29]],
  confused: [[17,33,-.22],[19,9,-.14]],
};
type Brush = CanvasRenderingContext2D;
export function paintEyes(ctx:Brush, face:Expression, blink=0, ink='#12121b', fitted=false) {
  ctx.fillStyle=ctx.strokeStyle=ink;
  ctx.lineCap='round';
  eyes[face].forEach(([width,h,angle=0,arch=0,brow],i)=>{
    ctx.save();
    ctx.translate(i?20:-20,0);
    if (fitted) ctx.scale(.82,.69);
    if (brow!==undefined) {
      const tilt = 11*brow;
      ctx.beginPath();
      ctx.moveTo(-11,-h/2-8-tilt);
      ctx.quadraticCurveTo(0,-h/2-11,11,-h/2-8+tilt);
      ctx.lineWidth=4.5;
      ctx.globalAlpha=.86;
      ctx.stroke();
      ctx.globalAlpha=1;
    }
    ctx.rotate(angle);
    const height=h+(5-h)*blink;
    const w=width+(20-width)*blink;
    ctx.beginPath();
    if (arch) {
      const y=arch*(1-blink)*.5;
      ctx.moveTo(-w*.34,y);
      ctx.quadraticCurveTo(0,-3*y,w*.34,y);
      ctx.lineWidth=height;
      ctx.stroke();
    } else {
      ctx.roundRect(-w/2,-height/2,w,height,Math.min(w,height)/2);
      ctx.fill();
    }
    ctx.restore();
  });
}

const paths = new Map<string,Path2D>();
let grain: HTMLCanvasElement | undefined;
function texture(ctx:Brush) {
  if (!grain) {
    grain=document.createElement('canvas');
    grain.width=grain.height=192;
    const brush=grain.getContext('2d')!;
    const pixels=brush.createImageData(192,192);
    let seed=23;
    for(let i=0;i<pixels.data.length;i+=4) {
      seed=Math.imul(1664525,seed)+1013904223|0;
      const value=seed>0?255:0;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
      pixels.data[i+3]=Math.abs(seed>>25)*.36;
    }
    brush.putImageData(pixels,0,0);
  }
  return ctx.createPattern(grain,'repeat');
}

type Frame = {
  id:CharacterId; color:string; yaw:number; pitch:number; tilt:number; textured:boolean;
  expr?:Expression; glasses?:boolean; hat?:boolean; blink?:number; glanceX?:number; glanceY?:number;
};

const channels=(color:string)=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
const luma=([r,g,b]:number[])=>r*.3+g*.59+b*.11;
export function eyeInk(color:string) { return luma(channels(color))<103?'#fffefa':'#12121b'; }

export function paintSolid(ctx:Brush, f:Frame) {
  const shape=SHAPES[f.id];
  let path=paths.get(f.id);
  if (!path) { path=new Path2D(shape.outline); paths.set(f.id,path); }
  const px=ctx.canvas.width/200;
  const rgb=channels(f.color);
  const light=luma(rgb);
  const ink=light<103?'#fffefa':'#12121b';
  const edge=rgb.map(v=>Math.max(0,Math.min(255,(v-light)*1.64 + light*.68))).join(',');
  const cx=Math.cos(f.yaw), sx=Math.sin(f.yaw), cy=Math.cos(f.pitch), sy=Math.sin(f.pitch);
  const sin=Math.sin(f.tilt), cos=Math.cos(f.tilt);
  // Orthographic projection of the front and rear planes of an extruded silhouette.
  const scale = f.hat ? .91 : 1;
  const a=scale*cx*cos, b=scale*cx*sin, c=scale*(sx*sy*cos-cy*sin), d=scale*(sx*sy*sin+cy*cos);
  const dx=(sx*cy*cos+sy*sin)*21, dy=(sx*cy*sin-sy*cos)*21;
  const originX=100-100*(a+c),originY=100-100*(b+d)+(f.hat?6:0);
  ctx.setTransform(px,0,0,px,0,0);
  ctx.clearRect(0,0,200,200);
  // Draw the sides back to front, including the concave corners of the star.
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)*1.55));
  ctx.fillStyle='rgb('+edge+')';
  for(let i=0;i<=steps;i++) {
    const z=2*i/steps-1;
    ctx.setTransform(a*px,b*px,c*px,d*px,(originX+z*dx)*px,(originY+z*dy)*px);
    if (i===steps) ctx.fillStyle=f.color;
    ctx.fill(path);
  }
  if (f.textured) {
    const pattern=texture(ctx);
    if (pattern) { ctx.fillStyle=pattern; ctx.fill(path); }
  }
  if (f.expr) {
    ctx.save();
    ctx.translate((shape.eyeX??100)+(f.glanceX||0),shape.eyeY+(f.glanceY||0));
    const w=shape.width||1;
    ctx.scale(w,w);
    paintEyes(ctx,f.expr,f.blink,ink,f.glasses);
    ctx.restore();
  }
  return [a,b,c,d,originX+dx,originY+dy];
}

