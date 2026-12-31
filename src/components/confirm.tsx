'use client';

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'normal' | 'danger';
};

export type ChoiceOption = { label: string; value: string; tone?: 'normal' | 'primary' | 'danger' };
export type ChoiceOptions = {
  title: string;
  description?: string;
  options: ChoiceOption[];
  cancelValue?: string;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;
type ChoiceFn = (options: ChoiceOptions) => Promise<string>;
type ToastFn = (message: string, tone?: 'normal' | 'danger') => void;
type Pending = ConfirmOptions & { resolve: (value: boolean) => void };
type PendingChoice = ChoiceOptions & { resolve: (value: string) => void };

function trapDialogFocus(e: KeyboardEvent) {
  if (e.key !== 'Tab') return;
  const card = document.querySelector<HTMLElement>('.notice-layer .notice-card');
  if (!card) return;
  const items = Array.from(card.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'))
    .filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey) {
    if (!active || active === first || !card.contains(active)) { e.preventDefault(); last.focus(); }
  } else if (!active || active === last || !card.contains(active)) {
    e.preventDefault(); first.focus();
  }
}

const ConfirmContext = createContext<ConfirmFn>(async () => false);
const ChoiceContext = createContext<ChoiceFn>(async () => '');
const ToastContext = createContext<ToastFn>(() => {});

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function useChoice() {
  return useContext(ChoiceContext);
}

export function useToast() {
  return useContext(ToastContext);
}

/** 主界面风格的通知框：替代浏览器原生 confirm，支持 Esc 取消、Enter 确认与焦点归位。 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [pendingChoice, setPendingChoice] = useState<PendingChoice | null>(null);
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: 'normal' | 'danger' }[]>([]);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const seq = useRef(0);

  const settle = useCallback((value: boolean) => {
    setPending((cur) => { cur?.resolve(value); return null; });
  }, []);

  const settleChoice = useCallback((value: string) => {
    setPendingChoice((cur) => { cur?.resolve(value); return null; });
  }, []);

  const ask = useCallback<ConfirmFn>((options) => new Promise<boolean>((resolve) => {
    lastFocus.current = document.activeElement as HTMLElement | null;
    setPending({ ...options, resolve });
  }), []);

  const askChoice = useCallback<ChoiceFn>((options) => new Promise<string>((resolve) => {
    lastFocus.current = document.activeElement as HTMLElement | null;
    setPendingChoice({ ...options, resolve });
  }), []);

  useEffect(() => {
    if (!pendingChoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); settleChoice(pendingChoice.cancelValue ?? pendingChoice.options[pendingChoice.options.length - 1]?.value ?? ''); return; }
      trapDialogFocus(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingChoice, settleChoice]);

  useEffect(() => {
    if (!pendingChoice) return;
    return () => { lastFocus.current?.focus?.(); };
  }, [pendingChoice]);

  const toast = useCallback<ToastFn>((message, tone = 'normal') => {
    const id = ++seq.current;
    setToasts((list) => [...list, { id, message, tone }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 2400);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const target = pending.tone === 'danger' ? cancelRef.current : okRef.current;
    target?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); settle(false); return; }
      if (e.key === 'Tab') { trapDialogFocus(e); return; }
      const onButton = e.target instanceof HTMLElement && e.target.tagName === 'BUTTON';
      if (e.key === 'Enter' && !onButton) { e.preventDefault(); settle(pending.tone !== 'danger'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, settle]);

  useEffect(() => {
    if (!pending) return;
    return () => { lastFocus.current?.focus?.(); };
  }, [pending]);

  const danger = pending?.tone === 'danger';

  return (
    <ConfirmContext.Provider value={ask}>
      <ChoiceContext.Provider value={askChoice}>
      <ToastContext.Provider value={toast}>
        {children}

        {pendingChoice && (
          <div className="notice-layer">
            <div className="notice-scrim" onMouseDown={() => settleChoice(pendingChoice.cancelValue ?? '')} />
            <div
              className="notice-card"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="choice-title"
              aria-describedby={pendingChoice.description ? 'choice-desc' : undefined}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <span className="notice-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.6" /></svg>
              </span>
              <div className="notice-body">
                <h3 id="choice-title">{pendingChoice.title}</h3>
                {pendingChoice.description && <p id="choice-desc">{pendingChoice.description}</p>}
              </div>
              <div className="notice-actions">
                {pendingChoice.options.map((opt) => (
                  <button
                    key={opt.value}
                    autoFocus={opt.value === (pendingChoice.cancelValue ?? pendingChoice.options[pendingChoice.options.length - 1]?.value)}
                    className={'notice-btn' + (opt.tone === 'primary' ? ' primary' : opt.tone === 'danger' ? ' primary danger' : '')}
                    onClick={() => settleChoice(opt.value)}
                  >{opt.label}</button>
                ))}
              </div>
            </div>
          </div>
        )}

        {pending && (
          <div className="notice-layer">
            <div className="notice-scrim" onMouseDown={() => settle(false)} />
            <div
              className={'notice-card' + (danger ? ' danger' : '')}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="notice-title"
              aria-describedby={pending.description ? 'notice-desc' : undefined}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <span className="notice-icon" aria-hidden="true">
                {danger
                  ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" /></svg>
                  : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.6" /></svg>}
              </span>
              <div className="notice-body">
                <h3 id="notice-title">{pending.title}</h3>
                {pending.description && <p id="notice-desc">{pending.description}</p>}
              </div>
              <div className="notice-actions">
                <button ref={cancelRef} className="notice-btn" onClick={() => settle(false)}>{pending.cancelText || '取消'}</button>
                <button ref={okRef} className={'notice-btn primary' + (danger ? ' danger' : '')} onClick={() => settle(true)}>{pending.confirmText || '确定'}</button>
              </div>
            </div>
          </div>
        )}

        <div className="toast-layer" aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={'toast' + (t.tone === 'danger' ? ' danger' : '')}>{t.message}</div>)}
        </div>
      </ToastContext.Provider>
      </ChoiceContext.Provider>
    </ConfirmContext.Provider>
  );
}
