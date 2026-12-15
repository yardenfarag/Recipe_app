import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { SharedVersionNote } from '@/components/recipe/SharedVersionNote';
import { SettingsSwitchRow } from '@/components/SettingsSwitchRow';
import { SheetModal } from '@/components/SheetModal';
import { TextField } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Skeleton, SkeletonGroup } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useSuggestedDisplayName } from '@/hooks/useSuggestedDisplayName';
import { announce } from '@/lib/a11y';
import { serverErrorText, SHARE_ERROR_KEYS } from '@shared/lib/serverErrors';
import { cleanShareName, SHARE_NAME_MAX } from '@shared/lib/shareName';
import type { ShareChoice } from '@shared/lib/shareVersion';
import { createRecipeShare, getShareVersion, type ShareVersionPreview } from '@shared/lib/supabase/recipeShare';

type Props = {
  visible: boolean;
  recipeId: string;
  onClose: () => void;
  /** The link is ready and this sheet has gone: open the system share sheet. */
  onSend: (url: string) => void;
  /** The server has nothing to show for this recipe: share it like any other, once this sheet has gone. */
  onNothingToShow: () => void;
};

type Loaded = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; preview: ShareVersionPreview };

/**
 * The step before sharing your own version (PIN-238, ADR 042): it shows what the page will say, as the server worked it
 * out, and lets the cook leave out the list or add their first name. The name is off until they turn it on.
 *
 * The link is made while this sheet is open, so a failure shows here. iOS can't open the share sheet while this one is
 * still going away, so that waits for it (PIN-207).
 */
export function ShareVersionSheet({ visible, recipeId, onClose, onSend, onNothingToShow }: Props) {
  const { t } = useTranslation();
  const sheetGone = useAfterSheetDismiss();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  /** Leaves, then does it. */
  const leaveWith = (next: () => void) => {
    sheetGone.run(next);
    onClose();
  };
  const nothingToShow = useRef(() => undefined as void);
  // Closed while the link was being made: they changed their mind, so nothing opens.
  const open = useRef(visible);
  useEffect(() => {
    nothingToShow.current = () => leaveWith(onNothingToShow);
    open.current = visible;
  });

  // Every opening asks again, and starts from what the live link shows now.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoaded({ status: 'loading' });
    getShareVersion(recipeId)
      .catch(() => ({ status: 'failed' as const }))
      .then((result) => {
        if (!active) return;
        if (result.status !== 'ok') setLoaded({ status: 'failed' });
        else if (result.version) setLoaded({ status: 'ready', preview: result.version });
        else nothingToShow.current();
      });
    return () => {
      active = false;
    };
  }, [visible, recipeId, attempt]);

  return (
    <SheetModal
      trackId="recipe.share_version.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.shareVersion.sheetTitle')}
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          <Text tone="muted">{t('recipe.shareVersion.sheetIntro')}</Text>
          {loaded.status === 'loading' ? (
            <SkeletonGroup label={t('a11y.loading')} style={{ gap: 12 }}>
              <Skeleton height={130} radius={22} />
              <Skeleton height={130} radius={22} />
            </SkeletonGroup>
          ) : loaded.status === 'failed' ? (
            <ErrorState
              trackId="recipe.share_version.load"
              title={t('recipe.shareVersion.loadFailed')}
              body={t('common.tryAgain')}
              onRetry={() => setAttempt((n) => n + 1)}
            />
          ) : (
            <Choices preview={loaded.preview} recipeId={recipeId} onReady={(url) => open.current && leaveWith(() => onSend(url))} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SheetModal>
  );
}

function Choices({ preview, recipeId, onReady }: { preview: ShareVersionPreview; recipeId: string; onReady: (url: string) => void }) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const suggested = useSuggestedDisplayName();
  const { swaps, choice } = preview;
  const [showSwaps, setShowSwaps] = useState(choice?.swaps ?? true);
  const [named, setNamed] = useState(Boolean(choice?.name));
  const [name, setName] = useState(() => choice?.name ?? cleanShareName(suggested) ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Exactly what will be drawn: the name is cleaned here as the server cleans it.
  const shownName = named ? cleanShareName(name) : null;

  async function share() {
    if (busy) return;
    if (named && !shownName) {
      setNameError(t('recipe.shareVersion.nameNeeded'));
      announce(t('recipe.shareVersion.nameNeeded'));
      return;
    }
    setBusy(true);
    setFailure(null);
    const chosen: ShareChoice = { swaps: showSwaps, name: shownName };
    // No falling back to the source link: that is the recipe before they changed it.
    const result = await createRecipeShare(recipeId, chosen).catch((err: unknown) => ({
      status: 'failed' as const,
      message: err instanceof Error ? err.message : '',
      code: undefined,
    }));
    setBusy(false);
    if (result.status === 'ok') {
      onReady(result.url);
      return;
    }
    const text = `${t('recipe.shareFailedTitle')}. ${serverErrorText(result, t, language, 'common.tryAgain', SHARE_ERROR_KEYS)}`;
    setFailure(text);
    announce(text);
  }

  return (
    <View style={{ gap: 12 }}>
      <SharedVersionNote version={{ swaps: showSwaps ? swaps : [], ...(shownName ? { name: shownName } : {}) }} />
      <Tile size="md" padding={18} style={{ gap: 8 }}>
        {swaps.length > 0 ? (
          <SettingsSwitchRow
            label={t('recipe.shareVersion.showChanges')}
            hint={t('recipe.shareVersion.showChangesHint')}
            value={showSwaps}
            onToggle={() => setShowSwaps((on) => !on)}
            trackId="recipe.share_version.changes"
          />
        ) : (
          <Text variant="caption" tone="muted">
            {t('recipe.shareVersion.cantList')}
          </Text>
        )}
        <SettingsSwitchRow
          label={t('recipe.shareVersion.addName')}
          hint={t('recipe.shareVersion.addNameHint')}
          value={named}
          onToggle={() => {
            setNamed((on) => !on);
            setNameError(null);
          }}
          trackId="recipe.share_version.name"
        />
        {named ? (
          <TextField
            label={t('recipe.shareVersion.nameLabel')}
            value={name}
            onChangeText={(value) => {
              setName(value);
              setNameError(null);
            }}
            maxLength={SHARE_NAME_MAX}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="done"
            error={nameError}
          />
        ) : null}
      </Tile>
      {failure ? (
        <Text variant="bodySmall" tone="danger" align="center">
          {failure}
        </Text>
      ) : null}
      <Button trackId="recipe.share_version.send" size="lg" fullWidth icon="share-outline" busy={busy} onPress={() => void share()}>
        {t('recipe.share')}
      </Button>
    </View>
  );
}
