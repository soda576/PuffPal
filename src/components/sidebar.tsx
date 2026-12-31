'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, SquarePen, Trash2, Plus, Search, Settings, BookHeart, UsersRound, X } from 'lucide-react';
import { AVATAR_DEFAULT } from '@/lib/pet-catalog';
import { PetAvatar, UserAvatar } from '@/components/pet';
import { clockLabel, dayKey, dayLabel } from '@/lib/app-time';
import type { Pet } from '@/lib/db';

export type PetRow = Pet & {
  sessionCount: number;
  lastAt: number | null;
  lastPreview: string;
  sessionId: string | null;
};
export type GroupRow = {id:string; title:string; members:string[]; sharedMemory:boolean; preview:string|null};

export type Session = { id: string; pet_id: string | null; title: string; updated_at: number; count: number };

export async function loadSessions(petId: string) {
  const res = await fetch('/api/sessions?petId=' + encodeURIComponent(petId), {cache:'no-store'});
  if (!res.ok) throw new Error(String(res.status));
  const {sessions} = await res.json();
  return (sessions as Session[]).filter(s=>s.pet_id===petId);
}

export function Sidebar({
  groups=[],onCreateGroup,
  active, pets = [], currentPetId, currentSessionId, onOpenPet, onNewPetSession, onCreatePet, sessions, onRemoveSession, mobileOpen = false, onCloseMobile, onMemory,
}: {
  active: 'chat' | 'calendar' | 'settings';
  groups?:GroupRow[];
  onCreateGroup?:()=>void;
  pets?: PetRow[];
  currentPetId?: string | null;
  currentSessionId?: string | null;
  onOpenPet?: (petId: string, sessionId?: string | null, anchor?:string) => void;
  onNewPetSession?: (petId: string) => void;
  onCreatePet?: () => void;
  sessions?: Session[];
  onRemoveSession?: (id:string, petId:string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onMemory?: () => void;
}) {
  const [avatar,setAvatar] = useState(AVATAR_DEFAULT as string);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string,boolean>>({});
  const [userName, setUserName] = useState('本地用户');

  useEffect(() => {
    let alive = true;
    fetch('/api/settings', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((r) => { if (alive) { setUserName(r.userName || '本地用户'); setAvatar(r.avatar || AVATAR_DEFAULT); } })
      .catch(() => {});
    const onSaved = (e: Event) => {
      const detail = (e as CustomEvent<{ userName?: string;avatar?:string }>).detail;
      if(detail?.avatar) setAvatar(detail.avatar);
      if (detail && typeof detail.userName === 'string' && detail.userName.trim()) setUserName(detail.userName.trim());
    };
    window.addEventListener('xinlin:settings-saved', onSaved);
    return () => { alive = false; window.removeEventListener('xinlin:settings-saved', onSaved); };
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=alertdialog]')) onCloseMobile?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  useEffect(() => {
    if (!currentPetId || !currentSessionId || currentPetId===currentSessionId) return;
    setExpanded(prev=>prev[currentPetId]===false ? {...prev,[currentPetId]:true} : prev);
  }, [currentPetId,currentSessionId]);
  const selected = useRef<HTMLButtonElement>(null);
  const filtered = pets.filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(b.lastAt||0)-(a.lastAt||0));
  const selectedIndex=filtered.findIndex(p=>p.id===currentPetId);
  useEffect(()=>{
    if (searchOpen || !selected.current) return;
    const row=selected.current.closest('.pet-group')?.querySelector('.session-item.on');
    (row || selected.current).scrollIntoView({block:'nearest'});
  },[currentPetId,currentSessionId,mobileOpen,searchOpen,selectedIndex,groups.length]);
  const qs = currentPetId ? `pet=${encodeURIComponent(currentPetId)}${currentSessionId ? `&session=${encodeURIComponent(currentSessionId)}` : ''}` : '';
  const closeSearch=()=>{setSearchOpen(false);setQuery('');};
  const open=(petId:string,sid?:string|null,id?:string)=>{
    if (onOpenPet) onOpenPet(petId,sid,id);
    else location.href='/?'+new URLSearchParams({pet:petId,...(sid && {session:sid}),...(id && {at:id})});
    closeSearch();
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && <button className="nav-scrim" tabIndex={-1} aria-label="关闭导航" onClick={onCloseMobile} />}
      <aside className={'sidebar' + (mobileOpen ? ' mobile-open' : '')}>
        <div className="side-tools">
          {searchOpen ? <label className="side-search">
            <Search size={18}/><input autoFocus value={query} maxLength={80} type="search"
              aria-label="搜索对话或宠物" placeholder="搜索对话或宠物" onChange={e=>setQuery(e.target.value)}
              onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();closeSearch();}}}/>
            <button aria-label="退出搜索" onClick={closeSearch}><X size={16}/></button>
          </label> : <>
            <button className="tool-pill" title="搜索对话或宠物" aria-label="搜索对话" onClick={()=>setSearchOpen(true)}><Search size={19}/></button>
            <a className={'tool-pill'+(active==='calendar'?' on':'')} title="日历" aria-label="日历" href={'/calendar?'+qs}><CalendarDays size={19}/></a>
            <button className="tool-pill" title="新建群聊" aria-label="新建群聊" onClick={()=>{
              onCloseMobile?.();
              if(onCreateGroup) onCreateGroup(); else location.href='/?newGroup=1&'+qs;
            }}><UsersRound size={19}/></button>
            <button className="tool-pill tool-primary" title="新建宠物" aria-label="新建宠物" onClick={()=>{
              onCloseMobile?.();
              if(onCreatePet) onCreatePet(); else location.href='/?newPet=1&'+qs;
            }}><Plus size={20}/></button>
          </>}
          <button className="mobile-close icon-btn" aria-label="关闭导航" onClick={onCloseMobile}><X aria-hidden size={19} /></button>
        </div>
        <div className="pet-list">
          {groups.filter(g=>g.title.toLowerCase().includes(query.trim().toLowerCase())).map(g=>{
            const activeGroup=g.id===currentPetId && active==='chat';
            const members=g.members.map(id=>pets.find(p=>p.id===id)).filter((p):p is PetRow=>!!p);
            return <div className="pet-group" key={g.id}>
              <div className={'pet-item room-item'+(activeGroup?' active':'')}>
                <button ref={g.id===currentPetId?selected:null} className="pet-open" aria-label={'群聊 '+g.title}
                  aria-current={activeGroup?'true':undefined} onClick={()=>open(g.id,g.id)}>
                  <span className="room-faces">{members.length ? members.slice(0,3).map(m=><PetAvatar key={m.id} pet={m} size="sm"/>):<UsersRound size={19}/>}</span>
                  <span className="pet-item-name">{g.title}</span>
                  {members.length<2 ? <small>只读</small> : <UsersRound size={14}/>}
                </button>
              </div>
            </div>;
          })}
          {filtered.length===0 && !query.trim() && <div className="list-empty">还没有宠物</div>}
          {filtered.map(p=>{
            const current=active==='chat' && p.id===currentPetId;
            const rows=current ? sessions?.filter(s=>s.pet_id===p.id) : undefined;
            const hasThreads=!!(rows?.length || p.sessionCount);
            const show=hasThreads && !searchOpen && (expanded[p.id] ?? current);
            return <div key={p.id} className="pet-group">
              <div className={'pet-item'+(current?' active':'')+(show?' expanded':'')}>
                {hasThreads && !searchOpen && <button className="project-fold" aria-expanded={show} aria-label={p.name+'的历史会话'}
                  onClick={()=>setExpanded(prev=>({...prev,[p.id]:!show}))}><ChevronRight size={14}/></button>}
                <button ref={current?selected:null} className="pet-open" aria-label={p.name} title={p.name}
                  aria-current={current && !show?'true':undefined} onClick={()=>{
                    if (current && !searchOpen) {
                      setExpanded(prev=>({...prev,[p.id]:!show}));
                    } else open(p.id,p.sessionId);
                  }}>
                  <PetAvatar pet={p}/><span className="pet-item-name">{p.name}</span>
                </button>
                <button className="write-thread" title={'与'+p.name+'新对话'} aria-label={'与'+p.name+'新对话'}
                  onClick={()=>{
                    if (!onNewPetSession) { location.href='/?newChat=1&pet='+encodeURIComponent(p.id); return; }
                    closeSearch();
                    setExpanded(prev=>({...prev,[p.id]:true}));
                    onNewPetSession(p.id);
                  }}><SquarePen size={16}/></button>
              </div>
              {show && <SessionList pet={p} rows={rows} current={current?currentSessionId:null}
                choose={sid=>open(p.id,sid)} remove={onRemoveSession}/>}
            </div>;
          })}
          {query.trim() && <GlobalMatches term={query.trim()} pets={pets} onHit={open}/>}
        </div>
        <div className="side-bottom">
          {onMemory ? <button className="nav-item" onClick={()=>{onCloseMobile?.();onMemory();}}>
            <BookHeart size={19}/>记忆</button> : <a className="nav-item" href={'/settings?tab=memory&'+qs}><BookHeart size={19}/>记忆</a>}
          <a className={'nav-item'+(active==='settings'?' on':'')} href={'/settings?'+qs}><Settings size={19}/>设置</a>
          <a className="user-card" title="编辑个人资料" href={'/settings?tab=profile&'+qs}>
            <UserAvatar avatar={avatar} pets={pets}/>
            <span className="user-card-name">{userName}</span>
            <ChevronRight aria-hidden className="user-chevron" size={17} />
          </a>
        </div>
      </aside>
    </>
  );
}

function SessionList({pet,rows,current,choose,remove}:{
  pet:PetRow; rows?:Session[]; current?:string|null;
  choose:(id:string|null)=>void; remove?:(id:string,petId:string)=>void;
}) {
  const [history,setHistory]=useState<Session[]>();
  const [all,setAll]=useState(false);
  const [failed,setFailed]=useState(false);
  const active=!!rows;
  useEffect(()=>{
    if (active) return;
    let alive=true;
    setFailed(false);
    loadSessions(pet.id).then(list=>{if(alive)setHistory(list)}).catch(()=>{if(alive)setFailed(true)});
    return ()=>{alive=false};
  },[active,pet.id,pet.sessionCount,pet.lastAt]);

  const list=rows || history || [];
  const selected=list.find(s=>s.id===current);
  const visible=all ? list : list.slice(0,4);
  if (selected && !visible.includes(selected)) {
    if (selected.count) visible[3]=selected;
    else { visible.pop(); visible.unshift(selected); }
  }
  const today=dayKey();
  return <div className="session-list" role="group" aria-label={pet.name+'的对话'}>
    {failed && !active && <button className="show-threads" onClick={()=>choose(pet.sessionId)}>打开对话</button>}
    {visible.map(s=>{
      const name=s.count ? s.title : '新对话';
      const date=dayKey(s.updated_at);
      return <div key={s.id} className={'session-item'+(s.id===current?' on':'')}>
        <button className="thread-open" title={name} aria-current={s.id===current?'page':undefined} onClick={()=>choose(s.id)}>
          <span>{name}</span>
          {!!s.count && <time aria-hidden title={dayLabel(s.updated_at,true)}>{date===today ? clockLabel(s.updated_at) : date.slice(5).replace('-','/')}</time>}
        </button>
        {remove && <button className="thread-delete" aria-label={'删除对话「'+name+'」'} title="删除对话"
          onClick={()=>remove(s.id,pet.id)}><Trash2 size={14}/></button>}
      </div>;
    })}
    {list.length>4 && <button className="show-threads" aria-expanded={all} onClick={()=>setAll(!all)}>
      <ChevronDown size={13}/>{all?'收起':'显示更多'}
    </button>}
  </div>;
}

type Result = {pet_id:string|null; speaker_id:string|null; title:string; id:string; session_id:string; created_at:number; excerpt:string; role:string};
function GlobalMatches({term,pets,onHit}:{term:string;pets:PetRow[];onHit:(pet:string,sid:string,id:string)=>void}) {
  const [hits,setHits]=useState<Result[]>([]);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    const request=new AbortController();
    setHits([]);setStatus('查找中…');
    const timer=setTimeout(async()=>{
      try {
        const res=await fetch('/api/sessions/search',{method:'POST',signal:request.signal,
          headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:'all',query:term})});
        if(!res.ok) throw new Error();
        const data=await res.json();
        if (request.signal.aborted)return;
        setHits(data.matches);
        setStatus(data.more?'最近 30 条消息':data.matches.length?'':'没有相关消息');
      } catch {if(!request.signal.aborted)setStatus('搜索失败，请重试');}
    },180);
    return ()=>{clearTimeout(timer); request.abort();};
  },[term]);
  return <div className="history-results all-matches">
    <small role="status">{status||'聊天记录'}</small>
    {hits.map(m=>{
      const index=m.excerpt.toLowerCase().indexOf(term.toLowerCase());
      const pet=pets.find(p=>p.id===(m.speaker_id||m.pet_id));
      return <button key={m.id} onClick={()=>onHit(m.pet_id||m.session_id,m.session_id,m.id)}>
        <span>{m.pet_id?<PetAvatar pet={pet} size="sm"/>:<UsersRound size={15}/>}{m.pet_id?pet?.name:m.title}<time>{dayLabel(m.created_at,true)}</time></span>
        <p>{m.role==='user'?'我 · ':!m.pet_id?(pet?.name||'已离开')+' · ':''}{index<0 ? m.excerpt : <>{m.excerpt.slice(0,index)}<mark>{m.excerpt.slice(index,index+term.length)}</mark>{m.excerpt.slice(index+term.length)}</>}</p>
      </button>;
    })}
  </div>;
}
