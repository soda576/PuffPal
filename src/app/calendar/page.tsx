'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, type GroupRow, type PetRow } from '@/components/sidebar';
import { CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, ArrowLeft, UsersRound } from 'lucide-react';
import { dayKey as appDay, clockLabel } from '@/lib/app-time';
import { PetAvatar, PetArtwork, MoodSticker, moodLabel } from '@/components/pet';
import { CheckInPicker } from '@/components/memory-events';
import { MonthQuotes, MonthReview } from '@/components/month-review';
import type { CheckIn, Review } from '@/lib/diary';

type DayCell = { day: string; mood?: string; count: number; pets: { id: string; name: string }[]; checkIns?:CheckIn[] };
type DayItem = {
  sessionId: string;
  anchorId: string;
  petId: string | null;
  petName: string;
  speakers?:string[];
  title: string;
  msgCount: number;
  excerpt?: boolean;
  lastAt: number;
  summary: string;
};
type DayDetail = {
  day: string;
  summary: string;
  pending?: boolean;
  items: DayItem[];
  moods: { petId: string | null; petName: string; mood: string; at: number }[];
};

const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDay(k: string) {
  const [y, m, d] = k.split('-').map(Number);
  return { y, m, d, date: new Date(y, m - 1, d) };
}

export default function CalendarPage() {
  const [pets, setPets] = useState<PetRow[]>([]);
  const [groups,setGroups]=useState<GroupRow[]>([]);
  const [review,setReview]=useState<Review|null>(null);
  const [reviewing,setReviewing]=useState<boolean|null>(null);
  const [cur, setCur] = useState(() => parseDay(appDay()).date);
  const [days, setDays] = useState<DayCell[]>([]);
  const [selected, setSelected] = useState(() => appDay());
  const [detail, setDetail] = useState<DayDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [monthError, setMonthError] = useState('');
  const [dayError, setDayError] = useState('');
  const dayRequest = useRef<AbortController>();
  const focusDate = useRef(false);
  const monthReqRef = useRef(0);
  // 静态预渲染阶段没有 location；挂载后再读取来源宠物/会话，避免水合不一致把返回链接固定成 '/'
  const [source, setSource] = useState<{ pet: string | null; session: string | null }>({ pet: null, session: null });
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setSource({ pet: p.get('pet'), session: p.get('session') });
    setReviewing(p.get('view')==='review');
    const month=p.get('month');
    const date=p.get('date');
    if (date && /^[1-9]\d{3}-\d\d-\d\d$/.test(date) && dayKey(parseDay(date).date)===date) {
      setSelected(date);
      setCur(parseDay(date).date);
      return;
    }
    if (month && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) && !appDay().startsWith(month)) {
      setSelected(month+'-01');
      setCur(parseDay(month+'-01').date);
    }
  }, []);
  const sourcePet = source.pet;
  const sourceSession = source.session;

  useEffect(() => {
    fetch('/api/pets').then((x) => (x.ok ? x.json() : Promise.reject(new Error(String(x.status))))).then((r) => {
      setPets(r.pets || []);
      setGroups(r.groups || []);
    }).catch(() => {});
  }, []);

  const loadMonth = useCallback(async (d: Date) => {
    const id = ++monthReqRef.current;
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setMonthError('');
    setReview(null);
    setDays([]);
    try {
      const res = await fetch(`/api/diary?month=${month}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const r = await res.json();
      if (id !== monthReqRef.current) return; // 跨月快速点击只采用最后一次
      setReview(r.review);
      setDays(Array.isArray(r.days) ? r.days : []);
    } catch {
      if (id !== monthReqRef.current) return;
      setDays([]);
      setMonthError('这个月的记录暂时没能读取，请稍后再试。');
    }
  }, []);

  const loadDay = useCallback(async (day: string) => {
    dayRequest.current?.abort();
    const controller = new AbortController();
    dayRequest.current = controller;
    setLoading(true);
    setDetail(null);
    setDayError('');
    const read = async (preview: boolean): Promise<DayDetail> => {
      const res = await fetch('/api/diary?date=' + day + (preview ? '&preview=1' : ''), {
        cache:'no-store', signal:controller.signal,
      });
      if (!res.ok) throw new Error();
      const r = await res.json();
      if (!Array.isArray(r?.items) || r.day !== day) throw new Error();
      return r;
    };
    try {
      // Show saved entries immediately. Only missing summaries need a second request.
      const first = await read(true);
      if (controller.signal.aborted) return;
      setDetail(first);
      setLoading(false);
      if (first.pending) {
        try {
          const full = await read(false);
          if (!controller.signal.aborted) setDetail(full);
        } catch {
          if (!controller.signal.aborted) setDetail({...first, pending:false});
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setDayError('这一天的记录暂时没能读取。');
        setLoading(false);
      }
    }
  }, []);

  const ready=reviewing!==null;
  useEffect(() => { if (ready) void loadMonth(cur); }, [ready,cur,loadMonth]);
  useEffect(()=>{
    if (reviewing===null) return;
    const url=new URL(location.href);
    if (reviewing) url.searchParams.set('view','review');
    else url.searchParams.delete('view');
    url.searchParams.set('month',dayKey(cur).slice(0,7));
    url.searchParams.set('date',selected);
    history.replaceState(history.state,'',url);
  },[reviewing,cur,selected]);
  useEffect(() => {
    if (reviewing!==false) return;
    void loadDay(selected);
    const cell = document.getElementById('day-' + selected);
    cell?.scrollIntoView({block:'nearest'});
    if (focusDate.current) {
      cell?.focus({preventScroll:true});
      focusDate.current = false;
    }
    return () => dayRequest.current?.abort();
  }, [selected, loadDay, reviewing]);

  const selectDay = (d: Date, focus = false) => {
    focusDate.current = focus;
    if (cur.getMonth() !== d.getMonth() || cur.getFullYear() !== d.getFullYear()) {
      setCur(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    setSelected(dayKey(d));
  };
  const changeMonth = (delta: number) => {
    const last = new Date(cur.getFullYear(), cur.getMonth() + delta + 1, 0);
    selectDay(new Date(last.getFullYear(), last.getMonth(), Math.min(parseDay(selected).d,last.getDate())));
  };

  const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array(startPad).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(cur.getFullYear(), cur.getMonth(), i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const dayMap = new Map(days.map((d) => [d.day, d]));
  const todayK = appDay();
  const sel = parseDay(selected);
  const weekDay = WEEK[(sel.date.getDay() + 6) % 7];

  const petOf = (id: string | null) => pets.find((p) => p.id === id) || null;
  const chatHref = (petId: string | null, sessionId?: string) =>
    `/?pet=${encodeURIComponent(petId || sessionId || '')}${sessionId ? `&session=${encodeURIComponent(sessionId)}` : ''}`;
  const backHref = sourcePet ? `/?pet=${encodeURIComponent(sourcePet)}${sourceSession ? `&session=${encodeURIComponent(sourceSession)}` : ''}` : '/';
  const checkIns = dayMap.get(selected)?.checkIns || [];
  const hasContent = Boolean(checkIns.length || detail && (detail.items.length || detail.moods.length));
  const recorded = days.filter(d => d.count > 0).length;
  const entries = detail?.items ?? [];
  const total = entries.reduce((n,it) => n + it.msgCount, 0);
  const statsOnly = entries.length > 1 && entries.some(it => it.excerpt);

  return (
    <div className={'layout diary-page'+(reviewing?' reviewing':'')}>
      <Sidebar active="calendar" pets={pets} groups={groups} currentPetId={sourcePet} currentSessionId={sourceSession} />

      <main className="main-col">
        <div className="cal-card">
          <header className="page-head">
            <div className="diary-views" role="group" aria-label="日历视图">
              <button aria-pressed={!reviewing} onClick={()=>setReviewing(false)}><CalendarDays size={16}/>日历</button>
              <button aria-pressed={!!reviewing} onClick={()=>setReviewing(true)}><ChartNoAxesColumn size={16}/>月度回顾</button>
            </div>
            <a className="page-back" href={backHref}><ArrowLeft size={15}/>返回聊天</a>
          </header>
          <div className="cal-nav">
            <button className="cal-arrow" aria-label="上个月" onClick={() => changeMonth(-1)}><ChevronLeft size={18}/></button>
            <b>{cur.getFullYear()} 年 {cur.getMonth() + 1} 月</b>
            <button className="cal-arrow" aria-label="下个月" onClick={() => changeMonth(1)}><ChevronRight size={18}/></button>
            <button className="cal-today" onClick={() => selectDay(parseDay(todayK).date)}>{reviewing?'本月':'今天'}</button>
            {!reviewing && <span className="cal-count">聊了 {recorded} 天</span>}
          </div>

          {monthError && <div className="inline-error" role="alert">{monthError}
            <button className="cal-today" onClick={()=>loadMonth(cur)}>重试</button></div>}
          {reviewing ? review ?
            <MonthReview review={review} pets={pets} backHref={backHref}
              counts={cells.flatMap(d=>d?[dayMap.get(dayKey(d))?.count||0]:[])}
              pickDay={day=>{
                selectDay(new Date(cur.getFullYear(),cur.getMonth(),day),true);
                setReviewing(false);
              }}/>
            : !monthError && <div className="day-empty">正在读取…</div>
          : <div className="cal-grid">
            <div className="cal-week">
              {WEEK.map((w) => <span key={w}>{w}</span>)}
            </div>
            <div className="cal-body" role="grid" aria-label="对话日历">
              {cells.map((d, i) => {
                if (!d) return <div key={i} className="cal-cell dim" aria-hidden="true" />;
                const k = dayKey(d);
                const info = dayMap.get(k);
                const datePets = info?.pets || [];
                const isSelected = k === selected;
                return (
                  <div
                    key={k} id={'day-' + k}
                    role="gridcell"
                    aria-selected={isSelected}
                    aria-label={`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日，${datePets.length ? `${datePets.map((p) => p.name).join('、')}聊过` : info?.count?'群聊':'没有聊天'}${info?.mood ? '，心情' + moodLabel(info.mood) : ''}${info?.checkIns ? '，约好再聊 '+info.checkIns.length+' 件事' : ''}`}
                    aria-current={k === todayK ? 'date' : undefined}
                    tabIndex={isSelected ? 0 : -1}
                    className={'cal-cell' + (k === todayK ? ' today' : '') + (isSelected ? ' selected' : '')}
                    onClick={() => setSelected(k)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(k); }
                      const step = ({ ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7 } as Record<string, number>)[e.key];
                      if (step) {
                        e.preventDefault();
                        selectDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + step), true);
                      }
                    }}
                  >
                    <span className="cal-day-num">{d.getDate()}{info?.checkIns && <i className="check-dot" title="约好再聊"/>}</span>
                    {info?.mood && <span className="cal-mood" title={moodLabel(info.mood)}><MoodSticker mood={info.mood} size={23}/></span>}
                    <span className="cal-pets">
                      {!!info?.count && !datePets.length && <UsersRound size={16}/>}
                      {datePets.slice(0, 2).map((p) => (
                        <span key={p.id} title={p.name}>
                          <PetAvatar pet={petOf(p.id) || ({ name: p.name } as PetRow)} size="sm" />
                        </span>
                      ))}
                      {datePets.length > 2 && <span className="cal-more">+{datePets.length - 2}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>}
        </div>
      </main>

      {reviewing ? <aside className="day-panel month-quotes" aria-live="polite">
        {review && <MonthQuotes quotes={review.quotes} pets={pets}/>}
      </aside> : <aside className="day-panel" aria-live="polite">
        <h2>{sel.m} 月 {sel.d} 日 <span>星期{weekDay}</span></h2>
        {checkIns.length > 0 && <section className="day-checks">
          <div className="day-sec-title">约好再聊</div>
          {checkIns.map(note=><article key={note.code}>
            <a href={chatHref(note.pet_id)}>
              <PetAvatar pet={petOf(note.pet_id)} size="sm" />
              <strong>{petOf(note.pet_id)?.name}</strong><span>去聊天</span><ChevronRight size={14}/>
            </a>
            <p>{note.content}</p>
            <CheckInPicker note={note} reload={()=>loadMonth(cur)}/>
          </article>)}
        </section>}
        {loading && <div className="day-empty">正在读取…</div>}
        {dayError && <div className="day-empty" role="alert">{dayError}
          <button className="cal-today" onClick={() => loadDay(selected)}>重试</button>
        </div>}
        {!loading && !dayError && !hasContent && <div className="day-empty quiet-day">
          <PetArtwork pet={petOf(sourcePet)} expr="calm" live />
          <p>{selected > todayK ? '这一天还没到。' : '这一天没有留下记录。'}</p>
          <a href={backHref}>回去聊聊 <ChevronRight size={14}/></a>
        </div>}
        {detail && detail.day === selected && !dayError && <section className="day-content" key={selected}>
          {entries.length > 0 && !statsOnly && <>
            <div className="day-sec-title">{entries.length === 1 && entries[0].excerpt ? '聊天摘录' : '这一天'}{detail.pending && ' · 正在整理'}</div>
            <div className="summary-card"><p>{detail.summary}</p></div>
          </>}
          {detail.moods.length > 0 && <>
            <div className="day-sec-title">我的心情</div>
            <div className="day-moods">
              {detail.moods.map((m,i) => <span key={i} className="day-mood" title={m.petName}>
                <MoodSticker mood={m.mood} size={24}/>{moodLabel(m.mood)}<time>{clockLabel(m.at)}</time>
              </span>)}
            </div>
          </>}
          {entries.length > 0 && <>
            <div className="day-sec-title">聊过的伙伴 · {entries.length} 段对话 · {total} 句{statsOnly && detail.pending && ' · 正在整理'}</div>
            {entries.map(it => <a key={it.sessionId} className="day-pet" href={chatHref(it.petId,it.sessionId) + '&at=' + encodeURIComponent(it.anchorId)}>
              {it.petId?<PetAvatar pet={petOf(it.petId)} />:<UsersRound size={22}/>}
              <div className="day-pet-main">
                <div className="day-pet-name">{it.petName}<time>{clockLabel(it.lastAt)}</time></div>
                <div className="day-pet-sub">{entries.length>1 ? it.summary : it.petId ? it.title :
                  it.speakers?.length ? it.speakers.join('、')+' 回应过你' : '群聊 · '+it.msgCount+' 句'}</div>
              </div>
              <ChevronRight size={16} />
            </a>)}
          </>}
        </section>}
      </aside>}
    </div>
  );
}
