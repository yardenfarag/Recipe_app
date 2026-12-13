import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { EventPage, EventsFailed } from '@/components/events/EventPage';
import { PlanSkeleton } from '@/components/PageSkeletons';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useEvents } from '@/hooks/useEvents';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { eventDateText, eventSizeText, splitEvents } from '@shared/lib/events/eventView';
import { parsePlanDate, toPlanDate } from '@shared/lib/mealPlan/week';
import type { CookEvent } from '@shared/types/event';

/** "Cooking for guests" (PIN-223): the events coming up and the ones that have been. */
export default function EventsScreen() {
  const { t } = useTranslation();
  const { events, failed, retry } = useEvents();
  if (failed) return <EventsFailed onRetry={retry} />;
  if (events == null) {
    return (
      <EventPage>
        <PlanSkeleton />
      </EventPage>
    );
  }

  const { upcoming, past } = splitEvents(events, toPlanDate(new Date()));
  const plan = (fullWidth: boolean) => (
    <Button trackId="events.plan" icon="add" size="lg" fullWidth={fullWidth} onPress={() => router.push('/events/new')}>
      {t('events.plan')}
    </Button>
  );
  if (events.length === 0) {
    return (
      <EventPage>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState icon="people-outline" title={t('events.empty.title')} body={t('events.empty.body')} action={plan(false)} />
        </View>
      </EventPage>
    );
  }
  return (
    <EventPage>
      <View style={{ gap: 24 }}>
        {plan(true)}
        <EventList label={t('events.upcoming')} events={upcoming} />
        <EventList label={t('events.past')} events={past} quiet />
      </View>
    </EventPage>
  );
}

function EventList({ label, events, quiet = false }: { label: string; events: CookEvent[]; quiet?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language } = useLanguagePreference();
  const today = toPlanDate(new Date());
  if (events.length === 0) return null;
  const month = new Intl.DateTimeFormat(language, { month: 'short' });
  const tint = quiet ? colors.textSecondary : colors.primaryText;
  return (
    <View style={{ gap: 10 }}>
      <TileLabel accessibilityRole="header">{label}</TileLabel>
      {events.map((event) => {
        const day = parsePlanDate(event.date);
        return (
          <Tile
            key={event.id}
            size="md"
            trackId="events.open"
            onPress={() => router.push(`/events/${event.id}`)}
            accessibilityLabel={[event.name, eventDateText(event.date, language, today), eventSizeText(event, t)].join(', ')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 }}
          >
            <View
              style={{
                width: 60,
                height: 60,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: quiet ? colors.backgroundElement : colors.primarySoft,
              }}
            >
              <Text variant="h2" align="center" color={tint} accessibilityRole="text" style={{ lineHeight: 26 }}>
                {day.getDate()}
              </Text>
              <Text variant="caption" weight="semibold" align="center" color={tint} style={{ lineHeight: 16 }}>
                {month.format(day)}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text variant="h3" accessibilityRole="text">
                {event.name}
              </Text>
              <Text variant="caption" tone="muted">
                {eventDateText(event.date, language, today)}
              </Text>
              <Text variant="caption" tone="muted">
                {eventSizeText(event, t)}
              </Text>
            </View>
            <KitIcon icon="chevron-forward" size={18} color={colors.textSecondary} />
          </Tile>
        );
      })}
    </View>
  );
}
