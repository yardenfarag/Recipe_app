import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/Pressable';

import { SheetModal } from '@/components/SheetModal';
import { TimedWait } from '@/components/TimedWait';
import { remixError } from '@/components/remix/remixErrors';
import { RemixTakeDetail } from '@/components/remix/RemixTakeDetail';
import { RemixTakesList } from '@/components/remix/RemixTakesList';
import { TextInput } from '@/components/text-input';
import { Text as KitText } from '@/components/ui/Text';
import type { IconName } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { isKitchenFixRequest, markKitchenFixRequest, markNoteRequest, noteOfRequest, useRemixJob } from '@/hooks/useRemixJob';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { haptics } from '@/lib/haptics';
import { logTap } from '@/lib/interactionLog';
import { fitInstruction } from '@shared/lib/avoidList';
import { displayIngredientAmount } from '@shared/lib/displayIngredientAmount';
import { RECIPE_REMIX_LIMIT } from '@shared/lib/quotas';
import { PET_VARIANTS, petOfVariant, RECIPE_VARIANTS, RecipeVariantKey } from '@shared/lib/recipeVariants';
import { clearRemixJob, getRemixJob, startRemixJob } from '@shared/lib/remixJobs';
import { remixStatusLines } from '@shared/lib/snapProgress';
import {
  REMIX_TAKES,
  transformRecipe,
  type RemixTake,
  type TransformedRecipePayload,
} from '@shared/lib/supabase/transformRecipe';
import { Ingredient, Instruction } from '@shared/types/recipe';

const REMIX_LINES = remixStatusLines();

/** Takes the cook has already seen build in, so reopening the sheet doesn't play it again. */
const revealedJobs = new Set<string>();

export type RemixApplyOptions = {
  /** The take came from "Make it without these": keep the recipe as it was, so Revert still works later. */
  kitchenFix: boolean;
  /** The cook's note this take does (PIN-237), kept with the recipe as it was. */
  note?: string;
};

interface RecipeVariantModalProps {
  visible: boolean;
  /** The recipe's remix in `shared/lib/remixJobs.ts` (`remixJobKey`). The page uses it too, for "Your remix is ready". */
  jobKey: string;
  title: string;
  servings: number;
  ingredients: Ingredient[];
  instructions: Instruction[];
  calories?: number;
  recipeId?: string;
  originalUrl?: string;
  /**
   * A complete request to run as soon as the sheet opens, such as "Make it without these"
   * (PIN-105). The cook lands on the result instead of the list of remixes.
   */
  presetInstruction?: string | null;
  /** The cook's note behind the preset request, when it came from one (PIN-237). */
  presetNote?: string | null;
  /** The cook's allergies, added to every remix so an adapted recipe never brings one in. */
  allergyInstruction?: string | null;
  /** A line under the result, such as the reminder to check labels. */
  notice?: string;
  /** How an amount reads in the cook's units on the full take. Default: as written. */
  formatAmount?: (ingredient: Ingredient) => string;
  onClose: () => void;
  /** The sheet has gone, after a take was applied or it was closed: a system alert can be shown now. */
  onGone?: () => void;
  onApply: (result: TransformedRecipePayload, variant: RecipeVariantKey, options: RemixApplyOptions) => void;
}

/**
 * Sheet for remixing a recipe (healthier, vegan, or the cook's own words). Remix 2.0 (PIN-204): the request runs as a
 * job outside the sheet, so the cook can close it while Pinch works and come back to the result; the wait is the
 * Snap ring; the answer is up to three takes to pick from, each opening in full with what changed against the recipe
 * on screen. Free for signed-in users, with a server-side per-recipe limit.
 */
export function RecipeVariantModal({
  visible,
  jobKey,
  title,
  servings,
  ingredients,
  instructions,
  calories,
  recipeId,
  originalUrl,
  presetInstruction,
  presetNote,
  allergyInstruction,
  notice,
  formatAmount = (ingredient) => displayIngredientAmount(ingredient),
  onClose,
  onGone,
  onApply,
}: RecipeVariantModalProps) {
  const { t } = useTranslation();
  const { language: appLanguage } = useLanguagePreference();
  const { colors } = useThemePreference();
  const { textAlign } = useRtl();
  const { user } = useAuth();
  const job = useRemixJob(jobKey);
  const [instruction, setInstruction] = useState('');
  const [openTakeId, setOpenTakeId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const error = job?.status === 'failed' ? remixError(job.result, t, appLanguage) : null;
  // PIN-206: the takes show as they are ready; more may follow while the job is still running.
  const takes =
    job?.status === 'done' ? job.takes : job?.status === 'running' && job.takes.length > 0 ? job.takes : null;
  const moreComing = job?.status === 'running';
  const openTake = takes?.find((take) => take.id === openTakeId) ?? null;
  // A take for a pet always comes with its own reminder, next to the one about labels.
  const forPet = petOfVariant(job?.request.variant) !== null;
  const takeNotice = [notice, forPet ? t('pets.remixNote') : null].filter(Boolean).join('\n') || undefined;

  function startRemix(variant: RecipeVariantKey, instructionToSend: string | undefined, kitchenFix: boolean, note?: string) {
    if (!user) {
      onClose();
      router.push('/auth?mode=signup');
      return;
    }
    const request = { variant, instruction: instructionToSend };
    if (kitchenFix) markKitchenFixRequest(request);
    if (note) markNoteRequest(request, note);
    setOpenTakeId(null);
    void startRemixJob(jobKey, request, (onTakes) =>
      transformRecipe(
        variant,
        { title, servings, ingredients, instructions, calories, id: recipeId, original_url: originalUrl },
        instructionToSend,
        // "Make it without these" has one right answer, so it asks for one take. A remix shows its takes as they are
        // ready (PIN-206).
        kitchenFix ? { takes: 1 } : { takes: REMIX_TAKES, onTakes },
      ),
    ).then((settled) => {
      // When the answer reached the app, and how long after the tap. On 2 Dec the server answered in 10 s and the
      // app showed nothing for minutes (PIN-204); this tells a late answer from a lost one if it happens again.
      logTap('recipe.remix.answer', {
        ms: Date.now() - settled.startedAt,
        // PIN-206: when the first take showed, for a remix that streamed its takes.
        ...(settled.status === 'done' && settled.firstTakeAt
          ? { first_take_ms: settled.firstTakeAt - settled.startedAt }
          : {}),
        status: settled.status,
        code: settled.status === 'failed' ? (settled.result.code ?? 'none') : 'none',
        takes: settled.status === 'done' ? settled.takes.length : 0,
        fix: kitchenFix,
      });
    });
  }

  function handleSelectVariant(variant: RecipeVariantKey, customInstruction?: string) {
    if (job?.status === 'running') return;
    // What the cook asked for comes first, so it is never the part left out for length.
    const instructionToSend = fitInstruction([customInstruction ?? null, allergyInstruction ?? null]) ?? undefined;
    startRemix(variant, instructionToSend, false);
  }

  function handleCustomRemix() {
    const trimmed = instruction.trim();
    if (!trimmed) return;
    handleSelectVariant('custom', trimmed);
  }

  function handleTryAgain() {
    if (job?.status !== 'failed') return;
    startRemix(job.request.variant, job.request.instruction, isKitchenFixRequest(job.request), noteOfRequest(job.request));
  }

  function handleClose() {
    // A failure has been seen once it is on screen; a running or finished remix waits for the cook.
    if (getRemixJob(jobKey)?.status === 'failed') clearRemixJob(jobKey);
    setOpenTakeId(null);
    setInstruction('');
    if (onGone) sheetGone.run(onGone);
    onClose();
  }

  function handlePickDifferent() {
    clearRemixJob(jobKey);
    setOpenTakeId(null);
  }

  // The chosen take goes onto the recipe once the sheet has gone (iOS stall, PIN-204 / PIN-207).
  const sheetGone = useAfterSheetDismiss();

  function handleUse(take: RemixTake) {
    // A take can be used while the others are still on the way (PIN-206); their answer is then let go.
    if (!job || job.status === 'failed') return;
    const variant = job.request.variant;
    const kitchenFix = isKitchenFixRequest(job.request);
    const note = noteOfRequest(job.request);
    haptics.remixApplied();
    clearRemixJob(jobKey);
    setOpenTakeId(null);
    setInstruction('');
    sheetGone.run(() => onApply(take.recipe, variant, { kitchenFix, ...(note ? { note } : {}) }));
    if (onGone) sheetGone.run(onGone);
    onClose();
  }

  function handleOpenTake(take: RemixTake | null) {
    setOpenTakeId(take?.id ?? null);
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }

  // Run a preset request once each time the sheet opens with one, unless that remix is already running or waiting.
  const presetStarted = useRef(false);
  useEffect(() => {
    if (!visible) {
      presetStarted.current = false;
      return;
    }
    if (!presetInstruction || presetStarted.current) return;
    presetStarted.current = true;
    const current = getRemixJob(jobKey);
    if (current?.status === 'running') return;
    if (
      current?.status === 'done' &&
      isKitchenFixRequest(current.request) &&
      current.request.instruction === presetInstruction &&
      noteOfRequest(current.request) === (presetNote ?? undefined)
    ) {
      return;
    }
    startRemix('custom', presetInstruction, true, presetNote ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, presetInstruction]);

  // When takes arrive with the sheet open: buzz and say so for the first, say the name of each one after it (PIN-206).
  // A failure is read out, or sends a signed-out cook to sign in.
  const lastSeen = useRef({ status: job?.status, count: takes?.length ?? 0 });
  useEffect(() => {
    const previous = lastSeen.current;
    const shown = takes ?? [];
    lastSeen.current = { status: job?.status, count: shown.length };
    if (!visible || previous.status !== 'running' || !job) return;
    if (shown.length > previous.count) {
      if (previous.count === 0) {
        haptics.remixReady();
        const named = shown.filter((take) => take.name);
        announce(
          named.length > 0
            ? `${t('recipe.remixTakesTitle')}: ${named.map((take) => take.name).join(', ')}`
            : `${t('recipe.remixWhatChanged')}: ${shown[0]?.summary ?? ''}`,
        );
      } else {
        for (const take of shown.slice(previous.count)) {
          if (take.name) announce(t('recipe.remixTakeArrived', { name: take.name }));
        }
      }
    } else if (job.status === 'failed') {
      if (job.result.code === 'auth_required') {
        clearRemixJob(jobKey);
        onClose();
        router.push('/auth?mode=signup');
        return;
      }
      announce(remixError(job.result, t, appLanguage).text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);

  // A new job (or none) starts on its list of takes.
  useEffect(() => {
    if (openTakeId && !openTake) setOpenTakeId(null);
  }, [openTake, openTakeId]);

  const revealKey = job ? `${jobKey}:${job.startedAt}` : '';
  const reveal = Boolean(takes) && visible && !revealedJobs.has(revealKey);
  useEffect(() => {
    if (reveal) revealedJobs.add(revealKey);
  }, [reveal, revealKey]);

  return (
    <SheetModal
      trackId="recipe.remix.sheet"
      visible={visible}
      onClose={handleClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.remixTitle')}
    >
      <ScrollView
        ref={scrollRef}
        className="flex-1 px-5"
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets
      >
        {job?.status === 'running' && !takes ? (
          <View style={{ gap: 16, paddingTop: 8 }}>
            <TimedWait key={job.startedAt} kind="remix" lines={REMIX_LINES} startedAt={job.startedAt} />
            <KitText variant="bodySmall" tone="muted" align="center">
              {t('recipe.remixLeaveHint')}
            </KitText>
          </View>
        ) : null}

        {takes && openTake ? (
          <RemixTakeDetail
            take={openTake}
            original={{ ingredients, instructions }}
            formatAmount={formatAmount}
            notice={takeNotice}
            single={takes.length === 1 && !takes[0].name}
            onUse={() => handleUse(openTake)}
            onBack={() => handleOpenTake(null)}
          />
        ) : null}

        {takes && !openTake ? (
          <RemixTakesList
            key={job?.startedAt}
            takes={takes}
            pending={moreComing}
            reveal={reveal}
            notice={takeNotice}
            onOpen={handleOpenTake}
            onUse={handleUse}
            onPickDifferent={handlePickDifferent}
          />
        ) : null}

        {!job || job.status === 'failed' ? (
          <>
            <Text className="mb-4 text-sm leading-5" style={{ color: colors.textSecondary }}>
              {t('recipe.remixHint', { limit: RECIPE_REMIX_LIMIT })}
            </Text>

            {error ? (
              <View
                className="mb-6 rounded-2xl border px-4 py-3"
                style={{ borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft }}
                accessibilityLiveRegion="polite"
              >
                <Text className="text-sm" style={{ color: colors.danger }}>
                  {error.text}
                </Text>
                {error.kind !== 'limit' ? (
                  <Pressable
                    trackId={error.kind === 'timeout' ? 'recipe.remix.try_again' : 'recipe.remix.try_another'}
                    onPress={error.kind === 'timeout' ? handleTryAgain : handlePickDifferent}
                    className="mt-2 min-h-[44px] justify-center self-start active:opacity-70"
                    accessibilityRole="button"
                  >
                    <Text className="text-sm font-semibold" style={{ color: colors.primaryText }}>
                      {error.kind === 'timeout' ? t('recipe.remixTryAgain') : t('recipe.remixTryAnother')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <Text className="mb-2 text-sm font-semibold" style={{ color: colors.text }}>
              {t('recipe.remixCustomTitle')}
            </Text>
            <TextInput
              className="mb-3 min-h-[88px] rounded-2xl border px-3.5 py-3 text-base"
              style={{
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.background,
                textAlign,
                textAlignVertical: 'top',
              }}
              placeholder={t('recipe.remixCustomPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={t('recipe.remixCustomTitle')}
              value={instruction}
              onChangeText={(value) => {
                setInstruction(value);
                if (error && error.kind !== 'limit') clearRemixJob(jobKey);
              }}
              multiline
              maxLength={400}
            />
            <Pressable
              trackId="recipe.remix.custom"
              onPress={handleCustomRemix}
              disabled={!instruction.trim()}
              accessibilityRole="button"
              accessibilityState={{ disabled: !instruction.trim() }}
              className="mb-6 min-h-[48px] items-center justify-center rounded-3xl py-3.5"
              style={{
                backgroundColor: colors.accentSoft,
                opacity: instruction.trim() ? 1 : 0.45,
              }}
            >
              <Text className="text-sm font-bold" style={{ color: colors.accentText }}>
                {t('recipe.remixCustomAction')}
              </Text>
            </Pressable>

            {RECIPE_VARIANTS.map((option) => (
              <VariantRow key={option.key} variant={option.key} icon={option.icon as IconName} onPress={() => handleSelectVariant(option.key)} />
            ))}

            {/* Not a diet: a version to share with a pet, so it has its own heading, after the cook's own (PIN-242). */}
            <Text accessibilityRole="header" className="mb-2 mt-3 text-sm font-semibold" style={{ color: colors.text }}>
              {t('pets.remixTitle')}
            </Text>
            {PET_VARIANTS.map((option) => (
              <VariantRow key={option.key} variant={option.key} icon="paw-outline" onPress={() => handleSelectVariant(option.key)} />
            ))}
          </>
        ) : null}
      </ScrollView>
    </SheetModal>
  );
}

/** One remix to pick: its icon, name and what it does. */
function VariantRow({ variant, icon, onPress }: { variant: RecipeVariantKey; icon: IconName; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { chevronForward } = useRtl();
  return (
    <Pressable
      trackId={`recipe.remix.${variant}`}
      onPress={onPress}
      accessibilityRole="button"
      className="mb-3 flex-row items-center gap-3.5 rounded-3xl border p-4 active:opacity-90"
      style={{ borderColor: colors.border, backgroundColor: colors.surface }}
    >
      <View className="h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: colors.primarySoft }}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold" style={{ color: colors.text }}>
          {t(`recipe.variants.${variant}.label`)}
        </Text>
        <Text className="mt-0.5 text-sm" style={{ color: colors.textSecondary }}>
          {t(`recipe.variants.${variant}.description`)}
        </Text>
      </View>
      <Ionicons name={chevronForward} size={18} color={colors.textSecondary} />
    </Pressable>
  );
}
