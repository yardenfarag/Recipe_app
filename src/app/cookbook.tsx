import Ionicons from '@expo/vector-icons/Ionicons';
import * as Localization from 'expo-localization';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from 'react-native';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { FieldInput, TextField } from '@/components/text-input';
import { RecipeImage } from '@/components/RecipeImage';
import { Screen } from '@/components/Screen';
import { SelectRecipesList } from '@/components/SelectRecipesList';
import { SettingsSwitchRow } from '@/components/SettingsSwitchRow';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { HAIRLINE } from '@/components/ui/tokens';
import { FormContentWidth } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useCollections } from '@/hooks/useCollections';
import { useHousehold } from '@/hooks/useHousehold';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { useRecipes } from '@/hooks/useRecipes';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { cookbookPageSizeForLocale } from '@shared/lib/cookbook/buildCookbookHtml';
import {
  buildCookbookDocument,
  COOKBOOK_NAME_MAX,
  hasCookNotes,
  suggestCookName,
} from '@shared/lib/cookbook/cookbookDocument';
import { embedRecipeImages } from '@/lib/cookbook/embedRecipeImages';
import { exportCookbookPdf } from '@/lib/cookbook/exportCookbookPdf';
import { recipeCover } from '@shared/lib/recipeCover';
import { translateAppError } from '@shared/lib/translateAppError';

const STEPS = 3;

/** The name Pinch already has for the cook, to suggest for the cover. Empty until it is known, and without one. */
function useSuggestedCookName(): string {
  const { user } = useAuth();
  const { household, status } = useHousehold();
  // Waits for the household, so the name doesn't change under the reader.
  if (!user || status === 'loading') return '';
  const meta = (user.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  return suggestCookName({
    householdName: household?.members.find((member) => member.isMe)?.displayName,
    accountName: meta.full_name ?? meta.name,
  });
}

export default function CookbookScreen() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { isMediumUp } = useBreakpoint();
  const { recipes, loading, error: loadError, refresh } = useRecipes();
  const { collections } = useCollections();
  const { system: measurementSystem } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const { language } = useLanguagePreference();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(t('cookbook.defaultTitle'));
  /** Null until the cook types one: the name Pinch has for them shows. */
  const [cookName, setCookName] = useState<string | null>(null);
  const suggestedName = useSuggestedCookName();
  const shownName = cookName ?? suggestedName;
  const [includeNotes, setIncludeNotes] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const [errorOpen, setErrorOpen] = useState(false);
  const stepMounted = useRef(false);

  const selectedRecipes = useMemo(
    () =>
      selectedIds
        .map((id) => recipes.find((recipe) => recipe.id === id))
        .filter((recipe): recipe is NonNullable<typeof recipe> => Boolean(recipe)),
    [recipes, selectedIds],
  );

  function moveSelected(index: number, direction: -1 | 1) {
    const swap = index + direction;
    if (swap < 0 || swap >= selectedIds.length) return;
    const next = [...selectedIds];
    const current = next[index];
    const other = next[swap];
    if (current == null || other == null) return;
    next[index] = other;
    next[swap] = current;
    setSelectedIds(next);
  }

  function goNext() {
    setError(null);
    if (step === 0 && !title.trim()) {
      setError(t('cookbook.titleRequired'));
      announce(t('cookbook.titleRequired'), { liveRegion: true });
      return;
    }
    if (step === 1 && selectedIds.length === 0) {
      setError(t('cookbook.pickRecipes'));
      announce(t('cookbook.pickRecipes'), { liveRegion: true });
      return;
    }
    setStep((prev) => Math.min(prev + 1, STEPS - 1));
  }

  async function handleGenerate() {
    if (selectedRecipes.length === 0) {
      setError(t('cookbook.pickRecipes'));
      announce(t('cookbook.pickRecipes'), { liveRegion: true });
      return;
    }

    setGenerating(true);
    announce(t('cookbook.generating'));
    setError(null);
    setProgress({ done: 0, total: selectedRecipes.length });

    try {
      const images = await embedRecipeImages(
        selectedRecipes.map((recipe) => recipeCover(recipe).url),
        (done, total) => setProgress({ done, total }),
      );
      const pageSize = cookbookPageSizeForLocale(Localization.getLocales()[0]?.languageTag);
      await exportCookbookPdf({
        html: buildCookbookDocument({
          title,
          cookName: shownName,
          recipes: selectedRecipes,
          images,
          language,
          measurementSystem,
          units,
          pageSize,
          includeNotes,
          t,
        }),
        title: title.trim(),
        pageSize,
      });
      setSuccessOpen(true);
    } catch (err) {
      const message = translateAppError(err, t, 'cookbook.generateFailed');
      setError(message);
      setErrorOpen(true);
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  }

  function goToLibrary() {
    setSuccessOpen(false);
    setErrorOpen(false);
    router.dismissTo('/');
  }

  const stepTitle =
    step === 0
      ? t('cookbook.titleStepTitle')
      : step === 1
        ? t('cookbook.pickStepTitle')
        : t('cookbook.reviewStepTitle');
  const stepHint =
    step === 0
      ? t('cookbook.titleStepHint')
      : step === 1
        ? t('cookbook.pickStepHint')
        : t('cookbook.reviewStepHint');

  // Focus stays on the footer button when the step changes, so read out where we landed.
  useEffect(() => {
    if (!stepMounted.current) {
      stepMounted.current = true;
      return;
    }
    announce(`${t('cookbook.stepOf', { current: step + 1, total: STEPS })}. ${stepTitle}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (loading) {
    return (
      <Screen edges={['left', 'right', 'bottom']} style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <RecipeCardsSkeleton columns={1} />
      </Screen>
    );
  }

  if (recipes.length === 0) {
    return (
      <Screen edges={['left', 'right', 'bottom']} style={{ justifyContent: 'center', paddingHorizontal: 20 }}>
        {loadError ? (
          <ErrorState
            trackId="cookbook.load"
            title={t('library.loadFailedTitle')}
            body={t('list.loadFailedBody')}
            onRetry={() => void refresh()}
          />
        ) : (
          <EmptyState
            icon="book-outline"
            title={t('cookbook.title')}
            body={t('cookbook.emptyLibrary')}
            action={
              <Button trackId="cookbook.empty.add_recipe" icon="add" onPress={() => router.push('/add')}>
                {t('library.snapFirst')}
              </Button>
            }
          />
        )}
      </Screen>
    );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            { flex: 1, paddingHorizontal: 20, paddingTop: 12 },
            isMediumUp ? { maxWidth: FormContentWidth, width: '100%', alignSelf: 'center' } : null,
          ]}
        >
          {/* Where we are: three bars that fill as the steps go by, then the step's name and what it's for. */}
          <View style={{ gap: 10, marginBottom: 16 }}>
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={{ flexDirection: 'row', gap: 6 }}
            >
              {Array.from({ length: STEPS }, (_, index) => (
                <View
                  key={index}
                  style={{
                    flex: 1,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: index <= step ? colors.primary : colors.backgroundElement,
                  }}
                />
              ))}
            </View>
            <TileLabel>{t('cookbook.stepOf', { current: step + 1, total: STEPS })}</TileLabel>
            <Text variant="h2">{stepTitle}</Text>
            <Text variant="bodySmall" tone="muted">
              {stepHint}
            </Text>
          </View>

          {step === 0 ? (
            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
              <Tile padding={16} style={{ gap: 10 }}>
                <FieldInput
                  value={title}
                  onChangeText={(value) => {
                    setTitle(value);
                    if (error) setError(null);
                  }}
                  placeholder={t('cookbook.titlePlaceholder')}
                  accessibilityLabel={t('cookbook.titlePlaceholder')}
                  autoCapitalize="sentences"
                  maxLength={80}
                  invalid={Boolean(error)}
                  leading={<Ionicons name="book-outline" size={18} color={colors.textSecondary} />}
                />
              </Tile>
              <Tile padding={16}>
                <TextField
                  label={t('cookbook.nameLabel')}
                  hint={t('cookbook.nameHint')}
                  value={shownName}
                  onChangeText={setCookName}
                  autoCapitalize="words"
                  autoComplete="off"
                  maxLength={COOKBOOK_NAME_MAX}
                  leading={<Ionicons name="person-outline" size={18} color={colors.textSecondary} />}
                />
              </Tile>
            </ScrollView>
          ) : null}

          {step === 1 ? (
            <SelectRecipesList
              recipes={recipes}
              collections={collections}
              selectedIds={selectedIds}
              onChangeSelectedIds={(ids) => {
                setSelectedIds(ids);
                if (error) setError(null);
              }}
            />
          ) : null}

          {step === 2 ? (
            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
              {hasCookNotes(selectedRecipes) ? (
                <Tile style={{ paddingVertical: 6 }}>
                  <SettingsSwitchRow
                    label={t('cookbook.notes')}
                    hint={t('cookbook.notesHint')}
                    value={includeNotes}
                    onToggle={() => setIncludeNotes((on) => !on)}
                    trackId="cookbook.include_notes.toggle"
                  />
                </Tile>
              ) : null}
              <Tile style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
                {selectedRecipes.map((recipe, index) => {
                  const name = recipe.display_title?.trim() || recipe.title;
                  const cover = recipeCover(recipe);
                  return (
                    <View key={recipe.id}>
                      {index > 0 ? (
                        <View
                          accessible={false}
                          importantForAccessibility="no"
                          style={{ height: HAIRLINE, backgroundColor: colors.border, marginHorizontal: 8 }}
                        />
                      ) : null}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingVertical: 8,
                          paddingStart: 8,
                        }}
                      >
                        <View accessible={false} importantForAccessibility="no-hide-descendants">
                          {cover.url ? (
                            <RecipeImage
                              uri={cover.url}
                              whole={cover.own}
                              variant="compact"
                              borderRadius={12}
                              aiGenerated={cover.generated}
                            />
                          ) : (
                            <View
                              style={{
                                width: 48,
                                height: 48,
                                borderRadius: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: colors.backgroundElement,
                              }}
                            >
                              <Ionicons name="restaurant-outline" size={20} color={colors.textSecondary} />
                            </View>
                          )}
                        </View>
                        <View
                          style={{ flex: 1, minWidth: 0, gap: 2 }}
                          accessible
                          accessibilityLabel={`${index + 1}. ${name}`}
                        >
                          <Text variant="label">{String(index + 1)}</Text>
                          <Text variant="bodySmall" weight="semibold" numberOfLines={2}>
                            {name}
                          </Text>
                        </View>
                        <IconButton
                          trackId="cookbook.recipe.move_up"
                          icon="chevron-up"
                          iconSize={20}
                          label={t('a11y.moveRecipeUp', { name })}
                          disabled={index === 0}
                          onPress={() => moveSelected(index, -1)}
                        />
                        <IconButton
                          trackId="cookbook.recipe.move_down"
                          icon="chevron-down"
                          iconSize={20}
                          label={t('a11y.moveRecipeDown', { name })}
                          disabled={index === selectedRecipes.length - 1}
                          onPress={() => moveSelected(index, 1)}
                        />
                      </View>
                    </View>
                  );
                })}
              </Tile>
            </ScrollView>
          ) : null}

          <View accessibilityLiveRegion="polite">
            {error ? (
              <Text variant="bodySmall" tone="danger" style={{ marginTop: 10 }}>
                {error}
              </Text>
            ) : null}
          </View>

          {generating ? (
            <View
              style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}
              accessibilityLiveRegion="polite"
            >
              <ActivityIndicator color={colors.primary} />
              <Text variant="bodySmall" tone="muted" style={{ flex: 1 }}>
                {progress
                  ? t('cookbook.generatingProgress', {
                      done: progress.done,
                      total: progress.total,
                    })
                  : t('cookbook.generating')}
              </Text>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 16 }}>
            {step > 0 ? (
              <Button
                trackId="cookbook.back"
                variant="outline"
                size="lg"
                icon="chevron-back"
                disabled={generating}
                onPress={() => {
                  setError(null);
                  setStep((prev) => prev - 1);
                }}
                style={{ flex: 1 }}
              >
                {t('common.back')}
              </Button>
            ) : null}
            <Button
              trackId={step === STEPS - 1 ? 'cookbook.generate' : 'cookbook.next'}
              size="lg"
              busy={generating}
              icon={step === STEPS - 1 ? 'document-text-outline' : undefined}
              iconEnd={step === STEPS - 1 ? undefined : 'chevron-forward'}
              accessibilityLabel={step === STEPS - 1 ? t('cookbook.generate') : t('common.continue')}
              onPress={() => (step === STEPS - 1 ? void handleGenerate() : goNext())}
              style={{ flex: step > 0 ? 1.4 : 1 }}
            >
              {step === STEPS - 1 ? t('cookbook.generate') : t('common.continue')}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>

      <ConfirmDialog
        trackId="cookbook.success_dialog"
        visible={successOpen}
        title={t('cookbook.successTitle')}
        message={t('cookbook.successBody')}
        confirmLabel={t('cookbook.backToLibrary')}
        cancelLabel={t('cookbook.stayHere')}
        onConfirm={goToLibrary}
        onCancel={() => setSuccessOpen(false)}
      />
      <ConfirmDialog
        trackId="cookbook.error_dialog"
        visible={errorOpen}
        title={t('cookbook.errorTitle')}
        message={error ?? t('cookbook.generateFailed')}
        confirmLabel={t('common.tryAgainAction')}
        cancelLabel={t('cookbook.backToLibrary')}
        onConfirm={() => setErrorOpen(false)}
        onCancel={goToLibrary}
      />
    </Screen>
  );
}
