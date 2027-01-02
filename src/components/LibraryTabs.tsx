import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View, type ImageStyle } from 'react-native';

import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useCoverSource } from '@/hooks/useCoverSource';
import { useHomeCounts } from '@/hooks/useHomeCounts';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { recipeImageSource } from '@/lib/recipeImageSource';
import { roundedHubCount } from '@shared/lib/hubFilters';

/**
 * The My Library / Hub switch (PIN-226): two large buttons, the one you are in filled with the theme colour. My
 * Library says how many recipes you have; the Hub how many there are to try, with photos of two of them.
 *
 * Each side keeps its own screen and address (/ and /hub), so Hub links still open the Hub. Both screens put it right
 * under the TopBar at the top of the list, so it stays in place when you switch while the tab bar's slide
 * (app-tabs.tsx) moves the content.
 */
export function LibraryTabs({ current, recipeCount }: { current: 'library' | 'hub'; recipeCount: number | null }) {
  const { t } = useTranslation();
  const type = useTypography();
  const { colors } = useThemePreference();
  const { recipes, hub } = useHomeCounts(useAuth().user?.id, recipeCount);
  const rounded = hub && hub.count > 0 ? roundedHubCount(hub.count) : null;
  const number = rounded ? new Intl.NumberFormat(type.language).format(rounded.number) : '';

  const sides = [
    {
      value: 'library' as const,
      title: t('plan.libraryTabs.mine'),
      line: recipes == null ? null : t('library.recipeCount', { count: recipes }),
      photos: [],
      href: '/' as const,
      trackId: 'library.tab.mine',
    },
    {
      value: 'hub' as const,
      title: t('tabs.hub'),
      line: rounded ? t(rounded.more ? 'home.toTryMore' : 'home.toTry', { number }) : null,
      photos: hub?.photos ?? [],
      href: '/hub' as const,
      trackId: 'library.tab.hub',
    },
  ];

  return (
    <View accessibilityRole="tablist" accessibilityLabel={t('home.switchLabel')} style={{ flexDirection: 'row', gap: 10 }}>
      {sides.map((side) => {
        const on = side.value === current;
        return (
          <Pressable
            key={side.value}
            trackId={side.trackId}
            onPress={() => {
              if (!on) router.navigate(side.href);
            }}
            accessibilityRole="tab"
            accessibilityLabel={[side.title, side.line].filter(Boolean).join(', ')}
            accessibilityState={{ selected: on }}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: 72,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingStart: 16,
              paddingEnd: 12,
              paddingVertical: 10,
              borderRadius: 22,
              borderWidth: HAIRLINE,
              borderColor: on ? colors.primary : colors.backgroundSelected,
              backgroundColor: on ? colors.primary : pressed ? colors.backgroundElement : colors.surface,
            })}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                color={on ? colors.onPrimary : colors.text}
                style={{
                  ...type.font('display', 'bold'),
                  fontSize: 18,
                  lineHeight: type.rtl ? 26 : 23,
                  letterSpacing: type.tracking(-0.02, 18),
                }}
              >
                {side.title}
              </Text>
              {/* A space holds the line while the number is on its way, so the words don't jump. */}
              <Text
                numberOfLines={1}
                color={on ? colors.onPrimary : colors.textSecondary}
                style={{ ...type.font('body', 'medium'), fontSize: 13, lineHeight: 18, marginTop: 2, fontVariant: ['tabular-nums'] }}
              >
                {side.line ?? '\u00a0'}
              </Text>
            </View>
            {side.photos.length > 0 ? (
              <View
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                style={{ flexDirection: 'row', flexShrink: 0 }}
              >
                {side.photos.map((url, index) => (
                  <HubPhoto
                    key={url}
                    url={url}
                    style={{
                      borderColor: on ? colors.primary : colors.surface,
                      backgroundColor: colors.backgroundElement,
                      marginStart: index > 0 ? -14 : 0,
                    }}
                  />
                ))}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** One of the Hub's two small round photos. */
function HubPhoto({ url, style }: { url: string; style: ImageStyle }) {
  const { source, onError } = useCoverSource(url, 'dot');
  return (
    <Image
      source={source ? recipeImageSource(source) : null}
      contentFit="cover"
      onError={onError}
      style={[{ width: 30, height: 30, borderRadius: 15, borderWidth: 2 }, style]}
    />
  );
}
