'use client';

import { Fragment, memo, useState } from 'react';
import { ReplyEvidence } from './reply-evidence';
import { BookmarkPlus, Volume2, BookOpen, CalendarDays, ChevronRight } from 'lucide-react';
import type { Appointment } from '@/lib/check-ins';
import type { Pet } from '@/lib/db';
import type { Pref } from '@/lib/memory';
import { MemoryReceipt } from './memory-events';
import { dayKey, dayLabel } from '@/lib/app-time';
import { responseFor } from '@/lib/reaction';
import { replyPlan } from '@/lib/reply-mode';
import { PetAvatar, type Expression } from './pet';

export type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  speaker_id?:string|null;
  target_id?:string|null;
  created_at?: number;
  tracked?: boolean|number;
  pending?: boolean;
  interrupted?: boolean;
  /** 本地合并保护：服务端列表暂未包含时保留，避免加载竞态把刚完成的消息冲掉 */
  keepIfMissing?: boolean;
};

type Props = {
  messages: Msg[];
  sessionId:string|null;
  pet: Pet | null;
  members?:Pet[];
  expression: Expression;
  highlight: string | null;
  canRemember: boolean;
  appointments?:Appointment[];
  receipts: Map<string, Pref[]>;
  reload: () => Promise<void>;
  onRead?: (pet:Pet,text:string,soft:boolean)=>void;
  onRemember: (message: Msg) => void;
};

// Separate the loaded history from the actor, draft and streamed response.
export const Transcript = memo(function Transcript({ messages, sessionId, pet, members, expression, highlight, canRemember, onRemember, onRead, appointments, receipts, reload }: Props) {
  const [evidence,setEvidence]=useState<string>();
  const planned=new Map(appointments?.map(a=>[a.messageId,a]));
  return <>{messages.map((m, i) => {
    const speaker=members ? members.find(p=>p.id===m.speaker_id) : pet;
    const appointment=canRemember && planned.get(m.id);
    const newDay = i === 0 || dayKey(m.created_at) !== dayKey(messages[i - 1].created_at);
    return (
      <Fragment key={m.id}>
        {newDay && <div className="date-chip">{dayLabel(m.created_at)}</div>}
        <div className={'msg ' + m.role + (highlight === m.id ? ' located' : '')}>
          {m.role === 'user' && canRemember && !m.pending && !m.id.startsWith('tmp-') &&
            <button className="save-quote" title="记住这句话" aria-label="记住这句话" onClick={() => onRemember(m)}>
              <BookmarkPlus size={16} />
            </button>}
          <div className="bubble" style={m.interrupted ? { opacity: 0.86, borderStyle: 'dashed' } : undefined}>{m.target_id && <span className="mention">@{members?.find(p=>p.id===m.target_id)?.name||'已离开'} </span>}{m.content}</div>
          {m.role === 'assistant' && (speaker||members) && <div className="msg-meta">
            {speaker && <PetAvatar pet={speaker} expr={members?undefined:expression} size="sm" />}
            <span>{speaker?.name||'已离开的伙伴'}{m.interrupted ? ' · 回复未完成' : ''}</span>
            {speaker && !!m.tracked && <button className="message-read" aria-label="回复依据" title="回复依据" onClick={()=>setEvidence(m.id)}><BookOpen size={14}/></button>}
            {speaker && onRead && !m.interrupted && <button className="message-read" aria-label={'朗读'+speaker.name+'的回复'}
              title="本机朗读" onClick={()=>{
                const question=messages.slice(0,i).reverse().find(row=>row.role==='user')?.content||'';
                onRead(speaker,m.content,responseFor(question,false,false).subdued || replyPlan(question).mode==='listen');
              }}><Volume2 size={14}/></button>}
          </div>}
        </div>
        {appointment && (appointment.day ?
          <a className="appointment-receipt" href={'/calendar?'+new URLSearchParams({date:appointment.day,pet:pet!.id,session:sessionId!})}>
            <CalendarDays size={14}/> {appointment.name} · {appointment.state==='move'?'已改到':'已约在'} {appointment.day}<ChevronRight size={13}/>
          </a> :
          <span className="appointment-receipt">{appointment.name} · {appointment.state==='open'?'已打开回访':'已取消回访'}</span>)}
        {speaker && m.id===evidence && <ReplyEvidence id={evidence} name={speaker.name} close={()=>setEvidence(undefined)}/>}
        {canRemember && m.role==='user' && receipts.get(m.id)?.map(note=>
          <MemoryReceipt key={note.code+(note.change_id||'')} note={note} pending={m.id===note.pending_message_id} reload={reload} />)}
      </Fragment>
    );
  })}</>;
});
