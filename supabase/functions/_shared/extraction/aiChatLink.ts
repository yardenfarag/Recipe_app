/**
 * Links to a conversation with an AI assistant (ChatGPT, Claude, Gemini…). These sites send a program a page without
 * the conversation in it, so the food check read ChatGPT's "Here's a chat someone thought you'd want to see" and told
 * the cook their recipe isn't food (16 Dec 2026). They get an answer of their own instead, before anything is read.
 */

/** Whole sites: nothing on them is a recipe page. */
const AI_CHAT_HOSTS = [
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'gemini.google.com',
  'copilot.microsoft.com',
  'grok.com',
  'chat.deepseek.com',
];

export function isAiChatLink(url: string): boolean {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    // Gemini's short share link; the rest of g.co is other Google products.
    if (host === 'g.co') return u.pathname.startsWith('/gemini/');
    return AI_CHAT_HOSTS.includes(host);
  } catch {
    return false;
  }
}

/** The answer to a link to an AI chat, else null. */
export function aiChatLinkBody(url: string): Record<string, unknown> | null {
  if (!isAiChatLink(url)) return null;
  return {
    status: 'failed',
    platform: 'web',
    code: 'ai_chat_link',
    message: "We can't open shared AI chats. Take a screenshot of the recipe and add it as a photo instead.",
    tokens_charged: 0,
  };
}
