import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchBoard, fetchComments, fetchMyVotes } from '../../lib/investigationsApi';
import { isShielded, caseSummaryLine } from '../../lib/investigations';
import type { BoardLink, CaseComment, EvidenceItem, Investigation, SpoilerPref, VoteType } from '../../lib/investigations';
import { timeAgo } from '../../lib/timeAgo';
import EvidenceBoard from './EvidenceBoard';
import Inspector from './Inspector';
import AnnotationStudio from './AnnotationStudio';
import Comments from './Comments';
import { StatusChip, btnCyan, btnGhost, btnPink, openSignIn } from './shared';
import type { Notify } from './shared';

interface Props {
  inv: Investigation;
  userId: string | null;
  spoilerPref: SpoilerPref;
  revealed: boolean;
  onReveal: () => void;
  initialItemId: string | null;
  onItemHash: (itemId: string | null) => void;
  onTouched: () => void;
  notify: Notify;
}

type Tab = 'board' | 'discussion';

/** One case file: header, the corkboard, the case discussion, the inspector drawer and the annotation studio. */
export default function CaseView({ inv, userId, spoilerPref, revealed, onReveal, initialItemId, onItemHash, onTouched, notify }: Props) {
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [links, setLinks] = useState<BoardLink[]>([]);
  const [comments, setComments] = useState<CaseComment[]>([]);
  const [myVotes, setMyVotes] = useState<Record<string, VoteType>>({});
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorText, setErrorText] = useState('');
  const [tab, setTab] = useState<Tab>('board');
  const [selectedId, setSelectedId] = useState<string | null>(initialItemId);
  const [focusId, setFocusId] = useState<string | null>(initialItemId);
  const [studio, setStudio] = useState(false);
  const [opened, setOpened] = useState<Set<string>>(new Set()); // single clues the reader chose to open through the shield
  const [attempt, setAttempt] = useState(0);

  const shieldOn = isShielded(inv.spoiler_level, spoilerPref, revealed);

  useEffect(() => {
    let alive = true;
    setState('loading'); setItems([]); setLinks([]); setComments([]); setMyVotes({}); setOpened(new Set());
    (async () => {
      try {
        const [board, talk] = await Promise.all([fetchBoard(inv.id), fetchComments(inv.id)]);
        if (!alive) return;
        setItems(board.items); setLinks(board.links); setComments(talk); setState('ready');
        if (userId && board.items.length) {
          const votes = await fetchMyVotes(userId, board.items.map((i) => i.id)).catch(() => ({} as Record<string, VoteType>));
          if (alive) setMyVotes(votes);
        }
      } catch (e: any) { if (alive) { setErrorText(e.message || 'Could not load this case.'); setState('error'); } }
    })();
    return () => { alive = false; };
  }, [inv.id, userId, attempt]);

  const shieldedIds = useMemo(() => new Set(shieldOn ? items.filter((i) => !opened.has(i.id)).map((i) => i.id) : []), [shieldOn, items, opened]);
  const selected = items.find((i) => i.id === selectedId) || null;

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    onItemHash(id);
    if (id) setOpened((s) => (s.has(id) ? s : new Set(s).add(id)));
  }, [onItemHash]);

  const touched = useCallback(() => onTouched(), [onTouched]);

  const onMoved = useCallback((id: string, x: number, y: number) => setItems((a) => a.map((i) => (i.id === id ? { ...i, coords_x: x, coords_y: y } : i))), []);
  const onVoted = useCallback((id: string, vote: VoteType | null, counts: { upvotes_count: number; disputes_count: number }) => {
    setItems((a) => a.map((i) => (i.id === id ? { ...i, ...counts } : i)));
    setMyVotes((m) => { const n = { ...m }; if (vote) n[id] = vote; else delete n[id]; return n; });
    touched();
  }, [touched]);
  const onDeleted = useCallback((id: string) => {
    setItems((a) => a.filter((i) => i.id !== id));
    setLinks((a) => a.filter((l) => l.from_item_id !== id && l.to_item_id !== id));
    setComments((a) => a.filter((c) => c.evidence_item_id !== id));
    select(null); touched();
  }, [select, touched]);
  const onCreated = useCallback((item: EvidenceItem) => {
    setItems((a) => a.concat(item)); setTab('board'); setFocusId(item.id); select(item.id); touched();
  }, [select, touched]);

  const addEvidence = () => { if (!userId) return openSignIn(); setStudio(true); };
  const discussion = comments.filter((c) => c.evidence_item_id === null).length;

  return (
    <article className="glass-card p-4 md:p-6" aria-labelledby="inv-case-title">
      <header className="mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <StatusChip status={inv.status} />
          <span className="px-2 py-0.5 rounded border border-white/20 text-gray-300 font-rajdhani font-bold uppercase text-micro">{inv.region}</span>
          {inv.spoiler_level === 'ending' && <span className="px-2 py-0.5 rounded border border-red-400/70 text-red-300 font-orbitron font-bold uppercase tracking-wider text-micro">Ending spoilers</span>}
          <span className="font-rajdhani text-xs text-gray-400">updated {timeAgo(inv.updated_at)}</span>
        </div>
        <h2 id="inv-case-title" className="font-orbitron text-xl md:text-2xl text-white mb-2">{inv.title}</h2>
        <div className={`relative ${shieldOn ? 'select-none' : ''}`}>
          <div className={shieldOn ? 'blur-md pointer-events-none' : ''} aria-hidden={shieldOn}>
            <p className="font-rajdhani text-base text-gray-200 mb-3">{inv.summary}</p>
            {inv.agent_verdict && (
              <div className="rounded-lg border border-neonCyan/40 bg-neonCyan/5 p-3">
                <div className="font-orbitron font-bold uppercase tracking-wider text-micro text-neonCyan mb-1">Hub Analyst verdict</div>
                <p className="font-rajdhani text-sm text-gray-200 whitespace-pre-line">{inv.agent_verdict}</p>
              </div>
            )}
          </div>
          {shieldOn && (
            <button type="button" onClick={onReveal} className="inv-btn absolute inset-0 flex items-center justify-center rounded-lg bg-black/40 font-orbitron font-bold uppercase tracking-wider text-xs text-neonYellow">
              Ending spoilers. Click to reveal the whole file
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div role="tablist" aria-label="Case sections" className="flex gap-2">
          <button role="tab" aria-selected={tab === 'board'} type="button" onClick={() => setTab('board')} className={`inv-btn min-h-[44px] px-4 rounded-lg border-2 font-orbitron font-bold uppercase tracking-wider text-xs ${tab === 'board' ? 'border-neonCyan text-neonCyan bg-neonCyan/10' : 'border-white/20 text-gray-300'}`}>Evidence board ({items.length})</button>
          <button role="tab" aria-selected={tab === 'discussion'} type="button" onClick={() => setTab('discussion')} className={`inv-btn min-h-[44px] px-4 rounded-lg border-2 font-orbitron font-bold uppercase tracking-wider text-xs ${tab === 'discussion' ? 'border-neonCyan text-neonCyan bg-neonCyan/10' : 'border-white/20 text-gray-300'}`}>Case discussion ({discussion})</button>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {shieldOn && <button type="button" className={btnGhost} onClick={onReveal}>Reveal all clues</button>}
          <button type="button" className={btnPink} onClick={addEvidence}>+ Add evidence / blueprint</button>
        </div>
      </div>

      {state === 'loading' && <div className="h-[40vh] flex items-center justify-center font-rajdhani text-gray-300" role="status">Pinning photos to the corkboard…</div>}
      {state === 'error' && (
        <div className="h-[30vh] flex flex-col items-center justify-center gap-3 text-center font-rajdhani text-red-300" role="alert">
          <p>{errorText}</p>
          <button type="button" className={btnCyan} onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}

      {state === 'ready' && tab === 'board' && (
        <div className="relative h-[72vh] min-h-[480px] rounded-xl border-2 border-white/10 overflow-hidden bg-[#0a0810]">
          <EvidenceBoard
            items={items} links={links} caseId={inv.id} userId={userId} shieldedIds={shieldedIds} selectedId={selectedId} focusId={focusId}
            onSelect={select} onMoved={onMoved}
            onLinkAdded={(l) => { setLinks((a) => a.concat(l)); touched(); }}
            onLinkChanged={(l) => setLinks((a) => a.map((x) => (x.id === l.id ? l : x)))}
            onLinkRemoved={(id) => setLinks((a) => a.filter((l) => l.id !== id))}
            notify={notify}
          />
          {items.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-6 text-center font-rajdhani text-gray-300">
              The board is empty. Be the first detective with something to pin.
            </div>
          )}
        </div>
      )}
      {state === 'ready' && tab === 'board' && (
        <p className="mt-2 font-rajdhani text-sm text-gray-400">{caseSummaryLine(inv, items.length)} Drag a card to move it. Drag from a red pin to another card to tie a string.{userId ? '' : ' Sign in to move cards or tie strings.'}</p>
      )}

      {state === 'ready' && tab === 'discussion' && (
        <Comments caseId={inv.id} itemId={null} userId={userId} comments={comments} onChange={setComments} notify={notify} emptyText="Nobody has opened the discussion. Say something smart, or at least something loud." />
      )}

      {selected && (
        <Inspector
          item={selected} caseId={inv.id} userId={userId} myVote={myVotes[selected.id] || null}
          comments={comments} onComments={setComments} onVoted={onVoted} onDeleted={onDeleted} onClose={() => select(null)} notify={notify}
        />
      )}
      {studio && userId && <AnnotationStudio caseId={inv.id} userId={userId} existing={items} onCreated={onCreated} onClose={() => setStudio(false)} notify={notify} />}
    </article>
  );
}
