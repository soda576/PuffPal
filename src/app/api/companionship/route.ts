import { getDb, getPet } from '@/lib/db';
import { memoryEnabled } from '@/lib/memory';
import { changeCare } from '@/lib/companionship';
import { withVisitor } from '@/lib/visitor';

export const runtime='nodejs';

export async function POST(req:Request) {
  const body=await req.json().catch(()=>null);
  const id=body?.petId;
  if (typeof id!=='string' || !id) return Response.json({error:'请选择一位伙伴。'},{status:400});
  return withVisitor(req,()=>getDb().transaction(()=>{
    if (!getPet(id)) return Response.json({error:'伙伴不存在。'},{status:404});
    if (!memoryEnabled(id)) return Response.json({error:'跨会话记忆已暂停。'},{status:409});
    return changeCare(id,body);
  }).immediate());
}
