import { useMemo, useState } from 'react';
import { addComment, deleteComment, editComment } from '../../lib/investigationsApi';
import { MAX_REPLY_DEPTH, buildCommentTree, commentError, COMMENT_MAX } from '../../lib/investigations';
import type { CaseComment, CommentNode } from '../../lib/investigations';
import { timeAgo } from '../../lib/timeAgo';
import { btnCyan, btnGhost, fieldCls, openSignIn } from './shared';
import type { Notify } from './shared';

interface Props {
  caseId: string;
  itemId: string | null;
  userId: string | null;
  comments: CaseComment[];
  onChange: (next: CaseComment[]) => void;
  notify: Notify;
  emptyText: string;
}

function Composer({ placeholder, submitLabel, initial = '', busy, onSubmit, onCancel }: { placeholder: string; submitLabel: string; initial?: string; busy: boolean; onSubmit: (body: string) => void; onCancel?: () => void }) {
  const [text, setText] = useState(initial);
  const problem = text.trim() ? commentError(text) : null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!commentError(text)) onSubmit(text); }} className="space-y-2">
      <textarea className={`${fieldCls} min-h-[84px] py-2`} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={COMMENT_MAX + 200} aria-label={placeholder} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btnCyan} disabled={busy || !text.trim() || !!problem}>{busy ? 'Saving...' : submitLabel}</button>
        {onCancel && <button type="button" className={btnGhost} onClick={onCancel}>Cancel</button>}
        <span className={`font-rajdhani text-micro ml-auto ${text.length > COMMENT_MAX ? 'text-red-300' : 'text-gray-500'}`}>{text.length}/{COMMENT_MAX}</span>
      </div>
      {problem && <p className="font-rajdhani text-xs text-red-300" role="alert">{problem}</p>}
    </form>
  );
}

function Node({ node, depth, p }: { node: CommentNode; depth: number; p: Props & { all: CaseComment[] } }) {
  const [mode, setMode] = useState<'view' | 'reply' | 'edit'>('view');
  const [busy, setBusy] = useState(false);
  const mine = p.userId === node.author_id;
  const edited = node.updated_at !== node.created_at;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e: any) { p.notify('error', e.message); } finally { setBusy(false); }
  };
  const reply = (body: string) => run(async () => {
    const row = await addComment(p.caseId, p.itemId, node.id, p.userId!, body);
    p.onChange([...p.all, row]); setMode('view');
  });
  const save = (body: string) => run(async () => {
    const row = await editComment(node.id, body);
    p.onChange(p.all.map((c) => (c.id === row.id ? row : c))); setMode('view');
  });
  const remove = () => {
    if (!window.confirm('Delete this comment and every reply under it?')) return;
    run(async () => {
      await deleteComment(node.id);
      const gone = new Set<string>([node.id]);
      let grew = true;
      while (grew) { grew = false; for (const c of p.all) if (c.parent_id && gone.has(c.parent_id) && !gone.has(c.id)) { gone.add(c.id); grew = true; } }
      p.onChange(p.all.filter((c) => !gone.has(c.id)));
    });
  };

  return (
    <li className={depth > 0 ? 'ml-4 pl-3 border-l border-white/10' : ''}>
      <div className="rounded-lg bg-black/30 border border-white/10 p-3">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <a href={`profile.html?u=${encodeURIComponent(node.author_name)}`} className="font-rajdhani font-bold text-sm text-neonCyan hover:underline">{node.author_name}</a>
          <span className="font-rajdhani text-micro text-gray-500">{timeAgo(node.created_at)}{edited ? ' · edited' : ''}</span>
        </div>
        {mode === 'edit'
          ? <Composer placeholder="Edit your comment" submitLabel="Save" initial={node.body} busy={busy} onSubmit={save} onCancel={() => setMode('view')} />
          : <p className="font-rajdhani text-sm text-gray-100 whitespace-pre-wrap break-words">{node.body}</p>}
        {mode === 'view' && (
          <div className="flex flex-wrap gap-3 mt-2">
            {depth < MAX_REPLY_DEPTH && <button className="inv-btn font-rajdhani font-bold text-xs text-gray-300 hover:text-white min-h-[32px]" onClick={() => (p.userId ? setMode('reply') : openSignIn())}>Reply</button>}
            {mine && <button className="inv-btn font-rajdhani font-bold text-xs text-gray-300 hover:text-white min-h-[32px]" onClick={() => setMode('edit')}>Edit</button>}
            {mine && <button className="inv-btn font-rajdhani font-bold text-xs text-red-300 hover:text-red-200 min-h-[32px]" onClick={remove} disabled={busy}>Delete</button>}
          </div>
        )}
        {mode === 'reply' && <div className="mt-2"><Composer placeholder={`Reply to ${node.author_name}`} submitLabel="Reply" busy={busy} onSubmit={reply} onCancel={() => setMode('view')} /></div>}
      </div>
      {node.children.length > 0 && <ul className="mt-2 space-y-2">{node.children.map((c) => <Node key={c.id} node={c} depth={depth + 1} p={p} />)}</ul>}
    </li>
  );
}

/** Threaded comments for one clue (itemId) or for the whole case (itemId null). Every action is a real Supabase write. */
export default function Comments(props: Props) {
  const { caseId, itemId, userId, comments, onChange, notify, emptyText } = props;
  const scoped = useMemo(() => comments.filter((c) => c.evidence_item_id === itemId), [comments, itemId]);
  const tree = useMemo(() => buildCommentTree(scoped), [scoped]);
  const [busy, setBusy] = useState(false);
  const [composerKey, setComposerKey] = useState(0);

  const post = async (body: string) => {
    if (!userId) return openSignIn();
    setBusy(true);
    try {
      const row = await addComment(caseId, itemId, null, userId, body);
      onChange([...comments, row]);
      setComposerKey((k) => k + 1);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  return (
    <div>
      {tree.length === 0 && <p className="font-rajdhani text-sm text-gray-400 mb-3">{emptyText}</p>}
      <ul className="space-y-2 mb-4">{tree.map((n) => <Node key={n.id} node={n} depth={0} p={{ ...props, all: comments }} />)}</ul>
      {userId
        ? <Composer key={`${itemId || 'case'}-${composerKey}`} placeholder={itemId ? 'Add to the file on this clue' : 'Start a thread on this case'} submitLabel="Post comment" busy={busy} onSubmit={post} />
        : <button className={btnCyan} onClick={() => openSignIn()}>Sign in to comment</button>}
    </div>
  );
}

