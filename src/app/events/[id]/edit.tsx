import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { EventForm } from '@/components/events/EventForm';
import { EventMissing, EventPage, EventsFailed } from '@/components/events/EventPage';
import { TilesSkeleton } from '@/components/PageSkeletons';
import { Screen } from '@/components/Screen';
import { useEvents } from '@/hooks/useEvents';
import { changesMenu, detailsOf } from '@shared/lib/events/eventView';
import type { EventDetails } from '@shared/types/event';

/** The same form for an event that is there. Back on the menu, dishes that no longer fit make way for others. */
export default function EditEventScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, events, failed, retry } = useEvents();
  const event = events?.find((one) => one.id === id);

  async function save(details: EventDetails) {
    if (!store || !event) return;
    const refill = changesMenu(event, details);
    await store.update(id, details);
    // Back to the menu under this page, which then looks for what is missing.
    router.dismissTo({ pathname: '/events/[id]', params: refill ? { id, fill: String(Date.now()) } : { id } });
  }

  if (failed) return <EventsFailed onRetry={retry} />;
  if (events == null) {
    return (
      <EventPage>
        <TilesSkeleton tiles={3} />
      </EventPage>
    );
  }
  if (!event) return <EventMissing />;
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <EventForm start={detailsOf(event)} submitLabel={t('events.setup.save')} trackId="events.save" pastDateAllowed onSubmit={save} />
    </Screen>
  );
}
