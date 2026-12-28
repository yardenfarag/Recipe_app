import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { FetchError } from '../core/errors.ts';
import { type EmbedOptions, embedTexts } from './embeddings.ts';

const options: EmbedOptions = {
  model: {
    model: 'some/model',
    dimensions: 2,
    inputType: { query: 'query', document: 'document' },
    prefix: { query: 'find: ' },
  },
  kind: 'query',
  texts: ['soup', 'secret family cake'],
  timeoutMs: 1000,
  context: 'test',
};

/** Runs `fn` with OpenRouter answering `answer`; returns what was sent. */
async function withAnswer(answer: () => Response | Promise<Response>, fn: () => Promise<void>) {
  const realFetch = globalThis.fetch;
  const realKey = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const sent: Record<string, unknown>[] = [];
  globalThis.fetch = (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return Promise.resolve(answer());
  };
  try {
    await fn();
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', realKey);
  }
  return sent;
}

Deno.test('sends what the model wants for a search, and puts the vectors in the order of the texts', async () => {
  const sent = await withAnswer(
    () =>
      Response.json({
        data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }],
        usage: { total_tokens: 9, cost: 0.001 },
      }),
    async () => {
      assertEquals(await embedTexts(options), { vectors: [[1, 0], [0, 1]], tokens: 9, costUsd: 0.001 });
    },
  );
  assertEquals(sent, [{
    model: 'some/model',
    input: ['find: soup', 'find: secret family cake'],
    dimensions: 2,
    input_type: 'query',
    provider: { data_collection: 'deny' },
  }]);
});

Deno.test('nothing to embed makes no call', async () => {
  const sent = await withAnswer(() => Response.json({}), async () => {
    assertEquals((await embedTexts({ ...options, texts: [] })).vectors, []);
  });
  assertEquals(sent, []);
});

Deno.test('a missing vector, a wrong length, an error answer and no answer all throw, without the text', async () => {
  const answers = [
    () => Response.json({ data: [{ index: 0, embedding: [1, 0] }] }),
    () => Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }, { index: 1, embedding: [1, 0, 0] }] }),
    () => new Response('not json'),
    () => Response.json({ error: { message: 'secret family cake is too long' } }, { status: 400 }),
    () => Promise.reject(new TypeError('secret family cake')),
  ];
  for (const answer of answers) {
    await withAnswer(answer, async () => {
      const error = await assertRejects(() => embedTexts(options), FetchError);
      assertEquals(error.message.includes('cake'), false);
    });
  }
});
