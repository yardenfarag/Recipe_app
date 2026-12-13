import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { SheetModal } from '@/components/SheetModal';
import { FieldInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { logTap } from '@/lib/interactionLog';
import { ALLERGEN_KEYS, MAX_AVOID_ITEM_CHARS } from '@shared/lib/avoidList';
import { needName, needReach, needTitle } from '@shared/lib/events/eventView';
import { cleanNeeds, EVENT_DIETS, MAX_EVENT_NEEDS, needId } from '@shared/lib/events/needs';
import type { EventNeed } from '@shared/types/event';

type NeedsProps = { needs: EventNeed[]; people: number; onChange: (needs: EventNeed[]) => void };

/**
 * The allergies and diets of an event (PIN-223). Each one is for everyone, which is a rule for every dish, or for some
 * of the guests, who then have something in every course. An allergy is health information, so the tap log never says
 * which one it was.
 */
export function NeedsEditor({ needs, people, onChange }: NeedsProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [adding, setAdding] = useState(false);
  const most = people - 1;

  const change = (need: EventNeed, guests: number | null) => onChange(needs.map((one) => (needId(one) === needId(need) ? { ...one, guests } : one)));

  return (
    <View style={{ gap: 10 }}>
      {needs.map((need) => {
        const title = needTitle(need, t);
        return (
          <View key={needId(need)} style={{ gap: 10, padding: 12, paddingStart: 16, borderRadius: Radii.inner, backgroundColor: colors.backgroundElement }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="body" weight="semibold">
                  {title}
                </Text>
                <Text variant="caption" tone="muted">
                  {needReach(need, t)}
                </Text>
              </View>
              <IconButton
                icon="close"
                label={t('events.needs.remove', { need: title })}
                trackId="events.need.remove"
                onPress={() => onChange(needs.filter((one) => needId(one) !== needId(need)))}
              />
            </View>
            {most >= 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <SegmentedControl<'all' | 'some'>
                  label={t('events.needs.who', { need: title })}
                  value={need.guests == null ? 'all' : 'some'}
                  onChange={(who) => change(need, who === 'all' ? null : 1)}
                  options={[
                    { value: 'all', label: t('events.needs.all'), trackId: 'events.need.everyone' },
                    { value: 'some', label: t('events.needs.some'), trackId: 'events.need.some' },
                  ]}
                  style={{ backgroundColor: colors.backgroundSelected }}
                />
                {need.guests != null ? (
                  <Stepper
                    value={need.guests}
                    onChange={(guests) => change(need, guests)}
                    min={1}
                    max={most}
                    label={title}
                    decreaseLabel={t('events.needs.fewer', { need: title })}
                    increaseLabel={t('events.needs.more', { need: title })}
                    spokenValue={t('events.needs.guests', { count: need.guests })}
                    trackId="events.need.guests"
                    style={{ backgroundColor: colors.backgroundSelected }}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {needs.some((need) => need.guests != null) ? (
        <Text variant="caption" tone="muted">
          {t('events.needs.someHint')}
        </Text>
      ) : null}
      <Button variant="outline" icon="add" trackId="events.need.add" disabled={needs.length >= MAX_EVENT_NEEDS} onPress={() => setAdding(true)}>
        {t('events.needs.add')}
      </Button>
      <SheetModal
        visible={adding}
        onClose={() => setAdding(false)}
        title={t('events.needs.title')}
        trackId="events.needs"
        footer={
          <View style={{ padding: 16 }}>
            <Button size="lg" fullWidth trackId="events.need.done" onPress={() => setAdding(false)}>
              {t('events.needs.done')}
            </Button>
          </View>
        }
      >
        {adding ? <AddNeeds needs={needs} people={people} onChange={onChange} /> : null}
      </SheetModal>
    </View>
  );
}

/** Tick allergies and diets, or type an allergy that isn't in the list. Each starts as everyone's, the careful choice. */
function AddNeeds({ needs, people, onChange }: NeedsProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const has = (kind: EventNeed['kind'], key: string) => needs.some((need) => need.kind === kind && need.key === key);
  const full = needs.length >= MAX_EVENT_NEEDS;
  const toggle = (kind: 'allergy' | 'diet', key: string) =>
    onChange(has(kind, key) ? needs.filter((need) => !(need.kind === kind && need.key === key)) : cleanNeeds([...needs, { kind, key, guests: null }], people));

  function addTyped() {
    if (!draft.trim() || full) return;
    onChange(cleanNeeds([...needs, { kind: 'other', key: draft, guests: null }], people));
    setDraft('');
  }

  const chips = (kind: 'allergy' | 'diet', keys: readonly string[], name: (key: string) => string) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {keys.map((key) => (
        <Chip key={key} size="sm" trackId={`events.need.${kind}`} selected={has(kind, key)} disabled={full && !has(kind, key)} onPress={() => toggle(kind, key)}>
          {name(key)}
        </Chip>
      ))}
    </View>
  );

  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ gap: 24, padding: 20 }}>
      <Text variant="bodySmall" tone="muted">
        {t('events.setup.private')}
      </Text>
      <View style={{ gap: 10 }}>
        <Text variant="h3">{t('events.needs.allergies')}</Text>
        {chips('allergy', ALLERGEN_KEYS, (key) => t(`avoid.allergens.${key}`))}
      </View>
      <View style={{ gap: 10 }}>
        <Text variant="h3">{t('events.needs.diets')}</Text>
        {chips('diet', EVENT_DIETS, (key) => t(`recipe.variants.${key}.label`))}
      </View>
      <View style={{ gap: 10 }}>
        <Text variant="h3">{t('events.needs.other')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <FieldInput
            containerStyle={{ flex: 1 }}
            accessibilityLabel={t('events.needs.other')}
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_AVOID_ITEM_CHARS}
            returnKeyType="done"
            onSubmitEditing={() => {
              logTap('events.need.other_add.submit');
              addTyped();
            }}
          />
          <Button variant="secondary" trackId="events.need.other_add" disabled={!draft.trim() || full} onPress={addTyped}>
            {t('events.needs.otherAdd')}
          </Button>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {needs
            .filter((need) => need.kind === 'other')
            .map((need) => (
              <Chip
                key={needId(need)}
                size="sm"
                selected
                icon="close"
                trackId="events.need.other_remove"
                accessibilityLabel={t('a11y.removeItem', { item: need.key })}
                onPress={() => onChange(needs.filter((one) => needId(one) !== needId(need)))}
              >
                {needName(need, t)}
              </Chip>
            ))}
        </View>
      </View>
    </ScrollView>
  );
}
