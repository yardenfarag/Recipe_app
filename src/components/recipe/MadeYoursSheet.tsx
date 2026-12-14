import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { MeasurementToggle } from '@/components/MeasurementToggle';
import { SheetModal } from '@/components/SheetModal';
import { SwapMoment } from '@/components/recipe/SwapMoment';
import { Button } from '@/components/ui/Button';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { madeYoursText, type MadeYoursItem, type Swap } from '@shared/lib/madeYours';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Tile size="md" padding={18} style={{ gap: 12 }}>
      <Text variant="h3">{title}</Text>
      {children}
    </Tile>
  );
}

/** Everything behind the "Made yours" line, each with its way to change it. */
export function MadeYoursSheet({
  visible,
  onClose,
  items,
  servings,
  ownServings,
  onServings,
  summary,
  swaps,
  onRevert,
  onEditKitchen,
}: {
  visible: boolean;
  onClose: () => void;
  items: MadeYoursItem[];
  servings: number;
  ownServings: number;
  onServings: (next: number) => void;
  /** What the adaptation says it did. Null: not adapted. */
  summary: string | null;
  swaps: Swap[];
  onRevert?: () => void;
  onEditKitchen: () => void;
}) {
  const { t } = useTranslation();
  const sheetGone = useAfterSheetDismiss();
  const pantry = items.find((item) => item.kind === 'pantry');
  const tweaks = items.filter((item) => item.kind === 'tweak');

  /** A change to the page behind waits for the sheet to go (iOS stall, PIN-207). */
  function leaveWith(change: () => void) {
    sheetGone.run(change);
    onClose();
  }

  return (
    <SheetModal
      trackId="recipe.made_yours.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('madeYours.title')}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Text tone="muted" style={{ marginBottom: 4 }}>
          {t('madeYours.sheetIntro')}
        </Text>

        {summary || swaps.length > 0 ? (
          <Section title={t('madeYours.changesTitle')}>
            {swaps.length > 0 ? <SwapMoment swaps={swaps} all /> : null}
            {summary ? (
              <Text variant="bodySmall" tone={swaps.length > 0 ? 'muted' : undefined}>
                {summary}
              </Text>
            ) : null}
            {onRevert ? (
              <Button variant="outline" size="sm" icon="arrow-undo-outline" trackId="recipe.made_yours.revert" onPress={() => leaveWith(onRevert)}>
                {t('recipe.revertOriginal')}
              </Button>
            ) : null}
          </Section>
        ) : null}

        <Section title={t('recipe.servings')}>
          <Stepper
            value={servings}
            onChange={onServings}
            min={1}
            label={t('recipe.servings')}
            decreaseLabel={t('recipe.decreaseServings')}
            increaseLabel={t('recipe.increaseServings')}
            spokenValue={t('cookbook.servings', { count: servings })}
            trackId="recipe.made_yours.servings"
          />
          {servings !== ownServings ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 }}>
              <Text variant="caption" tone="muted">
                {t('madeYours.servingsOwn', { n: ownServings })}
              </Text>
              <Button variant="link" trackId="recipe.made_yours.own_servings" onPress={() => onServings(ownServings)}>
                {t('madeYours.servingsReset', { n: ownServings })}
              </Button>
            </View>
          ) : null}
        </Section>

        <Section title={t('madeYours.amountsTitle')}>
          <MeasurementToggle trackId="recipe.made_yours.measurement" hint />
        </Section>

        {pantry ? (
          <Section title={t('madeYours.homeTitle')}>
            <Text variant="bodySmall">{t('madeYours.homeHave', { have: pantry.have, total: pantry.total })}</Text>
            {pantry.missing.length > 0 ? (
              <Text variant="bodySmall" tone="muted">
                {t('madeYours.homeMissing', { items: pantry.missing.join(', ') })}
              </Text>
            ) : null}
          </Section>
        ) : null}

        {tweaks.length > 0 ? (
          <Section title={t('madeYours.notesTitle')}>
            <Text variant="bodySmall">{tweaks.map((item) => madeYoursText(item, t)).join(' · ')}</Text>
          </Section>
        ) : null}

        <Button
          variant="ghost"
          icon="options-outline"
          trackId="recipe.made_yours.edit_kitchen"
          onPress={() => leaveWith(onEditKitchen)}
          style={{ alignSelf: 'center' }}
        >
          {t('madeYours.editKitchen')}
        </Button>
      </ScrollView>
    </SheetModal>
  );
}
