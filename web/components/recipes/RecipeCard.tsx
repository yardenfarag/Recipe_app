"use client";

import { Check, CircleAlert, Heart, MoreVertical, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import { formatRecipeDuration } from "@shared/lib/formatRecipeDuration";
import type { CardSave } from "@shared/lib/hubSaves";
import { isOwnVersion } from "@shared/lib/ownVersion";
import { petTreatLabel } from "@shared/lib/petTreats";
import { photoZoom } from "@shared/lib/photoZoom";
import { recipeCover } from "@shared/lib/recipeCover";
import type { Recipe } from "@shared/types/recipe";

import { CookieMark } from "@/components/CookieMark";
import { AiImageMark } from "@/components/recipes/AiImageMark";
import { CardPhoto } from "@/components/recipes/GrowingPhoto";
import { RecipeActionsMenu, type RecipeActions } from "@/components/recipes/RecipeActionsMenu";
import { usePhotoLoaded } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { openPhoto, useIsOpenedCard } from "@/lib/recipe/openedPhoto";
import { useCoverSource } from "@/lib/useCoverSource";

export type RecipeCardProps = {
  recipe: Recipe;
  /** `grid`: a tall photo with the name on it. `list`: a compact row with a thumbnail. */
  variant?: "grid" | "list";
  /** The heart, when the card may be favorited. */
  onToggleFavorite?: (recipe: Recipe) => void;
  /** The "…" menu, when there is anything to do with the recipe. Leave out where it only opens (the Hub). */
  actions?: RecipeActions;
  /** The save button, in the heart's place (the Hub). */
  save?: CardSave;
  /** Where the card leads. Defaults to the saved recipe's page; the Hub passes its own. */
  href?: string;
  /** One of the first cards on the page: its photo loads before the others (FIRST_CARDS). */
  priority?: boolean;
  /** Activity-log prefix, as on mobile: the card logs `<trackId>.open`, `.favorite`, `.more` and `.save`. */
  trackId?: string;
  /**
   * Foods from the cook's avoid list (a Hub card, PIN-180): `text` is the foods ("Peanuts, Milk"), `label` the whole
   * sentence for a screen reader.
   */
  flag?: { kind: "allergy" | "dislike"; text: string; label: string };
};

/** How many cards load their photo first: the first row on a wide screen, two to three on a phone. */
export const FIRST_CARDS = 5;

// A 44 px target at the top end of the photo: around the bare heart, or a 34 px dark circle (the Hub's save button).
const onPhoto = "group/round absolute end-0.5 top-0.5 z-10 grid h-11 w-11 place-items-center rounded-full text-on-scrim";
const round = "grid h-[34px] w-[34px] place-items-center rounded-full transition-transform group-active/round:scale-90";
const inRow = "relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-btn transition-colors active:scale-95";

/** The card's width divided by its height, and how much of the height the photo takes. */
const CARD = { ratio: 0.7, photo: 0.88 } as const;

/**
 * The shade under the words. `tint` is the pack's scrim over a blurred copy of the photo; `underWords` is how strong
 * the shade is where the words start. RecipeCard.test.tsx checks that words read on it over any photo.
 */
export const SHADE = { tint: 0.84, underWords: 0.86 } as const;

/**
 * A card without a photo is a soft tile in the theme's own colours (PIN-262). Everything on a card is drawn in the
 * on-photo colours, so this points those at the theme's: the words, the buttons and the shade follow together, also at
 * the moment a photo turns out not to load. themes.test.ts checks these pairs on `primarySoft`.
 */
const NO_PHOTO = "[--c-scrim:var(--c-primary-soft)] [--c-on-scrim:var(--c-text)] [--c-on-scrim-muted:var(--c-text-secondary)] [--c-scrim-primary:var(--c-primary-text)]";

/** In pixels from the top of the fade, which is 88 px, so the words read however many lines they take. */
const FADE = `linear-gradient(to bottom, transparent, rgb(0 0 0 / 0.1) 26px, rgb(0 0 0 / 0.36) 49px, rgb(0 0 0 / 0.66) 70px, rgb(0 0 0 / ${SHADE.underWords}) 88px, #000 112px)`;

/**
 * What the photo fades into: a dark shade of its own colours, from a blurred copy of the same small file, so it costs
 * no extra download. The phone works out one colour for it instead (src/lib/photoShade.ts).
 */
function PhotoShade({ url }: { url: string | null }) {
  return (
    <span aria-hidden className="pointer-events-none relative -z-10 col-start-1 row-start-1 block overflow-hidden" style={{ maskImage: FADE, WebkitMaskImage: FADE }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="absolute -inset-10 h-[calc(100%+5rem)] w-[calc(100%+5rem)] max-w-none object-cover blur-[24px] saturate-150" />
      ) : null}
      <span className="absolute inset-0 bg-scrim" style={{ opacity: url ? SHADE.tint : 1 }} />
    </span>
  );
}

/**
 * One recipe, as a photo card or a row: the photo, the name, the time, and the heart and "…" (or, in the Hub, a save
 * button). The whole card is one link to the recipe, so it opens in a new tab with a middle-click and is one stop for
 * a screen reader; the buttons sit above that link. Shared by the Library and the Hub.
 *
 * The card is a tall photo, since most covers are tall video frames. It fades at the bottom into a dark shade of its
 * own colours, the same in light and dark, and the words sit there. Small marks may sit at the top of the photo: "AI
 * image", so a drawn picture is never taken for a real one; foods the cook avoids (the Hub); and "Your version", on a
 * saved recipe that was adapted, remixed or edited. A treat for a pet (PIN-243) says for which instead, so it is never
 * taken for dinner.
 *
 * Without a photo, or when it can't be loaded, the card takes the theme's own colours (NO_PHOTO).
 */
function RecipeCardBase({ recipe, variant = "grid", onToggleFavorite, actions, save, href, trackId = "library.recipe", flag, priority = false }: RecipeCardProps) {
  const { t } = useTranslation();
  const cover = recipeCover(recipe);
  const { source, onError: onPhotoError } = useCoverSource(cover.url, variant === "list" ? "row" : "card");
  const title = recipe.display_title ?? recipe.title;
  const isFavorite = recipe.is_favorite === true;
  const list = variant === "list";

  const time =
    recipe.estimated_time_minutes != null
      ? formatRecipeDuration(recipe.estimated_time_minutes, { minutes: t("recipe.durationMin"), hours: t("recipe.durationHr") })
      : null;

  const hasPicture = source != null;
  const { loaded: photoLoaded, ref: photoRef, onLoad: onPhotoLoad } = usePhotoLoaded(source);
  const aiMark = hasPicture && cover.generated ? <AiImageMark size={list ? "sm" : "md"} className={list ? undefined : "start-2.5 top-2.5 bottom-auto md:start-2.5 md:bottom-auto"} /> : null;
  const zoom = hasPicture && cover.url && !cover.own && !cover.generated ? photoZoom(cover.url, list ? 1 : CARD.ratio / CARD.photo) : 1;
  const picture = hasPicture ? (
    <span className="block h-full w-full" style={zoom === 1 ? undefined : { transform: `scale(${zoom})` }}>
      {photoLoaded ? null : <span aria-hidden className="absolute inset-0 bg-element motion-safe:animate-pulse" />}
      {/* A copy of the photo the size of the card (PIN-258, ADR 058). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photoRef}
        src={source}
        alt=""
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        onLoad={onPhotoLoad}
        onError={onPhotoError}
        className={cn(
          "relative h-full w-full object-cover transition-[transform,opacity] duration-300 motion-safe:group-hover:scale-[1.03]",
          photoLoaded ? "opacity-100" : "opacity-0",
        )}
      />
    </span>
  ) : (
    <span className={cn("grid h-full w-full place-items-center", list ? "bg-element text-primary-text" : "pb-12 text-scrim-primary")}>
      <CookieMark size={list ? 28 : 52} />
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
        <Heart
          aria-hidden
          className={cn(isFavorite && "fill-current", list ? cn("h-5 w-5", isFavorite ? "text-primary-text" : "text-muted") : "h-[23px] w-[23px] drop-shadow-sm")}
        />
      </span>
    </button>
  ) : null;

  const saveMark = (saved: boolean) => {
    const Icon = saved ? Check : Plus;
    return (
      <span
        className={cn(
          list ? "grid h-11 w-11 place-items-center rounded-btn" : round,
          saved ? "bg-primary text-on-primary" : list ? "bg-element text-primary-text" : hasPicture ? "bg-scrim/70" : "bg-surface",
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
          className={cn(inRow, list ? "text-muted hover:bg-element hover:text-text data-[state=open]:bg-element" : "text-on-scrim hover:bg-on-scrim/15 data-[state=open]:bg-on-scrim/15")}
        >
          <MoreVertical aria-hidden className="h-5 w-5" />
        </button>
      }
    />
  ) : null;

  const page = href ?? `/recipe/${recipe.id}`;
  const card = `${trackId} ${page}`;
  // Coming back, its photo has to be drawn at once for the animation to land on it, not a frame later.
  const isOpened = useIsOpenedCard(card);
  const link = (
    <Link
      href={page}
      onClick={() => openPhoto({ card, id: recipe.id, src: photoLoaded ? (cover.url ?? null) : null, loadedFrom: source })}
      data-track={`${trackId}.open`}
      className={cn(
        "rounded-md outline-none after:absolute after:inset-0 after:z-0 after:rounded-[22px] after:content-['']",
        // In the grid the card draws the focus ring, around itself: on the photo no one colour would show.
        list && "focus-visible:after:ring-3 focus-visible:after:ring-primary focus-visible:after:ring-inset",
      )}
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
  const treat = petTreatLabel(recipe, t);
  const ownMark = treat || (!save && isOwnVersion(recipe)) ? (
    <p
      data-testid={treat ? "pet-treat" : "own-version"}
      className={cn(
        "w-fit max-w-full truncate text-xs leading-tight font-semibold",
        list ? "text-primary-text" : cn("rounded-full px-2 py-1 text-on-scrim", hasPicture ? "bg-scrim/70" : "bg-surface"),
      )}
    >
      {treat ?? t("madeYours.yourVersion")}
    </p>
  ) : null;

  if (list) {
    return (
      <article
        className={cn(
          "group relative isolate flex h-full min-h-[92px] items-center gap-1 rounded-[22px] border border-border bg-surface p-2.5 pe-1 transition-colors hover:bg-element/60",
          // The browser skips painting rows that are off screen, which keeps a library of hundreds smooth.
          isOpened ? undefined : "[content-visibility:auto] [contain-intrinsic-size:auto_92px]",
        )}
      >
        <CardPhoto card={card}>
          <div className="relative h-18 w-18 shrink-0 overflow-hidden rounded-2xl bg-element">
            {picture}
            {aiMark}
          </div>
        </CardPhoto>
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

  const corner = heart ?? saveButton;
  const marks = treat ? ownMark : (flagMark ?? ownMark);
  // The whole card moves, not only its photo, so its words and heart don't pop in when it lands.
  return (
    <CardPhoto card={card}>
      <article
        style={{ aspectRatio: CARD.ratio }}
        className={cn(
          "group relative isolate flex flex-col justify-end overflow-hidden rounded-[26px] bg-scrim text-on-scrim",
          hasPicture ? undefined : NO_PHOTO,
          "outline-primary has-[h3_a:focus-visible]:outline-3 has-[h3_a:focus-visible]:outline-offset-2",
          isOpened ? undefined : "[content-visibility:auto] [contain-intrinsic-size:auto_260px]",
        )}
      >
        <div className="absolute inset-x-0 top-0 -z-20 overflow-hidden" style={{ height: `${CARD.photo * 100}%` }}>
          {picture}
        </div>
        {/* Behind the heart and the marks, so they show on a pale photo. */}
        {hasPicture ? <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-19 bg-linear-to-b from-scrim/50 via-scrim/20 to-transparent" /> : null}
        {aiMark}
        {marks ? (
          <div className={cn("pointer-events-none absolute top-3", aiMark ? "start-11" : "start-3", corner ? "end-12" : "end-3")}>{marks}</div>
        ) : null}
        {corner}
        {/*
          The words lie on the shade by sharing its grid cell. Nothing around the link may be positioned: the link
          stretches to its nearest positioned parent, which has to be the card, or the photo stops being clickable.
        */}
        <div className="grid">
          <PhotoShade url={photoLoaded ? source : null} />
          <div className="col-start-1 row-start-1 min-w-0 px-3.5 pt-22 pb-1">
            <h3 title={title} className="line-clamp-2 text-base leading-5 font-semibold [overflow-wrap:anywhere] rtl:leading-[22px] md:text-[17px] md:leading-[22px]">
              {link}
            </h3>
            <p className="flex h-9 items-center pe-8 text-[13px] font-medium text-on-scrim-muted">
              <span className="truncate">{time}</span>
            </p>
          </div>
        </div>
        {more ? <div className="absolute end-0 bottom-0">{more}</div> : null}
        {/* Keeps a dark card apart from a dark page. */}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[26px] border border-on-scrim/10" />
      </article>
    </CardPhoto>
  );
}

export const RecipeCard = memo(RecipeCardBase);
