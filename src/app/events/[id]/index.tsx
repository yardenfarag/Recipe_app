import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AddDishSheet } from '@/components/events/AddDishSheet';
import { DishRow, EventSkeleton, FindingMenu, MenuRemarks } from '@/components/events/EventMenu';
import { EventMissing, EventPage, EventsFailed } from '@/components/events/EventPage';
import { BottomBar } from '@/components/events/parts';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useEvent } from '@/hooks/useEvents';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { captureEventMenuMade } from '@/lib/analytics';
import { askConfirm } from '@/lib/dialog';
import { courseName, eventDateText, eventSizeText, isDishGone } from '@shared/lib/events/eventView';
import type { MenuDish } from '@shared/lib/events/menu';
import { toPlanDate } from '@shared/lib/mealPlan/week';
import { showToast } from '@shared/lib/toast';

/**
 * The menu of an event (PIN-223): the dishes by course, how much of each to make, and why they work for these guests.
 * Any dish can be swapped or taken out, and the host can add their own. `fill`, set by the form, finds the recipes.
 */
export default function EventScreen() {
  const { t } = useTranslation();
  const { id, fill: toFill } = useLocalSearchParams<{ id: string; fill?: string }>();
  const { language } = useLanguagePreference();
  const { store, event, loading, failed, retry, view, recipes, reading, recipesFailed, retryRecipes, host } = useEvent(id);
  const [finding, setFinding] = useState(Boolean(toFill));
  const [findFailed, setFindFailed] = useState(false);
  /** A search came back, so an empty menu means nothing fits. */
  const [searched, setSearched] = useState(false);
  const [busyDishes, setBusyDishes] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);

  const fill = useCallback(
    async (again: boolean) => {
      if (!store) return;
      setFinding(true);
      setFindFailed(false);
      try {
        const { added, missing } = await store.fill(id, await host(), { again });
        setSearched(true);
        captureEventMenuMade({ dishes: added, missing: missing.length, again });
      } catch {
        setFindFailed(true);
        if ((store.find(id)?.dishes.length ?? 0) > 0) showToast(t('events.menu.findFailed'), 'error');
      } finally {
        setFinding(false);
      }
    },
    [host, id, store, t],
  );

  // Straight from the form: find the recipes once for each time it was sent.
  const filledFor = useRef<string | null>(null);
  const eventReady = event != null;
  useEffect(() => {
    if (!toFill || filledFor.current === toFill || !eventReady) return;
    filledFor.current = toFill;
    void fill(false);
  }, [eventReady, fill, toFill]);

  if (failed) return <EventsFailed onRetry={retry} />;
  if (loading) {
    return (
      <EventPage>
        <EventSkeleton />
      </EventPage>
    );
  }
  if (!event) return <EventMissing />;

  const empty = event.dishes.length === 0;
  const judged = !reading && !recipesFailed;
  const pickedByPinch = event.dishes.some((dish) => !dish.addedByHost);
  const short = view.warnings.some((warning) => warning.key === 'short');

  async function swap(dish: MenuDish) {
    if (!store) return;
    setBusyDishes((busy) => new Set(busy).add(dish.id));
    try {
      if (!(await store.swap(id, dish.id, await host()))) showToast(t('events.menu.swapNone'));
    } catch {
      showToast(t('events.menu.swapFailed'), 'error');
    } finally {
      setBusyDishes((busy) => new Set([...busy].filter((other) => other !== dish.id)));
    }
  }

  function remove(dish: MenuDish) {
    store?.removeDish(id, dish.id).catch(() => showToast(t('events.menu.removeFailed'), 'error'));
  }

  async function deleteEvent(name: string) {
    const sure = await askConfirm({
      title: t('events.menu.deleteTitle', { name }),
      message: t('events.menu.deleteBody'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (!sure) return;
    // Leave first: the page of a deleted event says it is gone.
    router.dismissTo('/events');
    store?.remove(id).catch(() => showToast(t('events.menu.deleteFailed'), 'error'));
  }

  const editButton = (
    <Button variant="outline" icon="create-outline" trackId="events.edit" onPress={() => router.push(`/events/${id}/edit`)}>
      {t('events.setup.edit')}
    </Button>
  );
  const addButton = (variant: 'outline' | 'ghost') => (
    <Button variant={variant} icon="add" trackId="events.add_recipe" onPress={() => setAdding(true)}>
      {t('events.menu.addOwn')}
    </Button>
  );

  return (
    <>
      <EventPage
        bar={
          empty || finding ? undefined : (
            <BottomBar>
              <IconButton variant="tile" icon="share-outline" label={t('events.share.title')} trackId="events.open_share" onPress={() => router.push(`/events/${id}/share`)} />
              <View style={{ flex: 1 }}>
                <Button icon="cart-outline" fullWidth trackId="events.open_list" onPress={() => router.push(`/events/${id}/list`)}>
                  {t('events.list.see')}
                </Button>
              </View>
            </BottomBar>
          )
        }
      >
        <View style={{ gap: 4, marginBottom: 20 }}>
          <Text variant="h1">{event.name}</Text>
          <Text variant="bodySmall" tone="muted">
            {`${eventDateText(event.date, language, toPlanDate(new Date()))}, ${eventSizeText({ people: event.people, dishes: [] }, t)}`}
          </Text>
        </View>

        {finding ? (
          <FindingMenu event={event} />
        ) : empty ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            {findFailed ? (
              <ErrorState title={t('events.menu.findFailed')} trackId="events.find_error" onRetry={() => void fill(false)} second={addButton('ghost')} />
            ) : (
              <EmptyState
                icon="restaurant-outline"
                title={t('events.menu.emptyTitle')}
                body={searched ? t('events.menu.noneFit') : t('events.menu.emptyBody')}
                action={
                  searched ? (
                    editButton
                  ) : (
                    <Button icon="sparkles-outline" trackId="events.suggest" onPress={() => void fill(false)}>
                      {t('events.setup.suggest')}
                    </Button>
                  )
                }
                second={addButton('ghost')}
              />
            )}
          </View>
        ) : (
          <View style={{ gap: 24 }}>
            {recipesFailed ? (
              <ErrorState title={t('library.refreshFailed')} trackId="events.recipes_error" onRetry={retryRecipes} />
            ) : judged && view.warnings.length + view.notes.length > 0 ? (
              <View style={{ gap: 12 }}>
                <MenuRemarks view={view} />
              </View>
            ) : null}

            {view.courses.map(({ course, dishes }) => (
              <View key={course} style={{ gap: 10 }}>
                <Text variant="h2">{courseName(course, t)}</Text>
                {dishes.map((dish) => (
                  <DishRow
                    key={dish.id}
                    dish={dish}
                    gone={isDishGone(dish, event, judged)}
                    judged={judged}
                    busy={busyDishes.has(dish.id)}
                    onSwap={() => void swap(dish)}
                    onRemove={() => remove(dish)}
                  />
                ))}
              </View>
            ))}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {short ? (
                <Button variant="secondary" icon="sparkles-outline" trackId="events.find_more" onPress={() => void fill(false)}>
                  {t('events.menu.more')}
                </Button>
              ) : null}
              {addButton('outline')}
              {pickedByPinch ? (
                <Button variant="outline" icon="shuffle" trackId="events.suggest_again" onPress={() => void fill(true)}>
                  {t('events.menu.again')}
                </Button>
              ) : null}
              {editButton}
            </View>
          </View>
        )}

        {finding ? null : (
          <Button variant="link" trackId="events.delete" style={{ alignSelf: 'center', marginTop: 20 }} onPress={() => void deleteEvent(event.name)}>
            <Text variant="bodySmall" weight="semibold" tone="danger">
              {t('events.menu.delete')}
            </Text>
          </Button>
        )}
      </EventPage>
      <AddDishSheet
        visible={adding}
        onClose={() => setAdding(false)}
        recipes={recipes}
        language={language}
        onAdd={(course, recipe) => {
          store?.add(id, course, recipe, language).catch(() => showToast(t('events.menu.addFailed'), 'error'));
        }}
      />
    </>
  );
}
