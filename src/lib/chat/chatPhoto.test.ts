/** A photo for a Pinchat question (PIN-245): drawn again small, with nothing of the file but the picture. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { pickChatPhoto, prepareChatPhoto } from './chatPhoto';

const h = vi.hoisted(() => ({
  calls: [] as { uri: string; actions: Record<string, any>[]; save?: Record<string, any> }[],
  /** The size of the picked photo, and how many base64 characters each redraw gives (by its long side). */
  size: { width: 4000, height: 3000 },
  chars: (side: number) => (side <= 200 ? 2000 : side * 100),
  fail: false,
  deleted: [] as string[],
  /** The app's cache folder. */
  cache: 'file:///cache/',
  permission: true,
  picked: { canceled: false, assets: [{ uri: 'file:///cache/ImagePicker/photo.heic' }] } as Record<string, any>,
  camera: vi.fn(),
  library: vi.fn(),
  logged: [] as string[],
}));

vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  manipulateAsync: vi.fn(async (uri: string, actions: Record<string, any>[] = [], save?: Record<string, any>) => {
    if (h.fail) throw new Error('not a picture');
    h.calls.push({ uri, actions, save });
    const resize = actions[0]?.resize as { width?: number; height?: number } | undefined;
    const side = resize?.width ?? resize?.height;
    const source = uri.includes('full') ? { width: 1280, height: 960 } : h.size;
    const scale = side ? side / Math.max(source.width, source.height) : 1;
    return {
      uri: `file:///cache/ImageManipulator/${side ? (side <= 200 ? 'small' : 'full') : 'probe'}-${h.calls.length}.jpg`,
      width: Math.round(source.width * scale),
      height: Math.round(source.height * scale),
      base64: save?.base64 && side ? 'A'.repeat(h.chars(side)) : undefined,
    };
  }),
}));
vi.mock('expo-image-picker', () => ({
  launchCameraAsync: (options: unknown) => {
    h.camera(options);
    return Promise.resolve(h.picked);
  },
  launchImageLibraryAsync: (options: unknown) => {
    h.library(options);
    return Promise.resolve(h.picked);
  },
}));
vi.mock('expo-file-system', () => ({
  Paths: {
    cache: {
      get uri() {
        return h.cache;
      },
    },
  },
  File: class {
    exists = true;
    constructor(private uri: string) {}
    delete() {
      h.deleted.push(this.uri);
    }
  },
}));
vi.mock('@/lib/photoPermission', () => ({
  ensurePhotoPermission: vi.fn(async () => h.permission),
  logPickerCancelled: (_source: string, purpose: string) => h.logged.push(`${purpose}.picker_cancelled`),
  logPhotoUnreadable: (_source: string, purpose: string) => h.logged.push(`${purpose}.photo_unreadable`),
}));

beforeEach(() => {
  h.calls = [];
  h.size = { width: 4000, height: 3000 };
  h.chars = (side) => (side <= 200 ? 2000 : side * 100);
  h.fail = false;
  h.deleted = [];
  h.cache = 'file:///cache/';
  h.permission = true;
  h.picked = { canceled: false, assets: [{ uri: 'file:///cache/ImagePicker/photo.heic' }] };
  h.camera.mockClear();
  h.library.mockClear();
  h.logged = [];
});

describe('prepareChatPhoto', () => {
  it('draws the photo again as a JPEG of at most 1280 px, and a 200 px copy as a data URL', async () => {
    const photo = await prepareChatPhoto('file:///cache/ImagePicker/photo.heic');
    expect(photo?.base64).toBe('A'.repeat(128_000));
    expect(photo?.thumbnail).toBe(`data:image/jpeg;base64,${'A'.repeat(2000)}`);

    const [probe, full, small] = h.calls;
    expect(probe.actions).toEqual([]);
    expect(full).toMatchObject({ actions: [{ resize: { width: 1280 } }], save: { format: 'jpeg', base64: true } });
    expect(small).toMatchObject({ actions: [{ resize: { width: 200 } }], save: { format: 'jpeg', base64: true } });
  });

  it('measures a tall photo by its height, and never makes a small one bigger', async () => {
    h.size = { width: 600, height: 900 };
    await prepareChatPhoto('file:///p.jpg');
    // Still drawn again, at its own size: what the camera wrote into the file stays behind.
    expect(h.calls[1].actions).toEqual([{ resize: { height: 900 } }]);
  });

  it('tries once more, smaller, when the first is too big for the server', async () => {
    h.chars = (side) => (side <= 200 ? 2000 : side === 1280 ? 1_350_000 : 400_000);
    const photo = await prepareChatPhoto('file:///p.jpg');
    expect(photo?.base64).toHaveLength(400_000);
    expect(h.calls.map((call) => call.actions[0]?.resize?.width)).toEqual([undefined, 1280, 1024, 200]);
  });

  it('gives up on a photo that stays too big, or that the phone cannot read', async () => {
    h.chars = () => 1_350_000;
    expect(await prepareChatPhoto('file:///p.jpg')).toBeNull();
    h.fail = true;
    expect(await prepareChatPhoto('file:///p.jpg')).toBeNull();
  });

  it('leaves no copy of the photo on the phone', async () => {
    await prepareChatPhoto('file:///cache/ImagePicker/photo.heic', ['file:///cache/ImagePicker/photo.heic']);
    expect(h.deleted).toEqual([
      'file:///cache/ImagePicker/photo.heic',
      'file:///cache/ImageManipulator/probe-1.jpg',
      'file:///cache/ImageManipulator/full-2.jpg',
      'file:///cache/ImageManipulator/small-3.jpg',
    ]);
  });

  it('deletes only inside the app’s own cache folder, never a picture somewhere else on the phone', async () => {
    const original = 'file:///storage/emulated/0/DCIM/Camera/IMG_0001.jpg';
    await prepareChatPhoto(original, [original, 'file:///cache/../storage/IMG_0002.jpg', 'content://media/external/images/1']);
    expect(h.deleted).toEqual([
      'file:///cache/ImageManipulator/probe-1.jpg',
      'file:///cache/ImageManipulator/full-2.jpg',
      'file:///cache/ImageManipulator/small-3.jpg',
    ]);
  });

  it('knows the cache folder under iOS’s two names for it', async () => {
    const onPhone = 'file:///private/var/mobile/Library/Caches/ImagePicker/photo%201.heic';
    h.cache = 'file:///var/mobile/Library/Caches';
    await prepareChatPhoto(onPhone, [onPhone]);
    expect(h.deleted).toEqual([onPhone]);
  });
});

describe('pickChatPhoto', () => {
  it('opens the camera or the library without asking for the file’s details', async () => {
    expect(await pickChatPhoto('camera')).toMatchObject({ thumbnail: expect.stringMatching(/^data:image\/jpeg;base64,/) });
    expect(h.camera).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images'], exif: false }));
    expect(h.library).not.toHaveBeenCalled();

    await pickChatPhoto('library');
    expect(h.library).toHaveBeenCalledOnce();
    // The picked file is the app's own copy, and goes too.
    expect(h.deleted).toContain('file:///cache/ImagePicker/photo.heic');
  });

  it('is nothing when they said no to the permission or closed the picker', async () => {
    h.permission = false;
    expect(await pickChatPhoto('camera')).toBeNull();
    expect(h.camera).not.toHaveBeenCalled();

    h.permission = true;
    h.picked = { canceled: true, assets: null };
    expect(await pickChatPhoto('library')).toBeNull();
    expect(h.logged).toEqual(['recipe_chat.photo.picker_cancelled']);
  });

  it('says so when the photo could not be read', async () => {
    h.fail = true;
    expect(await pickChatPhoto('library')).toBe('unreadable');
    expect(h.logged).toEqual(['recipe_chat.photo.photo_unreadable']);
  });
});
