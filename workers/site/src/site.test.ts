import { describe, expect, it } from 'vitest';

import { type Env, handleSiteRequest } from './index';

const FILES = ['/index.html', '/privacy.html', '/site.css', '/guides/save-tiktok-recipes/index.html'];

const env: Env = {
  ASSETS: {
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      return FILES.includes(path) ? new Response(path) : new Response('Page not found', { status: 404 });
    },
  },
};

const get = (url: string, init?: RequestInit) => handleSiteRequest(new Request(url, init), env);

describe('handleSiteRequest', () => {
  it.each([
    ['/', '/index.html'],
    ['/privacy.html', '/privacy.html'],
    ['/privacy', '/privacy.html'],
    ['/site.css?v=2', '/site.css'],
    ['/guides/save-tiktok-recipes/', '/guides/save-tiktok-recipes/index.html'],
  ])('answers %s with %s', async (path, file) => {
    const response = await get(`https://pinch-app.io${path}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(file);
    expect(response.headers.get('X-Pinch-Site')).toBe('worker');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('adds the slash to a folder, keeping the query', async () => {
    const response = await get('https://pinch-app.io/guides/save-tiktok-recipes?from=email');
    expect(response.status).toBe(301);
    expect(response.headers.get('Location')).toBe('https://pinch-app.io/guides/save-tiktok-recipes/?from=email');
  });

  it.each(['https://www.pinch-app.io/privacy.html?a=1', 'http://pinch-app.io/privacy.html?a=1'])(
    'sends %s to https without www',
    async (url) => {
      const response = await get(url);
      expect(response.status).toBe(301);
      expect(response.headers.get('Location')).toBe('https://pinch-app.io/privacy.html?a=1');
    },
  );

  it('says "Page not found" with a 404', async () => {
    const response = await get('https://pinch-app.io/auth-callback');
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('Page not found');
  });

  it('only reads', async () => {
    expect((await get('https://pinch-app.io/', { method: 'POST' })).status).toBe(405);
  });
});
