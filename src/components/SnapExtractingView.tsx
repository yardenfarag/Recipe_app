import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { guessStatusLines, importSteps, snapTimingKind } from '@shared/lib/snapProgress';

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
 * filling around the cookie, the import's steps ticked off one by one, the time left, and what it is reading. The ring
 * and the steps follow the stages the import reports (PIN-200). Guess the recipe reports none: it has one line at a
 * time, which follows how long a guess usually takes (shared/lib/snapProgress.ts). The ring, the steps and the
 * countdown are `TimedWait`, shared with the remix wait.
 */
export function SnapExtractingView({ intent, url, pdf = false, progress }: SnapExtractingViewProps) {
  const { colors } = useThemePreference();
  const kind = snapTimingKind(intent, url, pdf);
  const lines = useMemo(() => guessStatusLines(url), [url]);
  const stage = progress?.stage ?? null;
  const draft = progress?.draft;
  // In another language than the app's, the recipe is translated on this same wait, as a fourth step (PIN-252).
  const translation = progress?.translation;

  return (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 }}>
      <TimedWait
        kind={kind}
        lines={lines}
        steps={
          intent === 'extract'
            ? { stage, list: importSteps(stage, url, pdf, false, Boolean(translation)), translation }
            : undefined
        }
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

/**
 * The recipe's title and ingredients, shown while the last checks run. The tile is as tall as the screen and no taller,
 * so this block takes the room that is left under the steps: the ingredients' rows are cut off where it ends, and an
 * ingredient that would be cut through is hidden whole.
 */
function DraftPreview({ draft }: { draft: NonNullable<ImportProgress['draft']> }) {
  const { colors } = useThemePreference();
  const reduceMotion = useReducedMotion();
  /** The height the ingredients got, and where each one ends inside it. */
  const [room, setRoom] = useState<number | null>(null);
  const [ends, setEnds] = useState<number[]>([]);
  const appearing = (index: number) => FadeIn.duration(reduceMotion ? 0 : 250).delay(reduceMotion ? 0 : Math.min(index * 60, 700));
  const cutOff = (index: number) => room !== null && ends[index] !== undefined && ends[index] > room + 0.5;
  return (
    <View style={{ alignSelf: 'stretch', flexShrink: 1, alignItems: 'center', gap: 12 }}>
      <Animated.View entering={appearing(0)}>
        <Text variant="h3" align="center" numberOfLines={2}>
          {draft.title}
        </Text>
      </Animated.View>
      <View
        testID="draft-ingredients"
        onLayout={(event) => setRoom(event.nativeEvent.layout.height)}
        style={{ flexShrink: 1, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}
      >
        {draft.ingredients.slice(0, DRAFT_SHOWN).map((name, index) => (
          <View
            key={`${index}-${name}`}
            onLayout={(event) => {
              const end = event.nativeEvent.layout.y + event.nativeEvent.layout.height;
              setEnds((now) => (now[index] === end ? now : Object.assign([...now], { [index]: end })));
            }}
            style={{ maxWidth: '100%', opacity: cutOff(index) ? 0 : 1 }}
          >
            <Animated.View
              entering={appearing(index)}
              style={{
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
          </View>
        ))}
      </View>
    </View>
  );
}
