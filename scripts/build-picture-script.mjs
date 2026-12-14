/**
 * Turns shared/lib/picture/menuPicture.ts, which draws a menu on a canvas, into plain JavaScript the phone runs inside
 * a WebView: src/lib/picture/pictureScript.generated.ts. Run `npm run picture:script` after changing the drawing;
 * build-picture-script.test.mjs fails when the generated file is behind.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

export const SOURCE = 'shared/lib/picture/menuPicture.ts';
export const GENERATED = 'src/lib/picture/pictureScript.generated.ts';

/** The generated file's text. */
export function pictureScriptFile(source) {
  const { outputText } = ts.transpileModule(source.replaceAll('\r\n', '\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.CommonJS, removeComments: true, newLine: ts.NewLineKind.LineFeed },
  });
  if (/\brequire\(/.test(outputText)) throw new Error(`${SOURCE} must not import values: it runs on its own in a WebView.`);
  // "</script" inside the code would end the page's script early.
  if (/<\/script/i.test(outputText)) throw new Error(`${SOURCE} must not contain "</script".`);
  const script = `var drawMenuPicture = (function () {\nvar exports = {};\n${outputText.trim()}\nreturn exports.drawMenuPicture;\n})();`;
  return `// Generated from ${SOURCE} by \`npm run picture:script\`. Don't edit it here.\nexport const PICTURE_SCRIPT = ${JSON.stringify(script)};\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(GENERATED, pictureScriptFile(readFileSync(SOURCE, 'utf8')));
  console.log(`Wrote ${GENERATED}`);
}
