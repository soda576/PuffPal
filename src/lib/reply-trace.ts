import { getDb } from './db';
import type { StreamMeta } from './llm';
import { visiblePrefs, type Pref } from './memory';

// Record identifiers and timings only. The viewer resolves the current, permitted version of each note.
export function startTrace(runId:string, petId:string, reason:string) {
  const db=getDb();
  const start=performance.now();
  const ms=()=>Math.round(performance.now()-start);
  let method='none',fallback=false,candidates=0;
  let evidence:{code:string;version:number}[]=[];
  let first:number|undefined,retrieval:number|undefined,finished=false;
  return {
    matched(mode:string,count:number,prefs:Pref[],degraded=false,style='') {
      if (style) reason+=' · '+style;
      retrieval=ms(); method=mode; candidates=count; fallback=degraded;
      evidence=prefs.map(p=>({code:p.code,version:p.updated_at}));
    },
    first(){ first??=ms(); },
    end(outcome:string,messageId?:string,tokens?:StreamMeta['tokens']) {
      if (finished) return;
      finished=true;
      db.prepare(`INSERT INTO reply_traces(run_id,pet_id,message_id,outcome,reason,method,candidates,evidence,
        fallback,retrieval_ms,first_ms,total_ms,input_tokens,output_tokens)
        SELECT id,?,?,?,?,?,?,?,?,?,?,?,?,? FROM chat_runs WHERE id=?`)
        .run(petId,messageId||null,outcome,reason,method,candidates,JSON.stringify(evidence),Number(fallback),
          retrieval??null,first??null,ms(),tokens?.input??null,tokens?.output??null,runId);
    },
  };
}

export function evidenceFor(id:string) {
  const row=getDb().prepare(`SELECT t.*,s.group_ids,s.group_memory,
    (SELECT COUNT(*)-1 FROM chat_runs other WHERE other.user_message_id=r.user_message_id AND other.rowid<=r.rowid) AS retries
    FROM reply_traces t JOIN chat_runs r ON t.run_id=r.id JOIN sessions s ON r.session_id=s.id
    JOIN messages m ON m.id=t.message_id AND m.session_id=s.id AND m.role='assistant'
    WHERE t.message_id=?`).get(id) as {
      run_id:string;pet_id:string;group_ids:string|null;group_memory:number;method:string;reason:string;retries:number;
      evidence:string;retrieval_ms:number;first_ms:number;total_ms:number;fallback:number;input_tokens:number|null;output_tokens:number|null
    }|undefined;
  if(!row) return;
  const allowed=row.group_ids && !row.group_memory ? [] : visiblePrefs(row.pet_id,!!row.group_ids);
  const saved:{code:string;version:number}[]=JSON.parse(row.evidence);
  const notes=saved.flatMap(ref=>{
    const note=allowed.find(n=>n.code===ref.code && n.updated_at===ref.version);
    if (!note) return [];
    const source=note.source_message_id && getDb().prepare(`SELECT m.session_id FROM messages m JOIN sessions s ON s.id=m.session_id
      WHERE m.id=? AND s.pet_id=? AND m.role='user'`).pluck().get(note.source_message_id,note.pet_id);
    return [{name:note.source_name,content:note.content,day:note.source_at,
      link:source ? '/?'+new URLSearchParams({pet:note.pet_id!,session:String(source),at:note.source_message_id!}) : undefined}];
  });
  return {requestId:row.run_id,method:row.method,reason:row.reason,retries:row.retries,
    retrievalMs:row.retrieval_ms,firstMs:row.first_ms,totalMs:row.total_ms,fallback:!!row.fallback,
    tokens:row.input_tokens===null?undefined:{input:row.input_tokens,output:row.output_tokens},notes};
}
