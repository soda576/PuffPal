import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dayKey } from './app-time';
import { scopeLabel, type MemoryScope } from './memory-scope';

// One managed, human-readable snapshot. Never watch, execute or overwrite the user's own notes.
const header = '<!-- PuffPal memory mirror v1 -->';
const failed = new WeakSet<Database.Database>();
const fileFor = (db: Database.Database) => path.join(path.dirname(db.name), '记忆库', 'PuffPal-记忆.md');

export function libraryState(db: Database.Database) {
  const enabled = db.prepare("SELECT value FROM settings WHERE key='memory.library'").pluck().get() === 'on';
  return {enabled, file: enabled ? fileFor(db) : undefined, failed: failed.has(db)};
}

function lines(text: string) {
  return text.split(/\r?\n/).map(s => '> ' + s.replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll(/([\\*_[\]`~!])/g,'\\$1')).join('\n');
}

function save(db: Database.Database, enabled: boolean) {
  const file = fileFor(db), folder = path.dirname(file);
  if (enabled) fs.mkdirSync(folder, {recursive:true, mode:0o700});
  const parent = fs.lstatSync(folder,{throwIfNoEntry:false});
  if (!parent) return;
  if (!parent.isDirectory()) throw new Error('目录不可用');
  const stat = fs.lstatSync(file,{throwIfNoEntry:false});
  if (stat && (!stat.isFile() || !fs.readFileSync(file,'utf8').startsWith(header+'\n'))) {
    throw new Error('已存在同名文件');
  }
  if (!enabled) {
    if (stat) fs.unlinkSync(file);
    return;
  }
  const notes = db.prepare(`SELECT f.code,f.content,f.scope,p.name,COALESCE(m.created_at,f.created_at) AS ts,
      f.check_in_day FROM prefs f JOIN pets p ON p.id=f.pet_id
      LEFT JOIN messages m ON m.id=f.source_message_id AND m.role='user'
      WHERE f.status='active' AND NOT EXISTS
        (SELECT 1 FROM settings s WHERE s.key='memory.enabled.'||f.pet_id AND s.value='off')
      ORDER BY ts DESC, f.code DESC`).all() as {
    code:string;content:string;scope:MemoryScope;name:string;ts:number;check_in_day:string|null;
  }[];
  const text = [header, '# PuffPal 记忆库', '由应用自动更新。请在 PuffPal 编辑，需要批注时另存一份。','',
    ...notes.flatMap(n=>['## '+dayKey(n.ts)+' · '+n.code,'',
      lines(n.name+' · '+scopeLabel(n.scope,n.name)+(n.check_in_day?' · 回访 '+n.check_in_day:'')),
      '>',lines(n.content),''])].join('\n');
  const tmp = file+'.'+randomUUID()+'.tmp';
  try {
    fs.writeFileSync(tmp,text,{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,file);
  } finally { fs.rmSync(tmp,{force:true}); }
}

export function setLibrary(db:Database.Database, enabled:boolean) {
  save(db,enabled);
  db.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES ('memory.library',?)").run(enabled?'on':'off');
  failed.delete(db);
}

// TEMP triggers belong only to this local connection. Defer reads until the transaction ends.
// Rebuild on restart in case the app was closed between a commit and the scheduled write.
export function watchLibrary(db: Database.Database) {
  let queued=false;
  const flush=()=>{
    queued=false;
    if (!db.open || !libraryState(db).enabled) return;
    try { save(db,true); failed.delete(db); } catch { failed.add(db); }
  };
  db.function('puffpal_sync',()=>{
    if (!queued) { queued=true; setImmediate(flush); }
    return 0;
  });
  const changes=['INSERT ON prefs','UPDATE ON prefs','DELETE ON prefs','UPDATE OF name ON pets',
    'DELETE ON pets','INSERT ON settings','UPDATE ON settings','DELETE ON messages'];
  changes.forEach((event,i)=>db.exec(`CREATE TEMP TRIGGER library_${i} AFTER ${event}
    WHEN ${event.endsWith('settings')?"new.key LIKE 'memory.enabled.%' AND ":''}
         (SELECT value FROM settings WHERE key='memory.library')='on'
    BEGIN SELECT puffpal_sync(); END;`));
  flush();
}
