import { assertEquals, assertThrows } from 'jsr:@std/assert@1';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'npm:jose@6.1.0';

import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { isOurJob, JOB_AUDIENCE } from './githubJob.ts';
import { answerBugRequest, parseBugRequest } from './importBugs.ts';

const ID = '25200000-0000-4000-8000-0000000000b1';

Deno.test('only our workflow on master gets in', async () => {
  const ours = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(ours.publicKey), alg: 'RS256' }] });
  const claims = {
    repository: 'yardenfarag/Recipe_app',
    workflow_ref: 'yardenfarag/Recipe_app/.github/workflows/fix-import-bugs.yml@refs/heads/master',
  };
  const token = (over: Record<string, string> = {}, audience = JOB_AUDIENCE, key = ours.privateKey, expires = '5m') =>
    new SignJWT({ ...claims, ...over })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('https://token.actions.githubusercontent.com')
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(key);

  assertEquals(await isOurJob(await token(), keys), true);
  assertEquals(await isOurJob(null, keys), false);
  assertEquals(await isOurJob('x', keys), false);
  assertEquals(await isOurJob(await token({ repository: 'someone/Recipe_app' }), keys), false);
  assertEquals(await isOurJob(await token({ workflow_ref: claims.workflow_ref.replace('master', 'other') }), keys), false);
  assertEquals(await isOurJob(await token({ workflow_ref: claims.workflow_ref.replace('fix-import-bugs', 'quality') }), keys), false);
  assertEquals(await isOurJob(await token({}, 'another-service'), keys), false);
  assertEquals(await isOurJob(await token({}, JOB_AUDIENCE, other.privateKey), keys), false);
  assertEquals(await isOurJob(await token({}, JOB_AUDIENCE, ours.privateKey, '-1m'), keys), false);
});

Deno.test('a request is a take, or a whole answer', () => {
  assertEquals(parseBugRequest({ action: 'take' }), { action: 'take' });
  assertEquals(
    parseBugRequest({ action: 'close', id: ID, outcome: 'cannot', note: 'x'.repeat(900) }),
    { action: 'close', id: ID, outcome: 'cannot', prUrl: null, note: 'x'.repeat(500) },
  );
  for (
    const bad of [null, {}, { action: 'close', id: ID }, { action: 'close', id: 'x', outcome: 'cannot' }, {
      action: 'close',
      id: ID,
      outcome: 'proposed',
    }]
  ) assertThrows(() => parseBugRequest(bad), HttpError);
});

Deno.test('it hands out one bug, or none', async () => {
  const answers: unknown[] = [[{ id: ID, report: {}, seen: 2 }], []];
  const admin = { rpc: () => Promise.resolve({ data: answers.shift(), error: null }) } as unknown as Db;
  assertEquals(await answerBugRequest(admin, { action: 'take' }), { status: 'ok', bug: { id: ID, report: {}, seen: 2 } });
  assertEquals(await answerBugRequest(admin, { action: 'take' }), { status: 'ok', bug: null });
});
