import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import ar from '../shared/i18n/locales/ar';
import en from '../shared/i18n/locales/en';
import es from '../shared/i18n/locales/es';
import he from '../shared/i18n/locales/he';
import ru from '../shared/i18n/locales/ru';

const root = join(import.meta.dirname, '..');

describe('the tagline', () => {
  it.each(Object.entries({ en, he, es, ru, ar }))('is the same on the website and the first screen of the apps in %s', (code, strings) => {
    const site = readFileSync(join(root, 'landing/strings', `${code}.json`), 'utf8');
    expect(site).toContain(`"tagline": ${JSON.stringify(strings.onboarding.welcomeTitle)}`);
  });
});
