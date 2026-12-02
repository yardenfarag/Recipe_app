import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { RemixTakeCard } from '@/components/remix/RemixTakeCard';
import { RevealBox, useSnapReveal } from '@/components/recipe/SnapReveal';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { SNAP_REVEAL } from '@shared/lib/snapReveal';
import type { RemixTake } from '@shared/lib/supabase/transformRecipe';

/** How far apart the cards start building in, in ms of the Snap reveal's timeline. */
const CARD_STAGGER = 220;

/** Card `index` fades and rises in over the cover's window, one after another. */
function cardWindow(index: number): readonly [number, number] {
  const shift = Math.min(index * CARD_STAGGER, SNAP_REVEAL.rest[0] - SNAP_REVEAL.cover[1]);
  return [SNAP_REVEAL.cover[0] + shift, SNAP_REVEAL.cover[1] + shift];
}

type RemixTakesListProps = {
  takes: RemixTake[];
  /** Build the takes in like the Snap reveal (only the first time they show). */
  reveal: boolean;
  /** A line under the takes, such as the reminder to check labels. */
  notice?: string;
  onOpen: (take: RemixTake) => void;
  /** Only for a single take: use it straight from here, as before PIN-204. */
  onUse: (take: RemixTake) => void;
  /** Back to the list of styles; the takes are let go. */
  onPickDifferent: () => void;
};

/**
 * The takes of a remix (PIN-204): a title, a hint and one card per take, built in like the Snap reveal (the title,
 * then the cards one after another, then the buttons), all at once with reduced motion or a screen reader. A single
 * take without a name (a server from before PIN-204, or "Make it without these") shows what changed as before.
 */
export function RemixTakesList({ takes, reveal, notice, onOpen, onUse, onPickDifferent }: RemixTakesListProps) {
  const { t } = useTranslation();
  // Decided once, when the list first shows: a later render mustn't cut the build-in short.
  const [animate] = useState(reveal);
  const { progress } = useSnapReveal(animate);
  const single = takes.length === 1 && !takes[0].name ? takes[0] : null;

  const pickDifferent = (
    <Button variant="ghost" fullWidth trackId="recipe.remix.pick_different" onPress={onPickDifferent}>
      {t('recipe.remixPickDifferent')}
    </Button>
  );

  if (single) {
    return (
      <View style={{ gap: 12 }}>
        <RevealBox progress={progress} at={SNAP_REVEAL.title}>
          <Tile size="md" padding={18} style={{ gap: 6 }} accessible>
            <TileLabel>{t('recipe.remixWhatChanged')}</TileLabel>
            <Text variant="body">{single.summary}</Text>
            {notice ? (
              <Text variant="caption" tone="muted" style={{ marginTop: 6 }}>
                {notice}
              </Text>
            ) : null}
          </Tile>
        </RevealBox>
        <RevealBox progress={progress} at={SNAP_REVEAL.rest} style={{ gap: 8 }}>
          <Button size="lg" fullWidth trackId="recipe.remix.apply" onPress={() => onUse(single)}>
            {t('recipe.remixUseVersion')}
          </Button>
          <Button
            variant="outline"
            fullWidth
            iconEnd="chevron-forward"
            trackId="recipe.remix.take_open"
            onPress={() => onOpen(single)}
          >
            {t('recipe.remixSeeFull')}
          </Button>
          {pickDifferent}
        </RevealBox>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <RevealBox progress={progress} at={SNAP_REVEAL.title} style={{ gap: 4 }}>
        <Text variant="h2">{t('recipe.remixTakesTitle')}</Text>
        <Text variant="bodySmall" tone="muted">
          {t('recipe.remixTakesHint')}
        </Text>
      </RevealBox>
      {takes.map((take, index) => (
        <RevealBox key={take.id} progress={progress} at={cardWindow(index)}>
          <RemixTakeCard take={take} onOpen={() => onOpen(take)} />
        </RevealBox>
      ))}
      <RevealBox progress={progress} at={SNAP_REVEAL.rest} style={{ gap: 8 }}>
        {notice ? (
          <Text variant="caption" tone="muted">
            {notice}
          </Text>
        ) : null}
        {pickDifferent}
      </RevealBox>
    </View>
  );
}
