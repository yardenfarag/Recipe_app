import type { StreamFetch } from '@shared/lib/supabase/importStream';

import { functionUrl } from './functionUrl';

/**
 * Expo's fetch, which hands an import's stages over as they arrive (PIN-200). React Native's own gives the answer only
 * once it is whole. Loaded when first needed: a build without the module still gets its answer, all at once.
 */
export const importStreamFetch: StreamFetch = async (url, init) => {
  const streaming: StreamFetch = await import('expo/fetch').then(
    (module): StreamFetch => (target, options) => module.fetch(target, options),
    (): StreamFetch => (target, options) => fetch(target, options),
  );
  return streaming(functionUrl(url), init);
};
