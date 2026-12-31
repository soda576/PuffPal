import { getDb, getSettings, isMultiVisitorMode } from './db';
import type { Plan, Similarities } from './memory-search';
import type { Pref } from './memory';

// Optional local semantic retrieval. Only a local single-user install may opt in.
// No chat key, external URL, assistant reply or inactive note goes to the embedder.
const model = 'qwen3-embedding:0.6b';
const port = Number(process.env.DUODUO_EMBED_PORT || 11434);
const endpoint = 'http://127.0.0.1:' + port + '/api/embed';

export function localRecallOn(petId: string | null) {
  return !!petId && !isMultiVisitorMode() && getSettings()['memory.semantic.' + petId] === 'on';
}

export function clearUnusedVectors(petId:string) {
  const db=getDb();
  if (!db.prepare("SELECT 1 FROM settings WHERE key LIKE 'memory.semantic.%' AND value='on'").get())
    db.exec('DELETE FROM memory_vectors');
  else
    db.prepare("DELETE FROM memory_vectors WHERE code IN (SELECT code FROM prefs WHERE pet_id=? AND scope='private')").run(petId);
}

async function vectors(input: string[], timeout: number) {
  const res = await fetch(endpoint, {
    method: 'POST', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error('本机语义模型没有响应');
  const { embeddings } = await res.json();
  if (!Array.isArray(embeddings) || embeddings.length !== input.length) throw new Error('向量数量不匹配');
  return embeddings.map((vec: number[]) => {
    if (!Array.isArray(vec) || vec.length !== 1024 || !vec.every(Number.isFinite)) throw new Error('无效向量');
    const norm = Math.hypot(...vec);
    if (!norm) throw new Error('空向量');
    return Float32Array.from(vec, x => x / norm);
  });
}

export async function checkLocalRecall() {
  if (isMultiVisitorMode()) return false;
  try {
    await vectors(['PuffPal'], 6500);
    return true;
  } catch { return false; }
}

// The batch size limits a single Ollama request, never the age or count of eligible notes.
const batchSize=16;
type Job = {total:number;done:number;work:Promise<boolean>};
// The settings, chat and preview routes may be separate Next.js bundles in one process.
const processState=globalThis as typeof globalThis & {__puffpalIndexJobs?:Map<string,Job>};
const rebuilding=processState.__puffpalIndexJobs ??= new Map<string,Job>();

export function indexProgress(petId:string|null) {
  const job=petId && localRecallOn(petId) && rebuilding.get(petId);
  if (job) return {done:job.done,total:job.total};
}

function rebuild(petId:string,notes:Pref[]) {
  const active=rebuilding.get(petId);
  if (active) return active;
  const job:Job={done:0,total:notes.length,work:Promise.resolve(false)};
  rebuilding.set(petId,job);
  job.work=indexMissing(petId,notes,job).catch(()=>false).finally(()=>rebuilding.delete(petId));
  return job;
}

export function warmIndex(petId:string,notes:Pref[]) {
  if (!localRecallOn(petId)) return;
  const exists=getDb().prepare('SELECT 1 FROM memory_vectors WHERE code=? AND model=? AND length(vector)=4096');
  const missing=notes.filter(p=>!exists.get(p.code,model));
  if (missing.length) rebuild(petId,missing);
}

async function indexMissing(petId:string, notes:Pref[], job:Job) {
  const db=getDb();
  const put=db.prepare(`INSERT OR REPLACE INTO memory_vectors(code,model,vector)
    SELECT code,?,? FROM prefs WHERE code=? AND updated_at=? AND content=? AND status='active'
    AND NOT EXISTS (SELECT 1 FROM settings WHERE key='memory.enabled.'||prefs.pet_id AND value='off')`);
  const eligible=db.prepare(`SELECT 1 FROM prefs WHERE code=? AND updated_at=? AND status='active'
    AND (scope<>'private' OR pet_id=?) AND NOT EXISTS
    (SELECT 1 FROM settings WHERE key='memory.enabled.'||prefs.pet_id AND value='off')`);
  const active=()=>localRecallOn(petId) && getSettings()['memory.enabled.'+petId]!=='off';
  for(let i=0;i<notes.length;i+=batchSize) {
    if(!active()) return false;
    const chunk=notes.slice(i,i+batchSize).filter(p=>eligible.get(p.code,p.updated_at,petId));
    if(!chunk.length) continue;
    const values=await vectors(chunk.map(p=>p.content),2500);
    if(!active()) return false;
    db.transaction(()=>chunk.forEach((p,k)=>{
      put.run(model,Buffer.from(values[k].buffer),p.code,p.updated_at,p.content);
    }))();
    job.done=Math.min(i+batchSize,notes.length);
  }
  return true;
}

export async function semanticScores(petId:string, plan:Plan):Promise<Similarities|undefined> {
  const searches=plan.filter(c=>c.semantic);
  if(!searches.length || !localRecallOn(petId)) return;
  const db=getDb();
  const notes=new Map(searches.flatMap(c=>c.candidates).map(p=>[p.code,p]));
  const get=db.prepare('SELECT vector FROM memory_vectors WHERE code=? AND model=?').pluck();
  const cached=new Map<string,Float32Array>();
  const read=(p:Pref)=>{
    const data=get.get(p.code,model) as Buffer|undefined;
    if (!data || data.length!==4096) return false;
    cached.set(p.code,new Float32Array(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)));
    return true;
  };
  const missing=[...notes.values()].filter(p=>!read(p));
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try {
    if(missing.length) {
      // Coalesce overlapping cold searches. A large initial index can finish off the chat path.
      const job=rebuild(petId,missing);
      // Do not queue a conversational turn behind a full import. Never rank an incomplete index.
      if (job.total-job.done>batchSize*6) return;
      const ready=await Promise.race([job.work,new Promise<false>(r=>{timeout=setTimeout(()=>r(false),2000);})]);
      if (!ready || !missing.every(read) || !localRecallOn(petId)) return;
    }
    const queries=await vectors(searches.map(c=>
      'Instruct: 由当前对话检索能回答问题的用户偏好或生活经历。\nQuery: '+c.text),1600);
    const result:Similarities=new Map();
    searches.forEach((c,j)=>{
      const scores=new Map<string,number>();
      for(const p of c.candidates) {
        const vector=cached.get(p.code)!;
        let score=0;
        for(let i=0;i<vector.length;i++) score+=vector[i]*queries[j][i];
        scores.set(p.code,score);
      }
      result.set(c.text,scores);
    });
    return result;
  } catch {
    // Access checks and keyword retrieval still apply while the local model is unavailable.
  } finally { clearTimeout(timeout); }
}
