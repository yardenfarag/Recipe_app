/** Small questions answered once on this phone (PIN-241: the warning about a pet). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { answerPetOffer, petOfferAnswered } from './madeYoursMemory';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void store.set(key, value)),
  },
}));

beforeEach(() => store.clear());

describe('the offer to warn about a pet', () => {
  it('is remembered for each pet and each account', async () => {
    expect(await petOfferAnswered('me', 'dog')).toBe(false);
    await answerPetOffer('me', 'dog');
    expect(await petOfferAnswered('me', 'dog')).toBe(true);
    expect(await petOfferAnswered('me', 'cat')).toBe(false);
    expect(await petOfferAnswered('guest', 'dog')).toBe(false);
    await answerPetOffer('me', 'cat');
    expect(await petOfferAnswered('me', 'dog')).toBe(true);
  });

  it('counts as answered when the phone can’t say, so it never nags', async () => {
    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('no'));
    expect(await petOfferAnswered('me', 'dog')).toBe(true);
  });
});
