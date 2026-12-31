export const scopes = ['shared', 'direct', 'private'] as const;
export type MemoryScope = typeof scopes[number];

export function validScope(value: unknown): value is MemoryScope {
  return scopes.some(s => s === value);
}

export function scopeLabel(scope: MemoryScope, name: string) {
  return scope === 'private' ? '仅' + name : scope === 'direct' ? '仅私聊' : '所有伙伴';
}

// Apply the narrowest instruction to the entire turn. Never ask the extractor
// to decide which part of a secret it could share.
export function messageScope(text:string):MemoryScope|'skip' {
  if (/(?:别|不用|不要|不必|不许|无需)(?:把这.{0,6}|帮我|给我|再|长期)?(?:记住|记下|记录|保存|存[进到入在]|写入|加入记忆|记[到入在进]|记[。！!，,\s]|记$)|不留记忆|别存档|不要存|不进记忆/.test(text)) return 'skip';
  // A named recipient (“先别跟小林说”) is still a request to keep this private.
  if (/(?:别|不要|不准|不许|不能)(?:再|去|先)?(?:(?:跟|对|给|向)(?!我)[\p{L}\d·]{1,12}(?:说|提|讲|透露)|(?:告诉|转告|告知)(?!我)[\p{L}\d·]+)/u.test(text)) return 'private';
  if (/只(?:想)?(?:跟你说|告诉你|和你说|让你(?:一个人)?知道|有你(?:一个人)?(?:能|可以)?知道|有你(?:能|可以)看|给你看)|仅你可见|我们(?:俩|两个)?(?:之间)?的秘密|跟你说个秘密|保密|(?:别|不要|不能|不许)让.{1,14}(?:知道|看到|看见|听到)|(?:别|不要|不能|不许)(?:再)?(?:外传|分享|共享|转告|告诉(?:别人|其他|其它)|跟(?:别人|其他|其它))/.test(text)) return 'private';
  if (/仅(?:限)?私聊|只(?:能|在|限)?私聊|(?:别|不|不要|不能|不许)(?:再|发到|放到|放进|在|进|到)?(?:群里|群聊|群中|群)|群(?:里|聊|中).{0,8}(?:别|不要|不能|不许)(?:说|提|讲|分享|聊)/.test(text)) return 'direct';
  return 'shared';
}

// A user can deliberately save a skipped message later. Default to this partner only.
export function quoteScope(text:string):MemoryScope {
  const scope=messageScope(text);
  return scope==='skip'?'private':scope;
}

export function tighterScope(a:MemoryScope,b:MemoryScope) {
  return scopes[Math.max(scopes.indexOf(a),scopes.indexOf(b))];
}
