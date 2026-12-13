import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { GENERATED, pictureScriptFile, SOURCE } from './build-picture-script.mjs';

describe('the script that draws a menu on the phone', () => {
  it('matches the shared drawing code (if not: npm run picture:script)', () => {
    expect(readFileSync(GENERATED, 'utf8').replaceAll('\r\n', '\n')).toBe(pictureScriptFile(readFileSync(SOURCE, 'utf8')));
  });

  it('refuses code that needs another file', () => {
    expect(() => pictureScriptFile("import { x } from './x';\nexport const y = x();\n")).toThrow('must not import values');
  });
});
