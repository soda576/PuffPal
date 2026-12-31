import type { Expression } from '@/lib/pet-catalog';
import type { RoleId } from '@/lib/roles';

// Normalized time, yaw, pitch, roll (radians), travel x/y (%), vertical stretch.
type Beat=[number,number,number,number,number,number,number];
type Habit={name:string; face:Expression; duration:number; beats:Beat[]};

export const HABITS:Record<RoleId,Habit>={
  duoduo:{name:'俏皮双跳',face:'wink',duration:1460,beats:[
    [.13,0,.12,0,0,2,-.11],[.32,.24,-.22,.14,4,-10,.07],[.51,.13,.15,.03,3,1,-.09],
    [.67,-.12,-.08,-.1,-1,-5,.04],[.82,-.08,.08,-.04,-1,1,-.04]]},
  jiejie:{name:'侧耳轻点头',face:'shy',duration:2240,beats:[
    [.28,.15,-.07,-.18,-2,-1,.01],[.5,.2,.16,-.13,-2,2,-.04],[.68,.16,-.02,-.14,-2,0,0],[.8,.13,.09,-.1,-1,1,-.02]]},
  juanjuan:{name:'蓄力迈小步',face:'focused',duration:1570,beats:[
    [.17,-.25,.12,-.13,-4,2,-.08],[.36,.29,-.16,.1,3,-4,.08],[.5,.33,.09,.15,6,1,-.06],
    [.67,.2,0,-.08,8,-2,.02],[.8,.09,.09,.04,7,1,-.02]]},
  diandian:{name:'害羞地缩一缩',face:'shy',duration:2030,beats:[
    [.25,.22,.12,.11,2,1,-.03],[.53,.13,.23,.14,1,5,-.13],[.68,.06,.16,.08,1,4,-.1],[.85,-.16,-.11,-.07,-1,-1,.03]]},
  taitai:{name:'深呼吸',face:'calm',duration:3180,beats:[
    [.34,.09,-.18,-.04,0,-4,.08],[.49,.1,-.18,-.04,0,-4,.08],[.85,-.04,.13,.06,0,2,-.05]]},
  gege:{name:'左右打量',face:'skeptical',duration:1700,beats:[
    [.19,-.34,-.09,.13,-4,-1,0],[.35,-.34,-.09,.13,-4,-1,0],[.52,.41,.06,-.16,5,1,-.02],
    [.75,.39,-.08,-.2,4,-1,.02]]},
  lulu:{name:'困倦打盹',face:'sleepy',duration:2700,beats:[
    [.29,.08,.19,.08,1,2,-.04],[.59,.11,.29,.2,3,5,-.08],[.71,.1,.28,.21,3,5,-.08],
    [.8,0,-.17,-.06,0,-3,.05],[.9,-.04,.06,0,0,1,-.02]]},
  jingjing:{name:'思考时转向两边',face:'thinking',duration:1980,beats:[
    [.23,.35,-.22,.13,1,-1,0],[.42,.35,-.22,.13,1,-1,0],[.59,-.21,-.08,-.1,-2,0,0],
    [.75,-.21,-.08,-.1,-2,0,0],[.87,0,.17,0,0,1,-.04]]},
  anan:{name:'稳稳地挺身',face:'focused',duration:1930,beats:[
    [.26,0,.14,0,0,2,-.06],[.48,.19,-.16,-.03,0,-3,.08],[.72,.19,-.14,-.03,0,-3,.08],[.89,.04,.04,0,0,1,-.01]]},
  yangyang:{name:'开心摆一圈',face:'excited',duration:1610,beats:[
    [.15,-.11,.12,-.08,-1,2,-.1],[.35,.27,-.13,.23,6,-6,.05],[.52,.1,-.21,.05,1,-9,.06],
    [.68,-.16,-.09,-.21,-5,-4,.03],[.84,-.06,.11,.07,-1,1,-.07]]},
  didi:{name:'好奇地探头',face:'curious',duration:1890,beats:[
    [.23,.3,.09,.13,4,-1,.04],[.39,.45,.16,.2,8,-4,.09],[.56,.43,.14,.19,8,-4,.08],
    [.71,.25,.05,.11,4,-1,.03],[.82,.32,.06,.14,6,-3,.06]]},
  wanwan:{name:'摇到月亮那边',face:'calm',duration:3060,beats:[
    [.24,-.22,-.08,-.24,-6,-2,.02],[.5,.03,-.21,-.02,0,-6,.03],
    [.76,.28,-.08,.19,6,-2,.02]]},
};

const start:Beat=[0,0,0,0,0,0,0],end:Beat=[1,0,0,0,0,0,0];

export function sampleHabit(habit:Habit,t:number) {
  const i=habit.beats.findIndex(b=>b[0]>t);
  const from=i<0?habit.beats.at(-1)!:habit.beats[i-1]||start;
  const to=habit.beats[i]||end;
  const u=(t-from[0])/(to[0]-from[0]);
  const ease=u*u*(3-2*u);
  const at=(k:number)=>from[k]+(to[k]-from[k])*ease;
  return {yaw:at(1),pitch:at(2),roll:at(3),x:at(4),y:at(5),stretch:at(6),face:t>.18 && t<.79 ? habit.face : undefined};
}
