import { evidenceFor } from '@/lib/reply-trace';
import { withVisitor } from '@/lib/visitor';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export function GET(req:Request,{params}:{params:{id:string}}) {
  return withVisitor(req,()=>{
    const result=evidenceFor(params.id);
    return Response.json(result || {error:'这条回复没有保留依据'},{status:result?200:404,headers:{'Cache-Control':'no-store'}});
  });
}
