import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EventForm } from '@/components/events/EventForm';
import { EventPage } from '@/components/events/EventPage';
import { TilesSkeleton } from '@/components/PageSkeletons';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/hooks/useAuth';
import { useEvents } from '@/hooks/useEvents';
import { useOwnedAppliances } from '@/hooks/useOwnedAppliances';
import { captureEventCreated } from '@/lib/analytics';
import { dishCount, newEventDetails } from '@shared/lib/events/eventView';
import type { KitchenProfile } from '@shared/lib/kitchenProfile';
import { toPlanDate } from '@shared/lib/mealPlan/week';
import { fetchCloudKitchenProfile } from '@shared/lib/supabase/kitchen';
import type { EventDetails } from '@shared/types/event';

/** A new event (PIN-223), filled in from the host's own kitchen: they eat too. */
export default function NewEventScreen() {
  const { t } = useTranslation();
  const userId = useAuth().user?.id;
  const { store } = useEvents();
  const { kitchen: appliances } = useOwnedAppliances();
  const [kitchen, setKitchen] = useState<KitchenProfile | null | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Without it the form starts with no allergies, which the host can see and add.
    fetchCloudKitchenProfile(userId).then(
      (profile) => !cancelled && setKitchen(profile),
      () => !cancelled && setKitchen(null),
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function create(details: EventDetails) {
    if (!store) return;
    const id = await store.create(details);
    captureEventCreated({ people: details.people, dishes: dishCount(details), needs: details.needs.length });
    router.replace({ pathname: '/events/[id]', params: { id, fill: '1' } });
  }

  if (kitchen === undefined) {
    return (
      <EventPage>
        <TilesSkeleton tiles={3} />
      </EventPage>
    );
  }
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <EventForm start={newEventDetails(toPlanDate(new Date()), kitchen, appliances)} submitLabel={t('events.setup.suggest')} trackId="events.suggest" onSubmit={create} />
    </Screen>
  );
}
