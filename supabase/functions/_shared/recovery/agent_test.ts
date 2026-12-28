import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { type AgentDeps, MAX_STEPS, type RecoveryCase, recover, type SearchHit, type Step, wordsInLink } from './agent.ts';
import type { LinkRead, Spend } from './readLink.ts';

const PAGE = 'https://www.site.example/recipes/creamy-lemon-pasta-123/';
const COPY = 'https://author.example/lemon-pasta';
const blocked: RecoveryCase = { url: PAGE, platform: 'web', failure_code: 'site_blocked', runs: 1 };
const recipe = { title: 'Creamy lemon pasta', ingredients: [{ name: 'pasta' }, { name: 'lemon' }] };
const whole: LinkRead = { ok: true, recipe };
const fails = (code: string): LinkRead => ({ ok: false, code, error: 'x' });

/** Runs a case against fixed answers, and records what the agent read, searched for and was shown. */
async function look(item: RecoveryCase, pages: Record<string, LinkRead>, steps: Step[] = [], hits: SearchHit[] = []) {
  const read: string[] = [];
  const searched: string[] = [];
  const shown: string[] = [];
  const deps: AgentDeps = {
    read: (url) => (read.push(url), Promise.resolve(pages[url] ?? fails('site_blocked'))),
    search: (query) => (searched.push(query), Promise.resolve(hits)),
    decide: (transcript) => {
      shown.push(transcript);
      const step = steps[shown.length - 1];
      return step ? Promise.resolve(step) : Promise.reject(new Error('no more steps'));
    },
  };
  const spend: Spend = { usages: [], scrapeCredits: 0, pageReaderCostUsd: 0 };
  return { outcome: await recover(item, deps, spend, Date.now() + 100_000), read, searched, shown };
}
const hit = (url: string, title = 'Lemon pasta', description = ''): SearchHit => ({ url, title, description });

Deno.test('a link that works again is prepared without asking a model', async () => {
  const { outcome, shown } = await look(blocked, { [PAGE]: whole });
  assertEquals(outcome, { state: 'prepared', recipe, from: null, reason: null });
  assertEquals(shown, []);
});

Deno.test('an age-limited Instagram post is never opened: it needs screenshots', async () => {
  const { outcome, read } = await look({ ...blocked, platform: 'instagram', failure_code: 'instagram_age_restricted' }, {});
  assertEquals(outcome, { state: 'needs_you', finding: 'needs_screenshots' });
  assertEquals(read, []);
});

Deno.test('a failure that may pass gets one more look, then goes to a person', async () => {
  const bug = { platform: 'web', kind: 'TypeError', message: null, frames: ['a (_shared/a.ts:1)'] };
  const pages = { [PAGE]: { ...fails('try_again'), bug } as LinkRead };
  assertEquals((await look(blocked, pages)).outcome, { state: 'waiting' });
  assertEquals((await look({ ...blocked, runs: 2 }, pages)).outcome, { state: 'needs_you', finding: 'bug', bug });
});

Deno.test('a page that opens without a whole recipe is not searched for elsewhere', async () => {
  const { outcome, shown } = await look(blocked, { [PAGE]: { ok: false, code: 'incomplete' } });
  assertEquals(outcome, { state: 'needs_you', finding: 'incomplete' });
  assertEquals(shown, []);
});

Deno.test('a blocked page: search, read and propose the same recipe from another page', async () => {
  const { outcome, searched, shown } = await look(blocked, { [COPY]: whole }, [
    { action: 'search', query: 'creamy lemon pasta site' },
    { action: 'read', result: 1 },
    { action: 'propose', result: 1, reason: 'The author\'s\nown page.' },
  ], [hit(COPY)]);
  assertEquals(outcome, { state: 'prepared', recipe, from: COPY, reason: "The author's own page." });
  assertEquals(searched, ['creamy lemon pasta site']);
  assertStringIncludes(shown[2], 'Recipe: Creamy lemon pasta. Ingredients: pasta, lemon');
});

Deno.test('it can only propose a result it has read, with a whole recipe', async () => {
  const { outcome, read } = await look(blocked, { [COPY]: fails('page_gone') }, [
    { action: 'search', query: 'q' },
    { action: 'propose', result: 1 },
    { action: 'propose', result: 7 },
    { action: 'read', result: 1 },
    { action: 'propose', result: 1 },
    { action: 'stop' },
  ], [hit(COPY)]);
  assertEquals(outcome, { state: 'needs_you', finding: 'needs_screenshots' });
  assertEquals(read, [PAGE, COPY]);
});

Deno.test('it opens search results only, whatever address a step names', async () => {
  const step = { action: 'read', result: 0, url: 'https://evil.example/', query: 'https://evil.example/' } as Step;
  const { read } = await look(blocked, {}, [step, { action: 'stop' }]);
  assertEquals(read, [PAGE]);
});

Deno.test('it stops after its steps, and when no step comes back', async () => {
  const forever = Array.from({ length: 50 }, (): Step => ({ action: 'search', query: 'again' }));
  assertEquals((await look(blocked, {}, forever)).shown.length, MAX_STEPS);
  assertEquals((await look(blocked, {}, [])).outcome, { state: 'needs_you', finding: 'needs_screenshots' });
});

Deno.test('a post with no words in its address is not searched for', async () => {
  const reel = { url: 'https://www.instagram.com/reel/DhM/', platform: 'instagram', failure_code: 'post_private', runs: 1 };
  assertEquals((await look(reel, { [reel.url]: fails('post_private') })).shown, []);
  assertEquals(wordsInLink('https://x.example/12345'), null);
  assertEquals(wordsInLink('https://x.example/%D7%A2%D7%95%D7%92%D7%AA-%D7%93%D7%91%D7%A9.html'), 'עוגת דבש');
  assertEquals(wordsInLink('https://x.example/%E0%A4%A'), null);
});
