import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { DishPhoto } from '@/components/events/parts';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Skeleton, SkeletonGroup } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon, Radii, type IconName } from '@/components/ui/tokens';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { courseName, dishFactsText, dishWarnings, noteText, warningText } from '@shared/lib/events/eventView';
import type { MenuDish, MenuView } from '@shared/lib/events/menu';
import { EVENT_COURSES, type CookEvent } from '@shared/types/event';

function RemarkLine({ icon, color, text }: { icon: IconName; color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <View style={{ paddingTop: 2 }}>
        <KitIcon icon={icon} size={17} color={color} />
      </View>
      <Text variant="bodySmall" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/** What is right with the menu for these guests, and what is worth a look. */
export function MenuRemarks({ view }: { view: MenuView }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language } = useLanguagePreference();
  return (
    <>
      {view.warnings.length > 0 ? (
        <View style={{ gap: 10, padding: 20, borderRadius: Radii.tile, backgroundColor: colors.warningSoft }}>
          <Text variant="h3">{t('events.menu.check')}</Text>
          {view.warnings.map((warning, index) => (
            <RemarkLine key={index} icon="warning-outline" color={colors.warning} text={warningText(warning, t, language)} />
          ))}
        </View>
      ) : null}
      {view.notes.length > 0 ? (
        <Tile padding={20} style={{ gap: 10 }}>
          <Text variant="h3">{t('events.menu.why')}</Text>
          {view.notes.map((note, index) => (
            <RemarkLine key={index} icon="checkmark" color={colors.success} text={noteText(note, t)} />
          ))}
        </Tile>
      ) : null}
    </>
  );
}

/** One dish of the menu: what it is, how much of it to make, who it suits, and another in its place. */
export function DishRow({
  dish,
  gone,
  judged,
  busy,
  onSwap,
  onRemove,
}: {
  dish: MenuDish;
  gone: boolean;
  /** Its recipe and what it contains are known. */
  judged: boolean;
  busy: boolean;
  onSwap: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const candidate = dish.candidate;
  const warnings = judged ? dishWarnings(dish, t) : [];
  const title = (
    <Text variant="body" weight="bold" numberOfLines={2}>
      {dish.title}
    </Text>
  );
  return (
    <Tile size="md" style={{ flexDirection: 'row', gap: 12, padding: 10, opacity: busy ? 0.6 : 1 }}>
      <DishPhoto uri={candidate?.imageUrl} size={96} />
      <View style={{ flex: 1, minWidth: 0, gap: 6, paddingTop: 2 }}>
        {candidate ? (
          <Pressable
            trackId="events.dish.open"
            accessibilityRole="link"
            accessibilityLabel={dish.title}
            hitSlop={8}
            onPress={() => router.push(candidate.source === 'library' ? `/recipe/${candidate.id}` : `/hub/${candidate.id}`)}
          >
            {title}
          </Pressable>
        ) : (
          title
        )}
        {gone ? (
          <Text variant="caption" tone="muted">
            {t('events.menu.gone')}
          </Text>
        ) : null}
        {candidate ? (
          <Text variant="caption" tone="muted">
            {dishFactsText(dish, t)}
          </Text>
        ) : null}
        {judged && dish.diets.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {dish.diets.map((diet) => (
              <View key={diet} style={{ borderRadius: Radii.pill, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: colors.successSoft }}>
                <Text variant="caption" tone="success" weight="semibold">
                  {t(`recipe.variants.${diet}.label`)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {warnings.map((warning) => {
          const color = warning.serious ? colors.danger : colors.warning;
          return (
            <View key={warning.text} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
              <View style={{ paddingTop: 1 }}>
                <KitIcon icon={warning.serious ? 'alert-circle-outline' : 'warning-outline'} size={16} color={color} />
              </View>
              <Text variant="caption" weight="semibold" color={color} style={{ flex: 1 }}>
                {warning.text}
              </Text>
            </View>
          );
        })}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' }}>
          <Button
            variant="secondary"
            size="sm"
            icon="shuffle"
            trackId="events.dish.swap"
            busy={busy}
            accessibilityLabel={t('events.menu.swapDish', { dish: dish.title })}
            onPress={onSwap}
          >
            {t('events.menu.swap')}
          </Button>
          <IconButton icon="remove" label={t('events.menu.remove', { dish: dish.title })} trackId="events.dish.remove" disabled={busy} onPress={onRemove} />
        </View>
      </View>
    </Tile>
  );
}

function DishOutline() {
  return (
    <Tile size="md" style={{ flexDirection: 'row', gap: 12, padding: 10 }}>
      <Skeleton width={96} height={96} radius={16} />
      <View style={{ flex: 1, gap: 10, paddingTop: 4 }}>
        <Skeleton height={18} width="75%" />
        <Skeleton height={13} width="45%" />
        <Skeleton height={36} width={96} radius={12} style={{ marginTop: 'auto' }} />
      </View>
    </Tile>
  );
}

/** While the recipes are looked for: the menu's outline, with as many dishes as were asked for. */
export function FindingMenu({ event }: { event: CookEvent }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <View style={{ gap: 20 }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <KitIcon icon="sparkles-outline" size={18} color={colors.primaryText} />
        <Text variant="bodySmall" weight="semibold">
          {t('events.menu.finding')}
        </Text>
      </View>
      <SkeletonGroup label={t('events.menu.finding')}>
        <View style={{ gap: 24 }}>
          {EVENT_COURSES.filter((course) => event.courses[course] > 0).map((course) => (
            <View key={course} style={{ gap: 10 }}>
              <Text variant="h2">{courseName(course, t)}</Text>
              {Array.from({ length: event.courses[course] }, (_, index) => (
                <DishOutline key={index} />
              ))}
            </View>
          ))}
        </View>
      </SkeletonGroup>
    </View>
  );
}

export function EventSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup label={t('a11y.loading')}>
      <View style={{ gap: 10 }}>
        <Skeleton height={34} width="65%" radius={12} />
        <Skeleton height={15} width="50%" style={{ marginBottom: 12 }} />
        {[0, 1, 2, 3].map((index) => (
          <DishOutline key={index} />
        ))}
      </View>
    </SkeletonGroup>
  );
}
