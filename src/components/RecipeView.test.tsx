/**
 * What RecipeView hands the screen to save when a swap, a remix or a revert changes a recipe that is showing a
 * translation (PIN-187). Everything it draws is replaced by stand-ins that keep their props, so the test calls
 * `onSwap`, `onApply` and the menu's Revert the way the real pieces do. The harness saves like the recipe screen.
 * React Native Testing Library v14: render is async, always await it.
 */
import { act, cleanup, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { recipeContentEquals } from '@shared/lib/recipeContentEquals';
import { resetRemixJobsForTests, startRemixJob } from '@shared/lib/remixJobs';
import type { TransformRecipeResult } from '@shared/lib/supabase/transformRecipe';
import type { KitchenProfile } from '@shared/lib/kitchenProfile';
import type { Recipe, RecipeTranslationContent } from '@shared/types/recipe';

import type { CookPhoto } from '@/hooks/useCookPhoto';

import { createRecipeShare } from '@shared/lib/supabase/recipeShare';

import { captureRecipeShared, captureRecipeShareStarted } from '@/lib/analytics';
import { shareRecipe } from '@/lib/shareRecipe';

import { RecipeView } from './RecipeView';

type Props = Record<string, any>;

const h = vi.hoisted(() => {
  const seen: Record<string, Record<string, any>> = {};
  const buttons: Record<string, () => void> = {};
  /** A stand-in that keeps its latest props. Containers draw their children, so what is inside them mounts too. */
  const standIn = (name: string, container = false) => (props: Record<string, any>) => {
    seen[name] = props;
    return container ? (props.children ?? null) : null;
  };
  return {
    seen,
    buttons,
    standIn,
    kitchen: {
      diets: [] as string[],
      allergies: [] as string[],
      otherAllergies: [],
      dislikes: [] as string[],
      alwaysSwap: [],
      pantryStaples: [],
      autoApplyOnExtract: false,
    } as unknown as KitchenProfile,
    saveKitchen: vi.fn(async (_next: KitchenProfile) => true),
    askConfirm: vi.fn(async (_options: Record<string, any>) => true),
    inviteClosed: vi.fn(async (_userId: string) => true),
    declined: [] as string[],
    declineTweak: vi.fn(async (_userId: string, _key: string) => undefined),
    declinedNotes: [] as string[],
    declineNote: vi.fn(async (_userId: string, _key: string) => undefined),
    petsAnswered: [] as string[],
    answerPetOffer: vi.fn(async (_userId: string, _pet: string) => undefined),
    reloadKitchen: vi.fn(async () => true),
    kitchenKnown: true,
    kitchenFailed: false,
    kitchenReady: true,
    /** Notices by test id, and every line of text drawn so far. */
    notices: {} as Record<string, Record<string, any>>,
    texts: new Set<string>(),
    /** Notices (by test id), buttons and the photo, in the order they were drawn: the order a screen reader takes. */
    drawn: [] as string[],
    video: { mode: 'none' } as Record<string, any>,
    user: { id: 'user-1' } as { id: string } | null,
    library: [] as unknown[],
    tag: vi.fn(async () => undefined),
    addFromRecipe: vi.fn(() => ({ added: [], joined: [] as { name: string; rest: string[] }[], separate: [] as string[], newLines: 1, saved: Promise.resolve() })),
    showToast: vi.fn(),
    hold: vi.fn(),
    remixReady: vi.fn(),
    cooked: vi.fn(),
    isFirstCookEver: vi.fn(async (_id: string) => false),
    isFirstGuestCookEver: vi.fn(async (_id: string) => false),
    /** Pinchat (PIN-245): what the server says about this visitor, and the "came back from sign-up" note. */
    chatEnabled: false,
    rememberChatIntent: vi.fn(),
    takeChatIntent: vi.fn((_recipe: unknown) => false),
  };
});

vi.mock('expo-router', () => ({ router: { push: vi.fn() }, useFocusEffect: () => undefined }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));

vi.mock('@/components/MeasurementToggle', () => ({ MeasurementToggle: h.standIn('MeasurementToggle') }));
vi.mock('@/components/AddToCollectionModal', () => ({ AddToCollectionModal: h.standIn('AddToCollectionModal') }));
vi.mock('@/components/plan/AddToPlanSheet', () => ({ AddToPlanSheet: h.standIn('AddToPlanSheet') }));
vi.mock('@/components/AddToShoppingListModal', () => ({ AddToShoppingListModal: h.standIn('AddToShoppingListModal') }));
vi.mock('@/components/CookAlongVideoModal', () => ({ CookAlongVideoModal: h.standIn('CookAlongVideoModal') }));
vi.mock('@/components/CookMode', () => ({ CookMode: h.standIn('CookMode') }));
vi.mock('@/components/chat/AskChat', () => ({
  AskChatButton: (props: Record<string, any>) => {
    h.buttons[props.trackId ?? 'recipe_chat.open'] = props.onPress;
    return null;
  },
  AskChatTile: h.standIn('AskChatTile'),
}));
vi.mock('@/components/chat/RecipeChat', () => ({
  RecipeChatOverlay: h.standIn('RecipeChatOverlay'),
  RecipeChatSheet: h.standIn('RecipeChatSheet'),
}));
vi.mock('@/hooks/useChatEnabled', () => ({ useChatEnabled: (wanted: boolean) => wanted && h.chatEnabled }));
vi.mock('@/lib/chat/chatControllers', () => ({
  rememberChatIntent: h.rememberChatIntent,
  takeChatIntent: h.takeChatIntent,
}));
vi.mock('@/components/CookedNoteModal', () => ({ CookedNoteModal: h.standIn('CookedNoteModal') }));
vi.mock('@/components/pantry/PantryUsedUpSheet', () => ({ PantryUsedUpOffer: h.standIn('PantryUsedUpOffer') }));
vi.mock('@/components/RecipeAppliances', () => ({ RecipeAppliances: h.standIn('RecipeAppliances') }));
vi.mock('@/components/EditTagsModal', () => ({ EditTagsModal: h.standIn('EditTagsModal') }));
vi.mock('@/components/RecipeVideoPanel', () => ({ RecipeVideoPanel: h.standIn('RecipeVideoPanel') }));
vi.mock('@/components/RecipeTranslateModal', () => ({ RecipeTranslateModal: h.standIn('RecipeTranslateModal') }));
vi.mock('@/components/RecipeVariantModal', () => ({ RecipeVariantModal: h.standIn('RecipeVariantModal') }));
vi.mock('@/components/remix/RemixReadyBanner', () => ({ RemixReadyBanner: h.standIn('RemixReadyBanner') }));
vi.mock('@/components/SubstitutionModal', () => ({ SubstitutionModal: h.standIn('SubstitutionModal') }));
vi.mock('@/components/TokenPurchaseSheet', () => ({ TokenPurchaseSheet: h.standIn('TokenPurchaseSheet') }));
vi.mock('@/components/recipe/YourPhoto', () => ({ YourPhoto: h.standIn('YourPhoto') }));
vi.mock('@/components/recipe/FirstCookSheet', () => ({ FirstCookSheet: h.standIn('FirstCookSheet') }));
vi.mock('@/components/recipe/CookHistory', () => ({ CookHistory: h.standIn('CookHistory') }));
vi.mock('@/components/recipe/MadeYoursSheet', () => ({ MadeYoursSheet: h.standIn('MadeYoursSheet') }));
vi.mock('@/components/recipe/ShareDishSheet', () => ({ ShareDishSheet: h.standIn('ShareDishSheet') }));
vi.mock('@/components/recipe/ShareVersionSheet', () => ({ ShareVersionSheet: h.standIn('ShareVersionSheet') }));
vi.mock('@/components/recipe/MadeYoursStrip', () => ({ MadeYoursStrip: h.standIn('MadeYoursStrip') }));
vi.mock('@/components/recipe/RecipeCookBar', () => ({ RecipeCookBar: h.standIn('RecipeCookBar') }));
vi.mock('@/components/recipe/RecipeFact', () => ({
  CostDots: h.standIn('CostDots'),
  RecipeFact: h.standIn('RecipeFact'),
  RecipeUpdatingFact: h.standIn('RecipeUpdatingFact'),
}));
vi.mock('@/components/recipe/RecipeHero', () => ({
  HERO_OVERLAP: 0,
  HERO_TOP_ROW_OFFSET: 0,
  RecipeHero: h.standIn('RecipeHero'),
  RecipeHeroTopRow: h.standIn('RecipeHeroTopRow'),
}));
vi.mock('@/components/recipe/RecipeIngredientList', () => ({ RecipeIngredientList: h.standIn('RecipeIngredientList') }));
vi.mock('@/components/recipe/RecipeMoreMenu', () => ({ RecipeMoreMenu: h.standIn('RecipeMoreMenu') }));
// A notice's buttons are in `actions`: draw them, so "Make it without these" can be pressed.
vi.mock('@/components/recipe/RecipeNotice', () => ({
  RecipeNotice: (props: Record<string, any>) => {
    if (props.testID) {
      h.notices[props.testID] = props;
      h.drawn.push(props.testID);
    }
    return [props.actions ?? null, props.children ?? null];
  },
}));
vi.mock('@/components/recipe/AiLabelTag', () => ({ AiLabelTag: h.standIn('AiLabelTag') }));
vi.mock('@/components/recipe/SourceBadge', () => ({ SourceBadge: h.standIn('SourceBadge') }));
vi.mock('@/components/recipe/RecipeStepList', () => ({ RecipeStepList: h.standIn('RecipeStepList') }));
// The Snap reveal (PIN-192) is off on these pages: its wrappers pass their children through.
vi.mock('@/components/recipe/SnapReveal', async () => {
  const { Fragment, createElement } = await import('react');
  const { View } = await import('react-native');
  const passThrough = ({ children }: { children?: unknown }) => createElement(Fragment, null, children as never);
  return {
    RevealGroup: passThrough,
    RevealBox: ({ children, style }: { children?: unknown; style?: object }) => createElement(View, { style }, children as never),
    useSnapReveal: () => ({ progress: null, revealing: false, skip: () => undefined }),
  };
});
vi.mock('@/components/ui/Button', () => ({
  Button: (props: Record<string, any>) => {
    h.buttons[props.trackId] = props.onPress;
    h.drawn.push(props.trackId);
    return null;
  },
}));
vi.mock('@/components/ui/Chip', () => ({ Chip: h.standIn('Chip') }));
vi.mock('@/components/ui/IconButton', () => ({ IconButton: h.standIn('IconButton') }));
vi.mock('@/components/ui/SegmentedControl', () => ({ SegmentedControl: h.standIn('SegmentedControl') }));
vi.mock('@/components/ui/Stepper', () => ({ Stepper: h.standIn('Stepper') }));
vi.mock('@/components/ui/Text', () => ({
  Text: (props: Record<string, any>) => {
    if (typeof props.children === 'string') h.texts.add(props.children);
    return null;
  },
}));
vi.mock('@/components/ui/Tile', () => ({ Tile: h.standIn('Tile', true), TileBadge: h.standIn('TileBadge') }));
vi.mock('@/components/ui/tokens', () => ({ KitIcon: () => null, Radii: {}, usePhotoColors: () => ({}) }));
vi.mock('@/constants/theme', () => ({ RecipeReadingWidth: 720 }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/lib/interactionLog', () => ({ logTap: vi.fn() }));
vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: () => ({ isWide: false, isMediumUp: false, height: 800, width: 400 }),
}));
vi.mock('@/hooks/useCollections', () => ({
  useCollections: () => ({
    collections: [],
    createCollection: vi.fn(),
    setMembershipsForRecipe: vi.fn(),
    collectionsForRecipe: () => [],
  }),
}));
vi.mock('@/hooks/useHubFit', () => ({ useHoldHubFit: (id: string, on: boolean) => h.hold(id, on) }));
vi.mock('@/hooks/useHomeNames', () => ({ useHomeNames: () => ({ names: null, failed: false, retry: vi.fn() }) }));
vi.mock('@/hooks/useKitchenProfile', () => ({
  useKitchenProfile: () => ({ profile: h.kitchen, known: h.kitchenKnown, failed: h.kitchenFailed, ready: h.kitchenReady && !h.kitchenFailed, persist: h.saveKitchen, reload: h.reloadKitchen }),
}));
vi.mock('@/lib/madeYoursMemory', () => ({
  closeInvite: vi.fn(async () => undefined),
  inviteClosed: h.inviteClosed,
  declinedTweaks: vi.fn(async () => h.declined),
  declineTweak: h.declineTweak,
  declinedNotes: vi.fn(async () => h.declinedNotes),
  declineNote: h.declineNote,
  petOfferAnswered: vi.fn(async (_userId: string, pet: string) => h.petsAnswered.includes(pet)),
  answerPetOffer: h.answerPetOffer,
}));
vi.mock('@/lib/recipeCache', () => ({ savedLibraryRecipes: () => h.library }));
vi.mock('@/hooks/useOwnedAppliances', () => ({ useOwnedAppliances: () => ({ kitchen: null, userId: null }) }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'es' }) }));
vi.mock('@/hooks/useMeasurementPreference', () => ({ useMeasurementPreference: () => ({ system: 'original' }) }));
vi.mock('@/hooks/useUnitSystemPreference', () => ({ useUnitSystemPreference: () => ({ units: 'metric' }) }));
vi.mock('@/hooks/useShoppingList', () => ({ useShoppingList: () => ({ addFromRecipe: h.addFromRecipe }) }));
vi.mock('@/hooks/useThemePreference', () => ({ useThemePreference: () => ({ colors: {}, scheme: 'light' }) }));
vi.mock('@/hooks/useTypography', () => ({
  useTypography: () => ({ rtl: false, tracking: () => 0, font: () => ({}) }),
}));

vi.mock('@/lib/a11y', () => ({ announce: vi.fn() }));
vi.mock('@/lib/analytics', () => ({ captureRecipeCooked: vi.fn(), captureRecipeShareStarted: vi.fn(), captureRecipeShared: vi.fn() }));
vi.mock('@/lib/dialog', () => ({ askConfirm: h.askConfirm, showNotice: vi.fn() }));
vi.mock('@/lib/extractionRequestId', () => ({ clearExtractionRequestId: vi.fn() }));
vi.mock('@/lib/goBackOrHome', () => ({ goBackOrHome: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptics: {
    saved: vi.fn(),
    step: vi.fn(),
    timerDone: vi.fn(),
    cooked: h.cooked,
    tick: vi.fn(),
    refresh: vi.fn(),
    error: vi.fn(),
    remixReady: h.remixReady,
    remixApplied: vi.fn(),
  },
}));
vi.mock('@/lib/guestRecipes', () => ({ isFirstGuestCookEver: h.isFirstGuestCookEver }));
vi.mock('@/lib/recipeChanges', () => ({ recipeChangesFor: () => ({ tag: h.tag }) }));
vi.mock('@/lib/network', () => ({ isOffline: () => false }));
vi.mock('@/lib/recipeVideo', () => ({
  getRecipePlatformLabel: () => '',
  getRecipeVideoInfo: () => h.video,
}));
vi.mock('expo-linking', () => ({ openURL: vi.fn() }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));
vi.mock('@/lib/reviewPrompt', () => ({ recordCookForReviewPrompt: vi.fn() }));
vi.mock('@/lib/shareRecipe', () => ({ recipeSourceShareUrl: () => null, shareRecipe: vi.fn() }));
vi.mock('@/lib/supabase/repairRecipe', () => ({
  repairRecipe: vi.fn(),
  repairRequestKey: vi.fn(),
  settleRepairRecipe: vi.fn(),
}));
vi.mock('@shared/lib/supabase/recipeShare', () => ({ createRecipeShare: vi.fn() }));
vi.mock('@shared/lib/supabase/recipes', () => ({ isFirstCookEver: h.isFirstCookEver }));
vi.mock('@shared/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@shared/lib/toast', () => ({ showToast: h.showToast }));

const english = {
  id: 'r1',
  user_id: 'user-1',
  created_at: '2026-11-01T00:00:00Z',
  title: 'Creamy tomato pasta',
  servings: 2,
  source_language: 'en',
  extraction_status: 'full',
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'cream', quantity: 100, unit: 'ml' },
  ],
  instructions: [
    { step: 1, text: 'Boil the pasta until tender.' },
    { step: 2, text: 'Stir in the cream and heat through.' },
  ],
} as unknown as Recipe;

const spanish: RecipeTranslationContent = {
  title: 'Pasta cremosa con tomate',
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'nata', quantity: 100, unit: 'ml' },
  ],
  instructions: [
    { step: 1, text: 'Hierve la pasta hasta que esté tierna.' },
    { step: 2, text: 'Añade la nata y calienta.' },
  ],
};

const oatCream = { name: 'crema de avena', quantity: 100, unit: 'ml' };
const stepsWithOatCream = [spanish.instructions[0], { step: 2, text: 'Añade la crema de avena y calienta.' }];

const veganRemix = {
  servings: 2,
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'crema de anacardos', quantity: 120, unit: 'ml' },
  ],
  instructions: [
    { step: 1, text: 'Hierve la pasta hasta que esté tierna.' },
    { step: 2, text: 'Añade la crema de anacardos y calienta.' },
  ],
  calories: 480,
  nutrition: null,
  summary: 'Sin lácteos.',
};

type Saved = Record<string, any>;
let saved: Saved[] = [];

/**
 * The recipe screen around RecipeView: it saves a change unless it is an echo of what it already has, and shows the
 * Spanish translation for as long as the recipe itself is not Spanish (the app language here).
 */
function Screen({ recipe: initial, translated }: { recipe: Recipe; translated: boolean }) {
  const [recipe, setRecipe] = useState(initial);
  const current = useRef(recipe);
  const onContentChange = useCallback((content: Saved) => {
    const kitchenTouched = content.kitchen_adapted_summary !== undefined;
    const languageChanged =
      content.source_language !== undefined && content.source_language !== current.current.source_language;
    if (recipeContentEquals(current.current, content as Recipe) && !kitchenTouched && !languageChanged) return;
    saved.push(content);
    const { kitchen_adapted_summary: summary, kitchen_original: original, ...rest } = content;
    const next = { ...current.current, ...rest } as Recipe;
    if (summary === null) {
      delete next.kitchen_adapted_summary;
      delete next.kitchen_original;
    } else if (summary !== undefined) {
      next.kitchen_adapted_summary = summary;
      if (original) next.kitchen_original = original;
    } else if (original) {
      next.kitchen_original = original;
    }
    current.current = next;
    setRecipe(next);
  }, []);
  const onCookedChange = useCallback((cooked: Saved) => {
    current.current = { ...current.current, ...cooked } as Recipe;
    setRecipe(current.current);
  }, []);
  const showTranslation = translated && recipe.source_language !== 'es';
  return (
    <RecipeView
      recipe={recipe}
      recipeId={recipe.id}
      onContentChange={onContentChange}
      onCookedChange={onCookedChange}
      localizedContent={showTranslation ? spanish : null}
      localizedLanguage={showTranslation ? 'es' : null}
    />
  );
}

async function open(options: { recipe?: Recipe; translated?: boolean } = {}) {
  await render(<Screen recipe={options.recipe ?? english} translated={options.translated ?? true} />);
  await act(async () => {});
}

const doing = (action: () => void) => act(async () => action());

async function swapCream() {
  await doing(() => h.seen.RecipeIngredientList.onSwap(1));
  await doing(() => h.seen.SubstitutionModal.onApply(oatCream, stepsWithOatCream));
}

const remix = () => doing(() => h.seen.RecipeVariantModal.onApply(veganRemix, 'vegan'));

const revert = () =>
  doing(() => (h.seen.RecipeMoreMenu.items as Props[]).find((item) => item.key === 'revert')!.onPress());

/** The ingredients the cook sees after the change. */
const shownIngredients = () => (h.seen.RecipeIngredientList.rows as Props[]).map((row) => row.name);

beforeEach(() => {
  resetRemixJobsForTests();
  h.showToast.mockClear();
  h.remixReady.mockClear();
  saved = [];
  h.kitchen.allergies = [];
  h.kitchen.dislikes = [];
  h.drawn = [];
  h.video = { mode: 'none' };
  h.kitchen.diets = [];
  h.kitchen.defaultServings = undefined;
  h.kitchen.pets = undefined;
  h.kitchenKnown = true;
  h.petsAnswered = [];
  h.answerPetOffer.mockClear();
  h.reloadKitchen.mockClear();
  h.kitchenFailed = false;
  h.kitchenReady = true;
  h.texts.clear();
  for (const key of Object.keys(h.notices)) delete h.notices[key];
  h.library = [];
  h.declined = [];
  h.declinedNotes = [];
  h.user = { id: 'user-1' };
  h.chatEnabled = false;
  h.rememberChatIntent.mockClear();
  h.takeChatIntent.mockReset();
  h.takeChatIntent.mockReturnValue(false);
  h.hold.mockClear();
  vi.mocked(router.push).mockClear();
  h.saveKitchen.mockClear();
  h.askConfirm.mockClear();
  h.askConfirm.mockResolvedValue(true);
  h.inviteClosed.mockResolvedValue(true);
  h.declineTweak.mockClear();
  for (const key of Object.keys(h.seen)) delete h.seen[key];
  for (const key of Object.keys(h.buttons)) delete h.buttons[key];
});

describe('RecipeView: a change made on a translation (PIN-187)', () => {
  it('a swap saves the translated text with the translation’s language', async () => {
    await open();
    await swapCream();

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      title: 'Pasta cremosa con tomate',
      ingredients: [spanish.ingredients[0], oatCream],
      instructions: stepsWithOatCream,
      source_language: 'es',
    });
    expect(shownIngredients()).toEqual(['pasta', 'crema de avena']);
  });

  it('a swap on the recipe’s own text leaves its language alone', async () => {
    await open({ translated: false });
    await doing(() => h.seen.RecipeIngredientList.onSwap(1));
    await doing(() => h.seen.SubstitutionModal.onApply({ name: 'oat cream', quantity: 100, unit: 'ml' }, english.instructions));

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ title: 'Creamy tomato pasta' });
    expect(saved[0]).not.toHaveProperty('source_language');
  });

  it('a remix keeps the translated title with the new steps, in the translation’s language', async () => {
    await open();
    await remix();

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      title: 'Pasta cremosa con tomate',
      ingredients: veganRemix.ingredients,
      instructions: veganRemix.instructions,
      source_language: 'es',
      kitchen_original: null,
    });
  });

  it('a remix of the recipe’s own text leaves its language alone', async () => {
    await open({ translated: false });
    await remix();

    expect(saved[0]).toMatchObject({ title: 'Creamy tomato pasta', kitchen_original: null });
    expect(saved[0]).not.toHaveProperty('source_language');
  });

  it('“Make it without these” keeps the translation as the text to go back to, not an earlier English one', async () => {
    h.kitchen.dislikes = ['nata'];
    const adapted = {
      ...english,
      kitchen_adapted_summary: 'No nuts.',
      kitchen_original: { ...english, title: 'Creamy tomato pasta with walnuts' },
    } as unknown as Recipe;
    await open({ recipe: adapted });
    await doing(() => h.buttons['recipe.avoid.make_without']());
    await remix();

    expect(saved[0]).toMatchObject({ title: 'Pasta cremosa con tomate', source_language: 'es' });
    expect(saved[0].kitchen_original).toMatchObject({
      title: 'Pasta cremosa con tomate',
      ingredients: spanish.ingredients,
      instructions: spanish.instructions,
    });

    await revert();
    expect(saved[1]).toMatchObject({ title: 'Pasta cremosa con tomate', instructions: spanish.instructions, source_language: 'es' });
  });

  it('“Make it without these” on the recipe’s own text still keeps an earlier original', async () => {
    h.kitchen.dislikes = ['cream'];
    const original = { ...english, title: 'Creamy tomato pasta with walnuts' };
    const adapted = { ...english, kitchen_adapted_summary: 'No nuts.', kitchen_original: original } as unknown as Recipe;
    await open({ recipe: adapted, translated: false });
    await doing(() => h.buttons['recipe.avoid.make_without']());
    await remix();

    expect(saved[0].kitchen_original).toMatchObject({ title: 'Creamy tomato pasta with walnuts' });
    expect(saved[0]).not.toHaveProperty('source_language');
  });

  it('“Revert to original” gives the recipe back its own language after a swap made it Spanish', async () => {
    await open();
    await swapCream();
    // The recipe is Spanish now, so nothing is translated any more: this remix is of the recipe's own text.
    await remix();
    expect(saved[1]).not.toHaveProperty('source_language');

    await revert();
    expect(saved[2]).toMatchObject({
      title: 'Creamy tomato pasta',
      ingredients: english.ingredients,
      instructions: english.instructions,
      source_language: 'en',
      kitchen_original: null,
    });
    // English again, so the screen is back to showing its Spanish translation over it.
    expect(shownIngredients()).toEqual(['pasta', 'nata']);
  });
});

describe('RecipeView: the kept original’s language (PIN-188)', () => {
  const englishOriginal = { ...english, title: 'Creamy tomato pasta with walnuts' };
  const adapted = {
    ...english,
    kitchen_adapted_summary: 'No nuts.',
    kitchen_original: englishOriginal,
  } as unknown as Recipe;

  it('a swap on a translation writes the old language into a kept original that has none', async () => {
    await open({ recipe: adapted });
    await swapCream();

    expect(saved[0]).toMatchObject({ source_language: 'es' });
    expect(saved[0].kitchen_original).toMatchObject({ title: 'Creamy tomato pasta with walnuts', language: 'en' });
  });

  it('“Revert to original” after reopening saves the original’s language, not the swap’s', async () => {
    // What the swap above left in the database: Spanish text, the English original kept with its language.
    const reopened = {
      ...adapted,
      title: 'Pasta cremosa con tomate',
      ingredients: [spanish.ingredients[0], oatCream],
      instructions: stepsWithOatCream,
      source_language: 'es',
      kitchen_original: { ...englishOriginal, language: 'en' },
    } as unknown as Recipe;
    await open({ recipe: reopened });
    await revert();

    expect(saved[0]).toMatchObject({
      title: 'Creamy tomato pasta with walnuts',
      ingredients: english.ingredients,
      source_language: 'en',
      kitchen_original: null,
    });
  });

  it('“Make it without these” on a translation keeps the translation with its language', async () => {
    h.kitchen.dislikes = ['nata'];
    await open({ recipe: adapted });
    await doing(() => h.buttons['recipe.avoid.make_without']());
    await remix();

    expect(saved[0].kitchen_original).toMatchObject({ title: 'Pasta cremosa con tomate', language: 'es' });
  });
});

describe('RecipeView: adding to the shopping list', () => {
  it('a Metric cook in Spoons mode gets ounces as grams on the list, as the list sheet shows them', async () => {
    await open({ translated: false });
    const cheddar = { name: 'cheddar', quantity: 8, unit: 'oz', metric: { quantity: 227, unit: 'g' }, spoons: { quantity: 8, unit: 'oz' } };
    await doing(() => h.seen.AddToShoppingListModal.onConfirm([cheddar]));

    expect(h.addFromRecipe).toHaveBeenCalledWith([expect.objectContaining({ name: 'cheddar', quantity: 227, unit: 'g' })], 'r1');
  });

  it('says so when they could not be saved', async () => {
    await open({ translated: false });
    h.addFromRecipe.mockReturnValueOnce({ added: [], joined: [], separate: [], newLines: 1, saved: Promise.reject(new Error('no')) });
    await doing(() => h.seen.AddToShoppingListModal.onConfirm([{ name: 'salt', quantity: 1, unit: 'tsp' }]));

    expect(h.showToast).toHaveBeenCalledWith(expect.stringContaining('addToList.failed'), 'error');
  });
});

describe('RecipeView: tags', () => {
  it('show at once, and go back when they could not be saved', async () => {
    await open({ translated: false });
    const before = h.seen.EditTagsModal.tags;
    let fail: (err: Error) => void = () => undefined;
    h.tag.mockReturnValueOnce(new Promise<undefined>((_, reject) => (fail = reject)));
    await doing(() => h.seen.EditTagsModal.onSave(['quick']));
    expect(h.seen.EditTagsModal.tags).toEqual(['quick']);

    await doing(() => fail(new Error('no')));
    expect(h.seen.EditTagsModal.tags).toEqual(before);
    expect(h.showToast).toHaveBeenCalledWith(expect.stringContaining('tags.saveFailed'), 'error');
  });
});

describe('RecipeView: a remix that finishes with the sheet closed (PIN-204)', () => {
  /** A remix for this recipe ('r1') whose answer the test gives. */
  function runningRemix() {
    let settle: (result: TransformRecipeResult) => void = () => undefined;
    const done = startRemixJob('r1', { variant: 'vegan' }, () => new Promise((resolve) => (settle = resolve)));
    return async (result: TransformRecipeResult) => {
      await act(async () => {
        settle(result);
        await done;
      });
    };
  }

  const take = { id: 't1', name: 'Cashew cream', summary: 'Sin lácteos.', key_swaps: [], recipe: veganRemix };

  it('shows “Your remix is ready” once the takes arrive', async () => {
    await open({ translated: false });
    expect(h.seen.RecipeVariantModal.jobKey).toBe('r1');
    const finish = runningRemix();
    await act(async () => {});
    expect(h.seen.RecipeVariantModal.visible).toBe(false);
    expect(h.seen.RemixReadyBanner).toBeUndefined();

    await finish({ status: 'ok', recipe: veganRemix, takes: [take] });
    expect(h.seen.RemixReadyBanner).toBeDefined();
    expect(h.remixReady).toHaveBeenCalledTimes(1);
  });

  it('shows the strip when the cook comes back to a recipe whose remix is waiting', async () => {
    const finish = runningRemix();
    await finish({ status: 'ok', recipe: veganRemix, takes: [take] });
    await open({ translated: false });
    expect(h.seen.RemixReadyBanner).toBeDefined();
  });

  it('See it opens the sheet and the strip goes away', async () => {
    await open({ translated: false });
    const finish = runningRemix();
    await finish({ status: 'ok', recipe: veganRemix, takes: [take] });
    const banner = h.seen.RemixReadyBanner;
    delete h.seen.RemixReadyBanner;

    await doing(() => banner.onOpen());
    expect(h.seen.RecipeVariantModal.visible).toBe(true);
    expect(h.seen.RemixReadyBanner).toBeUndefined();
  });

  it('says nothing on the page when the sheet is open as it finishes', async () => {
    await open({ translated: false });
    await doing(() => h.buttons['recipe.remix.open']());
    const finish = runningRemix();
    await finish({ status: 'ok', recipe: veganRemix, takes: [take] });

    expect(h.seen.RemixReadyBanner).toBeUndefined();
    expect(h.remixReady).not.toHaveBeenCalled();
  });

  it('a remix that fails with the sheet closed is an error toast', async () => {
    await open({ translated: false });
    const finish = runningRemix();
    await finish({ status: 'failed', code: 'client_timeout' });

    expect(h.showToast).toHaveBeenCalledWith('recipe.remixTimedOut', 'error');
    expect(h.seen.RemixReadyBanner).toBeUndefined();
  });

  it('a “Make it without these” take used after reopening the sheet still keeps the recipe to go back to', async () => {
    h.kitchen.dislikes = ['cream'];
    await open({ translated: false });
    await doing(() => h.buttons['recipe.avoid.make_without']());
    // The cook closes the sheet while it works, then comes back by Remix, which has no preset.
    await doing(() => h.seen.RecipeVariantModal.onClose());
    await doing(() => h.buttons['recipe.remix.open']());
    await doing(() => h.seen.RecipeVariantModal.onApply(veganRemix, 'custom', { kitchenFix: true }));

    expect(saved[0].kitchen_original).toMatchObject({ title: 'Creamy tomato pasta', ingredients: english.ingredients });
    expect(saved[0].kitchen_adapted_summary).toBe('Sin lácteos.');
  });
});

describe('the "Saved from" tag', () => {
  it('links to the original post', async () => {
    const url = 'https://www.tiktok.com/@lazy.chef/video/1';
    await open({ recipe: { ...english, platform: 'tiktok', original_url: url } });
    expect(h.seen.SourceBadge).toMatchObject({ url, platform: 'tiktok' });
    expect(h.seen.TileBadge).toBeUndefined();
  });

  it('is a plain tag for a recipe saved from a photo', async () => {
    await open({ recipe: { ...english, platform: 'photo' } });
    expect(h.seen.SourceBadge).toBeUndefined();
    expect(h.seen.TileBadge).toMatchObject({ children: 'web.recipe.savedFromPhoto' });
  });
});

describe('the "Made with AI" tag (PIN-227)', () => {
  it('shows who labelled the post, and nothing when nobody did', async () => {
    await open({ recipe: { ...english, platform: 'tiktok', original_url: 'https://www.tiktok.com/@a/video/1', ai_label: 'tiktok' } });
    expect(h.seen.AiLabelTag).toMatchObject({ platform: 'TikTok' });
    expect(h.seen.SourceBadge).toBeDefined();
  });

  it('is left out without a label', async () => {
    await open({ recipe: { ...english, platform: 'tiktok', original_url: 'https://www.tiktok.com/@a/video/1' } });
    expect(h.seen.AiLabelTag).toBeUndefined();
  });
});

describe('Share (PIN-238)', () => {
  const link = { status: 'ok' as const, token: 't', url: 'https://pinch-app.io/s/t', reused: false };
  /** The share button, among the ones the photo draws. */
  const tapShare = () =>
    doing(() => {
      const buttons = h.seen.RecipeHero.actions('tile').props.children as ({ props: Props } | null)[];
      buttons.find((button) => button?.props.trackId === 'recipe.share')!.props.onPress();
    });
  beforeEach(() => {
    vi.mocked(createRecipeShare).mockReset().mockResolvedValue(link);
    vi.mocked(shareRecipe).mockReset().mockResolvedValue('shared');
  });

  it('is one tap to the share sheet for a recipe that was not changed', async () => {
    await open({ translated: false });
    await tapShare();
    expect(h.seen.ShareVersionSheet.visible).toBe(false);
    expect(createRecipeShare).toHaveBeenCalledWith('r1');
    expect(shareRecipe).toHaveBeenCalledWith({ title: english.title, url: link.url });
    expect(captureRecipeShareStarted).toHaveBeenCalledWith('link');
    expect(captureRecipeShared).toHaveBeenCalledWith({ kind: 'link', outcome: 'shared' });
  });

  it('counts a share sheet that was put away as a tap only (PIN-219)', async () => {
    vi.mocked(captureRecipeShareStarted).mockClear();
    vi.mocked(captureRecipeShared).mockClear();
    vi.mocked(shareRecipe).mockResolvedValue('dismissed');
    await open({ translated: false });
    await tapShare();
    expect(captureRecipeShareStarted).toHaveBeenCalledOnce();
    expect(captureRecipeShared).not.toHaveBeenCalled();
  });

  it('first shows what the link says about the cook’s own version', async () => {
    await open({ recipe: { ...english, own_version: true } as Recipe, translated: false });
    await tapShare();
    expect(h.seen.ShareVersionSheet).toMatchObject({ visible: true, recipeId: 'r1' });
    expect(createRecipeShare).not.toHaveBeenCalled();
    // The sheet made the link and has gone.
    // A Hub recipe being fitted stays as it is under it (PIN-233).
    expect(h.hold).toHaveBeenLastCalledWith('r1', true);
    await doing(() => h.seen.ShareVersionSheet.onClose());
    expect(h.hold).toHaveBeenLastCalledWith('r1', false);
    await doing(() => h.seen.ShareVersionSheet.onSend(link.url));
    expect(shareRecipe).toHaveBeenCalledWith({ title: english.title, url: link.url });
  });

  it('shares at once when the server has nothing to show', async () => {
    await open({ recipe: { ...english, own_version: true } as Recipe, translated: false });
    await tapShare();
    await doing(() => h.seen.ShareVersionSheet.onNothingToShow());
    expect(createRecipeShare).toHaveBeenCalledWith('r1');
    expect(shareRecipe).toHaveBeenCalledOnce();
  });
});

describe('Made yours', () => {
  const amounts = () => (h.seen.RecipeIngredientList.rows as Props[]).map((row) => row.amount);

  it('opens on the number of servings the cook always wants, amounts and steps too', async () => {
    h.kitchen.defaultServings = 4;
    const recipe = { ...english, instructions: [{ step: 1, text: 'Boil 200 g pasta.' }] } as Recipe;
    await open({ recipe, translated: false });
    expect(h.seen.Stepper.value).toBe(4);
    expect(amounts()[0]).toContain('400');
    await doing(() => h.seen.SegmentedControl.onChange('steps'));
    expect(JSON.stringify(h.seen.RecipeStepList.steps)).toContain('400');
    expect(h.seen.MadeYoursStrip.items).toContainEqual(expect.objectContaining({ kind: 'servings', count: 4 }));
    expect(saved).toHaveLength(0);
  });

  it('a swap made while 4 are shown is saved for the 2 the recipe is for', async () => {
    h.kitchen.defaultServings = 4;
    await open({ translated: false });
    await doing(() => h.seen.RecipeIngredientList.onSwap(1));
    expect(h.seen.SubstitutionModal.scale).toBe(2);
  });

  it('offers “Make it mine” for a diet the recipe does not fit, and adapting it offers to always do so', async () => {
    h.kitchen.diets = ['vegan'] as KitchenProfile['diets'];
    await open({ recipe: { ...english, diets: [] } as Recipe, translated: false });
    expect(h.seen.MadeYoursStrip.offer).toMatchObject({ trackId: 'recipe.make_it_mine' });
    await doing(() => h.seen.MadeYoursStrip.offer.onPress());
    expect(h.seen.RecipeVariantModal.visible).toBe(true);
    await remix();

    expect(saved[0].kitchen_original).toMatchObject({ ingredients: english.ingredients });
    expect(h.seen.MadeYoursStrip.offer).toBeNull();
    expect(h.seen.MadeYoursStrip.onRevert).toBeDefined();
    const toast = h.showToast.mock.calls.find((call) => call[2]?.action?.label === 'madeYours.always');
    await doing(() => toast![2].action.onPress());
    expect(h.saveKitchen).toHaveBeenCalledWith(expect.objectContaining({ autoApplyOnExtract: true }));
  });

  it('offers it at once on a recipe saved from a friend’s link, before its diets are checked (PIN-238)', async () => {
    h.kitchen.diets = ['vegan'] as KitchenProfile['diets'];
    const { rerender } = await render(<RecipeView recipe={english} recipeId="r1" fromShare />);
    await act(async () => {});
    expect(h.seen.MadeYoursStrip.offer).toMatchObject({ trackId: 'recipe.make_it_mine' });
    await rerender(<RecipeView recipe={english} recipeId="r1" />);
    expect(h.seen.MadeYoursStrip.offer).toBeNull();
  });

  it('invites a cook with nothing set up, until they close it', async () => {
    h.inviteClosed.mockResolvedValue(false);
    await open({ translated: false });
    expect(h.seen.MadeYoursStrip.offer).toMatchObject({ trackId: 'recipe.made_yours.invite' });
    await doing(() => h.seen.MadeYoursStrip.offer.onDismiss());
    expect(h.seen.MadeYoursStrip.offer).toBeNull();
  });

  describe('learning from notes', () => {
    const other = { id: 'r2', cook_note: 'less cream next time', ingredients: [{ name: 'cream' }] };
    const note = async (text: string) => {
      await render(<RecipeView recipe={english} recipeId="r1" onCookedChange={vi.fn()} />);
      await act(async () => {});
      await doing(() => h.seen.CookedNoteModal.onSave(text));
    };

    it('asks once the same note is on a second recipe, and keeps it after a yes', async () => {
      h.library = [other];
      await note('Less cream');
      expect(h.askConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'madeYours.askLess' }));
      expect(h.saveKitchen).toHaveBeenCalledWith(expect.objectContaining({ tweaks: [{ kind: 'less', food: 'cream' }] }));
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('remembers a no, and changes nothing', async () => {
      h.library = [other];
      h.askConfirm.mockResolvedValue(false);
      await note('Less cream');
      expect(h.declineTweak).toHaveBeenCalledOnce();
      expect(h.saveKitchen).not.toHaveBeenCalled();
    });

    it('asks nothing after one note', async () => {
      await note('Less cream');
      expect(h.askConfirm).not.toHaveBeenCalled();
    });
  });

  describe('a note becomes a change to the recipe (PIN-237)', () => {
    const asked = () => h.askConfirm.mock.calls.map(([options]) => options.title);
    const write = (text: string) => doing(() => h.seen.CookedNoteModal.onSave(text));
    const openAndWrite = async (text: string, options: Parameters<typeof open>[0] = { translated: false }) => {
      await open(options);
      await write(text);
    };

    it('a yes saves the new amount with the recipe as it was, and the note is done', async () => {
      await openAndWrite('less cream next time');
      expect(asked()).toEqual(['madeYours.noteTitle']);
      expect(h.askConfirm.mock.calls[0][0]).toMatchObject({ confirmLabel: 'madeYours.noteYes', cancelLabel: 'madeYours.noteNo' });
      expect(h.askConfirm.mock.calls[0][0].message).toContain('madeYours.noteChange');

      expect(saved).toHaveLength(1);
      expect(saved[0].ingredients[1]).toMatchObject({ name: 'cream', unit: 'ml' });
      expect(saved[0].ingredients[1].quantity).toBeLessThan(100);
      expect(saved[0].ingredients[0]).toEqual(english.ingredients[0]);
      expect(saved[0].kitchen_original).toMatchObject({ ingredients: english.ingredients, language: 'en', from_note: 'less cream next time' });
      expect(h.showToast).toHaveBeenCalledWith('madeYours.noteDone');
      expect(h.seen.CookHistory).toMatchObject({ note: 'less cream next time', noteInRecipe: true });
      expect(h.seen.MadeYoursStrip.items).toContainEqual({ kind: 'note' });

      // The same note again asks nothing; another wish does.
      await write('Less cream next time');
      expect(asked()).toHaveLength(1);
      await write('even less cream');
      expect(asked()).toHaveLength(2);
    });

    it('can go back to the original, and the note is a wish again', async () => {
      await openAndWrite('less cream');
      await revert();
      expect(saved.at(-1)).toMatchObject({ ingredients: english.ingredients, kitchen_original: null, kitchen_adapted_summary: null });
      expect(h.seen.CookHistory).toMatchObject({ note: 'less cream', noteInRecipe: false });
    });

    it('a no changes nothing and is remembered for that note', async () => {
      h.askConfirm.mockResolvedValue(false);
      await openAndWrite('less cream');
      expect(saved).toHaveLength(0);
      expect(h.declineNote).toHaveBeenCalledWith('user-1', 'r1:less cream');
      expect(h.seen.CookHistory.noteInRecipe).toBe(false);

      h.declinedNotes = ['r1:less cream'];
      await write('Less cream');
      expect(asked()).toHaveLength(1);
      await write('half the cream');
      expect(asked()).toHaveLength(2);
    });

    it('offers nothing for a note with no wish', async () => {
      await openAndWrite('kids loved it, great with cream');
      expect(h.askConfirm).not.toHaveBeenCalled();
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('asks about the habit after this recipe is settled, never both at once', async () => {
      h.library = [{ id: 'r2', cook_note: 'less cream next time', ingredients: [{ name: 'cream' }] }];
      let answer: (yes: boolean) => void = () => undefined;
      h.askConfirm.mockImplementationOnce(() => new Promise<boolean>((done) => (answer = done)));
      await openAndWrite('less cream');
      expect(asked()).toEqual(['madeYours.noteTitle']);
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);

      await doing(() => answer(true));
      expect(asked()).toEqual(['madeYours.noteTitle', 'madeYours.askLess']);
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('leaving something out goes through the remix sheet, and the habit waits until it has gone', async () => {
      h.library = [{ id: 'r2', cook_note: 'without cream', ingredients: [{ name: 'cream' }] }];
      await openAndWrite('without cream');
      expect(h.askConfirm.mock.calls[0][0]).toMatchObject({ title: 'madeYours.noteTitle', confirmLabel: 'madeYours.noteSee' });
      expect(h.seen.RecipeVariantModal).toMatchObject({ visible: true, presetNote: 'without cream' });
      expect(h.seen.RecipeVariantModal.presetInstruction).toContain('Make it without cream');
      expect(saved).toHaveLength(0);
      expect(asked()).toHaveLength(1);
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);

      await doing(() => {
        h.seen.RecipeVariantModal.onApply({ ...veganRemix, summary: 'No cream.' }, 'custom', { kitchenFix: true, note: 'without cream' });
        h.seen.RecipeVariantModal.onGone();
        h.seen.RecipeVariantModal.onClose();
      });
      expect(saved[0].kitchen_original).toMatchObject({ ingredients: english.ingredients, from_note: 'without cream' });
      expect(h.seen.RecipeVariantModal).toMatchObject({ visible: false, presetNote: null });
      expect(asked()).toEqual(['madeYours.noteTitle', 'madeYours.askWithout']);
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('closing that sheet changes nothing, and lets the next question through', async () => {
      await openAndWrite('without cream');
      await doing(() => {
        h.seen.RecipeVariantModal.onGone();
        h.seen.RecipeVariantModal.onClose();
      });
      expect(saved).toHaveLength(0);
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('on a translation the change is made to the words on screen, with their language', async () => {
      await openAndWrite('menos nata', { translated: true });
      expect(saved[0]).toMatchObject({ source_language: 'es', kitchen_original: { language: 'es', from_note: 'menos nata' } });
      expect(saved[0].ingredients[1].name).toBe('nata');
      expect(saved[0].ingredients[1].quantity).toBeLessThan(100);
    });

    it('a guest is offered only what the phone can work out by itself', async () => {
      h.user = null;
      await openAndWrite('without cream');
      expect(h.askConfirm).not.toHaveBeenCalled();
      await write('less cream');
      expect(asked()).toEqual(['madeYours.noteTitle']);
      expect(saved).toHaveLength(1);
    });
  });
});

describe('marking a recipe cooked (PIN-193)', () => {
  const onCookedChange = vi.fn();
  const cook = async (recipe: Partial<Recipe> = {}) => {
    const shown = { ...english, ...recipe } as Recipe;
    await render(<RecipeView recipe={shown} recipeId={shown.id} onCookedChange={onCookedChange} />);
    await doing(() => h.buttons['recipe.cooked.toggle']());
  };

  beforeEach(() => {
    vi.clearAllMocks();
    h.isFirstCookEver.mockResolvedValue(false);
    h.isFirstGuestCookEver.mockResolvedValue(false);
  });

  it('celebrates the very first cook, then offers the note', async () => {
    h.isFirstCookEver.mockResolvedValue(true);
    await cook();
    expect(h.isFirstCookEver).toHaveBeenCalledWith('r1');
    expect(onCookedChange).toHaveBeenCalledOnce();
    expect(h.cooked).toHaveBeenCalledOnce();
    expect(h.seen.FirstCookSheet.visible).toBe(true);
    expect(h.seen.CookedNoteModal.visible).toBe(false);
    // The pantry waits its turn.
    expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);

    await doing(() => {
      h.seen.FirstCookSheet.onClose();
      h.seen.FirstCookSheet.onAddNote();
    });
    expect(h.seen.FirstCookSheet.visible).toBe(false);
    expect(h.seen.CookedNoteModal.visible).toBe(true);
  });

  it('goes straight to the note when something else was cooked before', async () => {
    await cook();
    expect(h.seen.FirstCookSheet.visible).toBe(false);
    expect(h.seen.CookedNoteModal.visible).toBe(true);
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it('a recipe cooked before gets the count, with no sheet and no check', async () => {
    await cook({ last_cooked_at: '2026-11-01T18:00:00Z', cook_count: 3 });
    expect(h.isFirstCookEver).not.toHaveBeenCalled();
    expect(h.seen.FirstCookSheet.visible).toBe(false);
    expect(h.seen.CookedNoteModal.visible).toBe(false);
    expect(h.showToast).toHaveBeenCalledWith('recipe.cookedTimes');
    expect(h.cooked).toHaveBeenCalledOnce();
  });

  describe('a photo of the dish (part 2)', () => {
    let closePicker: () => void = () => undefined;
    const photo = (change: Partial<CookPhoto> = {}): CookPhoto => ({
      url: null,
      isCover: false,
      saving: false,
      pick: vi.fn(() => new Promise<void>((resolve) => (closePicker = resolve))),
      toggleCover: vi.fn(),
      remove: vi.fn(),
      sharing: false,
      share: vi.fn(),
      stopSharing: vi.fn(),
      ...change,
    });
    const cookWithPhoto = async (cookPhoto: CookPhoto, recipe: Partial<Recipe> = {}) => {
      const shown = { ...english, ...recipe } as Recipe;
      await render(<RecipeView recipe={shown} recipeId={shown.id} onCookedChange={onCookedChange} cookPhoto={cookPhoto} />);
      await doing(() => h.buttons['recipe.cooked.toggle']());
    };

    it('is offered with the note, opens after the sheet has gone, and holds the pantry back until the picker closes', async () => {
      const cookPhoto = photo();
      await cookWithPhoto(cookPhoto);
      let sheetGone: () => void = () => undefined;
      await doing(() => {
        h.seen.CookedNoteModal.onAddPhoto((change: () => void) => (sheetGone = change));
        h.seen.CookedNoteModal.onClose();
      });
      expect(cookPhoto.pick).not.toHaveBeenCalled();
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);

      await doing(() => sheetGone());
      expect(cookPhoto.pick).toHaveBeenCalledOnce();
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);

      await doing(() => closePicker());
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('a note saved with the same tap asks its question after the picker has closed (PIN-237)', async () => {
      await render(
        <RecipeView recipe={english} recipeId="r1" onCookedChange={onCookedChange} onContentChange={vi.fn()} cookPhoto={photo()} />,
      );
      await doing(() => h.buttons['recipe.cooked.toggle']());
      await doing(() => {
        h.seen.CookedNoteModal.onSave('less cream');
        h.seen.CookedNoteModal.onAddPhoto((change: () => void) => change());
        h.seen.CookedNoteModal.onClose();
      });
      expect(h.askConfirm).not.toHaveBeenCalled();
      await doing(() => closePicker());
      expect(h.askConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'madeYours.noteTitle' }));
      expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    });

    it('is offered by the first-cook celebration', async () => {
      h.isFirstCookEver.mockResolvedValue(true);
      const cookPhoto = photo();
      await cookWithPhoto(cookPhoto);
      await doing(() => {
        h.seen.FirstCookSheet.onAddPhoto((change: () => void) => change());
        h.seen.FirstCookSheet.onClose();
      });
      expect(cookPhoto.pick).toHaveBeenCalledOnce();
    });

    it('is a button on the toast when the recipe was cooked before', async () => {
      const cookPhoto = photo();
      await cookWithPhoto(cookPhoto, { last_cooked_at: '2026-11-01T18:00:00Z', cook_count: 3 });
      const { action } = h.showToast.mock.calls[0][2];
      expect(action.label).toBe('recipeEditor.photo.add');
      await doing(() => action.onPress());
      expect(cookPhoto.pick).toHaveBeenCalledOnce();
    });

    it('can be sent as a picture, named as on screen, while the recipe stays as it is (PIN-219)', async () => {
      const recipe = { ...english, cook_photo_url: 'https://x/mine.jpg', last_cooked_at: '2026-11-01T18:00:00Z' } as Recipe;
      const view = (sharing: boolean) => (
        <RecipeView recipe={recipe} recipeId="r1" onCookedChange={onCookedChange} cookPhoto={photo({ url: 'https://x/mine.jpg', sharing })} />
      );
      const { rerender } = await render(view(false));
      expect(h.seen.ShareDishSheet).toMatchObject({ visible: false, recipeId: 'r1', dish: english.title, photo: 'https://x/mine.jpg' });
      await rerender(view(true));
      expect(h.seen.ShareDishSheet.visible).toBe(true);
      expect(h.hold).toHaveBeenLastCalledWith('r1', true);
    });

    it('is not offered when the note is opened on another day', async () => {
      const shown = { ...english, last_cooked_at: '2026-11-01T18:00:00Z', cook_count: 1 } as Recipe;
      await render(<RecipeView recipe={shown} recipeId="r1" onCookedChange={onCookedChange} cookPhoto={photo()} />);
      await doing(() => h.buttons['recipe.cooked.note']());
      expect(h.seen.CookedNoteModal.visible).toBe(true);
      expect(h.seen.CookedNoteModal.onAddPhoto).toBeUndefined();
    });

    it('shows on the recipe once it was cooked, and as the big picture when it is the cover', async () => {
      const mine = { image_url: 'https://x/o.jpg', image_generated: true, cook_photo_url: 'https://x/mine.jpg' };
      const view = (recipe: Partial<Recipe>, cookPhoto: CookPhoto | null) => (
        <RecipeView recipe={{ ...english, ...recipe } as Recipe} recipeId="r1" onCookedChange={onCookedChange} cookPhoto={cookPhoto} />
      );
      const { rerender } = await render(view({ image_url: 'https://x/o.jpg' }, photo()));
      expect(h.seen.YourPhoto).toBeUndefined();

      await rerender(view({ ...mine, last_cooked_at: '2026-11-01T18:00:00Z' }, photo({ url: 'https://x/mine.jpg' })));
      expect(h.seen.YourPhoto).toBeDefined();
      expect(h.seen.RecipeHero).toMatchObject({ imageUrl: 'https://x/o.jpg', aiGenerated: true });

      await rerender(view({ ...mine, cook_photo_is_cover: true }, photo({ url: 'https://x/mine.jpg', isCover: true })));
      expect(h.seen.RecipeHero).toMatchObject({ imageUrl: 'https://x/mine.jpg', aiGenerated: false });
    });
  });

  describe('notes on what looks wrong (PIN-231)', () => {
    const check_notes = [{ kind: 'missing_heat', message: 'How hot?' }];
    const dismiss = 'recipe.check_notes.dismiss';

    it('can be put away on a saved recipe', async () => {
      const onDismissNotes = vi.fn();
      await render(<RecipeView recipe={{ ...english, check_notes } as Recipe} recipeId="r1" onDismissNotes={onDismissNotes} />);
      await doing(() => h.buttons[dismiss]());
      expect(onDismissNotes).toHaveBeenCalledOnce();
    });

    it('have no button on a recipe that is not saved, and none without notes', async () => {
      const { rerender } = await render(<RecipeView recipe={{ ...english, check_notes } as Recipe} />);
      expect(h.buttons[dismiss]).toBeUndefined();
      await rerender(<RecipeView recipe={{ ...english, check_notes: [] } as Recipe} recipeId="r1" onDismissNotes={vi.fn()} />);
      expect(h.buttons[dismiss]).toBeUndefined();
    });
  });

  it("asks this phone about a guest's recipe, never the account", async () => {
    h.isFirstGuestCookEver.mockResolvedValue(true);
    await cook({ id: 'guest-1' });
    expect(h.isFirstCookEver).not.toHaveBeenCalled();
    expect(h.seen.FirstCookSheet.visible).toBe(true);
  });
});

describe('RecipeView: a recipe saved from the Hub is made theirs while it is open (PIN-233)', () => {
  const posted = { ...english, diets: ['vegetarian'] } as unknown as Recipe;
  const adapted = {
    ...posted,
    ingredients: [posted.ingredients[0], { name: 'coconut cream', quantity: 100, unit: 'ml' }],
    instructions: [posted.instructions[0], { step: 2, text: 'Stir in the coconut cream and heat through.' }],
    own_version: true,
    kitchen_adapted_summary: 'Coconut cream instead of cream.',
    kitchen_original: { ...english, language: 'en' },
  } as unknown as Recipe;
  const strip = () => h.seen.MadeYoursStrip;

  it('says so, then shows the swaps with the way back, and saves nothing itself', async () => {
    h.kitchen.diets = ['vegan'];
    const onContentChange = vi.fn();
    const view = await render(<RecipeView recipe={posted} recipeId="r1" onContentChange={onContentChange} fitting="checking" />);
    await act(async () => {});
    expect(strip()).toMatchObject({ working: false, offer: null });
    await view.rerender(<RecipeView recipe={posted} recipeId="r1" onContentChange={onContentChange} fitting="working" />);
    expect(strip()).toMatchObject({ working: true, offer: null });

    onContentChange.mockClear();
    await view.rerender(<RecipeView recipe={adapted} recipeId="r1" onContentChange={onContentChange} fitted />);
    await act(async () => {});
    expect(shownIngredients()).toEqual(['pasta', 'coconut cream']);
    expect(strip()).toMatchObject({ working: false, offer: null });
    expect(strip().swaps).toHaveLength(1);
    expect(strip().onRevert).toBeTypeOf('function');
    expect(onContentChange.mock.calls.every(([content]) => content.kitchen_original === undefined)).toBe(true);

    await doing(() => strip().onRevert());
    expect(shownIngredients()).toEqual(['pasta', 'cream']);
    expect(onContentChange).toHaveBeenCalledWith(expect.objectContaining({ kitchen_adapted_summary: null, kitchen_original: null }));
  });

  it('offers "Make it mine" again when it did not work', async () => {
    h.kitchen.diets = ['vegan'];
    const view = await render(<RecipeView recipe={posted} recipeId="r1" fitting="working" />);
    await view.rerender(<RecipeView recipe={posted} recipeId="r1" fitting={null} />);
    expect(strip().offer).toMatchObject({ trackId: 'recipe.make_it_mine' });
  });

  it('holds the recipe as it is while a sheet is open', async () => {
    await open({ recipe: posted, translated: false });
    expect(h.hold).toHaveBeenLastCalledWith('r1', false);
    await doing(() => h.seen.RecipeIngredientList.onSwap(1));
    expect(h.hold).toHaveBeenLastCalledWith('r1', true);
  });
});

describe('RecipeView: food that is bad for the cook’s pets (PIN-241)', () => {
  const withOnion = {
    ...english,
    ingredients: [{ name: 'onion', quantity: 1, unit: '' }, { name: 'chicken stock', quantity: 200, unit: 'ml' }],
  } as unknown as Recipe;

  it('says nothing to a cook without pets', async () => {
    await open({ recipe: withOnion, translated: false });
    expect(h.notices['pet-warning']).toBeUndefined();
  });

  it('warns quietly, with the ingredients, the labels to check and that it can miss one', async () => {
    h.kitchen.pets = ['dog'];
    await open({ recipe: withOnion, translated: false });
    expect(h.notices['pet-warning']).toMatchObject({ title: 'pets.notFor.dog' });
    expect(h.notices['pet-warning'].tone).toBeUndefined();
    for (const line of ['pets.foundIn', 'pets.checkLabels', 'pets.canMiss']) expect(h.texts).toContain(line);
  });

  it('warns a guest too, and follows the ingredients on screen', async () => {
    h.user = null;
    h.kitchen.pets = ['cat'];
    await open({ recipe: withOnion, translated: false });
    expect(h.notices['pet-warning']).toMatchObject({ title: 'pets.notFor.cat' });
    delete h.notices['pet-warning'];
    await remix();
    expect(h.notices['pet-warning']).toBeUndefined();
  });

  it('only asks to check labels when nothing else was found', async () => {
    h.kitchen.pets = ['dog'];
    await open({ recipe: { ...withOnion, ingredients: withOnion.ingredients.slice(1) }, translated: false });
    expect(h.notices['pet-warning']).toMatchObject({ title: 'pets.settingTitle' });
    expect(h.texts).toContain('pets.checkLabels');
    expect(h.texts).not.toContain('pets.foundIn');
  });

  it('says when it found nothing, and what it does not check, only to a cook with a pet', async () => {
    const plain = { ...withOnion, ingredients: [{ name: 'rice', quantity: 1, unit: 'cup' }] } as unknown as Recipe;
    await open({ recipe: plain, translated: false });
    expect(h.notices['pet-nothing-found']).toBeUndefined();
    h.kitchen.pets = ['dog'];
    await open({ recipe: plain, translated: false });
    expect(h.notices['pet-nothing-found']).toMatchObject({ title: 'pets.nothingFound.dog' });
    expect(h.notices['pet-warning']).toBeUndefined();
    expect(h.texts).toContain('pets.notChecked');
  });

  it('does not say it on an import that missed details, or on a treat for a pet', async () => {
    h.kitchen.pets = ['dog'];
    const ingredients = [{ name: 'rice', quantity: 1, unit: 'cup' }];
    await open({ recipe: { ...withOnion, ingredients, extraction_status: 'partial' } as unknown as Recipe, translated: false });
    await open({ recipe: { ...withOnion, ingredients, treat_for: ['dog'] } as unknown as Recipe, translated: false });
    expect(h.notices['pet-nothing-found']).toBeUndefined();
  });
});

describe('RecipeView: the offer after a pet remix (PIN-241)', () => {
  /** The take goes onto the recipe, then the sheet says it has gone. */
  const usePetRemix = async () => {
    await doing(() => h.seen.RecipeVariantModal.onApply(veganRemix, 'dog_friendly'));
    expect(h.askConfirm).not.toHaveBeenCalled();
    await doing(() => h.seen.RecipeVariantModal.onGone());
  };

  it('asks once the sheet has gone, saves the pet, and says where to change it', async () => {
    h.kitchen.diets = ['vegan'];
    await open({ translated: false });
    await usePetRemix();
    expect(h.askConfirm).toHaveBeenCalledTimes(1);
    expect(h.askConfirm.mock.calls[0][0]).toMatchObject({ title: 'pets.offerTitle.dog', confirmLabel: 'pets.offerYes', cancelLabel: 'pets.offerNo' });
    expect(h.saveKitchen).toHaveBeenCalledWith(expect.objectContaining({ pets: ['dog'], diets: ['vegan'] }));
    expect(h.answerPetOffer).toHaveBeenCalledWith('user-1', 'dog');
    expect(h.showToast).toHaveBeenCalledWith('pets.offerDone');
    expect(h.texts).toContain('pets.remixNote');
  });

  it('remembers a no and changes nothing', async () => {
    h.askConfirm.mockResolvedValue(false);
    await open({ translated: false });
    await usePetRemix();
    expect(h.saveKitchen).not.toHaveBeenCalled();
    expect(h.answerPetOffer).toHaveBeenCalledWith('user-1', 'dog');
  });

  it('asks again another time when a yes could not be saved', async () => {
    h.saveKitchen.mockResolvedValueOnce(false);
    await open({ translated: false });
    await usePetRemix();
    expect(h.showToast).toHaveBeenCalledWith('pets.saveFailed', 'error');
    expect(h.reloadKitchen).toHaveBeenCalled();
    expect(h.answerPetOffer).not.toHaveBeenCalled();
  });

  it.each([
    ['it was answered before', () => void (h.petsAnswered = ['dog'])],
    ['the pet is in their profile', () => void (h.kitchen.pets = ['dog'])],
    ['their profile could not be read', () => void (h.kitchenKnown = false)],
  ])('does not ask when %s', async (_why, set) => {
    set();
    await open({ translated: false });
    await usePetRemix();
    expect(h.askConfirm).not.toHaveBeenCalled();
    expect(h.saveKitchen).not.toHaveBeenCalled();
  });

  it('does not ask after another remix, or when the sheet was only closed', async () => {
    await open({ translated: false });
    await doing(() => h.seen.RecipeVariantModal.onGone());
    await remix();
    await doing(() => h.seen.RecipeVariantModal.onGone());
    expect(h.askConfirm).not.toHaveBeenCalled();
  });

  it('keeps the pantry’s question and a Hub fit waiting while it asks', async () => {
    let answer: (yes: boolean) => void = () => undefined;
    h.askConfirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await open({ translated: false });
    await usePetRemix();
    expect(h.seen.PantryUsedUpOffer.blocked).toBe(true);
    expect(h.hold).toHaveBeenLastCalledWith('r1', true);
    await doing(() => answer(false));
    expect(h.seen.PantryUsedUpOffer.blocked).toBe(false);
    expect(h.hold).toHaveBeenLastCalledWith('r1', false);
  });
});

describe('RecipeView: a treat for a pet (PIN-243)', () => {
  const treat = {
    ...english,
    treat_for: ['dog'],
    calories: 400,
    ingredients: [{ name: 'peanut butter', quantity: 100, unit: 'g' }, { name: 'cream', quantity: 100, unit: 'ml' }],
  } as unknown as Recipe;
  const openTreat = async (recipe: Recipe) => {
    await render(<RecipeView recipe={recipe} recipeId="r1" onEdit={vi.fn()} onCookedChange={vi.fn()} immersive />);
    await act(async () => {});
  };
  const menu = () => (h.seen.RecipeMoreMenu.items as Props[]).map((item) => item.key);

  it('says for which pet, how much, and to check the peanut butter', async () => {
    await openTreat(treat);
    expect(h.seen.TileBadge).toMatchObject({ children: 'petTreats.for.dog' });
    expect(h.texts).toContain('petTreats.note');
    expect(h.notices['treat-peanut-butter']).toMatchObject({ tone: 'warning', title: 'petTreats.peanutButter' });
  });

  it('has nothing about what the cook eats', async () => {
    h.kitchen.diets = ['vegan'];
    h.kitchen.dislikes = ['cream'];
    h.kitchen.defaultServings = 6;
    await openTreat(treat);
    expect(h.seen.MadeYoursStrip).toBeUndefined();
    expect(h.buttons['recipe.avoid.make_without']).toBeUndefined();
    expect(h.buttons['recipe.remix.open']).toBeUndefined();
    expect(h.buttons['recipe.translate']).toBeTypeOf('function');
    expect(h.seen.RecipeIngredientList.onSwap).toBeUndefined();
    expect((h.seen.RecipeIngredientList.rows as Props[]).every((row) => row.avoid === null)).toBe(true);
    expect(h.seen.Stepper.value).toBe(2);
    expect(h.texts).not.toContain('recipe.calTotal');
    expect(menu()).not.toContain('plan');
  });

  it('shows all of it for food for people', async () => {
    h.kitchen.dislikes = ['cream'];
    await openTreat({ ...treat, treat_for: null });
    expect(h.seen.TileBadge).toBeUndefined();
    expect(h.seen.MadeYoursStrip).toBeDefined();
    expect(h.buttons['recipe.remix.open']).toBeTypeOf('function');
    expect(h.seen.RecipeIngredientList.onSwap).toBeTypeOf('function');
    expect(h.texts).toContain('recipe.calTotal');
    expect(menu()).toContain('plan');
  });

  it('asks nothing about a note on it', async () => {
    await openTreat(treat);
    await doing(() => h.seen.CookedNoteModal.onSave('less cream'));
    expect(h.askConfirm).not.toHaveBeenCalled();
  });
});

describe('RecipeView: the allergy warning (PIN-259)', () => {
  const noodles = {
    ...english,
    image_url: 'https://x/noodles.jpg',
    original_url: 'https://www.youtube.com/watch?v=1',
    ingredients: [{ name: 'peanut butter', quantity: 100, unit: 'g' }, { name: 'cream', quantity: 100, unit: 'ml' }],
  } as unknown as Recipe;
  const openNoodles = async (recipe = noodles, props: Props = {}) => {
    h.video = { mode: 'embed', platform: 'youtube' };
    await render(<RecipeView recipe={recipe} recipeId="r1" onContentChange={vi.fn()} onCookedChange={vi.fn()} {...props} />);
    await act(async () => {});
  };
  const before = (first: string, second: string) => {
    expect(h.drawn).toContain(first);
    expect(h.drawn).toContain(second);
    expect(h.drawn.indexOf(first)).toBeLessThan(h.drawn.indexOf(second));
  };

  it.each([['with a photo', noodles], ['without one', { ...noodles, image_url: null } as unknown as Recipe]])(
    'comes before every button that starts cooking, %s',
    async (_name, recipe) => {
      h.kitchen.allergies = ['peanuts'];
      h.kitchen.dislikes = ['cream'];
      await openNoodles(recipe);
      expect(h.notices['allergy-warning']).toMatchObject({ title: 'avoid.bannerAllergyTitle', accessibilityLiveRegion: 'polite' });
      // The video's button leaves the photo, which is above the warning.
      expect(h.seen.RecipeHero.cookAlong).toBeNull();
      for (const button of ['recipe.cook_mode.open', 'recipe.video.play', 'recipe.cooked.toggle']) before('allergy-warning', button);
      // What they don't like stays further down, without a second "Make it without these".
      before('recipe.cook_mode.open', 'dislike-note');
      expect(h.notices['dislike-note'].actions).toBeUndefined();
    },
  );

  it('says it was not checked when their allergies could not be read, before every button that starts cooking, and tries again', async () => {
    h.kitchenFailed = true;
    await openNoodles();
    expect(h.notices['allergy-warning']).toBeUndefined();
    expect(h.notices['allergy-unchecked']).toMatchObject({ title: 'avoid.uncheckedTitle', accessibilityLiveRegion: 'polite' });
    expect(h.seen.RecipeHero.cookAlong).toBeNull();
    for (const button of ['recipe.cook_mode.open', 'recipe.video.play', 'recipe.cooked.toggle']) before('allergy-unchecked', button);
    h.reloadKitchen.mockResolvedValueOnce(false);
    await doing(() => h.buttons['recipe.avoid.check_again']());
    expect(h.showToast).toHaveBeenCalledWith('avoid.uncheckedTitle', 'error');
  });

  it('says nothing about it on a treat for a pet, or when they were read', async () => {
    h.kitchenFailed = true;
    await openNoodles({ ...noodles, treat_for: ['dog'] } as unknown as Recipe);
    expect(h.notices['allergy-unchecked']).toBeUndefined();
  });

  describe('sent here to start cooking (PIN-265)', () => {
    const open = async (autoStart: 'cook' | 'video') => {
      const started = vi.fn();
      h.seen.CookMode = undefined as never;
      h.seen.CookAlongVideoModal = undefined as never;
      await openNoodles(noodles, { autoStart, onAutoStarted: started });
      return started;
    };
    const opened = () => Boolean(h.seen.CookMode || h.seen.CookAlongVideoModal);

    it.each(['cook', 'video'] as const)('opens %s at once without a match, and stays on the warning with one', async (what) => {
      const clear = await open(what);
      expect(opened()).toBe(true);
      expect(clear).toHaveBeenCalled();
      await cleanup();
      h.kitchen.allergies = ['peanuts'];
      const warned = await open(what);
      expect(opened()).toBe(false);
      expect(h.notices['allergy-warning']).toBeDefined();
      // Asked once: taking the allergen out later doesn't open it by itself.
      expect(warned).toHaveBeenCalled();
    });

    it('stays when it could not be checked, and waits while their allergies load', async () => {
      h.kitchenFailed = true;
      await open('cook');
      expect(opened()).toBe(false);
      await cleanup();
      h.kitchenFailed = false;
      h.kitchenReady = false;
      const started = await open('cook');
      expect(opened()).toBe(false);
      expect(started).not.toHaveBeenCalled();
      // Their own tap isn't held back.
      await doing(() => h.buttons['recipe.cook_mode.open']());
      expect(h.seen.CookMode).toBeDefined();
    });

    it('goes back to the warning when a match arrives after they started by hand', async () => {
      h.kitchenReady = false;
      h.video = { mode: 'embed', platform: 'youtube' };
      const view = () => <RecipeView recipe={noodles} recipeId="r1" onContentChange={vi.fn()} onCookedChange={vi.fn()} />;
      const screen = await render(view());
      await doing(() => h.buttons['recipe.cook_mode.open']());
      h.kitchenReady = true;
      h.kitchen = { ...h.kitchen, allergies: ['peanuts'] };
      h.seen.CookMode = undefined as never;
      await screen.rerender(view());
      await act(async () => {});
      h.seen.CookMode = undefined as never;
      await screen.rerender(view());
      expect(h.seen.CookMode).toBeUndefined();
      expect(h.notices['allergy-warning']).toBeDefined();
    });
  });

  it('leaves the video on the photo when there is nothing to warn about, and foods they do not like keep the fix', async () => {
    h.kitchen.dislikes = ['cream'];
    await openNoodles();
    expect(h.notices['allergy-warning']).toBeUndefined();
    expect(h.seen.RecipeHero.cookAlong).not.toBeNull();
    expect(h.drawn).not.toContain('recipe.video.play');
    expect(h.notices['dislike-note'].actions).toBeDefined();
  });
});

describe('RecipeView: Pinchat (PIN-245)', () => {
  const ASK = 'recipe_chat.open';
  const hub = { kind: 'hub', id: 'card-1' } as const;
  const openPage = async (props: Props = {}) => {
    await render(<RecipeView recipe={english} recipeId="r1" chat={hub} {...props} />);
    await act(async () => {});
  };

  it('has no button on a recipe the server cannot find (a preview), or where the server says no', async () => {
    h.chatEnabled = true;
    await openPage({ chat: undefined });
    expect(h.buttons[ASK]).toBeUndefined();
    expect(h.seen.RecipeChatSheet).toBeUndefined();

    h.chatEnabled = false;
    await openPage();
    expect(h.buttons[ASK]).toBeUndefined();
    expect(h.seen.RecipeChatSheet).toBeUndefined();
  });

  it('opens the sheet over the page, and tells it the language shown and the servings only when changed', async () => {
    h.chatEnabled = true;
    await openPage();
    expect(h.seen.RecipeChatSheet).toMatchObject({ open: false, recipe: hub, recipeTitle: english.title, view: 'en', servings: null });

    await doing(() => h.buttons[ASK]());
    expect(h.seen.RecipeChatSheet.open).toBe(true);
    // A recipe still being made theirs doesn't change under the question.
    expect(h.hold).toHaveBeenLastCalledWith('r1', true);

    await doing(() => h.seen.Stepper.onChange(6));
    expect(h.seen.RecipeChatSheet.servings).toBe(6);

    await doing(() => h.seen.RecipeChatSheet.onClose());
    expect(h.seen.RecipeChatSheet.open).toBe(false);
  });

  it('opens over cook mode, inside its window, with the step, and cook mode stays open', async () => {
    h.chatEnabled = true;
    await openPage();
    await doing(() => h.buttons['recipe.cook_mode.open']());
    expect(h.seen.CookMode.chat.open).toBe(false);

    await doing(() => h.seen.CookMode.chat.onOpen());
    expect(h.seen.CookMode.visible).toBe(true);
    expect(h.seen.CookMode.chat.open).toBe(true);
    // Not a second window over cook mode's.
    expect(h.seen.RecipeChatSheet.open).toBe(false);
    const panel = h.seen.CookMode.chat.render({ current: 2, total: 2 });
    expect(panel.props).toMatchObject({ open: true, recipe: hub, step: { current: 2, total: 2 } });

    await doing(() => h.seen.CookMode.chat.onClose());
    expect(h.seen.CookMode.chat.open).toBe(false);
    expect(h.seen.CookMode.visible).toBe(true);
  });

  it('sends a guest to sign up, with the way back, and opens nothing', async () => {
    h.user = null;
    h.chatEnabled = true;
    await openPage();
    expect(h.seen.RecipeChatSheet).toBeUndefined();

    await doing(() => h.buttons[ASK]());
    expect(h.rememberChatIntent).toHaveBeenCalledWith(hub);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth',
      params: { mode: 'signup', reason: 'recipe_chat', returnTo: '/hub/card-1' },
    });
    expect(h.seen.RecipeChatSheet).toBeUndefined();
  });

  it('opens by itself for someone who came back from signing up to ask', async () => {
    h.chatEnabled = true;
    h.takeChatIntent.mockReturnValueOnce(true);
    await openPage();
    expect(h.takeChatIntent).toHaveBeenCalledWith(hub);
    expect(h.seen.RecipeChatSheet.open).toBe(true);
  });
});

describe('RecipeView: the ingredients in cook mode (PIN-260)', () => {
  it('hands cook mode the rows and the servings on the page, without Swap', async () => {
    await render(<RecipeView recipe={english} recipeId="r1" />);
    await act(async () => {});
    await doing(() => h.seen.Stepper.onChange(6));
    const shown = h.seen.RecipeIngredientList.rows;
    await doing(() => h.buttons['recipe.cook_mode.open']());
    const { makes, list } = h.seen.CookMode.ingredients;
    expect(makes).toBe('cookbook.servings'); // The key: this file loads no language.
    const given = list.props.children[0].props;
    expect(given.rows).toEqual(shown);
    expect(given.large).toBe(true);
    expect(given.onSwap).toBeUndefined();
  });
});
