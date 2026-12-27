import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { snapStatusLines, snapTimingKind, stageStatusKey } from '@shared/lib/snapProgress';

import { TimedWait } from '@/components/TimedWait';
import { Text } from '@/components/ui/Text';
import { Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import type { ImportProgress } from '@/lib/supabase/extractRecipe';

type SnapExtractingViewProps = {
  intent: 'extract' | 'invent';
  /** The link being read; null for a photo or a PDF. */
  url: string | null;
  /** A PDF is being read (PIN-72). */
  pdf?: boolean;
  /** Where the import says it is (PIN-200). */
  progress?: ImportProgress | null;
};

/** The most ingredients shown before the recipe opens. */
const DRAFT_SHOWN = 12;

/**
 * The Snap wait, on one flat tile (Night Market, PIN-177; the web's SnapProgress): a ring in the brand colour
 * filling around the cookie, a line in Space Grotesk saying what Pinch is doing, the time left, and what it is
 * reading. The ring and the line follow the stages the import reports (PIN-200), and until it reports one, how long this
 * kind of source usually takes, as the countdown always does (shared/lib/snapProgress.ts). The ring, the line and the countdown are `TimedWait`, shared with the remix wait.
 */
export function SnapExtractingView({ intent, url, pdf = false, progress }: SnapExtractingViewProps) {
  const { colors } = useThemePreference();
  const kind = snapTimingKind(intent, url, pdf);
  const lines = useMemo(() => snapStatusLines(intent, url, pdf), [intent, url, pdf]);
  const stage = progress?.stage;
  const draft = progress?.draft;

  return (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 }}>
      <TimedWait
        kind={kind}
        lines={lines}
        stage={stage ? { stage, line: stageStatusKey(stage, url, pdf) } : undefined}
        style={{ flex: 1 }}
      >
        {draft ? (
          <DraftPreview draft={draft} />
        ) : url ? (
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

/** The recipe's title and ingredients, shown while the last checks run. */
function DraftPreview({ draft }: { draft: NonNullable<ImportProgress['draft']> }) {
  const { colors } = useThemePreference();
  const reduceMotion = useReducedMotion();
  const appearing = (index: number) => FadeIn.duration(reduceMotion ? 0 : 250).delay(reduceMotion ? 0 : Math.min(index * 60, 700));
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 12 }}>
      <Animated.View entering={appearing(0)}>
        <Text variant="h3" align="center" numberOfLines={3}>
          {draft.title}
        </Text>
      </Animated.View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {draft.ingredients.slice(0, DRAFT_SHOWN).map((name, index) => (
          <Animated.View
            key={`${index}-${name}`}
            entering={appearing(index)}
            style={{
              maxWidth: '100%',
              borderRadius: Radii.inner,
              backgroundColor: colors.backgroundElement,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text variant="bodySmall" numberOfLines={1}>
              {name}
            </Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
