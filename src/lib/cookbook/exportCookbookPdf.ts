import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import {
  COOKBOOK_PAGE_PX,
  cookbookFileName,
  type CookbookPageSize,
} from '@shared/lib/cookbook/buildCookbookHtml';

export type CookbookExportResult = 'shared' | 'printed';
export { cookbookFileName };

/** Writes a PDF and opens the share sheet. */
export async function exportCookbookPdf(options: {
  html: string;
  title: string;
  pageSize: CookbookPageSize;
}): Promise<CookbookExportResult> {
  const size = COOKBOOK_PAGE_PX[options.pageSize];
  const { uri } = await Print.printToFileAsync({
    html: options.html,
    width: size.width,
    height: size.height,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: cookbookFileName(options.title),
    });
    return 'shared';
  }

  await Print.printAsync({ uri });
  return 'printed';
}
