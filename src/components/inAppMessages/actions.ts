import type { Href } from 'expo-router';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { openAppStore } from '@/lib/appStore';
import { isSafeRoute, isSafeWebUrl, type ButtonAction } from '@shared/lib/inAppMessages';

export { isSafeRoute, isSafeWebUrl } from '@shared/lib/inAppMessages';

export type ActionDeps = {
  openBrowser: (url: string) => unknown;
  navigate: (href: string) => void;
  openStore: () => unknown;
};

export const defaultActionDeps: ActionDeps = {
  openBrowser: (url) => WebBrowser.openBrowserAsync(url),
  navigate: (href) => router.push(href as Href),
  openStore: () => openAppStore(),
};

/**
 * Does what a button says. `dismiss` is not handled here (the caller closes
 * the message). Returns true when something was started.
 */
export function runButtonAction(action: ButtonAction, deps: ActionDeps = defaultActionDeps): boolean {
  switch (action.type) {
    case 'link':
      if (!isSafeWebUrl(action.url)) return false;
      void Promise.resolve(deps.openBrowser(action.url)).catch(() => {});
      return true;
    case 'route':
      if (!isSafeRoute(action.href)) return false;
      deps.navigate(action.href);
      return true;
    case 'store':
      void Promise.resolve(deps.openStore()).catch(() => {});
      return true;
    default:
      return false;
  }
}
