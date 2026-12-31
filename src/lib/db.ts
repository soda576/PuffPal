import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchLibrary } from './library';

/** 遗忘墓碑只保存不可读的 factKey 哈希，避免导出或库里残留原文。 */
export function forgetKeyToken(key: string): string {
  if (key.startsWith('h:')) return key;
  return 'h:' + createHash('sha256').update(key).digest('hex').slice(0, 32);
}

const DATA_DIR =
  process.env.XINLIN_DATA_DIR || path.join(os.homedir(), '.xinlin-agent');
const DB_FILE = path.join(DATA_DIR, 'app.db');

type Global = typeof globalThis & { __xinlinDbs?: Map<string, Database.Database> };
const g = globalThis as Global;

const VID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const visitorStore = new AsyncLocalStorage<{ vid: string }>();

/** 线上多访客模式：每个访客使用独立数据库文件；本机运行默认关闭，沿用原单用户库。 */
export function isMultiVisitorMode(): boolean {
  return process.env.DUODUO_MULTI_VISITOR === '1';
}

export function runWithVisitor<T>(vid: string, fn: () => T): T {
  return visitorStore.run({ vid: VID_RE.test(vid) ? vid : '' }, fn);
}

export function currentVisitorId(): string {
  return visitorStore.getStore()?.vid || '';
}

function dbFileForVisitor(vid: string): string {
  if (!vid || !VID_RE.test(vid)) return DB_FILE;
  return path.join(DATA_DIR, 'visitors', `${vid}.db`);
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pets (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    preset     TEXT NOT NULL DEFAULT 'gentle',
    persona    TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    pet_id     TEXT,
    title      TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id         TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role       TEXT NOT NULL,
    content    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, created_at);

  CREATE TABLE IF NOT EXISTS prefs (
    code        TEXT PRIMARY KEY,
    pet_id      TEXT,
    kind        TEXT NOT NULL,
    content     TEXT NOT NULL,
    topic       TEXT NOT NULL DEFAULT '',
    confidence  REAL NOT NULL DEFAULT 0.7,
    due_at      INTEGER,
    status      TEXT NOT NULL DEFAULT 'active',
    source_msg  TEXT,
    source_message_id TEXT,
    evidence    TEXT,
    fact_key    TEXT,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS memory_jobs (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id            TEXT,
    session_id        TEXT NOT NULL,
    source_message_id TEXT NOT NULL UNIQUE,
    status            TEXT NOT NULL DEFAULT 'pending',
    attempts          INTEGER NOT NULL DEFAULT 0,
    last_error        TEXT,
    created_at        INTEGER NOT NULL,
    updated_at        INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_memory_jobs_pending ON memory_jobs(status, updated_at);

  CREATE TABLE IF NOT EXISTS memory_forgetions (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id            TEXT,
    source_message_id TEXT,
    fact_key          TEXT NOT NULL,
    content           TEXT,
    created_at        INTEGER NOT NULL,
    UNIQUE(pet_id, source_message_id, fact_key)
  );

  CREATE TABLE IF NOT EXISTS session_summaries (
    session_id  TEXT PRIMARY KEY,
    text        TEXT NOT NULL,
    covered_to  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS moods (
    id         TEXT PRIMARY KEY,
    pet_id     TEXT,
    session_id TEXT,
    mood       TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS day_summaries (
    day        TEXT NOT NULL,
    session_id TEXT NOT NULL,
    pet_id     TEXT,
    text       TEXT NOT NULL,
    signature  TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (day, session_id)
  );

  CREATE TABLE IF NOT EXISTS day_overview (
    day        TEXT PRIMARY KEY,
    text       TEXT NOT NULL,
    signature  TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_locks (
    session_id        TEXT PRIMARY KEY,
    request_id        TEXT NOT NULL,
    user_message_id   TEXT NOT NULL,
    created_at        INTEGER NOT NULL,
    expires_at        INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chat_runs (
    id                TEXT PRIMARY KEY,
    session_id        TEXT NOT NULL,
    user_message_id   TEXT NOT NULL,
    status            TEXT NOT NULL,
    created_at        INTEGER NOT NULL,
    updated_at        INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reply_traces (
    run_id TEXT NOT NULL, pet_id TEXT NOT NULL, message_id TEXT UNIQUE, outcome TEXT NOT NULL,
    reason TEXT NOT NULL, method TEXT NOT NULL, candidates INTEGER NOT NULL, evidence TEXT NOT NULL,
    fallback INTEGER NOT NULL, retrieval_ms INTEGER, first_ms INTEGER, total_ms INTEGER NOT NULL,
    input_tokens INTEGER, output_tokens INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_traces_run ON reply_traces(run_id);
  CREATE TRIGGER IF NOT EXISTS clear_traces AFTER DELETE ON chat_runs
    BEGIN DELETE FROM reply_traces WHERE run_id=OLD.id; END;

  CREATE TABLE IF NOT EXISTS visitor_quota (
    vid        TEXT NOT NULL,
    day        TEXT NOT NULL,
    used       INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (vid, day)
  );
  CREATE INDEX IF NOT EXISTS idx_chat_runs_session ON chat_runs(session_id, status);
  CREATE INDEX IF NOT EXISTS idx_chat_runs_user ON chat_runs(user_message_id, status);
`;

const DEFAULT_SETTINGS: Record<string, string> = {
  'llm.baseUrl': 'https://api.deepseek.com',
  'llm.model': 'deepseek-flash',
  'llm.apiKey': '',
  'persona.name': '朵朵',
  'user.name': '本地用户',
  'prompt.warmth': 'gentle',
  'prompt.length': 'medium',
  'prompt.followup': 'medium',
  'prompt.offerAction': 'on',
};

function columnExists(db: Database.Database, table: string, col: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return rows.some((r) => r.name === col);
}

function migrate(db: Database.Database) {
  // A returning speaker has a new message ID in the same run. Preserve every old trace.
  if (db.prepare("SELECT 1 FROM pragma_table_info('reply_traces') WHERE name='pet_id' AND pk>0").get()) {
    db.transaction(()=>{
      db.exec('DROP TRIGGER clear_traces; DROP INDEX idx_traces_run; ALTER TABLE reply_traces RENAME TO previous_traces;');
      db.exec(SCHEMA);
      db.exec('INSERT INTO reply_traces SELECT * FROM previous_traces; DROP TABLE previous_traces;');
    })();
  }
  if (!columnExists(db, 'sessions', 'group_ids')) db.exec('ALTER TABLE sessions ADD COLUMN group_ids TEXT');
  if (!columnExists(db, 'messages', 'speaker_id')) db.exec('ALTER TABLE messages ADD COLUMN speaker_id TEXT');
  if (!columnExists(db, 'messages', 'target_id')) db.exec('ALTER TABLE messages ADD COLUMN target_id TEXT');
  if (!columnExists(db,'messages','calendar_action')) db.exec('ALTER TABLE messages ADD COLUMN calendar_action TEXT');
  if (!columnExists(db,'messages','care_hint')) db.exec('ALTER TABLE messages ADD COLUMN care_hint TEXT');
  if (!columnExists(db,'messages','circle')) db.exec('ALTER TABLE messages ADD COLUMN circle INTEGER');
  if (!columnExists(db, 'messages', 'reply_ids')) db.exec('ALTER TABLE messages ADD COLUMN reply_ids TEXT');
  if (!columnExists(db, 'sessions', 'group_memory')) db.exec('ALTER TABLE sessions ADD COLUMN group_memory INTEGER NOT NULL DEFAULT 1');
  // 旧库升级：补 pet_id / confidence 列
  if (!columnExists(db, 'sessions', 'pet_id')) {
    db.exec('ALTER TABLE sessions ADD COLUMN pet_id TEXT');
  }
  if (!columnExists(db, 'prefs', 'pet_id')) {
    db.exec('ALTER TABLE prefs ADD COLUMN pet_id TEXT');
  }
  if (!columnExists(db, 'prefs', 'confidence')) {
    db.exec('ALTER TABLE prefs ADD COLUMN confidence REAL NOT NULL DEFAULT 0.7');
  }
  if (!columnExists(db, 'prefs', 'topic')) {
    db.exec("ALTER TABLE prefs ADD COLUMN topic TEXT NOT NULL DEFAULT ''");
  }
  for (const [col, definition] of [
    ['source_message_id', 'TEXT'],
    ['evidence', 'TEXT'],
    ['fact_key', 'TEXT'],
    ['manual', 'INTEGER NOT NULL DEFAULT 0'],
    ['change_id', 'TEXT'],
    ['before_change', 'TEXT'],
    ['pending_message_id', 'TEXT'],
    ['pending_content', 'TEXT'],
    ['check_in_day', 'TEXT'],
    ['check_in_version','INTEGER NOT NULL DEFAULT 0'],
    ['scope', "TEXT NOT NULL DEFAULT 'shared' CHECK(scope IN ('shared','direct','private'))"],
  ] as [string, string][]) {
    if (!columnExists(db, 'prefs', col)) db.exec(`ALTER TABLE prefs ADD COLUMN ${col} ${definition}`);
  }
  if (!columnExists(db, 'session_summaries', 'covered_message_id')) {
    db.exec('ALTER TABLE session_summaries ADD COLUMN covered_message_id TEXT');
  }
  if (!columnExists(db, 'session_summaries', 'status')) {
    db.exec("ALTER TABLE session_summaries ADD COLUMN status TEXT NOT NULL DEFAULT 'ready'");
  }
  if (!columnExists(db, 'day_summaries', 'signature')) {
    db.exec('ALTER TABLE day_summaries ADD COLUMN signature TEXT');
  }
  const petColumns: [string, string][] = [
    ['call_me', 'TEXT'],
    ['role_id', 'TEXT'],
    ['character_id', 'TEXT'],
    ['color', 'TEXT'],
    ['kit', 'TEXT'],
    ['size', 'INTEGER NOT NULL DEFAULT 100'],
    ['expression', "TEXT NOT NULL DEFAULT 'normal'"],
    ['hat', 'TEXT'],
    ['glasses', 'TEXT'],
    ['face', 'TEXT'],
  ];
  for (const [col, definition] of petColumns) {
    if (!columnExists(db, 'pets', col)) db.exec(`ALTER TABLE pets ADD COLUMN ${col} ${definition}`);
  }
  db.prepare("UPDATE pets SET character_id = 'duoduo' WHERE id = 'pet-duoduo' AND character_id IS NULL").run();
  db.prepare("UPDATE pets SET role_id = CASE WHEN id = 'pet-duoduo' THEN 'duoduo' ELSE COALESCE(character_id, 'duoduo') END WHERE role_id IS NULL").run();
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_prefs_pet ON prefs(pet_id, status, updated_at);
    CREATE TABLE IF NOT EXISTS check_in_events (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL, source TEXT UNIQUE,
      operation TEXT NOT NULL, before_day TEXT, day TEXT, created_at INTEGER NOT NULL, fingerprint TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_check_in_events ON check_in_events(code);
    CREATE TRIGGER IF NOT EXISTS forget_check_ins AFTER DELETE ON prefs
      BEGIN DELETE FROM check_in_events WHERE code=OLD.code; END;
    CREATE TRIGGER IF NOT EXISTS clear_check_in_source AFTER DELETE ON messages
      BEGIN UPDATE check_in_events SET source=NULL,fingerprint=NULL WHERE source=OLD.id; END;
    CREATE TRIGGER IF NOT EXISTS prune_check_in_history AFTER UPDATE OF content ON prefs
      WHEN NEW.content<>OLD.content BEGIN DELETE FROM check_in_events WHERE code=OLD.code; END;
    CREATE TABLE IF NOT EXISTS memory_vectors (
      code TEXT PRIMARY KEY, model TEXT NOT NULL, vector BLOB NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS forget_vector AFTER DELETE ON prefs
      BEGIN DELETE FROM memory_vectors WHERE code=OLD.code; END;
    CREATE TRIGGER IF NOT EXISTS invalidate_vector AFTER UPDATE OF content,scope,status,pet_id ON prefs
      WHEN NEW.content<>OLD.content OR NEW.scope<>OLD.scope OR NEW.status<>OLD.status OR NEW.pet_id IS NOT OLD.pet_id
      BEGIN DELETE FROM memory_vectors WHERE code=OLD.code; END;
    CREATE INDEX IF NOT EXISTS idx_sessions_pet ON sessions(pet_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_companion_turns ON messages(session_id,created_at) WHERE role='assistant';
    CREATE INDEX IF NOT EXISTS idx_care_hints ON messages(session_id,created_at) WHERE care_hint IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_moods_session ON moods(session_id, created_at);
  `);
  sanitizeForgetions(db);
  resetChatLocks(db);
}

/** 服务启动/旧库初始化时清理上次进程遗留的会话占用，避免重启后死锁。 */
function resetChatLocks(db: Database.Database) {
  const now = Date.now();
  db.prepare('DELETE FROM chat_locks').run();
  db.prepare("UPDATE chat_runs SET status = 'aborted', updated_at = ? WHERE status = 'running'").run(now);
}

/** 旧库兼容：抹掉遗忘墓碑里的可读原文，并把 fact_key 迁移为哈希 token。 */
function sanitizeForgetions(db: Database.Database) {
  const rows = db
    .prepare('SELECT id, fact_key, content FROM memory_forgetions')
    .all() as { id: number; fact_key: string; content: string | null }[];
  const dirty = rows.filter((r) => r.content !== null || !r.fact_key.startsWith('h:'));
  if (!dirty.length) return;
  const update = db.prepare('UPDATE memory_forgetions SET fact_key = ?, content = NULL WHERE id = ?');
  db.transaction(() => {
    for (const row of dirty) {
      try {
        update.run(forgetKeyToken(row.fact_key), row.id);
      } catch {
        // 极少数旧数据哈希后可能撞上唯一约束，保留原行但不留原文内容
        db.prepare('UPDATE memory_forgetions SET content = NULL WHERE id = ?').run(row.id);
      }
    }
  })();
}

function seedDefaults(db: Database.Database) {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insert.run(k, v);

  // 至少保证有一只默认宠物「朵朵」
  const count = (db.prepare('SELECT COUNT(*) AS c FROM pets').get() as { c: number }).c;
  if (count === 0) {
    const id = 'pet-duoduo';
    db.prepare(
      "INSERT INTO pets (id, name, preset, persona, role_id, character_id, expression, created_at) VALUES (?, ?, ?, ?, ?, ?, 'happy', ?)"
    ).run(id, '朵朵', 'lively', '', 'duoduo', 'duoduo', Date.now());
    db.prepare('UPDATE sessions SET pet_id = ? WHERE pet_id IS NULL AND group_ids IS NULL').run(id);
    db.prepare('UPDATE prefs SET pet_id = ? WHERE pet_id IS NULL').run(id);
  }
}

function init(dbFile: string): Database.Database {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  migrate(db);
  seedDefaults(db);
  if (!isMultiVisitorMode()) watchLibrary(db);
  return db;
}

export function getDb(): Database.Database {
  const vid = isMultiVisitorMode() ? currentVisitorId() : '';
  const file = dbFileForVisitor(vid);
  if (!g.__xinlinDbs) g.__xinlinDbs = new Map();
  let db = g.__xinlinDbs.get(file);
  if (!db) {
    db = init(file);
    g.__xinlinDbs.set(file, db);
  }
  return db;
}

export function getSettings(): Record<string, string> {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as {
    key: string;
    value: string;
  }[];
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function setSettings(patch: Record<string, string>) {
  const stmt = getDb().prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const tx = getDb().transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null) continue;
      stmt.run(k, String(v));
    }
  });
  tx();
}

/* ================= 宠物 ================= */

export type Pet = {
  id: string;
  name: string;
  call_me?: string | null;
  preset: string;
  persona: string;
  created_at: number;
  role_id: string | null;
  character_id: string | null;
  color: string | null;
  kit: string | null;
  size: number;
  expression: string;
  hat: string | null;
  glasses: string | null;
  face: string | null;
};

export function listPets(): Pet[] {
  return getDb().prepare('SELECT * FROM pets ORDER BY created_at ASC').all() as Pet[];
}

export function getPet(id: string): Pet | undefined {
  return getDb().prepare('SELECT * FROM pets WHERE id = ?').get(id) as Pet | undefined;
}

export function defaultPet(): Pet {
  const pets = listPets();
  return pets[0];
}

export { DATA_DIR, DB_FILE };
