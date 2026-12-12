import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { storeUrlFor } from '@shared/lib/appStoreLinks';

export async function openAppStore(): Promise<void> {
  await Linking.openURL(storeUrlFor(Platform.OS));
}
