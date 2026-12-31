'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const switches = [
  ['motion','宠物动效','闲下来时，每位伙伴会做自己的小动作。聊天时会有回应。'],
  ['sound','点击音效','轻点、摸头、双击和点名时响一声。语音输入期间自动静音。'],
  ['readAloud','朗读新回复','点麦克风、按 Esc 或切换对话即可停止。'],
  ['naturalVoice','角色音色','用本机模型合成伙伴的声音。关闭后使用系统朗读。'],
  ['expressiveVoice','自然语气','用本机模型朗读中文短句。首次播放需要几秒。'],
  ['pause','停顿后转写','本机语音输入停顿约 1.5 秒后结束录音，文字由你确认发送。'],
  ['follow','跟随指针','移动鼠标时，宠物会朝你看。'],
  ['orbit','表情环转动','移入或用键盘选择表情时自动停下。'],
  ['grain','颗粒质感','给形状表面加一层细微的纹理。'],
] as const;

type Effect = typeof switches[number][0];
const defaults = {motion:true,sound:true,readAloud:false,naturalVoice:true,expressiveVoice:true,pause:true,follow:true,orbit:true,grain:true};
const storageKey = 'xinlin:appearance';
const Effects = createContext({ ...defaults, reduced:false, change:(_key:Effect)=>{} });
export const useEffects = () => useContext(Effects);

export function EffectsProvider({children}:{children:ReactNode}) {
  const [settings, setSettings]=useState(defaults);
  const [reduced,setReduced]=useState(false);
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    const notify=()=>setReduced(media.matches);
    const read=()=>{
      try {
        const saved=JSON.parse(localStorage.getItem(storageKey) || '{}');
        const next={...defaults};
        for (const [key] of switches) if (typeof saved[key]==='boolean') next[key]=saved[key];
        setSettings(next);
      } catch { /* Keep defaults if storage isn't available. */ }
    };
    read(); notify();
    media.addEventListener('change',notify);
    window.addEventListener('storage',read);
    return ()=>{ media.removeEventListener('change',notify); window.removeEventListener('storage',read); };
  },[]);
  const change=(key:Effect)=>{
    const next={...settings,[key]:!settings[key]};
    setSettings(next);
    try { localStorage.setItem(storageKey,JSON.stringify(next)); } catch { /* Current tab only. */ }
  };
  return <Effects.Provider value={{...settings,reduced,change}}>
    <div className="effects-root" data-still={reduced || !settings.motion} data-orbit={settings.orbit}>{children}</div>
  </Effects.Provider>;
}

export function EffectSwitches({localNarration,expressiveVoice}:{localNarration?:boolean;expressiveVoice?:boolean}) {
  const effects=useEffects();
  return <div className="effect-switches">
    {switches.filter(([key])=>(key!=='naturalVoice' || localNarration) && (key!=='expressiveVoice' || expressiveVoice)).map(([key,name,hint])=><div key={key} className="effect-line">
      <span title={hint}>{name}</span>
      <button className={'toggle'+(effects[key]?' on':'')} role="switch" aria-checked={effects[key]} aria-label={name}
        disabled={((key==='orbit' || key==='follow') && !effects.motion) || (key==='expressiveVoice' && !effects.naturalVoice)}
        onClick={()=>effects.change(key)}/>
    </div>)}
    {effects.reduced && <p className="form-note">已跟随系统的减少动态效果设置，暂停位移动画。</p>}
  </div>;
}
