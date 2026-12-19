/**
 * Pure helpers of the daily Investigations agent (scripts/investigations-agent.mjs): reading the model's answer, collecting the
 * addresses its searches really returned, and checking its plan before anything touches the database. No network, no Supabase.
 */
export const TAGS = ['CONFIRMED IN-GAME', 'DEV WORD', 'THEORY'];
export const ITEM_TYPES = ['screenshot', 'blueprint', 'note', 'location'];
export const MAX_NEW_ITEMS = 3;
export const MAX_NEW_LINKS = 6;
export const MAX_VERDICT = 1800;

/** The JSON object inside a model answer, whether or not it came wrapped in a code fence or chatter. Null when there is none. */
export function extractJson(text) {
  if (typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(body.slice(a, b + 1)); } catch { return null; }
}

const normUrl = (u) => {
  try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return null; }
};

/** Every address that came back from a web search or a citation in these response blocks. The only addresses the agent may use. */
export function collectUrls(blocks, into = new Set()) {
  for (const b of blocks || []) {
    if (b?.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r?.url) { const n = normUrl(r.url); if (n) into.add(n); }
    }
    if (b?.type === 'text' && Array.isArray(b.citations)) {
      for (const c of b.citations) if (c?.url) { const n = normUrl(c.url); if (n) into.add(n); }
    }
  }
  return into;
}

export const isRetrieved = (url, set) => typeof url === 'string' && /^https?:\/\//i.test(url) && set.has(normUrl(url));

const clean = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * Check a plan against the rules. Returns { plan, dropped }: `plan` holds only what is safe to write, `dropped` says why the rest was refused.
 * Rules: a new clue needs a title, a known tag and type, and a source address that a search really returned; a link must join two known
 * clues of this case; nothing is written for a case the model did not get.
 */
export function validatePlan(raw, ctx) {
  const dropped = [];
  const plan = { verdict: '', newItems: [], newLinks: [] };
  if (!raw || typeof raw !== 'object') return { plan, dropped: ['no JSON object in the answer'] };

  plan.verdict = clean(raw.verdict, MAX_VERDICT);
  if (!plan.verdict) dropped.push('empty verdict');

  const existingIds = new Set(ctx.existingIds);
  const seenTitles = new Set(ctx.existingTitles.map((t) => t.toLowerCase()));
  const seenUrls = new Set(ctx.existingUrls.map(normUrl).filter(Boolean));
  const items = Array.isArray(raw.new_items) ? raw.new_items : [];
  items.forEach((it, i) => {
    if (plan.newItems.length >= MAX_NEW_ITEMS) { dropped.push(`new_items[${i}]: over the limit of ${MAX_NEW_ITEMS}`); return; }
    const title = clean(it?.title, 120);
    const tag = it?.verification_tag;
    const type = ITEM_TYPES.includes(it?.item_type) ? it.item_type : 'note';
    if (title.length < 3) return dropped.push(`new_items[${i}]: title too short`);
    if (!TAGS.includes(tag)) return dropped.push(`new_items[${i}]: unknown verification_tag`);
    if (!isRetrieved(it?.source_url, ctx.retrieved)) return dropped.push(`new_items[${i}]: source_url was not returned by a search`);
    const url = normUrl(it.source_url);
    if (seenUrls.has(url) || seenTitles.has(title.toLowerCase())) return dropped.push(`new_items[${i}]: duplicate of an existing clue`);
    seenUrls.add(url); seenTitles.add(title.toLowerCase());
    plan.newItems.push({
      ref: `new:${plan.newItems.length}`, title, description: clean(it.description, 1500), item_type: type, verification_tag: tag,
      source_url: it.source_url, map_coords: clean(it.map_coords, 160) || null,
    });
  });

  const refs = new Set([...existingIds, ...plan.newItems.map((n) => n.ref)]);
  const refOf = (v) => (typeof v === 'number' && Number.isInteger(v) ? `new:${v}` : typeof v === 'string' ? v : '');
  const pairs = new Set((ctx.existingPairs || []).map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`)));
  const links = Array.isArray(raw.new_links) ? raw.new_links : [];
  links.forEach((l, i) => {
    if (plan.newLinks.length >= MAX_NEW_LINKS) { dropped.push(`new_links[${i}]: over the limit of ${MAX_NEW_LINKS}`); return; }
    const from = refOf(l?.from), to = refOf(l?.to), label = clean(l?.label, 60);
    if (!refs.has(from) || !refs.has(to) || from === to) return dropped.push(`new_links[${i}]: unknown or identical endpoints`);
    if (!label) return dropped.push(`new_links[${i}]: no label`);
    const key = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (pairs.has(key)) return dropped.push(`new_links[${i}]: already linked`);
    pairs.add(key);
    plan.newLinks.push({ from, to, label });
  });
  return { plan, dropped };
}
