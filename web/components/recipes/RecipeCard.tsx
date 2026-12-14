"use client";

import { Check, CircleAlert, Heart, MoreVertical, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { memo, useState } from "react";
import { useTranslation } from "react-i18next";

import { formatRecipeDuration } from "@shared/lib/formatRecipeDuration";
import type { CardSave } from "@shared/lib/hubSaves";
import { isOwnVersion } from "@shared/lib/ownVersion";
import { recipeCover } from "@shared/lib/recipeCover";
import type { Recipe } from "@shared/types/recipe";

import { CookieMark } from "@/components/CookieMark";
import { AiImageMark } from "@/components/recipes/AiImageMark";
import { RecipeActionsMenu, type RecipeActions } from "@/components/recipes/RecipeActionsMenu";
import { usePhotoLoaded } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";

export type RecipeCardProps = {
  recipe: Recipe;
  /** `grid`: a glass photo card. `list`: a compact row with a thumbnail. */
  variant?: "grid" | "list";
  /** The heart, when the card may be favorited. */
  onToggleFavorite?: (recipe: Recipe) => void;
  /** The "…" menu, when there is anything to do with the recipe. Leave out where it only opens (the Hub). */
  actions?: RecipeActions;
  /** The save button, in the heart's place (the Hub). */
  save?: CardSave;
  /** Where the card leads. Defaults to the saved recipe's page; the Hub passes its own. */
  href?: string;
  /** Activity-log prefix, as on mobile: the card logs `<trackId>.open`, `.favorite`, `.more` and `.save`. */
  trackId?: string;
  /**
   * Foods from the cook's avoid list (a Hub card, PIN-180): `text` is the foods ("Peanuts, Milk"), `label` the whole
   * sentence for a screen reader.
   */
  flag?: { kind: "allergy" | "dislike"; text: string; label: string };
};

// A 44 px target around a 34 px glass circle, at the top end of the photo.
const onPhoto = "group/round absolute end-px top-px z-10 grid h-11 w-11 place-items-center rounded-full";
const round =
  "grid h-[34px] w-[34px] place-items-center rounded-full border border-glass-edge bg-glass-strong text-text transition-transform group-active/round:scale-90";
const inRow = "relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-btn transition-colors active:scale-95";

/**
 * The colour of the glass: one blurred copy of the photo behind the photo itself, and one turned upside down from its
 * bottom edge on, so the colours carry on under the words. One filter over both, and the same small file the card
 * already shows, so it costs no extra download.
 */
function GlassBack({ url }: { url: string | null }) {
  if (!url) return <span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-br from-[var(--c-orb-a)] via-[var(--c-orb-c)] to-[var(--c-orb-b)]" />;
  return (
    <span aria-hidden className="pointer-events-none absolute -inset-6 -z-10 block overflow-hidden blur-[16px] saturate-[1.35]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" loading="lazy" decoding="async" className="block aspect-[1.36] w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" loading="lazy" decoding="async" className="-mt-3.5 block aspect-[1.36] w-full -scale-y-100 object-cover" />
    </span>
  );
}

/**
 * One recipe, as a glass card or a row (PIN-226): the photo, the name, the time, and the heart and "…" (or, in the
 * Hub, a save button). The whole card is one link to the recipe, so it opens in a new tab with a middle-click and is
 * one stop for a screen reader; the buttons sit above that link. Shared by the Library and the Hub.
 *
 * Every card is the same size: the name always takes two lines' room. The words sit on `glass-strong`, which reads at
 * AA over any photo in every theme pack (themes.test.ts). One or two small marks may sit on the photo: "AI image", so a
 * drawn picture is never taken for a real one; foods the cook avoids (the Hub); and "Your version", on a saved recipe
 * that was adapted, remixed or edited.
 */
function RecipeCardBase({ recipe, variant = "grid", onToggleFavorite, actions, save, href, trackId = "library.recipe", flag }: RecipeCardProps) {
  const { t } = useTranslation();
  const cover = recipeCover(recipe);
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const title = recipe.display_title ?? recipe.title;
  const isFavorite = recipe.is_favorite === true;
  const list = variant === "list";

  const time =
    recipe.estimated_time_minutes != null
      ? formatRecipeDuration(recipe.estimated_time_minutes, { minutes: t("recipe.durationMin"), hours: t("recipe.durationHr") })
      : null;

  const hasPicture = Boolean(cover.url) && cover.url !== failedPicture;
  const { loaded: photoLoaded, ref: photoRef, onLoad: onPhotoLoad } = usePhotoLoaded(hasPicture ? cover.url : null);
  const aiMark = hasPicture && cover.generated ? <AiImageMark size={list ? "sm" : "md"} className={list ? undefined : "top-2 bottom-auto md:top-2 md:bottom-auto"} /> : null;
  const picture = hasPicture ? (
    <>
      {photoLoaded ? null : <span aria-hidden className="absolute inset-0 bg-element motion-safe:animate-pulse" />}
      {/* Our own copies, sized at import (PIN-176); resizing per screen would need a paid image service (ADR 027). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photoRef}
        src={cover.url}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={onPhotoLoad}
        onError={() => setFailedPicture(cover.url ?? null)}
        className={cn(
          "relative h-full w-full object-cover transition-[transform,opacity] duration-300 motion-safe:group-hover:scale-[1.03]",
          photoLoaded ? "opacity-100" : "opacity-0",
        )}
      />
    </>
  ) : (
    <span className={cn("grid h-full w-full place-items-center text-primary-text", list ? "bg-element" : "bg-surface/60")}>
      <CookieMark size={list ? 28 : 44} />
    </span>
  );

  const heart = onToggleFavorite ? (
    <button
      type="button"
      data-track={`${trackId}.favorite`}
      aria-pressed={isFavorite}
      aria-label={isFavorite ? t("a11y.removeRecipeFromFavorites", { name: title }) : t("a11y.addRecipeToFavorites", { name: title })}
      onClick={() => onToggleFavorite(recipe)}
      className={list ? cn(inRow, "hover:bg-element") : onPhoto}
    >
      <span className={list ? undefined : round}>
        <Heart aria-hidden className={cn("h-5 w-5", isFavorite && "fill-current", list && (isFavorite ? "text-primary-text" : "text-muted"))} />
      </span>
    </button>
  ) : null;

  const saveMark = (saved: boolean) => {
    const Icon = saved ? Check : Plus;
    return (
      <span
        className={cn(
          list ? "grid h-11 w-11 place-items-center rounded-btn" : round,
          saved ? "bg-primary text-on-primary" : list && "bg-element text-primary-text",
        )}
      >
        <Icon aria-hidden className="h-5 w-5" strokeWidth={saved ? 2.8 : 2.4} />
      </span>
    );
  };
  const saveClass = list ? cn(inRow, "me-1.5") : onPhoto;
  const saveButton = !save ? null : !save.saved ? (
    <button type="button" data-track={`${trackId}.save`} aria-label={t("home.save", { name: title })} onClick={save.onSave} className={saveClass}>
      {saveMark(false)}
    </button>
  ) : save.recipeId ? (
    <Link href={`/recipe/${save.recipeId}`} data-track={`${trackId}.open_saved`} aria-label={t("home.openSaved", { name: title })} className={saveClass}>
      {saveMark(true)}
    </Link>
  ) : (
    <span role="status" aria-label={t("library.saved")} className={saveClass}>
      {saveMark(true)}
    </span>
  );

  const more = actions ? (
    <RecipeActionsMenu
      recipe={recipe}
      title={title}
      actions={actions}
      trigger={
        <button
          type="button"
          data-track={`${trackId}.more`}
          aria-label={t("a11y.recipeActionsFor", { name: title })}
          className={cn(inRow, list ? "text-muted hover:bg-element hover:text-text data-[state=open]:bg-element" : "text-text hover:bg-glass data-[state=open]:bg-glass")}
        >
          <MoreVertical aria-hidden className="h-5 w-5" />
        </button>
      }
    />
  ) : null;

  const link = (
    <Link
      href={href ?? `/recipe/${recipe.id}`}
      data-track={`${trackId}.open`}
      className="rounded-md outline-none after:absolute after:inset-0 after:z-0 after:rounded-[22px] after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-primary focus-visible:after:ring-inset"
    >
      {title}
    </Link>
  );

  const flagMark = flag ? (
    <p
      className={cn(
        "flex w-fit max-w-full items-center gap-1 rounded-full px-2 py-1 text-xs leading-none font-semibold",
        flag.kind === "allergy" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning",
      )}
    >
      {flag.kind === "allergy" ? <CircleAlert aria-hidden className="h-3.5 w-3.5 shrink-0" /> : <TriangleAlert aria-hidden className="h-3.5 w-3.5 shrink-0" />}
      <span className="sr-only">{flag.label}</span>
      <span aria-hidden className="truncate leading-tight">
        {flag.text}
      </span>
    </p>
  ) : null;

  // The Hub's copy is nobody's version; a saved one may be.
  const ownMark = !save && isOwnVersion(recipe) ? (
    <p
      data-testid="own-version"
      className={cn(
        "w-fit max-w-full truncate text-xs leading-tight font-semibold",
        list ? "text-primary-text" : "rounded-full border border-glass-edge bg-glass-strong px-2 py-1 text-text",
      )}
    >
      {t("madeYours.yourVersion")}
    </p>
  ) : null;

  if (list) {
    return (
      <article
        className={cn(
          "group relative isolate flex h-full min-h-[92px] items-center gap-1 rounded-[22px] border border-border bg-surface p-2.5 pe-1 transition-colors hover:bg-element/60",
          // The browser skips painting rows that are off screen, which keeps a library of hundreds smooth.
          "[content-visibility:auto] [contain-intrinsic-size:auto_92px]",
        )}
      >
        <div className="relative h-18 w-18 shrink-0 overflow-hidden rounded-2xl bg-element">
          {picture}
          {aiMark}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 ps-2.5">
          <h3 className="line-clamp-2 text-base leading-snug font-bold text-text">{link}</h3>
          {time || ownMark ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {time ? <p className="text-[13px] text-muted">{time}</p> : null}
              {ownMark}
            </div>
          ) : null}
          {flagMark}
        </div>
        {heart}
        {more}
        {saveButton}
      </article>
    );
  }

  return (
    <article className="group relative isolate overflow-hidden rounded-[23px] bg-element shadow-glass [content-visibility:auto] [contain-intrinsic-size:auto_260px]">
      <GlassBack url={hasPicture && photoLoaded ? (cover.url ?? null) : null} />
      <div className="bg-glass p-1.5 pb-0">
        <div className="relative aspect-[1.36] overflow-hidden rounded-[17px]">
          {picture}
          {aiMark}
          {flagMark || ownMark ? <div className="pointer-events-none absolute inset-x-2 bottom-2">{flagMark ?? ownMark}</div> : null}
          {heart}
          {saveButton}
        </div>
      </div>
      {/* The tint is at full strength before the first letter, so the name reads over any photo. */}
      <div className="bg-linear-to-b from-glass to-glass-strong to-[10px] ps-4 pe-1 pt-3 pb-1">
        <h3 title={title} className="line-clamp-2 h-11 pe-2 text-base leading-[22px] font-medium text-text [overflow-wrap:anywhere] md:text-[17px]">
          {link}
        </h3>
        <div className="flex h-10 items-center justify-between">
          <span className="truncate text-sm text-text">{time}</span>
          {more ? <span className="-my-0.5">{more}</span> : null}
        </div>
      </div>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[23px] border-[1.5px] border-glass-edge" />
    </article>
  );
}

export const RecipeCard = memo(RecipeCardBase);
