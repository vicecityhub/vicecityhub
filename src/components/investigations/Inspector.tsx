import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { deleteClue, setVote } from '../../lib/investigationsApi';
import { hostOf, isEvidenceUrl, isHttp, netVotes } from '../../lib/investigations';
import type { CaseComment, EvidenceItem, VoteType } from '../../lib/investigations';
import { timeAgo } from '../../lib/timeAgo';
import Comments from './Comments';
import DrawingView from './DrawingView';
import { TagChip, TypeChip, btnCyan, btnDanger, btnGhost, openSignIn } from './shared';
import type { Notify } from './shared';

interface Props {
  item: EvidenceItem;
  caseId: string;
  userId: string | null;
  myVote: VoteType | null;
  comments: CaseComment[];
  onComments: (next: CaseComment[]) => void;
  onVoted: (id: string, vote: VoteType | null, counts: { upvotes_count: number; disputes_count: number }) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
  notify: Notify;
}

/** Right-hand drawer for one clue: full-resolution media, coordinates, source, verification votes and the clue's own thread. */
export default function Inspector({ item, caseId, userId, myVote, comments, onComments, onVoted, onDeleted, onClose, notify }: Props) {
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mine = !!userId && item.author_id === userId;
  const own = mine || false;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item.id, onClose]);

  const vote = async (type: VoteType) => {
    if (!userId) return openSignIn();
    if (own) return notify('error', 'You cannot vote on your own clue. Nice try.');
    const next = myVote === type ? null : type;
    setBusy(true);
    try {
      const counts = await setVote(item.id, userId, myVote, next);
      onVoted(item.id, next, counts);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${item.title}" and every string and comment attached to it?`)) return;
    setBusy(true);
    try { await deleteClue(item); onDeleted(item.id); notify('ok', 'Clue removed from the board.'); }
    catch (e: any) { notify('error', e.message); setBusy(false); }
  };

  const hasDrawing = !!item.drawing_json;
  const flat = isEvidenceUrl(item.media_url) ? item.media_url : null;

  return createPortal(
    <div className="fixed inset-x-0 bottom-0 top-[68px] z-[300] flex justify-end" role="dialog" aria-modal="true" aria-label={`Clue: ${item.title}`}>
      <button type="button" aria-label="Close the inspector" className="absolute inset-0 bg-black/60" onClick={onClose} tabIndex={-1} />
      <aside className="relative w-full sm:w-[min(34rem,100vw)] h-full flex flex-col bg-[#0a0a12] border-l-2 border-neonPink/60">
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-3 border-b border-white/10 bg-[#0a0a12]">
          <div className="flex flex-wrap gap-2"><TagChip tag={item.verification_tag} /><TypeChip type={item.item_type} />
            <span className="px-2 py-0.5 rounded border border-white/20 text-gray-300 font-rajdhani font-bold uppercase text-micro">{item.source_type === 'agent' ? 'Hub Analyst Desk' : 'Player clue'}</span></div>
          <button ref={closeRef} type="button" onClick={onClose} className="inv-btn min-h-[44px] min-w-[44px] rounded-lg border-2 border-white/30 text-white font-orbitron font-bold" aria-label="Close">×</button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-6">
        <h3 className="font-orbitron text-xl text-white leading-snug mb-2">{item.title}</h3>
        <p className="font-rajdhani text-xs text-gray-400 mb-4">By {item.author_name || 'Hub Analyst Desk'} · filed {timeAgo(item.created_at)}</p>

        {hasDrawing ? <div className="mb-4"><DrawingView drawing={item.drawing_json} flatUrl={flat} alt={item.title} /></div>
          : flat ? <a href={flat} target="_blank" rel="noopener noreferrer" className="block mb-4"><img src={flat} alt={item.title} loading="lazy" className="w-full rounded-lg border border-white/10" /></a> : null}

        {item.description && <p className="font-rajdhani text-base text-gray-100 whitespace-pre-wrap break-words mb-4">{item.description}</p>}

        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 font-rajdhani text-sm mb-5">
          {item.map_coords && (<><dt className="text-gray-400">Map</dt><dd className="text-white break-words">{item.map_coords}</dd></>)}
          {isHttp(item.source_url) && (<><dt className="text-gray-400">Source</dt><dd><a className="text-neonCyan underline break-all" href={item.source_url} target="_blank" rel="noopener noreferrer nofollow">{hostOf(item.source_url)}</a></dd></>)}
        </dl>

        <div className="rounded-lg border border-white/10 bg-black/30 p-3 mb-6" aria-label="Verification votes">
          <p className="font-orbitron text-xs text-gray-300 uppercase tracking-wider mb-2">Does it check out? <span className="text-gray-500">Net {netVotes(item) > 0 ? '+' : ''}{netVotes(item)}</span></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btnCyan} ${myVote === 'confirm' ? 'bg-neonCyan/20' : ''}`} aria-pressed={myVote === 'confirm'} disabled={busy} onClick={() => vote('confirm')}>✔ Confirm · {item.upvotes_count}</button>
            <button type="button" className={`${btnDanger} ${myVote === 'dispute' ? 'bg-red-500/20' : ''}`} aria-pressed={myVote === 'dispute'} disabled={busy} onClick={() => vote('dispute')}>✖ Dispute · {item.disputes_count}</button>
          </div>
          {!userId && <p className="font-rajdhani text-xs text-gray-400 mt-2">Sign in to vote. Guests may look, not touch.</p>}
        </div>

        <h4 className="font-orbitron text-sm text-neonYellow uppercase tracking-wider mb-2">Clue thread</h4>
        <Comments caseId={caseId} itemId={item.id} userId={userId} comments={comments} onChange={onComments} notify={notify} emptyText="Nobody has weighed in on this clue yet." />

        </div>
        {own && item.source_type === 'user' && (
          <div className="shrink-0 px-5 py-3 border-t border-white/10 bg-[#0a0a12] flex gap-2">
            <button type="button" className={btnDanger} onClick={remove} disabled={busy}>Delete my clue</button>
            <button type="button" className={btnGhost} onClick={onClose}>Close</button>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}
