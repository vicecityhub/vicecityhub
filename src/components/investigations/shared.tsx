import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supa } from '../../lib/SupabaseClient';
import { statusMeta, tagMeta, typeMeta } from '../../lib/investigations';
import type { CaseStatus, ItemType, VerificationTag } from '../../lib/investigations';

/** The signed-in player (null for guests), kept in step with the Hub's own sign-in. */
export function useUser(): { user: User | null; ready: boolean } {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    supa.auth.getSession().then(({ data }) => { if (alive) { setUser(data.session?.user || null); setReady(true); } });
    const { data: { subscription } } = supa.auth.onAuthStateChange((_e, session) => setUser(session?.user || null));
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);
  return { user, ready };
}

/** Opens the Hub's own sign-in window (the same one the header uses). */
export function openSignIn(tab: 'login' | 'register' = 'login'): void {
  window.dispatchEvent(new CustomEvent('vch-open-modal', { detail: { id: 'auth', tab } }));
}

export interface Notice { id: number; kind: 'ok' | 'error'; text: string }
export type Notify = (kind: Notice['kind'], text: string) => void;

/** Small toast stack for this page (success and error messages). Each one clears itself. */
export function useNotices(): { notices: Notice[]; notify: Notify; dismiss: (id: number) => void } {
  const [notices, setNotices] = useState<Notice[]>([]);
  const seq = useRef(0);
  const timers = useRef<number[]>([]);
  const dismiss = useCallback((id: number) => setNotices((n) => n.filter((x) => x.id !== id)), []);
  const notify = useCallback<Notify>((kind, text) => {
    const id = ++seq.current;
    setNotices((n) => [...n.slice(-3), { id, kind, text }]);
    timers.current.push(window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4000));
  }, [dismiss]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  return { notices, notify, dismiss };
}

export function NoticeStack({ notices, dismiss }: { notices: Notice[]; dismiss: (id: number) => void }) {
  return (
    <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[400] flex flex-col gap-2 w-[min(92vw,30rem)]" role="status" aria-live="polite">
      {notices.map((n) => (
        <button key={n.id} onClick={() => dismiss(n.id)} className={`text-left font-rajdhani text-sm px-4 py-3 rounded-lg border-2 bg-black/90 backdrop-blur ${n.kind === 'error' ? 'border-red-500 text-red-200' : 'border-neonCyan text-white'}`}>
          {n.text}
        </button>
      ))}
    </div>
  );
}

export const btnBase = 'inv-btn inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg font-orbitron font-bold uppercase tracking-wider text-xs border-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed';
export const btnCyan = `${btnBase} border-neonCyan text-neonCyan hover:bg-neonCyan/10`;
export const btnPink = `${btnBase} border-neonPink text-neonPink hover:bg-neonPink/10`;
export const btnGhost = `${btnBase} border-white/20 text-gray-300 hover:border-white/50`;
export const btnDanger = `${btnBase} border-red-500/70 text-red-300 hover:bg-red-500/10`;
export const fieldCls = 'inv-btn w-full min-h-[44px] px-3 rounded-lg bg-black/40 border-2 border-white/15 text-white placeholder-gray-500 font-rajdhani text-sm';

export function StatusChip({ status }: { status: CaseStatus }) {
  const m = statusMeta(status);
  return <span title={m.hint} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border font-orbitron font-bold uppercase tracking-wider text-micro" style={{ color: m.color, borderColor: m.color + '99' }}>{m.label}</span>;
}
export function TagChip({ tag }: { tag: VerificationTag }) {
  const m = tagMeta(tag);
  return <span title={m.hint} className="inline-flex items-center px-2 py-0.5 rounded border font-orbitron font-bold uppercase tracking-wider text-micro" style={{ color: m.color, borderColor: m.color + '99', background: m.color + '14' }}>{tag}</span>;
}
export function TypeChip({ type }: { type: ItemType }) {
  const m = typeMeta(type);
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/20 text-gray-300 font-rajdhani font-bold uppercase text-micro"><span aria-hidden>{m.icon}</span>{m.label}</span>;
}
