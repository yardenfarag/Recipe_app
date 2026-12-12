import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon, type IconName } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';

/**
 * Nothing here yet (PIN-197): what this place is for, the one button that fills it, and maybe a quieter second way.
 * Never without a button, unless the thing to use is right there on the screen. The web's is in
 * web/components/ui/States.tsx.
 *
 *   <EmptyState
 *     icon="basket-outline"
 *     title={t('list.emptyTitle')}
 *     body={t('web.list.emptyBody')}
 *     action={<Button trackId="…" onPress={…}>{t('list.fromRecipesTitle')}</Button>}
 *     second={<Button variant="link" trackId="…" onPress={…}>{t('states.fromPlan')}</Button>}
 *   />
 */
export function EmptyState({
  icon,
  title,
  body,
  action,
  second,
  style,
}: {
  /** An Ionicons name, or something drawn such as the cookie mark. */
  icon: IconName | ReactNode;
  title: string;
  body?: string;
  /** The main button. */
  action?: ReactNode;
  /** One quieter option: a `link` button. */
  second?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useThemePreference();
  return (
    <StateTile
      icon={typeof icon === 'string' ? <KitIcon icon={icon as IconName} color={colors.primaryText} size={30} /> : icon}
      iconBackground={colors.primarySoft}
      title={title}
      body={body}
      action={action}
      second={second}
      style={style}
    />
  );
}

/**
 * Something failed to load. Says so and offers to try again; `second` is another way out, like "Back to your
 * Library". Read out when it appears.
 */
export function ErrorState({
  title,
  body,
  onRetry,
  trackId,
  second,
  style,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  /** Activity-log id prefix (ADR 020): the button logs `<trackId>.retry`. */
  trackId: string;
  second?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const heading = title ?? t('web.errorTitle');
  const line = body ?? t('web.errorBody');
  useEffect(() => {
    announce(`${heading}. ${line}`);
  }, [heading, line]);
  return (
    <StateTile
      icon={<KitIcon icon="cloud-offline-outline" color={colors.danger} size={30} />}
      iconBackground={colors.dangerSoft}
      title={heading}
      body={line}
      action={
        onRetry ? (
          <Button variant="secondary" icon="refresh" trackId={`${trackId}.retry`} onPress={onRetry}>
            {t('common.tryAgainAction')}
          </Button>
        ) : undefined
      }
      second={second}
      style={style}
    />
  );
}

function StateTile({
  icon,
  iconBackground,
  title,
  body,
  action,
  second,
  style,
}: {
  icon: ReactNode;
  iconBackground: string;
  title: string;
  body?: string;
  action?: ReactNode;
  second?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tile style={[{ alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingVertical: 32 }, style]}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 64,
          height: 64,
          marginBottom: 4,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: iconBackground,
        }}
      >
        {icon}
      </View>
      <Text variant="h2" align="center">
        {title}
      </Text>
      {body ? (
        <Text variant="bodySmall" tone="muted" align="center">
          {body}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: 8, maxWidth: '100%' }}>{action}</View> : null}
      {second}
    </Tile>
  );
}
