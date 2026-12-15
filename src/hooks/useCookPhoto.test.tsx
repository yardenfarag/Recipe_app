/**
 * The cook's own photo on phones (PIN-193): when it is sent, and what the recipe shows meanwhile.
 * React Native Testing Library v14: renderHook is async, always await it.
 */
import { act, renderHook } from '@testing-library/react-native';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Recipe } from '@shared/types/recipe';

import { useCookPhoto } from './useCookPhoto';

const h = vi.hoisted(() => ({
  pickImage: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  setCover: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/pickCompressedImage', () => ({ pickCompressedRecipeImage: h.pickImage }));
vi.mock('@shared/lib/supabase/cookPhotos', () => ({
  addCookPhoto: h.add,
  removeCookPhoto: h.remove,
  setCookPhotoAsCover: h.setCover,
}));
vi.mock('@shared/lib/toast', () => ({ showToast: h.showToast }));

const recipe = { id: 'r1', title: 'Soup', last_cooked_at: '2026-12-12T18:00:00Z' } as unknown as Recipe;
const image = { base64: 'abc', mimeType: 'image/jpeg' };

/** Answers the camera-or-library question with the button that has this label. */
function choose(label: string | null) {
  vi.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons, options) => {
    if (label === null) options?.onDismiss?.();
    else buttons?.find((button) => button.text === label)?.onPress?.();
  });
}

/** The recipe screen's part: the recipe and the queue its changes are saved in. */
const open = (start: Partial<Recipe> = {}, queue: Promise<void> = Promise.resolve()) =>
  renderHook(() => {
    const [shown, setShown] = useState<Recipe>({ ...recipe, ...start });
    const saves = useRef(queue);
    const photo = useCookPhoto(shown, saves, (_id, change) => setShown((current) => ({ ...current, ...change })));
    return { photo, shown };
  });

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(h)) mock.mockReset();
  h.pickImage.mockResolvedValue(image);
  h.add.mockResolvedValue({ cook_photo_url: 'https://x/mine.jpg', cook_photo_is_cover: false });
});

describe('useCookPhoto', () => {
  it('sends the photo only after the cook before it has been saved', async () => {
    choose('recipeEditor.photo.camera');
    let cookSaved: () => void = () => undefined;
    const { result } = await open({}, new Promise((resolve) => (cookSaved = resolve)));

    await act(async () => result.current.photo.pick());
    expect(h.pickImage).toHaveBeenCalledWith('camera', 'recipe.cook_photo', expect.anything());
    expect(result.current.photo.saving).toBe(true);
    expect(h.add).not.toHaveBeenCalled();

    await act(async () => cookSaved());
    expect(h.add).toHaveBeenCalledWith('r1', 'abc');
    expect(result.current.photo).toMatchObject({ url: 'https://x/mine.jpg', saving: false });
    expect(h.showToast).toHaveBeenCalledWith('recipe.cookPhoto.saved', 'success', expect.anything());

    // The message offers to send it to friends (PIN-219).
    const { action } = h.showToast.mock.calls[0][2];
    expect(action.label).toBe('recipe.share');
    expect(result.current.photo.sharing).toBe(false);
    await act(async () => action.onPress());
    expect(result.current.photo.sharing).toBe(true);
    await act(async () => result.current.photo.stopSharing());
    expect(result.current.photo.sharing).toBe(false);
  });

  it('does nothing when they change their mind, and can be asked again', async () => {
    choose(null);
    const { result } = await open();
    await act(async () => result.current.photo.pick());
    expect(h.pickImage).not.toHaveBeenCalled();

    choose('recipeEditor.photo.library');
    h.pickImage.mockResolvedValueOnce(null);
    await act(async () => result.current.photo.pick());
    await act(async () => result.current.photo.pick());
    expect(h.pickImage).toHaveBeenCalledTimes(2);
    expect(h.add).toHaveBeenCalledOnce();
  });

  it('says so when the photo could not be saved, and leaves the recipe alone', async () => {
    choose('recipeEditor.photo.library');
    h.add.mockRejectedValue(new Error('offline'));
    const { result } = await open();
    await act(async () => result.current.photo.pick());
    expect(h.showToast).toHaveBeenCalledWith('recipe.cookPhoto.saveFailed', 'error');
    expect(result.current.photo).toMatchObject({ url: null, saving: false });
  });

  it('shows the photo as the cover at once, and puts the original back when that fails', async () => {
    let fail: (error: Error) => void = () => undefined;
    h.setCover.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    const { result } = await open({ cook_photo_url: 'https://x/mine.jpg' });
    await act(async () => result.current.photo.toggleCover());
    expect(h.setCover).toHaveBeenCalledWith('r1', true);
    expect(result.current.photo.isCover).toBe(true);

    await act(async () => fail(new Error('offline')));
    expect(result.current.photo.isCover).toBe(false);
    expect(h.showToast).toHaveBeenCalledWith('recipe.cookPhoto.coverFailed', 'error');
  });

  it('shows an older photo after the latest is removed', async () => {
    h.remove.mockResolvedValue({ cook_photo_url: 'https://x/older.jpg', cook_photo_is_cover: true });
    const { result } = await open({ cook_photo_url: 'https://x/mine.jpg', cook_photo_is_cover: true });
    await act(async () => result.current.photo.remove());
    expect(result.current.photo).toMatchObject({ url: 'https://x/older.jpg', isCover: true });
  });
});
