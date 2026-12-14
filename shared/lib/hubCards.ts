import type { HubPlatform } from '../types/recipeCard';

/** The Hub's source filter, in the order both apps show it. */
export const HUB_PLATFORMS = ['all', 'youtube', 'instagram', 'tiktok', 'facebook', 'web'] as const;

export function platformLabelKey(platform: HubPlatform | 'all') {
  switch (platform) {
    case 'youtube':
      return 'hub.platformYoutube';
    case 'instagram':
      return 'hub.platformInstagram';
    case 'tiktok':
      return 'hub.platformTiktok';
    case 'facebook':
      return 'hub.platformFacebook';
    case 'web':
      return 'hub.platformWeb';
    default:
      return 'hub.platformAll';
  }
}
