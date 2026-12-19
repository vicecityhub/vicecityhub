/**
 * Chat-run mode of the Investigations agent: no API key, no Anthropic bill. Claude in the chat does the web research itself,
 * writes a plan (same shape the API agent returns, plus the addresses it really retrieved), and this turns the validated plan into SQL
 * that is run through the Supabase connector. Same rules as the API agent: sourced clues only, limits, no duplicates, no overlap.
 */
import { randomUUID } from 'node:crypto';
import { validatePlan } from './investigations-agent-core.mjs';

const lit = (v) => (v === null || v === undefined || v === '' ? 'null' : quote(String(v)));
function quote(s) {
  let tag = 'vch';
  while (s.includes(`$${tag}$`)) tag += 'x';
  return `$${tag}$${s}$${tag}$`;
}

/**
 * @param plans [{ slug, retrieved_urls[], verdict, new_items[], new_links[] }]
 * @param ctx   { cases:[{id,slug}], items:[{id,investigation_id,title,source_url,coords_x,coords_y}], links:[{investigation_id,from_item_id,to_item_id}] }
 * @param place (spots) => {x,y}  the placement function (nextFreePosition)
 * @returns { sql, report[] }
 */
export function plansToSql(plans, ctx, place, newId = randomUUID) {
  const out = [];
  const report = [];
  for (const p of plans) {
    const inv = ctx.cases.find((c) => c.slug === p.slug);
    if (!inv) { report.push({ slug: p.slug, error: 'unknown case slug' }); continue; }
    const items = ctx.items.filter((i) => i.investigation_id === inv.id);
    const links = ctx.links.filter((l) => l.investigation_id === inv.id);
    const { plan, dropped } = validatePlan(p, {
      retrieved: new Set((p.retrieved_urls || []).map((u) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return ''; } })),
      existingIds: items.map((i) => i.id), existingTitles: items.map((i) => i.title),
      existingUrls: items.map((i) => i.source_url).filter(Boolean), existingPairs: links.map((l) => [l.from_item_id, l.to_item_id]),
    });
    if (!plan.verdict) { report.push({ slug: p.slug, error: 'no usable verdict', dropped }); continue; }
    const spots = items.map((i) => ({ x: i.coords_x, y: i.coords_y }));
    const ids = {};
    for (const n of plan.newItems) {
      const pos = place(spots); spots.push(pos);
      ids[n.ref] = newId();
      out.push(`insert into evidence_items(id,investigation_id,author_id,author_name,source_type,verification_tag,item_type,title,description,source_url,map_coords,coords_x,coords_y) values (${lit(ids[n.ref])},${lit(inv.id)},null,'Hub Analyst Desk','agent',${lit(n.verification_tag)},${lit(n.item_type)},${lit(n.title)},${lit(n.description)},${lit(n.source_url)},${lit(n.map_coords)},${pos.x},${pos.y});`);
    }
    for (const l of plan.newLinks) {
      out.push(`insert into board_links(investigation_id,from_item_id,to_item_id,label,author_id) values (${lit(inv.id)},${lit(ids[l.from] || l.from)},${lit(ids[l.to] || l.to)},${lit(l.label)},null);`);
    }
    out.push(`update investigations set agent_verdict=${lit(plan.verdict)}, updated_at=now() where id=${lit(inv.id)};`);
    report.push({ slug: p.slug, newItems: plan.newItems.length, newLinks: plan.newLinks.length, dropped });
  }
  return { sql: out.join('\n'), report };
}
