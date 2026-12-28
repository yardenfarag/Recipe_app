import { handler, HttpError } from '../_shared/core/handler.ts';
import { isOurJob } from '../_shared/recovery/githubJob.ts';
import { answerBugRequest, parseBugRequest } from '../_shared/recovery/importBugs.ts';

/**
 * POST { action: 'take' } -> { status: 'ok', bug: { id, report, seen } | null }
 * POST { action: 'close', id, outcome: 'proposed' | 'cannot' | 'failed', pr_url?, note? } -> { status: 'ok', closed }
 *
 * For the GitHub job that fixes bugs in our code (.github/workflows/fix-import-bugs.yml, PIN-251, ADR 056). The job
 * proves who it is with a token GitHub signs, in x-github-token. Nothing here names a cook, a link or a post.
 */
handler(
  { name: 'import-bugs', auth: 'webhook', cors: false, body: 'json', maxBodyBytes: 4_000, input: (raw) => raw },
  async ({ req, input, admin }) => {
    if (!(await isOurJob(req.headers.get('x-github-token')))) throw new HttpError(401, 'auth_required', 'Not allowed.');
    return await answerBugRequest(admin, parseBugRequest(input));
  },
);
