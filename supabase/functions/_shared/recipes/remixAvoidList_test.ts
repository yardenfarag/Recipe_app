// npx deno test -A --no-lock supabase/functions/_shared/recipes/remixAvoidList_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

const MARKER = '// --- copy of shared/lib/avoidList.ts ---\n';

Deno.test('remixAvoidList.ts is an exact copy of shared/lib/avoidList.ts', async () => {
  const copy = await Deno.readTextFile(new URL('./remixAvoidList.ts', import.meta.url));
  const source = await Deno.readTextFile(new URL('../../../../shared/lib/avoidList.ts', import.meta.url));
  const at = copy.replace(/\r\n/g, '\n').indexOf(MARKER);
  assertEquals(at >= 0, true, 'the copy lost its marker line');
  assertEquals(
    copy.replace(/\r\n/g, '\n').slice(at + MARKER.length),
    source.replace(/\r\n/g, '\n'),
    'shared/lib/avoidList.ts changed: copy it again below the marker in remixAvoidList.ts',
  );
});
