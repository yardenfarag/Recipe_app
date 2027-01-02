"use client";

import { ShoppingCart } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { findAvoidMatches } from "@shared/lib/avoidList";
import { displayStepText } from "@shared/lib/displayStepText";
import { petsNothingFoundFor, petWarning } from "@shared/lib/pets";
import { isChatLanguage, type RecipeRef } from "@shared/lib/recipeChat/types";
import { isPetTreat } from "@shared/lib/petTreats";
import { piecesLine } from "@shared/lib/pieces";
import { SNAP_REVEAL } from "@shared/lib/snapReveal";
import { startingServings } from "@shared/lib/startingServings";
import { showToast } from "@shared/lib/toast";

import { useAuth } from "@/components/AuthProvider";
import { AskChatButton } from "@/components/chat/AskChatButton";
import { RecipeChatPanel } from "@/components/chat/RecipeChatPanel";
import { CookIngredients } from "@/components/cook/CookIngredients";
import { CookAlongPlayer } from "@/components/cook/CookAlongPlayer";
import { StartCookingButton } from "@/components/cook/CookBar";
import { CookMode } from "@/components/cook/CookMode";
import { useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { IngredientsPanel } from "@/components/recipe/IngredientsPanel";
import { RecipeActionsSlot } from "@/components/recipe/RecipeActionsSlot";
import { MadeYours } from "@/components/recipe/MadeYours";
import { RecipeAppliancesSection } from "@/components/recipe/RecipeAppliancesSection";
import { RecipeHeader } from "@/components/recipe/RecipeHeader";
import { RecipeNotices, type LanguageToggle } from "@/components/recipe/RecipeNotices";
import { INGREDIENTS_HEAD, RevealHeadGroup, useRevealAttributes } from "@/components/recipe/SnapReveal";
import { StepsPanel } from "@/components/recipe/StepsPanel";
import type { RecipeDisplay } from "@/components/recipe/types";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Stepper } from "@/components/ui/Stepper";
import { useChatEnabled } from "@/lib/chat/useChatEnabled";
import { cn } from "@/lib/cn";
import { cookAlongVideoFor } from "@/lib/cook/cookAlongVideo";
import { useCookAlong } from "@/lib/cook/useCookAlong";
import { useCookTimers } from "@/lib/cook/useCookTimers";
import { useHoldHubFit } from "@/lib/hub/useHubFit";
import { signInPathFor } from "@/lib/nextPath";
import { servingsText } from "@/lib/recipe/servingsText";
import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { useMeasurementSystem } from "@/lib/recipe/useMeasurementSystem";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";
import { clampServings, MIN_SERVINGS, stepScale, useServings } from "@/lib/recipe/useServings";

const PLAYER_ID = "cook-along-player";

type Tab = "ingredients" | "steps";

/**
 * A whole recipe to read and cook from (PIN-162): the photo and the way to start cooking up top, the tools that
 * change the recipe in plain view ("Make it yours"), notices and what it needs, then the ingredients card beside
 * the steps. Used for a saved recipe, and for one that isn't saved yet (a Snap preview, a Hub recipe): build its
 * `display` with `buildRecipeDisplay` (web/lib/recipe/recipeDisplay.ts).
 *
 * On a phone (PIN-163) the ingredients and the steps are two tabs with the servings stepper beside them, and on
 * the saved recipe's own page (`immersive`) "Start cooking" and "add to my list" stay fixed at the bottom.
 *
 * Cook along: the source video plays in a panel stuck to the top of the screen on phones and tablets, and in a
 * column at the end side from `xl`, where the ingredients and steps stack to make room. Cook mode opens over the
 * page. Neither changes the recipe, so both work on recipes that aren't saved. Arriving with `?cook=1` or
 * `?video=1` (start cooking, cook along) opens it straight away, unless the recipe has something from the cook's
 * allergies, or couldn't be checked for them: then the page stays, with the warning at its top (PIN-265).
 *
 * Pinchat (PIN-245): with `chat`, "Ask Pinchat" is on the page and in cook mode, and opens one panel over either.
 * A guest who presses it signs in and comes back with `?chat=1`, which opens it.
 */
export function RecipeView({
  display,
  onToggleFavorite,
  back,
  actions,
  readOnly = false,
  onCooked,
  onDelete,
  immersive = false,
  justSaved = false,
  languageToggle,
  chat,
}: {
  display: RecipeDisplay;
  /** The heart; leave out for a recipe that isn't saved. */
  onToggleFavorite?: () => void;
  /** Where the back link goes. Defaults to the Library; null hides it. */
  back?: { href: string; label: string } | null;
  /** Buttons for this kind of recipe (Save, Add to library…), shown beside "Start cooking". */
  actions?: ReactNode;
  /** Hides the recipe actions (swap, remix, translate…): they only stick on a saved recipe, as on mobile. */
  readOnly?: boolean;
  /** "I cooked this" at the end of cook mode. Leave out where the recipe isn't saved. */
  onCooked?: () => void;
  /** "Delete" in the more menu. Only on a saved recipe's page. */
  onDelete?: () => void;
  /** The saved recipe's own page: on a phone the photo runs to the top of the screen and the Start bar is fixed. */
  immersive?: boolean;
  /** Saved a moment ago, from a Snap or a friend's link: what was adapted plays once under the title, and "Make it mine" is offered. */
  justSaved?: boolean;
  /** A read-only recipe shown in a saved translation (a Hub card): "Show original language" and back. */
  languageToggle?: LanguageToggle | null;
  /** Where the server finds this recipe, for Pinchat. Leave out for a recipe that isn't saved anywhere (a Snap preview). */
  chat?: RecipeRef;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const recipeActions = useRecipeActions();
  const reveal = useRevealAttributes();
  const tabsId = useId();
  const { profile, known, failed: kitchenFailed, retry: retryKitchen } = useKitchenProfile();
  // It opens at the cook's usual count. One they pick here is remembered per recipe; an unsaved recipe has its own id or
  // key, so this works for it too.
  const opensAt = startingServings(display.recipe, profile?.defaultServings);
  const { servings, setServings } = useServings(display.recipe.id, display.recipe.servings, opensAt);
  const { system, setSystem } = useMeasurementSystem();
  const { units } = useUnitSystem();
  // A treat for a pet isn't checked against what the cook eats (PIN-243).
  const treat = isPetTreat(display.recipe);
  const names = useMemo(() => display.ingredients.map((ingredient) => ingredient.name), [display.ingredients]);
  const avoid = useMemo(() => (profile && !treat ? findAvoidMatches(names, profile) : null), [names, profile, treat]);
  // Their allergies couldn't be read, so nothing was checked: say so where the warning would be (PIN-266).
  const unchecked = kitchenFailed && !treat && names.length > 0;
  const warned = unchecked || (avoid?.allergies.length ?? 0) > 0;
  /** It was checked for their allergies, couldn't be, or there is nobody to check it for. */
  const settled = treat || known || kitchenFailed || (!authLoading && !user);
  const pets = useMemo(() => petWarning(names, profile?.pets), [names, profile?.pets]);
  // Nothing bad for their pets was found. A treat for a pet has its own note.
  const petsClear = treat
    ? null
    : petsNothingFoundFor({ names, language: display.contentLanguage, partial: display.recipe.extraction_status === "partial" }, profile?.pets);
  const choices = { servings: servings ?? opensAt, onServingsChange: setServings, system, onSystemChange: setSystem };

  // What the cook ticked as already at home, for this visit. Shared by the card and the phone's "add to my list".
  const [have, setHave] = useState<ReadonlySet<number>>(() => new Set());
  const onHaveChange = useCallback((index: number, on: boolean) => {
    setHave((previous) => {
      const next = new Set(previous);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  }, []);
  const [tab, setTab] = useState<Tab>("ingredients");

  // Cook along.
  const { original_url, platform, source_video_url } = display.recipe;
  const video = useMemo(
    () => cookAlongVideoFor({ original_url, platform, source_video_url }),
    [original_url, platform, source_video_url],
  );
  const playable = video?.embedUrl ? video : null;
  const cookAlong = useCookAlong(display.instructions);
  const playerOpen = cookAlong.open && playable != null;
  const hasStepTimes = display.instructions.some((step) => step.timestamp_seconds != null);

  // Cook mode, with the steps as the page shows them: their amounts follow the servings on screen.
  const scale = stepScale(display.recipe.servings, choices.servings);
  const cookSteps = useMemo(
    () =>
      display.instructions.map((step) => ({
        step: step.step,
        text: displayStepText(step.text, display.ingredients, system, display.unitLanguage, units, scale),
      })),
    [display.instructions, display.ingredients, system, display.unitLanguage, units, scale],
  );
  const [cookModeOpen, setCookModeOpen] = useState(false);
  const [cookIndex, setCookIndex] = useState(0);
  // Pinchat: one panel, over the page or over cook mode. Asking does not move the cook off their step.
  const chatEnabled = useChatEnabled(chat != null);
  const [chatOpen, setChatOpen] = useState(false);
  const askChat =
    chat && chatEnabled
      ? () => {
          if (user) {
            setChatOpen(true);
            return;
          }
          // A guest signs in first and comes back here, where it opens.
          const query = new URLSearchParams(window.location.search);
          query.set("chat", "1");
          router.push(signInPathFor(`${pathname}?${query.toString()}`).replace("mode=signin", "mode=signup"));
        }
      : null;
  const chatShown = chatOpen && chat != null && chatEnabled && user != null;
  // Saved from the Hub and still being made theirs: the steps don't change under someone cooking, or asking about them.
  useHoldHubFit(display.recipe.id, cookModeOpen || chatShown);
  const cookModeOpenRef = useRef(cookModeOpen);
  useEffect(() => {
    cookModeOpenRef.current = cookModeOpen;
  }, [cookModeOpen]);
  const timers = useCookTimers({
    // Cook mode shows and reads out its own; with it closed, a toast says so (the chime plays either way).
    onDone: (timer) => {
      if (!cookModeOpenRef.current) showToast(t("web.cook.timerDone", { label: timer.label }), "info");
    },
  });
  /** What the address asked to open, until the recipe was checked for the cook's allergies (PIN-265). */
  const [pending, setPending] = useState<"cook" | "video" | null>(null);
  /** Opened by hand before that check was done. */
  const [early, setEarly] = useState(false);
  const openCookMode =
    cookSteps.length > 0
      ? () => {
          // Back where you left off, unless you had finished.
          if (cookIndex >= cookSteps.length) setCookIndex(0);
          setEarly(!settled);
          setPending(null);
          setCookModeOpen(true);
        }
      : null;

  // Sent here to start at once (the Library's "Start cooking" and "Cook along"): do it once, and tidy the address
  // so a reload or Back doesn't start it again.
  const started = useRef(false);
  const canCook = cookSteps.length > 0;
  const canPlay = playable != null;
  const { playAt, close: closePlayer } = cookAlong;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const cook = params.get("cook") === "1";
    const play = params.get("video") === "1";
    const ask = params.get("chat") === "1";
    if (!cook && !play && !ask) return;
    params.delete("cook");
    params.delete("video");
    params.delete("chat");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    // Opening what the address asked for is the point of this effect; it runs once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cook && canCook) setPending("cook");
    else if (play && canPlay) setPending("video");
    // Shown once the server has said this cook has Pinchat.
    if (ask) setChatOpen(true);
  }, [canCook, canPlay]);

  useEffect(() => {
    if (!pending || !settled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(null);
    if (warned) return;
    if (pending === "cook") setCookModeOpen(true);
    else playAt(0);
  }, [pending, settled, warned, playAt]);

  // Started by hand before their allergies had loaded, and it has one: back to the page, where the warning is.
  const hasAllergy = (avoid?.allergies.length ?? 0) > 0;
  useEffect(() => {
    if (!early || !known) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEarly(false);
    if (!hasAllergy) return;
    setCookModeOpen(false);
    closePlayer();
    window.scrollTo(0, 0);
  }, [early, known, hasAllergy, closePlayer]);

  function togglePlayer() {
    if (!playerOpen) setEarly(!settled);
    setPending(null);
    cookAlong.toggle();
  }

  const portrait = playable?.shape === "portrait";
  const canChange = !readOnly && recipeActions != null && recipeActions.display.recipe.id === display.recipe.id;
  const hasBoth = display.ingredients.length > 0 && display.instructions.length > 0;
  const ingredientsPanelId = `${tabsId}-ingredients`;
  const stepsPanelId = `${tabsId}-steps`;
  // The Snap reveal (PIN-192): the panels sit in `lg:contents` wrappers, which have no box to animate, so the
  // wrapper only carries the timing and the panel inside it moves.
  const revealChild = (at: readonly [number, number]) => {
    const attributes = reveal(at);
    return attributes["data-reveal"] == null ? {} : { "data-reveal-child": "", style: attributes.style };
  };

  return (
    // On the saved recipe's page a phone gets room at the end for a message over the Start bar, so it hides nothing for good.
    <article className={cn("flex flex-col gap-5 md:gap-6", immersive && "max-md:pb-12")}>
      <RecipeHeader
        display={display}
        servings={choices.servings}
        avoid={avoid}
        onCheckAgain={unchecked ? retryKitchen : undefined}
        onToggleFavorite={onToggleFavorite}
        back={back}
        cook={{ video, playerOpen, playerId: PLAYER_ID, onTogglePlayer: togglePlayer, onCookMode: openCookMode, hasStepTimes }}
        madeYours={<MadeYours display={display} choices={choices} profile={profile} known={known} opensAt={opensAt} justSaved={justSaved} />}
        extraActions={actions}
        onDelete={onDelete}
        immersive={immersive}
        onAskChat={askChat ?? undefined}
      />
      <RevealHeadGroup>
      {/* What the cook should know comes before the tools that change the recipe. Allergies are under the title. */}
      <RecipeNotices display={display} avoid={avoid} pets={pets} petsClear={petsClear} languageToggle={languageToggle} />
      {readOnly ? null : <RecipeActionsSlot display={display} servings={choices.servings} />}
      <RecipeAppliancesSection display={display} system={system} servings={choices.servings} />

      {/* Phones: one of the two at a time, with the servings beside the tabs. */}
      {hasBoth ? (
        <div className="flex items-center gap-2 md:hidden">
          <SegmentedControl<Tab>
            kind="tabs"
            label={t("web.recipe.tabs")}
            value={tab}
            onChange={setTab}
            fullWidth
            className="min-w-0 flex-1 rounded-[14px]"
            options={[
              { value: "ingredients", label: t("recipe.ingredients"), controls: ingredientsPanelId, trackId: "recipe.tab.ingredients" },
              { value: "steps", label: t("web.recipe.steps"), controls: stepsPanelId, trackId: "recipe.tab.steps" },
            ]}
          />
          <Stepper
            value={choices.servings}
            onChange={(next) => setServings(clampServings(next, display.recipe.servings))}
            min={MIN_SERVINGS}
            max={clampServings(Infinity, display.recipe.servings)}
            label={t("recipe.servings")}
            decreaseLabel={t("recipe.decreaseServings")}
            increaseLabel={t("recipe.increaseServings")}
            spokenValue={t("cookbook.servings", { count: choices.servings })}
            trackId="recipe.servings"
          />
        </div>
      ) : null}
      </RevealHeadGroup>

      <div
        className={cn(
          playerOpen && "xl:grid xl:items-start xl:gap-6",
          playerOpen && (portrait ? "xl:grid-cols-[minmax(0,1fr)_22rem]" : "xl:grid-cols-[minmax(0,1fr)_26rem] 2xl:grid-cols-[minmax(0,1fr)_30rem]"),
        )}
      >
        {playerOpen && playable ? (
          <CookAlongPlayer
            id={PLAYER_ID}
            video={playable}
            request={cookAlong.request}
            hasStepTimes={hasStepTimes}
            onClose={cookAlong.close}
            onTime={cookAlong.onTime}
            className="mb-5 xl:col-start-2 xl:row-start-1 xl:mb-0"
          />
        ) : null}
        <div className={cn("grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]", playerOpen && "xl:col-start-1 xl:row-start-1 xl:grid-cols-1")}>
          <div id={ingredientsPanelId} {...revealChild(INGREDIENTS_HEAD)} className={cn("min-w-0 lg:contents", hasBoth && tab !== "ingredients" && "max-md:hidden")}>
            <IngredientsPanel
              display={display}
              choices={choices}
              avoid={avoid}
              have={have}
              onHaveChange={onHaveChange}
              // With the video open the card would slide under the video panel (below xl) or over the steps (xl, one
              // column), so it scrolls with the page instead.
              sticky={!playerOpen}
              stepperOnPhone={!hasBoth}
            />
          </div>
          <div id={stepsPanelId} {...revealChild(SNAP_REVEAL.rest)} className={cn("min-w-0 lg:contents", hasBoth && tab !== "steps" && "max-md:hidden")}>
            <StepsPanel
              display={display}
              system={system}
              servings={choices.servings}
              timers={timers}
              video={playable ? { onPlayAt: cookAlong.playAt, activeStep: playerOpen ? cookAlong.activeStep : null } : null}
              onCookMode={openCookMode ?? undefined}
              cookModeOnPhone={!immersive}
            />
          </div>
        </div>
      </div>

      {openCookMode ? (
        <CookMode
          open={cookModeOpen}
          onOpenChange={setCookModeOpen}
          title={display.title}
          steps={cookSteps}
          ingredients={
            display.ingredients.length > 0
              ? {
                  list: <CookIngredients display={display} choices={choices} avoid={avoid} />,
                  makes: piecesLine(display.recipe, choices.servings, i18n.language, servingsText(t, choices.servings)) ?? servingsText(t, choices.servings),
                }
              : undefined
          }
          direction={display.direction}
          contentLanguage={display.contentLanguage}
          index={cookIndex}
          onIndexChange={setCookIndex}
          timers={timers}
          onCooked={onCooked}
          onAskChat={askChat ?? undefined}
          quiet={chatShown}
        />
      ) : null}

      {chat && chatEnabled && user ? (
        <RecipeChatPanel
          open={chatShown}
          onOpenChange={setChatOpen}
          recipe={chat}
          recipeTitle={display.title}
          view={isChatLanguage(display.contentLanguage) ? display.contentLanguage : null}
          servings={choices.servings !== display.recipe.servings ? choices.servings : null}
          step={cookModeOpen && cookIndex < cookSteps.length ? { current: cookIndex + 1, total: cookSteps.length } : null}
        />
      ) : null}

      {/* Phones, on the saved recipe's page: the two things a cook does next, always within reach of a thumb. The
          shell's bottom padding keeps the last ingredient and step clear of it. */}
      {immersive && (openCookMode || canChange || askChat) ? (
        <div data-fixed-bar="" className="fixed inset-x-0 bottom-0 z-30 flex gap-2.5 bg-linear-to-b from-bg/0 to-bg to-35% px-4 pt-5 pb-[max(env(safe-area-inset-bottom),1rem)] md:hidden">
          {openCookMode ? <StartCookingButton onCookMode={openCookMode} className="h-[54px] min-w-0 flex-1" /> : null}
          {askChat ? (
            // Named, not only an icon: a new thing nobody would guess from a mark.
            <AskChatButton short onClick={askChat} className="h-[54px] shrink-0 ps-3 pe-4 text-base" />
          ) : null}
          {canChange && recipeActions && display.ingredients.length > 0 ? (
            <IconButton
              variant="tile"
              label={t("web.recipe.addMissing")}
              aria-haspopup="dialog"
              trackId="recipe.add_to_shopping_list"
              onClick={() => recipeActions.open({ kind: "list", servings: choices.servings, have: [...have] })}
              className="h-[54px] w-[54px] rounded-2xl"
              icon={<ShoppingCart aria-hidden className="h-5 w-5 rtl:-scale-x-100" />}
            />
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
