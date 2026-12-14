// Vice City Hub - guide search for the "Ask Hub AI" assistant (Edge Function ai-support).
//
// Pure TypeScript with no Deno or Node APIs, so the Edge Function (Deno) and the unit tests (Node, bundled with esbuild) run the same code.
// Input: the compact index the site build emits as data/guides-search.json (see vite-plugins/guides-search-index.ts): the guide
// texts without sources or links. The guides are written in English; this search also understands the Russian and English phrasing
// players use for cheats, safe codes, glitches, tips, Easter eggs, collectibles and walkthroughs, so "читы", "глитч на деньги" and
// "код сейфа" find the same entries as "cheats", "money glitch" and "safe code".
//
// Scoring in one breath: every meaningful word of the question becomes a "unit" (the word plus looser synonyms); a unit scores by the
// best place it is found (title > tags > area/summary/category > detail lines); units add up, a question that is matched in full beats a
// partial match, a whole phrase found in a title gets a bonus, and an entry in the category the question is about gets a lift.

export type GuideCategory = 'walkthrough' | 'side-quest' | 'easter-egg' | 'collectible' | 'tip' | 'cheat' | 'code' | 'glitch';
export type GuideSpoiler = 'none' | 'mild' | 'major';

export interface GuideSearchItem {
  id: string;
  category: GuideCategory;
  title: string;
  summary: string;
  details: string[];
  tags: string[];
  area: string | null;
  spoiler: GuideSpoiler;
  confidence: 'high' | 'medium';
  checked: string;
  /** walkthrough entries: place in the story (chapter * 100 + position), used to keep ties in story order */
  order?: number;
}

export interface GuideHit {
  item: GuideSearchItem;
  score: number;
}

export interface GuideIntent {
  /** categories the question is about, strongest first */
  categories: GuideCategory[];
  /** true when the question clearly asks for a guide topic (cheats, glitches, safe codes, Easter eggs, collectibles, walkthroughs) */
  strong: boolean;
}

/** Same shape as the Edge Function's HubMatch, plus `context`: the extra lines for the model that the browser never needs. */
export interface GuideMatch {
  type: 'guide';
  id: string;
  title: string;
  subtitle: string;
  url: string;
  meta: string;
  score: number;
  context: string;
}

export const GUIDES_PAGE = 'guides.html';
export const GUIDES_INDEX_PATH = 'data/guides-search.json';
/** a guide hit at or above this score means the question is really about a guide: answer from the Hub, not from the web */
export const GUIDE_STRONG_SCORE = 16;
/** below this a guide hit may be just a word that happens to appear in a guide ("Day Release" for "release date"): shown only when the feeds found nothing solid */
export const GUIDE_WEAK_SCORE = 12;

const CATEGORY_INFO: Record<GuideCategory, { singular: string; words: string; cluster: string }> = {
  walkthrough: { singular: 'Walkthrough', words: 'walkthrough walkthroughs mission missions', cluster: 'Walkthroughs & Missions' },
  'side-quest': { singular: 'Side quest', words: 'side quest quests', cluster: 'Walkthroughs & Missions' },
  'easter-egg': { singular: 'Easter egg', words: 'easter egg eggs secret secrets hidden', cluster: 'Easter Eggs & Secrets' },
  collectible: { singular: 'Collectible', words: 'collectible collectibles collect', cluster: 'Collectibles' },
  tip: { singular: 'Tip', words: 'tip tips trick tricks hint hints', cluster: 'Tips & Tricks' },
  cheat: { singular: 'Cheat', words: 'cheat cheats', cluster: 'Cheats & Codes' },
  code: { singular: 'Code', words: 'code codes safe safes keypad', cluster: 'Safe Codes' },
  glitch: { singular: 'Glitch', words: 'glitch glitches bug bugs exploit exploits', cluster: 'Glitches & Patches' },
};

// ---------------------------------------------------------------------------------------------------------------------------------
// text helpers

const STOP = new Set(
  ('a an the of to in on at for with and or is are was were be been do does did how what where when which who why can could should would will ' +
    'i you me my we our it its this that these those there any some all about into from by as if get got have has had not no yes please tell ' +
    'show give find need want know gta gta6 vi game games grand theft auto leonida still just also more most very much many one ones way ways')
    .split(' '),
);

/** lower case, "ё" as "е", thousands separators removed ("250,000" -> "250000") so numbers match however they are typed */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
}

function words(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2 || /\d/.test(t));
}

function undouble(s: string): string {
  return /([^aeiouyls])\1$/.test(s) ? s.slice(0, -1) : s;
}

/** A light English stemmer: enough for cheats/cheat, glitches/glitch, patched/patch, unlocking/unlock. Digits and other scripts pass through. */
function stem(w: string): string {
  if (w.length < 4 || !/^[a-z]+$/.test(w)) return w;
  if (/(ches|shes|xes|sses|zes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('ies') && w.length > 5) return w.slice(0, -3) + 'y';
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  if (w.endsWith('ing') && w.length >= 6 && /[aeiouy]/.test(w.slice(0, -3))) return undouble(w.slice(0, -3));
  if (w.endsWith('ed') && w.length >= 5 && /[aeiouy]/.test(w.slice(0, -2))) return undouble(w.slice(0, -2));
  return w;
}

/** Same word in two spellings: equal, or one is the other plus up to three letters (clos/close, cheat/cheating, duplicate/duplication). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length < 4 || /\d/.test(s)) return false;
  if (l.length - s.length <= 3 && l.startsWith(s)) return true;
  if (s.length >= 6) {
    let i = 0;
    while (i < s.length && s[i] === l[i]) i++;
    return i >= 6 && i >= s.length - 2 && l.length - i <= 4;
  }
  return false;
}

function has(set: Set<string>, w: string): boolean {
  if (set.has(w)) return true;
  if (w.length < 4 || /\d/.test(w)) return false;
  for (const x of set) if (sameWord(w, x)) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the entries, prepared once per index

interface Prepared {
  item: GuideSearchItem;
  title: Set<string>;
  tags: Set<string>;
  area: Set<string>;
  summary: Set<string>;
  cat: Set<string>;
  lines: Set<string>[];
  all: Set<string>;
  titleText: string;
  summaryText: string;
}

const stems = (text: string): Set<string> => new Set(words(text).filter((w) => !STOP.has(w)).map(stem));

interface Index {
  rows: Prepared[];
  /** stem -> how many entries it is found in (a word found in a handful of entries says more than one found everywhere) */
  df: Map<string, number>;
}

const preparedCache = new WeakMap<GuideSearchItem[], Index>();

function prepare(items: GuideSearchItem[]): Index {
  const hit = preparedCache.get(items);
  if (hit) return hit;
  const rows = items.map((item): Prepared => {
    const title = stems(item.title);
    const tags = stems(item.tags.join(' '));
    const area = stems(item.area ?? '');
    const summary = stems(item.summary);
    const cat = stems(CATEGORY_INFO[item.category]?.words ?? '');
    const lines = item.details.map((d) => stems(d));
    const all = new Set<string>([...title, ...tags, ...area, ...summary, ...cat]);
    for (const l of lines) for (const w of l) all.add(w);
    return { item, title, tags, area, summary, cat, lines, all, titleText: words(item.title).join(' '), summaryText: words(item.summary).join(' ') };
  });
  const index: Index = { rows, df: new Map() };
  preparedCache.set(items, index);
  return index;
}

/** 0.35 (found everywhere) .. 2.4 (found in one or two entries) */
function rarity(index: Index, w: string): number {
  let df = index.df.get(w);
  if (df === undefined) {
    df = 0;
    for (const r of index.rows) if (has(r.all, w)) df++;
    index.df.set(w, df);
  }
  const f = Math.log((index.rows.length + 1) / (df + 0.5)) / 2.2;
  return Math.min(2.4, Math.max(0.35, f));
}

// ---------------------------------------------------------------------------------------------------------------------------------
// what the player says -> what the guides say

/** Russian words (token patterns) -> the English words the guides use: first word is the main meaning, the rest are looser matches. */
const RU: Array<[RegExp, string]> = [
  [/^чит(ы|ов|ам|ами|ах|а|у|е|ом|ер\p{L}*)?$/u, 'cheat'],
  [/^код(ы|ов|ам|ами|ах|а|у|е|ом|овый|овая|овое|овые)?$/u, 'code'],
  [/^(пароль|пароли|паролей|шифр\p{L}*|комбинац\p{L}*|пин-?код\p{L}*)$/u, 'code combination'],
  [/^сейф\p{L}*$/u, 'safe'],
  [/^(хранилищ\p{L}*|кейпад\p{L}*)$/u, 'keypad vault safe'],
  [/^(глитч\p{L}*|глюк\p{L}*)$/u, 'glitch bug'],
  [/^баг\p{L}*$/u, 'bug glitch'],
  [/^(эксплойт\p{L}*|эксплоит\p{L}*|лазейк\p{L}*|уязвимост\p{L}*)$/u, 'exploit glitch'],
  [/^(дюп\p{L}*|дубл\p{L}*|размнож\p{L}*|клонир\p{L}*)$/u, 'duplication dupe'],
  [/^(пасхалк\p{L}*|пасхальн\p{L}*)$/u, 'easter egg'],
  [/^(секрет\p{L}*|скрыт\p{L}*|тайн\p{L}*)$/u, 'secret hidden'],
  [/^(отсылк\p{L}*|камео)$/u, 'reference cameo'],
  [/^коллекцион\p{L}*$/u, 'collectible'],
  [/^(собрат\p{L}*|собира\p{L}*|собер\p{L}*)$/u, 'collect collectible'],
  [/^(совет\p{L}*|подсказк\p{L}*|лайфхак\p{L}*|трюк\p{L}*|хитрост\p{L}*|фишк\p{L}*|рекомендац\p{L}*)$/u, 'tip hint trick'],
  [/^прохожд\p{L}*$/u, 'walkthrough mission'],
  [/^(миссия|миссии|миссию|миссий|миссиях|миссиями|задани\p{L}*)$/u, 'mission'],
  [/^сюжет\p{L}*$/u, 'story mission'],
  [/^глав(а|ы|у|е|ой|ам|ах)$/u, 'chapter'],
  [/^(побочн\p{L}*|дополнительн\p{L}*)$/u, 'side quest'],
  [/^квест\p{L}*$/u, 'quest side'],
  [/^активност\p{L}*$/u, 'activity side'],
  [/^(патч\p{L}*|апдейт\p{L}*|обновлен\p{L}*|обнов\p{L}*)$/u, 'patch update'],
  [/^(исправ\p{L}*|пофикс\p{L}*|фикс\p{L}*|залатал\p{L}*|починил\p{L}*|починен\p{L}*|убрал\p{L}*)$/u, 'fix patched'],
  [/^(закрыт\p{L}*|закрыл\p{L}*|прикрыл\p{L}*)$/u, 'closed patched'],
  [/^(работа(ет|ют|ть)|рабоч\p{L}*|актуальн\p{L}*)$/u, 'work'],
  [/^(деньг\p{L}*|бабк\p{L}*|бабл\p{L}*|налич\p{L}*|кэш\p{L}*|баксы|доллар\p{L}*)$/u, 'money cash'],
  [/^(зараб\p{L}*|фарм\p{L}*|накопит\p{L}*)$/u, 'earn money farm'],
  [/^оруж\p{L}*$/u, 'weapon gun'],
  [/^(пистолет\p{L}*|ствол\p{L}*)$/u, 'pistol gun'],
  [/^(патрон\p{L}*|боеприпас\p{L}*)$/u, 'ammo'],
  [/^дробовик\p{L}*$/u, 'shotgun'],
  [/^(взрыв\p{L}*|гранат\p{L}*)$/u, 'explosive explosion'],
  [/^(огонь|огня|огнем|пожар\p{L}*)$/u, 'fire'],
  [/^(машин\p{L}*|авто|авт\p{L}*|тачк\p{L}*|транспорт\p{L}*)$/u, 'car vehicle'],
  [/^(лодк\p{L}*|катер\p{L}*|яхт\p{L}*|корабл\p{L}*)$/u, 'boat'],
  [/^самол\p{L}*$/u, 'plane aircraft'],
  [/^вертол\p{L}*$/u, 'helicopter'],
  [/^(мотоцикл\p{L}*|байк\p{L}*|мопед\p{L}*)$/u, 'bike motorcycle'],
  [/^парашют\p{L}*$/u, 'parachute'],
  [/^(угон\p{L}*|угнат\p{L}*|угнал\p{L}*|украст\p{L}*)$/u, 'steal stolen car'],
  [/^гонк\p{L}*$/u, 'race racing'],
  [/^(полиц\p{L}*|копы|копов|копам|копами|мент\p{L}*|розыск\p{L}*)$/u, 'police cops wanted'],
  [/^погон\p{L}*$/u, 'chase police'],
  [/^(ограблен\p{L}*|грабеж\p{L}*|грабит\p{L}*|ограбить)$/u, 'robbery heist'],
  [/^магазин\p{L}*$/u, 'store shop'],
  [/^банк\p{L}*$/u, 'bank'],
  [/^ювелир\p{L}*$/u, 'jewelry jeweler'],
  [/^ломбард\p{L}*$/u, 'pawn'],
  [/^гараж\p{L}*$/u, 'garage'],
  [/^остров\p{L}*$/u, 'island'],
  [/^(телефон\p{L}*|смартфон\p{L}*)$/u, 'phone'],
  [/^камер\p{L}*$/u, 'camera'],
  [/^(радио|музык\p{L}*|песн\p{L}*)$/u, 'radio music'],
  [/^наушник\p{L}*$/u, 'earbuds headphones'],
  [/^погод\p{L}*$/u, 'weather'],
  [/^(ночь|ночн\p{L}*)$/u, 'night'],
  [/^дожд\p{L}*$/u, 'rain'],
  [/^фильтр\p{L}*$/u, 'filter'],
  [/^(сохран\p{L}*|сейв\p{L}*)$/u, 'save'],
  [/^загруз\p{L}*$/u, 'load'],
  [/^(завис\p{L}*|вылет\p{L}*|краш\p{L}*|фриз\p{L}*)$/u, 'crash frozen stuck'],
  [/^(застрял\p{L}*|застрев\p{L}*|софтлок\p{L}*)$/u, 'stuck softlock'],
  [/^(пропустим\p{L}*|упусти\p{L}*|невозвратн\p{L}*)$/u, 'missable'],
  [/^(аллигатор\p{L}*|крокодил\p{L}*)$/u, 'gator alligator'],
  [/^(инопланет\p{L}*|пришел\p{L}*|нло)$/u, 'alien ufo'],
  [/^баскетбол\p{L}*$/u, 'basketball hoop'],
  [/^кольц\p{L}*$/u, 'hoop'],
  [/^фламинго$/u, 'flamingo'],
  [/^птиц\p{L}*$/u, 'bird'],
  [/^(трофе\p{L}*|достижен\p{L}*|платин\p{L}*)$/u, 'trophy platinum'],
  [/^(управлен\p{L}*|кнопк\p{L}*)$/u, 'controls button'],
  [/^(прицел\p{L}*|наведен\p{L}*)$/u, 'aim'],
  [/^стрельб\p{L}*$/u, 'shoot shooting'],
  [/^тир$/u, 'shooting range'],
  [/^снайпер\p{L}*$/u, 'sniper'],
  [/^здоров\p{L}*$/u, 'health'],
  [/^брон\p{L}*$/u, 'armor'],
  [/^(бессмерт\p{L}*|неуязвим\p{L}*)$/u, 'invincible invincibility'],
  [/^часы$/u, 'watch watches'],
  [/^(быстр\p{L}*|скорей\p{L}*)$/u, 'fast quick'],
  [/^(автопилот\p{L}*|автовожден\p{L}*)$/u, 'auto drive'],
  [/^пролог\p{L}*$/u, 'prologue'],
  [/^(пройти|проходить|прохожу|пройду|прошел|прошла|пройден\p{L}*)$/u, 'walkthrough mission'],
  [/^(избав\p{L}*|оторва\p{L}*|скрыть|скрыться|убеж\p{L}*|сбро\p{L}*)$/u, 'lose escape'],
  [/^январ\p{L}*$/u, 'january'],
  [/^феврал\p{L}*$/u, 'february'],
  [/^март\p{L}*$/u, 'march'],
  [/^апрел\p{L}*$/u, 'april'],
  [/^(мая|май)$/u, 'may'],
  [/^июн\p{L}*$/u, 'june'],
  [/^июл\p{L}*$/u, 'july'],
  [/^август\p{L}*$/u, 'august'],
  [/^сентябр\p{L}*$/u, 'september'],
  [/^октябр\p{L}*$/u, 'october'],
  [/^ноябр\p{L}*$/u, 'november'],
  [/^декабр\p{L}*$/u, 'december'],
];

/** phrases that only make sense whole */
const PHRASES: Array<[RegExp, string]> = [
  [/от первого лица/, 'first person'],
  [/god ?mode|год ?мод/, 'invincible invincibility'],
];

/** Looser synonyms on the English side: stem -> [stem, weight]. One level only. */
const ALIASES: Record<string, Array<[string, number]>> = {
  glitch: [['exploit', 0.8], ['bug', 0.6]],
  exploit: [['glitch', 0.8]],
  bug: [['glitch', 0.7]],
  dupe: [['duplication', 1], ['glitch', 0.6]],
  dup: [['duplication', 1], ['glitch', 0.6]],
  money: [['cash', 0.8]],
  cash: [['money', 0.8]],
  code: [['combination', 0.7], ['keypad', 0.6]],
  combo: [['code', 0.8], ['combination', 0.8]],
  combination: [['code', 0.8]],
  safe: [['vault', 0.6], ['keypad', 0.5]],
  vault: [['safe', 0.8]],
  keypad: [['code', 0.6], ['safe', 0.6]],
  weapon: [['gun', 0.8]],
  gun: [['weapon', 0.8]],
  cop: [['police', 0.9]],
  police: [['cop', 0.8]],
  wanted: [['police', 0.6]],
  car: [['vehicle', 0.9]],
  vehicle: [['car', 0.9]],
  plane: [['aircraft', 0.9], ['airplane', 0.9]],
  heli: [['helicopter', 0.9]],
  bike: [['motorcycle', 0.9]],
  motorcycle: [['bike', 0.9]],
  gator: [['alligator', 1]],
  alligator: [['gator', 1]],
  ufo: [['alien', 0.8]],
  alien: [['ufo', 0.8]],
  tip: [['hint', 0.6], ['trick', 0.6]],
  hint: [['tip', 0.6]],
  trick: [['tip', 0.6]],
  fix: [['patch', 0.8]],
  patch: [['fix', 0.8], ['clos', 0.5]],
  crash: [['stuck', 0.6], ['frozen', 0.8], ['softlock', 0.8]],
  stuck: [['softlock', 0.8], ['frozen', 0.6], ['unstick', 0.8]],
  unstick: [['stuck', 0.8]],
  freeze: [['frozen', 1], ['crash', 0.6]],
  frozen: [['freeze', 1]],
  hidden: [['secret', 0.7], ['easter', 0.5]],
  secret: [['hidden', 0.7]],
  egg: [['easter', 0.8]],
  easter: [['egg', 0.8]],
  walkthrough: [['mission', 0.7]],
  mission: [['walkthrough', 0.5]],
  collectible: [['collect', 0.8]],
  invincible: [['invincibility', 1]],
  ps5: [['playstation', 0.9]],
  playstation: [['ps5', 0.9]],
};

/** Which category a word points at: [category, strong]. Strong = the player clearly wants that kind of guide. */
const INTENT: Record<string, Array<[GuideCategory, boolean]>> = {
  cheat: [['cheat', true]],
  glitch: [['glitch', true]],
  exploit: [['glitch', true]],
  dupe: [['glitch', true]],
  dup: [['glitch', true]],
  duplication: [['glitch', true]],
  bug: [['glitch', false]],
  patch: [['glitch', false]],
  fix: [['glitch', false]],
  crash: [['glitch', false]],
  stuck: [['glitch', false]],
  frozen: [['glitch', false]],
  softlock: [['glitch', false]],
  loop: [['glitch', false]],
  easter: [['easter-egg', true]],
  egg: [['easter-egg', true]],
  secret: [['easter-egg', false]],
  hidden: [['easter-egg', false]],
  reference: [['easter-egg', false]],
  cameo: [['easter-egg', false]],
  collectible: [['collectible', true]],
  hoop: [['collectible', false]],
  collect: [['collectible', false]],
  tip: [['tip', false]],
  hint: [['tip', false]],
  trick: [['tip', false]],
  walkthrough: [['walkthrough', true]],
  mission: [['walkthrough', false]],
  chapter: [['walkthrough', false]],
  story: [['walkthrough', false]],
  quest: [['side-quest', true]],
  safe: [['code', true]],
  keypad: [['code', true]],
  vault: [['code', true]],
  code: [['code', false], ['cheat', false]],
};

// ---------------------------------------------------------------------------------------------------------------------------------
// the question

interface Alias {
  stem: string;
  w: number;
}
interface Unit {
  aliases: Alias[];
  /** 'long': a number such as a safe code (3+ digits), found almost only where it is meant; 'short': 1-2 digits, weak evidence */
  numeric: 'long' | 'short' | null;
}
interface Analysis {
  units: Unit[];
  /** category -> lift */
  lift: Map<GuideCategory, number>;
  strong: boolean;
  rawPhrase: string;
  cleanPhrase: string;
}

const MAX_UNITS = 14;

function addAlias(out: Map<string, number>, stemmed: string, w: number): void {
  if ((out.get(stemmed) ?? 0) < w) out.set(stemmed, w);
}

function expandWord(out: Map<string, number>, word: string, w: number): void {
  const s = stem(word);
  addAlias(out, s, w);
  for (const [a, aw] of ALIASES[s] ?? []) addAlias(out, stem(a), w * aw);
}

function analyzeQuery(query: string): Analysis {
  let q = normalize(query).slice(0, 400);
  // "cheat codes" is one thing (the D-pad inputs), not a cheat plus a safe code: a cheat question that also leans towards the inputs
  const cheatCodes = /cheat[\s-]*codes?|чит[\s-]*код/.test(q);
  q = q.replace(/cheat[\s-]*codes?/g, 'cheat').replace(/чит[\s-]*код\p{L}*/gu, 'cheat');
  const tokens = q.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2 || /\d/.test(t));

  const units: Unit[] = [];
  const primary = new Set<string>();
  const pushUnit = (m: Map<string, number>, numeric: Unit['numeric'] = null): void => {
    if (m.size === 0 || units.length >= MAX_UNITS) return;
    units.push({ aliases: [...m].map(([s, w]) => ({ stem: s, w })), numeric });
  };

  for (const [re, english] of PHRASES) {
    if (re.test(q)) {
      const m = new Map<string, number>();
      english.split(' ').forEach((w, i) => expandWord(m, w, i === 0 ? 1 : 0.8));
      pushUnit(m);
    }
  }

  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      pushUnit(new Map([[t, 1]]), t.length >= 3 ? 'long' : 'short');
      continue;
    }
    const m = new Map<string, number>();
    if (/^[a-z0-9]+$/.test(t)) {
      if (STOP.has(t)) continue;
      expandWord(m, t, 1);
      primary.add(stem(t));
    } else if (/\p{Script=Cyrillic}/u.test(t)) {
      const rule = RU.find(([re]) => re.test(t));
      if (!rule) continue; // an unknown Russian word cannot match English text: leave it out instead of punishing the rest
      rule[1].split(' ').forEach((w, i) => {
        expandWord(m, w, i === 0 ? 1 : 0.8);
        if (i === 0) primary.add(stem(w));
      });
    } else {
      continue;
    }
    pushUnit(m);
  }

  if (cheatCodes) {
    pushUnit(new Map([['code', 0.6], ['sequence', 0.6], ['input', 0.5]]));
  }

  const lift = new Map<GuideCategory, number>();
  let strong = false;
  for (const p of primary) {
    for (const [cat, isStrong] of INTENT[p] ?? []) {
      const v = isStrong ? 7 : 3;
      if ((lift.get(cat) ?? 0) < v) lift.set(cat, v);
      if (isStrong) strong = true;
    }
  }

  return {
    units,
    lift,
    strong,
    rawPhrase: tokens.join(' '),
    cleanPhrase: tokens.filter((t) => !STOP.has(t)).join(' '),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// scoring

const W = { title: 7, tags: 5, area: 3, summary: 3, cat: 3 };
const DETAIL = { first: 1.8, extra: 0.8, maxLines: 3 };

function unitScore(unit: Unit, p: Prepared, index: Index): number {
  let best = 0;
  for (const a of unit.aliases) {
    if (!has(p.all, a.stem)) continue;
    let s: number;
    if (unit.numeric === 'long') {
      s = has(p.title, a.stem) || has(p.tags, a.stem) || has(p.summary, a.stem) ? 8 : 7;
    } else if (unit.numeric === 'short') {
      s = has(p.tags, a.stem) ? 4 : has(p.title, a.stem) ? 2.5 : has(p.summary, a.stem) ? 1 : 0.5;
    } else {
      const parts = [
        has(p.title, a.stem) ? W.title : 0,
        has(p.tags, a.stem) ? W.tags : 0,
        has(p.area, a.stem) ? W.area : 0,
        has(p.summary, a.stem) ? W.summary : 0,
        has(p.cat, a.stem) ? W.cat : 0,
      ];
      let lineHits = 0;
      for (const l of p.lines) if (has(l, a.stem)) lineHits++;
      const detail = lineHits > 0 ? DETAIL.first + DETAIL.extra * (Math.min(lineHits, DETAIL.maxLines) - 1) : 0;
      const top = Math.max(...parts, detail);
      s = top + 0.3 * (parts.reduce((x, y) => x + y, 0) + detail - top);
    }
    best = Math.max(best, s * a.w * rarity(index, a.stem));
  }
  return best;
}

function scoreItem(an: Analysis, p: Prepared, index: Index): number {
  let sum = 0;
  let matched = 0;
  for (const u of an.units) {
    const s = unitScore(u, p, index);
    if (s > 0) {
      sum += s;
      matched++;
    }
  }
  if (matched === 0) return 0;
  let score = sum * (0.55 + 0.45 * (matched / an.units.length));
  if (an.units.length >= 2) {
    for (const phrase of [an.rawPhrase, an.cleanPhrase]) {
      if (phrase.length < 5) continue;
      if (p.titleText.includes(phrase)) {
        score += 10;
        break;
      }
      if (p.summaryText.includes(phrase)) {
        score += 5;
        break;
      }
    }
  }
  score += an.lift.get(p.item.category) ?? 0;
  return score;
}

/** default floor: a lone word found only in one detail line of a rare topic passes, the same word found in dozens of entries does not */
const MIN_SCORE = 3;

function searchWith(an: Analysis, items: GuideSearchItem[], limit: number, minScore: number): GuideHit[] {
  if (an.units.length === 0 || items.length === 0) return [];
  const index = prepare(items);
  const scored: GuideHit[] = [];
  for (const p of index.rows) {
    const s = scoreItem(an, p, index);
    if (s > 0) scored.push({ item: p.item, score: Math.round(s * 10) / 10 });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.item.confidence === 'high') - Number(a.item.confidence === 'high') ||
      (a.item.order ?? 1e9) - (b.item.order ?? 1e9) ||
      a.item.title.localeCompare(b.item.title),
  );
  const floor = Math.max(minScore, (scored[0]?.score ?? 0) * 0.28);
  return scored.filter((h) => h.score >= floor).slice(0, limit);
}

/** The best guide entries for a question, best first. Entries far weaker than the best one are left out. */
export function searchGuides(items: GuideSearchItem[], query: string, limit = 5, minScore = MIN_SCORE): GuideHit[] {
  return searchWith(analyzeQuery(query), items, limit, minScore);
}

/** What the question is about, without searching: used to route the question (analytics section, Hub-first answers). */
export function detectGuideIntent(query: string): GuideIntent {
  const an = analyzeQuery(query);
  const categories = [...an.lift].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return { categories, strong: an.strong };
}

/** The analytics "topic cluster" for a question about guides, or null when the question is not about guides. */
export function guideTopicCluster(query: string): string | null {
  const intent = detectGuideIntent(query);
  if (!intent.strong || intent.categories.length === 0) return null;
  return CATEGORY_INFO[intent.categories[0]].cluster;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// what the assistant and the widgets get

export function guideMeta(item: GuideSearchItem): string {
  const parts = [CATEGORY_INFO[item.category]?.singular ?? 'Guide', `checked ${item.checked}`, `confidence: ${item.confidence}`];
  if (item.spoiler !== 'none') parts.push(`spoilers: ${item.spoiler}`);
  if (item.area) parts.push(item.area);
  return parts.join(' · ');
}

/** The lines the model reads for one entry: the summary, and (for the best few) the detail lines, within a size budget. */
export function guideContext(item: GuideSearchItem, withDetails: boolean, budget = 1500): string {
  if (!withDetails) return item.summary;
  const lines: string[] = [item.summary];
  let left = budget;
  for (const d of item.details) {
    if (d.length > left) break;
    lines.push(`- ${d}`);
    left -= d.length;
  }
  return lines.join('\n   ');
}

export function guideMatches(items: GuideSearchItem[], query: string, baseUrl: string, limit = 5, minScore = MIN_SCORE): GuideMatch[] {
  return searchGuides(items, query, limit, minScore).map((h, i) => ({
    type: 'guide',
    id: `guide:${h.item.id}`,
    title: h.item.title,
    subtitle: h.item.summary,
    url: `${baseUrl}/${GUIDES_PAGE}#${h.item.id}`,
    meta: guideMeta(h.item),
    score: Math.min(h.score, 60),
    // the best few, and only when they are a real match, bring their detail lines to the model (a loose hit stays a one-line summary)
    context: guideContext(h.item, i < 3 && h.score >= 10),
  }));
}

/**
 * The Hub search ("all" tab) with the guides in it. Guide scores and feed scores are not on one scale, so a weak guide hit has to
 * out-score the feeds on its own (it may be a word that only happens to appear in a guide), while a question that is clearly about a
 * guide topic keeps its best entries in the list whatever the feeds score.
 */
export function mergeGuideMatches<T extends { score: number }>(
  others: T[],
  guides: GuideSearchItem[],
  query: string,
  baseUrl: string,
  limit: number,
): Array<T | GuideMatch> {
  const sortedOthers = [...others].sort((a, b) => b.score - a.score);
  if (guides.length === 0) return sortedOthers.slice(0, limit);
  const found = guideMatches(guides, query, baseUrl, 6);
  if (found.length === 0) return sortedOthers.slice(0, limit);
  const strong = detectGuideIntent(query).strong || found[0].score >= GUIDE_STRONG_SCORE;
  const keep = strong ? Math.min(found.length, 4) : 0;
  // a loose guide hit beside solid feed results is noise (the news already answer "release date"): it fills in only when the feeds found nothing solid
  const feedsAnswer = (sortedOthers[0]?.score ?? 0) >= GUIDE_WEAK_SCORE;
  const tail = found.slice(keep).filter((g) => strong || g.score >= GUIDE_WEAK_SCORE || !feedsAnswer);
  const rest = [...sortedOthers, ...tail].sort((a, b) => b.score - a.score).slice(0, Math.max(0, limit - keep));
  return [...found.slice(0, keep), ...rest].sort((a, b) => b.score - a.score);
}

/** A question the Hub's own guides answer: those entries go to the model first and the web is only a fallback. */
export function isGuideQuestion(query: string, matches: Array<{ type: string; score: number }>): boolean {
  const top = matches.filter((m) => m.type === 'guide').reduce((best, m) => Math.max(best, m.score), 0);
  return top > 0 && (top >= GUIDE_STRONG_SCORE || detectGuideIntent(query).strong);
}
