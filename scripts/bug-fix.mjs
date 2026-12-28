// The steps of the job that fixes bugs in our own code (.github/workflows/fix-import-bugs.yml, PIN-251, ADR 056).
//
//   node scripts/bug-fix.mjs take                                  the next bug, to $GITHUB_OUTPUT
//   node scripts/bug-fix.mjs prompt <report.json>                  what the coding agent is asked
//   node scripts/bug-fix.mjs schema                                the shape of its answer
//   node scripts/bug-fix.mjs answer <claude.json> <answer.json>    its answer, to a file and $GITHUB_OUTPUT
//   node scripts/bug-fix.mjs check                                 whether the staged changes may be proposed
//   node scripts/bug-fix.mjs pr <answer.json> <report.json>        title.txt and body.md for the pull request
//   node scripts/bug-fix.mjs close                                 tells the server what became of the bug
//
// The agent only writes files. Everything that decides or reaches outside is here, in code it can't change: the later
// jobs check out master.

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ENDPOINT = 'https://ccobefeofhnncpgifxel.supabase.co/functions/v1/import-bugs';

/** Where imports are read. A fix elsewhere (sign-in, payments, the database, the workflows) needs a person. */
export const FIXABLE = [
  'supabase/functions/_shared/extraction/',
  'supabase/functions/_shared/recipes/',
  'supabase/functions/_shared/llm/',
  'supabase/functions/extract-recipe/',
];
const MAX_FILES = 10;
const MAX_LINES = 400;

export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    outcome: { type: 'string', enum: ['fixed', 'cannot'] },
    title: { type: 'string', description: 'For fixed: the pull request title, under 70 characters. Otherwise empty.' },
    problem: { type: 'string', description: 'What went wrong, in plain words for someone who does not read code. For cannot: why there is no fix, and what a person should look at.' },
    fix: { type: 'string', description: 'For fixed: what you changed, in plain words. Otherwise empty.' },
    unsure: { type: 'string', description: 'What you could not confirm. Empty when nothing.' },
  },
  required: ['outcome', 'title', 'problem', 'fix', 'unsure'],
};

/** @param {{ platform: string, kind: string, message: string | null, frames: string[] }} report */
export function promptFor(report) {
  return `Importing a recipe broke in our own code, twice, on the same ${report.platform} link. Find the bug, prove it with a test, and fix it.

The report:
- Error: ${report.kind}${report.message ? `: ${report.message}` : ' (its message was withheld, because it may hold text from the page)'}
- Where, innermost first:
${report.frames.map((frame) => `  - ${frame}`).join('\n')}

The files are under supabase/functions/. Line numbers are of the compiled file, so they are near the right line in our source, not on it: go by the function names.

You don't get the link or the page. This is a public repository, so keep it that way: use made-up pages and names in tests.

How to work:
1. Read the functions in the report and work out which input makes them fail like this. The error must be reachable with something a real page or provider could send.
2. Add a test to the _test.ts file next to the code (make one if there is none). Run it and see it fail for that reason.
3. Fix the cause with the smallest change that is right. An import that can still give the cook a recipe should. Don't hide the error with an empty catch, and don't loosen or remove an existing test.
4. Run the tests of the files you touched, and deno check on them. These two are the only shell commands that work; read and search with your other tools:
   deno test -A --no-lock --config supabase/functions/deno.json <file>
   deno check --no-lock --config supabase/functions/deno.json <file>

Limits, which are checked after you: change only .ts files in ${FIXABLE.map((dir) => dir.slice('supabase/functions/'.length)).join(', ')} (all under supabase/functions/), at most ${MAX_FILES} files and ${MAX_LINES} lines, with no new imports from outside the repository. Don't commit.

If the report doesn't tell you enough to be sure of the cause, or the fix belongs outside those folders, change nothing and answer "cannot" with what a person should look at. A wrong fix is worse than none: a person reads yours before it goes live, and needs to be able to trust it.`;
}

/**
 * Why the changes can't be proposed; empty when they can.
 * @param {{ status: string, mode: string, path: string, added: number, removed: number }[]} files
 * @param {string[]} addedLines
 */
export function problemsWith(files, addedLines) {
  const problems = [];
  if (files.length === 0) return ['Nothing was changed.'];
  for (const { status, mode, path, added, removed } of files) {
    if (!FIXABLE.some((dir) => path.startsWith(dir)) || !path.endsWith('.ts')) problems.push(`${path} is outside what the agent may change.`);
    if (status !== 'A' && status !== 'M') problems.push(`${path} was deleted or renamed.`);
    if (mode !== '100644') problems.push(`${path} is not a plain file.`);
    if (Number.isNaN(added + removed)) problems.push(`${path} is not text.`);
  }
  if (!files.some((f) => isTest(f.path) && f.added > 0)) problems.push('No test was added.');
  if (!files.some((f) => !isTest(f.path))) problems.push('Only tests were changed.');
  if (files.length > MAX_FILES) problems.push(`${files.length} files were changed. The most is ${MAX_FILES}.`);
  const lines = files.reduce((sum, f) => sum + f.added + f.removed, 0);
  if (lines > MAX_LINES) problems.push(`${lines} lines were changed. The most is ${MAX_LINES}.`);
  // The test library is the one thing every test file imports.
  const outside = addedLines.filter((line) => /(?:from|import)\s*\(?\s*['"`](?:npm:|jsr:|https?:|node:|data:)/.test(line) && !line.includes("'jsr:@std/assert@1'"));
  if (outside.length > 0) problems.push('It imports something from outside the repository.');
  return problems;
}

export const isTest = (path) => path.endsWith('_test.ts');

/** Text the agent wrote, shown as it is: no mentions, links, pictures, HTML or closing of issues. */
export function plain(text, max = 1500) {
  return String(text ?? '')
    .slice(0, max)
    .replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'))
    .replace(/@(?=\w)/g, '@\u200b')
    .replace(/#(?=\d)/g, '#\u200b')
    .replace(/\]\(/g, ']\u200b(')
    .replace(/:\/\//g, ':\u200b//')
    .trim();
}

export function pullRequest(answer, report, changedOldTests) {
  const title = plain(answer.title, 70).replace(/\s+/g, ' ') || 'Fix a crash while importing a recipe';
  const body = [
    'An agent wrote this fix after an import broke in our own code (PIN-251, ADR 056). **Read it before you merge: nobody has checked it yet.**',
    `## What went wrong\n\n${plain(answer.problem)}`,
    `## The fix\n\n${plain(answer.fix)}`,
    answer.unsure?.trim() ? `## Not certain\n\n${plain(answer.unsure)}` : null,
    changedOldTests.length > 0
      ? `## Look closely\n\nIt also changed lines in tests we already had: ${changedOldTests.map((p) => `\`${p}\``).join(', ')}.`
      : null,
    `## Checked\n\n- The new test fails without the fix and passes with it.\n- All Edge Function tests and the type check pass.\n- The usual checks were started for this branch and show below.\n- Nothing changes on screen.`,
    '## When you merge\n\nIt goes live on the server for everyone within minutes. The phone apps need no update. Then press "Look again" on the case in Failed imports, so the cook gets their recipe.',
    `<details><summary>The report</summary>\n\n\`\`\`\n${[report.platform, report.kind + (report.message ? `: ${report.message}` : ''), ...report.frames].join('\n').replace(/`/g, "'")}\n\`\`\`\n</details>`,
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
  ];
  return { title, body: body.filter(Boolean).join('\n\n') };
}

/** What to tell the server, from how each job ended. */
export function outcomeOf({ answer, prUrl, note, checkResult }) {
  if (prUrl) return { outcome: 'proposed', pr_url: prUrl };
  if (answer === 'cannot') return { outcome: 'cannot', note };
  if (checkResult === 'failure') return { outcome: 'failed', note: "The agent's fix didn't pass the checks." };
  return { outcome: 'failed', note: 'The job on GitHub stopped before there was a fix.' };
}

// ── The steps ──────────────────────────────────────────────────────────────

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function output(values) {
  for (const [key, value] of Object.entries(values)) {
    // One line each: a value can't add outputs of its own.
    const line = `${key}=${String(value ?? '').replace(/[\r\n]+/g, ' ')}\n`;
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line);
    console.log(line.trim());
  }
}

/** GitHub signs a token that says which workflow this is. The server checks it (githubJob.ts). */
async function callServer(body) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: bearer } = process.env;
  const signed = await fetch(`${url}&audience=pinch-import-bugs`, { headers: { Authorization: `Bearer ${bearer}` } });
  if (!signed.ok) throw new Error(`GitHub gave no token: HTTP ${signed.status}`);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-github-token': (await signed.json()).value },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`The server answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

function stagedFiles() {
  const base = ['diff', '--cached', '--no-renames'];
  const counts = new Map(
    git(...base, '--numstat', '-z').split('\0').filter(Boolean).map((row) => {
      const [added, removed, path] = row.split('\t');
      return [path, { added: Number(added), removed: Number(removed) }];
    }),
  );
  const raw = git(...base, '--raw', '-z').split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [, mode, , , status] = raw[i].split(' ');
    files.push({ status, mode, path: raw[i + 1], ...(counts.get(raw[i + 1]) ?? { added: NaN, removed: NaN }) });
  }
  return files;
}

const steps = {
  async take() {
    if (process.env.HAS_MODEL_KEY !== 'true') {
      console.log('::notice::The bug-fixing agent is off: the secret BUG_FIX_OPENROUTER_KEY is not set (supabase/README.md).');
      return output({ id: '' });
    }
    const { bug } = await callServer({ action: 'take' });
    if (!bug) console.log('No bug to fix.');
    output({ id: bug?.id ?? '', report: bug ? JSON.stringify(bug.report) : '' });
  },
  prompt: (reportFile) => process.stdout.write(promptFor(readJson(reportFile))),
  schema: () => process.stdout.write(JSON.stringify(ANSWER_SCHEMA)),
  answer(resultFile, answerFile) {
    const result = readJson(resultFile);
    console.log(`Cost: $${result.total_cost_usd}, turns: ${result.num_turns}, ended: ${result.subtype}`);
    const answer = result.structured_output;
    if (result.is_error || !answer) throw new Error('The agent gave no answer.');
    writeFileSync(answerFile, JSON.stringify(answer));
    output({ outcome: answer.outcome, note: answer.outcome === 'cannot' ? answer.problem.slice(0, 500) : '' });
  },
  check() {
    const files = stagedFiles();
    const added = git('diff', '--cached', '--no-renames', '--unified=0').split('\n').filter((l) => l.startsWith('+'));
    const problems = problemsWith(files, added);
    for (const problem of problems) console.log(`::error::${problem}`);
    if (problems.length > 0) process.exit(1);
    // For the step that runs the new tests without the fix.
    writeFileSync('changed-tests.txt', `${files.map((f) => f.path).filter(isTest).join('\n')}\n`);
    writeFileSync('changed-code.txt', `${files.map((f) => f.path).filter((p) => !isTest(p)).join('\n')}\n`);
  },
  pr(answerFile, reportFile) {
    const old = stagedFiles().filter((f) => isTest(f.path) && f.status === 'M' && f.removed > 0).map((f) => f.path);
    const { title, body } = pullRequest(readJson(answerFile), readJson(reportFile), old);
    writeFileSync('title.txt', title);
    writeFileSync('body.md', body);
  },
  async close() {
    const { BUG_ID, ANSWER, PR_URL, NOTE, CHECK_RESULT } = process.env;
    const result = outcomeOf({ answer: ANSWER, prUrl: PR_URL, note: NOTE, checkResult: CHECK_RESULT });
    console.log(result, await callServer({ action: 'close', id: BUG_ID, ...result }));
  },
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [step, ...args] = process.argv.slice(2);
  if (!Object.hasOwn(steps, step ?? '')) throw new Error(`Unknown step: ${step}`);
  await steps[step](...args);
}
