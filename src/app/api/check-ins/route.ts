import { withVisitor } from '@/lib/visitor';
import { confirmCheckIn } from '@/lib/check-ins';

export const runtime = 'nodejs';

export async function POST(req:Request) {
  const body=await req.json().catch(()=>null);
  return withVisitor(req,()=>{
    const {status,...result}=confirmCheckIn(body || {});
    return Response.json({...result,ok:status===200},{status});
  });
}
