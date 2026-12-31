// Each run starts the built app on a free port with no access to preview data or keys.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

export async function listen(server = createServer()) {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return server.address().port;
}

export async function lab(tests, options={}) {
  const dir=mkdtempSync(join(tmpdir(),'puffpal-test-'));
  const probe=createServer(), port=await listen(probe);
  probe.close();
  const base='http://127.0.0.1:'+port;
  const args=[resolve(process.argv[2] || '.next/standalone/server.js')];
  if (options.day) {
    const clock=join(dir,'clock.cjs');
    writeFileSync(clock, 'const now=Date.now, diff=Date.parse("'+options.day+'T'+(options.time||'12:00')+':00+08:00")-now();Date.now=()=>now()+diff;');
    args.unshift('--require',clock);
  }
  const proc=spawn(process.execPath,args,{
    env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',XINLIN_DATA_DIR:dir,
      DUODUO_MULTI_VISITOR:options.multi?'1':'0',DUODUO_EMBED_PORT:process.env.DUODUO_TEST_EMBED_PORT||'1',
      DUODUO_LLM_API_KEY:'',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'},
    stdio:['ignore','ignore','inherit']
  });
  const api=async(path,body,method=body?'POST':'GET',expected=200,vid='test-puffpal')=>{
    const res=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',cookie:'dd_vid='+vid},
      body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    const text=await res.text();
    assert.equal(res.status,expected,path+' '+text.slice(0,130));
    if (res.headers.get('content-type')?.includes('text/event-stream'))
      return text.split('\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
    return JSON.parse(text);
  };
  let db;
  try {
    for(let i=0;i<120;i++) {
      if(await api('pets').then(()=>true,()=>false)) break;
      await wait(50);
    }
    const first=(await api('pets')).pets[0].id;
    db=new Database(join(dir,options.multi?'visitors/test-puffpal.db':'app.db'),{fileMustExist:true});
    await tests({api,dir,base,db,first});
  } finally {
    db?.close();
    if(proc.exitCode===null && !proc.signalCode) {
      const done=once(proc,'exit');
      proc.kill('SIGTERM');
      await done;
    }
    rmSync(dir,{recursive:true,force:true});
  }
}
