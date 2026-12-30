"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  allergyInstruction,
  avoidListIsEmpty,
  findAvoidMatches,
  hasAllergies,
  makeWithoutInstruction,
  type AvoidList,
  type AvoidMatches,
} from "@shared/lib/avoidList";
import { recipeAppliancesOf } from "@shared/lib/appliances";
import { cookCountAfter } from "@shared/lib/cooks";
import { asPosted } from "@shared/lib/hubFit";
import { scaleIngredients } from "@shared/lib/ingredientAmounts";
import { kitchenInstruction } from "@shared/lib/kitchenProfile";
import { tweakToAsk, type NoteTweak } from "@shared/lib/noteTweaks";
import { noteAnswerKey, noteRemixInstruction, noteToOffer, noteUpdateSummary, type NoteUpdate } from "@shared/lib/noteUpdate";
import { isRecipeLanguageCode, type RecipeLanguageCode } from "@shared/lib/recipeLanguages";
import { watchForLateNotes } from "@shared/lib/recipeNotes";
import { isOwnVersion } from "@shared/lib/ownVersion";
import type { PetKey } from "@shared/lib/petFoods";
import { isPetTreat } from "@shared/lib/petTreats";
import { recipeHasSource } from "@shared/lib/recipeOrigin";
import { resolveRecipeSourceLanguage } from "@shared/lib/recipeSourceLanguage";
import { applianceWorkaroundInstruction, checkKitchen } from "@shared/lib/ownedAppliances";
import type { RecipeCookedFrom } from "@shared/lib/productEvents";
import { normalizeRecipeTags } from "@shared/lib/recipeTags";
import type { RecipeVariantKey } from "@shared/lib/recipeVariants";
import { startingServings } from "@shared/lib/startingServings";
import { pantryItemsUsedBy } from "@shared/lib/pantry";
import { fetchPantryItems } from "@shared/lib/supabase/pantry";
import { isFirstCookEver, setRecipeCooked } from "@shared/lib/supabase/recipes";
import type { PantryItem } from "@shared/types/pantry";
import type { SubstitutionAlternative } from "@shared/lib/supabase/suggestSubstitution";
import type { TransformedRecipePayload } from "@shared/lib/supabase/transformRecipe";
import { showToast } from "@shared/lib/toast";
import { joinErrorSentences } from "@shared/lib/translateAppError";
import type { Instruction, Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { OutOfCreditsDialog } from "@/components/credits/OutOfCreditsDialog";
import { useLanguage } from "@/components/LanguageProvider";
import { AddToCollectionDialog } from "@/components/library/AddToCollectionDialog";
import { AddToPlanDialog } from "@/components/plan/AddToPlanDialog";
import { AddToShoppingListDialog } from "@/components/list/AddToShoppingListDialog";
import { UsedUpDialog } from "@/components/pantry/UsedUpDialog";
import { CookedNoteDialog } from "@/components/recipe/actions/CookedNoteDialog";
import { FirstCookDialog } from "@/components/recipe/actions/FirstCookDialog";
import { EditTagsDialog } from "@/components/recipe/actions/EditTagsDialog";
import { NoteUpdateDialog } from "@/components/recipe/actions/NoteUpdateDialog";
import { RecipeActionsContext, type Adaptation, type RecipeActions, type RecipeDialog } from "@/components/recipe/actions/RecipeActionsContext";
import { RemixSheet } from "@/components/recipe/actions/RemixSheet";
import { CookPhotoOffer } from "@/components/recipe/YourPhoto";
import { PetOfferDialog } from "@/components/recipe/actions/PetOfferDialog";
import { RepairDialog } from "@/components/recipe/actions/RepairDialog";
import { ShareDishDialog } from "@/components/recipe/actions/ShareDishDialog";
import { ShareVersionDialog } from "@/components/recipe/actions/ShareVersionDialog";
import { SwapDialog } from "@/components/recipe/actions/SwapDialog";
import { TranslateDialog } from "@/components/recipe/actions/TranslateDialog";
import { TweakDialog } from "@/components/recipe/actions/TweakDialog";
import { useRemixDoneNotice } from "@/components/recipe/remix/useRemixDoneNotice";
import { TranslatingWait } from "@/components/recipe/TranslatingWait";
import { wasLeftUntranslated } from "@/lib/snap/leftUntranslated";
import { captureRecipeCooked, captureRecipeShareStarted } from "@/lib/analytics";
import { useRecipeRecalc } from "@/lib/editor/useRecipeRecalc";
import { useHoldHubFit, useHubFitted } from "@/lib/hub/useHubFit";
import { cachedRecipes, patchLibrary } from "@/lib/library/libraryCache";
import { recipeChanges } from "@/lib/library/recipeChanges";
import { useCollections } from "@/lib/library/useCollections";
import {
  keptOriginalOf,
  kitchenFixChange,
  promotedLanguage,
  remixChange,
  revertChange,
  shownOriginal,
  swapChange,
  type ContentChange,
  type OriginalContent,
} from "@/lib/recipe/actions/contentEdits";
import { remixKey, type RemixRequest } from "@/lib/recipe/actions/remix";
import { saveRecipeContent } from "@/lib/recipe/actions/saveContent";
import { createSaveQueue } from "@/lib/recipe/actions/saveQueue";
import { shareRecipeLink, type ShareOutcome } from "@/lib/recipe/actions/share";
import type { SwapTarget } from "@/lib/recipe/actions/swap";
import { useCookPhoto } from "@/lib/recipe/actions/useCookPhoto";
import { translateFailure, translateRecipeTo, type TranslateOutcome } from "@/lib/recipe/actions/translate";
import { declinedNotes, declinedTweaks, declineNote } from "@/lib/recipe/declinedTweaks";
import { answeredPetOffers, petToOffer } from "@/lib/recipe/petOffer";
import { needsTranslation } from "@/lib/recipe/recipeDisplay";
import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { useMeasurementSystem } from "@/lib/recipe/useMeasurementSystem";
import type { ReadyRecipe } from "@/lib/recipe/useRecipe";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";
import { pickServings, useServings } from "@/lib/recipe/useServings";
import { changeKitchen } from "@/lib/settings/kitchenMemory";
import { useOwnedAppliances } from "@/lib/settings/ownedAppliances";

/**
 * This visit's adaptation. `original` carries the language it is in, so Revert saves it with the text (PIN-188).
 * `mine`: made with "Make it mine".
 */
type Session = { original: OriginalContent; remix: { variant: RecipeVariantKey; summary: string } | null; mine?: boolean };

/**
 * Everything a saved recipe's page can do to it beyond reading (PIN-135): swap, remix, "Make it without these", "Make
 * it mine", translate, repair, share, "I cooked this", tags, collections and the shopping list. Wraps the page's RecipeView;
 * the header, the ingredients, the notices and the action bar read it through `useRecipeActions`.
 *
 * A change to the recipe's text is saved before the page shows it, so one that fails leaves the recipe as it was and
 * says why. "I cooked this", tags and collections show at once and are put back if saving fails (PIN-199).
 */
export function RecipeActionsProvider({ state, children }: { state: ReadyRecipe; children: ReactNode }) {
  const { t } = useTranslation();
  const { language: appLanguage } = useLanguage();
  const { display, replaceRecipe, setView } = state;
  const { recipe } = display;
  const { system } = useMeasurementSystem();
  const { units } = useUnitSystem();
  const { profile, known } = useKitchenProfile();
  const userId = useAuth().user?.id;
  const { servings: servingsShown } = useServings(recipe.id, recipe.servings, startingServings(recipe, profile?.defaultServings));
  const { kitchen } = useOwnedAppliances();
  const { collections, createCollection, setMembershipsForRecipe } = useCollections();

  const [dialog, setDialog] = useState<RecipeDialog | null>(null);
  const [creditsNeeded, setCreditsNeeded] = useState<number | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState({ share: false, revert: false, translate: false });
  const [queue] = useState(createSaveQueue);
  const [usedUp, setUsedUp] = useState<PantryItem[] | null>(null);
  /**
   * What the note just saved would change in this recipe (PIN-237). Asked once the note's dialog has closed, and before
   * the habit below: it is about the dish they just cooked.
   */
  const [noteOffer, setNoteOffer] = useState<{ note: string; update: NoteUpdate } | null>(null);
  /** A habit two notes share ("less garlic"), to ask about after that. */
  const [tweak, setTweak] = useState<NoteTweak | null>(null);
  /** The pet of the remix just saved, to offer its warning for once the sheet has closed (PIN-241). */
  const [petOffer, setPetOffer] = useState<PetKey | null>(null);
  /** The recipe as this page opened it, to know when a change was undone. */
  const [opened, setOpened] = useState(recipe);
  if (opened.id !== recipe.id) setOpened(recipe);
  const usedUpAfterNote = useRef<PantryItem[] | null>(null);
  const autoTranslated = useRef<string | null>(null);
  /** The recipe and app language this page has already shown something for, so only opening it waits for a translation. */
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Whether the note or the first-cook celebration is still open (or about to be): the pantry may answer after it closes, and then asks straight away.
  const noteOpen = useRef(false);

  const cookPhoto = useCookPhoto(recipe, queue, (change) => replaceRecipe((current) => ({ ...current, ...change })));
  // The photo the recipe had when it was last marked cooked: another one since is the photo of this cook.
  const [photoBefore, setPhotoBefore] = useState<string | null>(null);

  const updatingFields = useRecipeRecalc(recipe, (next) => replaceRecipe(next));

  // A treat for a pet (PIN-243) isn't checked against what the cook eats, or changed to suit them.
  const treat = isPetTreat(recipe);
  const avoid = useMemo(
    () => (profile && !treat ? findAvoidMatches(display.ingredients.map((i) => i.name), profile) : null),
    [display.ingredients, profile, treat],
  );
  // "My appliances" (PIN-155): a required appliance the reader doesn't have is worth fixing too.
  const missingAppliances = useMemo(() => checkKitchen(recipeAppliancesOf(recipe), kitchen).missing, [recipe, kitchen]);
  const canFix = !treat && Boolean((avoid && (avoid.allergies.length > 0 || avoid.dislikes.length > 0)) || missingAppliances.length > 0);
  const kitchenSetUp = useMemo(
    () => ({ avoid: Boolean(profile && !avoidListIsEmpty(profile)), appliances: kitchen !== null }),
    [profile, kitchen],
  );

  const close = () => setDialog(null);

  // Saved from the Hub with "Make every recipe mine" on (PIN-233): it may be adapted while this page is open. Not under
  // an open dialog or question, which works on the text it opened with.
  useHoldHubFit(recipe.id, dialog !== null || noteOffer !== null || cookPhoto.photo.sharing);
  const { fits, fitting, fitted } = useHubFitted(recipe.id, true, (watched) => {
    // Its new text is on the page already (hubFitApp.ts); a translation of the old one goes.
    autoTranslated.current = null;
    replaceRecipe((current) => current, { textChanged: true });
    if (watched) showToast(t("madeYours.madeToast"));
  });

  // A remix keeps working when the cook closes its sheet (PIN-204); say when it is done.
  useRemixDoneNotice(remixKey(display), dialog?.kind === "remix" || dialog?.kind === "fix" || dialog?.kind === "mine" || dialog?.kind === "fromNote", setCreditsNeeded, () =>
    setDialog({ kind: "remix" }),
  );

  /** Saves a change to the text and puts the saved row on the page. Throws, leaving the page as it was. */
  const saveChange = (change: ContentChange) => {
    // Theirs is the one to keep, over anything Pinch was still adapting.
    const stopped = fits?.stop(recipe.id);
    return queue.run(async () => {
      const underneath = (await stopped) === true;
      const ours = underneath ? { ...change, update: { ...asPosted(recipe), ...change.update } } : change;
      const { saved, textChanged } = await saveRecipeContent(recipe, ours, opened);
      replaceRecipe(saved, { textChanged });
      // The Library's card shows "Your version" (or no longer does) without waiting for its next read.
      patchLibrary(recipe.id, { own_version: saved.own_version === true, kitchen_adapted_summary: saved.kitchen_adapted_summary }).saved();
      return saved;
    });
  };

  async function applySwap(target: SwapTarget, alternative: SubstitutionAlternative, instructions: Instruction[]) {
    await saveChange(swapChange(display, target.index, alternative, target.servingsShown, instructions));
    showToast(t("web.recipeActions.swapped", { from: target.ingredient.name, to: alternative.name }));
  }

  /**
   * A new version made for other servings is shown at those; back at the old count, the page opens where it always does.
   * Otherwise the cook's own count would stay on screen over a recipe they just asked to be "for 6".
   */
  function showServings(next: number, kept: boolean) {
    if (next === recipe.servings) return;
    const start = startingServings({ ...recipe, servings: next }, profile?.defaultServings);
    pickServings(recipe.id, kept ? next : start, next, start);
  }

  /** "Do this every time", on the toast after "Make it mine": new recipes arrive already adapted. */
  function alwaysAdapt() {
    if (!userId) return;
    changeKitchen(userId, (current) => ({ ...current, autoApplyOnExtract: true })).then(
      () => showToast(t("madeYours.alwaysOn")),
      () => showToast(t("madeYours.alwaysFailed"), "error"),
    );
  }

  const beforeThisVisit = () => (!promotedLanguage(display) && keptOriginalOf(recipe)) || shownOriginal(display);

  /** Saves what a note asked for. The recipe as it came is kept, with the note, so it can go back and the note is done. */
  async function applyNote(result: TransformedRecipePayload, note: string) {
    const original = session?.original ?? beforeThisVisit();
    await saveChange(kitchenFixChange(display, result, original, note));
    setSession({ original: { ...original, from_note: note }, remix: null });
    showToast(t("madeYours.noteDone"));
  }

  async function updateFromNote() {
    if (noteOffer?.update.kind !== "amounts") return;
    const { changes, ingredients, instructions } = noteOffer.update;
    const reading = { system, units, language: display.unitLanguage, ownServings: recipe.servings };
    await applyNote(
      {
        servings: recipe.servings,
        ingredients,
        instructions,
        calories: recipe.calories,
        nutrition: recipe.nutrition,
        summary: noteUpdateSummary(changes, reading, recipe.kitchen_adapted_summary, t),
      },
      noteOffer.note,
    );
  }

  async function applyRemix(result: TransformedRecipePayload, variant: RecipeVariantKey, kind: RemixRequest["kind"], note?: string) {
    if (kind === "note" && note) {
      await applyNote(result, note);
      showServings(result.servings, true);
      return;
    }
    const before: Session = session ?? { original: beforeThisVisit(), remix: null };
    if (kind === "remix") {
      await saveChange(remixChange(display, result));
      setSession({ original: before.original, remix: { variant, summary: result.summary } });
      if (userId && profile && known) setPetOffer(petToOffer(variant, profile, answeredPetOffers(userId)));
    } else {
      await saveChange(kitchenFixChange(display, result, session?.original));
      setSession({ original: before.original, remix: null, mine: kind === "mine" });
    }
    showServings(result.servings, true);
    if (kind !== "mine") showToast(t("web.recipeActions.updated"));
    else if (profile?.autoApplyOnExtract || !known) showToast(t("madeYours.madeToast"));
    else showToast(t("madeYours.madeToast"), "success", { action: { label: t("madeYours.always"), onPress: alwaysAdapt } });
  }

  function revert() {
    const original = session?.original ?? recipe.kitchen_original;
    if (!original || busy.revert) return;
    setBusy((b) => ({ ...b, revert: true }));
    saveChange(revertChange(original, resolveRecipeSourceLanguage(recipe)))
      .then(() => {
        setSession(null);
        showServings(original.servings, false);
        showToast(t("web.recipeActions.reverted"));
      })
      .catch(() => showToast(t("web.recipeActions.saveFailed"), "error"))
      .finally(() => setBusy((b) => ({ ...b, revert: false })));
  }

  function sayShared(outcome: ShareOutcome) {
    if (outcome === "copied") showToast(t("recipe.linkCopied"));
    else if (outcome === "failed") showToast(joinErrorSentences(t("recipe.shareFailedTitle"), t("common.tryAgain")), "error");
  }

  function shareNow() {
    if (busy.share) return;
    setBusy((b) => ({ ...b, share: true }));
    shareRecipeLink(recipe, display.title)
      .then(sayShared)
      .finally(() => setBusy((b) => ({ ...b, share: false })));
  }

  /** One click, as ever. Only the cook's own version first asks what the link may say about it (PIN-238). */
  function share() {
    captureRecipeShareStarted("link");
    if (isOwnVersion(recipe)) setDialog({ kind: "share" });
    else shareNow();
  }

  /** After the celebration or the note: what the pantry found meanwhile, if anything. */
  function closeAfterCook() {
    noteOpen.current = false;
    close();
    if (usedUpAfterNote.current) {
      setUsedUp(usedUpAfterNote.current);
      usedUpAfterNote.current = null;
    }
  }

  /**
   * Shows at once; put back with a message if saving fails. The first time a recipe is cooked it asks for a note (as
   * on mobile), and the first time anything is cooked it celebrates instead (PIN-193). Later cooks just say the count.
   * Each of them offers to add a photo of the dish.
   */
  function markCooked(from: RecipeCookedFrom = "recipe") {
    const before = { last_cooked_at: recipe.last_cooked_at, cook_count: recipe.cook_count, cook_note: recipe.cook_note };
    const at = new Date().toISOString();
    // Cooking is what makes people save (and come back for) more recipes, so it is the number to watch.
    captureRecipeCooked({ from, again: Boolean(before.last_cooked_at) });
    const count = cookCountAfter(recipe, at);
    const shown = patchLibrary(recipe.id, { last_cooked_at: at, cook_count: count });
    setPhotoBefore(recipe.cook_photo_url ?? null);
    const firstTime = !before.last_cooked_at;
    let failed = false;
    if (firstTime) {
      noteOpen.current = true;
      void isFirstCookEver(recipe.id).then((first) => {
        setDialog(first && !failed ? { kind: "firstCook" } : { kind: "note", afterCook: true });
      });
    } else {
      showToast(t("recipe.cookedTimes", { count }), "success", { action: { label: t("recipeEditor.photo.add"), onPress: cookPhoto.photo.pick } });
    }
    // Then: did it use anything up? (PIN-181) After the note, when there is one. A pantry that can't be read just
    // means no question.
    fetchPantryItems()
      .then((items) => {
        const used = pantryItemsUsedBy(display, items);
        if (used.length === 0) return;
        if (noteOpen.current) usedUpAfterNote.current = used;
        else setUsedUp(used);
      })
      .catch(() => undefined);
    queue.run(() => setRecipeCooked(recipe.id, { last_cooked_at: at, cook_note: before.cook_note ?? null })).then(shown.saved, () => {
      shown.saved();
      patchLibrary(recipe.id, before).saved();
      failed = true;
      // Nothing to celebrate yet. The note instead: saving it tries the cook again.
      setDialog((current) => (current?.kind === "firstCook" ? { kind: "note", afterCook: true } : current));
      showToast(t("recipe.cookedSaveFailed"), "error");
    });
  }

  async function saveNote(note: string) {
    const at = recipe.last_cooked_at ?? new Date().toISOString();
    const saved = await queue.run(() => setRecipeCooked(recipe.id, { last_cooked_at: at, cook_note: note }));
    replaceRecipe((current) => ({
      ...current,
      last_cooked_at: saved.last_cooked_at ?? at,
      cook_count: saved.cook_count ?? current.cook_count,
      cook_note: saved.cook_note ?? undefined,
    }));
    // "Less salt" about the dog's biscuits is no change to make here, and no habit of the cook's.
    if (treat) return;
    if (userId) {
      const offer = noteToOffer({
        recipeId: recipe.id,
        note,
        shown: display,
        original: recipe.kitchen_original,
        language: display.unitLanguage,
        declined: declinedNotes(userId),
        canRemix: true,
      });
      setNoteOffer(offer && { note, update: offer });
    }
    // The same wish on another recipe's note is a habit: ask once whether to always do it.
    if (userId && profile && known) {
      const noted = { id: recipe.id, cook_note: note, ingredients: display.ingredients };
      setTweak(tweakToAsk(noted, cachedRecipes(userId), profile, declinedTweaks(userId)));
    }
  }

  function saveTags(tags: string[]) {
    recipeChanges.tag(recipe, normalizeRecipeTags(tags), queue.run).catch(() => showToast(t("tags.saveFailed"), "error"));
  }

  function dismissNotes() {
    recipeChanges.dismissNotes(recipe).catch(() => showToast(t("recipe.saveFailedTitle"), "error"));
  }

  // A recipe opened right after its import: the check may finish a moment later (PIN-231).
  const recipeLatest = useRef(recipe);
  useEffect(() => {
    recipeLatest.current = recipe;
  });
  useEffect(
    () => watchForLateNotes(recipeLatest.current, (check_notes) => replaceRecipe((current) => (current.check_notes ? current : { ...current, check_notes }))),
    [recipe.id, replaceRecipe],
  );

  async function translate(language: RecipeLanguageCode): Promise<TranslateOutcome> {
    const outcome = await translateRecipeTo(recipe, language);
    if (outcome.status === "source") setView({ kind: "source" });
    else if (outcome.status === "ok") setView({ kind: "language", language, translation: outcome.content });
    return outcome;
  }

  const showOriginalLanguage = () => setView({ kind: "source" });

  const translateOffer: RecipeLanguageCode | null =
    !display.translated && isRecipeLanguageCode(appLanguage) && needsTranslation(recipe, appLanguage) && state.view.kind !== "source"
      ? appLanguage
      : null;

  const openedAs = `${recipe.id}:${appLanguage}`;
  // A Snap that couldn't translate it during its own wait opened it as it is, and said so (PIN-252): no second wait.
  const triedInSnap = translateOffer !== null && wasLeftUntranslated(recipe.id, translateOffer);
  if ((!translateOffer || triedInSnap) && shownFor !== openedAs) setShownFor(openedAs);
  // Just opened, in another language: the page waits for the translation instead of changing under the reader. Text
  // that needs translating again later (made theirs, say) keeps the recipe on screen, with a notice.
  const waitingForTranslation = translateOffer !== null && shownFor !== openedAs;

  function translateToAppLanguage() {
    if (!translateOffer || busy.translate) return;
    setBusy((b) => ({ ...b, translate: true }));
    translate(translateOffer)
      .then((outcome) => {
        if (outcome.status === "failed") showToast(translateFailure(outcome, t, appLanguage), "error");
      })
      .catch(() => showToast(t("web.recipeActions.translateFailed"), "error"))
      .finally(() => {
        setBusy((b) => ({ ...b, translate: false }));
        setShownFor(openedAs);
      });
  }

  // Opening a recipe written in another language shows it in the app's, as on mobile: a saved translation, else
  // one made now (free, within a daily limit) and saved for next time. Tried once per recipe and language; if it
  // fails, the notice keeps its Translate button to try again.
  const translateToAppLanguageLatest = useRef(translateToAppLanguage);
  useEffect(() => {
    translateToAppLanguageLatest.current = translateToAppLanguage;
  });
  useEffect(() => {
    // One at a time: a language picked while another translation is on its way starts when that one is done.
    if (!translateOffer || busy.translate) return;
    const key = `${recipe.id}:${translateOffer}`;
    if (autoTranslated.current === key) return;
    autoTranslated.current = key;
    // The notice keeps its Translate button for the cook to try again.
    if (triedInSnap) return;
    translateToAppLanguageLatest.current();
  }, [recipe.id, translateOffer, busy.translate, triedInSnap]);

  const keptSummary = recipe.kitchen_adapted_summary?.trim() || null;
  const adaptation: Adaptation | null = session?.remix
    ? { kind: "remix", ...session.remix }
    : keptSummary || recipe.kitchen_original
      ? { kind: "kitchen", summary: keptSummary }
      : null;

  const value: RecipeActions = {
    display,
    updatingFields,
    collections,
    adaptation,
    fitting,
    madeMine: session?.mine === true || fitted,
    canRevert: Boolean(session?.original ?? recipe.kitchen_original),
    canRepair: recipe.extraction_status === "partial" && recipeHasSource(recipe),
    canFix,
    kitchenSetUp,
    translateOffer,
    busy: { ...busy, repair: dialog?.kind === "repair" },
    open: setDialog,
    share,
    markCooked,
    cookPhoto: cookPhoto.photo,
    revert,
    dismissNotes,
    showOriginalLanguage,
    translateToAppLanguage,
  };

  const kind = dialog?.kind ?? null;
  // After a note, one question at a time: this recipe, then the habit, then what the pantry used up. After a remix for a
  // pet, its warning; that waits for any of the others too.
  const askingNote = noteOffer !== null || kind === "fromNote";
  const asking = askingNote || tweak !== null || cookPhoto.photo.sharing;
  const photoOffer = <CookPhotoOffer photo={cookPhoto.photo} done={cookPhoto.photo.url !== photoBefore} />;
  return (
    <RecipeActionsContext.Provider value={value}>
      {waitingForTranslation ? <TranslatingWait from={resolveRecipeSourceLanguage(recipe)} to={appLanguage} immersive /> : children}
      <input {...cookPhoto.input} />

      <SwapDialog
        target={dialog?.kind === "swap" ? dialog.target : null}
        display={display}
        system={system}
        onClose={close}
        onApply={applySwap}
      />
      <RemixSheet
        open={kind === "remix" || kind === "fix" || kind === "mine" || kind === "fromNote"}
        presetKind={kind === "mine" ? "mine" : kind === "fromNote" ? "note" : "fix"}
        presetNote={dialog?.kind === "fromNote" ? dialog.note : undefined}
        preset={
          dialog?.kind === "fromNote"
            ? dialog.instruction
            : kind === "fix"
            ? makeWithoutInstruction(profile ?? EMPTY_AVOID, avoid ?? EMPTY_MATCHES, applianceWorkaroundInstruction(missingAppliances, kitchen))
            : kind === "mine" && profile
              ? kitchenInstruction(profile)
              : null
        }
        allergies={profile ? allergyInstruction(profile) : null}
        notice={profile && hasAllergies(profile) ? t("avoid.checkLabels") : undefined}
        display={display}
        system={system}
        onClose={close}
        onApply={applyRemix}
        onOutOfCredits={(needed) => setCreditsNeeded(needed ?? 0)}
      />
      <TranslateDialog open={kind === "translate"} display={display} onClose={close} onTranslate={translate} onShowOriginal={showOriginalLanguage} />
      <EditTagsDialog open={kind === "tags"} tags={recipe.tags ?? []} onClose={close} onSave={saveTags} />
      <FirstCookDialog open={kind === "firstCook"} onClose={closeAfterCook} onAddNote={() => setDialog({ kind: "note" })} photoOffer={photoOffer} />
      <CookedNoteDialog
        open={kind === "note"}
        initialNote={recipe.cook_note ?? ""}
        photoOffer={dialog?.kind === "note" && dialog.afterCook ? photoOffer : null}
        onClose={closeAfterCook}
        onSave={saveNote}
      />
      <NoteUpdateDialog
        update={noteOffer?.update ?? null}
        open={noteOffer !== null && dialog === null}
        reading={{ system, units, language: display.unitLanguage, ownServings: recipe.servings, servings: servingsShown ?? recipe.servings }}
        onSave={updateFromNote}
        onSeeVersion={(update) => {
          if (noteOffer) setDialog({ kind: "fromNote", note: noteOffer.note, instruction: noteRemixInstruction(update, profile ? allergyInstruction(profile) : null) });
        }}
        onDecline={() => {
          if (userId && noteOffer) declineNote(userId, noteAnswerKey(recipe.id, noteOffer.note));
        }}
        onClose={() => setNoteOffer(null)}
      />
      {userId ? (
        <TweakDialog tweak={tweak} open={tweak !== null && dialog === null && !askingNote} userId={userId} onClose={() => setTweak(null)} />
      ) : null}
      <UsedUpDialog items={asking ? null : usedUp} onClose={() => setUsedUp(null)} />
      {userId ? (
        <PetOfferDialog
          pet={petOffer}
          open={petOffer !== null && dialog === null && !asking && usedUp === null && creditsNeeded === null}
          userId={userId}
          onClose={() => setPetOffer(null)}
        />
      ) : null}
      <RepairDialog
        open={kind === "repair"}
        recipe={recipe}
        onClose={close}
        onRepaired={(change) => saveChange(change).then(() => setSession(null))}
        onOutOfCredits={(needed) => {
          close();
          setCreditsNeeded(needed);
        }}
      />
      <AddToCollectionDialog
        recipe={kind === "collection" ? withDisplayTitle(recipe, display.title) : null}
        collections={collections}
        onClose={close}
        onCreate={createCollection}
        onSave={(recipeId, collectionIds) => {
          setMembershipsForRecipe(recipeId, collectionIds).catch(() => showToast(t("library.couldNotUpdateCollections"), "error"));
        }}
      />
      <AddToShoppingListDialog
        open={kind === "list"}
        onOpenChange={(open) => !open && close()}
        recipeId={recipe.id}
        recipeTitle={display.title}
        ingredients={dialog?.kind === "list" ? missingFor(display, dialog.servings, dialog.have) : []}
        system={system}
        unitLanguage={display.unitLanguage}
      />
      <ShareVersionDialog
        open={kind === "share"}
        recipeId={recipe.id}
        onClose={close}
        onShare={async (choice) => {
          const outcome = await shareRecipeLink(recipe, display.title, choice);
          if (outcome === "failed") return false;
          sayShared(outcome);
          // Put away without sending: the choices stay open.
          if (outcome !== "dismissed") close();
          return true;
        }}
        onNothingToShow={() => {
          close();
          shareNow();
        }}
      />
      {/* Over the note or the celebration when it is opened from there, so nothing typed is lost. */}
      {recipe.cook_photo_url ? (
        <ShareDishDialog open={cookPhoto.photo.sharing} onClose={cookPhoto.photo.stopSharing} recipeId={recipe.id} dish={display.title} photo={recipe.cook_photo_url} />
      ) : null}
      <AddToPlanDialog open={kind === "plan"} recipe={recipe} title={display.title} onClose={close} />
      <OutOfCreditsDialog
        open={creditsNeeded !== null}
        onOpenChange={(open) => !open && setCreditsNeeded(null)}
        needed={creditsNeeded || undefined}
      />
    </RecipeActionsContext.Provider>
  );
}

const EMPTY_AVOID: AvoidList = { allergies: [], otherAllergies: [], dislikes: [] };
const EMPTY_MATCHES: AvoidMatches = { allergies: [], dislikes: [], byIngredient: [] };

function withDisplayTitle(recipe: Recipe, title: string): Recipe {
  return { ...recipe, display_title: title };
}

/** The ingredients at the servings on screen, without the ones the cook ticked as already at home (unless that is all of them). */
function missingFor(display: { ingredients: Recipe["ingredients"]; recipe: Recipe }, servings: number, have: number[] = []) {
  const scaled = scaleIngredients(display.ingredients, display.recipe.servings, servings);
  const missing = scaled.filter((_, index) => !have.includes(index));
  return missing.length > 0 ? missing : scaled;
}
