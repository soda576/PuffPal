// Evidence retrieval, not answer grading. Each synthetic account gets an isolated database.
// Run against any production server.js as argv[2], including the archived baseline.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { lab } from './lab.mjs';
import { audit,extended,collisions,evidence,scoped } from './recall-fixtures.mjs';

const file=process.env.MEMORY_CASES || new URL(process.env.REVIEW_SET?'./review-100.json':'./held-out.json',import.meta.url);
const corpus=readFileSync(file);
const stories=JSON.parse(corpus);
const day='2026-12-28';
const runs=[false,...process.env.DUODUO_TEST_EMBED_PORT?[true]:[]];
const rows=[];
const seen=new Set([audit,extended,collisions,evidence,scoped].flatMap(s=>s.facts.map(f=>f[2])));
assert.ok(stories.reduce((n,s)=>n+s.cases.length,0)>=100);
for(const {title,facts,cases} of stories) {
  for(const fact of facts) {
    assert.ok(!seen.has(fact[2]),'跨题集重复事实');
    seen.add(fact[2]);
  }
  await lab(async({first,api,db})=>{
    const origins={朵朵:first};
    for (const [name,roleId] of [['卷卷','juanjuan'],['姐姐','jiejie'],['弯弯','wanwan']])
      origins[name]=(await api('pets',{name,roleId})).id;
    const petId=origins.弯弯;
    const ids=[];
    for (const [name,date,content] of facts) {
      const {pref}=await api('memory',{intent:'remember',petId:origins[name],content});
      ids.push(pref.code);
      const at=Date.parse(date+'T09:00:00+08:00')+ids.length;
      db.prepare('UPDATE prefs SET created_at=?,updated_at=? WHERE code=?').run(at,at,pref.code);
    }
    for(const localSemantic of runs) {
      await api('settings',{petId,localSemantic});
      for (const [category,question,expected] of cases) {
        assert.ok(expected.every(n=>Number.isInteger(n) && n>0 && n<=ids.length));
        const start=performance.now();
        const {memory}=await api('prompt?'+new URLSearchParams({petId,question}));
        const ms=Math.round(performance.now()-start);
        const used=memory.used.map(p=>ids.indexOf(p.code)+1);
        assert.ok(used.every(n=>n>0));
        const sources=memory.used.map(p=>p.source_name);
        assert.ok(used.every((n,i)=>sources[i]===facts[n-1][0]));
        const correct=used.filter(n=>expected.includes(n)).length;
        const ok=used.length===expected.length && correct===expected.length;
        rows.push({mode:localSemantic?'combined':'offline',title,category,question,expected,used,sources,correct,ok,
          method:memory.method,fallback:memory.fallback,ms});
      }
    }
  },{day});
}

function metrics(data) {
  const total=data.length;
  const sum=f=>data.reduce((s,r)=>s+f(r),0);
  const hits=sum(r=>r.correct), pos=data.filter(r=>r.expected.length>0), neg=total-pos.length;
  const exact=sum(r=>Number(r.ok)), count=sum(r=>r.expected.length), selected=sum(r=>r.used.length);
  const falsePos=sum(r=>Number(!r.expected.length && r.used.length>0));
  const top1=pos.filter(r=>r.expected.includes(r.used[0])).length;
  const times=data.map(r=>r.ms).sort((a,b)=>a-b);
  return {exact,total,top1,positive:pos.length,falsePos,negatives:neg,correct:hits,expected:count,selected,
    precision:selected?hits/selected:null,recall:count?hits/count:null,fallback:sum(r=>Number(!!r.fallback)),
    p50:times[Math.ceil(total*.5)-1],p95:times[Math.ceil(total*.95)-1]};
}
const by=(data,key)=>Object.fromEntries([...new Set(data.map(r=>r[key]))].map(value=>[value,metrics(data.filter(r=>r[key]===value))]));
const results={day,fixture:createHash('sha256').update(corpus).digest('hex'),modes:by(rows,'mode'),details:{},rows};
for(const [mode,info] of Object.entries(results.modes)) {
  const data=rows.filter(r=>r.mode===mode);
  results.details[mode]={accounts:by(data,'title'),categories:by(data,'category')};
  console.log(mode,JSON.stringify(info));
  if(process.env.DETAIL) for(const r of data.filter(r=>!r.ok)) console.log(r.question,r.expected,'->',r.used);
}
if(process.env.REPORT) writeFileSync(process.env.REPORT,JSON.stringify(results,null,2)+'\n');
