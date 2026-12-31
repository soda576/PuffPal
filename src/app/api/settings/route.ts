import { NextResponse } from 'next/server';
import { getSettings, setSettings, getDb, getPet, isMultiVisitorMode } from '@/lib/db';
import { AVATAR_DEFAULT, CHARACTERS } from '@/lib/pet-catalog';
import { setLibrary } from '@/lib/library';
import { visiblePrefs } from '@/lib/memory';
import { checkLocalRecall, clearUnusedVectors, warmIndex } from '@/lib/local-recall';
import { envLlmKey, isSharedDemoKey, sameProvider } from '@/lib/llm';
import { FREE_DAILY_LIMIT } from '@/lib/quota';
import { canUseExpressiveVoice } from '@/lib/expressive-voice';
import { canNarrateLocally } from '@/lib/narration';
import { canDictateLocally } from '@/lib/dictation';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

const mask = (k: string) => (k ? '已配置' : '');

export async function GET(req: Request) {
  return withVisitor(req, () => handleGet(req));
}

function handleGet(req: Request) {
  const petId = new URL(req.url).searchParams.get('petId');
  const s = getSettings();
  const ownKey = Boolean(s['llm.apiKey']);
  const effectiveKey = s['llm.apiKey'] || envLlmKey(s['llm.baseUrl']);
  return NextResponse.json({
    baseUrl: s['llm.baseUrl'],
    model: s['llm.model'],
    apiKeyMasked: mask(effectiveKey),
    hasKey: Boolean(effectiveKey),
    ownKey,
    sharedKey: isSharedDemoKey(),
    freeDailyLimit: FREE_DAILY_LIMIT,
    userName: s['user.name'],
    localDictation: canDictateLocally(req),
    localNarration: canNarrateLocally(req),
    expressiveVoice: canNarrateLocally(req) && canUseExpressiveVoice(req),
    avatar: s['user.avatar'] || AVATAR_DEFAULT,
    warmth: s['prompt.warmth'],
    length: s['prompt.length'],
    followup: s['prompt.followup'],
    offerAction: s['prompt.offerAction'],
    memoryEnabled: petId ? s[`memory.enabled.${petId}`] !== 'off' : true,
  });
}

export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = await req.json();
  const patch: Record<string, string> = {};

  if (typeof body.localSemantic === 'boolean') {
    if (isMultiVisitorMode() || typeof body.petId !== 'string' || !getPet(body.petId)) {
      return NextResponse.json({error:'仅本机模式可使用'}, {status:400});
    }
    if (body.localSemantic && !await checkLocalRecall()) {
      return NextResponse.json({error:'没有连上本机语义模型。请确认 Ollama 已运行并装有 qwen3-embedding:0.6b。'}, {status:503});
    }
    if (!getPet(body.petId)) return NextResponse.json({error:'宠物已经删除'}, {status:404});
    patch['memory.semantic.' + body.petId] = body.localSemantic ? 'on' : 'off';
  }
  if (typeof body.baseUrl === 'string') {
    patch['llm.baseUrl'] = body.baseUrl.trim();
    if (!sameProvider(body.baseUrl, getSettings()['llm.baseUrl'])) patch['llm.apiKey'] = '';
  }
  if (typeof body.model === 'string') patch['llm.model'] = body.model.trim();
  if (body.avatar !== undefined) {
    if (typeof body.avatar !== 'string' || !(CHARACTERS.some(c => c.id === body.avatar) || getPet(body.avatar))) {
      return NextResponse.json({ error:'请选择现有的头像' },{ status:400 });
    }
    patch['user.avatar'] = body.avatar;
  }
  if (typeof body.userName === 'string') patch['user.name'] = body.userName.trim() || '本地用户';
  if (typeof body.warmth === 'string') patch['prompt.warmth'] = body.warmth;
  if (typeof body.length === 'string') patch['prompt.length'] = body.length;
  if (typeof body.followup === 'string') patch['prompt.followup'] = body.followup;
  if (typeof body.offerAction === 'string') patch['prompt.offerAction'] = body.offerAction;
  if (typeof body.petId === 'string' && body.petId && typeof body.memoryEnabled === 'boolean') {
    patch[`memory.enabled.${body.petId}`] = body.memoryEnabled === false ? 'off' : 'on';
  }

  // 空字符串表示"不修改"，避免前端把掩码写回去
  if (typeof body.apiKey === 'string' && body.apiKey.trim() && !body.apiKey.includes('••••')) {
    patch['llm.apiKey'] = body.apiKey.trim();
  }
  if (body.clearKey === true) patch['llm.apiKey'] = '';

  const db = getDb();
  if (body.memoryLibrary!==undefined) {
    if (isMultiVisitorMode() || typeof body.memoryLibrary!=='boolean')
      return NextResponse.json({error:'仅本机模式可用'}, {status:400});
    try { setLibrary(db,body.memoryLibrary); }
    catch { return NextResponse.json({error:'请检查记忆库目录的写入权限或同名文件。'}, {status:409}); }
  }
  db.transaction(() => {
    setSettings(patch);
    if (body.localSemantic===false) clearUnusedVectors(body.petId);
    if (body.memoryEnabled===false && body.petId) db.prepare('DELETE FROM memory_vectors WHERE code IN (SELECT code FROM prefs WHERE pet_id=?)').run(body.petId);
    if (typeof body.petId === 'string' && body.memoryEnabled === false) {
      db.prepare("UPDATE messages SET calendar_action='closed' WHERE calendar_action IS NOT NULL AND session_id IN (SELECT id FROM sessions WHERE pet_id=?)").run(body.petId);
      db.prepare(`UPDATE memory_jobs SET status = 'done', last_error = 'memory disabled', updated_at = ?
        WHERE pet_id = ? AND status != 'done'`).run(Date.now(), body.petId);
    }
  })();
  if ((body.localSemantic===true || body.memoryEnabled===true) && typeof body.petId==='string' &&
      getSettings()['memory.semantic.'+body.petId]==='on') warmIndex(body.petId,visiblePrefs(body.petId));
  return NextResponse.json({ ok: true });
}
