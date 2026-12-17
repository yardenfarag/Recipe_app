// npx deno test -A --no-lock supabase/functions/_shared/extraction/aiChatLink_test.ts
import { assertEquals } from 'jsr:@std/assert@1';

import { aiChatLinkBody, isAiChatLink } from './aiChatLink.ts';

Deno.test('links to AI chats are recognised, and recipe pages are not', () => {
  for (const url of [
    'https://chatgpt.com/share/6741-aaaa?ogimg=plain',
    'https://www.chatgpt.com/c/6741',
    'https://chat.openai.com/share/6741',
    'https://claude.ai/share/6741',
    'https://gemini.google.com/share/6741',
    'https://g.co/gemini/share/6741',
  ]) assertEquals(isAiChatLink(url), true, url);
  for (const url of [
    'https://g.co/kgs/abc',
    'https://notchatgpt.com/share/1',
    'https://example.com/chatgpt.com/share/1',
    'https://www.seriouseats.com/claude-ai-cake',
    'not a link',
  ]) assertEquals(isAiChatLink(url), false, url);
});

Deno.test('a chat link gets its own code and costs nothing; other links get no answer here', () => {
  const body = aiChatLinkBody('https://chatgpt.com/share/6741-aaaa');
  assertEquals([body?.status, body?.code, body?.tokens_charged], ['failed', 'ai_chat_link', 0]);
  assertEquals(aiChatLinkBody('https://example.com/soup'), null);
});
