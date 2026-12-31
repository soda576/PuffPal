import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/db';
import { envLlmKey, sameProvider, LlmRequestError, needsApiKey, testConnection } from '@/lib/llm';
import { withVisitor } from '@/lib/visitor';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  return withVisitor(req, () => handlePost(req));
}

async function handlePost(req: Request) {
  const body = await req.json().catch(() => ({}));
  const saved = getSettings();

  const baseUrl = (body.baseUrl || saved['llm.baseUrl'] || '').trim();
  const savedKey = sameProvider(baseUrl, saved['llm.baseUrl']) ? saved['llm.apiKey'] : '';
  const cfg = {
    baseUrl,
    model: (body.model || saved['llm.model'] || '').trim(),
    apiKey:
      (typeof body.apiKey === 'string' && body.apiKey.trim() && !body.apiKey.includes('••••')
        ? body.apiKey.trim()
        : savedKey || envLlmKey(baseUrl)) || '',
  };

  if (needsApiKey(cfg.baseUrl, cfg.apiKey)) {
    return NextResponse.json(
      {
        ok: false,
        code: 'NO_KEY',
        message: '还没有填写 API Key',
        hint: '把模型服务商给你的 Key 粘贴进来，再点测试。',
      },
      { status: 400 }
    );
  }

  try {
    const result = await testConnection(cfg);
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof LlmRequestError) {
      return NextResponse.json(
        { ok: false, code: e.code, message: e.message, hint: e.hint },
        { status: 200 }
      );
    }
    return NextResponse.json(
      { ok: false, code: 'UNKNOWN', message: '测试失败：' + String(e), hint: '稍后重试。' },
      { status: 200 }
    );
  }
}
