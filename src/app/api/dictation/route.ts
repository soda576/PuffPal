import { NextResponse } from 'next/server';
import { canDictateLocally, transcribe } from '@/lib/dictation';

export const runtime = 'nodejs';

// 60 seconds of mono 16 kHz float PCM. Never write a recording into a conversation or to disk.
const maxBytes = 60 * 16000 * 4;
export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (!canDictateLocally(req) || (origin && origin !== 'http://' + req.headers.get('host') && origin !== 'https://' + req.headers.get('host'))) {
    return NextResponse.json({ error:'本机语音不可用' }, { status:403 });
  }
  const size = Number(req.headers.get('content-length'));
  if (req.headers.get('content-type') !== 'application/octet-stream' || !size || size > maxBytes || size % 4) {
    return NextResponse.json({ error:'录音格式或时长不正确' }, { status:400 });
  }
  const samples = new Float32Array(await req.arrayBuffer());
  if (samples.byteLength !== size || samples.some(v=>!Number.isFinite(v) || Math.abs(v)>2)) {
    return NextResponse.json({ error:'录音无效' }, { status:400 });
  }
  if (samples.length < 2400 || !samples.some(v=>Math.abs(v)>.003)) {
    return NextResponse.json({ text:'' });
  }
  try {
    const text = await transcribe(samples);
    return NextResponse.json({ text }, { headers:{'Cache-Control':'no-store'} });
  } catch {
    return NextResponse.json({ error:'本机转写失败，请检查语音组件' }, { status:503 });
  }
}
