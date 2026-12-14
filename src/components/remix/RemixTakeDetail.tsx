import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type LayoutChangeEvent } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { ingredientHeadings } from '@shared/lib/ingredientParts';
import { diffIngredients, type IngredientChange } from '@shared/lib/remixDiff';
import type { RemixTake } from '@shared/lib/supabase/transformRecipe';
import type { Ingredient, Instruction } from '@shared/types/recipe';

/** From this width the original and the take sit side by side (a tablet, or a wide sheet). */
export const SIDE_BY_SIDE_MIN_WIDTH = 600;

type RemixTakeDetailProps = {
  take: RemixTake;
  /** The recipe as it is on screen now: what the take is compared with. */
  original: { ingredients: Ingredient[]; instructions: Instruction[] };
  /** How an amount reads in the cook's units ("200 g"). Empty when the source gave none. */
  formatAmount: (ingredient: Ingredient) => string;
  /** A line under the take, such as the reminder to check labels. */
  notice?: string;
  onUse: () => void;
  onBack: () => void;
  /** Only one take came back: there is no list of takes to go back to. */
  single?: boolean;
};

/**
 * A take in full (PIN-204): its ingredients marked New, Changed or Removed against the recipe on screen, and all
 * its steps. "Compare with the original" puts the recipe as it is now above the take on a phone, and beside it from
 * `SIDE_BY_SIDE_MIN_WIDTH`.
 */
export function RemixTakeDetail({
  take,
  original,
  formatAmount,
  notice,
  onUse,
  onBack,
  single = false,
}: RemixTakeDetailProps) {
  const { t } = useTranslation();
  const [compare, setCompare] = useState(false);
  const [width, setWidth] = useState(0);
  const sideBySide = compare && width >= SIDE_BY_SIDE_MIN_WIDTH;
  const changes = useMemo(
    () => diffIngredients(original.ingredients, take.recipe.ingredients),
    [original.ingredients, take.recipe.ingredients],
  );

  const takeColumn = (
    <RecipeColumn
      label={compare ? t('recipe.remixThisTake') : undefined}
      ingredients={<ChangeList changes={changes} formatAmount={formatAmount} />}
      instructions={take.recipe.instructions}
    />
  );
  const originalColumn = compare ? (
    <RecipeColumn
      label={t('recipe.remixOriginal')}
      ingredients={
        <ChangeList
          changes={original.ingredients.map((ingredient) => ({ kind: 'same', ingredient }))}
          formatAmount={formatAmount}
        />
      }
      instructions={original.instructions}
      muted
    />
  ) : null;

  return (
    <View
      style={{ gap: 16 }}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      <View style={{ gap: 6 }}>
        <Text variant="h2">{take.name || t('recipe.remixWhatChanged')}</Text>
        <Text variant="body" tone="muted">
          {take.summary}
        </Text>
        {notice ? (
          <Text variant="caption" tone="muted">
            {notice}
          </Text>
        ) : null}
      </View>

      <Chip
        selected={compare}
        onPress={() => setCompare((on) => !on)}
        icon="git-compare-outline"
        trackId="recipe.remix.compare"
        style={{ alignSelf: 'flex-start' }}
      >
        {t('recipe.remixCompareOriginal')}
      </Chip>

      {sideBySide ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{originalColumn}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{takeColumn}</View>
        </View>
      ) : (
        <>
          {originalColumn}
          {takeColumn}
        </>
      )}

      <View style={{ gap: 8, marginTop: 4 }}>
        <Button size="lg" fullWidth trackId="recipe.remix.apply" onPress={onUse}>
          {single ? t('recipe.remixUseVersion') : t('recipe.remixUseThis')}
        </Button>
        <Button
          variant="ghost"
          fullWidth
          icon="chevron-back"
          trackId="recipe.remix.back_to_takes"
          onPress={onBack}
        >
          {single ? t('common.back') : t('recipe.remixBackToTakes')}
        </Button>
      </View>
    </View>
  );
}

/** One recipe's ingredients and steps, in two tiles under an optional small-caps label. */
function RecipeColumn({
  label,
  ingredients,
  instructions,
  muted = false,
}: {
  label?: string;
  ingredients: ReactNode;
  instructions: Instruction[];
  muted?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 10 }}>
      {label ? <TileLabel tone={muted ? 'muted' : 'primary'}>{label}</TileLabel> : null}
      <Tile size="md" padding={16} style={{ gap: 10 }}>
        <Text variant="h3">{t('recipe.ingredients')}</Text>
        {ingredients}
      </Tile>
      <Tile size="md" padding={16} style={{ gap: 12 }}>
        <Text variant="h3">{t('web.recipe.steps')}</Text>
        {instructions.map((step, index) => (
          <StepRow key={index} number={index + 1} text={step.text} />
        ))}
      </Tile>
    </View>
  );
}

function StepRow({ number, text }: { number: number; text: string }) {
  const { colors } = useThemePreference();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primarySoft,
        }}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Text variant="caption" weight="bold" tone="primary" style={{ fontVariant: ['tabular-nums'] }}>
          {number}
        </Text>
      </View>
      <Text variant="bodySmall" style={{ flex: 1, minWidth: 0 }} accessibilityLabel={`${number}. ${text}`}>
        {text}
      </Text>
    </View>
  );
}

function ChangeList({
  changes,
  formatAmount,
}: {
  changes: IngredientChange[];
  formatAmount: (ingredient: Ingredient) => string;
}) {
  // The ones the take drops come last, after every part, so they have no heading.
  const headings = ingredientHeadings(
    changes.filter((change) => change.kind !== 'removed').map((change) => change.ingredient),
  );
  return (
    <View style={{ gap: 10 }}>
      {changes.map((change, index) => (
        <Fragment key={index}>
          {headings[index] ? (
            <Text variant="bodySmall" weight="bold" accessibilityRole="header" style={{ marginTop: index > 0 ? 8 : 0 }}>
              {headings[index]}
            </Text>
          ) : null}
          <ChangeRow change={change} formatAmount={formatAmount} />
        </Fragment>
      ))}
    </View>
  );
}

function ChangeRow({
  change,
  formatAmount,
}: {
  change: IngredientChange;
  formatAmount: (ingredient: Ingredient) => string;
}) {
  const { t } = useTranslation();
  const amount = formatAmount(change.ingredient) || t('recipe.amountUnknown');
  const before = change.kind === 'changed' ? formatAmount(change.before) : '';
  const removed = change.kind === 'removed';
  const badge =
    change.kind === 'added'
      ? t('recipe.remixAdded')
      : change.kind === 'changed'
        ? t('recipe.remixChanged')
        : removed
          ? t('recipe.remixRemoved')
          : null;
  const label = [change.ingredient.name, amount, before ? `${t('recipe.remixOriginal')}: ${before}` : null, badge]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text
          variant="bodySmall"
          tone={removed ? 'muted' : 'default'}
          style={removed ? { textDecorationLine: 'line-through' } : undefined}
        >
          {change.ingredient.name}
        </Text>
        {badge ? <ChangeBadge kind={change.kind}>{badge}</ChangeBadge> : null}
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: '45%' }}>
        <Text
          variant="bodySmall"
          weight="medium"
          tone={removed ? 'muted' : 'default'}
          align="end"
          style={[{ fontVariant: ['tabular-nums'] }, removed ? { textDecorationLine: 'line-through' } : null]}
        >
          {amount}
        </Text>
        {before ? (
          <Text
            variant="caption"
            tone="muted"
            align="end"
            style={{ textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] }}
          >
            {before}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** New in the brand colour, Changed in the accent, Removed in the danger colour: each pair passes contrast. */
function ChangeBadge({ kind, children }: { kind: IngredientChange['kind']; children: string }) {
  const { colors } = useThemePreference();
  const look =
    kind === 'added'
      ? { bg: colors.primarySoft, fg: colors.primaryText }
      : kind === 'changed'
        ? { bg: colors.accentSoft, fg: colors.accentText }
        : { bg: colors.dangerSoft, fg: colors.danger };
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderRadius: Radii.pill,
        paddingHorizontal: 8,
        paddingVertical: 2,
        backgroundColor: look.bg,
      }}
    >
      <Text variant="caption" weight="semibold" color={look.fg}>
        {children}
      </Text>
    </View>
  );
}
