import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useEvents } from '@/hooks/useEvents';
import { useThemePreference } from '@/hooks/useThemePreference';
import { eventsCardHidden, hideEventsCard } from '@/lib/events/eventsCardFlag';
import { countdownText, eventSizeText, splitEvents } from '@shared/lib/events/eventView';
import { toPlanDate } from '@shared/lib/mealPlan/week';

/**
 * "Cooking for guests?" in the Library (PIN-223), under the chips. With an event coming up it counts down to it, and
 * shows even if the invitation was hidden before: then it's the way back to the menu. Events need an account.
 */
export function EventsCard() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { user } = useAuth();
  const { events, failed } = useEvents();
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void eventsCardHidden().then((value) => !cancelled && setHidden(value));
    return () => {
      cancelled = true;
    };
  }, []);

  // Nothing until the answer is in, so the card doesn't change its words under a finger.
  if (!user || hidden == null || (events == null && !failed)) return null;
  const today = toPlanDate(new Date());
  const next = splitEvents(events ?? [], today).upcoming[0];
  if (!next && hidden) return null;
  const title = next ? countdownText(next, today, t) : t('events.card.title');
  const line = next ? eventSizeText(next, t) : t('events.card.body');
  return (
    <View>
      <Tile
        size="md"
        trackId={next ? 'library.events.open_next' : 'library.events.open'}
        accessibilityLabel={`${title}, ${line}`}
        onPress={() => router.push(next ? `/events/${next.id}` : events && events.length > 0 ? '/events' : '/events/new')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingEnd: next ? 16 : 60 }}
      >
        <View style={{ width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
          <KitIcon icon="people-outline" size={22} color={colors.primaryText} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="body" weight="bold">
            {title}
          </Text>
          <Text variant="caption" tone="muted">
            {line}
          </Text>
        </View>
        {next ? <KitIcon icon="chevron-forward" size={18} color={colors.textSecondary} /> : null}
      </Tile>
      {next ? null : (
        // Beside the tile, not in it, so a screen reader finds both buttons.
        <View style={{ position: 'absolute', end: 8, top: 0, bottom: 0, justifyContent: 'center' }}>
          <IconButton
            icon="close"
            iconSize={20}
            label={t('events.card.hide')}
            trackId="library.events.hide"
            onPress={() => {
              setHidden(true);
              void hideEventsCard();
            }}
          />
        </View>
      )}
    </View>
  );
}
