import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { lab } from './lab.mjs';
import { audit, extended, collisions, activities, evidence, scoped } from './recall-fixtures.mjs';

const semantic=!!process.env.DUODUO_TEST_EMBED_PORT;
const reports=[];
await lab(async({api,first,db})=>{
  const ids={朵朵:first};
  for(const [name,roleId] of [['卷卷','juanjuan'],['姐姐','jiejie'],['弯弯','wanwan']])
    ids[name]=(await api('pets',{name,roleId})).id;
  const petId=ids.弯弯;
  const notes=[];
  const save=async([name,date,content])=>{
    const {pref}=await api('memory',{intent:'remember',petId:ids[name],content});
    const stamp=Date.parse(date+'T08:00:00+08:00')+notes.length;
    db.prepare('UPDATE prefs SET created_at=?,updated_at=? WHERE code=?').run(stamp,stamp,pref.code);
    notes.push(pref.code);
  };
  async function test(label,cases) {
    const rows=[];
    for (const [question,expected] of cases) {
      const start=performance.now();
      const {memory}=await api('prompt?'+new URLSearchParams({petId,question}));
      const ms=Math.round(performance.now()-start);
      const used=memory.used.map(p=>notes.indexOf(p.code)+1);
      const ok=used.length===expected.length && expected.every(i=>used.includes(i));
      rows.push({question,expected,used,ok,method:memory.method,ms});
    }
    const misses=rows.filter(r=>!r.ok);
    const p95=rows.map(r=>r.ms).sort((a,b)=>a-b)[Math.ceil(rows.length*.95)-1];
    const negatives=rows.filter(r=>!r.expected.length);
    const falseHits=negatives.filter(r=>r.used.length).length;
    console.log(label,rows.length-misses.length+'/'+rows.length,'误召',falseHits+'/'+negatives.length,'P95',p95+'ms');
    if (process.env.DETAIL) for(const r of misses) console.log(r.question,r.expected,'->',r.used,r.method);
    reports.push({label,exact:rows.length-misses.length,count:rows.length,falseHits,negatives:negatives.length,p95,rows});
  }
  for (const [name,fixture] of [['原题',audit],['扩展',extended],['近似主题',collisions],['具体属性',evidence],['回顾范围',scoped]]) {
    db.exec('DELETE FROM prefs');
    notes.length=0;
    for (const fact of fixture.facts) await save(fact);
    await api('settings',{petId,localSemantic:false});
    await test(name+'·离线',fixture.cases);
    if(!semantic) continue;
    await api('settings',{petId,localSemantic:true});
    await test(name+'·混合',fixture.cases);
    if(name==='原题') {
      const stress=[];
      for (let i=0;i<123;i++) {
        await save(['姐姐','2026-12-28','第'+(i+1)+'次社团活动是'+activities[i%activities.length]+'。']);
        if([24,25,64,128].includes(notes.length)) {
          for(const j of [4,5,6]) stress.push(audit.cases[j]);
          await test('第'+notes.length+'条',stress.splice(0));
        }
      }
    }
  }
},{day:'2026-12-28'});
if(process.env.REPORT) writeFileSync(process.env.REPORT,JSON.stringify(reports,null,2)+'\n');
for(const r of reports) {
  const minimum=r.label==='原题·离线' ? .90 : r.label.includes('扩展') || r.label.includes('近似主题') ? .95 : 1;
  assert.ok(r.exact/r.count>=minimum && r.falseHits===0, r.label+' 未过线');
}
