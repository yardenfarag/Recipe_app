import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MeasurementToggle } from '@/components/MeasurementToggle';
import { AddToCollectionModal } from '@/components/AddToCollectionModal';
import { AddToPlanSheet } from '@/components/plan/AddToPlanSheet';
import { AddToShoppingListModal } from '@/components/AddToShoppingListModal';
import { CookAlongVideoModal } from '@/components/CookAlongVideoModal';
import { AskChatButton, AskChatTile } from '@/components/chat/AskChat';
import { RecipeChatOverlay, RecipeChatSheet } from '@/components/chat/RecipeChat';
import { CookMode } from '@/components/CookMode';
import { CookedNoteModal } from '@/components/CookedNoteModal';
import { PantryUsedUpOffer } from '@/components/pantry/PantryUsedUpSheet';
import { RecipeAppliances } from '@/components/RecipeAppliances';
import { EditTagsModal } from '@/components/EditTagsModal';
import { RecipeVideoPanel, type RecipeVideoPanelHandle } from '@/components/RecipeVideoPanel';
import { RecipeTranslateModal } from '@/components/RecipeTranslateModal';
import { RecipeVariantModal, type RemixApplyOptions } from '@/components/RecipeVariantModal';
import { RemixReadyBanner } from '@/components/remix/RemixReadyBanner';
import { remixError } from '@/components/remix/remixErrors';
import { SubstitutionModal } from '@/components/SubstitutionModal';
import { TokenPurchaseSheet } from '@/components/TokenPurchaseSheet';
import { CookHistory } from '@/components/recipe/CookHistory';
import { FirstCookSheet } from '@/components/recipe/FirstCookSheet';
import { MadeYoursSheet } from '@/components/recipe/MadeYoursSheet';
import { ShareDishSheet } from '@/components/recipe/ShareDishSheet';
import { ShareVersionSheet } from '@/components/recipe/ShareVersionSheet';
import { MadeYoursStrip } from '@/components/recipe/MadeYoursStrip';
import { RecipeCookBar } from '@/components/recipe/RecipeCookBar';
import { CostDots, RecipeFact, RecipeUpdatingFact } from '@/components/recipe/RecipeFact';
import { RecipeNutritionPanel } from '@/components/recipe/RecipeNutritionPanel';
import {
  HERO_OVERLAP,
  HERO_TOP_ROW_OFFSET,
  RecipeHero,
  RecipeHeroTopRow,
  type HeroCookAlong,
} from '@/components/recipe/RecipeHero';
import { RecipeIngredientList } from '@/components/recipe/RecipeIngredientList';
import { RevealBox, RevealGroup, useSnapReveal } from '@/components/recipe/SnapReveal';
import { RecipeMoreMenu, type RecipeMenuItem } from '@/components/recipe/RecipeMoreMenu';
import { RecipeNotice } from '@/components/recipe/RecipeNotice';
import { AskedRecipeNote } from '@/components/ask/AskedRecipeNote';
import { RecipeStepList } from '@/components/recipe/RecipeStepList';
import { AiLabelTag } from '@/components/recipe/AiLabelTag';
import { SourceBadge } from '@/components/recipe/SourceBadge';
import { YourPhoto } from '@/components/recipe/YourPhoto';
import { Button } from '@/components/ui/Button';
import { Pressable } from '@/components/ui/Pressable';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Stepper } from '@/components/ui/Stepper';
import { Text } from '@/components/ui/Text';
import { Tile, TileBadge } from '@/components/ui/Tile';
import { KitIcon, Radii, usePhotoColors } from '@/components/ui/tokens';
import { RecipeReadingWidth } from '@/constants/theme';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useChatEnabled } from '@/hooks/useChatEnabled';
import { useCollections } from '@/hooks/useCollections';
import type { CookPhoto } from '@/hooks/useCookPhoto';
import { useHomeNames } from '@/hooks/useHomeNames';
import { useHoldHubFit } from '@/hooks/useHubFit';
import { useKitchenProfile } from '@/hooks/useKitchenProfile';
import { useOwnedAppliances } from '@/hooks/useOwnedAppliances';
import { useRemixJob } from '@/hooks/useRemixJob';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { useAuth } from '@/hooks/useAuth';
import { announce } from '@/lib/a11y';
import { safeReturnPath } from '@/lib/authReturnPath';
import { rememberChatIntent, takeChatIntent } from '@/lib/chat/chatControllers';
import { toastSaveFailed } from '@/lib/failureText';
import { goBackOrHome } from '@/lib/goBackOrHome';
import { haptics } from '@/lib/haptics';
import { logTap } from '@/lib/interactionLog';
import { captureRecipeCooked, captureRecipeShared, captureRecipeShareStarted, type RecipeCookedFrom } from '@/lib/analytics';
import { aiLabelPlatform } from '@shared/lib/aiLabel';
import { SNAP_REVEAL } from '@shared/lib/snapReveal';
import { allergyInstruction, findAvoidMatches, hasAllergies, makeWithoutInstruction } from '@shared/lib/avoidList';
import { isFirstGuestCookEver } from '@/lib/guestRecipes';
import { EMPTY_KITCHEN_PROFILE, kitchenInstruction, kitchenProfileIsEmpty } from '@shared/lib/kitchenProfile';
import {
  answerPetOffer,
  closeInvite,
  declinedNotes,
  declinedTweaks,
  declineNote,
  declineTweak,
  inviteClosed,
  petOfferAnswered,
} from '@/lib/madeYoursMemory';
import { madeYours, offersMakeItMine, swapsSinceOriginal, type Swap } from '@shared/lib/madeYours';
import { tweakKey, tweakToAsk, withTweak } from '@shared/lib/noteTweaks';
import {
  noteAnswerKey,
  noteChangeText,
  noteIsInRecipe,
  noteRemixInstruction,
  noteToOffer,
  noteUpdateSummary,
} from '@shared/lib/noteUpdate';
import type { PetKey } from '@shared/lib/petFoods';
import { petsNothingFoundFor, petWarning, petWarningLineText, togglePet } from '@shared/lib/pets';
import { isPetTreat, needsXylitolCheck, petTreatLabel } from '@shared/lib/petTreats';
import { savedLibraryRecipes } from '@/lib/recipeCache';
import { startingServings } from '@shared/lib/startingServings';
import { displayStepText } from '@shared/lib/displayStepText';
import { pickIngredientAmount, scaleIngredient, scaleIngredients } from '@shared/lib/ingredientAmounts';
import { alsoUsedIn, ingredientHeadings, repeatsInPlainList } from '@shared/lib/ingredientParts';
import { isRtlAppLanguage } from '@shared/lib/appLanguages';
import { askConfirm, showNotice } from '@/lib/dialog';
import { clearExtractionRequestId } from '@/lib/extractionRequestId';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { displayIngredientAmount, displayedAmountIsPinch, ingredientAmountIsUnknown, recipeHasGuessedAmounts, recipeHasUnknownAmounts } from '@shared/lib/displayIngredientAmount';
import { cookCountAfter, cookCountOf } from '@shared/lib/cooks';
import { isOwnVersion } from '@shared/lib/ownVersion';
import { isChatLanguage, recipeRefKey, type RecipeRef } from '@shared/lib/recipeChat/types';
import { recipeCover } from '@shared/lib/recipeCover';
import { isFirstCookEver } from '@shared/lib/supabase/recipes';
import { COST_I18N_KEYS, costFilledCount } from '@shared/lib/formatCostEstimate';
import { formatRecipeDuration } from '@shared/lib/formatRecipeDuration';
import { recipeChangesFor } from '@/lib/recipeChanges';
import { getRecipePlatformLabel, getRecipeVideoInfo } from '@/lib/recipeVideo';
import { originalLink } from '@/lib/openOriginal';
import { recordCookForReviewPrompt } from '@/lib/reviewPrompt';
import { getCalorieDisplay } from '@shared/lib/recipeCalories';
import { getNutritionDisplay } from '@shared/lib/recipeNutrition';
import { piecesLine } from '@shared/lib/pieces';
import { recipeNotesIn } from '@shared/lib/recipeNotes';
import { askSources } from '@shared/lib/askSources';
import { recipeHasSource, recipeIsInvented, recipeOriginChip } from '@shared/lib/recipeOrigin';
import { recipeSource } from '@shared/lib/recipeSource';
import {
  isRecipeLanguageCode,
  isRtlRecipeLanguage,
  RecipeLanguageCode,
} from '@shared/lib/recipeLanguages';
import { keptOriginalLanguage, stampKeptOriginalLanguage } from '@shared/lib/keptOriginal';
import { resolveRecipeSourceLanguage } from '@shared/lib/recipeSourceLanguage';
import { translateRecipeTag } from '@shared/lib/recipeTags';
import { petOfVariant, RecipeVariantKey } from '@shared/lib/recipeVariants';
import { remixJobHasTakes, remixJobKey } from '@shared/lib/remixJobs';
import { recipeSourceShareUrl, shareRecipe } from '@/lib/shareRecipe';
import { setToastClearance } from '@/lib/toastClearance';
import { isApplianceKey, recipeAppliancesOf } from '@shared/lib/appliances';
import { applianceNameKey } from '@shared/lib/applianceDisplay';
import {
  applianceWorkaroundInstruction,
  checkKitchen,
  worthAskingAboutAppliances,
} from '@shared/lib/ownedAppliances';
import { ExtractedRecipe } from '@/lib/supabase/extractRecipe';
import { createRecipeShare } from '@shared/lib/supabase/recipeShare';
import { REPAIR_ERROR_KEYS, serverErrorText, SHARE_ERROR_KEYS } from '@shared/lib/serverErrors';
import { alreadyListedNote } from '@shared/lib/shopping/lineText';
import { showToast } from '@shared/lib/toast';
import { repairRecipe, repairRequestKey, settleRepairRecipe } from '@/lib/supabase/repairRecipe';
import type { RepairedRecipePayload } from '@/lib/supabase/repairRecipe';
import { SubstitutionAlternative } from '@shared/lib/supabase/suggestSubstitution';
import { TranslatedRecipePayload } from '@shared/lib/supabase/translateRecipe';
import { TransformedRecipePayload } from '@shared/lib/supabase/transformRecipe';
import {
  Ingredient,
  Instruction,
  type RecalcField,
  Recipe,
  type RecipeNutrition,
  RecipeTranslationContent,
} from '@shared/types/recipe';

interface RecipeContentSnapshot {
  title: string;
  servings: number;
  ingredients: Ingredient[];
  instructions: Instruction[];
  calories?: number;
  /** PIN-80. Travels with calories: null = none. */
  nutrition?: RecipeNutrition | null;
  kitchen_adapted_summary?: string | null;
  kitchen_original?: Recipe['kitchen_original'] | null;
  /** ADR 017. Only set when a remix or revert changes them; absent = leave as stored. */
  appliances?: Recipe['appliances'];
  /**
   * The language this text is in, when it may not be the recipe's so far (PIN-187): a swap or remix made a
   * translation the recipe's text, or a revert goes back to text from before that. Absent = the language stays.
   */
  source_language?: string;
}

interface RecipeViewProps {
  /**
   * Accepts either a saved `Recipe` (has id/user_id/created_at) or a
   * freshly extracted, not-yet-saved `ExtractedRecipe` — this component
   * never reads the save-only fields, so either shape works.
   * Always pass **canonical** (source-language) content here.
   */
  recipe: ExtractedRecipe;
  /** Optional trailing content inside the scroll (rarely needed). */
  footer?: ReactNode;
  /**
   * Fired when canonical title/ingredients/instructions/servings/calories change.
   * Showing a translation never fires it (ADR 012). A swap or remix made on a translation does: that translation
   * becomes the recipe's text, and `source_language` says which language it is in (PIN-187).
   */
  onContentChange?: (content: RecipeContentSnapshot) => void;
  /** Saved recipes only — shows a heart toggle in the header. */
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** When set, ingredients added to the shopping list keep this recipe as provenance. */
  recipeId?: string;
  /** Preferred-language overlay from cache / auto-translate. */
  localizedContent?: RecipeTranslationContent | null;
  localizedLanguage?: RecipeLanguageCode | null;
  /** True while auto-translate is in flight. */
  translating?: boolean;
  /** Persist a language overlay without mutating canonical recipe rows. */
  onTranslationPersist?: (
    language: RecipeLanguageCode,
    content: RecipeTranslationContent,
  ) => void | Promise<void>;
  /** A translation picked in the translate sheet goes on screen (after `onTranslationPersist`, once the sheet has gone). */
  onTranslationShown?: (language: RecipeLanguageCode, content: RecipeTranslationContent) => void;
  /** Prefer cache before Gemini when picking a language in the modal. */
  getCachedTranslation?: (
    language: RecipeLanguageCode,
  ) => Promise<RecipeTranslationContent | null> | RecipeTranslationContent | null;
  /** Persist a successful partial-recipe repair, including extraction_status. */
  onRepairApplied?: (recipe: RepairedRecipePayload) => void;
  /** Saved recipes only — persist cooked date and optional note. */
  onCookedChange?: (cooked: { last_cooked_at: string; cook_note: string }) => void;
  /** A signed-in cook's saved recipe: their own photo of the dish (PIN-193). Goes with `onCookedChange`. */
  cookPhoto?: CookPhoto | null;
  /**
   * Remix, translate, swap, and repair only stick on a library recipe. Repair spends a credit;
   * remix (TOKEN_COST_REMIX = 0), translate and swap are free, within daily caps.
   * Hub previews leave this off so those actions cannot discard work.
   */
  allowAdaptations?: boolean;
  /** Saved recipes only: opens Edit recipe (ADR 018). Shows a pencil next to the title. */
  onEdit?: () => void;
  /** Fields a hand edit is recalculating in the background: shown as "Updating…" (ADR 018). */
  updatingFields?: readonly RecalcField[];
  /**
   * The recipe's own page (PIN-177): the photo runs to the top of the screen under the back, heart, share and more
   * buttons, the details slide up over it, and "Start cooking" stays fixed at the bottom. The screen hides its
   * header for it. Off (Hub and shared recipes, under their own header): the photo is a tile and "Start cooking"
   * sits in the details.
   */
  immersive?: boolean;
  /** Back, at the start of the top row (immersive). Defaults to going back, or to the Library. */
  onBack?: () => void;
  /** A note at the top of the details, such as "Saved to your Library · Remove". */
  topNotice?: ReactNode;
  /**
   * The screen's main action in the bottom bar (a preview's Save). "Start cooking" then becomes an icon beside it.
   */
  primaryAction?: { label: string; onPress: () => void; busy?: boolean; trackId: string };
  /** "Got it" on the notes about what looks wrong (PIN-231). Saved recipes only; without it they stay. */
  onDismissNotes?: () => void;
  /** "Discard" in the more menu (a preview that isn't saved). */
  onDiscard?: () => void;
  /**
   * Open cook mode ('cook', if the recipe has steps) or the cook-along video ('video', if it has one) as soon as it
   * shows, once: for links with ?cook=1 or ?video=1. Not when it has something from the cook's allergies, or couldn't
   * be checked for them: then the page stays, with the warning at its top (PIN-265).
   */
  autoStart?: 'cook' | 'video' | null;
  /** Called once the auto start has been handled, so the screen can forget it. */
  onAutoStarted?: () => void;
  /** Saved from a friend's link a moment ago (PIN-238): "Make it mine" doesn't wait for the diet check. */
  fromShare?: boolean;
  /**
   * Build the recipe on screen (PIN-192): a Snap just saved it and this is its first open. Title, cover, ingredients
   * one by one, then the rest; a tap shows it all. Reduced motion or a screen reader: all at once.
   */
  reveal?: boolean;
  /** The reveal has finished, or was skipped. */
  onRevealed?: () => void;
  /** Saved from the Hub a moment ago and being made theirs (PIN-233): `checking` whether it has to be, or `working` on it. */
  fitting?: 'checking' | 'working' | null;
  /** It was, on this visit: the swaps play. */
  fitted?: boolean;
  /**
   * Where the server finds this recipe, for Pinchat (PIN-245). Leave out for a recipe that isn't saved anywhere (a
   * Snap preview, a recipe kept only on this phone): then there is no "Ask" button.
   */
  chat?: RecipeRef;
}

/** Stack header height — used so the side cook-along can fill the rest of a wide screen. */
const WIDE_RECIPE_HEADER = 64;
const NO_FIELDS: readonly RecalcField[] = [];
const NO_SWAPS: Swap[] = [];
const NO_MATCHES = findAvoidMatches([], EMPTY_KITCHEN_PROFILE);
/** A recipe's own words inside a sentence in the app's language, so neither turns the other around. */
const isolated = (names: string[]) => names.map((name) => `\u2068${name}\u2069`).join(', ');
/** The reveal: notices, tools and the ingredients heading come in just before the first ingredient. */
const INGREDIENTS_HEAD = [SNAP_REVEAL.ingredientsFrom - 50, SNAP_REVEAL.ingredientsFrom + 200] as const;

/**
 * Full recipe display in the Night Market look (PIN-177): the photo with the page's buttons on it, a details tile
 * (where it was saved from, the title, four facts, tags, when it was last cooked), notes, the tools that change it
 * (remix, translate, collections), what you'll need, then Ingredients | Steps as tabs on a phone with the servings
 * stepper and spoons/grams, and "Start cooking" fixed at the bottom. Shared by the recipe page, the Snap preview,
 * and Hub and shared recipes. Rendering only: the logic (scaling, swaps, remix, translation, repair) lives here
 * unchanged; presentational pieces are in src/components/recipe/.
 */
export function RecipeView({
  recipe,
  footer,
  onContentChange,
  isFavorite,
  onToggleFavorite,
  recipeId,
  localizedContent,
  localizedLanguage = null,
  translating = false,
  onTranslationPersist,
  onTranslationShown,
  getCachedTranslation,
  onRepairApplied,
  onCookedChange,
  cookPhoto = null,
  allowAdaptations = true,
  onEdit,
  updatingFields = NO_FIELDS,
  immersive = false,
  onBack,
  topNotice,
  primaryAction,
  onDismissNotes,
  onDiscard,
  autoStart = null,
  onAutoStarted,
  fromShare = false,
  reveal = false,
  onRevealed,
  fitting = null,
  fitted = false,
  chat,
}: RecipeViewProps) {
  const { t, i18n } = useTranslation();
  const checkNotes = recipeNotesIn(recipe, i18n.language);
  const { user } = useAuth();
  // A treat for a pet (PIN-243): nothing here is about what the cook eats, and it isn't remixed or planned as a meal.
  const treatLabel = petTreatLabel(recipe, t);
  const isTreat = isPetTreat(recipe);
  const canRemix = allowAdaptations && !isTreat;
  const [planOpen, setPlanOpen] = useState(false);
  const { colors, scheme } = useThemePreference();
  const photo = usePhotoColors();
  const type = useTypography();
  const insets = useSafeAreaInsets();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [pastPhoto, setPastPhoto] = useState(false);
  const { progress: revealProgress, revealing, skip: skipReveal } = useSnapReveal(reveal, onRevealed);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tab, setTab] = useState<RecipeTab>('ingredients');
  const [barHeight, setBarHeight] = useState(0);
  const cover = recipeCover(recipe);
  useEffect(() => {
    setPhotoFailed(false);
  }, [cover.url]);
  const { isWide, isMediumUp, height: viewportHeight } = useBreakpoint();
  const { language: appLanguage } = useLanguagePreference();
  const { system: measurementSystem } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const { addFromRecipe } = useShoppingList();
  const {
    collections,
    createCollection,
    setMembershipsForRecipe,
    collectionsForRecipe,
  } = useCollections();
  const originalRef = useRef<RecipeContentSnapshot>(
    recipe.kitchen_original ?? {
      title: recipe.title,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories: recipe.calories,
      nutrition: recipe.nutrition ?? null,
      appliances: recipe.appliances,
    },
  );
  /** ADR 017: cleaned against the canonical steps; null = not analysed (section hidden). */
  const appliances = useMemo(
    () => recipeAppliancesOf({ appliances: recipe.appliances, instructions: recipe.instructions }),
    [recipe.appliances, recipe.instructions],
  );
  /** Untranslated content used as the source for every language switch. */
  const translationSourceRef = useRef<RecipeContentSnapshot | null>({
    title: recipe.title,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    calories: recipe.calories,
    nutrition: recipe.nutrition ?? null,
  });

  const [title, setTitle] = useState(localizedContent?.title ?? recipe.title);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareVersionOpen, setShareVersionOpen] = useState(false);
  const [baseServings, setBaseServings] = useState(recipe.servings);
  const [baseIngredients, setBaseIngredients] = useState<Ingredient[]>(
    localizedContent?.ingredients ?? recipe.ingredients,
  );
  const [baseInstructions, setBaseInstructions] = useState<Instruction[]>(
    localizedContent?.instructions ?? recipe.instructions,
  );
  const [calories, setCalories] = useState(recipe.calories);
  const [nutrition, setNutrition] = useState<RecipeNutrition | null>(recipe.nutrition ?? null);
  /** The count picked on the page. Null: the one the recipe opens at (`startingServings`). */
  const [pickedServings, setPickedServings] = useState<number | null>(null);
  const ownServingsRef = useRef(recipe.servings);
  const [tags, setTags] = useState<string[]>(recipe.tags ?? []);
  const [swapIndex, setSwapIndex] = useState<number | null>(null);
  const [shoppingListModalOpen, setShoppingListModalOpen] = useState(false);
  const [editTagsOpen, setEditTagsOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [translateModalOpen, setTranslateModalOpen] = useState(false);
  const [cookAlongOpen, setCookAlongOpen] = useState(false);
  const [cookAlongStartSeconds, setCookAlongStartSeconds] = useState(0);
  const [cookAlongSheetHeight, setCookAlongSheetHeight] = useState(0);
  const [activeVariant, setActiveVariant] = useState<RecipeVariantKey | null>(
    recipe.kitchen_adapted_summary ? 'custom' : null,
  );
  const [variantSummary, setVariantSummary] = useState<string | null>(
    recipe.kitchen_adapted_summary ?? null,
  );
  const [extractionStatus, setExtractionStatus] = useState(recipe.extraction_status);
  const [repairing, setRepairing] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [kitchenAdapted, setKitchenAdapted] = useState(Boolean(recipe.kitchen_adapted_summary));
  const [madeYoursOpen, setMadeYoursOpen] = useState(false);
  /** Adapted to the kitchen during this visit: the swaps play once more, now that they are news. */
  const [justAdapted, setJustAdapted] = useState(false);
  /** "Update your recipe?" or "Always use less garlic?" is being worked out or asked. */
  const [askingTweak, setAskingTweak] = useState(false);
  /** The note whose update the remix sheet is open for (PIN-237). */
  const [noteToRemix, setNoteToRemix] = useState<string | null>(null);
  /** The habit question waits here until that sheet has gone. */
  const habitAfterRemix = useRef<string | null>(null);
  /** The pet of the remix just used: its warning is offered once the sheet has gone (PIN-241). */
  const petAfterRemix = useRef<PetKey | null>(null);
  const [offeringPet, setOfferingPet] = useState(false);
  const [cookModeOpen, setCookModeOpen] = useState(false);
  // Pinchat (PIN-245): one conversation, in a sheet over the page or in a panel over cook mode. "Ask" shows only
  // where the server says this visitor has it. A guest who presses it signs up first and comes back to it open.
  const chatKey = chat ? recipeRefKey(chat) : null;
  // `chat` is a new object on every render of the screen; `chatKey` names it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chatRef = useMemo(() => chat ?? null, [chatKey]);
  const chatEnabled = useChatEnabled(chatRef != null);
  const [chatOpen, setChatOpen] = useState(false);
  const signedIn = user != null;
  const chatReady = chatRef != null && chatEnabled && signedIn;
  const chatShown = chatOpen && chatReady;
  const askChat =
    chatRef && chatEnabled
      ? () => {
          if (signedIn) {
            setChatOpen(true);
            return;
          }
          rememberChatIntent(chatRef);
          // The sign-up screen would open under cook mode's window.
          setCookModeOpen(false);
          const returnTo = safeReturnPath(
            chatRef.kind === 'hub' ? `/hub/${chatRef.id}` : chatRef.kind === 'share' ? `/s/${chatRef.token}` : null,
          );
          router.push({
            pathname: '/auth',
            params: { mode: 'signup', reason: 'recipe_chat', ...(returnTo ? { returnTo } : {}) },
          });
        }
      : null;
  useEffect(() => {
    if (chatRef && chatReady && takeChatIntent(chatRef)) setChatOpen(true);
  }, [chatRef, chatReady]);
  /** `afterCook`: opened by "I cooked this", so it offers to add a photo too. */
  const [cookedNote, setCookedNote] = useState<{ afterCook: boolean } | null>(null);
  /** From "Add a photo of yours" until the camera or the library has closed. */
  const [addingPhoto, setAddingPhoto] = useState(false);
  /** The pantry is asking what was used up. */
  const [usedUpOpen, setUsedUpOpen] = useState(false);
  /** Settles when the photo picker has closed: a question asked over it would be lost. */
  const photoPicked = useRef<Promise<void> | null>(null);
  /** Counts "I cooked this" taps, so the pantry can offer to take out what ran out (PIN-181). */
  const [cookedTimes, setCookedTimes] = useState(0);
  const [lastCookedAt, setLastCookedAt] = useState(recipe.last_cooked_at);
  const [cookCount, setCookCount] = useState(() => cookCountOf(recipe));
  /** The very first cook (PIN-193): being checked after the tap, then the celebration. */
  const [firstCook, setFirstCook] = useState<'checking' | 'open' | null>(null);
  const [cookNote, setCookNote] = useState(recipe.cook_note ?? '');
  const [activeLanguage, setActiveLanguage] = useState<RecipeLanguageCode | null>(
    localizedLanguage,
  );
  const videoPanelRef = useRef<RecipeVideoPanelHandle>(null);

  // A recipe still being made theirs (PIN-233) doesn't change under an open sheet, or under someone cooking from it.
  useHoldHubFit(
    recipeId,
    moreOpen ||
      planOpen ||
      shareBusy ||
      shareVersionOpen ||
      shareSheetOpen ||
      cookPhoto?.sharing === true ||
      shoppingListModalOpen ||
      editTagsOpen ||
      collectionModalOpen ||
      madeYoursOpen ||
      swapIndex !== null ||
      variantModalOpen ||
      translateModalOpen ||
      creditsOpen ||
      cookModeOpen ||
      chatShown ||
      cookAlongOpen ||
      firstCook !== null ||
      cookedNote !== null ||
      addingPhoto ||
      askingTweak ||
      offeringPet ||
      usedUpOpen ||
      repairing,
  );

  // The avoid list (PIN-105). Matched against the ingredients on screen, so a swap, a remix or a
  // translation is always reflected.
  const { profile: kitchen, known: kitchenKnown, failed: kitchenFailed, ready: kitchenReady, persist: saveKitchen, reload: reloadKitchen } = useKitchenProfile();
  const kitchenLoadedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // The hook loads on mount; coming back from Settings picks up a changed list.
      if (kitchenLoadedOnce.current) void reloadKitchen();
      kitchenLoadedOnce.current = true;
    }, [reloadKitchen]),
  );
  const servings =
    pickedServings ??
    startingServings(
      { servings: baseServings, courses: recipe.courses, tags: recipe.tags, treat_for: recipe.treat_for },
      kitchen.defaultServings,
    );
  const avoidMatches = useMemo(
    () =>
      isTreat
        ? NO_MATCHES
        : findAvoidMatches(
            baseIngredients.map((ing) => ing.name),
            kitchen,
          ),
    [baseIngredients, isTreat, kitchen],
  );
  // Food that is bad for the cook's dog or cat (PIN-241). Null without pets in the profile.
  const petsWarned = useMemo(
    () =>
      petWarning(
        baseIngredients.map((ing) => ing.name),
        kitchen.pets,
      ),
    [baseIngredients, kitchen.pets],
  );
  const hasAllergyMatches = avoidMatches.allergies.length > 0;
  const cookHasAllergies = hasAllergies(kitchen);
  /** Their allergies couldn't be read, so nothing was checked: said where the warning would be (PIN-266). */
  const notChecked = Boolean(kitchenFailed) && !isTreat && baseIngredients.length > 0;
  /** It was checked for their allergies, or couldn't be. */
  const allergiesSettled = isTreat || Boolean(kitchenReady) || Boolean(kitchenFailed);
  /** Cook mode or the video was opened by hand before that. */
  const startedEarly = useRef(false);
  /** What `autoStart` asked for is done, or the cook started by hand before it was. */
  const autoStarted = useRef(false);
  const pageRef = useRef<ScrollView>(null);
  const [checkingAgain, setCheckingAgain] = useState(false);
  async function checkAgain() {
    setCheckingAgain(true);
    const read = await reloadKitchen();
    setCheckingAgain(false);
    if (!read) showToast(t('avoid.uncheckedTitle'), 'error');
  }
  /** Set while the remix sheet is open for "Make it without these". */
  const [avoidInstruction, setAvoidInstruction] = useState<string | null>(null);

  // Remix 2.0 (PIN-204): the remix runs outside the sheet, so the cook can close it while Pinch works. When it
  // finishes with the sheet closed, a strip says so ("Your remix is ready · See it"); a failure is a toast.
  const remixKey = remixJobKey({ id: recipeId, original_url: recipe.original_url, title: recipe.title });
  const remixJob = useRemixJob(remixKey);
  const variantModalOpenRef = useRef(variantModalOpen);
  useEffect(() => {
    variantModalOpenRef.current = variantModalOpen;
  }, [variantModalOpen]);
  // Ready as soon as the first take is (PIN-206), not when the last one is.
  const remixHasTakes = remixJobHasTakes(remixJob);
  const [remixReadyShown, setRemixReadyShown] = useState(() => remixHasTakes && !variantModalOpen);
  const lastRemix = useRef({ status: remixJob?.status, hasTakes: remixHasTakes });
  useEffect(() => {
    const previous = lastRemix.current;
    lastRemix.current = { status: remixJob?.status, hasTakes: remixHasTakes };
    if (!remixHasTakes) setRemixReadyShown(false);
    if (previous.status !== 'running' || !remixJob || variantModalOpenRef.current) return;
    if (remixHasTakes && !previous.hasTakes) {
      setRemixReadyShown(true);
      haptics.remixReady();
    } else if (remixJob.status === 'failed' && remixJob.result.code !== 'auth_required') {
      showToast(remixError(remixJob.result, t, appLanguage).text, 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remixJob]);

  function openRemix() {
    setRemixReadyShown(false);
    setVariantModalOpen(true);
  }

  // "My appliances" (PIN-155). Not set (never saved, or signed out): nothing is checked, as before.
  const { kitchen: ownedKitchen, userId: applianceUserId } = useOwnedAppliances();
  const kitchenCheck = useMemo(() => checkKitchen(appliances, ownedKitchen), [appliances, ownedKitchen]);
  const askAboutAppliances = applianceUserId !== null && worthAskingAboutAppliances(appliances, ownedKitchen);

  /** "Make it without these": allergies, dislikes in this recipe, and appliances the kitchen doesn't have. */
  function openMakeWithout() {
    setAvoidInstruction(
      makeWithoutInstruction(
        kitchen,
        avoidMatches,
        applianceWorkaroundInstruction(kitchenCheck.missing, ownedKitchen),
      ),
    );
    openRemix();
  }

  /** "Make it mine": the same request an automatic adaptation sends. It starts as the sheet opens. */
  function openMakeItMine() {
    setAvoidInstruction(kitchenInstruction(kitchen));
    openRemix();
  }

  function openCookAlong(startSeconds = 0) {
    startedEarly.current = !allergiesSettled;
    autoStarted.current = true;
    setCookAlongStartSeconds(Math.max(0, Math.round(startSeconds)));
    setCookAlongOpen(true);
  }

  const recipeCollections = recipeId ? collectionsForRecipe(recipeId) : [];

  const scaledIngredients = scaleIngredients(baseIngredients, baseServings, servings);
  const pieces = piecesLine(recipe, servings, i18n.language, t('cookbook.servings', { count: servings }));
  const partHeadings = ingredientHeadings(baseIngredients);
  const partsAlsoIn = alsoUsedIn(baseIngredients);
  const repeats = repeatsInPlainList(baseIngredients);
  const swapTarget = swapIndex != null ? scaledIngredients[swapIndex] : null;
  const calorieDisplay = isTreat ? null : getCalorieDisplay(calories, baseServings, servings);
  // PIN-80: macros are a split of Pinch's calories, so none next to calories set by hand.
  const caloriesHandSet = recipe.locked_fields?.includes('calories') === true;
  const nutritionDisplay =
    calorieDisplay != null && !caloriesHandSet
      ? getNutritionDisplay(nutrition, baseServings, servings)
      : null;
  const isUpdating = (field: RecalcField) => updatingFields.includes(field);
  const updatingLabel = t('recipeEditor.updating');
  const sourceLanguage = resolveRecipeSourceLanguage(recipe);
  /**
   * The language `originalRef`'s text is in. The recipe's own language can change after it was taken (a swap on a
   * translation), so "Revert to original" saves it with the text (PIN-187). A kept original carries its own
   * (PIN-188), so this holds after the page is reopened too.
   */
  const originalLanguageRef = useRef(
    recipe.kitchen_original ? keptOriginalLanguage(recipe.kitchen_original, sourceLanguage) : sourceLanguage,
  );
  const contentLanguage =
    activeLanguage ?? (isRecipeLanguageCode(sourceLanguage) ? sourceLanguage : null);
  // Nothing bad for their pets was found. A treat for a pet has its own note (PIN-243).
  const petsClear = isTreat
    ? null
    : petsNothingFoundFor(
        { names: baseIngredients.map((ing) => ing.name), language: contentLanguage, partial: extractionStatus === 'partial' },
        kitchen.pets,
      );
  const unitLanguage = resolveCulinaryLanguage(activeLanguage, appLanguage);
  const textDirection = isRtlRecipeLanguage(contentLanguage) ? 'rtl' : 'ltr';
  // What Pinchat is told about the page: the language it shows, and the servings when the cook changed them.
  const chatView = isChatLanguage(contentLanguage) ? contentLanguage : null;
  const chatServings = servings !== recipe.servings ? servings : null;
  // Steps quote amounts too ("3 tbsp butter") — show them in the chosen system.
  const displayInstructions = useMemo(
    () =>
      baseInstructions.map((step) => ({
        ...step,
        text: displayStepText(step.text, baseIngredients, measurementSystem, unitLanguage, units, servings / Math.max(1, baseServings)),
      })),
    [baseInstructions, baseIngredients, measurementSystem, unitLanguage, units, servings, baseServings],
  );
  const appRtl = isRtlAppLanguage(appLanguage);
  const contentRtl = textDirection === 'rtl';
  const recipeRowDirection = contentRtl === appRtl ? 'row' : 'row-reverse';
  const durationLabels = {
    minutes: t('recipe.durationMin'),
    hours: t('recipe.durationHr'),
  };
  const costLabels = {
    $: t(COST_I18N_KEYS.$),
    $$: t(COST_I18N_KEYS.$$),
    $$$: t(COST_I18N_KEYS.$$$),
  } as const;

  // Sync auto-localized overlay from parent without rewriting canonical refs.
  useEffect(() => {
    translationSourceRef.current = {
      title: recipe.title,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories: recipe.calories,
      nutrition: recipe.nutrition ?? null,
    };
    // Keep the pre-adaptation snapshot. Overwriting from live recipe fields
    // would make "Revert to original" restore the adapted (or remixed) content.
    if (recipe.kitchen_original) {
      originalRef.current = {
        title: recipe.kitchen_original.title,
        servings: recipe.kitchen_original.servings,
        ingredients: recipe.kitchen_original.ingredients,
        instructions: recipe.kitchen_original.instructions,
        calories: recipe.kitchen_original.calories,
        nutrition: recipe.kitchen_original.nutrition ?? null,
        appliances: recipe.kitchen_original.appliances,
      };
      originalLanguageRef.current = keptOriginalLanguage(
        recipe.kitchen_original,
        resolveRecipeSourceLanguage(recipe),
      );
    }
    setBaseServings(recipe.servings);
    setCalories(recipe.calories);
    setNutrition(recipe.nutrition ?? null);
    // Another serving count arrived (an edit, or a read): what was picked was for the old one.
    if (ownServingsRef.current !== recipe.servings) setPickedServings(null);
    ownServingsRef.current = recipe.servings;
    setTags(recipe.tags ?? []);
    // An edit can complete a partial recipe: the banner follows the refreshed row.
    setExtractionStatus(recipe.extraction_status);
    // A hand edit clears the kitchen snapshot (ADR 018), so "Revert" goes with it.
    if (!recipe.kitchen_adapted_summary && !recipe.kitchen_original) {
      setKitchenAdapted((wasAdapted) => {
        if (wasAdapted) {
          setActiveVariant(null);
          setVariantSummary(null);
        }
        return false;
      });
    } else if (recipe.kitchen_adapted_summary) {
      // Adapted somewhere else than on this page: after a save from the Hub (PIN-233), or on another device.
      const summary = recipe.kitchen_adapted_summary;
      setKitchenAdapted((wasAdapted) => {
        if (!wasAdapted) {
          setActiveVariant('custom');
          setVariantSummary(summary);
        }
        return true;
      });
    }
    setLastCookedAt(recipe.last_cooked_at);
    setCookCount(cookCountOf({ last_cooked_at: recipe.last_cooked_at, cook_count: recipe.cook_count }));
    setCookNote(recipe.cook_note ?? '');

    if (localizedContent && localizedLanguage) {
      setTitle(localizedContent.title);
      setBaseIngredients(localizedContent.ingredients);
      setBaseInstructions(localizedContent.instructions);
      setActiveLanguage(localizedLanguage);
    } else {
      setTitle(recipe.title);
      setBaseIngredients(recipe.ingredients);
      setBaseInstructions(recipe.instructions);
      setActiveLanguage(null);
    }
  }, [
    recipe.title,
    recipe.servings,
    recipe.calories,
    recipe.nutrition,
    recipe.ingredients,
    recipe.instructions,
    recipe.tags,
    recipe.extraction_status,
    recipe.kitchen_adapted_summary,
    recipe.last_cooked_at,
    recipe.cook_count,
    recipe.cook_note,
    recipe.kitchen_original,
    localizedContent,
    localizedLanguage,
  ]);

  // When remix/swap mutates display while not translated, keep canonical ref in sync.
  useEffect(() => {
    if (activeLanguage != null) return;
    translationSourceRef.current = {
      title,
      servings: baseServings,
      ingredients: baseIngredients,
      instructions: baseInstructions,
      calories,
      nutrition,
    };
  }, [title, baseServings, baseIngredients, baseInstructions, calories, nutrition, activeLanguage]);

  useEffect(() => {
    if (activeLanguage != null) {
      const canonical = translationSourceRef.current;
      onContentChange?.({
        title: canonical?.title ?? recipe.title,
        servings: baseServings,
        ingredients: canonical?.ingredients ?? recipe.ingredients,
        instructions: canonical?.instructions ?? recipe.instructions,
        calories,
        nutrition,
      });
      return;
    }
    onContentChange?.({
      title,
      servings: baseServings,
      ingredients: baseIngredients,
      instructions: baseInstructions,
      calories,
      nutrition,
    });
  }, [
    title,
    baseServings,
    baseIngredients,
    baseInstructions,
    calories,
    nutrition,
    activeLanguage,
    onContentChange,
    recipe.title,
    recipe.ingredients,
    recipe.instructions,
  ]);

  function handleApplySubstitution(
    alternative: SubstitutionAlternative,
    nextInstructions: Instruction[],
  ) {
    if (swapIndex == null) return;
    const factor = baseServings / servings;
    const nextIngredients = baseIngredients.map((ing, i) =>
      i === swapIndex
        ? scaleIngredient(
            {
              // It takes the other's place, under the same heading.
              ...(ing.part ? { part: ing.part } : {}),
              name: alternative.name,
              unit: alternative.unit,
              quantity: alternative.quantity,
              metric: alternative.metric,
              spoons: alternative.spoons,
            },
            factor,
          )
        : ing,
    );
    setBaseIngredients(nextIngredients);
    setBaseInstructions(nextInstructions);
    // A swap on a translation makes what is on screen the recipe's text (same as remix), so the swap persists
    // instead of echoing the pre-swap translation source. Its language is saved with it, as on the web (PIN-187):
    // without it the recipe is, say, Spanish labelled English, and the next swap or translation is told the wrong one.
    if (activeLanguage != null) {
      setActiveLanguage(null);
      // A kept original stays in the recipe's language so far: write that in before the recipe takes the new one,
      // or a revert after reopening the page would save it under the new label (PIN-188).
      const keptOriginal = stampKeptOriginalLanguage(recipe.kitchen_original, sourceLanguage);
      onContentChange?.({
        title,
        servings: baseServings,
        ingredients: nextIngredients,
        instructions: nextInstructions,
        calories,
        nutrition,
        source_language: activeLanguage,
        ...(keptOriginal ? { kitchen_original: keptOriginal } : {}),
      });
    }
    setSwapIndex(null);
  }

  function handleApplyVariant(
    result: TransformedRecipePayload,
    variant: RecipeVariantKey,
    options?: RemixApplyOptions,
  ) {
    // The remix was made from what is on screen. Over a translation, that translation becomes the recipe's text:
    // its title stays with the new steps and its language is saved with them, as on the web (PIN-187).
    const promotedLanguage = activeLanguage;
    // "Make it without these" (the kitchen fix) keeps the recipe as it was before, so Revert still works after
    // leaving the page, here and on the web. An earlier kept original stays the one to go back to, unless it is in
    // another language than the text saved now. A remix keeps none.
    // The take says where it came from: the cook may have closed the sheet while it worked and come back by Remix.
    const kitchenFix = options?.kitchenFix ?? avoidInstruction != null;
    const shown: RecipeContentSnapshot = {
      title,
      servings: baseServings,
      ingredients: baseIngredients,
      instructions: baseInstructions,
      calories,
      nutrition,
      appliances: recipe.appliances,
    };
    const earlierOriginal = promotedLanguage == null ? recipe.kitchen_original : null;
    const before: RecipeContentSnapshot = earlierOriginal ?? shown;
    const note = options?.note;
    const beforeLanguage = earlierOriginal
      ? keptOriginalLanguage(earlierOriginal, sourceLanguage)
      : (promotedLanguage ?? sourceLanguage);
    setBaseServings(result.servings);
    setBaseIngredients(result.ingredients);
    setBaseInstructions(result.instructions);
    // A server from before PIN-80 sends no macros: show none rather than the old recipe's.
    const remixedNutrition = result.nutrition ?? null;
    setCalories(result.calories);
    setNutrition(remixedNutrition);
    // A remix for another number of people shows that number.
    if (result.servings !== baseServings) setPickedServings(result.servings);
    ownServingsRef.current = result.servings;
    petAfterRemix.current = petOfVariant(variant);
    setActiveVariant(variant);
    setVariantSummary(result.summary);
    setKitchenAdapted(kitchenFix);
    setJustAdapted(kitchenFix);
    if (kitchenFix) {
      originalRef.current = before;
      originalLanguageRef.current = beforeLanguage;
    }
    setActiveLanguage(null);
    translationSourceRef.current = {
      title,
      servings: result.servings,
      ingredients: result.ingredients,
      instructions: result.instructions,
      calories: result.calories,
      nutrition: remixedNutrition,
    };
    onContentChange?.({
      title,
      servings: result.servings,
      ingredients: result.ingredients,
      instructions: result.instructions,
      calories: result.calories,
      nutrition: remixedNutrition,
      kitchen_adapted_summary: kitchenFix ? result.summary : null,
      // With the note it came from (PIN-237), so the recipe knows that note is done.
      kitchen_original: kitchenFix ? { ...before, language: beforeLanguage, ...(note ? { from_note: note } : {}) } : null,
      // The server only sends appliances when the remix changed the steps (ADR 017).
      ...(result.appliances !== undefined ? { appliances: result.appliances } : {}),
      ...(promotedLanguage != null ? { source_language: promotedLanguage } : {}),
    });
    if (note) showToast(t('madeYours.noteDone'));
    else if (kitchenFix) {
      const always = user && !kitchen.autoApplyOnExtract && kitchenInstruction(kitchen) !== null;
      showToast(t('madeYours.madeToast'), 'success', {
        ...(always ? { action: { label: t('madeYours.always'), onPress: () => void makeEveryRecipeMine() } } : {}),
      });
    }
  }

  function handleRevertVariant() {
    const original = originalRef.current;
    setTitle(original.title);
    setBaseServings(original.servings);
    setBaseIngredients(original.ingredients);
    setBaseInstructions(original.instructions);
    setCalories(original.calories);
    setNutrition(original.nutrition ?? null);
    setPickedServings(null);
    setJustAdapted(false);
    setActiveVariant(null);
    setVariantSummary(null);
    setActiveLanguage(null);
    translationSourceRef.current = { ...original, nutrition: original.nutrition ?? null };
    setKitchenAdapted(false);
    onContentChange?.({
      ...original,
      nutrition: original.nutrition ?? null,
      kitchen_adapted_summary: null,
      kitchen_original: null,
      // The recipe may have taken a translation's language since (a swap or remix on one).
      source_language: originalLanguageRef.current,
    });
  }

  async function handleRepair() {
    if (repairing || extractionStatus !== 'partial' || !recipeHasSource(recipe)) return;

    if (!user) {
      router.push('/auth?mode=signup&reason=extract');
      return;
    }

    setRepairing(true);
    const canonical = translationSourceRef.current ?? {
      title: recipe.title,
      servings: baseServings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories,
      nutrition,
    };
    const request = {
      title: canonical.title,
      servings: canonical.servings,
      ingredients: canonical.ingredients,
      instructions: canonical.instructions,
      calories: canonical.calories,
      estimated_time_minutes: recipe.estimated_time_minutes,
      cost_estimate: recipe.cost_estimate,
      effort_level: recipe.effort_level,
      tags: recipe.tags,
      source_language: recipe.source_language,
      original_url: recipe.original_url,
    };
    const requestKey = repairRequestKey(request);

    try {
      const result = await repairRecipe(request);

      if (result.code === 'insufficient_credits') {
        setCreditsOpen(true);
        return;
      }
      if (result.code === 'auth_required' || result.code === 'guest_limit' || result.code === 'guest_id_required') {
        router.push('/auth?mode=signup&reason=extract');
        return;
      }
      if (result.status === 'failed' || !result.sealed_recipe || !result.reservation_id) {
        Alert.alert(
          t('recipe.repairFailedTitle'),
          serverErrorText(result, t, appLanguage, 'recipe.repairFailed', REPAIR_ERROR_KEYS),
        );
        return;
      }

      const summary = result.summary?.trim() || t('recipe.repairDefaultSummary');
      const apply = await askConfirm({
        title: t('recipe.repairApplyTitle'),
        message: t('recipe.repairApplyBody', { summary }),
        confirmLabel: t('recipe.repairApply'),
      });
      if (!apply) {
        if (result.reservation_id) {
          await settleRepairRecipe('abort', result.reservation_id, result.request_id);
        }
        if (result.request_id) await clearExtractionRequestId(requestKey, result.request_id);
        return;
      }

      // The server releases the repaired recipe only once the credit is committed.
      const settled = await settleRepairRecipe(
        'commit',
        result.reservation_id,
        result.request_id,
        result.sealed_recipe,
      );
      if (settled.status === 'failed' || !settled.recipe) {
        await settleRepairRecipe('abort', result.reservation_id, result.request_id);
        Alert.alert(t('recipe.repairFailedTitle'), t('recipe.repairFailed'));
        return;
      }
      if (result.request_id) await clearExtractionRequestId(requestKey, result.request_id);

      const next = settled.recipe;
      setTitle(next.title);
      setBaseServings(next.servings);
      setBaseIngredients(next.ingredients);
      setBaseInstructions(next.instructions);
      setCalories(next.calories ?? undefined);
      setNutrition(next.nutrition ?? null);
      setPickedServings(null);
      setExtractionStatus(next.extraction_status);
      setActiveLanguage(null);
      translationSourceRef.current = {
        title: next.title,
        servings: next.servings,
        ingredients: next.ingredients,
        instructions: next.instructions,
        calories: next.calories ?? undefined,
        nutrition: next.nutrition ?? null,
      };
      originalRef.current = translationSourceRef.current;
      originalLanguageRef.current = sourceLanguage;
      onRepairApplied?.(next);
    } catch {
      Alert.alert(t('recipe.repairFailedTitle'), t('recipe.repairFailed'));
    } finally {
      setRepairing(false);
    }
  }

  async function handleSaveTranslation(result: TranslatedRecipePayload, language: RecipeLanguageCode) {
    await onTranslationPersist?.(language, {
      title: result.title,
      ingredients: result.ingredients,
      instructions: result.instructions,
    });
  }

  /** Runs once the translate sheet has gone (iOS stall, PIN-207), after `handleSaveTranslation`. */
  function handleApplyTranslation(result: TranslatedRecipePayload, language: RecipeLanguageCode) {
    if (!translationSourceRef.current) {
      translationSourceRef.current = {
        title: recipe.title,
        servings: baseServings,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        calories,
        nutrition,
      };
    }
    onTranslationShown?.(language, {
      title: result.title,
      ingredients: result.ingredients,
      instructions: result.instructions,
    });
    setTitle(result.title);
    setBaseIngredients(result.ingredients);
    setBaseInstructions(result.instructions);
    setActiveLanguage(language);
  }

  function handleShowOriginalLanguage() {
    const prior = translationSourceRef.current ?? originalRef.current;
    setTitle(prior.title);
    setBaseServings(prior.servings);
    setBaseIngredients(prior.ingredients);
    setBaseInstructions(prior.instructions);
    setCalories(prior.calories);
    setNutrition(prior.nutrition ?? null);
    setActiveLanguage(null);
  }

  const sourceShareUrl = recipeSourceShareUrl(recipe.original_url);
  // Saved recipes of a signed-in user get a Pinch link (PIN-110); anything else can only pass on its source.
  const pinchShareRecipeId = user && recipeId && !recipeId.startsWith('guest-') ? recipeId : null;
  // The pantry is the account's: only a signed-in person's saved recipe offers it.
  const pantryUserId = user && recipeId && !recipeId.startsWith('guest-') ? user.id : null;
  const canShare = Boolean(pinchShareRecipeId || sourceShareUrl);

  /** The first time a recipe is cooked: the celebration if nothing was ever cooked before, else the note. */
  async function afterFirstCook() {
    if (!recipeId) {
      setCookedNote({ afterCook: true });
      return;
    }
    setFirstCook('checking');
    const first = await (recipeId.startsWith('guest-') ? isFirstGuestCookEver(recipeId) : isFirstCookEver(recipeId)).catch(
      () => false,
    );
    setFirstCook(first ? 'open' : null);
    if (!first) setCookedNote({ afterCook: true });
  }

  /** `whenGone`: from a sheet, so the camera or library opens once the sheet has gone. */
  function addPhoto(whenGone: (change: () => void) => void = (change) => change()) {
    if (!cookPhoto) return;
    // At once, not when the sheet has gone: the pantry's question would take the gap between the two.
    setAddingPhoto(true);
    photoPicked.current = new Promise<void>((picked) => {
      whenGone(
        () =>
          void cookPhoto.pick().finally(() => {
            setAddingPhoto(false);
            picked();
          }),
      );
    });
  }

  function stampCooked(from: RecipeCookedFrom) {
    if (!onCookedChange) return;
    const at = new Date().toISOString();
    const count = cookCountAfter({ last_cooked_at: lastCookedAt, cook_count: cookCount }, at);
    // Cooking is what makes people save (and come back for) more recipes, so it is the number to watch.
    captureRecipeCooked({ from, again: Boolean(lastCookedAt) });
    haptics.cooked();
    setLastCookedAt(at);
    setCookCount(count);
    onCookedChange({ last_cooked_at: at, cook_note: cookNote });
    if (!lastCookedAt) void afterFirstCook();
    else if (!cookPhoto) showToast(t('recipe.cookedTimes', { count }));
    else {
      showToast(t('recipe.cookedTimes', { count }), 'success', {
        action: { label: t('recipeEditor.photo.add'), onPress: () => addPhoto() },
      });
    }
    if (pantryUserId) setCookedTimes((n) => n + 1);
    // May show the OS rating sheet once someone has cooked more than once (PIN-61)
    void recordCookForReviewPrompt();
  }

  async function sendShareLink(url: string, kind: 'link' | 'source') {
    setShareSheetOpen(true);
    try {
      if ((await shareRecipe({ title, url })) === 'shared') captureRecipeShared({ kind, outcome: 'shared' });
    } catch {
      void showNotice({ title: t('recipe.shareFailedTitle'), message: t('common.tryAgain') });
    } finally {
      setShareSheetOpen(false);
    }
  }

  // One tap straight to the share sheet, like other apps. Only the cook's own version first asks what the link may
  // say about it (PIN-238). The link stays live until the recipe (or the account) is deleted; there is no separate
  // "stop sharing" in the app (PIN-110).
  async function handleShare() {
    if (shareBusy) return;
    captureRecipeShareStarted(pinchShareRecipeId ? 'link' : 'source');
    if (!pinchShareRecipeId) {
      if (sourceShareUrl) await sendShareLink(sourceShareUrl, 'source');
      return;
    }
    if (isOwnVersion(recipe)) {
      setShareVersionOpen(true);
      return;
    }
    await shareNow(pinchShareRecipeId);
  }

  async function shareNow(savedId: string) {
    setShareBusy(true);
    const result = await createRecipeShare(savedId);
    setShareBusy(false);
    if (result.status === 'ok') {
      await sendShareLink(result.url, 'link');
    } else if (sourceShareUrl) {
      await sendShareLink(sourceShareUrl, 'source');
    } else {
      void showNotice({
        title: t('recipe.shareFailedTitle'),
        message: serverErrorText(result, t, appLanguage, 'common.tryAgain', SHARE_ERROR_KEYS),
      });
    }
  }

  const translationSource = translationSourceRef.current ?? {
    title: recipe.title,
    servings: baseServings,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    calories,
    nutrition,
  };

  const sourceVideo = getRecipeVideoInfo(
    recipe.original_url,
    recipe.platform,
    recipe.source_video_url,
  );
  const hasStepTimestamps = useMemo(
    () => baseInstructions.some((step) => step.timestamp_seconds != null),
    [baseInstructions],
  );
  const hasUnknownAmounts = recipeHasUnknownAmounts(scaledIngredients, measurementSystem);

  // "Made yours": what fits this recipe to this cook, under the title.
  const swaps = useMemo(
    () => (kitchenAdapted && activeLanguage == null ? swapsSinceOriginal(recipe, kitchen) : []),
    [kitchenAdapted, activeLanguage, recipe, kitchen],
  );
  const { names: homeNames } = useHomeNames(pantryUserId !== null);
  const madeYoursItems = madeYours({
    ingredients: baseIngredients,
    ownServings: baseServings,
    servings,
    adapted: kitchenAdapted,
    swaps,
    fromNote: Boolean(recipe.kitchen_original?.from_note),
    profile: kitchen,
    system: measurementSystem,
    homeNames: pantryUserId !== null ? (homeNames ?? []) : [],
  });
  const offerMakeItMine =
    canRemix &&
    fitting === null &&
    activeVariant == null &&
    offersMakeItMine({
      profile: kitchen,
      recipe: {
        ingredients: baseIngredients,
        diets: recipe.diets,
        extraction_source: recipe.extraction_source,
        extraction_status: extractionStatus,
      },
      justSaved: reveal || fromShare,
    });
  // Nothing set up yet: one invite, until it is closed.
  const [inviteOpen, setInviteOpen] = useState(false);
  // Having a pet says nothing about how the cook eats, so it doesn't take the invite away.
  const canInvite = pantryUserId !== null && !isTreat && kitchenKnown && kitchenProfileIsEmpty({ ...kitchen, pets: undefined });
  useEffect(() => {
    if (!canInvite || !pantryUserId) {
      setInviteOpen(false);
      return;
    }
    let active = true;
    void inviteClosed(pantryUserId).then((closed) => {
      if (active) setInviteOpen(!closed);
    });
    return () => {
      active = false;
    };
  }, [canInvite, pantryUserId]);

  /** Turns on adapting every new recipe, from the toast after this one was. */
  async function makeEveryRecipeMine() {
    const saved = await saveKitchen({ ...kitchen, autoApplyOnExtract: true });
    if (saved) showToast(t('madeYours.alwaysOn'));
    else showToast(t('madeYours.alwaysFailed'), 'error');
  }

  /**
   * After a note is saved, one question at a time: first whether to put it into this recipe (PIN-237), then whether it
   * is a habit. The pantry's question waits for both.
   */
  async function askAboutNote(note: string) {
    // "Less salt" about the dog's biscuits is no habit of the cook's.
    if (!recipeId || !note.trim() || isTreat) return;
    setAskingTweak(true);
    // "Add a photo" keeps the note and opens the picker in the same tap, after this has started.
    await Promise.resolve();
    await photoPicked.current;
    const remixing = await offerNoteUpdate(recipeId, note).catch(() => false);
    if (remixing) habitAfterRemix.current = note;
    else await askAboutHabit(note);
  }

  /** "Update your recipe?" with the exact new amounts. True when the remix sheet opened to make the new version. */
  async function offerNoteUpdate(id: string, note: string): Promise<boolean> {
    if (!allowAdaptations || !onContentChange) return false;
    const account = pantryUserId ?? 'guest';
    const update = noteToOffer({
      recipeId: id,
      note,
      shown: { ingredients: baseIngredients, instructions: baseInstructions },
      original: recipe.kitchen_original,
      language: unitLanguage,
      declined: await declinedNotes(account),
      canRemix: pantryUserId !== null,
    });
    if (!update) return false;
    const reading = { system: measurementSystem, units, language: unitLanguage, ownServings: baseServings };
    const body =
      update.kind === 'amounts'
        ? `${t('madeYours.noteBody')}\n\n${update.changes.map((change) => noteChangeText(change, { ...reading, servings }, t)).join('\n')}`
        : t('madeYours.noteRemixBody');
    const yes = await askConfirm({
      title: t('madeYours.noteTitle'),
      message: `${body}\n\n${t('madeYours.noteUndo')}`,
      confirmLabel: t(update.kind === 'amounts' ? 'madeYours.noteYes' : 'madeYours.noteSee'),
      cancelLabel: t('madeYours.noteNo'),
    });
    logTap(`recipe.note_update.${yes ? 'confirm' : 'cancel'}`);
    if (!yes) {
      await declineNote(account, noteAnswerKey(id, note));
      return false;
    }
    if (update.kind === 'remix') {
      setNoteToRemix(note);
      setAvoidInstruction(noteRemixInstruction(update, allergyInstruction(kitchen)));
      openRemix();
      return true;
    }
    handleApplyVariant(
      {
        servings: baseServings,
        ingredients: update.ingredients,
        instructions: update.instructions,
        calories,
        nutrition,
        summary: noteUpdateSummary(update.changes, reading, recipe.kitchen_adapted_summary, t),
      },
      'custom',
      { kitchenFix: true, note },
    );
    return false;
  }

  /** The remix sheet has gone: the one question it held back can be asked. */
  function handleRemixGone() {
    const note = habitAfterRemix.current;
    const pet = petAfterRemix.current;
    habitAfterRemix.current = null;
    petAfterRemix.current = null;
    if (note) void askAboutHabit(note);
    else if (pet) void offerPetWarning(pet);
  }

  /**
   * Someone who makes a dish dog-friendly probably has a dog: offer the warning, once for each pet (PIN-241). Only with
   * their real profile read: saving over one that wasn't would lose their allergies.
   */
  async function offerPetWarning(pet: PetKey) {
    if (!kitchenKnown || kitchen.pets?.includes(pet) || askingTweak || usedUpOpen) return;
    setOfferingPet(true);
    try {
      const account = user?.id ?? 'guest';
      if (await petOfferAnswered(account, pet)) return;
      const yes = await askConfirm({
        title: t(`pets.offerTitle.${pet}`),
        message: t('pets.settingHint'),
        confirmLabel: t('pets.offerYes'),
        cancelLabel: t('pets.offerNo'),
      });
      logTap(`recipe.pet_offer.${yes ? 'confirm' : 'cancel'}`);
      // A yes that couldn't be saved may be asked again.
      if (yes && !(await saveKitchen({ ...kitchen, pets: togglePet(kitchen.pets, pet) }))) {
        showToast(t('pets.saveFailed'), 'error');
        void reloadKitchen();
        return;
      }
      await answerPetOffer(account, pet);
      if (yes) showToast(t('pets.offerDone', { settings: t('settings.recipePreferences') }));
    } finally {
      setOfferingPet(false);
    }
  }

  /** The same note on a second recipe is a habit: ask once whether to keep it (noteTweaks.ts). */
  async function askAboutHabit(note: string) {
    try {
      if (!pantryUserId || !recipeId) return;
      const declined = await declinedTweaks(pantryUserId);
      const noted = { id: recipeId, cook_note: note, ingredients: baseIngredients };
      const tweak = tweakToAsk(noted, savedLibraryRecipes(pantryUserId), kitchen, declined);
      if (!tweak) return;
      const title = { less: 'madeYours.askLess', more: 'madeYours.askMore', without: 'madeYours.askWithout' } as const;
      const yes = await askConfirm({
        title: t(title[tweak.kind], { food: tweak.food }),
        message: t('madeYours.askBody'),
        confirmLabel: t('madeYours.askYes'),
        cancelLabel: t('madeYours.askNo'),
      });
      if (!yes) {
        await declineTweak(pantryUserId, tweakKey(tweak));
        return;
      }
      const saved = await saveKitchen(withTweak(kitchen, tweak));
      if (saved) showToast(t('madeYours.remembered'));
      else showToast(t('madeYours.rememberFailed'), 'error');
    } finally {
      setAskingTweak(false);
    }
  }

  async function handleStepTimestamp(seconds: number) {
    if (sourceVideo.mode === 'none' || !recipe.original_url) return;
    if (videoPanelRef.current) {
      videoPanelRef.current.seekTo(seconds);
      return;
    }
    openCookAlong(seconds);
  }

  useEffect(() => {
    if (translating) announce(t('recipe.translating'));
  }, [translating, t]);
  useEffect(() => {
    if (fitting === 'working') announce(t('madeYours.fitting'));
  }, [fitting, t]);

  // Sent here to start at once (the Library's "Start cooking" and play buttons): open it once, never again on a
  // re-render after the cook closes it. The screen forgets the request through onAutoStarted.
  const canAutoCook = baseInstructions.length > 0;
  const canAutoPlay = sourceVideo.mode !== 'none' && Boolean(recipe.original_url);
  useEffect(() => {
    if (!autoStart) return;
    // Until then the page shows; starting by hand meanwhile counts too.
    if (!allergiesSettled && !autoStarted.current) return;
    const already = autoStarted.current;
    autoStarted.current = true;
    if (already || hasAllergyMatches || notChecked) {
      // Their own tap, or the warning, is what they see.
    } else if (autoStart === 'cook' && canAutoCook) {
      setCookModeOpen(true);
    } else if (autoStart === 'video' && canAutoPlay) {
      setCookAlongStartSeconds(0);
      setCookAlongOpen(true);
    }
    onAutoStarted?.();
  }, [allergiesSettled, autoStart, canAutoCook, canAutoPlay, hasAllergyMatches, notChecked, onAutoStarted]);

  // Started by hand before their allergies had loaded, and it has one: back to the page, where the warning is.
  useEffect(() => {
    if (!startedEarly.current || !kitchenReady) return;
    startedEarly.current = false;
    if (!hasAllergyMatches) return;
    setCookModeOpen(false);
    setCookAlongOpen(false);
    setCookAlongSheetHeight(0);
    pageRef.current?.scrollTo({ y: 0, animated: false });
  }, [hasAllergyMatches, kitchenReady]);

  function changeServings(next: number) {
    const clamped = Math.max(1, next);
    setPickedServings(clamped);
    announce(t('cookbook.servings', { count: clamped }));
  }

  const sideCookAlong = isWide && sourceVideo.mode !== 'none';
  const splitRecipeBody = isWide && !sideCookAlong;

  // ---- Night Market layout (PIN-177) ----

  const hasPicture = Boolean(cover.url) && !photoFailed;
  const overPhoto = immersive && hasPicture;
  const heroHeight = 380 + insets.top;
  const goBack = onBack ?? (() => goBackOrHome('/'));
  // Back and the page's buttons float above the scroll view, so a tap while the page still glides isn't swallowed
  // and back is there however far down they read. Beside a cook-along panel they stay on the photo.
  const floatTopRow = immersive && !sideCookAlong;
  const hasIngredients = scaledIngredients.length > 0;
  const hasSteps = baseInstructions.length > 0;
  const useTabs = hasIngredients && hasSteps && !splitRecipeBody;
  const showIngredients = hasIngredients && (!useTabs || tab === 'ingredients');
  const showSteps = hasSteps && (!useTabs || tab === 'steps');
  const hasVideo = sourceVideo.mode !== 'none' && Boolean(recipe.original_url);
  const videoLabel = !hasVideo
    ? ''
    : sourceVideo.platform === 'web'
      ? t('cookAlong.website')
      : sourceVideo.platform === 'unknown'
        ? t('cookAlong.video')
        : getRecipePlatformLabel(sourceVideo.platform);
  const heroCookAlong: HeroCookAlong | null =
    hasVideo && !sideCookAlong
      ? {
          hint: hasStepTimestamps ? t('web.recipe.cookAlongHint', { platform: videoLabel }) : videoLabel,
          accessibilityLabel: `${t('cookAlong.title')}: ${t('cookAlong.playInPinch')}, ${videoLabel}`,
          onPress: () => openCookAlong(0),
        }
      : null;

  // Without a photo to sit on, or with an allergy warning, which comes before every button that starts cooking (PIN-259).
  const videoInTile = heroCookAlong != null && (!hasPicture || hasAllergyMatches || notChecked);

  const source = recipeSource(recipe);
  const originalUrl = originalLink(source, recipe.original_url);
  const origin = recipeOriginChip(recipe);
  // An Ask Pinch recipe names the sites it was written from (PIN-65); null when it is not one.
  const askedFrom = askSources(recipe);
  const aiLabelledBy = aiLabelPlatform(recipe);
  const badge = source
    ? source.platform === 'photo'
      ? t('web.recipe.savedFromPhoto')
      : t('web.recipe.savedFrom', {
          source: [source.name ?? t('web.library.sourceWebsite'), source.handle].filter(Boolean).join(' · '),
        })
    : origin === 'asked'
      ? t('recipe.askedChip')
      : origin === 'invented'
      ? t('recipe.inventedChip')
      : origin === 'written'
        ? t('recipeEditor.originChip')
        : null;

  // The longer the name, the smaller it is set, so it stays a headline and not a paragraph (as on the web).
  const titleFontSize = title.length <= 16 ? 34 : title.length <= 34 ? 30 : 26;
  const titleStyle: TextStyle = {
    fontSize: titleFontSize,
    lineHeight: Math.round(titleFontSize * (type.rtl ? 1.25 : 1.08)),
    letterSpacing: type.tracking(-0.03, titleFontSize),
    writingDirection: textDirection,
    textAlign: textDirection === 'rtl' ? ('right' as const) : ('left' as const),
  };

  const menuItems: RecipeMenuItem[] = [];
  if (onEdit) {
    menuItems.push({ key: 'edit', icon: 'create-outline', label: t('recipeEditor.titleEdit'), onPress: onEdit, trackId: 'recipe.title_edit' });
  }
  // A saved recipe of a signed-in cook can go into the meal plan (PIN-77).
  if (onEdit && pinchShareRecipeId && !isTreat) {
    menuItems.push({ key: 'plan', icon: 'calendar-outline', label: t('plan.add.title'), onPress: () => setPlanOpen(true), trackId: 'recipe.add_to_plan' });
  }
  const fixesStart = menuItems.length > 0;
  const canRepair = allowAdaptations && extractionStatus === 'partial' && recipeHasSource(recipe);
  if (canRepair) {
    menuItems.push({
      key: 'repair',
      icon: 'construct-outline',
      label: t('recipe.repairAction'),
      hint: t('recipe.repairHint'),
      onPress: () => void handleRepair(),
      disabled: repairing,
      trackId: 'recipe.repair',
      groupStart: fixesStart,
    });
  }
  if (activeVariant != null) {
    menuItems.push({
      key: 'revert',
      icon: 'arrow-undo-outline',
      label: t('recipe.revertOriginal'),
      onPress: handleRevertVariant,
      trackId: 'recipe.remix.revert',
      groupStart: fixesStart && !canRepair,
    });
  }
  if (activeLanguage != null) {
    menuItems.push({
      key: 'original_language',
      icon: 'language-outline',
      label: t('recipe.showOriginal'),
      onPress: handleShowOriginalLanguage,
      trackId: 'recipe.show_original_language',
      groupStart: fixesStart && !canRepair && activeVariant == null,
    });
  }
  if (onDiscard) {
    menuItems.push({
      key: 'discard',
      icon: 'trash-outline',
      label: t('web.snap.discard'),
      onPress: onDiscard,
      trackId: 'recipe_preview.discard',
      danger: true,
      groupStart: menuItems.length > 0,
    });
  }

  const topActions = (variant: 'photo' | 'tile') => {
    const heart = onToggleFavorite ? (
      <IconButton
        variant={variant}
        icon={isFavorite ? 'heart' : 'heart-outline'}
        color={isFavorite ? (variant === 'photo' ? photo.scrimPrimary : colors.primary) : undefined}
        label={isFavorite ? t('library.removeFavorite') : t('library.addFavorite')}
        selected={isFavorite === true}
        trackId="recipe.favorite"
        onPress={onToggleFavorite}
      />
    ) : null;
    const share = canShare ? (
      <IconButton
        variant={variant}
        icon="share-outline"
        label={t('recipe.share')}
        trackId={pinchShareRecipeId ? 'recipe.share' : 'recipe.share_source'}
        disabled={shareBusy}
        onPress={() => void handleShare()}
      />
    ) : null;
    const more =
      menuItems.length > 0 ? (
        <IconButton
          variant={variant}
          icon="ellipsis-horizontal"
          label={t('a11y.moreOptions')}
          trackId="recipe.more"
          onPress={() => setMoreOpen(true)}
        />
      ) : null;
    if (!heart && !share && !more) return null;
    return (
      <>
        {heart}
        {share}
        {more}
      </>
    );
  };

  const hero = (
    <RecipeHero
      imageUrl={hasPicture ? cover.url ?? null : null}
      aiGenerated={cover.generated}
      onPhotoError={() => setPhotoFailed(true)}
      drawingPicture={!hasPicture && isUpdating('image')}
      immersive={immersive}
      topInset={insets.top}
      onBack={immersive ? goBack : undefined}
      actions={topActions}
      cookAlong={videoInTile ? null : heroCookAlong}
      floatingTopRow={floatTopRow}
    />
  );

  const showNutritionPanel = calorieDisplay != null && nutritionDisplay != null && !isUpdating('calories');
  const facts: ReactNode[] = [];
  if (isUpdating('estimated_time_minutes')) {
    facts.push(
      <RecipeUpdatingFact key="time" field={t('recipeEditor.fields.time')} label={t('web.recipe.factTime')} updating={updatingLabel} />,
    );
  } else if (recipe.estimated_time_minutes != null) {
    facts.push(
      <RecipeFact
        key="time"
        value={formatRecipeDuration(recipe.estimated_time_minutes, durationLabels)}
        label={t('web.recipe.factTime')}
      />,
    );
  }
  facts.push(
    <RecipeFact
      key="servings"
      value={servings}
      label={t('recipe.servings')}
      spoken={t('cookbook.servings', { count: servings })}
    />,
  );
  if (isUpdating('calories') && !isTreat) {
    facts.push(
      <RecipeUpdatingFact key="calories" field={t('recipeEditor.fields.calories')} label={t('web.recipe.factCalories')} updating={updatingLabel} />,
    );
  } else if (calorieDisplay != null && !showNutritionPanel) {
    // With the macros, calories sit in the per-serving panel instead.
    facts.push(
      <RecipeFact
        key="calories"
        value={calorieDisplay.perServing.toLocaleString()}
        label={t('web.recipe.factCalories')}
        spoken={t('recipe.calPerServing', { count: calorieDisplay.perServing })}
      />,
    );
  }
  if (isUpdating('cost_estimate')) {
    facts.push(
      <RecipeUpdatingFact key="cost" field={t('recipeEditor.fields.cost')} label={t('web.recipe.factCost')} updating={updatingLabel} />,
    );
  } else if (recipe.cost_estimate) {
    facts.push(
      <RecipeFact
        key="cost"
        value={<CostDots tier={recipe.cost_estimate} />}
        label={costLabels[recipe.cost_estimate]}
        spoken={t('recipe.cost.a11y', {
          label: costLabels[recipe.cost_estimate],
          count: costFilledCount(recipe.cost_estimate),
        })}
      />,
    );
  }

  // On the allergy warning, or on the foods they don't like when there is no allergy.
  const makeWithoutButton = canRemix ? (
    <Button
      variant={hasAllergyMatches ? 'primary' : 'secondary'}
      size="sm"
      trackId="recipe.avoid.make_without"
      onPress={openMakeWithout}
    >
      {t('avoid.makeWithout')}
    </Button>
  ) : undefined;
  const startCooking = () => {
    startedEarly.current = !allergiesSettled;
    autoStarted.current = true;
    setCookModeOpen(true);
  };
  const showBar = immersive && (hasSteps || hasIngredients || primaryAction != null || askChat != null);
  const toastClearance = showBar ? barHeight : 0;
  useFocusEffect(
    useCallback(() => {
      setToastClearance(toastClearance);
      return () => setToastClearance(0);
    }, [toastClearance]),
  );
  const barIconStyle = { width: 56, height: 56, borderRadius: 16 };
  const contentWidth =
    isMediumUp && !sideCookAlong
      ? { width: '100%' as const, maxWidth: splitRecipeBody ? 1040 : RecipeReadingWidth, alignSelf: 'center' as const }
      : null;

  // Shown on the page and, to look at only, in cook mode.
  const ingredientRows = scaledIngredients.map((ing, index) => ({
    key: `${ing.name}-${index}`,
    name: ing.name,
    amount:
      displayIngredientAmount(ing, { system: measurementSystem, language: unitLanguage, units }) ||
      // A repeat without an amount adds nothing to the row above it.
      (repeats[index].repeatOf === null ? t('recipe.amountUnknown') : ''),
    isPinch: displayedAmountIsPinch(ing, { system: measurementSystem }),
    avoid: avoidMatches.byIngredient[index] ?? null,
    updating: isUpdating('ingredient_amounts') && !ing.metric && !ing.spoons,
    heading: partHeadings[index],
    alsoIn: partsAlsoIn[index],
    ...repeats[index],
  }));
  const amountHints = (
    <>
      {recipeHasGuessedAmounts(scaledIngredients) ? (
        <Text variant="caption" tone="muted">
          {t('recipe.amountsGuessedHint')}
        </Text>
      ) : null}
      {hasUnknownAmounts && recipeHasSource(recipe) ? (
        <Text variant="caption" tone="muted">
          {t('recipe.amountsUnknownHint')}
        </Text>
      ) : null}
    </>
  );

  const ingredientsSection = showIngredients ? (
    <RevealBox progress={revealProgress} at={INGREDIENTS_HEAD} style={{ gap: 12, minWidth: 0, flex: splitRecipeBody ? 1 : undefined }}>
      {!useTabs ? (
        <SectionHeading
          title={t('recipe.ingredients')}
          count={t('recipe.itemCount', {
            count: repeats.filter((row) => row.repeatOf === null).length,
          })}
        />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Stepper
          value={servings}
          onChange={changeServings}
          min={1}
          label={t('recipe.servings')}
          decreaseLabel={t('recipe.decreaseServings')}
          increaseLabel={t('recipe.increaseServings')}
          spokenValue={t('cookbook.servings', { count: servings })}
          trackId="recipe.servings"
        >
          {/* A person icon and the count, so the stepper and spoons/grams share a row on a phone. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <KitIcon icon="people-outline" size={16} color={colors.textSecondary} />
            <Text
              numberOfLines={1}
              style={{ ...type.font('body', 'bold'), fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] }}
            >
              {servings}
            </Text>
          </View>
        </Stepper>
        <MeasurementToggle compact trackId="recipe.measurement" />
      </View>
      {pieces ? (
        <Text weight="semibold" style={{ fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] }}>
          {pieces}
        </Text>
      ) : null}
      {calorieDisplay != null ? (
        <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {nutritionDisplay != null && !isUpdating('calories')
            ? t('recipe.nutritionTotal', {
                calories: calorieDisplay.total.toLocaleString(),
                protein: nutritionDisplay.total.protein_g.toLocaleString(),
                carbs: nutritionDisplay.total.carbs_g.toLocaleString(),
                fat: nutritionDisplay.total.fat_g.toLocaleString(),
              })
            : t('recipe.calTotal', { count: calorieDisplay.total.toLocaleString() })}
        </Text>
      ) : null}
      {measurementSystem === 'metric' ? (
        <Text variant="caption" tone="muted">
          {t('measurement.metricHint')}
        </Text>
      ) : null}
      {isUpdating('ingredient_amounts') ? (
        <UpdatingText label={updatingLabel} field={t('recipeEditor.fields.quantity')} />
      ) : null}
      <RecipeIngredientList
        rows={ingredientRows}
        direction={textDirection}
        rowDirection={recipeRowDirection}
        onSwap={canRemix ? (index) => setSwapIndex(index) : undefined}
        updatingLabel={updatingLabel}
        reveal={revealProgress}
      />
      {amountHints}
      {!immersive ? (
        <Button
          variant="outline"
          fullWidth
          icon="cart-outline"
          trackId="recipe.add_to_shopping_list"
          onPress={() => setShoppingListModalOpen(true)}
        >
          {t('addToList.title')}
        </Button>
      ) : null}
    </RevealBox>
  ) : null;

  const stepCount = t('recipe.stepCount', {
    count: baseInstructions.length,
  });
  const stepsSection = showSteps ? (
    <RevealBox progress={revealProgress} at={SNAP_REVEAL.rest} style={{ gap: 12, minWidth: 0, flex: splitRecipeBody ? 1.2 : undefined }}>
      {!useTabs ? (
        <SectionHeading title={t('recipe.instructions')} count={stepCount} />
      ) : (
        <Text variant="caption" tone="muted">
          {hasStepTimestamps && hasVideo ? `${stepCount} · ${t('recipe.tapTimeToJump')}` : stepCount}
        </Text>
      )}
      {!useTabs && hasStepTimestamps && hasVideo ? (
        <Text variant="caption" tone="muted" style={{ marginTop: -6 }}>
          {t('recipe.tapTimeToJump')}
        </Text>
      ) : null}
      <RecipeStepList
        steps={displayInstructions}
        direction={textDirection}
        rowDirection={recipeRowDirection}
        onJump={hasVideo ? (seconds) => void handleStepTimestamp(seconds) : undefined}
      />
      {servings !== baseServings ? (
        <Text variant="caption" tone="muted">
          {t('madeYours.stepsScaled', { n: baseServings, shown: servings })}
        </Text>
      ) : null}
    </RevealBox>
  ) : null;

  return (
    <View style={{ flex: 1 }}>
      {immersive ? (
        <StatusBar style={overPhoto && !pastPhoto ? 'light' : scheme === 'dark' ? 'light' : 'dark'} />
      ) : null}
      <View
        style={
          sideCookAlong
            ? { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1200, alignSelf: 'center' }
            : { flex: 1 }
        }
      >
        <ScrollView
          ref={pageRef}
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={
            overPhoto
              ? (event) => {
                  const past = event.nativeEvent.contentOffset.y > heroHeight - insets.top - HERO_OVERLAP;
                  if (past !== pastPhoto) setPastPhoto(past);
                }
              : undefined
          }
          contentContainerStyle={{
            paddingBottom: 24 + (sideCookAlong ? 0 : cookAlongSheetHeight) + (showBar ? barHeight : 0),
          }}
        >
          {immersive ? (
            <RevealGroup progress={revealProgress} at={SNAP_REVEAL.cover} rise={0}>
              {hero}
            </RevealGroup>
          ) : null}
          <View
            style={[
              { paddingHorizontal: 16, paddingTop: overPhoto ? 20 : 16 },
              overPhoto
                ? {
                    marginTop: -HERO_OVERLAP,
                    borderTopStartRadius: Radii.tile,
                    borderTopEndRadius: Radii.tile,
                    backgroundColor: colors.background,
                  }
                : null,
            ]}
          >
            <View style={[{ gap: 16 }, contentWidth]}>
              {!immersive ? (
                <RevealGroup progress={revealProgress} at={SNAP_REVEAL.cover} rise={0}>
                  {hero}
                </RevealGroup>
              ) : null}
              {topNotice}

              <Tile padding={20} style={{ gap: 14 }}>
                <RevealGroup progress={revealProgress} at={SNAP_REVEAL.title} style={{ gap: 14 }}>
                  {badge || aiLabelledBy || treatLabel ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {treatLabel ? (
                        <TileBadge icon={<KitIcon icon="paw" size={12} color={colors.primaryText} />}>{treatLabel}</TileBadge>
                      ) : null}
                      {badge && source && originalUrl ? (
                        <SourceBadge label={badge} url={originalUrl} platform={source.platform} />
                      ) : badge ? (
                        <TileBadge>{badge}</TileBadge>
                      ) : null}
                      {aiLabelledBy ? <AiLabelTag platform={aiLabelledBy} /> : null}
                    </View>
                  ) : null}
                  <Text variant="h1" style={titleStyle}>
                    {title}
                  </Text>
                  {/* Before every button that starts cooking, to the eye and to a screen reader (PIN-259). The cook's
                      answers can arrive after the recipe: then TalkBack says it. */}
                  {hasAllergyMatches ? (
                    <RecipeNotice
                      testID="allergy-warning"
                      tone="warning"
                      icon="alert-circle"
                      title={t('avoid.bannerAllergyTitle')}
                      actions={makeWithoutButton}
                      accessibilityLiveRegion="polite"
                    >
                      {avoidMatches.allergies.map((hit) => (
                        <Text key={hit.item} variant="bodySmall">
                          <Text variant="bodySmall" weight="semibold">
                            {hit.allergen ? t(`avoid.allergens.${hit.allergen}`) : hit.item}:{' '}
                          </Text>
                          {hit.ingredients.join(', ')}
                        </Text>
                      ))}
                      <Text variant="caption" tone="muted">
                        {t('avoid.checkLabels')}
                      </Text>
                    </RecipeNotice>
                  ) : notChecked ? (
                    <RecipeNotice
                      testID="allergy-unchecked"
                      tone="warning"
                      icon="alert-circle"
                      title={t('avoid.uncheckedTitle')}
                      actions={
                        <Button variant="secondary" size="sm" busy={checkingAgain} trackId="recipe.avoid.check_again" onPress={() => void checkAgain()}>
                          {t('common.tryAgainAction')}
                        </Button>
                      }
                      accessibilityLiveRegion="polite"
                    >
                      <Text variant="bodySmall">{t('avoid.uncheckedBody')}</Text>
                    </RecipeNotice>
                  ) : null}
                </RevealGroup>
                <RevealGroup progress={revealProgress} at={SNAP_REVEAL.rest} style={{ gap: 14 }}>
                {isTreat ? (
                  <Text variant="bodySmall" tone="muted">
                    {t('petTreats.note')}
                  </Text>
                ) : (
                  <MadeYoursStrip
                    items={madeYoursItems}
                    swaps={reveal || justAdapted || fitted ? swaps : NO_SWAPS}
                    playSwaps
                    swapDelay={justAdapted || fitted ? 350 : SNAP_REVEAL.total + 150}
                    working={fitting === 'working' && !kitchenAdapted}
                    onOpen={() => setMadeYoursOpen(true)}
                    onRevert={kitchenAdapted ? handleRevertVariant : undefined}
                    note={kitchenAdapted && cookHasAllergies ? t('avoid.checkLabels') : undefined}
                    offer={
                      offerMakeItMine
                        ? {
                            text: t('madeYours.offerBody'),
                            label: t('madeYours.makeMine'),
                            trackId: 'recipe.make_it_mine',
                            onPress: openMakeItMine,
                          }
                        : inviteOpen && pantryUserId
                          ? {
                              title: t('madeYours.inviteTitle'),
                              text: t('madeYours.inviteBody'),
                              label: t('madeYours.inviteAction'),
                              trackId: 'recipe.made_yours.invite',
                              onPress: () => router.push('/settings/recipe'),
                              onDismiss: () => {
                                setInviteOpen(false);
                                void closeInvite(pantryUserId);
                              },
                            }
                          : null
                    }
                  />
                )}
                {onCookedChange ? (
                  <CookHistory
                    count={cookCount}
                    lastCookedAt={lastCookedAt}
                    note={cookNote}
                    noteInRecipe={noteIsInRecipe(cookNote, recipe.kitchen_original)}
                    photoUrl={cookPhoto?.url}
                    language={appLanguage}
                    onEditNote={() => setCookedNote({ afterCook: false })}
                  />
                ) : null}
                <View style={{ flexDirection: 'row', gap: 6 }}>{facts}</View>
                {showNutritionPanel ? (
                  <RecipeNutritionPanel calories={calorieDisplay.perServing} nutrition={nutritionDisplay.perServing} />
                ) : null}

                {tags.length > 0 ||
                recipeId ||
                isUpdating('tags') ||
                recipe.effort_level ||
                isUpdating('effort_level') ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    {isUpdating('effort_level') ? (
                      <UpdatingText label={updatingLabel} field={t('recipeEditor.fields.effort')} />
                    ) : recipe.effort_level ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          height: 32,
                          paddingHorizontal: 12,
                          borderRadius: Radii.pill,
                          backgroundColor: colors.accentSoft,
                        }}
                      >
                        <KitIcon icon="speedometer-outline" size={14} color={colors.accentText} />
                        <Text tone="accent" style={{ ...type.font('body', 'semibold'), fontSize: 13, lineHeight: 16 }}>
                          {t(`recipe.effort.${recipe.effort_level.toLowerCase()}`)}
                        </Text>
                      </View>
                    ) : null}
                    {tags.map((tag) => (
                      <Chip
                        key={tag}
                        size="sm"
                        trackId="recipe.tag.open"
                        onPress={() =>
                          // The Library shows "Back to <recipe>" when it knows where the tag came from.
                          router.dismissTo({
                            pathname: '/',
                            params: recipeId ? { tag, from: recipeId, fromTitle: recipe.title } : { tag },
                          })
                        }
                        accessibilityLabel={t('a11y.showRecipesTagged', { tag: translateRecipeTag(tag, t) })}
                      >
                        {translateRecipeTag(tag, t)}
                      </Chip>
                    ))}
                    {isUpdating('tags') ? (
                      <UpdatingText label={updatingLabel} field={t('recipeEditor.fields.tags')} />
                    ) : null}
                    {recipeId ? (
                      <Chip
                        size="sm"
                        icon={tags.length > 0 ? 'pricetag-outline' : 'add'}
                        trackId="recipe.tags.edit"
                        onPress={() => setEditTagsOpen(true)}
                      >
                        {tags.length > 0 ? t('tags.editTitle') : t('tags.addTags')}
                      </Chip>
                    ) : null}
                  </View>
                ) : null}

                {recipeId && recipeCollections.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {recipeCollections.map((collection) => (
                      <Chip
                        key={collection.id}
                        size="sm"
                        icon="folder-outline"
                        trackId="recipe.collection.open"
                        onPress={() => router.dismissTo({ pathname: '/', params: { collection: collection.id } })}
                        accessibilityLabel={t('a11y.openCollection', { name: collection.name })}
                      >
                        {collection.name}
                      </Chip>
                    ))}
                  </View>
                ) : null}

                {onCookedChange ? (
                  <View style={{ gap: 10 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <Button
                        variant="outline"
                        size="sm"
                        icon="checkmark-circle-outline"
                        trackId="recipe.cooked.toggle"
                        onPress={() => stampCooked('recipe')}
                      >
                        {lastCookedAt ? t('recipe.cookedAgain') : t('recipe.cookedAction')}
                      </Button>
                      {lastCookedAt ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="create-outline"
                          trackId="recipe.cooked.note"
                          onPress={() => setCookedNote({ afterCook: false })}
                        >
                          {t('recipe.cookedNoteTitle')}
                        </Button>
                      ) : null}
                    </View>
                    {cookPhoto && (lastCookedAt || cookPhoto.url) ? (
                      <YourPhoto photo={cookPhoto} onPick={() => addPhoto()} />
                    ) : null}
                  </View>
                ) : null}

                {videoInTile || (!immersive && (hasSteps || askChat != null)) ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {!immersive && hasSteps ? (
                      <Button
                        variant="secondary"
                        icon="restaurant-outline"
                        trackId="recipe.cook_mode.open"
                        accessibilityLabel={t('web.library.startCooking')}
                        onPress={startCooking}
                        style={{ flexGrow: 1 }}
                      >
                        {t('web.library.startCooking')}
                      </Button>
                    ) : null}
                    {!immersive && askChat ? (
                      <AskChatButton onPress={askChat} style={{ flexGrow: 1 }} />
                    ) : null}
                    {videoInTile ? (
                      <Button
                        variant="secondary"
                        icon="play"
                        trackId="recipe.video.play"
                        accessibilityLabel={heroCookAlong?.accessibilityLabel}
                        onPress={() => openCookAlong(0)}
                        style={{ flexGrow: 1 }}
                      >
                        {t('web.library.cookAlongVideo')}
                      </Button>
                    ) : null}
                  </View>
                ) : null}
                </RevealGroup>
              </Tile>

              <RevealGroup progress={revealProgress} at={INGREDIENTS_HEAD} style={{ gap: 16 }}>
              {needsXylitolCheck({ treat_for: recipe.treat_for, ingredients: baseIngredients }) ? (
                <RecipeNotice testID="treat-peanut-butter" tone="warning" icon="alert-circle" title={t('petTreats.peanutButter')} />
              ) : null}

              {translating ? (
                <RecipeNotice tone="primary" busy title={t('recipe.translating')} accessibilityLiveRegion="polite" />
              ) : null}

              {activeLanguage != null ? (
                <RecipeNotice
                  tone="primary"
                  icon="language-outline"
                  title={t('recipe.showingLanguage', { language: t(`languages.${activeLanguage}`) })}
                  actions={
                    <Button variant="link" trackId="recipe.show_original_language" onPress={handleShowOriginalLanguage}>
                      {t('recipe.showOriginal')}
                    </Button>
                  }
                />
              ) : null}

              {/* Adapted to the kitchen: the strip under the title says so. */}
              {activeVariant != null && !kitchenAdapted ? (
                <RecipeNotice
                  tone="primary"
                  icon="color-wand-outline"
                  title={t('recipe.variantVersion', { variant: t(`recipe.variants.${activeVariant}.label`) })}
                  actions={
                    <Button variant="link" trackId="recipe.remix.revert" onPress={handleRevertVariant}>
                      {t('recipe.revertOriginal')}
                    </Button>
                  }
                >
                  {variantSummary != null ? <Text variant="bodySmall">{variantSummary}</Text> : null}
                  {petOfVariant(activeVariant) ? (
                    <Text variant="caption" tone="muted">
                      {t('pets.remixNote')}
                    </Text>
                  ) : null}
                  {cookHasAllergies ? (
                    <Text variant="caption" tone="muted">
                      {t('avoid.checkLabels')}
                    </Text>
                  ) : null}
                </RecipeNotice>
              ) : null}

              {/* Their allergies are under the title. */}
              {avoidMatches.dislikes.length > 0 ? (
                <RecipeNotice
                  testID="dislike-note"
                  icon="remove-circle-outline"
                  title={t('avoid.bannerDislikeTitle')}
                  actions={hasAllergyMatches ? undefined : makeWithoutButton}
                >
                  {avoidMatches.dislikes.map((hit) => (
                    <Text key={hit.item} variant="bodySmall" tone="muted">
                      <Text variant="bodySmall" weight="semibold" tone="muted">
                        {hit.item}:{' '}
                      </Text>
                      {hit.ingredients.join(', ')}
                    </Text>
                  ))}
                </RecipeNotice>
              ) : null}

              {petsWarned ? (
                <RecipeNotice
                  testID="pet-warning"
                  icon="paw-outline"
                  title={petsWarned.lines.length > 0 ? petWarningLineText(petsWarned.lines[0], t) : t('pets.settingTitle')}
                >
                  {petsWarned.lines.slice(1).map((line) => (
                    <Text key={line.pets.join()} variant="bodySmall" weight="semibold">
                      {petWarningLineText(line, t)}
                    </Text>
                  ))}
                  {petsWarned.ingredients.length > 0 ? (
                    <Text variant="bodySmall">{t('pets.foundIn', { ingredients: isolated(petsWarned.ingredients) })}</Text>
                  ) : null}
                  {petsWarned.checkLabels.length > 0 ? (
                    <Text variant="bodySmall">{t('pets.checkLabels', { ingredients: isolated(petsWarned.checkLabels) })}</Text>
                  ) : null}
                  <Text variant="caption" tone="muted">
                    {t('pets.canMiss')}
                  </Text>
                </RecipeNotice>
              ) : petsClear ? (
                <RecipeNotice testID="pet-nothing-found" icon="paw-outline" title={t(`pets.nothingFound.${petsClear}`)}>
                  <Text variant="caption" tone="muted">
                    {t('pets.notChecked')}
                  </Text>
                </RecipeNotice>
              ) : null}

              {checkNotes.length > 0 ? (
                <RecipeNotice
                  testID="check-notes"
                  tone="warning"
                  icon="eye-outline"
                  title={t('recipe.notesTitle')}
                  actions={
                    onDismissNotes ? (
                      <Button variant="secondary" size="sm" icon="checkmark" trackId="recipe.check_notes.dismiss" onPress={onDismissNotes}>
                        {t('recipe.notesDismiss')}
                      </Button>
                    ) : undefined
                  }
                >
                  {checkNotes.map((note) => (
                    <Text key={note} variant="bodySmall">
                      {note}
                    </Text>
                  ))}
                  <Text variant="caption" tone="muted">
                    {t('recipe.notesHint')}
                  </Text>
                </RecipeNotice>
              ) : null}

              {askedFrom ? (
                <AskedRecipeNote sources={askedFrom} />
              ) : recipeIsInvented(recipe) ? (
                <RecipeNotice
                  tone="accent"
                  icon="bulb-outline"
                  title={t('recipe.inventedChip')}
                  accessible
                  accessibilityLabel={`${t('recipe.inventedChip')}. ${t('recipe.inventedBanner')}`}
                >
                  <Text variant="caption" tone="muted">
                    {t('recipe.inventedBanner')}
                  </Text>
                </RecipeNotice>
              ) : null}

              {extractionStatus === 'partial' && recipeIsInvented(recipe) ? (
                <RecipeNotice tone="warning" icon="alert-circle" title={t('recipe.inventedPartial')} />
              ) : null}

              {extractionStatus === 'partial' && recipeHasSource(recipe) ? (
                <RecipeNotice
                  tone="warning"
                  icon="alert-circle"
                  title={t('recipe.partialExtraction')}
                  actions={
                    allowAdaptations ? (
                      <Button
                        size="sm"
                        icon="construct-outline"
                        trackId="recipe.repair"
                        busy={repairing}
                        onPress={() => void handleRepair()}
                      >
                        {t('recipe.repairAction')}
                      </Button>
                    ) : undefined
                  }
                >
                  <Text variant="caption" tone="muted">
                    {t('recipe.repairHint')}
                  </Text>
                </RecipeNotice>
              ) : null}

              {allowAdaptations ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {canRemix ? (
                    <Button
                      variant="outline"
                      icon="color-wand-outline"
                      trackId="recipe.remix.open"
                      onPress={openRemix}
                      style={{ flex: 1, paddingHorizontal: 12 }}
                    >
                      {t('recipe.remix')}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    icon="language-outline"
                    trackId="recipe.translate"
                    onPress={() => setTranslateModalOpen(true)}
                    style={{ flex: 1, paddingHorizontal: 12 }}
                  >
                    {t('recipe.translate')}
                  </Button>
                  {recipeId ? (
                    <IconButton
                      variant="tile"
                      icon="folder-outline"
                      label={t('library.addToCollection')}
                      trackId="recipe.add_to_collection"
                      onPress={() => setCollectionModalOpen(true)}
                      style={{ width: 48, height: 48 }}
                    />
                  ) : null}
                </View>
              ) : null}

              <RecipeAppliances
                appliances={appliances}
                instructions={displayInstructions}
                stepDirection={textDirection}
                updating={isUpdating('appliances')}
                kitchen={ownedKitchen}
                footer={
                  kitchenCheck.covered.length > 0 || kitchenCheck.ready || askAboutAppliances ? (
                    <View style={{ gap: 6 }}>
                      {kitchenCheck.covered.map(({ key, alternative }) => (
                        <View
                          key={key}
                          testID={`appliance-covered-${key}`}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                        >
                          <KitIcon icon="checkmark" size={14} color={colors.success} />
                          <Text variant="caption" tone="muted" style={{ flex: 1, minWidth: 0 }}>
                            <Text variant="caption" weight="semibold">
                              {t(applianceNameKey(key))}:{' '}
                            </Text>
                            {isApplianceKey(alternative)
                              ? t('myAppliances.standInWorks', { alternative: t(applianceNameKey(alternative)) })
                              : t('appliances.alternative', {
                                  alternative: t(`appliances.alternatives.${alternative}`),
                                })}
                          </Text>
                        </View>
                      ))}
                      {kitchenCheck.ready ? (
                        <View testID="appliances-ready" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <KitIcon icon="checkmark-circle" size={14} color={colors.success} />
                          <Text variant="caption" weight="semibold" tone="success">
                            {t('myAppliances.haveEverything')}
                          </Text>
                        </View>
                      ) : null}
                      {askAboutAppliances ? (
                        <Button
                          variant="link"
                          trackId="recipe.appliances.ask"
                          testID="appliances-ask"
                          onPress={() => router.push('/settings/recipe')}
                        >
                          {t('myAppliances.askLink')}
                        </Button>
                      ) : null}
                    </View>
                  ) : null
                }
              />

              {kitchenCheck.missing.length > 0 ? (
                <RecipeNotice
                  testID="appliances-missing"
                  tone="warning"
                  icon="alert-circle"
                  title={t('myAppliances.missingTitle')}
                  actions={
                    <>
                      {canRemix ? (
                        <Button variant="secondary" size="sm" trackId="recipe.appliances.make_without" onPress={openMakeWithout}>
                          {t('avoid.makeWithout')}
                        </Button>
                      ) : null}
                      <Button variant="link" trackId="recipe.appliances.edit" onPress={() => router.push('/settings/recipe')}>
                        {t('myAppliances.editLink')}
                      </Button>
                    </>
                  }
                >
                  <Text variant="bodySmall" weight="semibold">
                    {kitchenCheck.missing.map((key) => t(applianceNameKey(key))).join(', ')}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {canRemix
                      ? t('myAppliances.missingFix', { count: kitchenCheck.missing.length })
                      : t('myAppliances.missingNoFix', { count: kitchenCheck.missing.length })}
                  </Text>
                </RecipeNotice>
              ) : null}

              {useTabs ? (
                <SegmentedControl<RecipeTab>
                  kind="tabs"
                  fullWidth
                  label={t('web.recipe.tabs')}
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: 'ingredients', label: t('recipe.ingredients'), trackId: 'recipe.tab.ingredients' },
                    { value: 'steps', label: t('web.recipe.steps'), trackId: 'recipe.tab.steps' },
                  ]}
                />
              ) : null}
              </RevealGroup>

              {splitRecipeBody ? (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 24 }}>
                  {ingredientsSection}
                  {stepsSection}
                </View>
              ) : (
                <>
                  {ingredientsSection}
                  {stepsSection}
                </>
              )}

              <RevealGroup progress={revealProgress} at={SNAP_REVEAL.rest} style={{ gap: 16 }}>
                {footer}
              </RevealGroup>
            </View>
          </View>
        </ScrollView>

        {sideCookAlong ? (
          <View
            style={{
              width: cookAlongOpen ? 440 : 360,
              paddingTop: 16,
              paddingEnd: 20,
              paddingBottom: 16,
              paddingStart: 8,
              alignSelf: cookAlongOpen ? 'stretch' : 'flex-start',
              top: cookAlongOpen ? 0 : 16,
              // Full remaining viewport so Reels / TikTok can play portrait-tall.
              ...(cookAlongOpen
                ? {
                    height: viewportHeight - (immersive ? 0 : WIDE_RECIPE_HEADER),
                    maxHeight: viewportHeight - (immersive ? 0 : WIDE_RECIPE_HEADER),
                    minHeight: 0,
                  }
                : null),
            }}
          >
            {cookAlongOpen && recipe.original_url ? (
              <CookAlongVideoModal
                visible
                placement="sidebar"
                onClose={() => {
                  setCookAlongOpen(false);
                  setCookAlongSheetHeight(0);
                }}
                originalUrl={recipe.original_url}
                platform={recipe.platform}
                sourceVideoUrl={recipe.source_video_url}
                startSeconds={cookAlongStartSeconds}
              />
            ) : (
              <RecipeVideoPanel
                ref={videoPanelRef}
                originalUrl={recipe.original_url}
                platform={recipe.platform}
                sourceVideoUrl={recipe.source_video_url}
                posterUri={recipe.image_url}
                onRequestPlay={openCookAlong}
              />
            )}
          </View>
        ) : null}
      </View>

      {/* Under the status bar once the photo has scrolled away, so the page doesn't run under the clock. */}
      {immersive && insets.top > 0 && (!overPhoto || pastPhoto) ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, start: 0, end: 0, height: insets.top, backgroundColor: colors.background }}
        />
      ) : null}

      {floatTopRow ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top: insets.top + HERO_TOP_ROW_OFFSET, start: 16, end: 16 }}
        >
          <RecipeHeroTopRow
            variant={overPhoto && !pastPhoto ? 'photo' : 'tile'}
            onBack={goBack}
            actions={topActions}
          />
        </View>
      ) : null}

      {showBar ? (
        <RecipeCookBar onHeight={setBarHeight}>
          {primaryAction ? (
            <>
              <Button
                size="lg"
                busy={primaryAction.busy}
                trackId={primaryAction.trackId}
                onPress={primaryAction.onPress}
                style={{ flex: 1 }}
              >
                {primaryAction.label}
              </Button>
              {hasSteps ? (
                <IconButton
                  variant="tile"
                  icon="restaurant-outline"
                  label={t('web.library.startCooking')}
                  trackId="recipe.cook_mode.open"
                  onPress={startCooking}
                  style={barIconStyle}
                />
              ) : null}
            </>
          ) : hasSteps ? (
            <Button
              size="lg"
              icon="restaurant-outline"
              trackId="recipe.cook_mode.open"
              accessibilityLabel={t('web.library.startCooking')}
              onPress={startCooking}
              style={{ flex: 1 }}
            >
              {t('web.library.startCooking')}
            </Button>
          ) : null}
          {askChat ? (
            hasSteps || primaryAction ? (
              // Named, not only an icon: a new thing nobody would guess from a mark.
              <AskChatTile onPress={askChat} />
            ) : (
              <AskChatButton size="lg" onPress={askChat} style={{ flex: 1 }} />
            )
          ) : null}
          {hasIngredients ? (
            <IconButton
              variant="tile"
              icon="cart-outline"
              label={t('addToList.title')}
              trackId="recipe.add_to_shopping_list"
              onPress={() => setShoppingListModalOpen(true)}
              style={barIconStyle}
            />
          ) : null}
        </RecipeCookBar>
      ) : null}

      {!sideCookAlong && cookAlongOpen && recipe.original_url ? (
        <CookAlongVideoModal
          visible={cookAlongOpen}
          onClose={() => {
            setCookAlongOpen(false);
            setCookAlongSheetHeight(0);
          }}
          originalUrl={recipe.original_url}
          platform={recipe.platform}
          sourceVideoUrl={recipe.source_video_url}
          startSeconds={cookAlongStartSeconds}
          onSheetHeightChange={setCookAlongSheetHeight}
        />
      ) : null}

      {/* Modals must sit outside ScrollView — nested Modals often fail to present on iOS. */}
      <RecipeMoreMenu visible={moreOpen} title={title} items={menuItems} onClose={() => setMoreOpen(false)} />
      {pinchShareRecipeId ? (
        <AddToPlanSheet visible={planOpen} onClose={() => setPlanOpen(false)} recipeId={pinchShareRecipeId} servings={servings} title={title} />
      ) : null}

      <AddToShoppingListModal
        visible={shoppingListModalOpen}
        ingredients={scaledIngredients}
        language={activeLanguage}
        onClose={() => setShoppingListModalOpen(false)}
        onConfirm={(selected) => {
          const normalized = selected.map((ing) => {
            const converted = pickIngredientAmount(ing, measurementSystem, units);
            const unknown = ingredientAmountIsUnknown(ing, measurementSystem);
            return {
              ...ing,
              quantity: unknown ? 0 : converted.quantity,
              unit: converted.unit,
            };
          });
          const { saved, ...listed } = addFromRecipe(normalized, recipeId);
          const message = [t('recipe.addedToListBody', { count: selected.length }), alreadyListedNote(listed, t)].filter(Boolean).join(' ');
          saved.then(
            () => showToast(message),
            (err) => toastSaveFailed(err, t, t('addToList.failed')),
          );
        }}
      />

      <EditTagsModal
        visible={editTagsOpen}
        tags={tags}
        onClose={() => setEditTagsOpen(false)}
        onSave={(nextTags) => {
          if (!recipeId) return;
          setTags(nextTags);
          recipeChangesFor(user?.id)
            .tag({ id: recipeId, tags, locked_fields: recipe.locked_fields }, nextTags)
            .catch((err) => {
              setTags(tags);
              toastSaveFailed(err, t, t('tags.saveFailed'));
            });
        }}
      />

      {recipeId ? (
        <AddToCollectionModal
          visible={collectionModalOpen}
          collections={collections}
          selectedIds={recipeCollections.map((c) => c.id)}
          onClose={() => setCollectionModalOpen(false)}
          onCreate={createCollection}
          onSave={(ids) => {
            setMembershipsForRecipe(recipeId, ids).catch((err) =>
              toastSaveFailed(err, t, t('library.couldNotUpdateCollections')),
            );
          }}
        />
      ) : null}

      <MadeYoursSheet
        visible={madeYoursOpen}
        onClose={() => setMadeYoursOpen(false)}
        items={madeYoursItems}
        servings={servings}
        ownServings={baseServings}
        onServings={changeServings}
        summary={kitchenAdapted ? variantSummary : null}
        swaps={swaps}
        onRevert={kitchenAdapted ? handleRevertVariant : undefined}
        onEditKitchen={() => router.push('/settings/recipe')}
      />

      {pinchShareRecipeId ? (
        <ShareVersionSheet
          visible={shareVersionOpen}
          recipeId={pinchShareRecipeId}
          onClose={() => setShareVersionOpen(false)}
          onSend={(url) => void sendShareLink(url, 'link')}
          onNothingToShow={() => void shareNow(pinchShareRecipeId)}
        />
      ) : null}

      {cookPhoto?.url && recipeId ? (
        <ShareDishSheet visible={cookPhoto.sharing} onClose={cookPhoto.stopSharing} recipeId={recipeId} dish={title} photo={cookPhoto.url} />
      ) : null}

      <SubstitutionModal
        visible={swapIndex != null}
        ingredient={swapTarget ?? null}
        recipeTitle={title}
        otherIngredients={scaledIngredients
          .filter((_, i) => i !== swapIndex)
          .map((ing) => ing.name)}
        instructions={baseInstructions}
        scale={servings / Math.max(1, baseServings)}
        language={contentLanguage}
        onClose={() => setSwapIndex(null)}
        onApply={handleApplySubstitution}
      />

      {remixReadyShown && !variantModalOpen ? (
        <RemixReadyBanner
          bottom={showBar ? barHeight : Math.max(insets.bottom, 16) + 8}
          onOpen={openRemix}
          onDismiss={() => setRemixReadyShown(false)}
        />
      ) : null}

      <RecipeVariantModal
        visible={variantModalOpen}
        jobKey={remixKey}
        title={title}
        servings={baseServings}
        ingredients={baseIngredients}
        instructions={baseInstructions}
        calories={calories}
        recipeId={recipeId && !recipeId.startsWith('guest-') ? recipeId : undefined}
        originalUrl={recipe.original_url}
        presetInstruction={avoidInstruction}
        presetNote={noteToRemix}
        allergyInstruction={allergyInstruction(kitchen)}
        notice={cookHasAllergies ? t('avoid.checkLabels') : undefined}
        formatAmount={(ingredient) =>
          displayIngredientAmount(ingredient, { system: measurementSystem, language: unitLanguage, units })
        }
        onClose={() => {
          setVariantModalOpen(false);
          setAvoidInstruction(null);
          setNoteToRemix(null);
        }}
        onGone={handleRemixGone}
        onApply={handleApplyVariant}
      />

      <RecipeTranslateModal
        visible={translateModalOpen}
        title={translationSource.title}
        ingredients={translationSource.ingredients}
        instructions={translationSource.instructions}
        activeLanguage={activeLanguage}
        getCachedTranslation={
          getCachedTranslation ??
          ((language) => recipe.translations?.[language] ?? null)
        }
        onClose={() => setTranslateModalOpen(false)}
        onSave={handleSaveTranslation}
        onApply={handleApplyTranslation}
        onShowOriginal={handleShowOriginalLanguage}
      />

      <TokenPurchaseSheet visible={creditsOpen} onClose={() => setCreditsOpen(false)} />

      {cookModeOpen ? (
        <CookMode
          visible={cookModeOpen}
          title={title}
          instructions={displayInstructions}
          ingredients={
            hasIngredients
              ? {
                  makes: pieces ?? t('cookbook.servings', { count: servings }),
                  list: (
                    <>
                      <RecipeIngredientList
                        large
                        rows={ingredientRows}
                        direction={textDirection}
                        rowDirection={recipeRowDirection}
                        updatingLabel={updatingLabel}
                      />
                      {amountHints}
                    </>
                  ),
                }
              : undefined
          }
          textDirection={textDirection}
          contentLanguage={contentLanguage}
          onClose={() => setCookModeOpen(false)}
          onCooked={
            onCookedChange
              ? () => {
                  setCookModeOpen(false);
                  stampCooked('cook_mode');
                }
              : undefined
          }
          chat={
            askChat
              ? {
                  open: chatShown,
                  onOpen: askChat,
                  onClose: () => setChatOpen(false),
                  render: (step) =>
                    chatRef && chatReady ? (
                      <RecipeChatOverlay
                        open={chatShown}
                        onClose={() => setChatOpen(false)}
                        recipe={chatRef}
                        recipeTitle={title}
                        view={chatView}
                        servings={chatServings}
                        step={step}
                      />
                    ) : null,
                }
              : undefined
          }
        />
      ) : null}

      {/* Mounted with the page, so the conversation (and an answer still being written) outlives the sheet. */}
      {chatRef && chatReady ? (
        <RecipeChatSheet
          open={chatShown && !cookModeOpen}
          onClose={() => setChatOpen(false)}
          recipe={chatRef}
          recipeTitle={title}
          view={chatView}
          servings={chatServings}
        />
      ) : null}

      {onCookedChange && pantryUserId ? (
        <PantryUsedUpOffer
          trigger={cookedTimes}
          ingredients={[...(recipe.ingredients ?? []), ...scaledIngredients]}
          blocked={cookedNote !== null || askingTweak || offeringPet || cookModeOpen || firstCook !== null || addingPhoto || cookPhoto?.sharing === true}
          userId={pantryUserId}
          onAsking={setUsedUpOpen}
        />
      ) : null}

      {onCookedChange ? (
        <FirstCookSheet
          visible={firstCook === 'open'}
          onClose={() => setFirstCook(null)}
          onAddNote={() => setCookedNote({ afterCook: false })}
          onAddPhoto={cookPhoto ? addPhoto : undefined}
        />
      ) : null}

      {onCookedChange ? (
        <CookedNoteModal
          visible={cookedNote !== null}
          initialValue={cookNote}
          onClose={() => setCookedNote(null)}
          onAddPhoto={cookPhoto && cookedNote?.afterCook ? addPhoto : undefined}
          onSave={(note) => {
            const at = lastCookedAt ?? new Date().toISOString();
            setLastCookedAt(at);
            setCookCount((current) => Math.max(1, current));
            setCookNote(note);
            onCookedChange({ last_cooked_at: at, cook_note: note });
            void askAboutNote(note);
          }}
        />
      ) : null}
      {revealing ? (
        // While the recipe builds itself, a tap anywhere shows all of it.
        <Pressable
          trackId="recipe.reveal.skip"
          onPress={skipReveal}
          accessibilityRole="button"
          accessibilityLabel={t('recipe.revealSkip')}
          style={{ position: 'absolute', top: 0, start: 0, end: 0, bottom: 0, zIndex: 40 }}
        />
      ) : null}
    </View>
  );
}

type RecipeTab = 'ingredients' | 'steps';

/** A section's title (h2) with its count beside it: "Ingredients  8 items". */
function SectionHeading({ title, count }: { title: string; count?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10 }}>
      <Text variant="h2">{title}</Text>
      {count ? (
        <Text variant="bodySmall" tone="muted">
          {count}
        </Text>
      ) : null}
    </View>
  );
}

/** "Updating…" next to a value that keeps showing until the recalculated one arrives (ADR 018). */
function UpdatingText({ label, field }: { label: string; field: string }) {
  return (
    <Text
      variant="caption"
      weight="medium"
      tone="muted"
      accessibilityLabel={`${field}, ${label}`}
      accessibilityState={{ busy: true }}
    >
      {label}
    </Text>
  );
}
