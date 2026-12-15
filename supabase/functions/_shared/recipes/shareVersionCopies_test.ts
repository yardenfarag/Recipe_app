// npx deno test -A --no-lock supabase/functions/_shared/recipes/shareVersionCopies_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

const read = async (path: string) => (await Deno.readTextFile(new URL(path, import.meta.url))).replace(/\r\n/g, '\n');

for (const name of ['ingredientSwaps', 'shareName']) {
  Deno.test(`${name}.ts is an exact copy of shared/lib/${name}.ts`, async () => {
    const marker = `// --- copy of shared/lib/${name}.ts ---\n`;
    const copy = await read(`./${name}.ts`);
    const at = copy.indexOf(marker);
    assertEquals(at >= 0, true, 'the copy lost its marker line');
    assertEquals(
      copy.slice(at + marker.length),
      await read(`../../../../shared/lib/${name}.ts`),
      `shared/lib/${name}.ts changed: copy it again below the marker in _shared/recipes/${name}.ts`,
    );
  });
}
