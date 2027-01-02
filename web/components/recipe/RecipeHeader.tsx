"use client";

import { ArrowLeft, ChefHat, ChevronLeft, ExternalLink, Folder, Gauge, Heart, PawPrint, Plus, Share } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { aiLabelPlatform } from "@shared/lib/aiLabel";
import { COST_I18N_KEYS, COST_TIER_COUNT, costFilledCount } from "@shared/lib/formatCostEstimate";
import { formatRecipeDuration } from "@shared/lib/formatRecipeDuration";
import { petTreatLabel } from "@shared/lib/petTreats";
import { getCalorieDisplay } from "@shared/lib/recipeCalories";
import { getNutritionDisplay, recipeNutritionOf } from "@shared/lib/recipeNutrition";
import { recipeCover } from "@shared/lib/recipeCover";
import { recipeOriginChip } from "@shared/lib/recipeOrigin";
import { recipeSource } from "@shared/lib/recipeSource";
import { SNAP_REVEAL } from "@shared/lib/snapReveal";
import { shareAppInBrowser } from "@shared/lib/shareApp";
import { normalizeRecipeTags, translateRecipeTag } from "@shared/lib/recipeTags";
import { showToast } from "@shared/lib/toast";
import { joinErrorSentences } from "@shared/lib/translateAppError";
import type { RecipeCollection } from "@shared/types/collection";

import { CookAlongButton, StartCookingButton } from "@/components/cook/CookBar";
import { isUpdating, useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { RecipeMoreMenu } from "@/components/recipe/actions/RecipeMoreMenu";
import { AiLabelTag } from "@/components/recipe/AiLabelTag";
import { AllergyWarning } from "@/components/recipe/RecipeNotices";
import { CookHistory } from "@/components/recipe/CookHistory";
import { NutritionPanel } from "@/components/recipe/NutritionPanel";
import { useRevealAttributes, useRevealing } from "@/components/recipe/SnapReveal";
import type { AvoidMatches, RecipeDisplay } from "@/components/recipe/types";
import { YourPhoto } from "@/components/recipe/YourPhoto";
import { AskChatButton } from "@/components/chat/AskChatButton";
import { Button } from "@/components/ui/Button";
import { IconButton, iconButtonClasses, type IconButtonVariant } from "@/components/ui/IconButton";
import { AiImageMark } from "@/components/recipes/AiImageMark";
import { PagePhoto } from "@/components/recipes/GrowingPhoto";
import { Spinner } from "@/components/ui/Spinner";
import { PhotoTile, Tile, TileBadge } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import type { CookAlongVideo } from "@/lib/cook/cookAlongVideo";
import { useCollections } from "@/lib/library/useCollections";
import { useOpenedPhoto } from "@/lib/recipe/openedPhoto";

const factBox = "flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-element px-2.5 py-2.5 md:rounded-2xl md:px-3.5 md:py-3";
const factValue = "font-display text-[17px] leading-tight font-bold text-balance text-text md:text-[22px]";
// On the smallest phones 11 px: at 12, words like "Porciones" and "Недорого" break in the middle.
const factLabel = "text-xs leading-snug font-semibold text-muted max-[359px]:text-[11px]";

/**
 * A tag or a collection for a finger: the pill stays 24 high, and the pseudo-element makes its tap area 44. The rows are
 * as far apart as two of those areas need (`touchPillRows`), so a tap never lands on the row above or below.
 */
const touchPill =
  "relative pointer-coarse:min-w-11 pointer-coarse:justify-center pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2.5";
const touchPillRows = "pointer-coarse:gap-y-5";

/**
 * One fact as a small tile: the value big, what it is small under it. `spoken` is what a screen reader hears
 * instead of the two pieces ("~200 cal/serving").
 */
function Fact({ value, label, spoken }: { value: ReactNode; label: string; spoken?: string }) {
  return (
    <li className={factBox}>
      {spoken ? <span className="sr-only">{spoken}</span> : null}
      <span aria-hidden={spoken ? true : undefined} className={factValue}>
        {value}
      </span>
      <span aria-hidden={spoken ? true : undefined} className={factLabel}>
        {label}
      </span>
    </li>
  );
}

/** A fact Pinch is recalculating after a hand edit (ADR 018): "Updating…", read out with the field's name. */
function UpdatingFact({ field, label }: { field: string; label: string }) {
  const { t } = useTranslation();
  return (
    <li className={cn(factBox, "bg-transparent outline-1 -outline-offset-1 outline-border outline-dashed")}>
      <span data-testid="updating-fact" className="text-sm leading-tight font-semibold text-muted motion-safe:animate-pulse md:text-base">
        <span className="sr-only">{field}: </span>
        {t("recipeEditor.updating")}
      </span>
      <span aria-hidden className={factLabel}>
        {label}
      </span>
    </li>
  );
}

/** ●●○ for the cost tier. Drawn, so it never flips in right-to-left text. */
function CostMeter({ filled }: { filled: number }) {
  return (
    <span aria-hidden className="flex h-[21px] items-center gap-1 md:h-[27px]" dir="ltr">
      {Array.from({ length: COST_TIER_COUNT }, (_, index) => (
        <span key={index} className={cn("h-2.5 w-2.5 rounded-full md:h-3 md:w-3", index < filled ? "bg-primary" : "bg-selected")} />
      ))}
    </span>
  );
}

/** What the header needs to offer cooking: the video (if any) and how to open cook mode. */
export type HeaderCook = {
  video: CookAlongVideo | null;
  playerOpen: boolean;
  playerId: string;
  onTogglePlayer: () => void;
  /** Null when there are no steps to cook from. */
  onCookMode: (() => void) | null;
  /** Whether the steps carry times in the video, so cook along can jump between them. */
  hasStepTimes: boolean;
};

/**
 * The top of a recipe (PIN-162): a bar with the way back, the heart, Share and "more"; the photo, with "Cook along
 * with the video" on it; and a tile with where it was saved from, the title, a warning when it has something from the
 * cook's allergies (PIN-259; then "Cook along" moves under it, to the other buttons), what makes it this cook's ("Made yours",
 * and their history with it), the facts (time, servings, cost as a tier, never an amount), a per-serving tile with
 * calories, protein, carbs and fat (just calories as a fact when there are no macros), its tags and collections, and the
 * buttons that start cooking. A treat for a pet (PIN-243) says for which, and has no calories or macros.
 *
 * On a phone, on the saved recipe's own page (`immersive`), the photo fills the width from the top of the screen
 * with the back, heart and "more" buttons on it, and the details slide up over it (PIN-163).
 */
export function RecipeHeader({
  display,
  servings,
  avoid = null,
  onCheckAgain,
  onToggleFavorite,
  back,
  cook,
  madeYours,
  extraActions,
  onDelete,
  immersive = false,
  onAskChat,
}: {
  display: RecipeDisplay;
  servings: number;
  /** What in it the cook can't or won't eat; null while that loads, and for a guest. */
  avoid?: AvoidMatches | null;
  /** Given when their allergies couldn't be read, so the recipe wasn't checked: reads them again. */
  onCheckAgain?: () => Promise<boolean>;
  /** The heart. Leave out for a recipe that isn't saved (a Snap preview, a Hub recipe). */
  onToggleFavorite?: () => void;
  /** Where the back link goes. Defaults to the Library; null hides it. */
  back?: { href: string; label: string } | null;
  cook?: HeaderCook;
  /** The "Made yours" strip, right under the title (MadeYours.tsx). */
  madeYours?: ReactNode;
  /** Buttons for this kind of recipe (Save, Add to library…), beside "Start cooking". */
  extraActions?: ReactNode;
  /** "Delete" in the more menu. Only on a saved recipe's page. */
  onDelete?: () => void;
  immersive?: boolean;
  /** "Ask Pinchat" (PIN-245). Left out where this visitor doesn't have it. */
  onAskChat?: () => void;
}) {
  const { t } = useTranslation();
  const actions = useRecipeActions();
  const reveal = useRevealAttributes();
  const revealing = useRevealing();
  const { recipe, title } = display;
  const cover = recipeCover(recipe);
  const opened = useOpenedPhoto(recipe.id);
  // By address, so "Use as cover" gets a fresh try.
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const isFavorite = recipe.is_favorite === true;
  // A recipe that isn't the reader's own (a Hub recipe, a shared link, a preview) has no Pinch link to make, so Share
  // passes on where it came from, as on mobile.
  const sourceUrl = recipe.original_url?.trim() || null;

  async function shareSource() {
    if (!sourceUrl) return;
    const outcome = await shareAppInBrowser({ title: title.trim() || "Recipe", message: "", url: sourceUrl }).catch(() => "failed" as const);
    if (outcome === "copied") showToast(t("recipe.linkCopied"));
    else if (outcome === "failed") showToast(joinErrorSentences(t("recipe.shareFailedTitle"), t("common.tryAgain")), "error");
  }

  const treatLabel = petTreatLabel(recipe, t);
  const calories = treatLabel ? null : getCalorieDisplay(recipe.calories, recipe.servings, servings);
  // PIN-80: none next to calories set by hand, and none while the calories are being recalculated.
  const caloriesUpdating = !treatLabel && isUpdating(actions, "calories");
  const nutrition = caloriesUpdating ? null : getNutritionDisplay(recipeNutritionOf(recipe), recipe.servings, servings);
  // With the macros, calories join them in the per-serving tile; without, they stay a fact of their own.
  const nutritionPanel = calories && nutrition ? <NutritionPanel calories={calories.perServing} nutrition={nutrition.perServing} /> : null;
  const cost = recipe.cost_estimate;
  const tags = normalizeRecipeTags(recipe.tags);
  const cooked = Boolean(recipe.last_cooked_at);

  // Without a photo the details take the full width: a large empty frame would only push the recipe down.
  const hasPicture = Boolean(cover.url) && cover.url !== failedPicture;
  // Except while Pinch draws the one the owner asked for: a loader holds its place.
  const drawingPicture = !hasPicture && isUpdating(actions, "image");
  // The phone layout with the photo at the very top and the buttons on it.
  const overPhoto = immersive && hasPicture;
  // No button that starts cooking comes before the allergy warning, and the photo does.
  const videoOnPhoto = hasPicture && !avoid?.allergies.length && !onCheckAgain;

  const source = recipeSource(recipe);
  const origin = recipeOriginChip(recipe);
  const aiLabelledBy = aiLabelPlatform(recipe);
  const badge = source
    ? source.platform === "photo"
      ? t("web.recipe.savedFromPhoto")
      : t("web.recipe.savedFrom", { source: [source.name ?? t("web.library.sourceWebsite"), source.handle].filter(Boolean).join(" · ") })
    : origin === "asked"
      ? t("recipe.askedChip")
      : origin === "invented"
      ? t("recipe.inventedChip")
      : origin === "written"
        ? t("recipeEditor.originChip")
        : null;

  const backHref = back?.href ?? "/";
  const backLabel = back?.label ?? t("cookbook.backToLibrary");
  const favoriteLabel = isFavorite ? t("a11y.removeRecipeFromFavorites", { name: title }) : t("a11y.addRecipeToFavorites", { name: title });

  const favoriteButton = (variant: IconButtonVariant) =>
    onToggleFavorite ? (
      <IconButton
        variant={variant}
        label={favoriteLabel}
        aria-pressed={isFavorite}
        trackId="recipe.favorite"
        onClick={onToggleFavorite}
        icon={
          <Heart
            aria-hidden
            className={cn(
              "h-5 w-5 transition-colors",
              isFavorite ? (variant === "photo" ? "fill-scrim-primary text-scrim-primary" : "fill-primary text-primary") : variant === "photo" ? "text-on-scrim" : "text-muted",
            )}
          />
        }
      />
    ) : null;

  // The longer the name, the smaller it is set, so it stays a headline and not a paragraph.
  const titleSize =
    title.length <= 16 ? "text-[40px] md:text-6xl xl:text-[72px]" : title.length <= 34 ? "text-[32px] md:text-5xl xl:text-[56px]" : "text-[28px] md:text-4xl xl:text-[44px]";

  return (
    <header className="flex flex-col gap-4 md:gap-6">
      <div className={cn("flex flex-wrap items-center gap-2.5", overPhoto && "max-md:hidden")}>
        {back === null ? null : (
          <Link
            href={backHref}
            data-track="recipe.back"
            className={cn(
              "inline-flex h-11 items-center gap-2 rounded-btn border border-border bg-surface ps-2.5 pe-4 text-[15px] font-semibold text-text transition-colors hover:bg-element",
              // Beside the heart, Share and "…" a phone has room for the arrow only, as on the photo.
              actions && "max-sm:w-11 max-sm:justify-center max-sm:px-0",
            )}
          >
            <ChevronLeft aria-hidden className="h-[18px] w-[18px] rtl:rotate-180" />
            <span className={cn(actions && "max-sm:sr-only")}>{backLabel}</span>
          </Link>
        )}
        <span className="flex-1" />
        {favoriteButton("tile")}
        {actions ? (
          <>
            <Button variant="outline" size="sm" className="h-11 rounded-btn text-[15px]" trackId="recipe.share" busy={actions.busy.share} onClick={actions.share}>
              {actions.busy.share ? null : <Share aria-hidden className="h-[18px] w-[18px]" />}
              <span className="max-[359px]:sr-only">{t("recipe.share")}</span>
            </Button>
            <RecipeMoreMenu actions={actions} onDelete={onDelete} />
          </>
        ) : sourceUrl ? (
          <Button variant="outline" size="sm" className="h-11 rounded-btn text-[15px]" trackId="recipe.share_source" onClick={() => void shareSource()}>
            <Share aria-hidden className="h-[18px] w-[18px]" />
            {t("recipe.share")}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
        {hasPicture ? (
          <PagePhoto opened={opened}>
            <PhotoTile
              {...reveal(SNAP_REVEAL.cover, 0)}
              key={cover.url}
              data-recipe-cover=""
              src={cover.url}
              priority
              shownFrom={opened?.src === cover.url ? opened?.loadedFrom : null}
              fade="none"
              onPhotoError={() => setFailedPicture(cover.url ?? null)}
              className={cn(
                "min-h-[260px] md:min-h-[460px] md:flex-[7_1_520px]",
                overPhoto && "max-md:-mx-4 max-md:-mt-5 max-md:h-[360px] max-md:rounded-none sm:max-md:-mx-6",
              )}
            >
              {overPhoto ? (
                <div className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] flex gap-2 md:hidden">
                  {back === null ? null : (
                    <Link href={backHref} data-track="recipe.back" aria-label={backLabel} className={iconButtonClasses("photo")}>
                      <ArrowLeft aria-hidden className="h-5 w-5 rtl:rotate-180" />
                    </Link>
                  )}
                  <span className="flex-1" />
                  {favoriteButton("photo")}
                  {actions ? (
                    <RecipeMoreMenu actions={actions} onDelete={onDelete} variant="photo" />
                  ) : sourceUrl ? (
                    <IconButton
                      variant="photo"
                      label={t("recipe.share")}
                      trackId="recipe.share_source"
                      icon={<Share aria-hidden className="h-5 w-5" />}
                      onClick={() => void shareSource()}
                    />
                  ) : null}
                </div>
              ) : null}
              {cook?.video && videoOnPhoto ? (
                <div className={cn("absolute inset-x-4 bottom-4 flex md:inset-x-5 md:bottom-5", overPhoto && "max-md:bottom-[60px]")}>
                  <CookAlongButton
                    video={cook.video}
                    playerOpen={cook.playerOpen}
                    playerId={cook.playerId}
                    onTogglePlayer={cook.onTogglePlayer}
                    variant="photo"
                    hint={cook.hasStepTimes ? t("web.recipe.cookAlongHint", { platform: cook.video.label }) : cook.video.label}
                  />
                </div>
              ) : null}
              {cover.generated ? (
                // At the end corner, clear of the cook-along button and, on a phone, of the details sheet over the photo.
                <AiImageMark className={cn("start-auto end-4 bottom-4 md:start-auto md:end-5 md:bottom-5", overPhoto && "max-md:bottom-[60px]")} />
              ) : null}
            </PhotoTile>
          </PagePhoto>
        ) : drawingPicture ? (
          <Tile
            {...reveal(SNAP_REVEAL.cover, 0)}
            data-testid="drawing-picture"
            className="grid min-h-[200px] place-items-center p-6 md:min-h-[460px] md:flex-[7_1_520px]"
          >
            <Spinner label={t("recipe.drawingImage")} className="motion-safe:animate-pulse" />
          </Tile>
        ) : null}

        <Tile
          data-reveal-rest={revealing ? "" : undefined}
          // On a phone the details lie over the photo, so they need a layer of their own above it while it moves.
          style={opened ? { viewTransitionName: "recipe-details" } : undefined}
          className={cn(
            "flex min-w-0 flex-col gap-3.5 p-5 md:flex-[5_1_380px] md:gap-[18px] md:p-8",
            // On the phone the details are a sheet that slides up over the photo, on the page's own colour.
            overPhoto && "max-md:relative max-md:-mx-4 max-md:-mt-12 max-md:rounded-b-none max-md:border-0 max-md:bg-bg max-md:px-4 max-md:pt-[22px] max-md:pb-0 sm:max-md:-mx-6 sm:max-md:px-6",
          )}
        >
          {badge || aiLabelledBy || treatLabel ? (
            <div {...reveal(SNAP_REVEAL.title)} className="flex flex-wrap items-center gap-2">
              {treatLabel ? (
                <TileBadge className="bg-accent-soft text-accent-text">
                  <PawPrint aria-hidden className="h-3.5 w-3.5" />
                  {treatLabel}
                </TileBadge>
              ) : null}
              {badge ? <TileBadge>{badge}</TileBadge> : null}
              {aiLabelledBy ? <AiLabelTag platform={aiLabelledBy} /> : null}
            </div>
          ) : null}

          <h1
            {...reveal(SNAP_REVEAL.title)}
            dir={display.direction}
            lang={display.contentLanguage ?? undefined}
            className={cn("min-w-0 text-start leading-[0.95] font-bold tracking-[-0.035em] text-balance text-text rtl:leading-[1.15] rtl:tracking-normal", titleSize)}
          >
            {title}
          </h1>

          <AllergyWarning {...reveal(SNAP_REVEAL.title)} display={display} avoid={avoid} onCheckAgain={onCheckAgain} />
          {madeYours}
          {actions && cooked ? <CookHistory recipe={recipe} photoUrl={actions.cookPhoto.url} onEditNote={() => actions.open({ kind: "note" })} /> : null}

          <ul className={cn("grid gap-2 md:gap-2.5", nutritionPanel ? "grid-cols-3" : "grid-cols-4")}>
            {isUpdating(actions, "estimated_time_minutes") ? (
              <UpdatingFact field={t("recipeEditor.fields.time")} label={t("web.recipe.factTime")} />
            ) : recipe.estimated_time_minutes != null ? (
              <Fact
                value={formatRecipeDuration(recipe.estimated_time_minutes, { minutes: t("recipe.durationMin"), hours: t("recipe.durationHr") })}
                label={t("web.recipe.factTime")}
              />
            ) : null}
            <Fact value={servings} label={t("recipe.servings")} />
            {caloriesUpdating ? (
              <UpdatingFact field={t("recipeEditor.fields.calories")} label={t("web.recipe.factCalories")} />
            ) : calories && !nutritionPanel ? (
              <Fact value={calories.perServing.toLocaleString()} label={t("web.recipe.factCalories")} spoken={t("recipe.calPerServing", { count: calories.perServing })} />
            ) : null}
            {isUpdating(actions, "cost_estimate") ? (
              <UpdatingFact field={t("recipeEditor.fields.cost")} label={t("web.recipe.factCost")} />
            ) : cost ? (
              <Fact
                value={<CostMeter filled={costFilledCount(cost)} />}
                label={t(COST_I18N_KEYS[cost])}
                spoken={t("recipe.cost.a11y", { label: t(COST_I18N_KEYS[cost]), count: costFilledCount(cost) })}
              />
            ) : null}
          </ul>

          {nutritionPanel}

          {tags.length > 0 || actions || recipe.effort_level || isUpdating(actions, "effort_level") ? (
            <ul aria-label={t("library.tags")} className={cn("flex flex-wrap items-center gap-1.5", touchPillRows)}>
              {isUpdating(actions, "effort_level") ? (
                <li data-testid="updating-fact" className="px-1 text-xs font-medium text-muted motion-safe:animate-pulse">
                  <span className="sr-only">{t("recipeEditor.fields.effort")}: </span>
                  {t("recipeEditor.updating")}
                </li>
              ) : recipe.effort_level ? (
                <li className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-text">
                  <Gauge aria-hidden className="h-3.5 w-3.5" />
                  {t(`recipe.effort.${recipe.effort_level.toLowerCase()}`)}
                </li>
              ) : null}
              {tags.map((tag) => (
                <li key={tag}>
                  <Link
                    href={`/?tag=${encodeURIComponent(tag)}`}
                    data-track="recipe.tag.open"
                    className={cn(touchPill, "inline-flex items-center rounded-full bg-element px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-selected hover:text-text")}
                  >
                    {translateRecipeTag(tag, t)}
                  </Link>
                </li>
              ))}
              {isUpdating(actions, "tags") ? (
                <li className="px-1 text-xs font-medium text-muted motion-safe:animate-pulse">
                  <span className="sr-only">{t("recipeEditor.fields.tags")}: </span>
                  {t("recipeEditor.updating")}
                </li>
              ) : null}
              {actions ? (
                <li>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    data-track="recipe.tags.edit"
                    onClick={() => actions.open({ kind: "tags" })}
                    className={cn(touchPill, "inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-text transition-[filter] hover:brightness-95")}
                  >
                    {tags.length > 0 ? null : <Plus aria-hidden className="h-3.5 w-3.5" />}
                    {tags.length > 0 ? t("tags.editTitle") : t("tags.addTags")}
                  </button>
                </li>
              ) : null}
            </ul>
          ) : null}

          {actions ? <CollectionChips recipeId={recipe.id} collections={actions.collections} /> : <SavedCollectionChips recipeId={recipe.id} />}

          {recipe.original_url ? (
            <a
              href={recipe.original_url}
              data-track="recipe.view_original"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-primary-text underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              {t("web.recipe.viewOriginal")}
              <span className="sr-only"> ({t("web.recipe.opensInNewTab")})</span>
              <ExternalLink aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
            </a>
          ) : null}

          {actions && cooked ? <YourPhoto photo={actions.cookPhoto} /> : null}

          {cook?.onCookMode || extraActions || actions || onAskChat || (cook?.video && !videoOnPhoto) ? (
            // Start cooking, I cooked this, Ask: one row beside the picture. The row measures itself (`@container`):
            // while it is narrow the buttons lose padding and "Ask Pinchat" is "Ask". Where they still don't fit (a
            // small laptop, Russian), "Start cooking" keeps the first row and the other two share the second: they
            // are one group, which wraps whole, and "Start cooking" takes the room left over when it doesn't.
            <div data-testid="cook-bar" className="@container mt-auto flex flex-wrap gap-2 pt-1 empty:hidden @xl:gap-2.5">
              {extraActions}
              {cook?.onCookMode ? (
                <StartCookingButton
                  onCookMode={cook.onCookMode}
                  emphasis={extraActions ? "quiet" : "primary"}
                  // On the phone's own recipe page "Start cooking" is fixed to the bottom of the screen instead.
                  className={cn(
                    "flex-[999_1_auto] @max-md:px-3.5 @max-md:text-[15px] @max-xl:gap-2 @max-xl:px-4 @max-xl:text-base @xl:flex-[999_1_12rem]",
                    immersive && "max-md:hidden",
                  )}
                />
              ) : null}
              {cook?.video && !videoOnPhoto ? (
                <CookAlongButton
                  video={cook.video}
                  playerOpen={cook.playerOpen}
                  playerId={cook.playerId}
                  onTogglePlayer={cook.onTogglePlayer}
                  variant="inline"
                  // A long name ("Готовим по видео · YouTube") takes two lines on a small phone.
                  className="h-auto min-h-14 min-w-0 flex-auto py-2 text-[15px] whitespace-normal @max-md:px-3 @max-xl:gap-2 @max-xl:px-3.5"
                />
              ) : null}
              {actions || onAskChat ? (
                <div className={cn("flex flex-auto gap-2 @xl:gap-2.5", immersive && !actions && "max-md:hidden")}>
                  {actions ? (
                    <Button
                      variant="outline"
                      size="lg"
                      trackId="recipe.cooked.toggle"
                      onClick={() => actions.markCooked("recipe")}
                      className="flex-1 text-[15px] @max-md:px-3 @max-xl:gap-1.5 @max-xl:px-3.5"
                    >
                      <ChefHat aria-hidden className="h-[18px] w-[18px] text-primary-text" />
                      {cooked ? t("recipe.cookedAgain") : t("recipe.cookedAction")}
                    </Button>
                  ) : null}
                  {onAskChat ? (
                    <AskChatButton
                      short="tight"
                      onClick={onAskChat}
                      // On the phone's own recipe page it sits in the bar fixed to the bottom, beside "Start cooking".
                      className={cn("flex-1 text-[15px] @max-md:pe-3 @max-xl:gap-2 @max-xl:ps-2 @max-xl:pe-3.5", immersive && "max-md:hidden")}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </Tile>
      </div>
    </header>
  );
}

/** The collections a recipe is in, each a link to it in the Library. */
function CollectionChips({ recipeId, collections }: { recipeId: string; collections: RecipeCollection[] }) {
  const { t } = useTranslation();
  const inCollections = collections.filter((collection) => collection.recipeIds.includes(recipeId));
  if (inCollections.length === 0) return null;
  return (
    <ul aria-label={t("library.collections")} className={cn("-mt-1.5 flex flex-wrap gap-1.5 pointer-coarse:mt-1.5", touchPillRows)}>
      {inCollections.map((collection) => (
        <li key={collection.id}>
          <Link
            href={`/?collection=${encodeURIComponent(collection.id)}`}
            data-track="recipe.collection.open"
            aria-label={t("a11y.openCollection", { name: collection.name })}
            className={cn(touchPill, "inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-text transition-[filter] hover:brightness-95")}
          >
            <Folder aria-hidden className="h-3.5 w-3.5" />
            {collection.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Where there are no recipe actions (a Hub recipe, a Snap preview), the header loads the collections itself. */
function SavedCollectionChips({ recipeId }: { recipeId: string }) {
  const { collections } = useCollections();
  return <CollectionChips recipeId={recipeId} collections={collections} />;
}
