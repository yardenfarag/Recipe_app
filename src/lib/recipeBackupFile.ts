import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Writes the file to the cache and opens the share sheet. */
export async function saveRecipeBackupFile(
  contents: string,
  fileName: string,
): Promise<void> {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(contents);

  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable');
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: fileName,
  });
}

/** Lets the person choose a backup file and returns its text, or null when they cancel. */
export async function pickRecipeBackupFile(): Promise<string | null> {
  try {
    const picked = await File.pickFileAsync();
    const file = Array.isArray(picked) ? picked[0] : picked;
    return file ? await file.text() : null;
  } catch (err) {
    if (err instanceof Error && /cancel/i.test(err.message)) return null;
    throw err;
  }
}
