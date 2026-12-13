import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { addDays, dayOfWeek, parsePlanDate, weekStartFor } from '@shared/lib/mealPlan/week';

const firstOfMonth = (day: string) => `${day.slice(0, 8)}01`;
const monthAfter = (first: string) => firstOfMonth(addDays(first, 31));
const monthBefore = (first: string) => firstOfMonth(addDays(first, -1));

/** The weeks of a month, with nulls for the days of the months around it. */
function weeksOf(first: string, weekStart: number): (string | null)[][] {
  const cells: (string | null)[] = Array.from({ length: (dayOfWeek(first) - weekStart + 7) % 7 }, () => null);
  for (let day = first; day.slice(0, 7) === first.slice(0, 7); day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
}

/**
 * A date, with a month to pick it from that opens under the field. Drawn by us, so it needs no native part and speaks
 * the app language: the phone's own picker would come in the phone's.
 */
export function DateField({
  label,
  value,
  min,
  error,
  language,
  onChange,
  trackId,
}: {
  label: string;
  /** "2026-12-18" */
  value: string;
  /** The first day that can be picked. */
  min?: string;
  error?: string;
  language: string;
  onChange: (day: string) => void;
  trackId: string;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(firstOfMonth(value));
  const weekStart = weekStartFor(language);
  const weeks = useMemo(() => weeksOf(month, weekStart), [month, weekStart]);
  const formats = useMemo(
    () => ({
      full: new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      month: new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }),
      weekday: new Intl.DateTimeFormat(language, { weekday: 'narrow' }),
    }),
    [language],
  );
  const shown = formats.full.format(parsePlanDate(value));
  // A Sunday, to name the days from.
  const weekdays = Array.from({ length: 7 }, (_, index) => formats.weekday.format(parsePlanDate(addDays('2026-11-01', weekStart + index))));

  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySmall" weight="semibold">
        {label}
      </Text>
      <Pressable
        trackId={`${trackId}.open`}
        onPress={() => {
          setMonth(firstOfMonth(value));
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityState={{ expanded: open }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 52,
          paddingHorizontal: 16,
          borderRadius: Radii.inner,
          borderWidth: open ? 1.5 : HAIRLINE,
          borderColor: error ? colors.danger : open ? colors.primary : colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <Text variant="body" style={{ flex: 1 }}>
          {shown}
        </Text>
        <KitIcon icon="calendar-outline" size={20} color={colors.textSecondary} />
      </Pressable>
      {error ? (
        <Text variant="caption" tone="danger" weight="medium" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {open ? (
        <View style={{ gap: 4, padding: 8, borderRadius: Radii.inner, backgroundColor: colors.backgroundElement }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton
              icon="chevron-back"
              label={t('events.setup.monthBefore')}
              trackId={`${trackId}.month_before`}
              disabled={min != null && month <= firstOfMonth(min)}
              onPress={() => setMonth(monthBefore(month))}
            />
            <Text variant="bodySmall" weight="semibold" align="center" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
              {formats.month.format(parsePlanDate(month))}
            </Text>
            <IconButton
              icon="chevron-forward"
              label={t('events.setup.monthAfter')}
              trackId={`${trackId}.month_after`}
              onPress={() => setMonth(monthAfter(month))}
            />
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row' }}>
            {weekdays.map((name, index) => (
              <Text key={index} variant="caption" tone="muted" weight="semibold" align="center" style={{ flex: 1 }}>
                {name}
              </Text>
            ))}
          </View>
          {weeks.map((week, row) => (
            <View key={row} style={{ flexDirection: 'row' }}>
              {week.map((day, column) => {
                if (!day) return <View key={column} style={{ flex: 1 }} />;
                const on = day === value;
                const off = min != null && day < min;
                return (
                  <Pressable
                    key={column}
                    trackId={`${trackId}.day`}
                    disabled={off}
                    onPress={() => {
                      onChange(day);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={formats.full.format(parsePlanDate(day))}
                    accessibilityState={{ selected: on, disabled: off }}
                    style={{ flex: 1, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: on ? colors.primary : 'transparent',
                      }}
                    >
                      <Text variant="bodySmall" weight="semibold" align="center" color={on ? colors.onPrimary : colors.text}>
                        {Number(day.slice(8))}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
