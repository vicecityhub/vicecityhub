// Every network call of the Investigations page. Each function throws an Error whose message is already in Hub language
// (friendlyError), so the page only has to show it. Row-level security does the real enforcing: see supabase/17_investigations.sql.
import { supa, SUPABASE_URL } from './SupabaseClient';
import {
  BUCKET, clampBoard, cleanLabel, extForMime, friendlyError,
  type BoardLink, type CaseComment, type ClueDraft, type Detective, type DrawingDoc, type EvidenceItem, type Investigation, type VoteType,
} from './investigations';

function fail(error: { message?: string } | null | undefined): never {
  throw new Error(friendlyError(error?.message || ''));
}

const ITEM_COLS = 'id,investigation_id,author_id,author_name,source_type,verification_tag,item_type,title,description,media_url,source_url,drawing_json,coords_x,coords_y,map_coords,upvotes_count,disputes_count,created_at,updated_at';

export async function fetchCases(): Promise<Investigation[]> {
  const { data, error } = await supa.from('investigations').select('*').order('updated_at', { ascending: false });
  if (error) fail(error);
  return (data || []) as Investigation[];
}

/** Clue counts per case for the directory cards. */
export async function fetchClueCounts(): Promise<Record<string, number>> {
  const { data, error } = await supa.from('evidence_items').select('investigation_id');
  if (error) fail(error);
  const out: Record<string, number> = {};
  for (const r of (data || []) as { investigation_id: string }[]) out[r.investigation_id] = (out[r.investigation_id] || 0) + 1;
  return out;
}

export async function fetchBoard(caseId: string): Promise<{ items: EvidenceItem[]; links: BoardLink[] }> {
  const [items, links] = await Promise.all([
    supa.from('evidence_items').select(ITEM_COLS).eq('investigation_id', caseId).order('created_at', { ascending: true }),
    supa.from('board_links').select('*').eq('investigation_id', caseId).order('created_at', { ascending: true }),
  ]);
  if (items.error) fail(items.error);
  if (links.error) fail(links.error);
  return { items: (items.data || []) as EvidenceItem[], links: (links.data || []) as BoardLink[] };
}

export async function fetchComments(caseId: string): Promise<CaseComment[]> {
  const { data, error } = await supa.from('investigation_comments').select('*').eq('investigation_id', caseId).order('created_at', { ascending: true });
  if (error) fail(error);
  return (data || []) as CaseComment[];
}

/** itemId -> 'confirm' | 'dispute' for the signed-in player's own votes in this case. */
export async function fetchMyVotes(userId: string, itemIds: string[]): Promise<Record<string, VoteType>> {
  if (!itemIds.length) return {};
  const { data, error } = await supa.from('evidence_votes').select('evidence_item_id,vote_type').eq('user_id', userId).in('evidence_item_id', itemIds);
  if (error) fail(error);
  const out: Record<string, VoteType> = {};
  for (const r of (data || []) as { evidence_item_id: string; vote_type: VoteType }[]) out[r.evidence_item_id] = r.vote_type;
  return out;
}

/** Cast, switch or withdraw a vote. `next` null withdraws. Returns the fresh counters straight from the database (the trigger recounts them). */
export async function setVote(itemId: string, userId: string, current: VoteType | null, next: VoteType | null): Promise<{ upvotes_count: number; disputes_count: number }> {
  if (next === null) {
    const { error } = await supa.from('evidence_votes').delete().eq('evidence_item_id', itemId).eq('user_id', userId);
    if (error) fail(error);
  } else if (current === null) {
    const { error } = await supa.from('evidence_votes').insert({ evidence_item_id: itemId, user_id: userId, vote_type: next });
    if (error) fail(error);
  } else {
    const { error } = await supa.from('evidence_votes').update({ vote_type: next }).eq('evidence_item_id', itemId).eq('user_id', userId);
    if (error) fail(error);
  }
  const { data, error } = await supa.from('evidence_items').select('upvotes_count,disputes_count').eq('id', itemId).single();
  if (error) fail(error);
  return data as { upvotes_count: number; disputes_count: number };
}

export async function moveCard(id: string, x: number, y: number): Promise<void> {
  const { error } = await supa.rpc('move_evidence_card', { item_id: id, new_x: clampBoard(x), new_y: clampBoard(y) });
  if (error) fail(error);
}

export async function createLink(caseId: string, fromId: string, toId: string, label: string, userId: string): Promise<BoardLink> {
  const { data, error } = await supa.from('board_links')
    .insert({ investigation_id: caseId, from_item_id: fromId, to_item_id: toId, label: cleanLabel(label), author_id: userId })
    .select('*').single();
  if (error) fail(error);
  return data as BoardLink;
}
export async function relabelLink(id: string, label: string): Promise<string> {
  const clean = cleanLabel(label);
  const { error } = await supa.from('board_links').update({ label: clean }).eq('id', id);
  if (error) fail(error);
  return clean;
}
export async function deleteLink(id: string): Promise<void> {
  const { error } = await supa.from('board_links').delete().eq('id', id);
  if (error) fail(error);
}

export interface NewClue extends ClueDraft {
  caseId: string; userId: string; x: number; y: number; media_url: string | null; drawing: DrawingDoc | null;
}
export async function createClue(c: NewClue): Promise<EvidenceItem> {
  const { data, error } = await supa.from('evidence_items').insert({
    investigation_id: c.caseId, author_id: c.userId, source_type: 'user', verification_tag: c.verification_tag, item_type: c.item_type,
    title: c.title.trim(), description: c.description.trim(), media_url: c.media_url, source_url: c.source_url.trim() || null,
    drawing_json: c.drawing, coords_x: clampBoard(c.x), coords_y: clampBoard(c.y), map_coords: c.map_coords.trim() || null,
  }).select(ITEM_COLS).single();
  if (error) fail(error);
  return data as EvidenceItem;
}
export async function deleteClue(item: Pick<EvidenceItem, 'id' | 'media_url' | 'drawing_json'>): Promise<void> {
  const { error } = await supa.from('evidence_items').delete().eq('id', item.id);
  if (error) fail(error);
  // the row is gone; clean up its pictures (best effort: a leftover file in your own folder is harmless)
  const urls = [item.media_url, (item.drawing_json as { base_url?: string } | null)?.base_url];
  await removeImages(urls.filter((u): u is string => typeof u === 'string'));
}

// ───────────────────────── storage ─────────────────────────

const PUBLIC_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
export const pathOfUrl = (url: string): string | null => (url.startsWith(PUBLIC_PREFIX) ? decodeURIComponent(url.slice(PUBLIC_PREFIX.length)) : null);

/** Upload one picture into the player's own folder of the evidence bucket and return its public address. */
export async function uploadImage(userId: string, blob: Blob, hint: string): Promise<string> {
  const type = blob.type || 'image/webp';
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/${Date.now()}-${hint}-${rand}.${extForMime(type)}`;
  const { error } = await supa.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000', upsert: false });
  if (error) fail(error);
  return supa.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
export async function removeImages(urls: string[]): Promise<void> {
  const paths = urls.map(pathOfUrl).filter((p): p is string => !!p);
  if (!paths.length) return;
  await supa.storage.from(BUCKET).remove(paths);
}

// ───────────────────────── comments ─────────────────────────

export async function addComment(caseId: string, itemId: string | null, parentId: string | null, userId: string, body: string): Promise<CaseComment> {
  const { data, error } = await supa.from('investigation_comments')
    .insert({ investigation_id: caseId, evidence_item_id: itemId, parent_id: parentId, author_id: userId, body: body.trim() })
    .select('*').single();
  if (error) fail(error);
  return data as CaseComment;
}
export async function editComment(id: string, body: string): Promise<CaseComment> {
  const { data, error } = await supa.from('investigation_comments').update({ body: body.trim() }).eq('id', id).select('*').single();
  if (error) fail(error);
  return data as CaseComment;
}
export async function deleteComment(id: string): Promise<void> {
  const { error } = await supa.from('investigation_comments').delete().eq('id', id);
  if (error) fail(error);
}

// ───────────────────────── detectives ─────────────────────────

export async function fetchLeaderboard(limit: number = 10): Promise<Detective[]> {
  const { data, error } = await supa.rpc('get_detective_leaderboard', { p_limit: limit, p_user: null });
  if (error) fail(error);
  return (data || []) as Detective[];
}
/** One player's row (and rank), wherever they are on the board. Null when they have not filed or commented yet. */
export async function fetchDetective(userId: string): Promise<Detective | null> {
  const { data, error } = await supa.rpc('get_detective_leaderboard', { p_limit: 1, p_user: userId });
  if (error) fail(error);
  return ((data || []) as Detective[]).find((d) => d.user_id === userId) || null;
}
