export type ProviderPreset = {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyHint: string;
  /** 本地模型通常不需要 API Key */
  keyOptional?: boolean;
};

export const CUSTOM_PROVIDER_ID = 'custom';

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    keyHint: '在 platform.deepseek.com 创建 API Key',
  },
  {
    id: 'qwen',
    name: '通义千问（阿里云百炼）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    keyHint: '在阿里云百炼控制台创建 API Key',
  },
  {
    id: 'kimi',
    name: 'Kimi（月之暗面）',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-latest',
    keyHint: '在 platform.moonshot.cn 创建 API Key',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    keyHint: '在 open.bigmodel.cn 创建 API Key',
  },
  {
    id: 'doubao',
    name: '豆包（火山方舟）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-pro-32k-250115',
    keyHint: '在火山方舟控制台创建 API Key，模型名可改为接入点 ID',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
    keyHint: '在 cloud.siliconflow.cn 创建 API Key',
  },
  {
    id: 'ollama',
    name: '本地 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
    keyHint: '本机先运行 ollama pull qwen2.5:7b；无需 API Key',
    keyOptional: true,
  },
  {
    id: 'lmstudio',
    name: '本地 LM Studio',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model',
    keyHint: '在 LM Studio 中启动本地服务；无需 API Key',
    keyOptional: true,
  },
  {
    id: CUSTOM_PROVIDER_ID,
    name: '自定义（OpenAI 兼容）',
    baseUrl: '',
    model: '',
    keyHint: '任何兼容 /chat/completions 的服务都可以',
  },
];

export function providerOf(baseUrl: string): ProviderPreset | undefined {
  const norm = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase();
  const target = norm(baseUrl);
  if (!target) return undefined;
  return PROVIDERS.find((p) => p.id !== CUSTOM_PROVIDER_ID && p.baseUrl && norm(p.baseUrl) === target);
}

/** 本地模型地址（Ollama / LM Studio / 局域网推理服务）通常不需要 API Key。 */
export function isLocalBaseUrl(baseUrl: string): boolean {
  const raw = (baseUrl || '').trim();
  if (!raw) return false;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'http://' + raw);
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]' || h === 'host.docker.internal' || h.endsWith('.local')) {
      return true;
    }
    if (h.startsWith('192.168.') || h.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
  } catch {
    return false;
  }
}

/** 把用户填的地址规范成 .../chat/completions */
export function endpointOf(baseUrl: string): string {
  let b = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!b) b = 'https://api.deepseek.com';
  if (!/^https?:\/\//i.test(b)) b = 'https://' + b;
  if (/\/chat\/completions$/.test(b)) return b;
  try {
    const u = new URL(b);
    if (u.pathname === '/' || u.pathname === '') return b + '/v1/chat/completions';
    return b + '/chat/completions';
  } catch {
    return b + '/v1/chat/completions';
  }
}

// Never forward a saved key when a visitor tests a different service.
export function sameProvider(a: string, b: string): boolean {
  try { return new URL(endpointOf(a)).origin === new URL(endpointOf(b)).origin; }
  catch { return false; }
}

