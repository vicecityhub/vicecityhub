import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchCases, fetchClueCounts } from '../lib/investigationsApi';
import { NO_FILTERS, getStore, hashFor, loadSpoilerPref, parseHash, saveSpoilerPref, pointsLine } from '../lib/investigations';
import type { CaseFilters, Investigation, SpoilerPref } from '../lib/investigations';
import CaseDirectory from '../components/investigations/CaseDirectory';
import CaseView from '../components/investigations/CaseView';
import Leaderboard from '../components/investigations/Leaderboard';
import { NoticeStack, btnCyan, useNotices, useUser } from '../components/investigations/shared';

const readHash = () => { try { return parseHash(window.location.hash); } catch { return { slug: null, itemId: null }; } };
/** The address follows the open case (investigations.html#slug/clue-id); replaceState keeps the browser history clean. */
const writeHash = (h: string) => {
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + h); } catch { /* embeds without history */ }
};

export default function Investigations() {
  const { user } = useUser();
  const { notices, notify, dismiss } = useNotices();
  const [cases, setCases] = useState<Investigation[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorText, setErrorText] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const [spoilerPref, setSpoilerPref] = useState<SpoilerPref>(() => loadSpoilerPref(getStore()));
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState(readHash);
  const [boardKey, setBoardKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const [list, clueCounts] = await Promise.all([fetchCases(), fetchClueCounts()]);
      setCases(list); setCounts(clueCounts); setState('ready');
    } catch (e: any) { setErrorText(e.message || 'Could not load the case directory.'); setState('error'); }
  }, []);
  useEffect(() => { load(); }, [load, attempt]);

  useEffect(() => {
    const onHash = () => setTarget(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const open = useMemo(() => cases.find((c) => c.slug === target.slug) || null, [cases, target.slug]);

  const changeSpoilerPref = (p: SpoilerPref) => { setSpoilerPref(p); saveSpoilerPref(getStore(), p); if (p === 'hide') setRevealed(new Set()); };
  const reveal = (id: string) => setRevealed((s) => new Set(s).add(id));
  const openCase = (c: Investigation) => {
    writeHash(hashFor(c.slug));
    setTarget({ slug: c.slug, itemId: null });
    window.setTimeout(() => document.getElementById('inv-case')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const closeCase = () => { writeHash(''); setTarget({ slug: null, itemId: null }); };
  const onItemHash = useCallback((itemId: string | null) => { if (open) writeHash(hashFor(open.slug, itemId)); }, [open]);
  const touched = useCallback(() => { setBoardKey((k) => k + 1); load(); }, [load]);

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(180deg, #05050a 0%, #0a0a18 100%)' }}>
      <NoticeStack notices={notices} dismiss={dismiss} />
      <header className="relative overflow-hidden border-b border-white/[0.07]" style={{ background: 'linear-gradient(135deg, rgba(239,68,68,0.10) 0%, rgba(0,255,255,0.05) 55%, rgba(180,79,255,0.07) 100%)' }}>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="rounded border border-neonCyan/30 bg-neonCyan/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-neonCyan">GTA VI</span>
            <span className="rounded border border-red-500/40 bg-red-500/10 px-3 py-1 font-orbitron text-micro font-black tracking-widest text-red-300">COLD CASES</span>
          </div>
          <h1 className="mb-3 w-fit max-w-full font-orbitron text-3xl font-black tracking-wider sm:text-4xl" style={{ background: 'linear-gradient(90deg,#ef4444,#00FFFF)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            LEONIDA INVESTIGATIONS
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-white/60">
            Unsolved GTA VI mysteries on a shared corkboard. Pin screenshots, draw on them, tie red strings between clues and vote on what holds up.
            Every clue is tagged <span className="text-green-300 font-bold">CONFIRMED IN-GAME</span>, <span className="text-neonCyan font-bold">DEV WORD</span> or <span className="text-neonYellow font-bold">THEORY</span>,
            because "a guy on a forum said so" is not a source.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 flex flex-col gap-10">
        {open && (
          <section id="inv-case" aria-label="Case file" className="scroll-mt-24">
            <div className="mb-3"><button type="button" onClick={closeCase} className="inv-btn min-h-[44px] px-3 rounded-lg border-2 border-white/20 text-gray-300 font-orbitron font-bold uppercase tracking-wider text-xs hover:border-white/50">‹ Back to the directory</button></div>
            <CaseView
              key={open.id + ':' + boardKey}
              inv={open} userId={user?.id || null} spoilerPref={spoilerPref} revealed={revealed.has(open.id)} onReveal={() => reveal(open.id)}
              initialItemId={target.itemId} onItemHash={onItemHash} onTouched={touched} notify={notify}
            />
          </section>
        )}

        {state === 'loading' && <p className="font-rajdhani text-gray-300 text-center py-10" role="status">Dusting the case files…</p>}
        {state === 'error' && (
          <div className="glass-card p-6 text-center font-rajdhani text-red-300" role="alert">
            <p className="mb-3">{errorText}</p>
            <button type="button" className={btnCyan} onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        )}
        {state === 'ready' && (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <CaseDirectory
              cases={cases} counts={counts} filters={filters} onFilters={setFilters}
              spoilerPref={spoilerPref} onSpoilerPref={changeSpoilerPref} revealed={revealed} onReveal={reveal}
              selectedSlug={open?.slug || null} onOpen={openCase}
            />
            <aside className="flex flex-col gap-3">
              <Leaderboard refreshKey={boardKey} currentUserId={user?.id || null} />
              <p className="font-rajdhani text-sm text-gray-400">{pointsLine}</p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
