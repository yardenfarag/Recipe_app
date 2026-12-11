// npx deno test -A --no-lock supabase/functions/_shared/llmClient_test.ts
//
// The last test calls OpenRouter's public model list to prove every default
// slug still exists (a retired slug fails the whole request). It runs only
// when OPENROUTER_API_KEY is set; CI without a key skips it.

import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';

import {
  defaultModelSlugs,
  describeInvalidJson,
  encodeRequestBody,
  generateLlmJson,
  inlineVideos,
  partsToOpenRouterContent,
  resolveTaskModel,
  TASK_MODELS,
  unwrapTopLevelArray,
} from './llmClient.ts';

const OBJECT_SCHEMA = { type: 'object', properties: { title: { type: 'string' } } };

function withEnv(vars: Record<string, string | null>, fn: () => void | Promise<void>) {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(vars)) {
    previous.set(key, Deno.env.get(key));
    if (value === null) Deno.env.delete(key);
    else Deno.env.set(key, value);
  }
  const restore = () => {
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  };
  try {
    const out = fn();
    if (out instanceof Promise) return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

function stubFetch(handler: (body: Record<string, unknown>) => Response): { calls: Record<string, unknown>[]; restore: () => void } {
  const original = globalThis.fetch;
  const calls: Record<string, unknown>[] = [];
  globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => {
    const raw = init?.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : String(init?.body ?? '{}');
    const body = JSON.parse(raw) as Record<string, unknown>;
    calls.push(body);
    return Promise.resolve(handler(body));
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = original) };
}

function completion(content: string, extra: Record<string, unknown> = {}): Response {
  return Response.json({
    model: 'openai/gpt-6-luna',
    provider: 'OpenAI',
    choices: [{ message: { content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, cost: 0.00005 },
    ...extra,
  });
}

Deno.test('every kind has a primary model and live-looking fallbacks', () => {
  for (const [kind, config] of Object.entries(TASK_MODELS)) {
    assert(config.model.includes('/'), `${kind} primary should be an OpenRouter slug`);
    assert(!config.fallbacks.includes(config.model), `${kind} fallback repeats the primary`);
    for (const slug of config.fallbacks) assert(slug.includes('/'), `${kind} fallback ${slug}`);
  }
  assert(defaultModelSlugs().length >= 7);
});

Deno.test('photo tasks use Sonnet with low reasoning; text tasks use Luna with none', () => {
  assertEquals(resolveTaskModel('photo'), { model: 'anthropic/claude-sonnet-5.5', fallbacks: ['openai/gpt-6.1-sol'], reasoning: 'low' });
  assertEquals(resolveTaskModel('text'), { model: 'openai/gpt-6-luna', fallbacks: ['anthropic/claude-haiku-5.5'], reasoning: 'none' });
  assertEquals(resolveTaskModel('translate'), { model: 'openai/gpt-6.2-sol', fallbacks: ['openai/gpt-6-luna'], reasoning: 'low' });
  assertEquals(resolveTaskModel('content_gate'), { model: 'mistralai/mistral-small-2603', fallbacks: ['thinkingmachines/inkling-2-mini'], reasoning: 'none' });
  assertEquals(resolveTaskModel('video'), {
    model: 'meta/muse-ember',
    fallbacks: ['google/gemini-3.5-flash', 'qwen/qwen3.8-omni-flash'],
    reasoning: 'low',
    urlVideoModel: 'google/gemini-3.5-flash',
  });
  assertEquals(resolveTaskModel('invent_video').model, 'google/gemini-3.5-flash');
});

const VIDEO_CALL = {
  kind: 'video',
  systemPrompt: 'sys',
  responseSchema: OBJECT_SCHEMA,
  timeoutMs: 5_000,
  maxOutputTokens: 100,
  context: 'test',
};

Deno.test('an inline video clip goes to Muse Ember with Gemini as the first fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Pasta"}'));
    try {
      await generateLlmJson({ ...VIDEO_CALL, parts: [{ imageBase64: 'AAAA', mimeType: 'video/mp4' }, { text: 'go' }] });
      assertEquals(stub.calls[0].model, 'meta/muse-ember');
      assertEquals(stub.calls[0].models, ['google/gemini-3.5-flash', 'qwen/qwen3.8-omni-flash']);
    } finally {
      stub.restore();
    }
  }));

Deno.test('a YouTube URL video goes to Gemini alone, the only model that can open it', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Pasta"}'));
    try {
      await generateLlmJson({
        ...VIDEO_CALL,
        parts: [{ fileData: { fileUri: 'https://www.youtube.com/watch?v=abc' } }, { text: 'go' }],
      });
      assertEquals(stub.calls[0].model, 'google/gemini-3.5-flash');
      assertEquals(stub.calls[0].models, undefined);
    } finally {
      stub.restore();
    }
  }));

Deno.test('env overrides per kind: model, fallbacks, reasoning', () =>
  withEnv(
    {
      OPENROUTER_MODEL_TRANSLATE: 'openai/gpt-6-luna',
      OPENROUTER_FALLBACKS_TRANSLATE: 'qwen/qwen3.8-flash, openai/gpt-6-luna',
      OPENROUTER_REASONING_TRANSLATE: 'none',
    },
    () => {
      const config = resolveTaskModel('translate');
      assertEquals(config.model, 'openai/gpt-6-luna');
      // The primary is removed from the fallback list.
      assertEquals(config.fallbacks, ['qwen/qwen3.8-flash']);
      assertEquals(config.reasoning, 'none');
    },
  ));

Deno.test('OPENROUTER_REASONING_<KIND> accepts high and ignores unknown values', () => {
  withEnv({ OPENROUTER_REASONING_TEXT: 'high' }, () => {
    assertEquals(resolveTaskModel('text').reasoning, 'high');
  });
  withEnv({ OPENROUTER_REASONING_TEXT: 'max' }, () => {
    assertEquals(resolveTaskModel('text').reasoning, TASK_MODELS.text.reasoning);
  });
});

Deno.test('invent from a photo runs Sonnet at high, with a fallback that fits the time limit at high', () => {
  assertEquals(resolveTaskModel('invent_photo'), {
    model: 'anthropic/claude-sonnet-5.5',
    fallbacks: ['anthropic/claude-haiku-5.5'],
    reasoning: 'high',
  });
});

Deno.test('OPENROUTER_FALLBACKS_<KIND>=none disables fallbacks', () =>
  withEnv({ OPENROUTER_FALLBACKS_TEXT: 'none' }, () => {
    assertEquals(resolveTaskModel('text').fallbacks, []);
  }));

Deno.test('unknown kinds fall back through the legacy tier', () => {
  assertEquals(resolveTaskModel('mystery', 'fast').model, TASK_MODELS.text.model);
  assertEquals(resolveTaskModel('mystery', 'standard').model, TASK_MODELS.photo.model);
});

Deno.test('a top-level array is unwrapped only when the schema wants an object', () => {
  assertEquals(unwrapTopLevelArray([{ title: 'Cake' }], OBJECT_SCHEMA), { title: 'Cake' });
  assertEquals(unwrapTopLevelArray({ title: 'Cake' }, OBJECT_SCHEMA), { title: 'Cake' });
  assertEquals(unwrapTopLevelArray([1, 2], { type: 'array' }), [1, 2]);
});

Deno.test('video parts become video_url: YouTube by URL, clips as data URLs', () => {
  const content = partsToOpenRouterContent([
    { fileData: { fileUri: 'https://www.youtube.com/watch?v=abc' } },
    { imageBase64: 'AAAA', mimeType: 'video/mp4' },
    { imageBase64: 'BBBB', mimeType: 'image/png' },
    { text: 'hi' },
  ]) as Array<Record<string, unknown>>;
  assertEquals(content[0], { type: 'video_url', video_url: { url: 'https://www.youtube.com/watch?v=abc' } });
  assertEquals(content[1], { type: 'video_url', video_url: { url: 'data:video/mp4;base64,AAAA' } });
  assertEquals(content[2], { type: 'image_url', image_url: { url: 'data:image/png;base64,BBBB' } });
});

/** The data URL encodeRequestBody wrote for the first video part of a body. */
function videoUrlOf(body: string | Uint8Array): string {
  const json = JSON.parse(typeof body === 'string' ? body : new TextDecoder().decode(body));
  const content = json.messages[0].content as Array<Record<string, { url: string }>>;
  return content.find((part) => part.type === ('video_url' as unknown))!.video_url.url;
}

Deno.test('a raw clip is written into the body as the same data URL its base64 would make', () => {
  // Every remainder of 3 (0, 1 and 2 padding characters), and bytes over 127.
  for (const length of [0, 1, 2, 3, 4, 5, 6, 255, 1000]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) % 256);
    const parts = [{ text: 'before' }, { videoBytes: bytes, mimeType: 'video/mp4' }, { text: 'after' }];
    const body = encodeRequestBody({ messages: [{ role: 'user', content: partsToOpenRouterContent(parts) }] }, inlineVideos(parts));
    assert(body instanceof Uint8Array);
    assertEquals(videoUrlOf(body), `data:video/mp4;base64,${btoa(String.fromCharCode(...bytes))}`);
  }
});

Deno.test('a body without raw clips stays plain JSON text', () => {
  const parts = [{ imageBase64: 'AAAA', mimeType: 'video/mp4' }, { text: 'hi' }];
  const body = encodeRequestBody({ messages: [{ role: 'user', content: partsToOpenRouterContent(parts) }] }, inlineVideos(parts));
  assertEquals(typeof body, 'string');
  assertEquals(videoUrlOf(body), 'data:video/mp4;base64,AAAA');
});

Deno.test('text that looks like a placeholder is sent as written', () => {
  const parts = [{ videoBytes: new Uint8Array([1, 2, 3]), mimeType: 'video/mp4' }, { text: '__pinch_inline_video_0__' }];
  const body = encodeRequestBody({ messages: [{ role: 'user', content: partsToOpenRouterContent(parts) }] }, inlineVideos(parts));
  const json = JSON.parse(new TextDecoder().decode(body as Uint8Array));
  assertEquals(json.messages[0].content[0].video_url.url, 'data:video/mp4;base64,AQID');
  assertEquals(json.messages[0].content[1].text, '__pinch_inline_video_0__');
});

Deno.test('a raw clip reaches OpenRouter as a video_url data URL', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Cake"}'));
    try {
      await generateLlmJson<{ title: string }>({
        kind: 'video',
        systemPrompt: 'sys',
        parts: [{ videoBytes: new Uint8Array([104, 105]), mimeType: 'video/mp4' }, { text: 'go' }],
        responseSchema: OBJECT_SCHEMA,
        timeoutMs: 5_000,
        maxOutputTokens: 100,
        context: 'test',
      });
      const user = (stub.calls[0].messages as Array<{ content: Array<Record<string, unknown>> }>)[1];
      assertEquals(user.content[0], { type: 'video_url', video_url: { url: 'data:video/mp4;base64,aGk=' } });
    } finally {
      stub.restore();
    }
  }));

Deno.test('request body carries the task model, fallbacks, reasoning and provider rules', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Cake"}'));
    try {
      const result = await generateLlmJson<{ title: string }>({
        kind: 'photo',
        systemPrompt: 'sys',
        parts: [{ imageBase64: 'AAAA', mimeType: 'image/jpeg' }, { text: 'go' }],
        responseSchema: OBJECT_SCHEMA,
        timeoutMs: 5_000,
        maxOutputTokens: 100,
        context: 'test',
      });
      const body = stub.calls[0];
      assertEquals(body.model, 'anthropic/claude-sonnet-5.5');
      assertEquals(body.models, ['openai/gpt-6.1-sol']);
      assertEquals(body.reasoning, { effort: 'low' });
      assertEquals(body.provider, {
        allow_fallbacks: true,
        data_collection: 'deny',
        require_parameters: true,
        ignore: ['azure'],
      });
      assertEquals(result.data, { title: 'Cake' });
      assertEquals(result.costUsd, 0.00005);
      assertEquals(result.usage.costUsd, 0.00005);
      assertEquals(result.model, 'openai/gpt-6-luna');
    } finally {
      stub.restore();
    }
  }));

Deno.test('translate (no anthropic model) sends no provider ignore list', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Soup"}'));
    try {
      await generateLlmJson({
        kind: 'translate',
        systemPrompt: 'sys',
        parts: [{ text: 'go' }],
        responseSchema: OBJECT_SCHEMA,
        timeoutMs: 5_000,
        maxOutputTokens: 100,
        context: 'test',
      });
      const provider = stub.calls[0].provider as Record<string, unknown>;
      assertEquals(provider.ignore, undefined);
      assertEquals(stub.calls[0].model, 'openai/gpt-6.2-sol');
    } finally {
      stub.restore();
    }
  }));

Deno.test('text tasks keep the Haiku fallback off Azure', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('{"title":"Soup"}'));
    try {
      await generateLlmJson({
        kind: 'text',
        systemPrompt: 'sys',
        parts: [{ text: 'go' }],
        responseSchema: OBJECT_SCHEMA,
        timeoutMs: 5_000,
        maxOutputTokens: 100,
        context: 'test',
      });
      assertEquals(stub.calls[0].model, 'openai/gpt-6-luna');
      assertEquals(stub.calls[0].models, ['anthropic/claude-haiku-5.5']);
      assertEquals((stub.calls[0].provider as Record<string, unknown>).ignore, ['azure']);
    } finally {
      stub.restore();
    }
  }));

Deno.test('an array-wrapped answer (Qwen) is accepted', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion('[{"title":"Wrapped"}]'));
    try {
      const result = await generateLlmJson<{ title: string }>({
        kind: 'video',
        systemPrompt: 'sys',
        parts: [{ imageBase64: 'AAAA', mimeType: 'video/mp4' }],
        responseSchema: OBJECT_SCHEMA,
        timeoutMs: 5_000,
        maxOutputTokens: 100,
        context: 'test',
      });
      assertEquals(result.data, { title: 'Wrapped' });
    } finally {
      stub.restore();
    }
  }));

Deno.test('a refusal with empty content throws a clear error', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() =>
      Response.json({
        model: 'anthropic/claude-sonnet-5.5',
        choices: [{ message: { content: '' }, finish_reason: 'stop', native_finish_reason: 'refusal' }],
        usage: { prompt_tokens: 10, completion_tokens: 0 },
      }),
    );
    try {
      await assertRejects(
        () =>
          generateLlmJson({
            kind: 'invent_text',
            systemPrompt: 'sys',
            parts: [{ text: 'go' }],
            responseSchema: OBJECT_SCHEMA,
            timeoutMs: 5_000,
            maxOutputTokens: 100,
            context: 'test',
          }),
        Error,
        'OpenRouter returned no content',
      );
    } finally {
      stub.restore();
    }
  }));

const TEXT_CALL = {
  kind: 'text',
  systemPrompt: 'sys',
  parts: [{ text: 'go' }],
  responseSchema: OBJECT_SCHEMA,
  timeoutMs: 50_000,
  maxOutputTokens: 100,
  context: 'test',
};

const BROKEN = '{"title":"Falafel","ingredients":[{"name":"C"}';

function outOfTokens(model: string): Response {
  return Response.json({
    model,
    provider: 'Relace',
    choices: [{ message: { content: null }, finish_reason: 'length' }],
    usage: { prompt_tokens: 1118, completion_tokens: 256 },
  });
}

const GATE_CALL = {
  kind: 'content_gate',
  systemPrompt: 'sys',
  parts: [{ text: 'Title: Dakos' }],
  responseSchema: OBJECT_SCHEMA,
  timeoutMs: 20_000,
  maxOutputTokens: 256,
  context: 'test',
};

Deno.test('no content from the primary is retried once on the fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const primary = TASK_MODELS.content_gate.model;
    const fallback = TASK_MODELS.content_gate.fallbacks[0];
    const stub = stubFetch((body) =>
      body.model === primary ? outOfTokens(primary) : completion('{"title":"Dakos"}', { model: fallback }),
    );
    try {
      const result = await generateLlmJson<{ title: string }>(GATE_CALL);
      assertEquals(stub.calls.length, 2);
      assertEquals(stub.calls[1].model, fallback);
      assertEquals(result.data, { title: 'Dakos' });
      assertEquals(result.model, fallback);
    } finally {
      stub.restore();
    }
  }));

Deno.test('no content from every model still fails with the no-content error', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch((body) => outOfTokens(String(body.model)));
    try {
      await assertRejects(() => generateLlmJson(GATE_CALL), Error, 'OpenRouter returned no content');
      // One retry, as for invalid JSON; later fallbacks ride along in models[] on that call.
      assertEquals(stub.calls.length, 2);
    } finally {
      stub.restore();
    }
  }));

Deno.test('invalid JSON from the primary is retried once on the fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch((body) =>
      body.model === 'openai/gpt-6-luna'
        ? completion(BROKEN)
        : completion('{"title":"Falafel"}', { model: 'anthropic/claude-haiku-5.5' }),
    );
    try {
      const result = await generateLlmJson<{ title: string }>(TEXT_CALL);
      assertEquals(stub.calls.length, 2);
      assertEquals(stub.calls[0].models, ['anthropic/claude-haiku-5.5']);
      assertEquals(stub.calls[1].model, 'anthropic/claude-haiku-5.5');
      assertEquals(stub.calls[1].models, undefined);
      assertEquals(result.data, { title: 'Falafel' });
      assertEquals(result.model, 'anthropic/claude-haiku-5.5');
    } finally {
      stub.restore();
    }
  }));

Deno.test('invalid JSON from both models fails with the same error as before', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch((body) => completion(BROKEN, { model: body.model }));
    try {
      await assertRejects(() => generateLlmJson(TEXT_CALL), Error, 'OpenRouter returned invalid JSON');
      assertEquals(stub.calls.length, 2);
    } finally {
      stub.restore();
    }
  }));

Deno.test('no retry when OpenRouter already answered from the last fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion(BROKEN, { model: 'anthropic/claude-haiku-5.5' }));
    try {
      await assertRejects(() => generateLlmJson(TEXT_CALL), Error, 'OpenRouter returned invalid JSON');
      assertEquals(stub.calls.length, 1);
    } finally {
      stub.restore();
    }
  }));

Deno.test('no retry when the task has no fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test', OPENROUTER_FALLBACKS_TEXT: 'none' }, async () => {
    const stub = stubFetch(() => completion(BROKEN));
    try {
      await assertRejects(() => generateLlmJson(TEXT_CALL), Error, 'OpenRouter returned invalid JSON');
      assertEquals(stub.calls.length, 1);
    } finally {
      stub.restore();
    }
  }));

Deno.test('no retry when too little of the timeout is left', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => completion(BROKEN));
    try {
      await assertRejects(
        () => generateLlmJson({ ...TEXT_CALL, timeoutMs: 1_000 }),
        Error,
        'OpenRouter returned invalid JSON',
      );
      assertEquals(stub.calls.length, 1);
    } finally {
      stub.restore();
    }
  }));

Deno.test('the invalid-JSON log shows the end of the answer and where it broke', () => {
  const text = '{"title":"Cake","steps":["mix" "bake"]}';
  let err: unknown;
  try {
    JSON.parse(text);
  } catch (e) {
    err = e;
  }
  const info = describeInvalidJson(text, err);
  assertEquals(info.length, text.length);
  assertEquals(info.tail, text);
  assert(typeof info.parseError === 'string' && info.parseError.length > 0);
  assert(typeof info.position === 'number', `no position in: ${info.parseError}`);
  assert(String(info.around).includes('"mix" "bake"'));
});

Deno.test('without an OpenRouter key the call fails fast', () =>
  withEnv({ OPENROUTER_API_KEY: null, OPEN_ROUTER_API_KEY: null }, async () => {
    await assertRejects(
      () =>
        generateLlmJson({
          kind: 'text',
          systemPrompt: 'sys',
          parts: [{ text: 'go' }],
          responseSchema: OBJECT_SCHEMA,
          timeoutMs: 5_000,
          maxOutputTokens: 100,
          context: 'test',
        }),
      Error,
      'OPENROUTER_API_KEY is not configured',
    );
  }));

Deno.test({
  name: 'live: every default slug exists on OpenRouter',
  ignore: !Deno.env.get('OPENROUTER_API_KEY'),
  async fn() {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}` },
    });
    assert(res.ok, `models endpoint ${res.status}`);
    const { data } = (await res.json()) as { data: { id: string }[] };
    const live = new Set(data.map((m) => m.id));
    const missing = defaultModelSlugs().filter((slug) => !live.has(slug));
    assertEquals(missing, [], `retired or unknown slugs: ${missing.join(', ')}`);
  },
});

Deno.test('remix plans on Luna and writes takes on GPT-6.2 Sol, with Sonnet as the fallback (PIN-204)', () => {
  assertEquals(resolveTaskModel('remix_plan'), {
    model: 'openai/gpt-6-luna',
    fallbacks: ['anthropic/claude-haiku-5.5'],
    reasoning: 'none',
  });
  assertEquals(resolveTaskModel('remix_take'), {
    model: 'openai/gpt-6.2-sol',
    fallbacks: ['anthropic/claude-sonnet-5.5'],
    reasoning: 'low',
  });
});

/** Headers arrive at once; the body sends half an answer and then nothing, until the request is aborted. */
function stallingBody(): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"choices":[{"message":'));
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/json' } });
}

Deno.test('the timeout covers a body that stalls after the headers (PIN-204)', () =>
  withEnv({ OPENROUTER_API_KEY: 'test', OPENROUTER_FALLBACKS_TEXT: 'none' }, async () => {
    const stub = stubFetch(() => stallingBody());
    const started = Date.now();
    try {
      const err = await assertRejects(
        () => generateLlmJson({ ...TEXT_CALL, timeoutMs: 200 }),
        Error,
        'OpenRouter request failed',
      );
      assert((err as Error).message.includes('timedOut=true'), (err as Error).message);
      assert(Date.now() - started < 3_000, 'gave up long after the timeout');
    } finally {
      stub.restore();
    }
  }));

Deno.test('with attemptTimeoutMs, a stalled first model hands the call to the fallback with the time left', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch((body) =>
      body.model === 'openai/gpt-6-luna'
        ? stallingBody()
        : completion('{"title":"Falafel"}', { model: 'anthropic/claude-haiku-5.5' }),
    );
    const started = Date.now();
    try {
      const result = await generateLlmJson<{ title: string }>({ ...TEXT_CALL, timeoutMs: 6_000, attemptTimeoutMs: 200 });
      assertEquals(stub.calls.map((c) => c.model), ['openai/gpt-6-luna', 'anthropic/claude-haiku-5.5']);
      assertEquals(stub.calls[1].models, undefined);
      assertEquals(result.data, { title: 'Falafel' });
      assertEquals(result.model, 'anthropic/claude-haiku-5.5');
      assert(Date.now() - started < 3_000, 'waited past the first attempt');
    } finally {
      stub.restore();
    }
  }));

Deno.test('with attemptTimeoutMs, no retry when too little of the timeout is left', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => stallingBody());
    try {
      await assertRejects(
        () => generateLlmJson({ ...TEXT_CALL, timeoutMs: 1_000, attemptTimeoutMs: 200 }),
        Error,
        'timedOut=true',
      );
      assertEquals(stub.calls.length, 1);
    } finally {
      stub.restore();
    }
  }));

Deno.test('a call the caller gives up stops at once and is not retried on the fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => stallingBody());
    const caller = new AbortController();
    const started = Date.now();
    try {
      const call = generateLlmJson({ ...TEXT_CALL, timeoutMs: 6_000, attemptTimeoutMs: 3_000, signal: caller.signal });
      setTimeout(() => caller.abort(), 50);
      // Not a timeout: the ladder must not read it as a slow model.
      await assertRejects(() => call, Error, 'timedOut=false');
      assertEquals(stub.calls.length, 1);
      assert(Date.now() - started < 2_000, 'waited for the timeout');
    } finally {
      stub.restore();
    }
  }));

Deno.test('a call given up before it starts is never sent on to the fallback', () =>
  withEnv({ OPENROUTER_API_KEY: 'test' }, async () => {
    const stub = stubFetch(() => stallingBody());
    const caller = new AbortController();
    caller.abort();
    try {
      await assertRejects(
        () => generateLlmJson({ ...TEXT_CALL, timeoutMs: 6_000, attemptTimeoutMs: 3_000, signal: caller.signal }),
        Error,
        'abandoned=true',
      );
      assert(stub.calls.length <= 1);
    } finally {
      stub.restore();
    }
  }));

Deno.test('durationMs covers the whole call, not only the response headers', () =>
  withEnv({ OPENROUTER_API_KEY: 'test', OPENROUTER_FALLBACKS_TEXT: 'none' }, async () => {
    // The headers arrive at once; the body takes 150 ms more, like a model still writing.
    const stub = stubFetch(() => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          setTimeout(() => {
            controller.enqueue(new TextEncoder().encode(JSON.stringify({
              model: 'openai/gpt-6-luna',
              choices: [{ message: { content: '{"title":"Falafel"}' }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
            })));
            controller.close();
          }, 150);
        },
      });
      return new Response(stream, { headers: { 'content-type': 'application/json' } });
    });
    try {
      const result = await generateLlmJson<{ title: string }>({ ...TEXT_CALL, timeoutMs: 5_000 });
      assertEquals(result.data, { title: 'Falafel' });
      assert(result.durationMs >= 140, `durationMs stopped early: ${result.durationMs}`);
    } finally {
      stub.restore();
    }
  }));

Deno.test('a stalled error body is cut off by the timeout too', () =>
  withEnv({ OPENROUTER_API_KEY: 'test', OPENROUTER_FALLBACKS_TEXT: 'none' }, async () => {
    const stub = stubFetch(() => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('upstream'));
        },
      });
      return new Response(stream, { status: 502 });
    });
    try {
      await assertRejects(() => generateLlmJson({ ...TEXT_CALL, timeoutMs: 200 }), Error, 'OpenRouter request failed');
    } finally {
      stub.restore();
    }
  }));
