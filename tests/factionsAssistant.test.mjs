import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The assistant (Edge Function, Deno) cannot be imported into Node, so the test reads its source: the page is registered, the model is told about
// it, and the small classifier that routes questions about the game's gangs to it is taken out of the file and run.
const SRC = readFileSync(new URL('../supabase/functions/ai-support/index.ts', import.meta.url), 'utf8');
const DATA = JSON.parse(readFileSync(new URL('../src/data/factions.json', import.meta.url), 'utf8'));

function loadClassifier() {
  const start = SRC.indexOf('const FACTION_NAME_RE =');
  const end = SRC.indexOf('function localClassifyQuery');
  assert.ok(start > 0 && end > start, 'the faction classifier block moved; update this test');
  const js = SRC.slice(start, end).replace('(q: string): string | null', '(q)');
  return new Function(`${js}; return factionTopicCluster;`)();
}
const cluster = loadClassifier();

test('assistant: the Factions page is in its page registry, its classifier list and its live context', () => {
  assert.match(SRC, /title: "Factions",\s+url: `\$\{HUB_BASE_URL\}\/factions\.html`/);
  assert.match(SRC, /section: "factions"/);
  assert.match(SRC, /Valid hubSection: [^\n]*factions\.html/);
  assert.match(SRC, /Pages: [^\n]*\(factions\.html\)/);
  assert.match(SRC, /not the RP Hub's player factions/, 'the RP Hub has factions of its own and the model must not mix them up');
});

test('assistant: the context line names every faction of the page', () => {
  const line = SRC.split('\n').find((l) => l.startsWith('Pages: '));
  assert.ok(line);
  for (const e of DATA.entries) {
    assert.ok(line.includes(e.name), `the assistant's page list does not mention ${e.name}`);
  }
});

test('assistant: questions about the game\'s gangs and crews go to Factions', () => {
  for (const q of [
    'who are the kingfishers in gta 6',
    'la polilla negra hideouts',
    'black moth cartel gta vi',
    'kolt & associates motel',
    'kolt and associates',
    'what is the m7 gang',
    'final chapter mc rumor',
    'san4san studio',
    'sound4sound',
    'ptt youngin$ gang',
    'the guardia brothers',
    "brian heder's crew",
    'raul bautista crew heist',
    'boobie ike empire',
    'list of gta 6 gangs',
    'leonida cartel',
    'vice city crews and hideouts',
    '\u043a\u0430\u043a\u0438\u0435 \u0431\u0430\u043d\u0434\u044b \u0432 \u0433\u0442\u0430 6',
    '\u0433\u0442\u0430 6 \u043a\u0430\u0440\u0442\u0435\u043b\u044c \u043f\u043e\u043b\u0438\u043b\u043b\u0430',
  ]) assert.equal(cluster(q.toLowerCase()), 'GTA VI Factions', q);
});

test('assistant: roleplay, mods and everything else stay where they were', () => {
  for (const q of [
    'best fivem rp server gangs',
    'how do i join a rp faction',
    'gang server roleplay rules',
    'gta 6 gang mod',
    'police faction on the rp server',
    '\u0441\u0435\u0440\u0432\u0435\u0440 \u0441 \u0431\u0430\u043d\u0434\u0430\u043c\u0438 \u0434\u043b\u044f rp',
    'cheat codes for gta 6',
    'when is the next trailer',
    'how do i buy a domain',
    'the gang of four',
    'm70 tank',
  ]) assert.equal(cluster(q.toLowerCase()), null, q);
});
