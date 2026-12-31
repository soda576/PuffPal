import { NextResponse } from 'next/server';
import { exportAll } from '@/lib/memory';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 导出当前访客的全部本地数据，用于换机迁移或备份 */
export async function GET(req: Request) {
  return withVisitor(req, () => handleGet());
}

function handleGet() {
  const data = exportAll();
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="PuffPal-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    },
  });
}
