import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { PinchLogo } from '@/components/ui/PinchLogo';
import { Text } from '@/components/ui/Text';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { completeOAuthFromCallbackUrl } from '@/lib/supabase/auth';

const CALLBACK_WAIT_MS = 4_000;

/** Finishes Google OAuth when pinch://auth-callback opens the app (see src/lib/googleAuthSession.ts). */
export default function AuthCallbackScreen() {
  const { t } = useTranslation();
  const callbackUrl = Linking.useLinkingURL();
  const { colors } = useThemePreference();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let waitTimer: ReturnType<typeof setTimeout> | undefined;

    async function finishSignIn(url: string) {
      try {
        await completeOAuthFromCallbackUrl(url);
        if (!active) return;
        router.dismissTo('/');
      } catch (err) {
        if (active) {
          const message = err instanceof Error ? err.message : t('auth.callbackFailed');
          setError(message);
          announce(message);
        }
      }
    }

    if (callbackUrl) {
      void finishSignIn(callbackUrl);
      return () => {
        active = false;
      };
    }

    waitTimer = setTimeout(() => {
      if (!active) return;
      void (async () => {
        const initial = await Linking.getInitialURL();
        if (!active) return;
        if (initial) {
          await finishSignIn(initial);
          return;
        }
        setError(t('auth.callbackMissing'));
        announce(t('auth.callbackMissing'));
      })();
    }, CALLBACK_WAIT_MS);

    return () => {
      active = false;
      if (waitTimer) clearTimeout(waitTimer);
    };
  }, [callbackUrl, t]);

  return (
    <SafeAreaView style={{ flex: 1, paddingHorizontal: 20, backgroundColor: colors.background }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 }}>
        <PinchLogo />
        {!error ? (
          <>
            <View accessible={false} importantForAccessibility="no-hide-descendants">
              <ActivityIndicator color={colors.primary} size="large" />
            </View>
            <Text tone="muted" align="center" accessibilityLiveRegion="polite">
              {t('auth.callbackFinishing')}
            </Text>
          </>
        ) : (
          <>
            <Text tone="danger" align="center" accessibilityRole="alert">
              {error}
            </Text>
            <Button size="lg" style={{ alignSelf: 'center' }} trackId="auth_callback.back_to_sign_in" onPress={() => router.replace('/auth')}>
              {t('auth.backToSignIn')}
            </Button>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
