'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, type PetRow, type GroupRow } from '@/components/sidebar';
import { AVATAR_DEFAULT, CHARACTERS } from '@/lib/pet-catalog';
import { EffectSwitches } from '@/components/effects';
import { PetAvatar, UserAvatar, CharacterArt, PetArtwork } from '@/components/pet';
import { useToast } from '@/components/confirm';
import { ArrowLeft, Database, Download, SlidersHorizontal, UserRound, Shapes } from 'lucide-react';
import { MemoryPanel, useMemoryFeed } from '@/components/memory-panel';
import { CUSTOM_PROVIDER_ID, PROVIDERS, isLocalBaseUrl, providerOf, sameProvider } from '@/lib/providers';

type Cfg = {
  baseUrl: string;
  model: string;
  apiKeyMasked: string;
  hasKey: boolean;
  ownKey?: boolean;
  sharedKey?: boolean;
  freeDailyLimit?: number;
  localNarration?: boolean;
  expressiveVoice?: boolean;
  userName: string;
  memoryEnabled: boolean;
  length: string;
  followup: string;
};

type TestResult =
  | { ok: true; latencyMs: number; reply: string }
  | { ok: false; code?: string; message: string; hint: string };

type SettingsTab = 'profile' | 'model' | 'memory' | 'appearance';

const tabs = [
  {id:'profile', title:'个人资料', icon:UserRound},
  {id:'appearance', title:'外观特效', icon:Shapes},
  {id:'model', title:'模型配置', icon:SlidersHorizontal},
  {id:'memory', title:'记忆与数据', icon:Database},
] as const;
const NO_RECALL: string[] = [];

export default function SettingsPage() {
  const toast = useToast();
  const [pets, setPets] = useState<PetRow[]>([]);
  const [groups,setGroups]=useState<GroupRow[]>([]);
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [providerId, setProviderId] = useState('deepseek');
  const [avatar,setAvatar]=useState<string>(AVATAR_DEFAULT);
  const [userName, setUserName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [nameError, setNameError] = useState('');
  const busyRef = useRef<Record<string, boolean>>({});
  const showError = useCallback((text: string) => setNotice({ tone: 'err', text }), []);

  const [memPetId, setMemPetId] = useState<string | null>(null);
  const [memOn, setMemOn] = useState(true);
  const feed=useMemoryFeed(tab==='memory' ? memPetId : null,null,memOn,false,NO_RECALL);
  useEffect(()=>{
    if (feed.data && !busyRef.current['mem:'+memPetId]) setMemOn(feed.data.enabled);
  },[feed.data,memPetId]);
  const [source, setSource] = useState({pet:'', session:''});
  const [switching, setSwitching] = useState(false);
  const [savedBase, setSavedBase] = useState('');
  const [length, setLength] = useState('medium');
  const [followup, setFollowup] = useState('medium');
  const [loadError, setLoadError] = useState(false);

  const loadPets = useCallback(async () => {
    const res = await fetch('/api/pets', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const r = await res.json();
    setPets(r.pets || []);
    setGroups(r.groups||[]);
    return (r.pets || []) as PetRow[];
  }, []);

  const loadCfg = useCallback(async (petId: string | null, modelOnly = false) => {
    const res = await fetch(`/api/settings${petId ? `?petId=${petId}` : ''}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const r = await res.json();
    setCfg(r);
    setProviderId(providerOf(r.baseUrl)?.id || CUSTOM_PROVIDER_ID);
    setSavedBase(r.baseUrl);
    if (!modelOnly) {
      setAvatar(r.avatar||AVATAR_DEFAULT);
      setUserName(r.userName || '本地用户');
      setMemOn(r.memoryEnabled !== false);
      setLength(r.length || 'medium');
      setFollowup(r.followup || 'medium');
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const list = await loadPets();
        const params = new URLSearchParams(location.search);
        const requested = params.get('pet');
        const target = list.find((p) => p.id === requested)?.id || list[0]?.id || null;
        setMemPetId(target);
        setSource({pet:requested?.startsWith('room-') ? requested : target || '',session:params.get('session') || ''});
        const active = tabs.find(t=>t.id === params.get('tab'));
        if (active) setTab(active.id);
        await loadCfg(target);
      } catch {
        setLoadError(true);
      }
    })();
  }, [loadPets, loadCfg]);

  const markSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const save = async (scope: 'profile' | 'model') => {
    if (!cfg || saving) return;
    const trimmedName = userName.trim();
    if (scope === 'profile' && !trimmedName) {
      setNameError('显示名称不能为空');
      return;
    } else if (nameError) {
      setNameError('');
    }
    const finalName = trimmedName || '本地用户';
    const baseUrl = cfg.baseUrl.trim();
    const model = cfg.model.trim();
    if (scope === 'model') {
      if (!baseUrl || !model) {
        setNotice({ tone: 'err', text: '请填写服务地址和模型名称。' });
        return;
      }
      if (!apiKey.trim() && !(cfg.hasKey && sameProvider(baseUrl,savedBase)) && !isLocalBaseUrl(baseUrl)) {
        setNotice({ tone: 'err', text: '请填写自己的 API Key。' });
        return;
      }
    }
    setSaving(true);
    setNotice(null);
    try {
      const payload: Record<string, unknown> =
        scope === 'profile'
          ? {userName:finalName,avatar,length,followup}
          : { baseUrl, model, apiKey };
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json().catch(() => ({}));
      if (j && j.ok === false) throw new Error('save failed');
      if (scope === 'model') {
        await loadCfg(memPetId,true);
        setApiKey('');
        setTest(null);
      } else {
        setUserName(finalName);
        window.dispatchEvent(new CustomEvent('xinlin:settings-saved', {detail:{userName:finalName,avatar}}));
      }
      markSaved();
      toast('设置已保存');
    } catch {
      setNotice({ tone: 'err', text: '保存失败，设置未生效，请重试。' });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    if (!cfg || testing) return;
    setTesting(true);
    setTest(null);
    setSaved(false);
    try {
      const r = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey }),
      }).then((x) => x.json());
      setTest(r);
    } catch (e) {
      setTest({ ok: false, message: '请求没发出去：' + String(e), hint: '' });
    } finally {
      setTesting(false);
    }
  };

  const switchMemPet = async (id: string) => {
    if (switching || !id || id === memPetId) return;
    setSwitching(true);
    setNotice(null);
    try {
      const res = await fetch('/api/settings?petId=' + encodeURIComponent(id), {cache:'no-store'});
      if (!res.ok) throw new Error();
      const r = await res.json();
      setMemOn(r.memoryEnabled !== false);
      setMemPetId(id);
    } catch { showError('切换宠物失败，请重试。'); }
    finally { setSwitching(false); }
  };

  const toggleMemory = async () => {
    if (!memPetId || switching) return;
    const key = `mem:${memPetId}`;
    if (busyRef.current[key]) return;
    busyRef.current[key] = true;
    setSwitching(true);
    const next = !memOn;
    setMemOn(next);
    setNotice(null);
    try {
      const r = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId: memPetId, memoryEnabled: next }),
      });
      if (!r.ok) throw new Error(String(r.status));
      await feed.load();
      toast(next ? '已加入共享记忆' : '已暂停共享记忆');
    } catch {
      setMemOn(!next);
      showError('记忆开关没保存成功，请重试。');
    } finally {
      delete busyRef.current[key];
      setSwitching(false);
    }
  };

  if (!cfg) return <main className="stub">{loadError ? <div>设置加载失败。<button className="btn-outline" onClick={() => location.reload()}>重试</button> <a href="/">返回聊天</a></div> : '加载中…'}</main>;

  const back = '/?' + new URLSearchParams(source);
  const changingProvider = !sameProvider(cfg.baseUrl, savedBase);
  const switchTab = (id: SettingsTab) => {
    setTab(id); setTest(null); setNotice(null); setSaved(false);
    const url = new URL(location.href);
    url.searchParams.set('tab',id);
    history.replaceState({},'',url);
  };
  const currentProvider = PROVIDERS.find((p) => p.id === providerId);

  return (
    <div className="layout settings-page">
      <Sidebar active="settings" pets={pets} groups={groups} currentPetId={source.pet} currentSessionId={source.session} />

      <main className="main-col">
        <div className="settings-card">
          <nav className="settings-nav" aria-label="设置">
            <h2>设置</h2>
            {tabs.map(({id, title, icon:Icon}) => <button key={id} className={'nav-item' + (tab === id ? ' on' : '')}
              aria-current={tab === id ? 'page' : undefined} onClick={() => switchTab(id)}>
              <Icon size={17}/>{title}
            </button>)}
          </nav>
          <div key={tab} className="settings-body">
            <header className="page-head">
              <h1>{tabs.find(t=>t.id===tab)?.title}</h1>
              <a className="page-back" href={back}><ArrowLeft size={15}/>返回聊天</a>
            </header>
            {notice && (
              <div className={'status ' + (notice.tone === 'ok' ? 'ok' : 'err')} role={notice.tone === 'err' ? 'alert' : 'status'} style={{ marginBottom: 14 }}>
                {notice.text}
              </div>
            )}
            {tab === 'profile' && (
              <>
                <section className="settings-section">
                  <div className="profile-person">
                    <UserAvatar pets={pets} avatar={avatar}/>
                    <label>显示名称
                      <input className="form-input" value={userName} maxLength={36} aria-invalid={Boolean(nameError)}
                        onChange={e => { setUserName(e.target.value); setNameError(''); setSaved(false); }}/>
                    </label>
                  </div>
                  {nameError && <div className="field-error" role="alert">{nameError}</div>}
                  <div className="profile-picks">
                    <h3>我的头像</h3>
                    <div className="avatar-picks" role="group" aria-label="默认头像">
                      {CHARACTERS.map(c=><button key={c.id} aria-label={c.title+'头像'} title={c.title} aria-pressed={avatar===c.id}
                        onClick={()=>{setAvatar(c.id); setSaved(false);}}><CharacterArt id={c.id} expr={c.id===AVATAR_DEFAULT?'wink':undefined}/></button>)}
                    </div>
                    <small>跟随宠物</small>
                    <div className="avatar-follows" role="group" aria-label="使用宠物头像">
                      {pets.map(p=><button key={p.id} aria-pressed={avatar===p.id}
                        onClick={()=>{setAvatar(p.id);setSaved(false);}}><PetAvatar pet={p} size="sm"/>{p.name}</button>)}
                    </div>
                  </div>
                  <div className="profile-language">界面语言<span>简体中文</span></div>
                </section>
                <section className="settings-section">
                  <h3>对话习惯</h3>
                  <div className="preference-row"><span>回复长度</span><div role="group" aria-label="回复长度">
                    {[['short','简短'],['medium','适中'],['long','详细']].map(([id,label]) =>
                      <button key={id} aria-pressed={length===id} onClick={()=>{setLength(id); setSaved(false);}}>{label}</button>)}
                  </div></div>
                  <div className="preference-row"><span>提问频率</span><div role="group" aria-label="提问频率">
                    {[['low','少问'],['medium','适中'],['high','多问']].map(([id,label]) =>
                      <button key={id} aria-pressed={followup===id} onClick={()=>{setFollowup(id); setSaved(false);}}>{label}</button>)}
                  </div></div>
                </section>
                <div className="settings-actions">
                  <button className="btn-primary" onClick={() => save('profile')} disabled={saving}>{saving ? '保存中…' : saved ? '已保存' : '保存更改'}</button>
                </div>
              </>
            )}

            {tab==='appearance' && <section className="settings-section">
              <div className="effect-demo">
                <PetArtwork live pet={pets.find(p=>p.id===source.pet)}/>
              </div>
              <EffectSwitches localNarration={cfg.localNarration} expressiveVoice={cfg.expressiveVoice}/>
            </section>}
            {tab === 'model' && (
              <>
                <section className="settings-section model-options">

                <label htmlFor="setting-0" className="form-label">模型服务</label>
                <select
                  id="setting-0" className="form-input"
                  value={providerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setProviderId(id);
                    const p = PROVIDERS.find((x) => x.id === id);
                    if (p && p.id !== CUSTOM_PROVIDER_ID) {
                      setCfg({ ...cfg, baseUrl: p.baseUrl, model: p.model });
                      setApiKey('');
                      setTest(null);
                      setSaved(false);
                    }
                  }}
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                {currentProvider && currentProvider.id !== CUSTOM_PROVIDER_ID && (
                  <div className="form-note" style={{ marginTop: 6 }}>{currentProvider.keyHint}</div>
                )}

                <label htmlFor="setting-1" className="form-label" style={{ marginTop: 14 }}>服务地址</label>
                <input
                  id="setting-1" className="form-input"
                  value={cfg.baseUrl}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCfg({ ...cfg, baseUrl: v });
                    setProviderId(providerOf(v)?.id || CUSTOM_PROVIDER_ID);
                    if (!sameProvider(v, cfg.baseUrl)) setApiKey('');
                    setTest(null);
                    setSaved(false);
                  }}
                />

                <label htmlFor="setting-2" className="form-label">API Key</label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    id="setting-2" className="form-input"
                    type="password"
                    style={{ flex: 1 }}
                    placeholder={
                      currentProvider?.keyOptional
                        ? '本地模型无需填写'
                        : cfg.ownKey && !changingProvider
                          ? '已配置，留空不修改'
                          : cfg.sharedKey
                            ? '填写自己的 API Key'
                            : '填写 API Key'
                    }
                    value={apiKey}
                    onChange={(e) => { setApiKey(e.target.value); setTest(null); setSaved(false); }}
                  />

                </div>

                <label htmlFor="setting-3" className="form-label">模型名称</label>
                <input
                  id="setting-3" className="form-input"
                  value={cfg.model}
                  onChange={(e) => { setCfg({ ...cfg, model: e.target.value }); setTest(null); setSaved(false); }}
                />

                {changingProvider && cfg.ownKey && <p className="form-note">保存新服务地址将移除原服务的密钥。切换到其他云端服务需要填写对应的密钥。</p>}
                {cfg.sharedKey && !changingProvider && (
                  <div className="form-note" style={{ marginTop: 8 }}>
                    演示版每天可免费对话 {cfg.freeDailyLimit ?? 30} 条。使用自己的密钥后，费用及额度以模型服务商的规则为准。
                  </div>
                )}

                </section>
                {test && (
                  <div className={'status ' + (test.ok ? 'ok' : 'err')} style={{ marginTop: 8 }}>
                    {test.ok ? (
                      <>连接成功 · {test.latencyMs} ms · 「{test.reply}」</>
                    ) : (
                      <>
                        <div>{test.message}</div>
                        {test.hint && <div>{test.hint}</div>}
                      </>
                    )}
                  </div>
                )}

                <div className="settings-actions">
                  <button className="btn-outline" onClick={runTest} disabled={testing}>
                    {testing ? '测试中…' : '测试连接'}
                  </button>
                  <button className="btn-primary" onClick={() => save('model')} disabled={saving}>{saving ? '保存中…' : saved ? '已保存' : '保存配置'}</button>
                </div>
              </>
            )}

            {tab === 'memory' && (
              <>
                <section className="settings-section">
                  <label className="memory-actor">当前伙伴
                    <select value={memPetId || ''} disabled={switching} onChange={e=>switchMemPet(e.target.value)}>
                      {pets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                  {memPetId && <MemoryPanel key={memPetId} petId={memPetId}
                    petName={pets.find(p=>p.id===memPetId)?.name || ''} sessionId={null} feed={feed}
                    enabled={memOn} initialNote={null} recalled={NO_RECALL} onToggle={toggleMemory}/>}
                </section>
                <section className="settings-section data-export">
                  <div><h3>数据备份</h3><p className="form-note">包含宠物、聊天、记忆和心情。文件含有私人对话，请妥善保管。</p></div>
                  <a className="btn-outline" href="/api/export"><Download size={16}/>导出数据</a>
                </section>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
