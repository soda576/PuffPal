'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Plus, RefreshCw, Search } from 'lucide-react';
import { scopeLabel, scopes, type MemoryScope } from '@/lib/memory-scope';
import { dayKey } from '@/lib/app-time';
import type { Bond } from '@/lib/bond';
import type { Care } from '@/lib/companionship';
import { replyLabel, type ReplyPlan } from '@/lib/reply-mode';
import { CheckInPicker, PreferenceChoice, UndoMemory } from './memory-events';
import type { Pref } from '@/lib/memory';
import { useConfirm, useToast } from './confirm';

type Editor = { content: string; scope?:MemoryScope; owner?:string; code?: string; sourceMessageId?: string; passages?:string[]; passage?:number };
type Props = {
  petId: string; petName:string; sessionId: string | null; enabled: boolean;
  feed: ReturnType<typeof useMemoryFeed>;
  checkIn?: {code:string; stamp:number};
  recalled: string[]; streaming?: boolean; initialNote: Editor | null;
  onToggle: () => void; onBack?: () => void;
};
type Data = {
  prefs: Pref[]; bond: Bond; care?:Care; enabled: boolean;
  appointments?: import('@/lib/check-ins').Appointment[];
  calendar?: import('@/lib/check-ins').CheckInDraft;
  localSemantic?: boolean;
  index?: {done:number;total:number};
  library?: {enabled:boolean;file?:string;failed:boolean};
  summary?: { text: string; status: string; updated_at: number } | null;
  jobs?: { status: string; attempts: number; updated_at: number }[];
};

export function useMemoryFeed(petId:string|null, sessionId:string|null, enabled:boolean, streaming:boolean, recalled:string[]) {
  const scope = petId + ':' + sessionId;
  const [snapshot, setSnapshot] = useState<{scope:string; data?:Data; error?:string}>();
  const seq = useRef(0);
  const current = useRef(scope);
  current.current = scope;
  const load = useCallback(async () => {
    if (!petId || scope !== current.current) return;
    const id = ++seq.current;
    try {
      const params = new URLSearchParams({petId});
      if (sessionId) params.set('sessionId', sessionId);
      const res = await fetch('/api/memory?' + params, {cache:'no-store'});
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (id === seq.current) setSnapshot({scope,data});
    } catch {
      if (id === seq.current) setSnapshot({scope,error:'读取失败，请刷新记忆。'});
    }
  }, [petId,sessionId,scope]);
  useEffect(() => {
    if (!petId) return;
    void load();
    window.addEventListener('focus',load);
    // Match the server's Beijing day and the start/end of daytime greetings.
    let timer:number;
    const schedule=()=>{
      const local=(Date.now()+8*3600000)%86400000;
      const hours=local/3600000;
      const boundary=hours<8 ? 8 : hours<22 ? 22 : 24;
      timer=window.setTimeout(()=>{void load();schedule();},boundary*3600000-local+50);
    };
    schedule();
    return () => { seq.current++; window.removeEventListener('focus',load); window.clearTimeout(timer); };
  }, [load,petId,streaming,recalled]);
  const active = snapshot?.scope === scope ? snapshot : undefined;
  const data = active?.data;
  const pending = enabled && (data?.jobs?.some(j => j.status === 'running' && Date.now() - j.updated_at < 65000)
    || data?.summary?.status === 'running' && Date.now() - data.summary.updated_at < 65000);
  useEffect(() => {
    if (!pending && !data?.index) return;
    const timer = window.setTimeout(load,1200);
    return () => window.clearTimeout(timer);
  },[data,pending,load]);
  return {data, pending, load, loadError:active?.error};
}


export function MemoryPanel({ feed, petId, petName, sessionId, enabled, recalled, streaming, initialNote, onToggle, onBack, checkIn }: Props) {
  const {data,load,pending,loadError}=feed;
  const [actionError, setError] = useState('');
  const error = actionError || loadError;
  const [editor, setEditor] = useState<Editor | null>(initialNote);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef=useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  useEffect(() => { if (editor) editorRef.current?.scrollIntoView({block:'nearest'}); }, [editor?.code]);
  const confirm = useConfirm();
  const toast = useToast();

  async function toggleLibrary() {
    if (!data?.library || busy) return;
    const next=!data.library.enabled;
    if (!await confirm({title: next?'在本机保存 Markdown？':'停止同步？',
      description:next?'所有启用的记忆（含专属记忆）会以明文写入本机。编辑和删除会同步更新文件。':'将移除应用生成的 Markdown，保留应用里的记忆和你另存的文件。',
      confirmText:next?'开启同步':'停止同步'})) return;
    setBusy(true);
    setError('');
    try {
      const res=await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({memoryLibrary:next})});
      if (!res.ok) throw new Error((await res.json()).error);
      await load();
    } catch(err) { setError(err instanceof Error ? err.message : '同步失败'); }
    finally { setBusy(false); }
  }

  async function readNote(file?:File) {
    if (!file || busy) return;
    setError('');
    if (file.size>32768) { setError('请选择小于 32 KB 的短笔记。'); return; }
    setBusy(true);
    try {
      const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).trim();
      if (!content || content.includes('\x00')) throw new Error();
      const passages=content.replace(/\r\n?/g,'\n').replace(/^#{1,6}[ \t]+.*$/gm,'\n')
        .split(/\n[ \t]*\n+|\n(?=[ \t]*(?:[-+*]|\d+\.)[ \t]+)/)
        .map(s=>s.trim().replace(/^(?:[-+*]|\d+\.)[ \t]+/,'')).filter(Boolean);
      if (!passages.length) throw new Error();
      setEditor({content:passages[0],scope:'private',passages,passage:0});
    } catch { setError('无法读取，请选择 UTF-8 文本笔记。'); }
    finally { if (fileRef.current) fileRef.current.value=''; setBusy(false); }
  }

  async function toggleSemantic() {
    if (busy || data?.localSemantic === undefined) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/settings', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({petId, localSemantic:!data.localSemantic}),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '语义查找未能切换');
    } finally { setBusy(false); }
  }

  async function change(code?: string, patch?: Record<string, unknown>) {
    if (busy) return;
    if (!patch && !(await confirm({
      title: '删除这条记忆？', description: '所有伙伴都会忘记这条记忆。原对话和摘要保留。',
      tone: 'danger', confirmText: '删除记忆',
    }))) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/memory' + (code ? '/' + encodeURIComponent(code) : ''), {
        method: !patch ? 'DELETE' : code ? 'PATCH' : 'POST',
        headers: {'Content-Type':'application/json'},
        body: patch ? JSON.stringify(patch) : undefined,
      });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error(result.error || '记忆未能更新');
      setEditor(null);
      setQuery('');
      if (!patch) toast('已删除这条记忆');
      else if (!code) toast('已经记下了');
      await load();
    } catch (err) {
      setError(err instanceof Error && err.message.includes('记忆') ? err.message : '更新失败，请重试。');
    } finally { setBusy(false); }
  }

  const items = (data?.prefs ?? []).filter(m =>
    [m.content, m.topic, m.evidence, m.source_name].some(text => text?.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const retry = data?.jobs?.some(j => j.status === 'pending' || j.status === 'error');
  const previewKey=JSON.stringify([enabled,checkIn?.code,data?.localSemantic,data?.prefs.map(n=>[n.code,n.updated_at,n.source_name,n.source_paused])]);
  return <section className="panel-view memories" aria-label="记忆管理">
    <div className="panel-view-head">
      {onBack && <button onClick={onBack} aria-label="返回"><ChevronLeft size={18} /></button>}
      <h3>记忆库{data && data.prefs.length ? ' · ' + data.prefs.length : ''}</h3>
      <button disabled={busy} aria-label="刷新记忆" onClick={load}><RefreshCw size={16} /></button>
      <button disabled={!enabled || busy || !!editor} onClick={() => setEditor({content:''})}><Plus size={16} />添加</button>
    </div>
    <div className="memory-control">
      <div className="toggle-row"><span>{petName}参与共享</span>
        <button className={'toggle' + (enabled ? ' on' : '')} role="switch" aria-checked={enabled}
          aria-label={petName+'参与共享记忆'} onClick={onToggle} />
      </div>
      {data?.localSemantic !== undefined && <div className="toggle-row">
        <span title="使用本机 Ollama 的 qwen3-embedding:0.6b">本机语义检索</span>
        <button className={'toggle' + (data.localSemantic ? ' on' : '')} role="switch" aria-label="本机语义检索"
          disabled={busy || (!enabled && !data.localSemantic)} aria-checked={data.localSemantic} onClick={toggleSemantic}/>
      </div>}
      {enabled && data?.index && <div className="mem-note" role="status">
        正在建立本机索引 · {data.index.done} / {data.index.total}
      </div>}
      {data?.library && !onBack && <>
        <div className="toggle-row"><span>本机 Markdown 同步</span>
          <button role="switch" className={'toggle'+(data.library.enabled?' on':'')} aria-label="本机 Markdown 同步"
            disabled={busy} aria-checked={data.library.enabled} onClick={toggleLibrary}/>
        </div>
        {data.library.failed && <div role="alert" className="inline-error">文件可能未更新，请检查记忆库目录的权限。</div>}
        {data.library.file && <button className="library-location" title="复制文件路径" onClick={async()=>{
          try { await navigator.clipboard.writeText(data.library!.file!); toast('路径已复制'); }
          catch { setError('复制失败，请手动选中路径。'); }
        }}>{data.library.file}</button>}
        <input hidden type="file" ref={fileRef} accept=".md,.txt,text/plain,text/markdown" onChange={e=>void readNote(e.target.files?.[0])}/>
        <button className="library-import" disabled={busy||!!editor||!enabled} onClick={()=>fileRef.current?.click()}>从 .md 或 .txt 摘录</button>
      </>}
    </div>
    {data && !editor && !busy && !streaming && <MemoryPreview key={previewKey} petId={petId} sessionId={sessionId} checkIn={checkIn}/>}
    {data?.summary?.text && <details className="memory-summary">
      <summary>本次对话摘要</summary>
      <p>{data.summary.text}</p>
    </details>}
    {pending && <div role="status" className="mem-note">正在整理对话…</div>}
    {enabled && retry && <div className="mem-note">部分记忆未能保存。</div>}
    {error && <div className="inline-error" role="alert">{error}</div>}
    {editor && editor.content.length > 240 && <div role="alert" className="inline-error">原话较长，请精简到 240 字以内。</div>}
    {editor && <form ref={editorRef} className="note-editor" onSubmit={e => {
      e.preventDefault();
      const content = editor.content.trim();
      if (!content || content.length > 240) return;
      const scope=editor.scope || 'shared';
      const original=data?.prefs.find(p=>p.code===editor.code);
      if (original && original.content===content && original.scope===scope) { setEditor(null); return; }
      void change(editor.code, editor.code ? original?.content===content ? {scope} : {content,scope} :
        {intent:'remember', petId, content, scope, sourceMessageId: editor.sourceMessageId});
    }}>
      {editor.passages && editor.passages.length>1 && <label className="memory-scope">摘录段落
        <select aria-label="选择摘录段落" value={editor.passage} disabled={busy}
          onChange={e=>{
            const passage=Number(e.target.value);
            setEditor({...editor,passage,content:editor.passages![passage],scope:'private'});
          }}>
          {editor.passages.map((s,i)=><option key={i} value={i}>{i+1} · {s.slice(0,30)}{s.length>30?'…':''}</option>)}
        </select>
      </label>}
      <label>{editor.code ? '编辑记忆' : '让'+petName+'记住'}
        <textarea autoFocus value={editor.content} maxLength={editor.content.length > 240 ? undefined : 240} disabled={busy}
          onKeyDown={e => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); setEditor(null); } }}
          onChange={e => setEditor({...editor, content:e.target.value})}
          placeholder="例如，我喜欢在晚饭后去散步。" />
      </label>
      <label className="memory-scope">可见范围
        <select value={editor.scope||'shared'} disabled={busy} onChange={e=>setEditor({...editor,scope:e.target.value as MemoryScope})}>
          {scopes.map(s=><option key={s} value={s}>{scopeLabel(s,editor.owner||petName)}</option>)}
        </select>
      </label>
      <div><small>{editor.content.length} / 240</small>
        <button type="button" disabled={busy} onClick={() => setEditor(null)}>取消</button>
        <button type="submit" disabled={busy || !editor.content.trim() || editor.content.length > 240 || (!enabled && !editor.code)}>保存记忆</button>
      </div>
    </form>}
    {data && data.prefs.length > 0 && <label className="memory-search">
      <Search size={15}/><input type="search" value={query} aria-label="搜索记忆" placeholder="搜索记忆或伙伴" onChange={e => setQuery(e.target.value)}/>
    </label>}
    {!data && !error && <div className="mem-empty">读取中…</div>}
    {data && !items.length && !editor && <div className="mem-empty">{query ? '没找到相关记忆。' : '还没有记忆。'}</div>}
    <div className="mem-list">
      {items.map(m => <article key={m.code} className={'mem-item ' + m.status}>
        <div className="mem-meta">
          <span className="mem-source">{m.source_name}</span>
          <span>{m.manual ? '手动' : m.kind === 'event' ? '日程' : m.kind === 'preference' ? '偏好' : '日常'}</span>
          {m.scope!=='shared' && <span className="mem-scope-label">{m.scope==='private'?'专属':'仅私聊'}</span>}
          <time>{dayKey(m.source_at || m.updated_at).slice(5).replace('-','/')}</time>
          {m.status==='paused' ? <span>已暂停</span> : m.source_paused ? <span>未共享</span> :
            enabled && recalled.includes(m.code) ? <b>本轮参考</b> : null}
        </div>
        <div className="mem-text">{m.content}</div>
        {(m.evidence || m.source_msg) && <details><summary>查看原话</summary><p>{m.evidence || m.source_msg}</p>
          {m.source_session_id && m.source_message_id && !editor &&
            <a href={'/?' + new URLSearchParams({pet:m.pet_id!, session:m.source_session_id, at:m.source_message_id})}>回到原句</a>}
        </details>}
        {!m.source_paused && !editor && m.status === 'active' && <>
          {m.pending_content && <PreferenceChoice note={m} reload={load}/>}
          {m.previous && <div className="previous-memory">之前记得　{m.previous}</div>}
          <CheckInPicker note={m} reload={load} />
        </>}
        <div className="mem-ops">
          {!m.source_paused && m.change_id && !editor && <UndoMemory note={m} reload={load}/>}
          <button disabled={!!editor || busy} onClick={() => setEditor({code:m.code, content:m.content,scope:m.scope,owner:m.source_name})}>编辑</button>
          <button disabled={!!editor || busy} onClick={() => change(m.code,{status:m.status === 'active' ? 'paused' : 'active'})}>{m.status === 'active' ? '暂停' : '恢复'}</button>
          <button disabled={!!editor || busy} className="del" onClick={() => change(m.code)}>删除</button>
        </div>
      </article>)}
    </div>
  </section>;
}

type Preview = {
  reply:ReplyPlan;
  fallback:boolean; notes: string[]; sources: string[]; method: string; enabled: boolean; hasSummary: boolean; recent: number;
  quotes: { date: string; text: string }[]; prompt: string;
};

/** Uses the same retrieval as chat without saving a message, charging a turn or generating text. */
export function MemoryPreview({ petId, sessionId, checkIn, label = '回忆预览' }: {
  petId: string; sessionId: string | null; label?: string; checkIn?: Props['checkIn'];
}) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<Preview>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function check() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    setResult(undefined);
    try {
      const response = await fetch('/api/prompt', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({petId, sessionId, question:question.trim(),checkIn}),
      });
      if (!response.ok) throw new Error();
      setResult(await response.json());
    } catch { setFailed(true); }
    finally { setPending(false); }
  }

  return <details className="recall-preview">
    <summary>{label}</summary>
    <form onSubmit={e => { e.preventDefault(); void check(); }}>
      <input aria-label="回忆问题" placeholder="比如，我平时喝什么咖啡？" maxLength={300} value={question}
        disabled={pending} onChange={e => { setQuestion(e.target.value); setResult(undefined); setFailed(false); }}/>
      <button type="submit" disabled={pending}>{pending ? '查找中' : '预览'}</button>
    </form>
    {failed && <p role="alert">没能读取记忆，请稍后重试。</p>}
    {result && <div role="status">
      <strong>{!result.enabled ? '已暂停共享' : !result.notes.length ? '没有相关记忆' :
        '可能用到 ' + result.notes.length + ' 条记忆' + (result.method === 'hybrid' ? ' · 综合匹配' : result.method === 'semantic' ? ' · 按意思找到' : result.method === 'check-in' ? ' · 含本次回访' : '')}</strong>
      {result.reply && replyLabel(result.reply) && <small>接话方式 · {replyLabel(result.reply)}</small>}
      {result.fallback && <small>语义索引正在准备或暂不可用，本次按关键词查找。</small>}
      {result.notes.map((text, i) => <p key={i}><small>{result.sources[i]}</small><br/>{text}</p>)}
      {!!result.quotes.length && <strong>这段对话里更早的原话</strong>}
      {result.quotes.map((q,i) => <p key={i}><small>{q.date}</small><br/>{q.text}</p>)}
      {!!result.recent && <small>还会参考最近 {result.recent} 条消息{result.hasSummary ? '和前情摘要' : ''}。</small>}
      <details><summary>完整提示词</summary><pre>{result.prompt}</pre></details>
    </div>}
  </details>;
}
