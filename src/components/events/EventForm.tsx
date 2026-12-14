import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { DateField } from '@/components/events/DateField';
import { NeedsEditor } from '@/components/events/NeedsEditor';
import { BottomBar, EVENT_GUTTER, FormTile } from '@/components/events/parts';
import { TextField } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { saveFailedText } from '@/lib/failureText';
import { applianceNameKey } from '@shared/lib/applianceDisplay';
import { courseName, defaultEventName, dishCount, EVENT_APPLIANCES } from '@shared/lib/events/eventView';
import { cleanNeeds, MAX_EVENT_PEOPLE } from '@shared/lib/events/needs';
import { toPlanDate } from '@shared/lib/mealPlan/week';
import { showToast } from '@shared/lib/toast';
import { EVENT_COURSES, type EventDetails } from '@shared/types/event';

const MAX_NAME = 60;

/**
 * What the host tells Pinch about an event (PIN-223), for a new one and for changing one. It comes filled in, so most
 * people only touch the number of guests. Saving is the one action; the button says what it leads to.
 */
export function EventForm({
  start,
  submitLabel,
  trackId,
  pastDateAllowed = false,
  onSubmit,
}: {
  start: EventDetails;
  submitLabel: string;
  trackId: string;
  /** Changing an event that has already been keeps its date. */
  pastDateAllowed?: boolean;
  onSubmit: (details: EventDetails) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const [details, setDetails] = useState(start);
  const [busy, setBusy] = useState(false);
  const today = toPlanDate(new Date());
  const set = (patch: Partial<EventDetails>) => setDetails((current) => ({ ...current, ...patch }));

  const total = dishCount(details);
  // The form can stay open past midnight.
  const dateWrong = !pastDateAllowed && details.date < today;
  const usualName = defaultEventName(details.date, language, t);

  async function submit() {
    if (busy || dateWrong || total === 0) return;
    setBusy(true);
    try {
      await onSubmit({
        ...details,
        name: (details.name.trim() || usualName).slice(0, MAX_NAME),
        // "Some guests" can have become all of them.
        needs: cleanNeeds(details.needs, details.people),
      });
    } catch (err) {
      showToast(saveFailedText(err, t, t('events.setup.failed')), 'error');
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 16, paddingHorizontal: EVENT_GUTTER, paddingTop: 12, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <Text variant="bodySmall" tone="muted">
          {t('events.setup.private')}
        </Text>
        <FormTile title={t('events.setup.event')}>
          <TextField label={t('events.setup.name')} value={details.name} maxLength={MAX_NAME} placeholder={usualName} onChangeText={(name) => set({ name })} />
          <DateField
            label={t('events.setup.date')}
            value={details.date}
            min={pastDateAllowed ? undefined : today}
            error={dateWrong ? t('events.setup.datePast') : undefined}
            language={language}
            onChange={(date) => set({ date })}
            trackId="events.date"
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="body" weight="semibold">
                {t('events.setup.people')}
              </Text>
              <Text variant="caption" tone="muted">
                {t('events.setup.peopleHint', { max: MAX_EVENT_PEOPLE })}
              </Text>
            </View>
            <Stepper
              value={details.people}
              onChange={(people) => set({ people })}
              min={1}
              max={MAX_EVENT_PEOPLE}
              label={t('events.setup.people')}
              decreaseLabel={t('events.setup.fewerPeople')}
              increaseLabel={t('events.setup.morePeople')}
              spokenValue={t('events.people', { count: details.people })}
              trackId="events.people"
            />
          </View>
        </FormTile>

        <FormTile title={t('events.needs.title')} hint={t('events.needs.hint')}>
          <NeedsEditor needs={details.needs} people={details.people} onChange={(needs) => set({ needs })} />
        </FormTile>

        <FormTile title={t('events.setup.serve')}>
          <View style={{ gap: 8 }}>
            {EVENT_COURSES.map((course) => {
              const name = courseName(course, t);
              return (
                <View key={course} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                  <Text variant="body" weight="semibold" tone={details.courses[course] === 0 ? 'muted' : 'default'} style={{ flex: 1 }}>
                    {name}
                  </Text>
                  <Stepper
                    value={details.courses[course]}
                    onChange={(count) => set({ courses: { ...details.courses, [course]: count } })}
                    min={0}
                    max={6}
                    label={name}
                    decreaseLabel={t('events.setup.fewer', { course: name })}
                    increaseLabel={t('events.setup.more', { course: name })}
                    spokenValue={t('events.dishes', { count: details.courses[course] })}
                    trackId={`events.course.${course}`}
                  />
                </View>
              );
            })}
          </View>
          {total === 0 ? (
            <Text variant="caption" tone="danger" weight="medium" accessibilityLiveRegion="polite">
              {t('events.setup.noDishes')}
            </Text>
          ) : null}
        </FormTile>

        <FormTile title={t('events.setup.kitchen')} hint={t('events.setup.kitchenHint')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {EVENT_APPLIANCES.map((key) => {
              const there = !details.missingAppliances.includes(key);
              return (
                <Chip
                  key={key}
                  size="sm"
                  selected={there}
                  trackId={`events.appliance.${key}`}
                  onPress={() =>
                    set({ missingAppliances: there ? [...details.missingAppliances, key] : details.missingAppliances.filter((one) => one !== key) })
                  }
                >
                  {t(applianceNameKey(key))}
                </Chip>
              );
            })}
          </View>
        </FormTile>
      </ScrollView>
      <BottomBar>
        <Button size="lg" trackId={trackId} busy={busy} disabled={total === 0 || dateWrong} onPress={() => void submit()} style={{ flex: 1 }}>
          {submitLabel}
        </Button>
      </BottomBar>
    </View>
  );
}
