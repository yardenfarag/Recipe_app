import { File, Paths } from 'expo-file-system';

/**
 * Where the saved copy of the Library lives on the phone (PIN-198): one file, not AsyncStorage, which on Android
 * can't read back a value over 2 MB. A Library of a few hundred recipes passes that.
 */
const NAME = 'saved-recipes.json';

const savedFile = () => new File(Paths.document, NAME);
/** A new copy is written here and then takes the place of the old one, so an app closed half-way can still read one. */
const nextFile = () => new File(Paths.document, `${NAME}.new`);

export const savedCopyFile = {
  async getItem(): Promise<string | null> {
    // Closed between deleting the old copy and moving the new one: the new one is whole.
    const file = [savedFile(), nextFile()].find((candidate) => candidate.exists);
    return file ? file.text() : null;
  },
  async setItem(_key: string, value: string): Promise<void> {
    const next = nextFile();
    if (next.exists) next.delete();
    next.create();
    next.write(value);
    const file = savedFile();
    if (file.exists) file.delete();
    next.move(file);
  },
  async removeItem(): Promise<void> {
    for (const file of [savedFile(), nextFile()]) if (file.exists) file.delete();
  },
};
