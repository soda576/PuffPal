import { NextResponse } from 'next/server';
import { choosePreference, deletePref, setCheckIn, undoChange, updatePref } from '@/lib/memory';
import { validScope } from '@/lib/memory-scope';
import { dayKey } from '@/lib/app-time';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

export async function PATCH(
  req: Request,
  { params }: { params: { code: string } }
) {
  return withVisitor(req, () => handlePatch(req, params.code));
}

async function handlePatch(req: Request, code: string) {
  const body = await req.json().catch(() => null);
  const invalid = () => NextResponse.json({error: '请检查记忆和回访日期'}, {status:400});
  if (!body) return invalid();
  if (body.intent) {
    if (typeof body.petId !== 'string' || !body.petId) return invalid();
    let ok: boolean;
    if (body.intent === 'undo' && typeof body.changeId === 'string') {
      ok = undoChange(body.petId, code, body.changeId);
    } else if (body.intent === 'choose' && typeof body.messageId === 'string' && typeof body.accept === 'boolean') {
      ok = choosePreference(body.petId,code,body.messageId,body.accept);
    } else if (body.intent === 'check-in') {
      const { day, previous, stamp } = body;
      if (!Number.isSafeInteger(stamp) || (previous !== null && typeof previous !== 'string')) return invalid();
      if (day !== null && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < dayKey() ||
          !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day)) return invalid();
      if (body.version!==undefined && !Number.isSafeInteger(body.version)) return invalid();
      if (body.opened && (body.opened!==true || day!==null || !previous || previous>dayKey())) return invalid();
      ok = setCheckIn(body.petId,code,stamp,previous,day,undefined,body.version,body.opened===true);
    } else return invalid();
    return ok ? NextResponse.json({ ok }) :
      NextResponse.json({ error: '这条记忆已变化或暂停，请刷新后再试。' }, {status:409});
  }
  if (body.scope!==undefined && !validScope(body.scope)) return invalid();
  if (body.status!==undefined && !['paused','active'].includes(body.status)) return invalid();
  if (body.content===undefined && body.scope===undefined && body.status===undefined) return invalid();
  if (body.content !== undefined && (typeof body.content !== 'string' || !body.content.trim() || body.content.trim().length > 240)) {
    return NextResponse.json({ error: '记忆内容需要 1 至 240 字' }, { status: 400 });
  }
  const updated = updatePref(code, {
    scope: body.scope,
    content: typeof body.content === 'string' ? body.content.trim() : undefined,
    status: body.status === 'paused' || body.status === 'active' ? body.status : undefined,
  });
  if (!updated) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ ok: true, pref: updated });
}

export async function DELETE(
  req: Request,
  { params }: { params: { code: string } }
) {
  return withVisitor(req, () => handleDelete(params.code));
}

function handleDelete(code: string) {
  const ok = deletePref(code);
  return NextResponse.json({ ok });
}
