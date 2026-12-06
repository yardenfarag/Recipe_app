import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./supabase/client', () => ({ supabase: {} }));

import { clearRemixJob, getRemixJob, remixJobKey, resetRemixJobsForTests, startRemixJob, subscribeRemixJobs } from './remixJobs';
import type { RemixTake, TransformRecipeResult } from './supabase/transformRecipe';

const recipe = { ingredients: [], instructions: [], servings: 2, summary: 'Tofu instead of chicken.' };

function deferred() {
  let resolve!: (value: TransformRecipeResult) => void;
  const promise = new Promise<TransformRecipeResult>((r) => (resolve = r));
  return { promise, resolve };
}

describe('remixJobs', () => {
  beforeEach(() => resetRemixJobsForTests());

  it('keeps the result after the caller stops listening', async () => {
    const call = deferred();
    const listener = vi.fn();
    const unsubscribe = subscribeRemixJobs(listener);
    const done = startRemixJob('r1', { variant: 'vegan' }, () => call.promise);
    expect(getRemixJob('r1')?.status).toBe('running');
    unsubscribe();
    call.resolve({ status: 'ok', takes: [{ id: 't1', name: 'Crispy tofu', summary: 's', key_swaps: [], recipe }] });
    await done;
    const job = getRemixJob('r1');
    expect(job?.status).toBe('done');
    expect(job?.status === 'done' && job.takes[0].name).toBe('Crispy tofu');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('sends one request when started twice', async () => {
    const call = deferred();
    const run = vi.fn(() => call.promise);
    const first = startRemixJob('r1', { variant: 'vegan' }, run);
    const second = startRemixJob('r1', { variant: 'vegan' }, run);
    expect(run).toHaveBeenCalledTimes(1);
    call.resolve({ status: 'ok', recipe });
    expect(await first).toBe(await second);
  });

  it('turns an old one-recipe answer into a single take', async () => {
    const job = await startRemixJob('r1', { variant: 'vegan' }, async () => ({ status: 'ok', recipe }));
    expect(job.status === 'done' && job.takes).toEqual([{ id: 't1', name: '', summary: recipe.summary, key_swaps: [], recipe }]);
  });

  it('fails an ok answer with nothing in it, and a thrown call', async () => {
    expect((await startRemixJob('a', { variant: 'vegan' }, async () => ({ status: 'ok' }))).status).toBe('failed');
    expect((await startRemixJob('b', { variant: 'vegan' }, () => Promise.reject(new Error('x')))).status).toBe('failed');
  });

  it('drops a late answer after the job was cleared', async () => {
    const call = deferred();
    const done = startRemixJob('r1', { variant: 'vegan' }, () => call.promise);
    clearRemixJob('r1');
    call.resolve({ status: 'ok', recipe });
    await done;
    expect(getRemixJob('r1')).toBeUndefined();
  });

  it('keys a recipe by id, then link, then title', () => {
    expect(remixJobKey({ id: 'abc', original_url: 'u', title: 't' })).toBe('abc');
    expect(remixJobKey({ id: null, original_url: 'u', title: 't' })).toBe('u');
    expect(remixJobKey({ title: 't' })).toBe('title:t');
  });
  it('puts the takes so far on the running job, and keeps when the first came (PIN-206)', async () => {
    const call = deferred();
    let times = 1000;
    let push: (takes: RemixTake[]) => void = () => undefined;
    const done = startRemixJob(
      'r1',
      { variant: 'vegan' },
      (onTakes) => {
        push = onTakes;
        return call.promise;
      },
      () => times,
    );
    const t1 = { id: 't1', name: 'Crispy tofu', summary: 's', key_swaps: [], recipe };
    const t2 = { ...t1, id: 't2', name: 'Seitan' };
    times = 13_000;
    push([t1]);
    const running = getRemixJob('r1');
    expect(running?.status === 'running' && running.takes.map((t) => t.id)).toEqual(['t1']);
    times = 20_000;
    push([t1, t2]);
    const later = getRemixJob('r1');
    expect(later?.status === 'running' && later.firstTakeAt).toBe(13_000);
    call.resolve({ status: 'ok', takes: [t1, t2] });
    const job = await done;
    expect(job.status === 'done' && job.firstTakeAt).toBe(13_000);
  });

  it('drops takes for a job that was cleared or replaced', async () => {
    const call = deferred();
    let push: (takes: RemixTake[]) => void = () => undefined;
    void startRemixJob('r1', { variant: 'vegan' }, (onTakes) => {
      push = onTakes;
      return call.promise;
    });
    clearRemixJob('r1');
    push([{ id: 't1', name: 'x', summary: 's', key_swaps: [], recipe }]);
    expect(getRemixJob('r1')).toBeUndefined();
    call.resolve({ status: 'ok', recipe });
  });
});
