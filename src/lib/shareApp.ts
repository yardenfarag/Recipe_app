import { Platform, Share } from 'react-native';

import { LEGAL_BASE_URL } from '@/lib/legal';
import {
  appShareMessage,
  appShareUrl as sharedAppShareUrl,
  type ShareAppResult,
} from '@shared/lib/shareApp';

export { appShareMessage, type ShareAppResult } from '@shared/lib/shareApp';

/** The landing page link with UTM tags for this platform (shared/lib/shareApp.ts). */
export function appShareUrl(platform: string = Platform.OS): string {
  return sharedAppShareUrl(LEGAL_BASE_URL, platform);
}

/** The system share sheet. The person can edit the text in the app they pick. */
export async function shareApp(options: {
  title: string;
  message: string;
}): Promise<ShareAppResult> {
  const url = appShareUrl();
  const text = appShareMessage(options.message, url);

  // Android ignores `url`; fold it into `message`. iOS uses `url` for the link preview.
  const result =
    Platform.OS === 'ios'
      ? await Share.share({ title: options.title, message: options.message.trim(), url })
      : await Share.share({ title: options.title, message: text });

  if (result.action === Share.dismissedAction) return 'dismissed';
  return 'shared';
}
