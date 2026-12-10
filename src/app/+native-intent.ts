import { getShareExtensionKey } from 'expo-share-intent';

import { appPathForWebLink } from '@/lib/appLinks';
import { isHandledByGoogleAuthSession } from '@/lib/googleAuthSession';

/**
 * Rewrite share-extension deep links (pinch://dataUrl=pinchShareKey) into a
 * real route. Without this, Expo Router shows Unmatched Route first (ADR 010).
 * Returning null leaves the link alone: the router doesn't navigate.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  try {
    // The sign-in screen's Google browser is waiting for this link and uses its code (src/lib/googleAuthSession.ts).
    if (isHandledByGoogleAuthSession(path, initial)) return null;
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) {
      return '/add';
    }
    // https://pinch-app.io/s/<token> opened as a universal link / App Link (PIN-110).
    return appPathForWebLink(path);
  } catch {
    return '/';
  }
}
