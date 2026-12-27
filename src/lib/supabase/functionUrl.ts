import { parsePreviewFunctions, previewFunctionUrl } from '@shared/lib/supabase/functionPreview';

/** Edge Functions a dev build calls as `<name>-preview`. Production builds always call the real ones. */
export const previewFunctions = __DEV__
  ? parsePreviewFunctions(process.env.EXPO_PUBLIC_FUNCTION_PREVIEWS)
  : new Set<string>();

/** Where a call made without supabase-js goes: to the preview copy when this build lists that function. */
export function functionUrl(url: string): string {
  return previewFunctionUrl(url, previewFunctions) ?? url;
}
