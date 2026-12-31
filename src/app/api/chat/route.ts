import { getDb, runWithVisitor } from '@/lib/db';
import {
  LlmRequestError,
  chatStream,
  getLlmConfig,
  isSharedDemoKey,
  needsApiKey,
  isValidFinishReason,
  type StreamMeta,
} from '@/lib/llm';
import { withVisitor } from '@/lib/visitor';
import {
  FREE_DAILY_LIMIT,
  bumpVisitorUsed,
  getVisitorUsed,
  readVisitor,
  visitorCookie,
} from '@/lib/quota';
import { startTrace } from '@/lib/reply-trace';
import { replyLabel } from '@/lib/reply-mode';
import { calendarDraft, calendarOperation, calendarReply } from '@/lib/check-ins';
import { asksSource } from '@/lib/recall';
import { chatContext, groupContext, sourceReply } from '@/lib/chat-context';
import {
  maybeSummarize,
  queueMemoryExtraction,
  recoverPendingMemoryJobs,
} from '@/lib/memory';
import {
  beginChatAttempt,
  commitChatSuccess,
  registerActiveChat,
  releaseChatAttempt,
  touchChatLock,
  unregisterActiveChat,
} from '@/lib/chat-lock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Some responses end in “。3” or “。3｜3”. Hold just this possible control
// suffix across chunks. A following word (“。3点”) releases the number again.
function handoffSuffix(sent:string, piece:string) {
  const boundary=/[。！？!?]\s*$/.test(sent) ? '。' : '';
  return (boundary+piece).match(/(?:[|｜]\s*(?:\d+\s*[|｜]\s*)?\d*|(?<=[。！？!?])\s*\d(?:\s*[|｜]\s*\d*)?)\s*[。.!！]?\s*$/)?.[0];
}

export async function POST(req: Request) {
  return withVisitor(req, () => handleChatPost(req));
}

async function handleChatPost(req: Request) {
  const body = await req.json().catch(() => null) || {};
  const sessionId: string = typeof body.sessionId === 'string' ? body.sessionId : '';
  const inputContent = typeof body?.content === 'string' ? body.content.trim() : '';
  if (inputContent.length > 12000) {
    return Response.json({ error: '一次最多发送 12000 字，请分段发送', code: 'BAD_REQUEST' }, { status: 400 });
  }
  const resend = Boolean(body.resend);
  const retryUserMessageId =
    typeof body.userMessageId === 'string' && body.userMessageId.trim()
      ? body.userMessageId.trim()
      : null;

  if (!sessionId || (!inputContent && !resend) || (body.targetId!=null && typeof body.targetId!=='string')) {
    return Response.json({ error: '缺少 sessionId 或 content', code: 'BAD_REQUEST' }, { status: 400 });
  }

  if (body.replyMode!==undefined && !['chat','auto','all'].includes(body.replyMode))
    return Response.json({error:'请选择回应方式',code:'BAD_REQUEST'},{status:400});
  const db = getDb();
  const operation=!resend && db.prepare('SELECT 1 FROM sessions WHERE id=? AND pet_id IS NOT NULL').get(sessionId)
    ? calendarOperation(inputContent,sessionId) : undefined;
  const visitor = readVisitor(req);
  const cfg = getLlmConfig();
  const sourceOnly=asksSource(resend ? String(db.prepare(
    "SELECT content FROM messages WHERE session_id=? AND role='user' AND (? IS NULL OR id=?) ORDER BY created_at DESC,rowid DESC LIMIT 1"
  ).pluck().get(sessionId,retryUserMessageId,retryUserMessageId)||'') : inputContent);
  if (!operation && !sourceOnly && needsApiKey(cfg.baseUrl, cfg.apiKey)) {
    return Response.json({
      code: 'NO_KEY', error: '还没有连接对话模型',
      hint: '在设置里配置模型后就能聊天。输入框中的内容会保留。', userPersisted: resend,
    }, { status: 400 });
  }
  const sharedDemo = !operation && !sourceOnly && isSharedDemoKey();
  const setCookie = visitor.isNew ? visitorCookie(visitor.vid) : null;

  if (sharedDemo && getVisitorUsed(visitor.vid) >= FREE_DAILY_LIMIT) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (setCookie) headers['Set-Cookie'] = setCookie;
    return new Response(
      JSON.stringify({
        error: `今天的 ${FREE_DAILY_LIMIT} 条免费对话已用完`,
        code: 'QUOTA',
        hint: '到设置页填写自己的 API Key 就可以继续聊，配置只对当前访客生效。',
        userPersisted: resend,
      }),
      { status: 429, headers }
    );
  }

  // 会话级原子占位：写入用户消息或调用模型之前先判断互斥
  const begin = beginChatAttempt({
    sessionId,
    content: inputContent,
    resend,
    userMessageId: retryUserMessageId,
    targetId: body.targetId,
    replyMode: body.replyMode,
  });
  if (!begin.ok) {
    return Response.json(
      {
        error: begin.error,
        code: begin.code,
        hint: begin.hint,
        userPersisted: false,
      },
      { status: begin.status }
    );
  }

  if (sharedDemo) bumpVisitorUsed(visitor.vid);

  const runId = begin.runId;
  const sessionPetId = begin.session.pet_id ?? null;
  if (!operation && !sourceOnly && !begin.members.length) void recoverPendingMemoryJobs(5).catch(() => {});
  const sourceMessageId = begin.userMessageId;
  const encoder = new TextEncoder();
  const modelCtrl = new AbortController();
  let reqAbortListener: (() => void) | null = null;
  const onReqAbort = () => {
    try {
      modelCtrl.abort();
    } catch {
      // 已结束
    }
  };
  if (req.signal.aborted) modelCtrl.abort();
  else {
    reqAbortListener = onReqAbort;
    req.signal.addEventListener('abort', onReqAbort, { once: true });
  }
  registerActiveChat(runId, sessionId, modelCtrl);

  let released = false;
  let succeeded = false;
  const release = (status: 'failed' | 'aborted') => {
    if (released) return;
    released = true;
    unregisterActiveChat(runId);
    releaseChatAttempt({ sessionId, runId, status });
  };
  // Make a stopped circle resumable even between two speakers or while preparing the context.
  if (begin.circle) modelCtrl.signal.addEventListener('abort',()=>runWithVisitor(visitor.vid,()=>release('aborted')),{once:true});
  const cleanup = () => {
    unregisterActiveChat(runId);
    if (reqAbortListener) req.signal.removeEventListener('abort', reqAbortListener);
    if (!released && !succeeded) release('aborted');
  };

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      const stopHeartbeat = () => {
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        stopHeartbeat();
        try {
          controller.close();
        } catch {
          // 已经关闭
        }
      };
      const sendRaw = (text: string) => {
        if (closed) return false;
        try {
          controller.enqueue(encoder.encode(text));
          return true;
        } catch {
          closed = true;
          stopHeartbeat();
          return false;
        }
      };
      const send = (obj: unknown) => sendRaw(`data: ${JSON.stringify(obj)}\n\n`);
      let trace:ReturnType<typeof startTrace>|undefined;
      const sendError = (
        code: string,
        message: string,
        hint: string,
        partial?: string
      ) => {
        trace?.end(code);
        send({
          type: 'error',
          code,
          message,
          hint,
          partial: partial && partial.trim() ? partial : undefined,
          userPersisted: true,
          userMessageId: sourceMessageId,
        });
      };
      const lockOwned = () =>
        Boolean(
          db
            .prepare('SELECT 1 FROM chat_locks WHERE session_id = ? AND request_id = ?')
            .get(sessionId, runId)
        );
      const sessionAlive = () => {
        const cur = db.prepare('SELECT pet_id FROM sessions WHERE id = ?').get(sessionId) as
          | { pet_id: string | null }
          | undefined;
        return Boolean(cur && (cur.pet_id ?? null) === sessionPetId);
      };
      const sourceAlive = () =>
        Boolean(
          db
            .prepare('SELECT 1 FROM messages WHERE id = ? AND session_id = ?')
            .get(sourceMessageId, sessionId)
        );

      // 心跳：模型思考/长延迟期间也持续写入；页面断开时尽快感知并释放占用
      let beatCount = 0;
      heartbeat = setInterval(() => {
        if (closed) {
          stopHeartbeat();
          return;
        }
        beatCount++;
        if (beatCount % 5 === 0) touchChatLock(sessionId, runId);
        if (!sendRaw(': ping\n\n')) {
          stopHeartbeat();
          try {
            modelCtrl.abort();
          } catch {
            // 已结束
          }
          release('aborted');
          close();
        }
      }, 1000);

      let full = '';
      let lastTouch = Date.now();

      try {
        if (operation && sessionPetId) {
          db.prepare('UPDATE messages SET calendar_action=? WHERE id=?').run(operation,sourceMessageId);
          trace=startTrace(runId,sessionPetId,'日历');
          const draft=calendarDraft(sessionId,sessionPetId);
          if (!draft) db.prepare("UPDATE messages SET calendar_action='closed' WHERE id=?").run(sourceMessageId);
          trace.matched('calendar',0,[]);
          trace.first();
          const text=draft ? calendarReply(draft) : '我的记忆暂停了。开启记忆后，就能在日历里约好再聊。';
          const saved=commitChatSuccess({sessionId,runId,userMessageId:sourceMessageId,petId:sessionPetId,text});
          if (!saved.ok) { release('failed'); sendError(saved.code,'没能创建回访草稿','请重新发起。'); close(); return; }
          trace.end('done',saved.messageId);
          succeeded=true;
          released=true;
          unregisterActiveChat(runId);
          send({type:'user',messageId:sourceMessageId,recalled:[]});
          send({type:'delta',text});
          send({type:'done',messageId:saved.messageId,userMessageId:sourceMessageId,text,tool:operation});
          close();
          return;
        }
        const speakers = begin.members.length ? begin.speakers : [null];
        for (const [index,speaker] of speakers.entries()) {
          if (closed || modelCtrl.signal.aborted || !lockOwned()) { release('aborted'); close(); return; }
          full='';
          const meta: StreamMeta = { finishReason: null, sawDone: false };
          trace=startTrace(runId,speaker?.id||sessionPetId||'',begin.reason);
          const context = speaker ? await groupContext(sessionId,speaker,begin.members,begin.content,begin.circle)
            : await chatContext(sessionPetId, sessionId, '', body.checkIn, body.readAloud===true);
          const {recent,prompt,prefs,method,candidates,fallback,reply,hint}=context;
          const handoff='handoff' in context ? context.handoff : undefined;
          const selectReply='selectReply' in context ? context.selectReply : undefined;
          let drafts='';
          let mark:string|undefined;
          trace.matched(method,candidates,prefs,fallback,speaker || begin.reason==='重试' ? '' : replyLabel(reply));
          if (closed || modelCtrl.signal.aborted || !lockOwned() || !sessionAlive() || !sourceAlive()) {
            release('aborted');
            close();
            return;
          }
          if (!index) send({ type: 'user', messageId: sourceMessageId, subdued:reply.mode==='listen' || reply.mode==='support', recalled: prefs.map(p => p.code),
            ...(speaker ? { speakers:begin.speakers.map(p=>p.id), reason:begin.reason } : {}) });
          if (speaker) {
            send({type:'speaker', speakerId:speaker.id});
            if (index && sharedDemo) {
              if (getVisitorUsed(visitor.vid)>=FREE_DAILY_LIMIT) {
                release('failed');
                sendError('QUOTA','今天的免费额度已用完','前面伙伴的回复已保存。更换密钥后可以继续。');
                close();
                return;
              }
              bumpVisitorUsed(visitor.vid);
            }
          } else if (begin.inserted && !sourceOnly) void queueMemoryExtraction(sessionId, sourceMessageId).catch(() => {});
          const messages = [
            { role: 'system', content: prompt },
            ...recent.map(m => ({role:m.role, content:m.content})),
          ];
          if (sourceOnly) meta.sawDone=true;
          const stream=sourceOnly ? [sourceReply(speaker?.id||sessionPetId,prefs)] : chatStream(messages, cfg, modelCtrl.signal, {
            brief:!!selectReply, quick:'quick' in context && context.quick,
            onMeta: (m) => {
              meta.tokens=m.tokens;
              meta.finishReason = m.finishReason;
              meta.sawDone = m.sawDone;
            },
          });
          for await (const delta of stream) {
            if (modelCtrl.signal.aborted || !lockOwned() || !sessionAlive() || !sourceAlive()) {
              release('aborted');
              close();
              return;
            }
            if (Date.now() - lastTouch > 5000) {
              lastTouch = Date.now();
              touchChatLock(sessionId, runId);
            }
            // Do not expose unselected reactions, including on a partial or failed stream.
            if (selectReply) { drafts+=delta; continue; }
            // Keep handoff tokens out of the transcript, speech and partial errors, even across SSE chunks.
            const piece=(mark??'')+delta;
            // A literal bar in prose can be released as soon as it is no longer a possible suffix.
            mark=handoff ? handoffSuffix(full,piece) : undefined;
            const visible=mark ? piece.slice(0,-mark.length) : piece;
            if (!visible) continue;
            if (visible.trim()) trace.first();
            full += visible;
            if (!send({ type: 'delta', text: visible })) {
              // 客户端已断开，不再继续读取
              release('aborted');
              break;
            }
          }

          if (closed) {
            release('aborted');
            return;
          }
          if (modelCtrl.signal.aborted || req.signal?.aborted) {
            release('aborted');
            close();
            return;
          }
          if (!lockOwned() || !sessionAlive() || !sourceAlive()) {
            // 会话已删除、来源消息已删除或占用已被接管：不落库、不发送 done
            release('aborted');
            close();
            return;
          }

          const reason = meta.finishReason;
          const reasonLower = reason ? reason.toLowerCase() : '';
          // 有明确结束原因时以它为准（length / content_filter 即使带了 [DONE] 也算中断）；
          // 没有结束原因时，只有收到 [DONE] 才视为正常结束。
          const validEnd = reason ? isValidFinishReason(reason) : meta.sawDone;
          if (!validEnd) {
            release('failed');
            if (reasonLower === 'length') {
              sendError(
                'TRUNCATED',
                '回复过长被截断，没有完整结束',
                '可以点重试，让这条消息重新生成。',
                full
              );
            } else if (reasonLower === 'content_filter') {
              sendError(
                'FILTERED',
                '回复被模型内容策略中断',
                '换一种说法再试试。',
                full
              );
            } else {
              sendError(
                'INCOMPLETE',
                '回复中途断开，没有完整结束',
                '可以点重试，让这条消息重新生成。',
                full
              );
            }
            close();
            return;
          }

          if (selectReply) {
            full=selectReply(drafts);
            if (full) {
              trace.first();
              if (!send({type:'delta',text:full})) { release('aborted'); close(); return; }
            }
          }
          const text = full.trim();
          const tag=mark?.split(/[|｜]/).at(-1)?.trim().replace(/[。.!！]$/,'');
          const silent=!text && !!handoff?.mayPass && tag==='0';
          if (!text && !silent) {
            release('failed');
            sendError('EMPTY', '模型没有返回内容', '再试一次。');
            close();
            return;
          }

          const next=handoff?.next(text,tag);
          if (next) begin.speakers.push(next);
          const more=index<speakers.length-1;
          const committed = commitChatSuccess({
            sessionId,
            runId,
            userMessageId: sourceMessageId,
            petId: sessionPetId,
            speakerId:speaker?.id,more,hint,silent,
            circleIds:handoff && (silent ? handoff.spoken.slice(0,-1) : next ? [...handoff.spoken,next.id] : handoff.spoken),
            revisit:method==='check-in' ? prefs[0] : undefined,
            text,
          });
          if (!committed.ok) {
            release('failed');
            if (committed.code === 'SESSION_GONE') {
              sendError('SESSION_GONE', '会话已被删除', '');
            } else if (committed.code === 'ALREADY_REPLIED') {
              sendError(
                'ALREADY_REPLIED',
                '这条消息已经收到过回复，无需重复重试。',
                '请刷新会话查看已完成的回复。'
              );
            } else {
              sendError('LOCK_LOST', '这次回复已失效，请刷新会话后重试。', '');
            }
            close();
            return;
          }

          trace.end(silent?'skipped':'done',committed.messageId,meta.tokens);
          if (more) {
            send({type:'answer',speakerId:speaker!.id,messageId:committed.messageId,userMessageId:sourceMessageId,text});
            if (begin.circle) await new Promise(resolve=>setTimeout(resolve,380));
            continue;
          }
          succeeded = true;
          released = true;
          unregisterActiveChat(runId);
          if (silent) send({type:'settled',userMessageId:sourceMessageId});
          else send({
            type: 'done',
            speakerId:speaker?.id,
            messageId: committed.messageId,
            userMessageId: sourceMessageId,
            text,
          });
          close();
          // 会话变长时压缩旧消息（不阻塞本次回复）
          if (!speaker && !sourceOnly) void maybeSummarize(sessionId).catch(() => {});
        }
      } catch (e) {
        if (closed) {
          release('aborted');
          return;
        }
        if (e instanceof LlmRequestError) {
          if (e.code === 'ABORTED') {
            release('aborted');
            close();
            return;
          }
          release('failed');
          sendError(e.code, e.message, e.hint, full);
        } else {
          release('failed');
          sendError('UNKNOWN', String(e), '稍后重试。', full);
        }
        close();
      } finally {
        trace?.end('aborted');
        stopHeartbeat();
        cleanup();
      }
    },
    cancel() {
      try {
        modelCtrl.abort();
      } catch {
        // 已结束
      }
      // 取消回调可能脱离请求上下文，回到该访客自己的数据库释放占用
      runWithVisitor(visitor.vid, () => release('aborted'));
    },
  });

  try {
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        ...(setCookie ? { 'Set-Cookie': setCookie } : {}),
      },
    });
  } catch (e) {
    try {
      modelCtrl.abort();
    } catch {
      // 已结束
    }
    release('aborted');
    throw e;
  }
}
