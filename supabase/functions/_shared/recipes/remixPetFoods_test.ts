// npx deno test -A --no-lock supabase/functions/_shared/recipes/remixPetFoods_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

const MARKER = '// --- petFoods ---\n';

Deno.test('remixPetFoods.ts is an exact copy of shared/lib/petFoods.ts', async () => {
  const read = async (path: string) => (await Deno.readTextFile(new URL(path, import.meta.url))).replace(/\r\n/g, '\n');
  const [copy, source] = await Promise.all([read('./remixPetFoods.ts'), read('../../../../shared/lib/petFoods.ts')]);
  for (const text of [copy, source]) assertEquals(text.split(MARKER).length, 2, 'a file lost its marker line');
  assertEquals(copy.split(MARKER)[1], source.split(MARKER)[1], 'shared/lib/petFoods.ts changed: copy it again below the marker');
});
