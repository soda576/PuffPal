import { dayKey } from '@/lib/app-time';
import { ChevronRight, UsersRound } from 'lucide-react';
import type { Review } from '@/lib/diary';
import type { PetRow } from './sidebar';
import { MoodSticker, PetArtwork, PetAvatar, characterOf, moodLabel } from './pet';

export function MonthReview({review,pets,counts,pickDay,backHref}:{
  review:Review; pets:PetRow[]; counts:number[]; pickDay:(day:number)=>void; backHref:string;
}) {
  const {sent,replies,groupTurns,partners}=review;
  const moods=Object.entries(review.moods).sort((a,b)=>b[1]-a[1]);
  const days=counts.filter(Boolean).length;
  const peak=Math.max(...counts);
  const threads=new Map<string,Review['changes']>();
  for (const change of review.changes) {
    if (!threads.has(change.code)) threads.set(change.code,[]);
    threads.get(change.code)!.push(change);
  }
  const byId=new Map(pets.map(p=>[p.id,p]));
  if (!days && !moods.length && !review.changes.length) return <div className="day-empty quiet-day">
    <PetArtwork pet={pets[0]} expr="calm" live/>
    <p>这个月还没有聊天或心情记录。</p>
    <a href={backHref}>回去聊聊 <ChevronRight size={14}/></a>
  </div>;
  return <div className="month-review">
    <section className="month-story">
      <div className="month-lead">
        <div>
          <h2>这个月，聊了 <b>{days}</b> 天</h2>
          <p>你发了 {sent} 条消息{groupTurns>0 && `，其中 ${groupTurns} 条在群里`}。<br/>伙伴们回了 {replies} 句。</p>
        </div>
        <div className="month-portraits">{partners.slice(0,3).map(p=>
          <PetArtwork key={p.id} pet={byId.get(p.id)} />)}</div>
      </div>
      {peak>0 && <>
        <div className="month-label">每天的消息数</div>
        <div className="month-chart">
          {counts.map((n,i)=>{
            const title=`${i+1} 日，${n} 条消息`;
            return <button key={i} aria-label={title} title={title} disabled={!n} onClick={()=>pickDay(i+1)}>
              <i style={{height:n?Math.max(7,n/peak*58):4}}/>
              <span>{!i||i===counts.length-1||((i+1)%5===0 && i<counts.length-4)?i+1:''}</span>
            </button>;
          })}
        </div>
      </>}
    </section>
    {review.changes.length>0 && <section className="month-changes">
      <h3 className="month-label">约好再聊 <span>{review.changes.length} 次变动</span></h3>
      {[...threads].map(([code,events])=><article key={code}>
        <strong>{byId.get(events[0].petId)?.name} · {events[0].content}</strong>
        {events.map(e=><div key={e.id}>
          <time>{dayKey(e.at).slice(5)}</time>
          <small>{e.operation==='create'?'约在 '+e.day:e.operation==='move'?e.before+' → '+e.day:
            e.operation==='open'?(e.source?'继续聊了这件事':'打开了这次回访'):'取消了 '+e.before+' 的回访'}</small>
          {e.sessionId && e.source && <a href={'/?'+new URLSearchParams({pet:e.sourcePetId||e.petId,session:e.sessionId,at:e.source})}>原话 <ChevronRight size={13}/></a>}
        </div>)}
      </article>)}
    </section>}
    <section>
      <h3 className="month-label">标记过的心情 <span>共 {moods.reduce((sum,[,n])=>sum+n,0)} 次</span></h3>
      <div className="month-moods">
        {moods.map(([m,n])=><span key={m}><MoodSticker mood={m} size={28}/>{moodLabel(m)}<b>{n}</b></span>)}
        {!moods.length && <span>这个月没有标记心情。</span>}
      </div>
    </section>
    {partners.length>0 && <section>
      <h3 className="month-label">陪你聊天的伙伴 <span>{partners.length} 位</span></h3>
      <div className="month-partners">{partners.map(p=>{
        const pet=byId.get(p.id);
        return <div key={p.id}>
          <PetAvatar pet={pet}/>
          <b title={p.name}>{p.name}</b>
          <span className="month-track"><i style={{width:(100*p.turns/partners[0].turns)+'%',backgroundColor:pet?.color||characterOf(pet?.character_id).color}}/></span>
          <span>{p.days} 天</span><span>{p.turns} 条回复</span>
        </div>;
      })}</div>
    </section>}
  </div>;
}

export function MonthQuotes({quotes,pets}:{quotes:Review['quotes'];pets:PetRow[]}) {
  return <>
    <h2>那时你说 <span>每天摘录一句</span></h2>
    {!quotes.length && <p className="day-empty">还没有可以回看的消息。</p>}
    {quotes.map(q=><a className="month-quote" key={q.id} href={'/?'+new URLSearchParams({
      pet:q.petId||q.sessionId,session:q.sessionId,at:q.id,
    })}>
      <span>
        {q.group?<UsersRound size={17}/>:<PetAvatar pet={pets.find(p=>p.id===q.petId)} size="sm"/>}
        <b>{q.name}</b><time dateTime={q.day}>{Number(q.day.slice(5,7))} 月 {Number(q.day.slice(8))} 日</time><ChevronRight size={14}/>
      </span>
      <p>{q.text}</p>
    </a>)}
  </>;
}
