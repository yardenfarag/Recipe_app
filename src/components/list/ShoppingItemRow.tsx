import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { MemberAvatar } from '@/components/household/HouseholdAvatar';
import { CheckSquare } from '@/components/ui/CheckSquare';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useThemePreference } from '@/hooks/useThemePreference';
import { CHROME_MAX_FONT_SCALE } from '@/lib/a11y';
import { haptics } from '@/lib/haptics';
import type { memberWhoAdded } from '@shared/lib/household';
import type { ShoppingLine } from '@shared/lib/shopping/lines';
import { originsText } from '@shared/lib/shopping/lineText';

/**
 * One line on the list (PIN-256), which may stand for several rows (ADR 057). Tap it to tick it off. Everything else (have at home, edit, remove) is behind the
 * one "more" button, also on a long press, so the name gets the width and is never cut short. Small lines about the
 * item (the amount, "From 3 recipes", "also listed") go under the name.
 */
export function ShoppingItemRow({
  line,
  amount,
  addedBy,
  onToggle,
  onMore,
  onCombine,
  onOriginals,
}: {
  line: ShoppingLine;
  amount: string | null;
  /** Someone else in the household who put this on the list. */
  addedBy: ReturnType<typeof memberWhoAdded>;
  onToggle: () => void;
  onMore: () => void;
  /** From the "also listed" badge, on a line that may be the same thing as another (line.alike). */
  onCombine: () => void;
  /** Opens the lines this one is made of. */
  onOriginals: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [pressed, setPressed] = useState(false);
  const duplicateText = line.alike.length > 0 ? t('list.alsoListed', { count: line.alike.length + 1 }) : null;
  const origins = originsText(line, t);
  const addedByText = addedBy ? t('household.addedBy', { name: addedBy.displayName }) : null;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}>
      <Pressable
        trackId="shopping_list.item.toggle"
        onPress={() => {
          haptics.tick();
          onToggle();
        }}
        onLongPress={onMore}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: line.checked }}
        accessibilityLabel={[line.name, amount, origins, addedByText, duplicateText].filter(Boolean).join(', ')}
        accessibilityActions={[
          { name: 'longpress', label: t('a11y.moreOptions') },
          ...(origins ? [{ name: 'originals', label: origins }] : []),
          ...(duplicateText ? [{ name: 'combine', label: t('list.combineOneLine') }] : []),
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'longpress') onMore();
          else if (event.nativeEvent.actionName === 'originals') onOriginals();
          else if (event.nativeEvent.actionName === 'combine') onCombine();
        }}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          alignSelf: 'stretch',
          paddingVertical: 10,
          paddingHorizontal: 8,
          borderRadius: 16,
          backgroundColor: pressed ? colors.backgroundElement : 'transparent',
        }}
      >
        <CheckSquare checked={line.checked} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              variant="bodySmall"
              weight="semibold"
              tone={line.checked ? 'muted' : 'default'}
              style={[{ flexShrink: 1 }, line.checked ? { textDecorationLine: 'line-through' } : null]}
            >
              {line.name}
            </Text>
            {addedBy && addedByText ? (
              <View accessibilityLabel={addedByText} accessibilityRole="image">
                <MemberAvatar member={addedBy} size={18} />
              </View>
            ) : null}
          </View>
          {amount ? (
            <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
              {amount}
            </Text>
          ) : null}
          {origins ? (
            <Pressable
              trackId="shopping_list.item.originals"
              onPress={onOriginals}
              hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
              accessibilityRole="button"
              style={{ alignSelf: 'flex-start', marginTop: 2 }}
            >
              <Text variant="caption" weight="semibold" tone="muted" style={{ textDecorationLine: 'underline' }}>
                {origins}
              </Text>
            </Pressable>
          ) : null}
          {duplicateText ? (
            <Pressable
              trackId="shopping_list.item.duplicate_badge"
              onPress={onCombine}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              style={{
                alignSelf: 'flex-start',
                marginTop: 4,
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 3,
                backgroundColor: colors.warningSoft,
              }}
            >
              <Text
                variant="caption"
                weight="bold"
                color={colors.warning}
                maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                style={{ fontSize: 12, lineHeight: 16 }}
              >
                {duplicateText}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
      <IconButton
        trackId="shopping_list.item.more"
        icon="ellipsis-horizontal"
        iconSize={20}
        label={t('list.itemMoreLabel', { name: line.name })}
        onPress={onMore}
      />
    </View>
  );
}
