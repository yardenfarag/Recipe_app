import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { EVENT_GUTTER } from '@/components/events/parts';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/States';

/** An events page under the stack header: it scrolls, with an optional bar that stays at the bottom. */
export function EventPage({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: EVENT_GUTTER, paddingTop: 8, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {bar}
    </Screen>
  );
}

const Middle = ({ children }: { children: ReactNode }) => <View style={{ flex: 1, justifyContent: 'center' }}>{children}</View>;

export function EventsFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <EventPage>
      <Middle>
        <ErrorState title={t('events.loadFailed')} trackId="events.load_error" onRetry={onRetry} />
      </Middle>
    </EventPage>
  );
}

/** An event that was deleted, or somebody else's. */
export function EventMissing() {
  const { t } = useTranslation();
  return (
    <EventPage>
      <Middle>
        <EmptyState
          icon="search-outline"
          title={t('events.notFound')}
          action={
            <Button trackId="events.missing.all" onPress={() => router.dismissTo('/events')}>
              {t('events.all')}
            </Button>
          }
        />
      </Middle>
    </EventPage>
  );
}
