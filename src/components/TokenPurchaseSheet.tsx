import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { SheetModal } from '@/components/SheetModal';
import { Text } from '@/components/ui/Text';
import { Tile, TileBadge } from '@/components/ui/Tile';
import { Radii } from '@/components/ui/tokens';
import { useTypography } from '@/hooks/useTypography';
import { CHROME_MAX_FONT_SCALE, announce } from '@/lib/a11y';
import { capturePaywallViewed, type PaywallTrigger } from '@/lib/analytics';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useProfile } from '@/hooks/useProfile';
import { useThemePreference } from '@/hooks/useThemePreference';
import {
  BEST_VALUE_PACK_ID,
  loadCreditPacks,
  packIsPurchasable,
  purchaseCreditPack,
  purchasesEnabled,
  type CreditPack,
} from '@/lib/purchases';
import { formatResetDate, nextFreeReset } from '@shared/lib/freeCreditsReset';
import { FREE_MONTHLY_EXTRACT_LIMIT } from '@shared/lib/quotas';

interface TokenPurchaseSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Where the person was when the credit sheet opened. */
  trigger?: PaywallTrigger;
  /**
   * There are no credits left: the sheet says so first, and when the free ones come back, so it is clear why it opened.
   */
  outOfCredits?: boolean;
  /** Refreshes the screen that is showing the balance. */
  onPurchased?: () => void;
}

export function TokenPurchaseSheet({
  visible,
  onClose,
  trigger = 'out_of_credits',
  outOfCredits = false,
  onPurchased,
}: TokenPurchaseSheetProps) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const { colors } = useThemePreference();
  const type = useTypography();
  const { refresh } = useProfile();
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const livePurchases = purchasesEnabled();

  useEffect(() => {
    if (!visible) return;
    capturePaywallViewed(trigger);
  }, [trigger, visible]);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    loadCreditPacks()
      .then(setPacks)
      .catch(() => setError(t('credits.loadFailed')))
      .finally(() => setLoading(false));
  }, [t, visible]);

  // Purchase/sync results appear below the packs without moving focus.
  useEffect(() => {
    if (message) announce(message, { liveRegion: true });
  }, [message]);

  useEffect(() => {
    if (error) announce(error, { liveRegion: true });
  }, [error]);

  async function handlePurchase(pack: CreditPack) {
    if (busyId) return;
    if (!packIsPurchasable(pack)) {
      if (livePurchases) setError(t('credits.purchaseFailed'));
      return;
    }
    setBusyId(pack.id);
    setError(null);
    setMessage(null);
    try {
      const result = await purchaseCreditPack(pack);
      if (result === 'cancelled') return;
      setMessage(t('credits.purchasePending'));
      await refresh();
      onPurchased?.();
      setTimeout(() => {
        void refresh();
        onPurchased?.();
      }, 1_500);
      setTimeout(() => {
        void refresh();
        onPurchased?.();
      }, 4_000);
    } catch {
      setError(t('credits.purchaseFailed'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SheetModal trackId="credits.sheet" visible={visible} onClose={onClose} title={t(outOfCredits ? 'web.credits.outTitle' : 'credits.buyTitle')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}
        showsVerticalScrollIndicator={false}
      >
        {outOfCredits ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              padding: 16,
              borderRadius: Radii.inner,
              backgroundColor: colors.accentSoft,
            }}
          >
            <Ionicons
              name="hourglass-outline"
              size={26}
              color={colors.accentText}
              accessible={false}
              importantForAccessibility="no"
            />
            <Text variant="body" weight="medium" color={colors.accentText} style={{ flex: 1, minWidth: 0 }}>
              {t('web.credits.outBody', {
                limit: FREE_MONTHLY_EXTRACT_LIMIT,
                date: formatResetDate(nextFreeReset(), language),
              })}
            </Text>
          </View>
        ) : null}
        <Text variant="bodySmall" tone="muted" style={{ marginBottom: 4 }}>
          {t('credits.buyHint')}
        </Text>

        {loading ? (
          <ActivityIndicator
            style={{ paddingVertical: 40 }}
            color={colors.primary}
            accessibilityLabel={t('a11y.loading')}
          />
        ) : (
          packs.map((pack) => {
            const featured = pack.id === BEST_VALUE_PACK_ID;
            const busy = busyId === pack.id;
            const packLabel = [
              t('credits.packRecipes', { count: pack.credits }),
              featured ? t('credits.bestValue') : null,
              t('credits.neverExpire'),
              pack.price,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <Tile
                key={pack.id}
                size="md"
                trackId="credits.pack.buy"
                onPress={() => void handlePurchase(pack)}
                disabled={Boolean(busyId) && !busy}
                accessibilityLabel={packLabel}
                accessibilityState={{ disabled: Boolean(busyId), busy }}
                style={[
                  { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 76 },
                  featured ? { borderWidth: 2, borderColor: colors.primary } : null,
                ]}
              >
                <View
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.accentSoft,
                  }}
                >
                  <Ionicons name="sparkles-outline" size={22} color={colors.accentText} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  {featured ? <TileBadge>{t('credits.bestValue')}</TileBadge> : null}
                  <Text variant="h3">{t('credits.packRecipes', { count: pack.credits })}</Text>
                  <Text variant="caption" tone="muted">
                    {t('credits.neverExpire')}
                  </Text>
                </View>
                {busy ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text
                    tone="primary"
                    maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                    style={{ ...type.font('display', 'bold'), fontSize: 20, lineHeight: 24, fontVariant: ['tabular-nums'] }}
                  >
                    {pack.price}
                  </Text>
                )}
              </Tile>
            );
          })
        )}

        <View accessibilityLiveRegion="polite">
          {message ? (
            <Text variant="bodySmall" weight="semibold" tone="primary">
              {message}
            </Text>
          ) : null}
          {error ? (
            <Text variant="bodySmall" tone="danger">
              {error}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </SheetModal>
  );
}
