'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent, type AnimationEvent as ReactAnimationEvent } from 'react';
import { PetArtwork, PetAvatar, MoodSticker, MOODS, moodLabel, characterOf, type Expression } from '@/components/pet';
import { normalizeExpression, artworkId } from '@/lib/pet-catalog';
import { responseFor } from '@/lib/reaction';
import { PetCreator, type NewPet } from '@/components/pet-creator';
import { AppearanceControls } from '@/components/appearance-controls';
import { useNarration } from '@/components/narration';
import { useDictation } from '@/components/dictation';
import { useEffects } from '@/components/effects';
import { usePetSound } from '@/components/pet-sound';
import { STYLE_PRESETS, COMMON_STYLES, roleCard, type StyleId } from '@/lib/roles';
import { useConfirm, useToast } from '@/components/confirm';
import { Sidebar, loadSessions, type Session, type GroupRow, type PetRow } from '@/components/sidebar';
import { messageScope, quoteScope, scopeLabel, type MemoryScope } from '@/lib/memory-scope';
import { circleInvite, planTurn, type ReplyMode } from '@/lib/room-turn';
import { GroupCreator, GroupDetails, GroupStage } from '@/components/group-chat';
import { RolePanel } from '@/components/role-panel';
import { ArrowUp, AtSign, BookHeart, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Menu, Square, SquarePen, SlidersHorizontal, UsersRound, Volume2, VolumeX, X } from 'lucide-react';
import { HistoryMenu } from '@/components/history-menu';
import { Transcript, type Msg } from '@/components/transcript';
import { MemoryPanel, MemoryPreview, useMemoryFeed } from '@/components/memory-panel';
import { CalendarAction } from '@/components/check-in-draft';
import { CheckInCard } from '@/components/memory-events';
import { BondPanel, greetingFor } from '@/components/bond-panel';
import { Visit } from '@/components/visit';
import { dayKey } from '@/lib/app-time';
import type { Pref } from '@/lib/memory';
import { TapAccent } from '@/components/tap-accent';
import { ExpressionWheel } from '@/components/expression-wheel';
import type { Pet } from '@/lib/db';

type Err = { code: string; message: string; hint: string } | null;
type SessionError = {
  code: string;
  message: string;
  hint: string;
  retry?: { mode: 'send' | 'resend'; content: string; userMessageId?: string };
};
type Live = { requestId: string; petId: string; sessionId: string; text: string; thinking: boolean; subdued: boolean; speakerId?:string; question:string };
const NO_RECALL: string[] = [];
type PanelView = 'main' | 'identity' | 'role' | 'style' | 'memory' | 'bond';

const VISIBLE_STYLES = [...COMMON_STYLES, 'gentle', 'sharp', 'grumpy', 'custom'] as StyleId[];
const ROW_KEY: Record<string, string> = { roleId: 'role_id', characterId: 'character_id', callMe: 'call_me' };

type LookKey = 'center' | 'up' | 'down' | 'left' | 'right';
type Pose = 'idle' | 'jump' | 'nod' | 'tilt' | 'tap' | 'lift' | 'bow' | 'nodsoft' | 'ack' | 'bowlight';

const STYLE_UI_DESC: Record<StyleId, string> = {
  lively: '说话轻快，愿意接梗',
  quiet: '安静听你说，少追问',
  calm: '帮你理清事情的先后',
  melancholy: '说话含蓄，愿意陪你停一停',
  gentle: '语气柔和，不急着给建议',
  sharp: '反应快，会调侃事情本身',
  grumpy: '吐槽有劲，始终站在你这边',
  custom: '用你自己的话告诉它怎么陪你',
};

const LOOK: Record<LookKey, { x: number; y: number }> = {
  center: { x: 0, y: 0 },
  up: { x: 0, y: -7 },
  down: { x: 0, y: 5 },
  left: { x: -7, y: 0 },
  right: { x: 7, y: 0 },
};

function newRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type ReqMotion = {
  sid: string;
  requestId: string;
  petId: string;
  startedAt: number;
  firstTokenAt: number;
  sawFirstToken: boolean;
  waitTimer: number | null;
  slowTimer: number | null;
  lastSentenceAt: number;
  sentenceCount: number;
  scanNext: number;
};

const NEGATIVE_MOODS = ['sad', 'anxious', 'angry', 'tired'];
const DRAFT_STORE_PREFIX = 'xinlin:draft:v1:';
function draftStorageKey(petId: string, sid: string) {
  return `${DRAFT_STORE_PREFIX}${petId}:${sid}`;
}
function readStoredDraft(petId: string, sid: string): string {
  try {
    return window.sessionStorage.getItem(draftStorageKey(petId, sid)) || '';
  } catch {
    return '';
  }
}
function writeStoredDraft(petId: string, sid: string, value: string) {
  try {
    const key = draftStorageKey(petId, sid);
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch {
    // 会话级存储不可用时至少保留当前页内存草稿
  }
}
function removeStoredSessionDraft(petId: string, sid: string) {
  try {
    window.sessionStorage.removeItem(draftStorageKey(petId, sid));
  } catch {
    // 忽略
  }
}
function removeStoredPetDrafts(petId: string) {
  try {
    const prefix = `${DRAFT_STORE_PREFIX}${petId}:`;
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(prefix)) window.sessionStorage.removeItem(key);
    }
  } catch {
    // 忽略
  }
}

/** 句界扫描：忽略 URL 内部与小数点，只在句号/问号/叹号/分号/换行处返回边界。 */
function findSentenceBoundary(text: string, from: number): { end: number } | null {
  const urls: Array<[number, number]> = [];
  const re = /(?:https?:\/\/|www\.)[^\s，。！？；、]*/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) urls.push([m.index, m.index + m[0].length]);
  for (let i = Math.max(0, from); i < text.length; i += 1) {
    const ch = text[i];
    if (urls.some(([a, b]) => i >= a && i < b)) continue;
    if ('。！？；!?\n'.includes(ch)) return { end: i + 1 };
    if (ch === '.') {
      const prev = text[i - 1];
      const next = text[i + 1];
      const decimal = Boolean(prev && /\d/.test(prev) && next && /\d/.test(next));
      const boundary = next === undefined || /\s/.test(next) || /[\u4e00-\u9fff]/.test(next);
      if (!decimal && boundary) return { end: i + 1 };
    }
  }
  return null;
}

/** 按消息 ID 合并完成事件：保留正式消息字段，仅消除同一请求的临时重复项。 */
function mergeDoneMessages(
  list: Msg[],
  opts: { tempId: string; realUserId?: string | null; assistantId?: string; finalText: string; speakerId?:string }
): Msg[] {
  let next = list.filter((m) => !m.interrupted);
  const tempIdx = next.findIndex((m) => m.id === opts.tempId);
  const realIdx = opts.realUserId ? next.findIndex((m) => m.id === opts.realUserId) : -1;
  if (opts.realUserId) {
    if (tempIdx >= 0 && realIdx >= 0 && tempIdx !== realIdx) {
      const keepIdx = Math.min(tempIdx, realIdx);
      const realItem = next[realIdx];
      const merged: Msg = { ...realItem, id: opts.realUserId, pending: false, keepIfMissing: true };
      const out: Msg[] = [];
      next.forEach((m, i) => {
        if (i === keepIdx) out.push(merged);
        if (i !== tempIdx && i !== realIdx) out.push(m);
      });
      next = out;
    } else if (tempIdx >= 0) {
      next = next.map((m, i) => (i === tempIdx ? { ...m, id: opts.realUserId!, pending: false, keepIfMissing: true } : m));
    } else if (realIdx >= 0) {
      next = next.map((m, i) => (i === realIdx ? { ...m, pending: false, keepIfMissing: true } : m));
    }
  } else if (tempIdx >= 0) {
    next = next.map((m, i) => (i === tempIdx ? { ...m, pending: false, keepIfMissing: true } : m));
  }
  if (opts.assistantId) {
    const existIdx = next.findIndex((m) => m.id === opts.assistantId);
    if (existIdx >= 0) {
      next = next.map((m, i) => (i === existIdx ? { ...m, content: opts.finalText, keepIfMissing: true, pending: false } : m));
    } else {
      next = [...next, {
        id: opts.assistantId,
        speaker_id:opts.speakerId,
        tracked:true,
        role: 'assistant',
        content: opts.finalText,
        keepIfMissing: true,
        created_at: Date.now(),
      }];
    }
  }
  return next;
}

export default function ChatPage() {
  const [pets, setPets] = useState<PetRow[]>([]);
  const [groups,setGroups]=useState<GroupRow[]>([]);
  const [newGroup,setNewGroup]=useState(false);
  const [targetId,setTargetId]=useState<string>();
  const [replyModes,setReplyModes]=useState<Record<string,ReplyMode>>({});
  const [savingRoom,setSavingRoom]=useState(false);
  const [currentPetId, setCurrentPetId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messagesBySession, setMessagesBySession] = useState<Record<string, Msg[]>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [liveBySession, setLiveBySession] = useState<Record<string, Live>>({});
  const [errorsBySession, setErrorsBySession] = useState<Record<string, SessionError>>({});
  const [moodBySession, setMoodBySession] = useState<Record<string, string | null>>({});
  const [opening, setOpening] = useState(false);
  const [focusThread,setFocusThread]=useState<string|null>(null);
  const [loadError, setLoadError] = useState('');
  const [moodOpen, setMoodOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [preview,setPreview] = useState<Partial<Pet>|null>(null);
  const [initialGroup,setInitialGroup] = useState<string|null>(null);
  const effects=useEffects();
  const [appearanceOpen, setAppearanceOpen] = useState(true);
  const [drawerMode, setDrawerMode] = useState(false);
  const desktopOpenRef = useRef(true);
  const [panelView, setPanelView] = useState<PanelView>('main');
  const [draftName, setDraftName] = useState('');
  const [draftPersona, setDraftPersona] = useState('');
  const [presetKey, setPresetKey] = useState('gentle');
  const [localNarration,setLocalNarration] = useState(false);
  const [localDictation,setLocalDictation] = useState<boolean|null>(null);
  const [memOn, setMemOn] = useState(true);
  const [checkIn,setCheckIn]=useState<{code:string; stamp:number}>();
  const [memorySource, setMemorySource] = useState<{content: string; sourceMessageId: string; scope: MemoryScope} | null>(null);
  const [recallBySession, setRecallBySession] = useState<Record<string, string[]>>({});
  const [historyCursor, setHistoryCursor] = useState<Record<string, string | null>>({});
  const [newerCursor,setNewerCursor] = useState<string | null>(null);
  const [highlight,setHighlight] = useState<string | null>(null);
  const locateRef = useRef<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState<'before'|'after'|null>(null);
  const historyAnchor = useRef<{ sid: string; height: number } | null>(null);
  const saveQueue = useRef<Record<string, Promise<void>>>({});
  const [savedTip, setSavedTip] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [newPetOpen, setNewPetOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [look, setLook] = useState<LookKey>('center');
  const [blink, setBlink] = useState(false);
  const [pose, setPose] = useState<Pose>('idle');
  const [pulse, setPulse] = useState(false);
  const [micro, setMicro] = useState<'none' | 'sway' | 'stretch' | 'peek'>('none');
  const [reaction, setReaction] = useState<Expression | null>(null);
  const reactionTimer = useRef<number | null>(null);
  const [patting, setPatting] = useState(false);
  const [entering, setEntering] = useState(false);
  const [hearts, setHearts] = useState(0);
  const [tapKey, setTapKey] = useState(0);
  const tiltRef = useRef<HTMLSpanElement>(null);
  const gazeTimer = useRef(0);
  const [sparkle, setSparkle] = useState(0);
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [nameError, setNameError] = useState('');
  const clickTimer = useRef<number | null>(null);
  const dragFrom = useRef<{ x: number; y: number; lastX: number; distance: number; rubbed: boolean } | null>(null);
  const pointerMovedRef = useRef(false);
  const lastMicroRef = useRef<'none' | 'sway' | 'stretch' | 'peek'>('none');
  const nearBottomRef = useRef(true);
  const lastSidRef = useRef<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const newSessionBusyRef = useRef<Record<string, boolean>>({});
  const confirm = useConfirm();
  const toast = useToast();
  const actionTimers = useRef<number[]>([]);
  const poseLock = useRef(false);
  const reducedMotion = useRef(false);
  const pageHidden = useRef(false);
  const wasTyping = useRef(false);
  const reqMotionRef = useRef<Record<string, ReqMotion>>({});
  const motionTokenRef = useRef(0);
  const nodTokenRef = useRef(0);
  const nodTimerRef = useRef<number | null>(null);
  const poseRef = useRef<Pose>('idle');
  const idleResumeAtRef = useRef(0);
  const quietRole = useRef(false);
  const negativeMoodRef = useRef(false);
  const draftsRef = useRef<Record<string, string>>({});
  const confirmedPetsRef = useRef<Record<string, Pet>>({});
  const confirmedSeqRef = useRef<Record<string, number>>({});
  const panelRef = useRef<HTMLElement>(null);
  const greeted = useRef<string>('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const appearanceToggleRef = useRef<HTMLButtonElement>(null);
  const saveSeq = useRef<Record<string, number>>({});

  /* 归属与竞态守卫 */
  const curPetRef = useRef<string | null>(null);
  const curSidRef = useRef<string | null>(null);
  const openSeqRef = useRef(0);
  const msgSeqRef = useRef<Record<string, number>>({});
  const petSettingsSeq = useRef(0);
  const requestIdRef = useRef<Record<string, string>>({});
  const abortRef = useRef<Record<string, AbortController>>({});
  const busyRef = useRef<Record<string, boolean>>({});
  const deletedSessionsRef = useRef<Set<string>>(new Set());
  const messagesBySessionRef = useRef<Record<string, Msg[]>>({});
  messagesBySessionRef.current = messagesBySession;

  const currentPet = pets.find((p) => p.id === currentPetId) || null;
  const group=groups.find(g=>g.id===currentPetId);
  const members=useMemo(()=>group?.members.map(id=>pets.find(p=>p.id===id)).filter((p):p is PetRow=>!!p) || [],[group,pets]);
  const archived=!!group && members.length<2;
  const target=members.find(p=>p.id===targetId);
  const displayedPet = currentPet && preview ? {...currentPet,...preview} : currentPet;
  const currentArt = artworkId(displayedPet?.character_id);
  const currentRole = roleCard(currentPet?.role_id);
  quietRole.current = ['quiet','calm','melancholy'].includes(currentRole.defaultStyle);
  const selectedExpr: Expression = normalizeExpression(currentPet?.expression);
  const messages = currentId ? messagesBySession[currentId] || [] : [];
  const live = currentId ? liveBySession[currentId] : undefined;
  const speaker=group ? members.find(p=>p.id===live?.speakerId) : currentPet;
  const liveText = live?.text || '';
  const currentThinking = Boolean(live?.thinking);
  const streaming = Boolean(live);
  const currentError = currentId && !archived && !newerCursor ? errorsBySession[currentId] || null : null;
  const input = currentId ? drafts[currentId] || '' : '';
  const turnScope=memOn && !group && input ? messageScope(input) : 'shared';
  const mode=group ? replyModes[group.id] || 'chat' : 'auto';
  const proposed=group && !streaming && input.trim() && !archived
    ? planTurn(members,input,mode,target?.id,[...messages].reverse().find(m=>m.speaker_id && !m.interrupted)?.speaker_id||undefined,
      messages.filter(m=>m.role==='user'))
    : undefined;
  const updateDraft = (text:string) => {
    const sid=curSidRef.current, pet=curPetRef.current;
    if (!sid || !pet) return;
    setDrafts(prev=>({...prev,[sid]:text}));
    writeStoredDraft(pet,sid,text);
  };
  const naturalVoice=localNarration && effects.naturalVoice;
  const narration=useNarration(currentId,effects.readAloud,naturalVoice,effects.expressiveVoice);
  const interrupt=()=>{
    narration.stop();
    const request=currentId && requestIdRef.current[currentId];
    if (request) abortRef.current[request]?.abort('interrupt');
  };
  useEffect(()=>{
    if (!group || !currentId) return;
    const id=currentId;
    const pause=()=>abortRef.current[requestIdRef.current[id]]?.abort('interrupt');
    const hide=()=>{if (document.hidden) pause();};
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape' && !e.isComposing && !document.querySelector('dialog[open]')) pause();};
    window.addEventListener('keydown',esc);
    document.addEventListener('visibilitychange',hide);
    return ()=>{window.removeEventListener('keydown',esc);document.removeEventListener('visibilitychange',hide);pause();};
  },[group?.id,currentId]);
  const voice=useDictation(opening || loadError || newerCursor || archived ? null : currentId, localDictation, text=>{
    if (!currentId || currentId!==curSidRef.current || currentPetId!==curPetRef.current) return;
    updateDraft((draftsRef.current[currentId]||'')+text);
    taRef.current?.focus();
  },{pause:effects.pause,interrupt});
  const sound=usePetSound(effects.sound && !voice.active && !narration.speaker && !narration.preparing, currentRole.id);
  const recalled = currentId ? recallBySession[currentId] || NO_RECALL : NO_RECALL;
  const feed=useMemoryFeed(currentId && currentPet ? currentPetId : null,currentId,memOn,streaming,recalled);
  useEffect(()=>{
    if (!feed.data || busyRef.current['mem:'+currentPetId]) return;
    setMemOn(feed.data.enabled);
    if (!feed.data.enabled) setCheckIn(undefined);
  },[feed.data,currentPetId]);
  const shared=useMemo(()=>memOn && feed.data?.enabled
    ? feed.data.prefs.filter(n=>n.status==='active' && !n.source_paused && (n.scope!=='private'||n.pet_id===currentPetId))
    : [],[memOn,feed.data,currentPetId]);
  const notes=useMemo(()=>shared.filter(n=>n.pet_id===currentPetId),[shared,currentPetId]);
  const receipts=useMemo(()=>{
    const map=new Map<string,Pref[]>();
    for(const note of shared) {
      const id=note.source_message_id;
      if(note.change_id && id && note.source_session_id===currentId) map.set(id,[...(map.get(id)||[]),note]);
      const pending=note.pending_message_id;
      if(pending) map.set(pending,[...(map.get(pending)||[]),note]);
    }
    return map;
  },[shared,currentId]);
  const selectedCheckIn=checkIn && notes.find(n=>n.code===checkIn.code && n.updated_at===checkIn.stamp);
  const preference=memOn && feed.data?.enabled ? feed.data.care?.preference : undefined;
  const greeting=memOn && feed.data?.enabled ? greetingFor(currentRole,feed.data.bond,currentPet?.call_me,preference) : currentRole.greeting;
  const starter=preference==='listen'?'先听我说说':preference==='solve'?'我想跟你商量一件事':currentRole.starter;
  const mood = currentId ? moodBySession[currentId] ?? null : null;
  // A subdued response lasts for this turn only and does not log a mood on the user's behalf.
  const negativeMood = Boolean(live?.subdued || (mood && NEGATIVE_MOODS.includes(mood)));
  negativeMoodRef.current = negativeMood;
  poseRef.current = pose;
  draftsRef.current = drafts;
  const speakingExpr = liveText && negativeMood ? 'calm' : selectedExpr;
  const stageExpr: Expression = normalizeExpression(voice.state==='listening' ? 'focused' : currentThinking || voice.state==='decoding' ? 'thinking' : patting ? (negativeMood ? 'calm' : 'happy') : preview?.expression ?? reaction ?? speakingExpr);
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      actionTimers.current = actionTimers.current.filter(t => t !== id);
      fn();
    }, ms);
    actionTimers.current.push(id);
    return id;
  }, []);
  // Temporary reactions never overwrite the selected appearance or the user's mood.
  const reactBriefly = (expression: Expression | null, ms = 1700) => {
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setReaction(expression);
    if (expression) reactionTimer.current = later(() => setReaction(null), ms);
  };
  const clearActions = useCallback(() => {
    actionTimers.current.forEach((id) => clearTimeout(id));
    actionTimers.current = [];
  }, []);
  const resetTilt = useCallback(() => {
    window.clearTimeout(gazeTimer.current);
    const el = tiltRef.current;
    if (!el) return;
    ['--tx', '--ty', '--rx', '--ry', '--sc', '--gx', '--gy'].forEach((k) => el.style.removeProperty(k));
  }, []);
  const clearRequestTimers = useCallback(() => {
    Object.values(reqMotionRef.current).forEach((m) => {
      if (m.waitTimer) { clearTimeout(m.waitTimer); m.waitTimer = null; }
      if (m.slowTimer) { clearTimeout(m.slowTimer); m.slowTimer = null; }
    });
  }, []);
  const resetMotion = useCallback(() => {
    clearActions();
    setReaction(null);
    setTapKey(0);
    motionTokenRef.current += 1;
    nodTokenRef.current = 0;
    if (nodTimerRef.current) { clearTimeout(nodTimerRef.current); nodTimerRef.current = null; }
    if (clickTimer.current) { clearTimeout(clickTimer.current); clickTimer.current = null; }
    dragFrom.current = null;
    setLook('center'); setBlink(false); setPose('idle'); setMicro('none'); setPatting(false);
    setHearts(0); setSparkle(0); setPulse(false); setBubble(null); setEntering(false);
    poseLock.current = false; wasTyping.current = false;
    resetTilt();
  }, [clearActions, clearRequestTimers, resetTilt]);

  /** 结束当前一次性动作（点头/句间低头）：只允许当前动作令牌结束，旧定时器不能复位新动作。 */
  const finishOneShot = useCallback((token: number) => {
    if (!token || nodTokenRef.current !== token) return;
    nodTokenRef.current = 0;
    if (nodTimerRef.current) { clearTimeout(nodTimerRef.current); nodTimerRef.current = null; }
    poseLock.current = false;
    setPose('idle');
    setLook('center');
  }, []);
  /** 启动一次性屏幕动作（nod / bowlight 等），返回令牌；优先由 animationend 结束，超时兜底。 */
  const startOneShot = useCallback((next: Pose, duration: number, opts?: { look?: LookKey | null; extra?: number }) => {
    setMicro('none');
    setPatting(false);
    setHearts(0);
    const token = ++motionTokenRef.current;
    nodTokenRef.current = token;
    if (nodTimerRef.current) clearTimeout(nodTimerRef.current);
    poseLock.current = true;
    if (opts?.look) setLook(opts.look);
    const begin = () => {
      if (nodTokenRef.current !== token) return;
      setPose(next);
    };
    if (poseRef.current !== 'idle') {
      setPose('idle');
      requestAnimationFrame(begin);
    } else {
      begin();
    }
    nodTimerRef.current = window.setTimeout(() => finishOneShot(token), duration + (opts?.extra ?? 40));
    return token;
  }, [finishOneShot]);

  /* 组件卸载：清理计时器与进行中的请求 */
  useEffect(() => {
    return () => {
      clearActions();
      clearRequestTimers();
      window.clearTimeout(gazeTimer.current);
      if (nodTimerRef.current) { clearTimeout(nodTimerRef.current); nodTimerRef.current = null; }
      if (clickTimer.current) { clearTimeout(clickTimer.current); clickTimer.current = null; }
      Object.values(abortRef.current).forEach((c) => c.abort());
      abortRef.current = {};
    };
  }, [clearActions, clearRequestTimers]);

  /* 右栏抽屉偏好：宽屏记住用户上次桌面开关，窄屏/抽屉临时收起不覆盖桌面偏好 */
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1080px)');
    const mobile = window.matchMedia('(max-width: 760px)');
    const hideNav = () => { if (!mobile.matches) setNavOpen(false); };
    const apply = () => {
      setDrawerMode(mq.matches);
      if (mq.matches) setAppearanceOpen(false);
      else setAppearanceOpen(desktopOpenRef.current);
    };
    apply();
    mq.addEventListener('change', apply);
    mobile.addEventListener('change', hideNav);
    return () => { mq.removeEventListener('change', apply); mobile.removeEventListener('change', hideNav); };
  }, []);
  const setAppearance = useCallback((open: boolean) => {
    setAppearanceOpen(open);
    if (typeof window !== 'undefined' && window.innerWidth > 1080) desktopOpenRef.current = open;
  }, []);

  /* 动效偏好与页面可见性：减少动效或切到后台时立刻收住动作 */
  useEffect(() => {
    reducedMotion.current = effects.reduced || !effects.motion;
    if (reducedMotion.current) resetMotion();
    const onVis = () => { pageHidden.current = document.hidden; if (document.hidden) resetMotion(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [resetMotion, effects.reduced, effects.motion]);

  const currentBusy = useCallback(() => {
    const sid = curSidRef.current;
    return Boolean(sid && requestIdRef.current[sid]);
  }, []);

  /* 空闲：每 4–8 秒眨一次眼（闭 45 + 停 35 + 睁 80，约 160ms） */
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!alive) return;
        if (!reducedMotion.current && !pageHidden.current && !poseLock.current && Date.now() >= idleResumeAtRef.current) {
          setBlink(true);
          window.setTimeout(() => { if (alive) setBlink(false); }, 160);
        }
        schedule();
      }, 4000 + Math.random() * 4000);
    };
    schedule();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  /* 空闲：每 6–10 秒缓慢扫视一眼再回中（移入 160ms / 停 360ms / 回中 220ms） */
  useEffect(() => {
    let alive = true;
    let timer = 0;
    let holdTimer = 0;
    const dirs: LookKey[] = ['left', 'right', 'up'];
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!alive) return;
        if (!reducedMotion.current && !pageHidden.current && !poseLock.current && !currentBusy() && Date.now() >= idleResumeAtRef.current) {
          setLook(dirs[Math.floor(Math.random() * dirs.length)]);
          holdTimer = window.setTimeout(() => { if (alive) setLook('center'); }, 360);
        }
        schedule();
      }, 6000 + Math.random() * 4000);
    };
    schedule();
    return () => { alive = false; clearTimeout(timer); clearTimeout(holdTimer); };
  }, [currentBusy, later]);

  /* 空闲：随机轻摇 / 伸展 / 探看，避免连续同款；姐姐式间隔更长更轻 */
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const schedule = () => {
      // 宠物与角色卡尚未载入时先探测，确保首次待机间隔也按 role_id（姐姐式 ×1.3）计算
      if (!curPetRef.current) { timer = window.setTimeout(schedule, 120); return; }
      const delay = quietRole.current ? 9100 + Math.random() * 5200 : 7000 + Math.random() * 4000;
      timer = window.setTimeout(() => {
        if (!alive) return;
        if (tiltRef.current && !tiltRef.current.querySelector('[data-habit]') && !negativeMoodRef.current &&
            !reducedMotion.current && !pageHidden.current && !poseLock.current && !currentBusy() && Date.now() >= idleResumeAtRef.current) {
          const options: ('sway' | 'stretch' | 'peek')[] = ['sway', 'stretch', 'peek'].filter((k) => k !== lastMicroRef.current) as ('sway' | 'stretch' | 'peek')[];
          const kind = options[Math.floor(Math.random() * options.length)];
          lastMicroRef.current = kind;
          setMicro(kind);
          if (kind === 'peek') {
            setLook('left');
            later(() => { if (alive && !poseLock.current) setLook('right'); }, 420);
            later(() => { if (alive && !poseLock.current) setLook('center'); }, 860);
          }
          later(() => { if (alive) setMicro('none'); }, 1350);
        }
        schedule();
      }, delay);
    };
    schedule();
    return () => { alive = false; clearTimeout(timer); };
  }, [currentBusy, later]);

  /* 打开会话：视线先到用户，轻点头，一次即停；切换时立刻清掉旧动作与气泡 */
  useEffect(() => {
    if (!currentId || !currentPetId) { resetMotion(); return; }
    const key = `${currentPetId}:${currentId}`;
    resetMotion();
    if (reducedMotion.current || pageHidden.current) return;
    setEntering(true);
    later(() => setEntering(false), 240);
    if (greeted.current === key) return;
    greeted.current = key;
    const greetToken = ++motionTokenRef.current;
    setLook('down');
    later(() => { if (motionTokenRef.current === greetToken) setPose('nod'); }, 140);
    later(() => { if (motionTokenRef.current === greetToken) { setPose('idle'); setLook('center'); } }, 840);
  }, [currentId, currentPetId, currentArt, resetMotion, later]);

  /* 用户打字：只向输入框看一眼，不按每个字重启 */
  useEffect(() => {
    if (streaming) return;
    const has = input.trim().length > 0;
    if (has && !wasTyping.current) {
      wasTyping.current = true;
      if (!reducedMotion.current && !poseLock.current) {
        resetTilt();
        const typingToken = ++motionTokenRef.current;
        setLook('down'); setPose('tilt');
        later(() => { if (motionTokenRef.current === typingToken) setPose('idle'); }, 620);
      }
    } else if (!has && wasTyping.current) {
      wasTyping.current = false;
      later(() => { if (!reducedMotion.current) setLook('center'); }, 500);
    }
  }, [input, streaming, later, resetTilt]);

  const loadPets = useCallback(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const seqs = {...saveSeq.current};
        const pending = {...saveQueue.current};
        await Promise.all(Object.values(pending));
        const res = await fetch('/api/pets', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const r = await res.json();
        const list = (r.pets || []) as PetRow[];
        const rooms:GroupRow[]=r.groups||[];
        setGroups(rooms);
        setPets(prev => list.map(p => seqs[p.id] === saveSeq.current[p.id] ? p : prev.find(item => item.id === p.id) || p));
        list.forEach((p) => {
          if (seqs[p.id] !== saveSeq.current[p.id]) return;
          confirmedPetsRef.current[p.id] = p;
          confirmedSeqRef.current[p.id] = saveSeq.current[p.id] || 0;
        });
        if (list.length || attempt === 1) return {list,rooms};
      } catch {
        if (attempt === 1) break;
      }
      await new Promise((r) => setTimeout(r, 600));
    }
    return {list:[] as PetRow[],rooms:[] as GroupRow[]};
  }, []);
  const loadMessages = useCallback(async (sid: string, petId: string, at?: string | null, stopped?:string|null) => {
    if (curSidRef.current === sid) {
      setHighlight(null);
      setNewerCursor(null);
      locateRef.current = null;
      nearBottomRef.current = true;
    }
    if (curSidRef.current === sid) setLoadError('');
    const mySeq = (msgSeqRef.current[sid] || 0) + 1;
    msgSeqRef.current[sid] = mySeq;
    try {
      const query = new URLSearchParams({petId,limit:'60'});
      if (at) query.set('around',at);
      const read=async()=>{
        const res = await fetch('/api/sessions/' + encodeURIComponent(sid) + '?' + query, { cache: 'no-store' });
        if (!res.ok) throw new Error('无法读取');
        return res.json();
      };
      let r=await read();
      // The browser can finish aborting before the server has seen the disconnect.
      for (const delay of [75,150,300,500]) {
        if(!stopped || r.runningTurn!==stopped) break;
        await new Promise(resolve=>setTimeout(resolve,delay));
        if (msgSeqRef.current[sid]!==mySeq || requestIdRef.current[sid]) return;
        r=await read();
      }
      if (msgSeqRef.current[sid] !== mySeq) return;
      if (!r.session || r.session.id !== sid || (r.session.pet_id ?? sid) !== petId) throw new Error('对话已变化');
      const serverMsgs: Msg[] = Array.isArray(r.messages) ? r.messages : [];
      if (r.session.group_ids && !requestIdRef.current[sid]) {
        setErrorsBySession(prev=>{
          const pending=r.resume;
          if (pending) return {...prev,[sid]:{
            code:pending.paused?'GROUP_PAUSED':'GROUP_INTERRUPTED',message:pending.names.join('、')+'还没说完',
            hint:'重试只补上缺少的回复，已经收到的会保留。',
            retry:{mode:'resend',content:'',userMessageId:pending.userMessageId},
          }};
          if (!prev[sid]?.retry?.userMessageId) return prev;
          const next={...prev}; delete next[sid]; return next;
        });
      }
      if (curSidRef.current === sid) {
        setNewerCursor(r.nextAfter || null);
        setHighlight(at || null);
        locateRef.current = at || null;
      }
      setHistoryCursor(prev => ({...prev, [sid]:r.nextBefore || null}));
      setMessagesBySession((prev) => {
        const local = prev[sid] || [];
        // 本地刚完成但服务端这次快照未包含的消息保留（按消息 ID 去重）
        const extras = at ? [] : local.slice(-60).filter((m) =>
          m.keepIfMissing && !m.interrupted && !serverMsgs.some((s) => s.id === m.id)
        );
        return { ...prev, [sid]: [...serverMsgs, ...extras] };
      });
      setMoodBySession((prev) => ({ ...prev, [sid]: r.mood ?? null }));
    } catch {
      if (msgSeqRef.current[sid] === mySeq && curSidRef.current === sid) setLoadError('没能读取聊天记录，请重试。');
    } finally {
      if (msgSeqRef.current[sid] === mySeq && curSidRef.current === sid) setOpening(false);
    }
  }, []);
  const loadHistory = async (direction: 'before'|'after') => {
    const sid = currentId;
    if (!sid || !currentPetId || loadingHistory) return;
    const cursor = direction === 'before' ? historyCursor[sid] : newerCursor;
    if (!cursor) return;
    const seq = msgSeqRef.current[sid];
    setLoadingHistory(direction);
    try {
      const query = new URLSearchParams({petId: currentPetId, limit: '60', [direction]:cursor});
      const res = await fetch('/api/sessions/' + encodeURIComponent(sid) + '?' + query, {cache:'no-store'});
      if (!res.ok) throw new Error();
      const r = await res.json();
      if (curSidRef.current !== sid || seq !== msgSeqRef.current[sid] || !scrollRef.current) return;
      if (direction === 'before') {
        historyAnchor.current = {sid, height:scrollRef.current.scrollHeight};
        setMessagesBySession(prev => ({...prev, [sid]:[...r.messages, ...prev[sid]]}));
        setHistoryCursor(prev => ({...prev, [sid]:r.nextBefore || null}));
      } else {
        nearBottomRef.current = false;
        setMessagesBySession(prev => ({...prev, [sid]:[...prev[sid], ...r.messages]}));
        setNewerCursor(r.nextAfter || null);
      }
    } catch {
      if (curSidRef.current === sid) toast('未能加载聊天记录，请重试。','danger');
    } finally {
      setLoadingHistory(null);
    }
  };

  const loadPetSettings = useCallback(async (petId: string) => {
    const mySeq = ++petSettingsSeq.current;
    try {
      const res = await fetch(`/api/settings?petId=${encodeURIComponent(petId)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const r = await res.json();
      if (mySeq !== petSettingsSeq.current || curPetRef.current !== petId) return;
      setLocalDictation(r.localDictation===true);
      setLocalNarration(r.localNarration===true);
    } catch {
      // 保留旧值
    }
  }, []);
  const syncUrl = useCallback((petId: string | null, sid: string | null) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('newPet');
    url.searchParams.delete('newChat');
    url.searchParams.delete('newGroup');
    url.searchParams.delete('room');
    url.searchParams.delete('edit');
    url.searchParams.delete('group');
    url.searchParams.delete('at');
    if (petId) url.searchParams.set('pet', petId);
    if (sid) url.searchParams.set('session', sid);
    else url.searchParams.delete('session');
    window.history.replaceState({}, '', url);
  }, []);

  const openSession = useCallback(async (petId: string, requestedSession?: string | null, at?: string | null, newChat = false) => {
    const seq = ++openSeqRef.current;
    curPetRef.current = petId;
    curSidRef.current = null;
    setCurrentPetId(petId);
    setTargetId(undefined);
    setCurrentId(null);
    setHighlight(null); setNewerCursor(null);
    setCheckIn(undefined);
    setOpening(true);
    setLoadError('');
    setMoodOpen(false);
    setPanelView('main');
    setPreview(null);setInitialGroup(null);
    setMemorySource(null);
    setSaveError('');
    try {
      if (petId.startsWith('room-')) {
        setSessions([]);
        setNavOpen(false);
        curSidRef.current=petId;
        setCurrentId(petId);
        syncUrl(petId,petId);
        const cached=readStoredDraft(petId,petId);
        if (cached) setDrafts(prev=>({...prev,[petId]:prev[petId]??cached}));
        void loadPetSettings(petId);
        await loadMessages(petId,petId,at);
        return;
      }
      let list = await loadSessions(petId);
      if (seq !== openSeqRef.current) return;
      let sid = newChat ? list.find(s=>!s.count)?.id : list.find(s=>s.id===requestedSession)?.id || list[0]?.id;
      if (!sid) {
        const cres = await fetch('/api/sessions', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ petId }),
        });
        if (!cres.ok) throw new Error(String(cres.status));
        const cj = await cres.json();
        if (seq !== openSeqRef.current) return;
        if (!cj.id) throw new Error('create failed');
        sid = cj.id as string;
        list = await loadSessions(petId);
        if (seq !== openSeqRef.current) return;
      }
      if (!sid) { setOpening(false); return; }
      setSessions(list);
      // Keep the first empty conversation reachable when its owner is no longer selected.
      setPets(rows=>rows.map(p=>p.id===petId && p.sessionCount!==list.length ? {...p,sessionCount:list.length} : p));
      if (newChat) setFocusThread(sid);
      curSidRef.current = sid;
      setCurrentId(sid);
      syncUrl(petId, sid);
      const cachedDraft = readStoredDraft(petId, sid);
      setDrafts((prev) => (prev[sid] !== undefined || !cachedDraft ? prev : { ...prev, [sid]: cachedDraft }));
      void loadPetSettings(petId);
      void loadMessages(sid, petId, requestedSession === sid ? at : null);
    } catch {
      if (seq !== openSeqRef.current) return;
      setOpening(false);
      setLoadError('没能加载这只伙伴的对话，请检查服务后重试。');
    }
  }, [loadMessages, loadPetSettings, syncUrl]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const {list,rooms} = await loadPets();
        if (!alive) return;
        if (!list.length) { setLoadError('还没有可用的伙伴数据。'); return; }
        const params = new URLSearchParams(location.search);
        if (params.get('newPet') === '1') setNewPetOpen(true);
        if (params.get('newGroup')==='1') setNewGroup(true);
        const requestedPet = params.get('room') || params.get('pet');
        if (requestedPet && rooms.some(room=>room.id===requestedPet)) {
          await openSession(requestedPet,requestedPet,params.get('at'));
          return;
        }
        if (requestedPet?.startsWith('room-')) {
          setLoadError('找不到这个群聊。可以在侧栏选择其他对话。');
          setOpening(false);
          return;
        }
        const requestedSession = params.get('session');
        const target = list.find((p) => p.id === requestedPet) || list[0];
        if (target) await openSession(target.id, requestedSession || target.sessionId, params.get('at'),
          requestedPet===target.id && params.get('newChat')==='1');
        if (alive && params.get('edit')==='appearance') {
          setInitialGroup(params.get('group')); setAppearanceOpen(true);
        }
      } catch {
        if (alive) setLoadError('没能加载宠物列表，刷新页面再试一次。');
      }
    })();
    return () => { alive = false; };
  }, [loadPets, openSession]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const sidChanged = lastSidRef.current !== currentId;
    if (sidChanged) {
      lastSidRef.current = currentId;
      nearBottomRef.current = true;
      setAtBottom(true);
    }
    const anchor = historyAnchor.current;
    historyAnchor.current = null;
    if (locateRef.current) {
      const marker = el.querySelector<HTMLElement>('.located');
      locateRef.current = null;
      if (marker) {
        el.scrollTop += marker.getBoundingClientRect().top - el.getBoundingClientRect().top - 48;
        nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        setAtBottom(nearBottomRef.current);
      }
    } else if (anchor && anchor.sid === currentId && !sidChanged) {
      el.scrollTop += el.scrollHeight - anchor.height;
    } else if (sidChanged || nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, liveText, currentId, currentError, streaming, opening, receipts]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Opening the keyboard, folding the stage or narrowing the window can reflow
    // the transcript without changing a single message. Respect readers who scrolled up.
    const keepBottom = () => {
      if (nearBottomRef.current && !historyAnchor.current && !locateRef.current) {
        el.scrollTop = el.scrollHeight;
      }
    };
    // The viewport resize event precedes automatic scroll clamping. The observer
    // also handles later changes to the stage and the multi-line composer.
    window.addEventListener('resize', keepBottom);
    const observer = new ResizeObserver(keepBottom);
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', keepBottom);
    };
  }, []);
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 115)}px`;
  }, [input,voice.interim,newerCursor]);
  useEffect(() => {
    if (!moodOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoodOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.mood-chip')) setMoodOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [moodOpen]);
  useEffect(() => {
    if (!currentPet) return;
    setDraftName(currentPet.name); setDraftPersona(currentPet.persona || ''); setPresetKey(currentPet.preset || 'gentle');
  }, [currentPet?.id, currentPet?.name, currentPet?.persona, currentPet?.preset]);
  useEffect(() => {
    const panel = panelRef.current;
    const root = panel?.parentElement;
    if (!root || !panel || !drawerMode || (!appearanceOpen && !navOpen)) return;
    const sidebar = root.querySelector<HTMLElement>('.sidebar')!;
    const main = root.querySelector('main')!;
    const trigger = navOpen ? main.querySelector<HTMLButtonElement>('.mobile-nav') : appearanceToggleRef.current;
    main.inert = true;
    sidebar.inert = !navOpen;
    (navOpen ? sidebar.querySelector<HTMLButtonElement>('.mobile-close')
      : panel.querySelector<HTMLButtonElement>('.appearance-head button'))?.focus({preventScroll:true});
    const onKey = (e: KeyboardEvent) => {
      if (!navOpen && e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=alertdialog], dialog[open]')) setAppearance(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      main.inert = sidebar.inert = false;
      trigger?.focus({preventScroll:true});
    };
  }, [drawerMode, appearanceOpen, navOpen, setAppearance]);
  // The drawer releases inert and the new textarea becomes enabled after React commits.
  useEffect(()=>{
    if (!focusThread || navOpen || opening) return;
    if (currentId===focusThread && !loadError) taRef.current?.focus({preventScroll:true});
    setFocusThread(null);
  },[focusThread,currentId,navOpen,opening,loadError]);
  useEffect(() => {
    // 打开抽屉时确保标题、关闭按钮与首个控件在顶部可见
    if (appearanceOpen && panelRef.current) panelRef.current.scrollTop = 0;
    setPreview(null);
  }, [appearanceOpen, panelView, currentPetId]);
  const selectSession = (sid: string, at?:string) => {
    if (at && requestIdRef.current[sid]) { toast('这段对话还在回复中，稍后再定位消息。'); return; }
    openSeqRef.current++;
    const petId = curPetRef.current;
    if (!petId) return;
    if (!sessions.some((s) => s.id === sid && s.pet_id === petId)) return;
    curSidRef.current = sid;
    setCurrentId(sid);
    setMemorySource(null);
    setMoodOpen(false);
    setNavOpen(false);
    setOpening(true);
    syncUrl(petId, sid);
    const cachedDraft = readStoredDraft(petId, sid);
    setDrafts((prev) => (prev[sid] !== undefined || !cachedDraft ? prev : { ...prev, [sid]: cachedDraft }));
    void loadMessages(sid, petId, at);
  };
  const jumpLatest = () => {
    if (currentId && newerCursor && group) { void openSession(group.id,group.id);return; }
    if (currentId && newerCursor) { selectSession(currentId); return; }
    nearBottomRef.current = true;
    setAtBottom(true);
    setHighlight(null);
    const el = scrollRef.current;
    if (el) el.scrollTo({top:el.scrollHeight,behavior:reducedMotion.current ? 'auto' : 'smooth'});
  };

  const createGroup=async (members:string[],title:string)=>{
    const r=await fetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({members,title})});
    const result=await r.json();
    if (!r.ok || !result.id) throw new Error(result.error||'群聊未创建，请重试');
    const {rooms}=await loadPets();
    if (!rooms.some(r=>r.id===result.id)) throw new Error('群聊列表暂时没能读取，请重试');
    setNewGroup(false);
    await openSession(result.id,result.id);
    setAppearance(window.innerWidth>1080);
  };
  const newSessionFor = async (petId: string) => {
    if (newSessionBusyRef.current[petId]) return;
    newSessionBusyRef.current[petId] = true;
    try {
      // The server returns the same blank session even for concurrent tabs.
      const seq = ++openSeqRef.current;
      const res = await fetch('/api/sessions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ petId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const r = await res.json();
      if (!r.id) throw new Error('create failed');
      if (seq !== openSeqRef.current) return;
      setNavOpen(false);
      setMoodOpen(false);
      setFocusThread(r.id);
      if (curSidRef.current!==r.id || loadError) await openSession(petId,r.id);
    } catch {
      toast('新建对话失败，请重试', 'danger');
    } finally {
      delete newSessionBusyRef.current[petId];
    }
  };

  const removeSession = async (id: string, petId = curPetRef.current) => {
    if (!petId) return;
    const room = groups.find(g=>g.id===id);
    const busyKey = `del-session:${id}`;
    if (busyRef.current[busyKey]) return;
    const ok = await confirm({
      title: room?'删除群聊「'+room.title+'」？':'删除这段对话？',
      description: room?'本群的消息、小结和心情将一起删除。成员的私聊与记忆会保留。':'这段对话、当天小结和对应心情会一起删除。已整理的长期记忆会保留，但不再保存来自这里的原句证据。',
      confirmText: room?'删除群聊':'删除会话', tone: 'danger',
    });
    if (!ok) return;
    busyRef.current[busyKey] = true;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) {
        toast(j.error || `删除失败（${res.status}），请稍后重试`, 'danger');
        return;
      }
      // 删除成功后中止该会话仍在进行的请求并清掉它的本地状态
      deletedSessionsRef.current.add(id);
      const rid = requestIdRef.current[id];
      if (rid) { abortRef.current[rid]?.abort(); delete abortRef.current[rid]; delete requestIdRef.current[id]; }
      const mDel = reqMotionRef.current[id];
      if (mDel) {
        if (mDel.waitTimer) clearTimeout(mDel.waitTimer);
        if (mDel.slowTimer) clearTimeout(mDel.slowTimer);
        delete reqMotionRef.current[id];
      }
      if (nodTokenRef.current && curSidRef.current === id) { nodTokenRef.current = 0; if (nodTimerRef.current) { clearTimeout(nodTimerRef.current); nodTimerRef.current = null; } }
      delete msgSeqRef.current[id];
      setLiveBySession((prev) => { if (!prev[id]) return prev; const n = { ...prev }; delete n[id]; return n; });
      setErrorsBySession((prev) => { const n = { ...prev }; delete n[id]; return n; });
      setMessagesBySession((prev) => { const n = { ...prev }; delete n[id]; return n; });
      setDrafts((prev) => { const n = { ...prev }; delete n[id]; return n; });
      setMoodBySession((prev) => { const n = { ...prev }; delete n[id]; return n; });
      removeStoredSessionDraft(petId, id);
      if (room) {
        const {list}=await loadPets();
        if (curSidRef.current===id) {
          const next=members[0]||list[0]||pets[0];
          if (drawerMode) setAppearance(false);
          await openSession(next.id,next.sessionId);
        }
        toast('已删除群聊');
        return;
      }
      toast('已删除这段对话');
      void loadPets();
      if (curPetRef.current!==petId) return;
      let list: Session[] = [];
      try { list = await loadSessions(petId); } catch { list = sessions.filter((s) => s.id !== id); }
      if (curPetRef.current!==petId) return;
      setSessions(list);
      if (curSidRef.current === id) {
        if (list.length) {
          curSidRef.current = list[0].id;
          setCurrentId(list[0].id);
          setOpening(true);
          syncUrl(petId, list[0].id);
          void loadMessages(list[0].id, petId);
        } else {
          curSidRef.current = null;
          setCurrentId(null);
          await newSessionFor(petId);
        }
      }
    } catch {
      toast('删除失败，请检查网络后重试', 'danger');
    } finally {
      delete busyRef.current[busyKey];
    }
  };

  const removePet = async (petId: string) => {
    const pet = pets.find((p) => p.id === petId) || (currentPet?.id === petId ? currentPet : null);
    if (!pet) return;
    if (pets.length <= 1) {
      toast('至少保留一位伙伴，不能删除', 'danger');
      return;
    }
    const busyKey = `del-pet:${petId}`;
    if (busyRef.current[busyKey]) return;
    const ok = await confirm({
      title: `删除宠物「${pet.name}」？`,
      description: '它的私聊、小结和造型会被删除。由它记下的共享记忆也会从所有伙伴中删除。群聊历史保留。',
      confirmText: '删除宠物', tone: 'danger',
    });
    if (!ok) return;
    busyRef.current[busyKey] = true;
    try {
      const res = await fetch(`/api/pets/${encodeURIComponent(petId)}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) {
        // 保持当前选中对象、面板和数据，仅提示失败原因
        toast(j.error || `删除失败（${res.status}），请稍后重试`, 'danger');
        return;
      }
      const isCurrentPet = curPetRef.current === petId;
      const petSessionIds = new Set(sessions.filter((s) => s.pet_id === petId).map((s) => s.id));
      if (isCurrentPet && curSidRef.current) petSessionIds.add(curSidRef.current);
      for (const sid of petSessionIds) deletedSessionsRef.current.add(sid);
      for (const sid of petSessionIds) {
        const rid = requestIdRef.current[sid];
        if (rid) { abortRef.current[rid]?.abort(); delete abortRef.current[rid]; delete requestIdRef.current[sid]; }
        const mPet = reqMotionRef.current[sid];
        if (mPet) {
          if (mPet.waitTimer) clearTimeout(mPet.waitTimer);
          if (mPet.slowTimer) clearTimeout(mPet.slowTimer);
          delete reqMotionRef.current[sid];
        }
      }
      removeStoredPetDrafts(petId);
      setLiveBySession((prev) => {
        const n = { ...prev };
        for (const [sid, lv] of Object.entries(n)) if (lv.petId === petId) delete n[sid];
        return n;
      });
      setErrorsBySession((prev) => {
        const n = { ...prev };
        for (const sid of petSessionIds) delete n[sid];
        return n;
      });
      setMessagesBySession((prev) => {
        const n = { ...prev };
        for (const sid of petSessionIds) delete n[sid];
        return n;
      });
      setDrafts((prev) => {
        const n = { ...prev };
        for (const sid of petSessionIds) delete n[sid];
        return n;
      });
      const {list} = await loadPets();
      if (isCurrentPet) {
        setAppearanceOpen(desktopOpenRef.current && window.innerWidth>1080);
        setPanelView('main');
        if (list.length) {
          await openSession(list[0].id, list[0].sessionId);
        } else {
          curPetRef.current = null; curSidRef.current = null;
          setCurrentPetId(null); setCurrentId(null); setSessions([]);
        }
      }
      toast('已删除这只宠物');
    } catch {
      toast('删除失败，请检查网络后重试', 'danger');
    } finally {
      delete busyRef.current[busyKey];
    }
  };

  const createPet = async (pet: NewPet) => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch('/api/pets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pet),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.id) throw new Error(r.error || String(res.status));
      setNewPetOpen(false);
      await loadPets();
      await newSessionFor(r.id);
      if(window.innerWidth>1080) setAppearance(true);
    } catch {
      toast('创建失败，请重试', 'danger');
    } finally { setCreating(false); }
  };

  const setLiveFor = (sid: string, requestId: string, updater: (cur: Live) => Live) => {
    setLiveBySession((prev) => {
      const cur = prev[sid];
      if (!cur || cur.requestId !== requestId) return prev;
      return { ...prev, [sid]: updater(cur) };
    });
  };
  const clearLiveIf = (sid: string, requestId: string) => {
    setLiveBySession((prev) => {
      const cur = prev[sid];
      if (!cur || cur.requestId !== requestId) return prev;
      const n = { ...prev };
      delete n[sid];
      return n;
    });
  };
  const setErrFor = (sid: string, err: SessionError) => {
    setErrorsBySession((prev) => ({ ...prev, [sid]: err }));
  };
  const clearErrFor = (sid: string) => {
    setErrorsBySession((prev) => { if (!prev[sid]) return prev; const n = { ...prev }; delete n[sid]; return n; });
  };

  const send = async (rawText: string, resend = false, retryUserId?: string) => {
    const sid = curSidRef.current;
    const petId = curPetRef.current;
    if (!sid || !petId || opening || loadError || newerCursor || archived) return;
    if (requestIdRef.current[sid]) return;
    const content = rawText.trim();
    if (!resend && (!content || proposed?.speakers.length===0)) return;

    setHighlight(null);
    const requestId = newRequestId();
    narration.begin(requestId);
    requestIdRef.current[sid] = requestId;
    const ctrl = new AbortController();
    abortRef.current[requestId] = ctrl;
    const tempId = `tmp-${requestId}`;
    let serverUserId: string | null = null;
    const retryTargetId: string | null = resend && retryUserId ? retryUserId : null;
    let persisted = resend;
    let accumulated = '';
    let speakerId:string|undefined;
    let finished = false;

    clearErrFor(sid);
    reactBriefly(null);
    resetTilt();
    nearBottomRef.current = true;
    setAtBottom(true);
    let {subdued} = responseFor(content,quietRole.current,false);
    setLiveBySession((prev) => ({ ...prev, [sid]: { requestId, petId, sessionId: sid, text: '', thinking: false, subdued,question:content } }));
    if (!resend) {
      setDrafts((prev) => ({ ...prev, [sid]: '' }));
      writeStoredDraft(petId, sid, '');
      setMessagesBySession((prev) => ({
        ...prev,
        [sid]: [...(prev[sid] || []), { id: tempId, role: 'user', content, target_id:target?.id, pending: true, keepIfMissing: true }],
      }));
    } else {
      setMessagesBySession((prev) => ({ ...prev, [sid]: (prev[sid] || []).filter((m) => !m.interrupted) }));
      // 重试：草稿里若还留着同样文字，清掉避免误会
      setDrafts((prev) => (prev[sid] === content ? { ...prev, [sid]: '' } : prev));
      if ((draftsRef.current[sid] || '') === content) writeStoredDraft(petId, sid, '');
    }

    const isCurrent = () => curSidRef.current === sid && curPetRef.current === petId;
    // 每次请求独立的等待/慢回复生命周期：不共享 firstToken，避免 A/B 并行或切会话互相干扰
    const motion: ReqMotion = {
      sid, requestId, petId,
      startedAt: performance.now(),
      firstTokenAt: 0,
      sawFirstToken: false,
      waitTimer: null,
      slowTimer: null,
      lastSentenceAt: 0,
      sentenceCount: 0,
      scanNext: 0,
    };
    reqMotionRef.current[sid] = motion;
    const clearMotionTimers = () => {
      if (motion.waitTimer) { clearTimeout(motion.waitTimer); motion.waitTimer = null; }
      if (motion.slowTimer) { clearTimeout(motion.slowTimer); motion.slowTimer = null; }
    };
    // 250ms 仍未收到有效可见正文：显示三点；已见首字则绝不重新触发
    motion.waitTimer = window.setTimeout(() => {
      motion.waitTimer = null;
      if (reqMotionRef.current[sid] !== motion || motion.sawFirstToken) return;
      if (requestIdRef.current[sid] !== requestId) return;
      setLiveFor(sid, requestId, (cur) => ({ ...cur, thinking: true }));
      if (isCurrent() && !reducedMotion.current && !pageHidden.current && !poseLock.current && Date.now() >= idleResumeAtRef.current) {
        motionTokenRef.current += 1;
        setPose('idle');
        setLook(negativeMoodRef.current ? 'center' : 'up');
      }
    }, 250);
    // 3 秒仍未收到有效正文才轻歪头一次，之后静候
    motion.slowTimer = window.setTimeout(() => {
      motion.slowTimer = null;
      if (reqMotionRef.current[sid] !== motion || motion.sawFirstToken) return;
      if (requestIdRef.current[sid] !== requestId) return;
      if (isCurrent() && !reducedMotion.current && !pageHidden.current && !poseLock.current) {
        motionTokenRef.current += 1;
        setLook(negativeMoodRef.current ? 'center' : 'up');
        setPose('tilt');
      }
    }, 3000);
    /** 长回复句间自然反应：首字后持续输出超过 4 秒，只在句界触发，间隔≥4s，每条≤2次。 */
    const reactAtSentences = (text: string) => {
      const now = performance.now();
      if (!motion.sawFirstToken || !motion.firstTokenAt) return;
      for (let guard = 0; guard < 20; guard += 1) {
        const boundary = findSentenceBoundary(text, motion.scanNext);
        if (!boundary) break;
        motion.scanNext = boundary.end;
        if (now - motion.firstTokenAt < 4000) continue;
        if (motion.sentenceCount >= 2) break;
        if (now - (motion.lastSentenceAt || motion.firstTokenAt) < 4000) continue;
        if (isCurrent() && !reducedMotion.current && !pageHidden.current && !poseLock.current) {
          motion.lastSentenceAt = now;
          motion.sentenceCount += 1;
          startOneShot('bowlight', 360, { extra: 30 });
        }
        break;
      }
    };

    const markTempPersisted = (realId: string) => {
      setMessagesBySession((prev) => {
        const list = prev[sid] || [];
        const rest = list.filter((m) => m.id !== realId || m.id === tempId);
        return {
          ...prev,
          [sid]: rest.map((m) => (m.id === tempId ? { ...m, id: realId, pending: false, keepIfMissing: true } : m)),
        };
      });
    };

    const fail = (err: SessionError, partialText: string) => {
      if (finished) return;
      finished = true;
      clearMotionTimers();
      // 保留已显示的部分并明确标记中断，不触发成功动画，也不写入完整摘要
      const partial = partialText.trim();
      setMessagesBySession((prev) => {
        let list = prev[sid] || [];
        if (persisted) {
          if (serverUserId) {
            list = list.map((m) => (m.id === tempId ? { ...m, id: serverUserId!, pending: false, keepIfMissing: true } : m));
          } else {
            list = list.map((m) => (m.id === tempId ? { ...m, pending: false, keepIfMissing: true } : m));
          }
          const cleaned = list.filter((m) => !m.interrupted);
          if (partial && !cleaned.some((m) => m.id === `local-${requestId}`)) {
            cleaned.push({
              id: `local-${requestId}`, role: 'assistant', content: partial,
              speaker_id:speakerId,interrupted: true, keepIfMissing: false, created_at: Date.now(),
            });
          }
          return { ...prev, [sid]: cleaned };
        }
        // 用户消息未落库：移除临时消息并把文字还给输入框
        const cleaned = list.filter((m) => m.id !== tempId);
        return { ...prev, [sid]: cleaned };
      });
      if (!persisted) {
        // 冲突、未接收或网络拒绝：保留原稿；若期间用户已输入新草稿，不覆盖新草稿
        if (!draftsRef.current[sid]) {
          setDrafts((prev) => (prev[sid] ? prev : { ...prev, [sid]: content }));
          writeStoredDraft(petId, sid, content);
        }
      }
      setErrFor(sid, err);
      clearLiveIf(sid, requestId);
      if (isCurrent() && motion.sawFirstToken) {
        // 首字后立刻失败：取消本请求动作并回稳
        nodTokenRef.current = 0;
        if (nodTimerRef.current) { clearTimeout(nodTimerRef.current); nodTimerRef.current = null; }
        poseLock.current = false;
      }
      if (isCurrent()) { setPose('idle'); setLook('center'); }
    };

    try {
      let res: Response;
      try {
        res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: sid,
            content,
            resend,
            targetId:resend?undefined:target?.id,
            replyMode:group?mode:undefined,
            readAloud:effects.readAloud,
            checkIn: selectedCheckIn ? checkIn : undefined,
            ...(resend && retryTargetId ? { userMessageId: retryTargetId } : {}),
          }),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (ctrl.signal.aborted) return;
        // 网络层失败：先回源确认用户消息是否已经落库
        let reconciledPersisted = resend;
        try {
          const chk = await fetch(`/api/sessions/${encodeURIComponent(sid)}?petId=${encodeURIComponent(petId)}&limit=1`, { cache: 'no-store' });
          if (chk.ok) {
            const cj = await chk.json();
            const msgs = Array.isArray(cj.messages) ? cj.messages : [];
            const last = msgs[msgs.length - 1];
            reconciledPersisted = resend || Boolean(last && last.role === 'user' && last.content === content);
            if (reconciledPersisted && last && last.role === 'user') {
              serverUserId = last.id;
              markTempPersisted(last.id);
            }
          }
        } catch { /* 留作未落库处理 */ }
        persisted = reconciledPersisted;
        fail({
          code: 'NETWORK',
          message: '连接中断：' + String(e),
          hint: reconciledPersisted ? '已发送的内容还在，点重试让伙伴重新回复。' : '检查网络后重试，输入框里的文字已保留。',
          retry: reconciledPersisted
            ? { mode: 'resend', content, userMessageId: serverUserId || retryTargetId || undefined }
            : { mode: 'send', content },
        }, '');
        return;
      }

      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        const code = j.code || 'HTTP';
        const message = j.error || j.message || `请求失败（${res.status}）`;
        persisted = Boolean(j.userPersisted) || resend;
        const terminal = ['SESSION_GONE', 'ALREADY_REPLIED', 'RETRY_STALE', 'NO_RETRY', 'RETRY_TARGET_INVALID', 'LOCK_LOST', 'QUOTA'];
        const hint = j.hint || (
          code === 'SESSION_GONE' ? '这个会话可能已被删除，请刷新会话列表。'
            : code === 'SESSION_BUSY' ? '该会话正在回复，输入框里的草稿已保留，等它结束后再发送。'
              : '检查设置里的模型配置。'
        );
        fail({
          code,
          message,
          hint,
          retry: terminal.includes(code)
            ? undefined
            : resend
              ? { mode: 'resend', content, userMessageId: serverUserId || retryTargetId || undefined }
              : { mode: 'send', content },
        }, '');
        return;
      }

      persisted = true; // 服务端已先保存用户消息并开始流式回复
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let sawTerminal = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          let obj: any;
          try { obj = JSON.parse(line.slice(5)); } catch { continue; }
          if (obj.type === 'user' && typeof obj.messageId === 'string') {
            if (isCurrent()) setCheckIn(undefined);
            if (obj.subdued && !subdued) {
              subdued=true;
              setLiveFor(sid,requestId,cur=>({...cur,subdued:true}));
            }
            if (group && isCurrent() && !resend) setTargetId(undefined);
            setRecallBySession(prev => ({ ...prev, [sid]: Array.isArray(obj.recalled) ? obj.recalled : [] }));
            serverUserId = obj.messageId;
            if (!resend) markTempPersisted(obj.messageId);
            if (!group && !resend && isCurrent()) {
              setSessions(list=>list.map(s=>s.id===sid && !s.count
                ? {...s,count:1,title:content.slice(0,20),updated_at:Date.now()} : s));
            }
            continue;
          }
          if (group && obj.type==='settled') {
            sawTerminal=finished=true;
            clearMotionTimers();
            clearLiveIf(sid,requestId);
            void loadPets();
            continue;
          }
          if (obj.type==='speaker') {
            speakerId=obj.speakerId;
            accumulated='';
            motion.sawFirstToken=false;
            motion.scanNext=0;
            setLiveFor(sid,requestId,cur=>({...cur,speakerId:obj.speakerId,text:'',thinking:true}));
            continue;
          }
          const reader=group?members.find(m=>m.id===speakerId):currentPet;
          if (isCurrent() && (obj.type==='answer'||obj.type==='done')) narration.append(requestId,reader||undefined,'',true,subdued);
          if (obj.type==='answer') {
            setMessagesBySession(prev=>deletedSessionsRef.current.has(sid) ? prev : ({...prev,
              [sid]:mergeDoneMessages(prev[sid]||[],{tempId,realUserId:obj.userMessageId,
                assistantId:obj.messageId,finalText:obj.text,speakerId:obj.speakerId})}));
            accumulated='';
            setLiveFor(sid,requestId,cur=>({...cur,text:'',thinking:true,speakerId:undefined}));
            continue;
          }
          if (obj.type === 'delta' && typeof obj.text === 'string') {
            const piece = obj.text;
            const visible = piece.trim().length > 0;
            if (!motion.sawFirstToken && visible) {
              // 先标已见首字并立即取消等待/慢回复回调，再更新正文和动作
              motion.sawFirstToken = true;
              clearMotionTimers();
              const nowFirst = performance.now();
              motion.firstTokenAt = nowFirst;
              motion.lastSentenceAt = nowFirst;
              setLiveFor(sid, requestId, (cur) => ({ ...cur, thinking: false }));
              if (!group && isCurrent() && !pageHidden.current) {
                const cue=responseFor(content,quietRole.current,subdued || negativeMoodRef.current);
                reactBriefly(cue.face, cue.subdued ? 2300 : 1700);
                if (!reducedMotion.current && !poseLock.current) {
                  startOneShot(cue.pose, cue.duration, {look:cue.pose==='nod' || cue.pose==='bow' ? 'down' : 'center'});
                }
              }
            }
            accumulated += piece;
            if (isCurrent()) narration.append(requestId,reader||undefined,piece,false,subdued);
            if (!group && motion.sawFirstToken) reactAtSentences(accumulated);
            const snapshot = accumulated;
            setLiveFor(sid, requestId, (cur) => ({ ...cur, text: snapshot, thinking: motion.sawFirstToken ? false : cur.thinking }));
          } else if (obj.type === 'error') {
            sawTerminal = true;
            const code = String(obj.code || 'UNKNOWN');
            const partial = typeof obj.partial === 'string' ? obj.partial : '';
            if (typeof obj.userMessageId === 'string') {
              serverUserId = obj.userMessageId;
            }
            const userPersisted = Boolean(obj.userPersisted) || resend;
            persisted = userPersisted;
            const terminal = ['SESSION_GONE', 'ALREADY_REPLIED', 'RETRY_STALE', 'NO_RETRY', 'RETRY_TARGET_INVALID', 'LOCK_LOST', 'QUOTA'];
            const retry = terminal.includes(code)
              ? undefined
              : userPersisted
                ? { mode: 'resend' as const, content, userMessageId: serverUserId || retryTargetId || undefined }
                : { mode: 'send' as const, content };
            fail({
              code,
              message: obj.message || '回复失败',
              hint: obj.hint || '',
              retry,
            }, partial || accumulated);
          } else if (obj.type === 'done') {
            sawTerminal = true;
            finished = true;
            clearMotionTimers();
            // 普通完成：点头自然收尾，约 1 秒后再恢复待机随机动作
            idleResumeAtRef.current = Date.now() + 1000;
            const assistantId = String(obj.messageId);
            const finalText = typeof obj.text === 'string' ? obj.text : accumulated;
            const realUserId = typeof obj.userMessageId === 'string' ? obj.userMessageId : serverUserId;
            clearLiveIf(sid, requestId);
            if (deletedSessionsRef.current.has(sid)) {
              finished = true;
              // 会话已删除：不恢复、不重建
            } else {
              const localNow = messagesBySessionRef.current[sid] || [];
              const hasTempNow = localNow.some((m) => m.id === tempId);
              const hasRealNow = Boolean(realUserId && localNow.some((m) => m.id === realUserId));
              if (realUserId && !hasTempNow && !hasRealNow) {
                // 本地临时项与正式项都不在：先核对发起会话与服务端记录再恢复
                void (async () => {
                  try {
                    const chk = await fetch(`/api/sessions/${encodeURIComponent(sid)}?petId=${encodeURIComponent(petId)}&limit=60`, { cache: 'no-store' });
                    if (!chk.ok) return;
                    const j = await chk.json();
                    if (!j?.session || j.session.id !== sid || (j.session.pet_id ?? sid) !== petId) return;
                    if (deletedSessionsRef.current.has(sid)) return;
                    if (curSidRef.current === sid && locateRef.current) return;
                    setHistoryCursor(prev => ({ ...prev, [sid]: j.nextBefore || null }));
                    const serverMsgs: Msg[] = Array.isArray(j.messages) ? j.messages : [];
                    setMessagesBySession((prev) => {
                      if (deletedSessionsRef.current.has(sid)) return prev;
                      const local = prev[sid] || [];
                      const merged = [...serverMsgs];
                      for (const m of local) {
                        if (!merged.some((x) => x.id === m.id) && (m.keepIfMissing || m.interrupted || m.id.startsWith('local-'))) {
                          merged.push(m);
                        }
                      }
                      return { ...prev, [sid]: merged };
                    });
                  } catch {
                    // 核对失败时不重建已删除会话
                  }
                })();
              } else {
                setMessagesBySession((prev) => {
                  if (deletedSessionsRef.current.has(sid)) return prev;
                  const merged = mergeDoneMessages(prev[sid] || [], { tempId, realUserId, assistantId, finalText,speakerId:obj.speakerId });
                  return { ...prev, [sid]: merged };
                });
              }
            }
            // 普通对话正常结束不播放庆祝特效
            void loadPets();
            if (!group && curPetRef.current === petId) {
              const seq = openSeqRef.current;
              void loadSessions(petId).then(rows => {
                if (seq === openSeqRef.current && curPetRef.current === petId) setSessions(rows);
              }).catch(() => {});
            }
          }
        }
      }
      if (!sawTerminal && !finished && !ctrl.signal.aborted) {
        fail({
          code: accumulated ? 'INCOMPLETE' : 'NETWORK',
          message: accumulated ? '回复中途断开，没有完整结束' : '连接中断，没有收到回复',
          hint: '已发送的内容还在，点重试让伙伴重新回复。',
          retry: { mode: 'resend', content, userMessageId: serverUserId || retryTargetId || undefined },
        }, accumulated);
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (!finished) {
        fail({
          code: accumulated ? 'INCOMPLETE' : 'NETWORK',
          message: accumulated ? '回复中途断开，没有完整结束' : '连接中断：' + String(e),
          hint: '已发送的内容还在，点重试让伙伴重新回复。',
          retry: { mode: 'resend', content, userMessageId: serverUserId || retryTargetId || undefined },
        }, accumulated);
      }
    } finally {
      clearMotionTimers();
      if (reqMotionRef.current[sid] === motion) delete reqMotionRef.current[sid];
      if (requestIdRef.current[sid] === requestId) delete requestIdRef.current[sid];
      delete abortRef.current[requestId];
      clearLiveIf(sid, requestId);
      if (isCurrent() && !finished) {
        setPose('idle'); setLook('center');
        narration.stop();
        if (ctrl.signal.reason==='interrupt') {
          setMessagesBySession(prev=>({...prev,[sid]:(prev[sid]||[]).filter(m=>m.id!==tempId)}));
          void loadMessages(sid,petId,null,group?serverUserId:null);
          void loadPets();
        }
      }
    }
  };

  const endCircle = async (sid:string,err:SessionError) => {
    const turn=err.retry?.userMessageId;
    if (!turn) return;
    try {
      const res=await fetch('/api/sessions/'+encodeURIComponent(sid),{method:'PATCH',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({endCircle:turn})});
      if (!res.ok && res.status!==409) throw new Error();
      setErrorsBySession(prev=>{
        if (prev[sid]?.retry?.userMessageId!==turn || prev[sid].code!=='GROUP_PAUSED') return prev;
        const next={...prev}; delete next[sid]; return next;
      });
    } catch { toast('没能结束这轮围聊，请重试','danger'); }
  };

  const retryError = (err: SessionError) => {
    if (!err.retry) return;
    const sid = curSidRef.current;
    if (!sid) return;
    if (err.retry.mode === 'resend') void send(messages.find(m=>m.id===err.retry?.userMessageId)?.content||'', true, err.retry.userMessageId);
    else void send(err.retry.content, false);
  };

  const pickMood = async (key: string) => {
    const sid = curSidRef.current;
    const petId = curPetRef.current;
    if (!sid || !petId) return;
    const prev = moodBySession[sid] ?? null;
    setMoodBySession((p) => ({ ...p, [sid]: key }));
    setMoodOpen(false);
    const faces: Record<string, Expression> = { happy: 'happy', calm: 'calm', sad: 'worried', anxious: 'focused', angry: 'neutral', tired: 'calm' };
    reactBriefly(faces[key]);
    if (!reducedMotion.current && !pageHidden.current && !poseLock.current) {
      if (key === 'happy') {
        setSparkle(n => n + 1);
        later(() => setSparkle(0), 1150);
        // 轻抬 3px 回落一次，450ms
        startOneShot('lift', 450);
      } else if (key === 'calm') {
        // 慢眨一次约 180ms
        setBlink(true);
        later(() => setBlink(false), 180);
      } else if (key === 'sad') {
        // 轻低头后缓回（负面心情幅度由 --amp 限制在外观标准 50% 内）
        startOneShot('bow', 1400, { extra: 20 });
      } else if (key === 'anxious') {
        // 视线回中，轻点头 600ms
        setLook('center');
        startOneShot('nodsoft', 600, { extra: 20 });
      } else if (key === 'angry') {
        // 静止 300ms 再小幅回应
        poseLock.current = true;
        const angryTok = ++motionTokenRef.current;
        later(() => {
          if (motionTokenRef.current !== angryTok) return;
          poseLock.current = false;
          startOneShot('ack', 450);
        }, 300);
      } else if (key === 'tired') {
        // 缓慢闭眼再睁开约 260ms
        setBlink(true);
        later(() => setBlink(false), 300);
      }
    }
    try {
      const res = await fetch('/api/mood', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood: key, sessionId: sid }),
      });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setMoodBySession((p) => ({ ...p, [sid]: prev }));
      if (curSidRef.current === sid) toast('心情没保存成功，请重试', 'danger');
    }
  };

  /** 摸头：短促的开心表情 + 爱心，不改用户选的表情与心情。 */
  const patHead = () => {
    if (poseLock.current) return;
    sound.play('pat',negativeMoodRef.current);
    poseLock.current = true;
    const patTok = ++motionTokenRef.current;
    setPatting(true);
    if (!negativeMoodRef.current) setHearts((n) => n + 1);
    setLook('down');
    later(() => {
      if (motionTokenRef.current !== patTok) return;
      setPatting(false); setLook('center'); setHearts(0); poseLock.current = false;
    }, 1050);
  };
  const tapPet = (relY: number) => {
    if (reducedMotion.current) {
      sound.play(relY < .43 ? 'pat' : 'tap',negativeMoodRef.current);
      setPulse(true); later(() => setPulse(false), 260); return;
    }
    if (relY < 0.43) { patHead(); return; }
    if (poseLock.current) return;
    sound.play('tap',negativeMoodRef.current);
    const art = artworkId(currentPet?.character_id);
    if (!negativeMood && !compact && !streaming) {
      const key = Date.now();
      setTapKey(key);
      later(() => setTapKey(k => k === key ? 0 : k), 1020);
    }
    reactBriefly(negativeMood ? 'calm' : art === 'duoduo' ? 'wink' : 'happy', 850);
    if (negativeMood) {
      startOneShot('nodsoft', 720);
    } else if (art === 'duoduo' || art === 'yangyang') {
      startOneShot('jump', 840, { extra: 30 });
    } else if (art === 'jingjing' || art === 'anan') {
      startOneShot(art==='jingjing'?'lift':'ack',450);
    } else if (art==='wanwan' || art==='didi') {
      startOneShot(art==='wanwan'?'bow':'nodsoft',art==='wanwan'?1400:600);
    } else if (art === 'taitai' || art === 'jiejie') {
      startOneShot('nod', 700);
    } else {
      const dur = art === 'juanjuan' ? 620 : art === 'diandian' ? 720 : art === 'gege' ? 560 : 680;
      startOneShot('tap', dur, { extra: 30 });
    }
  };
  const sayHi = () => {
    sound.play('hello',negativeMoodRef.current);
    // 减少动效时仍保留静态短句气泡（CSS 去掉动画），不触发位移/缩放
    const id = Date.now();
    setBubble({ id, text: negativeMood ? '我在，慢慢说。' : greeting });
    reactBriefly(negativeMood ? 'calm' : 'happy', 1500);
    if (clickTimer.current) { clearTimeout(clickTimer.current); clickTimer.current = null; }
    later(() => setBubble((b) => (b && b.id === id ? null : b)), 2600);
  };
  /** 单击与双击分开：260ms 内两次有效点按只出一句短气泡，不重复跳。 */
  const onPetClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    sound.prime();
    if (e.detail === 0) { tapPet(.6); return; }
    if (pointerMovedRef.current) { pointerMovedRef.current = false; return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    if (clickTimer.current) {
      clearTimeout(clickTimer.current); clickTimer.current = null;
      sayHi(); return;
    }
    clickTimer.current = window.setTimeout(() => { clickTimer.current = null; tapPet(relY); }, 260);
  };

  const setVars = (el: HTMLElement | null, vars: Record<string, string>) => {
    if (!el) return;
    Object.entries(vars).forEach(([k, v]) => el.style.setProperty(k, v));
  };
  const onStageMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (reducedMotion.current) return;
    const el = tiltRef.current;
    if (dragFrom.current) {
      const rawDx = e.clientX - dragFrom.current.x;
      const rawDy = e.clientY - dragFrom.current.y;
      if (Math.hypot(rawDx, rawDy) > 6) pointerMovedRef.current = true;
      const drag = dragFrom.current;
      drag.distance += Math.abs(e.clientX - drag.lastX);
      drag.lastX = e.clientX;
      if (drag.distance > 32 && !drag.rubbed && !poseLock.current) {
        drag.rubbed = true;
        patHead();
      }
      const dx = Math.max(-9, Math.min(9, rawDx * .24));
      const dy = Math.max(-4, Math.min(4, rawDy));
      setVars(el, { '--tx': `${dx}px`, '--ty': `${dy}px`, '--ry': `${dx * 0.6}deg`, '--rx': `${-dy * 0.75}deg` });
      return;
    }
    if (e.pointerType === 'touch' || !effects.follow) return;
    if (poseLock.current || currentThinking) return;
    const r = el?.parentElement?.getBoundingClientRect();
    if (!r || !r.width) return;
    const dx = Math.tanh((e.clientX - r.left - r.width / 2) / (r.width * .65));
    const dy = Math.tanh((e.clientY - r.top - r.height / 2) / (r.height * .6));
    idleResumeAtRef.current = Date.now() + 1400;
    window.clearTimeout(gazeTimer.current);
    gazeTimer.current = window.setTimeout(resetTilt, 1200);
    setVars(el, {
      '--tx': dx * 4 + 'px', '--ty': dy * 3 + 'px', '--ry': dx * 6 + 'deg', '--rx': -dy * 5 + 'deg',
      '--gx': dx * 7 + 'px', '--gy': dy * 5 + 'px'
    });
  };
  const onStageDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    pointerMovedRef.current = false;
    if (reducedMotion.current || !(e.target instanceof Element)) return;
    const button = e.target.closest('button.stage-pet');
    if (!button) return;
    sound.prime();
    window.clearTimeout(gazeTimer.current);
    setMicro('none');
    button.setPointerCapture(e.pointerId);
    dragFrom.current = { x: e.clientX, y: e.clientY, lastX: e.clientX, distance: 0, rubbed: false };
    setVars(tiltRef.current, { '--sc': '.952' });
  };
  const onStageUp = () => {
    dragFrom.current = null;
    resetTilt();
  };
  const onStageLeave = () => {
    if (dragFrom.current) return;
    resetTilt();
    if (!poseLock.current && !currentThinking) setLook('center');
  };
  /** 立刻合入乐观值，但最终以服务端返回的 pet 为准；连点以最后一次为准，失败只回滚这次。 */
  const patchPet = async (patch: Record<string, unknown>, petId = currentPetId) => {
    if (!petId) return false;
    const seq = (saveSeq.current[petId] || 0) + 1;
    saveSeq.current[petId] = seq;
    const optimistic: Record<string, unknown> = {};
    if (patch.characterId && currentPet) optimistic.kit=currentPet.kit||currentPet.character_id;
    for (const [k, v] of Object.entries(patch)) optimistic[ROW_KEY[k] || k] = v;
    setPets((list) => list.map((p) => p.id === petId ? { ...p, ...optimistic } as PetRow : p));
    setSaveError('');
    try {
      // Keep commits in the same order as rapid expression / outfit selections.
      const request = (saveQueue.current[petId] || Promise.resolve()).then(async () => {
        const r = await fetch(`/api/pets/${petId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
        if (!r.ok) throw new Error('保存失败');
        return r.json();
      });
      saveQueue.current[petId] = request.then(() => {}, () => {});
      const j = await request;
      if (j?.pet && seq >= (confirmedSeqRef.current[petId] || 0)) {
        confirmedSeqRef.current[petId] = seq;
        confirmedPetsRef.current[petId] = j.pet;
      }
      if (saveSeq.current[petId] === seq && j.pet) {
        setPets((list) => list.map((p) => p.id === petId ? { ...j.pet, sessionCount: p.sessionCount, lastAt: p.lastAt, lastPreview: p.lastPreview, sessionId: p.sessionId } as PetRow : p));
      }
      return true;
    } catch {
      // 只有最后一次意图失败才回滚到「最近一次成功的装扮」，慢响应不覆盖新意图
      if (saveSeq.current[petId] === seq) {
        const fallback = confirmedPetsRef.current[petId];
        if (fallback) setPets((list) => list.map((p) => p.id === petId ? { ...fallback, sessionCount: p.sessionCount, lastAt: p.lastAt, lastPreview: p.lastPreview, sessionId: p.sessionId } as PetRow : p));
        setSaveError('保存失败，请重试');
      }
      return false;
    }
  };
  const pickExpression = (expression: Expression) => {
    if (!currentPet) return;
    reactBriefly(null);
    if (expression !== selectedExpr) void patchPet({ expression });
    if (!reducedMotion.current && !poseLock.current && !streaming) {
      const cheerful = ['happy', 'excited', 'wink'].includes(expression);
      startOneShot(cheerful && !negativeMood ? 'jump' : 'nodsoft', cheerful && !negativeMood ? 840 : 600);
    }
  };
  const pickCharacter = (characterId: string) => {
    if (!currentPet || characterId === currentPet.character_id) return;
    void patchPet({ characterId, color:currentPet.color||characterOf(currentPet.character_id).color });
  };
  const savePersona = async () => {
    if (!currentPet) return;
    const trimmed = draftName.trim();
    if (!trimmed) { setNameError('名字不能为空'); return; }
    setNameError('');
    const ok = await patchPet({ name: trimmed, persona: draftPersona, preset: presetKey });
    if (ok) { setSavedTip(true); setPanelView('main'); setTimeout(() => setSavedTip(false), 1800); }
  };
  const toggleMemory = async () => {
    if (!currentPet) return;
    const petId = currentPet.id;
    const key = `mem:${petId}`;
    if (busyRef.current[key]) return;
    busyRef.current[key] = true;
    const next = !memOn; setMemOn(next);
    if (!next) setCheckIn(undefined);
    try {
      const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ petId, memoryEnabled: next }) });
      if (!r.ok) throw new Error();
      await feed.load();
    } catch {
      if (curPetRef.current === petId) setMemOn(!next);
      setSaveError('记忆开关没保存成功');
    } finally { delete busyRef.current[key]; }
  };
  const openMemory = useCallback((message?: Msg) => {
    if (!currentPetId) return;
    setMemorySource(message ? {content: message.content, sourceMessageId: message.id, scope: quoteScope(message.content)} : null);
    setAppearance(true);
    setPanelView('memory');
  }, [currentPetId, setAppearance]);

  const empty = messages.length === 0 && !streaming && !opening;
  const toggleRoomMemory=async()=>{
    if (!group || savingRoom || streaming) return;
    setSavingRoom(true);
    const sharedMemory=!group.sharedMemory;
    try {
      const res=await fetch('/api/sessions/'+encodeURIComponent(group.id),{method:'PATCH',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({sharedMemory})});
      if (!res.ok) throw new Error();
      setGroups(old=>old.map(r=>r.id===group.id?{...r,sharedMemory}:r));
    } catch { toast('群聊设置未能保存'); }
    finally { setSavingRoom(false); }
  };
  const chooseTarget=(pet?:PetRow)=>{
    if (archived || streaming) return;
    sound.prime();
    sound.play('tap',negativeMood,roleCard(pet?.role_id).id);
    setTargetId(pet?.id);
    if (drawerMode) setAppearance(false);
    taRef.current?.focus();
  };
  const canIdle=!preview && !streaming && !narration.speaker && !input.trim() && !negativeMood && !patting && !bubble && !reaction && !voice.active && !entering && pose==='idle' && micro==='none';
  const onStageAnimEnd = (e: ReactAnimationEvent<HTMLButtonElement>) => {
    if (e.target !== e.currentTarget) return;
    if ((e.animationName === 'pet-nod' && poseRef.current === 'nod') || (e.animationName === 'pet-bow-light' && poseRef.current === 'bowlight')) {
      finishOneShot(nodTokenRef.current);
    }
  };
  const effectsLink = '/settings?tab=appearance&pet=' + (currentPetId || '') + '&session=' + (currentId || '');

  return (
    <div className={`workspace ${appearanceOpen ? 'with-appearance' : ''}`}>
      <Sidebar active="chat" pets={pets} groups={groups} onCreateGroup={()=>setNewGroup(true)}
        currentPetId={currentPetId} currentSessionId={currentId} sessions={sessions} onRemoveSession={removeSession}
        onMemory={group?undefined:()=>openMemory()} onOpenPet={(id,sid,at)=>{
          if (sid && currentPet?.id===id && sessions.some(s=>s.id===sid)) selectSession(sid,at);
          else void openSession(id,sid,at);
        }}
        onNewPetSession={newSessionFor} onCreatePet={() => setNewPetOpen(true)}
        mobileOpen={navOpen} onCloseMobile={() => setNavOpen(false)} />

      <main className="main-col" data-voice={voice.active?voice.state:narration.speaker?'speaking':currentThinking?'thinking':'idle'} onPointerMove={onStageMove} onPointerLeave={onStageLeave}>
        <header className="chat-header">
          <div className="chat-header-left">
            <button className="mobile-nav icon-btn" aria-label="打开宠物导航" onClick={() => setNavOpen(true)}><Menu size={20} /></button>
            <button ref={appearanceToggleRef} aria-expanded={appearanceOpen} className="chat-header-pill" aria-label={group?'查看群聊成员':`打开${currentPet?.name || '宠物'}的外观与性格`} onClick={() => { setPanelView('main'); setAppearance(!appearanceOpen || panelView !== 'main'); }}>
              {group && <UsersRound size={16}/>}
              {currentPet && <PetAvatar pet={currentPet} expr={selectedExpr} size="sm" />}
              <span className="chat-header-name">{group?.title || currentPet?.name || '陪伴'}</span>
            </button>
          </div>
          <div className="chat-header-actions">
            {(narration.speaker || narration.preparing) && <button className="icon-btn stop-reading" data-loading={!!narration.preparing} aria-label="停止朗读" title={narration.preparing?'正在准备声音，点击取消':'停止朗读 (Esc)'} onClick={narration.stop}>
              <Square size={13} fill="currentColor"/>
            </button>}
            <button className="icon-btn" role="switch" aria-label="点击音效" aria-checked={effects.sound}
              disabled={voice.active} onClick={()=>effects.change('sound')}
              title={voice.active ? '语音输入期间已静音' : effects.sound ? '关闭点击音效' : '开启点击音效'}>
              {effects.sound && !voice.active ? <Volume2 size={17}/> : <VolumeX size={17}/>}
            </button>
            <button className="icon-btn" title={compact ? '展开宠物' : '收起宠物'} aria-label={compact ? '展开宠物' : '收起宠物'} onClick={() => setCompact(v => !v)}>
              {compact ? <ChevronsUpDown size={18} /> : <ChevronsDownUp size={18} />}
            </button>
            <a className="icon-btn compact-effects" href={effectsLink} title="外观特效" aria-label="外观特效"><SlidersHorizontal size={17}/></a>
            <button className="icon-btn mobile-nav" title={group?'再建一个群聊':'新对话'} aria-label={group?'再建一个群聊':'新对话'} onClick={() => group?setNewGroup(true):currentPet && newSessionFor(currentPet.id)}><SquarePen size={17} /></button>
            {currentPet && <HistoryMenu key={currentPet.id} petId={currentPet.id} petName={currentPet.name} sessions={sessions} onOpen={selectSession}/>}
          </div>
        </header>

        {group ? <GroupStage key={group.id} members={members} target={target?.id} onTarget={chooseTarget} busy={streaming} planned={proposed?.speakers}
          compact={compact} speaker={narration.speaker||live?.speakerId} thinking={!narration.speaker&&currentThinking} soft={negativeMood} idle={!streaming&&!negativeMood&&!voice.active&&!input.trim()} question={live?.question||''}/>
        : <section className={'pet-stage' + (compact ? ' compact' : '')} aria-label="宠物舞台" onPointerDown={onStageDown} onPointerUp={onStageUp} onPointerCancel={onStageUp}>
          <button
            title="轻点互动，摸摸头，双击打招呼"
            className={`stage-pet${voice.state==='listening' ? ' listening' : currentThinking || voice.state==='decoding' ? ' thinking' : liveText||narration.speaker ? ' speaking' : ''} char-${currentArt} role-${currentRole.id}${quietRole.current?' soft-motion':''}${negativeMood ? ' mood-negative' : ''} pose-${pose}${pulse ? ' pulse' : ''}${patting ? ' patting' : ''}`}
            data-char={currentArt}
            style={{'--pet-scale':(displayedPet?.size||100)/100} as React.CSSProperties}
            aria-label={`点一点${currentPet?.name || '宠物'}，摸头顶会有反应`}
            onClick={onPetClick}
            onDoubleClick={(e) => e.preventDefault()}
            onAnimationEnd={onStageAnimEnd}
          >
            <span ref={tiltRef} className={`stage-tilt${entering ? ' entering' : ''}${micro === 'none' ? '' : ` micro-${micro}`}`}>
              {currentPet ? <PetArtwork pet={displayedPet} expr={stageExpr} motion={{ look: voice.state==='listening'?{x:0,y:4}:look === 'center' ? undefined : LOOK[look], blink, idle:canIdle?currentRole.id:undefined }} /> : <div className="stage-placeholder">朵朵</div>}
            </span>
          </button>
          {!!tapKey && !negativeMood && !compact && !streaming && <TapAccent key={tapKey} art={currentArt} />}
          {bubble && <div className="stage-bubble" key={bubble.id} role="status">{bubble.text}</div>}
          {hearts > 0 && <div className="stage-hearts" key={`h-${hearts}`} aria-hidden="true"><i>♥</i><i>♥</i><i>♥</i></div>}
          {sparkle > 0 && <div className="stage-sparkle" key={`s-${sparkle}`} aria-hidden="true"><i>✦</i><i>✧</i><i>✦</i></div>}
          {!compact && currentThinking && <span className="stage-note">想一想…</span>}
        </section>}

        <div className="messages" ref={scrollRef} onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          nearBottomRef.current = near;
          setAtBottom(near);
        }}>
          {loadError && <div className="error-box" role="alert"><div>{loadError}</div><div className="actions"><button onClick={() => currentPetId ? openSession(currentPetId, currentId) : location.reload()}>重新加载</button>{!currentPet && <a href="/">返回聊天</a>}</div></div>}
          {!opening && currentId && historyCursor[currentId] && <button className="older-messages" disabled={!!loadingHistory} onClick={() => loadHistory('before')}>
            {loadingHistory === 'before' ? '加载中…' : '查看更早的消息'}
          </button>}
          <Transcript messages={messages} sessionId={currentId} appointments={feed.data?.appointments} pet={currentPet} onRead={streaming||voice.active?undefined:narration.replay} expression={selectedExpr} highlight={highlight}
            members={group?members:undefined} canRemember={!!currentPet && memOn} onRemember={openMemory} receipts={receipts} reload={feed.load}/>
          {newerCursor && <button className="older-messages" disabled={!!loadingHistory} onClick={() => loadHistory('after')}>{loadingHistory === 'after' ? '加载中…' : '查看后续消息'}</button>}
          {opening && !streaming && <div className="empty"><span>正在打开对话…</span></div>}
          {empty && currentPet && !loadError && <div className="empty welcome">
            <strong style={{visibility:bubble?.text===greeting ? 'hidden' : 'visible'}}>{greeting}</strong>
            <div className="starters">{[starter, '今天有点累', '陪我随便聊聊'].map(text => (
              <button key={text} onClick={() => {
                if (!currentId || !currentPetId) return;
                const draft = input + text;
                setDrafts(prev => ({ ...prev, [currentId]: draft }));
                writeStoredDraft(currentPetId, currentId, draft);
                taRef.current?.focus();
              }}>{text}</button>
            ))}</div>
          </div>}
          {empty && group && !archived && <div className="empty welcome room-welcome">
            <strong>想和大家聊点什么？</strong>
            <div className="starters">{['你们觉得周末该出门还是宅家？','来给书店门口的小猫起个名吧','我只想说说，先别给建议'].map(t=>
              <button key={t} onClick={()=>{updateDraft(input+t);taRef.current?.focus()}}>{t}</button>)}</div></div>}
          {live && <div className="msg assistant live"><div className="bubble">{live.text || <span className="typing" aria-label="正在输入"><i /><i /><i /></span>}</div>{speaker && <div className="msg-meta"><PetAvatar pet={speaker} expr={group?undefined:selectedExpr} size="sm" /><span>{speaker.name}{live.thinking ? ' · 思考中' : ''}</span></div>}</div>}
          {!streaming && !newerCursor && memOn && currentPet && currentId && feed.data?.calendar &&
            messages.findLast(m=>m.role==='user')?.id===feed.data.calendar.id &&
            <CalendarAction draft={feed.data.calendar} key={feed.data.calendar.id} petId={currentPet.id}
              name={currentPet.name} sessionId={currentId} reload={feed.load}/>}
          {currentError?.code==='GROUP_PAUSED' && currentId ? <div className="circle-paused" role="status">
            <span>围聊已暂停</span>
            <button onClick={()=>retryError(currentError)}>继续围聊</button>
            <button onClick={()=>void endCircle(currentId,currentError)}>先聊到这</button>
          </div> : currentError && <div className="error-box" role="alert"><div>{currentError.message}</div><div>{currentError.hint}</div><div className="actions">{currentError.retry && <button onClick={() => retryError(currentError)}>重试</button>}<a href={`/settings?tab=model&pet=${currentPetId || ''}&session=${currentId || ''}`}>去设置</a></div></div>}
          {!atBottom && !newerCursor && messages.length > 0 && <button className="jump-latest" onClick={jumpLatest}>回到最新</button>}
        </div>

        {currentId && currentPet && !newerCursor && !streaming && !opening && !voice.active && memOn &&
          <CheckInCard key={currentId} name={currentPet.name} invitation={currentRole.checkIn} notes={notes} current={selectedCheckIn} reload={feed.load}
            onOpen={note=>{
              if (currentId!==curSidRef.current) return;
              setCheckIn(note ? {code:note.code, stamp:note.updated_at} : undefined);
              taRef.current?.focus();
            }} />}
        {currentPet && currentId && memOn && feed.data?.care?.greetings && !input && !opening && atBottom &&
          !streaming && !newerCursor && !voice.active && !narration.speaker && !negativeMood && !bubble && !loadingHistory &&
          !selectedCheckIn && !feed.data.calendar && !notes.some(n=>n.check_in_day && n.check_in_day<=dayKey()) &&
          !navOpen && !moodOpen && !newPetOpen && !newGroup && (!appearanceOpen || !drawerMode && panelView==='main') &&
          !loadError && !currentError && !highlight && <Visit key={currentId+feed.data.care.preview.day}
            care={feed.data.care} pet={currentPet} sessionId={currentId} onOpen={(draft,note)=>{
              if (currentId!==curSidRef.current || draftsRef.current[currentId]) return;
              if (note) setCheckIn(note);
              else updateDraft(draft);
              taRef.current?.focus();
            }}/>}
        {archived ? <div className="history-footer">群里不足两位伙伴，已保留历史消息。<button onClick={()=>setNewGroup(true)}>新建群聊</button></div>
        : newerCursor ? <div className="history-footer">
          正在回看聊天记录<button onClick={jumpLatest}>回到最新 <ChevronRight size={15}/></button>
        </div> : <div className="composer">
          <div className="composer-inner">
            {proposed?.speakers.length===0 && <small role="status" className="turn-choice">{proposed.reason}</small>}
            <div className="composer-input">
              <textarea ref={taRef} rows={1} value={input+voice.interim} disabled={!currentId} readOnly={voice.active} aria-label="消息输入"
                placeholder={!currentId&&opening?'正在打开对话…':voice.active?'松口气，慢慢说…':group?target?'这次请'+target.name+'回答…':'想和大家说点什么？':`想和${currentPet?.name || '伙伴'}说点什么？`}
                onChange={e=>updateDraft(e.target.value)}
                onKeyDown={e=>{
                  if (e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !voice.active) {
                    e.preventDefault(); void send(input);
                  }
                }}/>
            </div>
            <div className="composer-toolbar">
              <div className="mood-chip">
                <button className="mood-btn" aria-label={mood?moodLabel(mood):'我的心情'} aria-expanded={moodOpen} onClick={() => setMoodOpen((v) => !v)}><MoodSticker mood={mood || 'calm'} size={24} /><span>{mood ? moodLabel(mood) : '我的心情'}</span><ChevronDown size={14} /></button>
                {moodOpen && <div className="mood-pop">{MOODS.map((m) => <button key={m.key} className={'mood-opt' + (mood === m.key ? ' on' : '')} onClick={() => pickMood(m.key)}><MoodSticker mood={m.key} size={32} /><span>{m.label}</span></button>)}</div>}
              </div>
              {group ? <>
                <label className={'memory-link room-target'+(target?' selected':'')}>
                  <AtSign size={15}/><span>{target?.name||(mode==='chat'?'围聊':mode==='auto'?'自动':'全员')}</span><ChevronDown size={13}/>
                  <select aria-label="选择回应伙伴" value={target?.id||mode} disabled={streaming}
                    onChange={e=>{
                      const value=e.target.value;
                      if (value==='all'||value==='auto'||value==='chat') setReplyModes(prev=>({...prev,[group.id]:value}));
                      chooseTarget(members.find(p=>p.id===value));
                    }}>
                    <option value="chat">围聊 · 互相接话</option>
                    <option value="auto">自动 · 按需回应</option>
                    <option value="all">全员</option>
                    {members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
                {mode==='chat' && !target && !streaming && !input && !voice.active && !currentError &&
                  <button className="circle-invite" disabled={opening||!!loadError} title="让伙伴自己接话，聊完就停，最多六句"
                    onClick={()=>void send(circleInvite)}>{circleInvite}</button>}
                {proposed && proposed.speakers.length>0 && !target && <span className="turn-preview" role="status"
                  title={(proposed.reason==='围聊'?'先开口':proposed.reason)+' · '+proposed.speakers.map(p=>p.name).join('、')}
                  aria-label={(proposed.reason==='围聊'?'先开口的伙伴：':'预计回应的伙伴：')+proposed.speakers.map(p=>p.name).join('、')}>
                  {proposed.speakers.map((p,i)=><PetAvatar key={p.id+i} pet={p} size="sm"/>)}
                </span>}
              </> : <button className="memory-link" onClick={() => openMemory()} title="管理记忆" aria-label="管理记忆">
                <BookHeart size={17} />{turnScope!=='shared' ?
                  <span role="status" className="turn-scope">{turnScope==='skip'?'不存入记忆':scopeLabel(turnScope,currentPet?.name || '当前伙伴')}</span>
                  : memOn ? (recalled.length ? '记忆 · ' + recalled.length : '记忆') : '记忆已暂停'}
              </button>}
              {voice.control}
              {streaming ? <button className="btn-send" onClick={interrupt} title={group?'停止回复 (Esc)':'停止回复'} aria-label="停止回复"><Square size={15} fill="currentColor"/></button> :
              <button className="btn-send" disabled={voice.active || proposed?.speakers.length===0 || !input.trim() || !currentId || opening || !!loadError} onClick={() => void send(input)} title="发送" aria-label="发送"><ArrowUp size={21} strokeWidth={2.4} /></button>}
            </div>
          </div>
        </div>}
      </main>

      {appearanceOpen && <button className="appearance-scrim" tabIndex={-1} aria-label="关闭外观面板" onClick={() => setAppearance(false)} />}
      <aside className={'appearance-panel' + (appearanceOpen ? ' open' : ' closed')} aria-label={group?'群聊详情':'宠物外观与性格'} ref={panelRef}>
        <div className="appearance-head">
          <a className="icon-btn effect-link" aria-label="打开外观特效设置" title="外观特效" href={effectsLink}><SlidersHorizontal size={16}/></a>
          <h2>{group?'群聊详情':currentPet?.name || '宠物'}</h2>
          <button className="icon-btn" aria-label="收起设置" onClick={() => { setAppearance(false); appearanceToggleRef.current?.focus(); }}><X size={16} /></button>
        </div>
        <div className="appearance-body">
          {appearanceOpen && group && <GroupDetails members={members} busy={streaming||savingRoom}
            sharing={group.sharedMemory} toggleSharing={toggleRoomMemory} target={target?.id} onTarget={chooseTarget}
            onPrivate={p=>{if(drawerMode)setAppearance(false);void openSession(p.id,p.sessionId)}} remove={()=>removeSession(group.id)}/>}
          {appearanceOpen && panelView === 'main' && currentPet && displayedPet && <>
            <ExpressionWheel key={currentPet.id} pet={currentPet} display={displayedPet} onPreview={setPreview} onPick={pickExpression} onShape={pickCharacter} />
            <AppearanceControls key={'controls-'+currentPet.id} pet={preview?.size ? displayedPet : currentPet} initialGroup={initialGroup}
              onPreview={setPreview} onChange={patch=>{setPreview(null);void patchPet(patch);}}/>
            <div className="settings-rows">
              <button className="row-item" onClick={() => setPanelView('identity')}><span>昵称</span><div>{currentPet.name}</div><ChevronRight className="row-chev" size={15} /></button>
              <button className="row-item" onClick={() => setPanelView('role')}><span>性格</span><div>{currentRole.trait}</div><ChevronRight className="row-chev" size={15} /></button>
              <button className="row-item" onClick={() => setPanelView('bond')}><span>相处记录</span><div>{feed.data?.bond.stage||'查看'}</div><ChevronRight className="row-chev" size={15} /></button>
              <button className="row-item" onClick={() => setPanelView('style')}><span>语气</span><div>{STYLE_PRESETS[(currentPet.preset || 'gentle') as StyleId]?.label || '温柔'}</div><ChevronRight className="row-chev" size={15} /></button>
              <button className="row-item" onClick={() => openMemory()}><span>可用记忆</span>
                <div>{memOn ? shared.length+' 条' : '已暂停'}</div><ChevronRight className="row-chev" size={15} /></button>
              <button className="row-item danger" onClick={() => removePet(currentPet.id)}>删除这只宠物</button>
            </div>
          </>}

          {panelView === 'identity' && currentPet && <div className="panel-view">
            <div className="panel-view-head"><button onClick={() => setPanelView('main')} aria-label="返回">‹</button><h3>昵称</h3></div>
            <label className="field-label">名字<input className="form-input" value={draftName} maxLength={12} aria-invalid={Boolean(nameError)} onChange={(e) => { setDraftName(e.target.value); if (nameError) setNameError(''); }} /></label>
            {nameError && <div className="field-error" role="alert">{nameError}</div>}
            <div className="presets">
              {VISIBLE_STYLES.map((k) => <button key={k} className={'preset-chip' + (presetKey === k ? ' on' : '')} onClick={() => setPresetKey(k)}>{STYLE_PRESETS[k].label}</button>)}
            </div>
            <p className="preset-desc">{STYLE_UI_DESC[presetKey as StyleId] || STYLE_UI_DESC.gentle}</p>
            <button className="btn-save" onClick={savePersona}>{savedTip ? '已保存' : '保存昵称与风格'}</button>
            <MemoryPreview key={JSON.stringify([currentId, currentPet.name, currentPet.preset, memOn])}
              petId={currentPet.id} sessionId={currentId} checkIn={selectedCheckIn ? checkIn : undefined} label="提示词与记忆" />
          </div>}

          {appearanceOpen && panelView==='role' && currentPet && <RolePanel key={currentPet.id} pet={currentPet}
            onListen={naturalVoice && !voice.active && !streaming ? narration.replay : undefined}
            playing={narration.speaker==='voice-preview'} preparing={narration.preparing==='voice-preview'} stopPreview={narration.stopPreview}
            onApply={roleId=>patchPet({roleId,preset:roleCard(roleId).defaultStyle})}
            onShape={pickCharacter} onBack={()=>setPanelView('main')}/>}

          {panelView === 'style' && currentPet && <div className="panel-view">
            <div className="panel-view-head"><button onClick={() => setPanelView('main')} aria-label="返回">‹</button><h3>语气</h3></div>
            <div className="presets">
              {VISIBLE_STYLES.map((k) => <button key={k} className={'preset-chip' + (presetKey === k ? ' on' : '')} onClick={() => setPresetKey(k)}>{STYLE_PRESETS[k].label}</button>)}
            </div>
            <p className="preset-desc">{STYLE_UI_DESC[presetKey as StyleId] || STYLE_UI_DESC.gentle}</p>
            <label className="field-label">自定义说话方式<textarea value={draftPersona} maxLength={200} onChange={(e) => setDraftPersona(e.target.value)} placeholder="例如：叫我小纸片，语气慢一点。" /></label>
            <button className="btn-save" onClick={savePersona}>{savedTip ? '已保存' : '保存设定'}</button>
          </div>}

          {appearanceOpen && panelView==='bond' && currentPet && <BondPanel key={currentPet.id}
            pet={currentPet} bond={feed.data?.bond} care={feed.data?.care} notes={notes} enabled={memOn} reload={feed.load}
            onContinue={currentId && !newerCursor && !streaming && !voice.active && !opening && !loadError && !selectedCheckIn &&
              !notes.some(n=>n.check_in_day && n.check_in_day<=dayKey()) ? n=>{
                setCheckIn({code:n.code,stamp:n.updated_at});
                setPanelView('main');
                if (drawerMode) setAppearance(false);
                setFocusThread(currentId);
              }:undefined}
            save={callMe=>patchPet({callMe})} onBack={()=>setPanelView('main')} onMemory={()=>openMemory()} />}
          {appearanceOpen && panelView === 'memory' && currentPet && <MemoryPanel feed={feed} checkIn={selectedCheckIn ? checkIn : undefined}
            key={[currentPet.id, currentId, memorySource?.sourceMessageId].join(':')}
            petId={currentPet.id} petName={currentPet.name} sessionId={currentId} enabled={memOn} recalled={recalled}
            streaming={streaming} initialNote={memorySource} onToggle={toggleMemory} onBack={() => setPanelView('main')} />}
          {saveError && <div className="inline-error" role="alert">{saveError}</div>}
        </div>
      </aside>

      {newPetOpen && <PetCreator busy={creating} onClose={() => setNewPetOpen(false)} onCreate={createPet}/>}
      {newGroup && <GroupCreator pets={pets} initial={currentPet?.id} close={()=>setNewGroup(false)}
        add={()=>{setNewGroup(false);setNewPetOpen(true)}} create={createGroup}/>}
    </div>
  );
}
