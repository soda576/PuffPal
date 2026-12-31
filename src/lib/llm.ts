import { getSettings } from './db';
import { endpointOf, isLocalBaseUrl, sameProvider } from './providers';

export type LlmConfig = { baseUrl: string; apiKey: string; model: string };

export type LlmError = { code: string; message: string; hint: string };

export class LlmRequestError extends Error {
  code: string;
  hint: string;
  constructor(e: LlmError) {
    super(e.message);
    this.code = e.code;
    this.hint = e.hint;
  }
}

export { endpointOf, sameProvider } from './providers';

export function envLlmKey(baseUrl: string): string {
  if (!sameProvider(baseUrl, process.env.DUODUO_LLM_BASE_URL || 'https://api.deepseek.com')) return '';
  return (process.env.DUODUO_LLM_API_KEY || '').trim();
}

export function getLlmConfig(): LlmConfig {
  const s = getSettings();
  const local = isLocalBaseUrl(s['llm.baseUrl']);
  return {
    baseUrl: s['llm.baseUrl'],
    apiKey: s['llm.apiKey'] || (local ? '' : envLlmKey(s['llm.baseUrl'])),
    model: s['llm.model'],
  };
}

/** 本地模型免 Key；云端服务必须填 Key。 */
export function needsApiKey(baseUrl: string, apiKey: string): boolean {
  return !apiKey.trim() && !isLocalBaseUrl(baseUrl);
}

/** 线上演示模式：该访客没有填自己的 Key，正在使用部署环境变量里的共享 Key。 */
export function isSharedDemoKey(): boolean {
  const s = getSettings();
  return !s['llm.apiKey'] && Boolean(envLlmKey(s['llm.baseUrl'])) && !isLocalBaseUrl(s['llm.baseUrl']);
}

function classify(status: number, body: string): LlmError {
  const detail = body.slice(0, 300);
  if (status === 401 || status === 403) {
    return {
      code: 'AUTH',
      message: `API Key 无效或没有权限（${status}）`,
      hint: '请到设置页检查 Key 是否填对、是否已过期。',
    };
  }
  if (status === 402) {
    return {
      code: 'BALANCE',
      message: '账户余额不足（402）',
      hint: '请到模型服务商后台充值后再试。',
    };
  }
  if (status === 404) {
    return {
      code: 'NOT_FOUND',
      message: `接口地址或模型名不存在（404）`,
      hint: '检查「接口地址」是否少了 /v1，以及「模型名」是否拼写正确。',
    };
  }
  if (status === 429) {
    return {
      code: 'RATE_LIMIT',
      message: '请求太频繁或超出限额（429）',
      hint: '等几秒再试；如果一直这样，检查账户额度。',
    };
  }
  if (status >= 500) {
    return {
      code: 'SERVER',
      message: `模型服务端错误（${status}）`,
      hint: '通常是对方服务不稳定，稍后重试即可。',
    };
  }
  return {
    code: 'HTTP',
    message: `请求失败（${status}）：${detail}`,
    hint: '检查接口地址与模型名，或稍后重试。',
  };
}

function networkError(e: unknown): LlmError {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    code: 'NETWORK',
    message: `连接不上模型服务：${msg}`,
    hint: '检查网络、接口地址是否正确；如果你在受限网络里，可能需要代理。',
  };
}

export type StreamMeta = { finishReason: string | null; sawDone: boolean; tokens?: {input:number;output:number} };

/** 各厂商明确表示“正常结束”的 finish_reason；未列出的值按中断处理。 */
const VALID_FINISH_REASONS = new Set([
  'stop',
  'end_turn',
  'eos',
  'eos_token',
  'stop_sequence',
  'complete',
  'completed',
  'finished',
]);

export function isValidFinishReason(reason: string | null): boolean {
  if (!reason) return false;
  return VALID_FINISH_REASONS.has(reason.trim().toLowerCase());
}

/** 流式对话：逐段产出文本增量；结束元信息通过 opts.onMeta 回传。 */
export async function* chatStream(
  messages: { role: string; content: string }[],
  cfg: LlmConfig,
  signal?: AbortSignal,
  opts: { idleMs?: number; brief?: boolean; quick?: boolean; onMeta?: (meta: StreamMeta) => void } = {}
): AsyncGenerator<string> {
  if (needsApiKey(cfg.baseUrl, cfg.apiKey)) {
    throw new LlmRequestError({
      code: 'NO_KEY',
      message: '还没有配置 API Key',
      hint: '先到设置页填写 Key 并测试连接。',
    });
  }

  const ctrl = new AbortController();
  let idleTimedOut = false;
  let externallyAborted = signal?.aborted === true;
  const onAbort = () => {
    externallyAborted = true;
    ctrl.abort();
  };
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  const envIdle = Number(process.env.XINLIN_LLM_IDLE_MS);
  const idleMs = Math.max(100, opts.idleMs ?? (Number.isFinite(envIdle) && envIdle > 0 ? envIdle : 30000));
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const touch = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimedOut = true;
      ctrl.abort();
    }, idleMs);
  };
  const clearIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  const abortedError = () => {
    if (idleTimedOut) {
      return new LlmRequestError({
        code: 'TIMEOUT',
        message: '模型响应超时，只收到部分内容',
        hint: '等一会儿再点重试，或到设置里测试连接。',
      });
    }
    if (externallyAborted || signal?.aborted) {
      return new LlmRequestError({ code: 'ABORTED', message: '请求已取消', hint: '' });
    }
    return new LlmRequestError({
      code: 'NETWORK',
      message: '与模型的连接中断',
      hint: '检查网络后重试。',
    });
  };

  const meta: StreamMeta = { finishReason: null, sawDone: false };
  try {
    touch();
    let res: Response;
    try {
      res = await fetch(endpointOf(cfg.baseUrl), {
        redirect: 'error',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey.trim() ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          stream: true,
          ...(sameProvider(cfg.baseUrl,'https://api.deepseek.com') ? {
            stream_options:{include_usage:true},
            ...(cfg.model!=='deepseek-flash' ? {} : opts.quick ? {thinking:{type:'disabled'}} : opts.brief ? {reasoning_effort:'low'} : {}),
          } : {}),
          temperature: 0.8,
        }),
        signal: ctrl.signal,
      });
    } catch (e) {
      if (ctrl.signal.aborted) throw abortedError();
      throw new LlmRequestError(networkError(e));
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new LlmRequestError(classify(res.status, text));
    }
    if (!res.body) throw new LlmRequestError(networkError('响应体为空'));

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    const handleLine = (raw: string): string | null => {
      const line = raw.trim();
      if (!line.startsWith('data:')) return null;
      const data = line.slice(5).trim();
      if (!data) return null;
      if (data === '[DONE]') {
        meta.sawDone = true;
        return null;
      }
      try {
        const json = JSON.parse(data);
        if (Number.isSafeInteger(json.usage?.prompt_tokens) && Number.isSafeInteger(json.usage?.completion_tokens))
          meta.tokens={input:json.usage.prompt_tokens,output:json.usage.completion_tokens};
        const choice = json.choices?.[0];
        const reason = choice?.finish_reason;
        if (typeof reason === 'string' && reason.trim()) meta.finishReason = reason.trim();
        const delta = choice?.delta?.content;
        if (typeof delta === 'string' && delta) return delta;
      } catch {
        // 半包或心跳，忽略
      }
      return null;
    };

    while (true) {
      touch();
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (ctrl.signal.aborted) throw abortedError();
        throw new LlmRequestError(networkError(e));
      }
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });

      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const raw of lines) {
        const delta = handleLine(raw);
        if (delta) yield delta;
      }
    }
    buf += decoder.decode();
    if (buf.trim()) {
      const delta = handleLine(buf);
      if (delta) yield delta;
    }
  } finally {
    clearIdle();
    signal?.removeEventListener('abort', onAbort);
    opts.onMeta?.({ ...meta });
  }
}

/** 非流式补全：用于测试连接和记忆抽取 */
export async function chatComplete(
  messages: { role: string; content: string }[],
  cfg: LlmConfig,
  opts: { maxTokens?: number; temperature?: number; timeoutMs?: number; thinking?: boolean } = {}
): Promise<string> {
  if (needsApiKey(cfg.baseUrl, cfg.apiKey)) {
    throw new LlmRequestError({
      code: 'NO_KEY',
      message: '还没有配置 API Key',
      hint: '先到设置页填写 Key 并测试连接。',
    });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20000);

  let res: Response;
  try {
    res = await fetch(endpointOf(cfg.baseUrl), {
      redirect: 'error',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey.trim() ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        stream: false,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 512,
        // 摘要/抽取/连接测试等工具型调用不需要长思考，关闭思考可避免推理 token 挤占输出
        ...(opts.thinking === false ? { thinking: { type: 'disabled' } } : {}),
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new LlmRequestError(networkError(e));
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new LlmRequestError(classify(res.status, text));
  }

  const json = await res.json();
  return json.choices?.[0]?.message?.content ?? '';
}

/** 测试连接：发一条极短的消息验证地址、Key、模型名 */
export async function testConnection(cfg: LlmConfig) {
  const started = Date.now();
  const reply = await chatComplete(
    [{ role: 'user', content: '回复两个字：你好' }],
    cfg,
    { maxTokens: 300, temperature: 0, timeoutMs: 30000, thinking: false }
  );
  return { ok: true, latencyMs: Date.now() - started, reply: reply.slice(0, 40) };
}
