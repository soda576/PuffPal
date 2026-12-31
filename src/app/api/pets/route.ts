import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getDb, listPets } from '@/lib/db';
import { STYLE_PRESETS, roleCard, validRoleOptions } from '@/lib/roles';
import { characterOf, normalizeExpression, validAppearance } from '@/lib/pet-catalog';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return withVisitor(req, () => handleGet());
}

function handleGet() {
  const db = getDb();
  const pets = listPets().map((p) => {
    const last = db
      .prepare(
        `SELECT m.content, m.created_at, s.id AS session_id
         FROM sessions s JOIN messages m ON m.session_id = s.id
         WHERE s.pet_id = ?
         ORDER BY m.created_at DESC LIMIT 1`
      )
      .get(p.id) as { content: string; created_at: number; session_id: string } | undefined;
    const sessionCount = (
      db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE pet_id = ?').get(p.id) as { c: number }
    ).c;
    return {
      ...p,
      sessionCount,
      lastAt: last?.created_at ?? null,
      lastPreview: last?.content?.slice(0, 24) ?? '',
      sessionId: last?.session_id ?? null,
    };
  });
  const groups=db.prepare(`SELECT s.id,s.title,s.group_ids,s.group_memory,
    (SELECT substr(m.content,1,32) FROM messages m WHERE m.session_id=s.id
     ORDER BY m.created_at DESC,m.rowid DESC LIMIT 1) AS preview
    FROM sessions s WHERE s.group_ids IS NOT NULL ORDER BY s.updated_at DESC, s.rowid DESC`)
    .all() as {id:string;title:string;group_ids:string;group_memory:number;preview:string|null}[];
  return NextResponse.json({ pets, presets: STYLE_PRESETS,
    groups:groups.map(({group_ids,group_memory,...row})=>({...row,sharedMemory:!!group_memory,members:JSON.parse(group_ids)})) });
}

export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !validAppearance(body)) return NextResponse.json({ error: '请检查外观设置' }, { status: 400 });
  const name = String(body.name || '').trim().slice(0, 12);
  if (!name) return NextResponse.json({ error: '需要名字' }, { status: 400 });

  if (!validRoleOptions(body)) {
    return NextResponse.json({ error: '未知的性格或语气' }, { status: 400 });
  }
  const persona = String(body.persona || '').slice(0, 200);
  const role = roleCard(body.roleId || body.characterId);
  const character = characterOf(body.characterId || role.defaultCharacterId);
  const expression = normalizeExpression(body.expression ?? character.expression);
  const id = 'pet-' + crypto.randomUUID().slice(0, 8);

  getDb()
    .prepare('INSERT INTO pets (id, name, preset, persona, role_id, character_id, expression, color, size, hat, glasses, face, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, name, body.preset || role.defaultStyle, persona, role.id, character.id, expression,
      body.color ?? character.color, body.size ?? 100, body.hat ?? null, body.glasses ?? null, body.face ?? null, Date.now());

  return NextResponse.json({ id });
}
