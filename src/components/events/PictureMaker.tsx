import { File, Paths } from 'expo-file-system';
import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { PICTURE_ORIGIN, pictureHtml, readPictureMessage } from '@/lib/picture/pictureHtml';
import type { MenuPicture } from '@shared/lib/picture/menuPicture';

export type PictureFile = { uri: string; width: number; height: number };

/** Fonts, photos and drawing: after this it isn't coming. */
const GIVE_UP_MS = 45_000;

/**
 * Draws a menu out of sight and hands over the picture as a file (PIN-223). The drawing is a canvas page
 * (shared/lib/picture/menuPicture.ts), so the phone's picture is the web's. Mount it while a picture is wanted, with a
 * new `key` for another one.
 */
export function PictureMaker({ spec, fileName, onDone }: { spec: MenuPicture; fileName: string; onDone: (picture: PictureFile | null) => void }) {
  const html = useMemo(() => pictureHtml(spec), [spec]);
  const answered = useRef(false);

  function finish(picture: PictureFile | null) {
    if (answered.current) return;
    answered.current = true;
    onDone(picture);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!answered.current) onDone(null);
    }, GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    // On screen but too small and faint to see: a WebView that is off screen or fully clear may not draw.
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01 }}>
      <WebView
        source={{ html, baseUrl: PICTURE_ORIGIN }}
        originWhitelist={['*']}
        onMessage={(event) => {
          const message = readPictureMessage(event.nativeEvent.data);
          if (!message.ok) return finish(null);
          try {
            const file = new File(Paths.cache, fileName);
            if (file.exists) file.delete();
            file.create();
            file.write(message.base64, { encoding: 'base64' });
            finish({ uri: file.uri, width: message.width, height: message.height });
          } catch {
            finish(null);
          }
        }}
        onError={() => finish(null)}
        onContentProcessDidTerminate={() => finish(null)}
        onRenderProcessGone={() => finish(null)}
      />
    </View>
  );
}
