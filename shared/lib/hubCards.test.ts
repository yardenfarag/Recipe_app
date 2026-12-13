import { describe, expect, it } from 'vitest';

import { HUB_PLATFORMS, platformLabelKey } from './hubCards';
describe('platformLabelKey', () => {
  it('has a label for every source filter', () => {
    expect(HUB_PLATFORMS.map(platformLabelKey)).toEqual([
      'hub.platformAll',
      'hub.platformYoutube',
      'hub.platformInstagram',
      'hub.platformTiktok',
      'hub.platformFacebook',
      'hub.platformWeb',
    ]);
  });
});

