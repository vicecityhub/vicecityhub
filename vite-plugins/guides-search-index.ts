/**
 * Vice City Hub - compact search index of the guides, for the assistant ("Ask Hub AI", Edge Function ai-support).
 *
 * The Guides page is a JavaScript app and the assistant runs on Supabase, so the assistant reads the guides from the live site as
 * data/guides-search.json. The build emits that file (vite-plugins/agent-surface.ts, generateBundle) straight from src/data/guides.json,
 * so it is never committed and can never drift from the page.
 *
 * What goes in: only the fields the search and the answer need. What stays out: everything that is not a published guide text
 * (sources, evidence, notes). The guides carry no outbound links and neither does this file; scripts/verify-dist.mjs checks it.
 */
import type { GuideCategory, GuideSearchItem, GuideSpoiler } from '../supabase/functions/ai-support/guides-search.ts';

export interface GuidesSearchIndex {
  updated: string;
  count: number;
  items: GuideSearchItem[];
}

const CATEGORIES: readonly string[] = ['walkthrough', 'side-quest', 'easter-egg', 'collectible', 'tip', 'cheat', 'code', 'glitch'];

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function buildGuidesSearchIndex(data: { updated?: unknown; entries?: unknown } | null | undefined): GuidesSearchIndex {
  const items: GuideSearchItem[] = [];
  const entries: unknown[] = Array.isArray(data?.entries) ? (data?.entries as unknown[]) : [];
  for (const raw of entries) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const id = str(e.id);
    const title = str(e.title);
    const category = str(e.category);
    if (!id || !title || !CATEGORIES.includes(category)) continue;
    const item: GuideSearchItem = {
      id,
      category: category as GuideCategory,
      title,
      summary: str(e.summary),
      details: strList(e.details),
      tags: strList(e.tags),
      area: str(e.area) || null,
      spoiler: (['none', 'mild', 'major'].includes(str(e.spoiler)) ? str(e.spoiler) : 'none') as GuideSpoiler,
      confidence: str(e.confidence) === 'high' ? 'high' : 'medium',
      checked: str(e.checked),
    };
    if (typeof e.order === 'number') item.order = e.order;
    items.push(item);
  }
  return { updated: str(data?.updated), count: items.length, items };
}
