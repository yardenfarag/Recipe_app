/**
 * Checks that a call comes from our own bug-fixing job on GitHub (ADR 056). GitHub signs a short-lived token that says
 * which repository, branch and workflow file is running, so there is no secret to keep, lose or leak.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'npm:jose@6.1.0';

const ISSUER = 'https://token.actions.githubusercontent.com';
export const JOB_AUDIENCE = 'pinch-import-bugs';
const REPOSITORY = 'yardenfarag/Recipe_app';
/** The workflow as it is on master: one changed on a branch can't take bugs or answer for them. */
const WORKFLOW = `${REPOSITORY}/.github/workflows/fix-import-bugs.yml@refs/heads/master`;

const githubKeys = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));

export async function isOurJob(token: string | null, keys: JWTVerifyGetKey = githubKeys): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, keys, { issuer: ISSUER, audience: JOB_AUDIENCE, algorithms: ['RS256'] });
    return payload.repository === REPOSITORY && payload.workflow_ref === WORKFLOW;
  } catch (err) {
    console.error('[import-bugs] token refused', err instanceof Error ? err.message : err);
    return false;
  }
}
