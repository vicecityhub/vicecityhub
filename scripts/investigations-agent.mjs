/**
 * Vice City Hub - Investigations Agent (daily).
 * For every active case it reads the board and the last 48 hours of player evidence, searches the web, cross-checks THEORY clues, and writes
 * back: new clues with real source links, new red strings, and a fresh agent_verdict. Run: node --experimental-strip-types scripts/investigations-agent.mjs
 * Flags: --dry (print the plan, write nothing), --only <slug>. Env: ANTHROPIC_API_KEY, SUPABASE_URL (or VITE_SUPABASE_URL),
 * SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SERVICE_KEY), optional INVESTIGATIONS_MAX_CASES (default 5), INVESTIGATIONS_MODEL.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { nextFreePosition } from '../src/lib/investigations.ts';
import { collectUrls, extractJson, validatePlan } from './lib/investigations-agent-core.mjs';

const env = process.env;
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const MODEL = env.INVESTIGATIONS_MODEL || 'claude-sonnet-5-5';
const MAX_CASES = Math.max(1, Number(env.INVESTIGATIONS_MAX_CASES) || 5);
const MAX_CONTINUATIONS = 4;
const DRY = process.argv.includes('--dry');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const AUTHOR = 'Hub Analyst Desk';
const log = (...a) => console.log('[Investigations Agent]', ...a);

if (!env.ANTHROPIC_API_KEY || !SUPABASE_URL || !SERVICE_KEY) {
  log('Missing ANTHROPIC_API_KEY, SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Set them in GitHub Secrets. Nothing to do.');
  process.exit(0);
}

const supa = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { enabled: false } });
const claude = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const SYSTEM = `You are the Hub Analyst Desk of Vice City Hub, a GTA VI fan site. You investigate unsolved Grand Theft Auto VI mysteries on a shared evidence board.
Work with two methods and use both on every case:
1. LORE TRACING: follow names, dates, places and in-game documents through Rockstar's own statements, official trailers and press, and credible reporting.
2. VISUAL-STRUCTURAL FORENSICS: compare what screenshots and trailer frames show (architecture, signage, layouts, lighting, map geometry, object placement) with the claim. Say what the picture can and cannot prove.
Rules:
- Search the web for current facts. Never invent a source. Every new clue must cite an address that your searches returned.
- Tag every clue exactly one of: "CONFIRMED IN-GAME" (people who played it report it), "DEV WORD" (Rockstar staff said it), "THEORY" (everything else). When unsure, THEORY.
- Cross-check each existing THEORY clue and the player clues from the last 48 hours: say whether searches support, contradict or cannot settle them.
- Correct false premises politely and plainly. Short, dry, American English. No hype, no padding.
- Do not repeat clues already on the board. Propose at most 3 new clues and 6 new links.
Answer with ONE JSON object and nothing else:
{"verdict": "<=1500 characters: where the case stands today, including your theory cross-checks and what is still open",
 "new_items": [{"title": "", "description": "", "item_type": "note|location|screenshot|blueprint", "verification_tag": "CONFIRMED IN-GAME|DEV WORD|THEORY", "source_url": "https://...", "map_coords": "optional place name"}],
 "new_links": [{"from": "<existing clue id or index into new_items>", "to": "<existing clue id or index into new_items>", "label": "<=60 chars"}]}`;

const SEARCH = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 };
const CODE = { type: 'code_execution_20250825', name: 'code_execution' };
const toolSets = [[SEARCH, CODE], [SEARCH]]; // code execution is optional: fall back to search alone if it is refused

async function ask(prompt, retrieved) {
  let lastErr;
  for (const tools of toolSets) {
    try {
      const messages = [{ role: 'user', content: prompt }];
      for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
        const res = await claude.messages.create({ model: MODEL, max_tokens: 8000, system: SYSTEM, tools, messages });
        collectUrls(res.content, retrieved);
        if (res.stop_reason !== 'pause_turn') return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        messages.push({ role: 'assistant', content: res.content }); // the server paused a long turn: hand it back to continue
      }
      throw new Error('the model kept pausing; gave up after ' + MAX_CONTINUATIONS + ' continuations');
    } catch (e) {
      lastErr = e;
      if (/credit balance|billing|api[_ ]key|authentication|permission/i.test(String(e?.message))) throw new Error(`${e.message} (fix the Anthropic account, not the code: console.anthropic.com > Plans & Billing)`);
      if (tools.length > 1 && e?.status === 400) { log('code execution not accepted, retrying with search only'); continue; }
      throw e;
    }
  }
  throw lastErr;
}

async function work(inv) {
  const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const [{ data: items, error: e1 }, { data: links, error: e2 }] = await Promise.all([
    supa.from('evidence_items').select('id,title,description,item_type,verification_tag,source_type,source_url,map_coords,coords_x,coords_y,upvotes_count,disputes_count,created_at').eq('investigation_id', inv.id),
    supa.from('board_links').select('from_item_id,to_item_id,label').eq('investigation_id', inv.id),
  ]);
  if (e1 || e2) throw new Error((e1 || e2).message);
  const recent = items.filter((i) => i.source_type === 'user' && i.created_at >= since);
  const brief = {
    case: { title: inv.title, region: inv.region, status: inv.status, summary: inv.summary, previous_verdict: inv.agent_verdict },
    clues: items.map((i) => ({ id: i.id, title: i.title, tag: i.verification_tag, type: i.item_type, description: i.description, source_url: i.source_url, confirms: i.upvotes_count, disputes: i.disputes_count })),
    strings: links,
    player_clues_last_48h: recent.map((i) => i.id),
    today: new Date().toISOString().slice(0, 10),
  };
  const retrieved = new Set();
  const text = await ask(`Investigate this case and answer with the JSON object.\n\n${JSON.stringify(brief)}`, retrieved);
  const raw = extractJson(text);
  const { plan, dropped } = validatePlan(raw, {
    retrieved, existingIds: items.map((i) => i.id), existingTitles: items.map((i) => i.title),
    existingUrls: items.map((i) => i.source_url).filter(Boolean), existingPairs: links.map((l) => [l.from_item_id, l.to_item_id]),
  });
  dropped.forEach((d) => log(`  dropped: ${d}`));
  if (!plan.verdict) throw new Error('no usable verdict in the answer');
  log(`  ${inv.slug}: ${plan.newItems.length} new clue(s), ${plan.newLinks.length} new string(s), ${retrieved.size} address(es) retrieved`);
  if (DRY) { console.log(JSON.stringify(plan, null, 2)); return; }

  const spots = items.map((i) => ({ x: i.coords_x, y: i.coords_y }));
  const idOf = {};
  for (const n of plan.newItems) {
    const pos = nextFreePosition(spots);
    spots.push(pos);
    const { data, error } = await supa.from('evidence_items').insert({
      investigation_id: inv.id, author_id: null, author_name: AUTHOR, source_type: 'agent', verification_tag: n.verification_tag, item_type: n.item_type,
      title: n.title, description: n.description, source_url: n.source_url, map_coords: n.map_coords, coords_x: pos.x, coords_y: pos.y,
    }).select('id').single();
    if (error) { log(`  could not add "${n.title}": ${error.message}`); continue; }
    idOf[n.ref] = data.id;
  }
  for (const l of plan.newLinks) {
    const from = idOf[l.from] || l.from, to = idOf[l.to] || l.to;
    if (from.startsWith('new:') || to.startsWith('new:')) continue; // one end failed to insert
    const { error } = await supa.from('board_links').insert({ investigation_id: inv.id, from_item_id: from, to_item_id: to, label: l.label, author_id: null });
    if (error) log(`  could not tie "${l.label}": ${error.message}`);
  }
  const { error } = await supa.from('investigations').update({ agent_verdict: plan.verdict, updated_at: new Date().toISOString() }).eq('id', inv.id);
  if (error) throw new Error(error.message);
}

const { data: cases, error } = await supa.from('investigations').select('*').in('status', ['open', 'in_progress']).order('updated_at', { ascending: true });
if (error) { log('Could not read cases:', error.message); process.exit(1); }
const queue = cases.filter((c) => !ONLY || c.slug === ONLY).slice(0, MAX_CASES);
log(`${queue.length} case(s) to work${DRY ? ' (dry run)' : ''}, model ${MODEL}`);
let failed = 0;
for (const inv of queue) {
  log(`Working: ${inv.title}`);
  try { await work(inv); } catch (e) { failed++; log(`  FAILED ${inv.slug}: ${e?.message || e}`); } // one bad case must not stop the rest
}
log(`Done. ${queue.length - failed} ok, ${failed} failed.`);
process.exit(failed && failed === queue.length ? 1 : 0);
