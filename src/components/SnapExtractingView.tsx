import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { View } from 'react-native';

import { snapStatusLines, snapTimingKind } from '@shared/lib/snapProgress';

import { TimedWait } from '@/components/TimedWait';
import { Text } from '@/components/ui/Text';
import { Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';

type SnapExtractingViewProps = {
  intent: 'extract' | 'invent';
  /** The link being read; null for a photo or a PDF. */
  url: string | null;
  /** A PDF is being read (PIN-72). */
  pdf?: boolean;
};

/**
 * The Snap wait, on one flat tile (Night Market, PIN-177; the web's SnapProgress): a ring in the brand colour
 * filling around the cookie, a line in Space Grotesk saying what Pinch is doing, the time left, and what it is
 * reading. Nothing reports real progress, so the ring and the countdown follow how long this kind of source usually
 * takes (shared/lib/snapProgress.ts). The ring, the line and the countdown are `TimedWait`, shared with the remix wait.
 */
export function SnapExtractingView({ intent, url, pdf = false }: SnapExtractingViewProps) {
  const { colors } = useThemePreference();
  const kind = snapTimingKind(intent, url, pdf);
  const lines = useMemo(() => snapStatusLines(intent, url, pdf), [intent, url, pdf]);

  return (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 }}>
      <TimedWait kind={kind} lines={lines} style={{ flex: 1 }}>
        {url ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              maxWidth: '100%',
              borderRadius: Radii.inner,
              backgroundColor: colors.backgroundElement,
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            <Ionicons
              name="link-outline"
              size={16}
              color={colors.textSecondary}
              accessible={false}
              importantForAccessibility="no"
            />
            {/* A link reads left to right in every language. */}
            <Text
              variant="caption"
              tone="muted"
              numberOfLines={1}
              style={{ flexShrink: 1, writingDirection: 'ltr' }}
            >
              {url}
            </Text>
          </View>
        ) : null}
      </TimedWait>
    </View>
  );
}
