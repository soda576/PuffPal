import { NextResponse } from 'next/server';
import { getDb, getPet } from '@/lib/db';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

// Use the body so search text never appears in the URL or access logs.
export async function POST(req: Request) {
  return withVisitor(req, async () => {
    const {petId, query, scope} = await req.json().catch(() => ({})) || {};
    const term = typeof query === 'string' ? query.trim() : '';
    const all = scope === 'all' && petId == null;
    if ((!all && (typeof petId !== 'string' || !getPet(petId))) || !term || term.length > 80) {
      return NextResponse.json({error:'请选择伙伴并输入 1 至 80 字'}, {status:400});
    }
    const rows = getDb().prepare(`SELECT m.id, m.session_id, s.pet_id, s.title, m.role, m.speaker_id, m.created_at,
        substr(m.content,max(1,instr(lower(m.content),lower(?))-24),128) AS excerpt
      FROM messages m JOIN sessions s ON s.id=m.session_id
      WHERE ${all ? '(s.pet_id IS NOT NULL OR s.group_ids IS NOT NULL)' : 's.pet_id=?'} AND instr(lower(m.content),lower(?)) > 0
      ORDER BY m.created_at DESC,m.rowid DESC LIMIT 31`).all(...(all ? [term,term] : [term,petId,term]));
    return NextResponse.json({matches:rows.slice(0,30),more:rows.length>30});
  });
}
