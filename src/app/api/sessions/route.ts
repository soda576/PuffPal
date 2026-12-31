import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { defaultPet, getDb, getPet } from '@/lib/db';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  return withVisitor(req, () => handleGet(req));
}

function handleGet(req: Request) {
  const petId = new URL(req.url).searchParams.get('petId');
  const db = getDb();
  const rows = petId
    ? db
        .prepare(
          `SELECT s.id, s.pet_id, s.title, s.updated_at,
            (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS count
           FROM sessions s WHERE s.pet_id = ? ORDER BY s.updated_at DESC`
        )
        .all(petId)
    : db
        .prepare(
          `SELECT s.id, s.pet_id, s.title, s.updated_at,
            (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS count
           FROM sessions s ORDER BY s.updated_at DESC`
        )
        .all();
  return NextResponse.json({ sessions: rows });
}

export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({error:'请先选择伙伴'}, {status:400});
  if (body.members !== undefined) {
    const ids = body.members;
    if (body.petId || !Array.isArray(ids) || ids.length<2 || ids.length>4 || new Set(ids).size!==ids.length ||
        ids.some(id=>typeof id!=='string' || !getPet(id))) {
      return NextResponse.json({error:'请选择 2 至 4 位不同的伙伴'}, {status:400});
    }
    const title = typeof body.title==='string' ? body.title.trim() : '';
    if (title.length>24 || /[\n\r]/.test(title)) return NextResponse.json({error:'群名最多 24 字'}, {status:400});
    const db=getDb();
    const members=JSON.stringify(ids);
    const name=title || ids.map(id=>getPet(id)!.name).join('、');
    const result=db.transaction(()=>{
      const empty=db.prepare(`SELECT id FROM sessions s WHERE group_ids=? AND title=?
        AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.session_id=s.id)`).get(members,name) as {id:string}|undefined;
      if (empty) return {id:empty.id,reused:true};
      const id='room-'+crypto.randomUUID(), now=Date.now();
      db.prepare('INSERT INTO sessions (id,group_ids,title,created_at,updated_at) VALUES (?,?,?,?,?)')
        .run(id,members,name,now,now);
      return {id,reused:false};
    }).immediate();
    return NextResponse.json(result);
  }
  const petId = body.petId || defaultPet()?.id;
  if (!petId || !getPet(petId)) {
    return NextResponse.json({ error: '宠物不存在' }, { status: 400 });
  }
  const db = getDb();
  const session = db.transaction(() => {
    const blank = db.prepare(
      `SELECT id FROM sessions s WHERE pet_id = ?
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.session_id = s.id)
       ORDER BY updated_at DESC, rowid DESC LIMIT 1`
    ).get(petId) as { id: string } | undefined;
    if (blank) return { id: blank.id, petId, reused: true };
    const id = crypto.randomUUID();
    const now = Date.now();
    db.prepare(
      'INSERT INTO sessions (id, pet_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, petId, '新的对话', now, now);
    return { id, petId, reused: false };
  }).immediate();
  return NextResponse.json(session);
}
