import { canNarrateLocally, narrate } from '@/lib/narration';
import { canUseExpressiveVoice } from '@/lib/expressive-voice';
import { ROLE_CARDS } from '@/lib/roles';

export const runtime = 'nodejs';

export async function POST(req:Request) {
  const origin=req.headers.get('origin');
  const host=req.headers.get('host');
  if (!canNarrateLocally(req) || (origin && origin!=='http://'+host && origin!=='https://'+host))
    return Response.json({error:'本机朗读不可用'},{status:403});
  const size=Number(req.headers.get('content-length'));
  if (!req.headers.get('content-type')?.startsWith('application/json') || !size || size>2048)
    return Response.json({error:'朗读格式不正确'},{status:400});
  const body=await req.json().catch(()=>null);
  const role=ROLE_CARDS.find(r=>r.id===body?.roleId);
  const text=typeof body?.text==='string'?body.text.trim():'';
  if (!role || !/[\p{L}\p{N}]/u.test(text) || text.length>100)
    return Response.json({error:'朗读内容不正确'},{status:400});
  try {
    const {data,voice}=await narrate(text,role.id,req.signal,body.expressive===true && canUseExpressiveVoice(req),body.soft===true);
    return new Response(data,{headers:{'Content-Type':'audio/wav','Cache-Control':'no-store','X-PuffPal-Voice':voice}});
  } catch {
    return Response.json({error:'本机语音合成失败'},{status:503});
  }
}
