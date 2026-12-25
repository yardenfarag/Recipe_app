import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

import { fillSupabaseConfig } from './site-pages.mjs';

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../landing/track.js'), 'utf8');
const script = fillSupabaseConfig(source, 'https://x.supabase.co', 'key');

/** Runs landing/track.js on a page at `path`, with two "Make it yours" buttons, and keeps what it sends. */
function visit(path, { visible = true, agent = 'Mozilla/5.0 (iPhone)' } = {}) {
  const sent = [];
  const listeners = {};
  const buttons = [{}, {}].map((button) => ({ addEventListener: (_name, tap) => (button.tap = tap), tap: () => button.tap() }));
  const document = {
    referrer: 'https://www.example.com/secret',
    visibilityState: visible ? 'visible' : 'hidden',
    addEventListener: (name, listener) => (listeners[name] = listener),
    querySelectorAll: (selector) => (selector === '[data-save-shared]' ? buttons : []),
  };
  const location = { hostname: 'pinch-app.io', pathname: path, search: '?lang=he' };
  const context = {
    document,
    location,
    navigator: { userAgent: agent, language: 'en-US' },
    localStorage: { getItem: () => 'install-123', setItem: () => {} },
    fetch: (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return Promise.resolve();
    },
    URL,
    URLSearchParams,
  };
  context.window = context;
  runInNewContext(script, context);
  const show = () => {
    document.visibilityState = 'visible';
    listeners.visibilitychange();
  };
  return { sent, buttons, show, names: () => sent.map(({ body }) => body.name) };
}

const SHARED = '/s/AbCdEfGhIjKlMnOpQrStUv_-';

describe('track.js on the page of a shared recipe (PIN-219)', () => {
  it('counts one open and one tap on Save, and sends nothing from the address', () => {
    const { sent, buttons, names } = visit(SHARED);
    buttons[0].tap();
    buttons[1].tap();
    expect(names()).toEqual(['share_link_opened', 'share_save_tapped']);
    expect(sent[0].body).toEqual({ user_id: null, guest_install_id: 'install-123', name: 'share_link_opened', properties: { at: 'page' }, country: 'US' });
    expect(JSON.stringify(sent)).not.toMatch(/AbCdEf|example\.com/);
  });

  it('waits until someone can see the page, and skips what draws link previews', () => {
    const hidden = visit(SHARED, { visible: false });
    expect(hidden.sent).toEqual([]);
    hidden.show();
    hidden.show();
    expect(hidden.names()).toEqual(['share_link_opened']);
    expect(visit(SHARED, { agent: 'facebookexternalhit/1.1' }).sent).toEqual([]);
  });

  it('leaves the home page as it was', () => {
    expect(visit('/').names()).toEqual(['web_intro_viewed']);
  });
});

describe('track.js on the page of a shared collection (PIN-220)', () => {
  it('counts one open and one tap on Save all, and sends nothing from the address', () => {
    const { sent, buttons, names } = visit('/c/AbCdEfGhIjKlMnOpQrStUv_-');
    buttons[0].tap();
    buttons[1].tap();
    expect(names()).toEqual(['collection_link_opened', 'collection_save_tapped']);
    expect(sent.map(({ body }) => body.properties)).toEqual([{ at: 'page' }, { at: 'page', what: 'all' }]);
    expect(JSON.stringify(sent)).not.toMatch(/AbCdEf|example\.com/);
  });
});
