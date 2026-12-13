"use client";

import { Check, CircleAlert, Minus, Pencil, Plus, Share2, ShoppingCart, Shuffle, Sparkles, Trash2, TriangleAlert, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { courseName, dishFactsText, dishWarnings, eventDateText, eventSizeText, isDishGone, noteText, warningText } from "@shared/lib/events/eventView";
import type { MenuDish, MenuView } from "@shared/lib/events/menu";
import { toPlanDate } from "@shared/lib/mealPlan/week";
import { showToast } from "@shared/lib/toast";
import { EVENT_COURSES, type CookEvent } from "@shared/types/event";

import { CookieMark } from "@/components/CookieMark";
import { AddDishDialog } from "@/components/events/AddDishDialog";
import { EventMissing } from "@/components/events/EventSetupPages";
import { useLanguage } from "@/components/LanguageProvider";
import { Notice } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton, SkeletonGroup } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tile } from "@/components/ui/Tile";
import { captureEventMenuMade } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { useEvent } from "@/lib/events/useEvents";

const LAYOUT = "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_1fr] lg:gap-x-6";

/**
 * The menu of an event (PIN-223): the dishes by course, how much of each to make, and why they work for these guests.
 * Any dish can be swapped or taken out, and the host can add their own. `?fill=1`, after the form, finds the recipes.
 */
export function EventPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { language } = useLanguage();
  const { store, event, loading, failed, retry, view, recipes, reading, recipesFailed, retryRecipes, host } = useEvent(id);
  const toFill = useSearchParams().get("fill") === "1";
  const [finding, setFinding] = useState(toFill);
  const [findFailed, setFindFailed] = useState(false);
  /** A search came back, so an empty menu means nothing fits. */
  const [searched, setSearched] = useState(false);
  const [busyDishes, setBusyDishes] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fill = useCallback(
    async (again: boolean) => {
      if (!store) return;
      setFinding(true);
      setFindFailed(false);
      try {
        const { added, missing } = await store.fill(id, await host(), { again });
        setSearched(true);
        captureEventMenuMade({ dishes: added, missing: missing.length, again });
      } catch {
        setFindFailed(true);
        if ((store.find(id)?.dishes.length ?? 0) > 0) showToast(t("events.menu.findFailed"), "error");
      } finally {
        setFinding(false);
      }
    },
    [host, id, store, t],
  );

  // Straight from the form: find the recipes once, and drop the parameter so a reload doesn't look again.
  const started = useRef(false);
  const eventReady = event != null;
  useEffect(() => {
    if (!toFill || started.current || !eventReady) return;
    started.current = true;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // Looking for the recipes is what the address asked for.
    void fill(false);
  }, [eventReady, fill, toFill]);

  if (failed) {
    return (
      <>
        <PageHeader title={t("events.title")} />
        <ErrorState title={t("events.loadFailed")} trackId="events.load_error" onRetry={retry} />
      </>
    );
  }
  if (loading) return <EventSkeleton />;
  if (!event) return <EventMissing />;

  const today = toPlanDate(new Date());
  const empty = event.dishes.length === 0;
  const pickedByPinch = event.dishes.some((dish) => !dish.addedByHost);
  const short = view.warnings.some((warning) => warning.key === "short");

  async function swap(dish: MenuDish) {
    if (!store) return;
    setBusyDishes((busy) => new Set(busy).add(dish.id));
    try {
      if (!(await store.swap(id, dish.id, await host()))) showToast(t("events.menu.swapNone"));
    } catch {
      showToast(t("events.menu.swapFailed"), "error");
    } finally {
      setBusyDishes((busy) => new Set([...busy].filter((other) => other !== dish.id)));
    }
  }

  function remove(dish: MenuDish) {
    store?.removeDish(id, dish.id).catch(() => showToast(t("events.menu.removeFailed"), "error"));
  }

  function deleteEvent() {
    store?.remove(id).catch(() => showToast(t("events.menu.deleteFailed"), "error"));
    router.replace("/events");
  }

  const editLink = (className?: string) => (
    <Link href={`/events/${id}/edit`} data-track="events.edit" className={buttonClasses({ variant: "outline", className })}>
      <Pencil aria-hidden className="h-[18px] w-[18px]" />
      {t("events.setup.edit")}
    </Link>
  );
  const addButton = (variant: "outline" | "ghost" = "outline") => (
    <Button variant={variant} trackId="events.add_recipe" onClick={() => setAdding(true)}>
      <Plus aria-hidden className="h-[18px] w-[18px]" />
      {t("events.menu.addOwn")}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={event.name}
        subtitle={`${eventDateText(event.date, language, today)}, ${eventSizeText({ people: event.people, dishes: [] }, t)}`}
        actions={
          empty || finding ? undefined : (
            <div className="flex w-full flex-wrap items-center gap-2">
              <Link href={`/events/${id}/share`} data-track="events.open_share" className={buttonClasses({ variant: "outline" })}>
                <Share2 aria-hidden className="h-[18px] w-[18px]" />
                {/* On a phone the icon says it, so both fit on one line. */}
                <span className="max-sm:sr-only">{t("events.share.title")}</span>
              </Link>
              <Link href={`/events/${id}/list`} data-track="events.open_list" className={buttonClasses({ className: "max-sm:grow" })}>
                <ShoppingCart aria-hidden className="h-[18px] w-[18px] rtl:-scale-x-100" />
                {t("events.list.see")}
              </Link>
            </div>
          )
        }
      />

      {finding ? (
        <Finding event={event} />
      ) : empty && findFailed ? (
        <ErrorState title={t("events.menu.findFailed")} trackId="events.find_error" onRetry={() => void fill(false)} second={addButton("ghost")} />
      ) : empty ? (
        <EmptyState
          icon={<UtensilsCrossed aria-hidden />}
          title={t("events.menu.emptyTitle")}
          body={searched ? t("events.menu.noneFit") : t("events.menu.emptyBody")}
          action={
            searched ? (
              editLink()
            ) : (
              <Button trackId="events.suggest" onClick={() => void fill(false)}>
                <Sparkles aria-hidden className="h-[18px] w-[18px]" />
                {t("events.setup.suggest")}
              </Button>
            )
          }
          second={addButton("ghost")}
        />
      ) : (
        <div className={LAYOUT}>
          <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
            {recipesFailed ? (
              <Notice>
                {t("library.refreshFailed")}{" "}
                <button type="button" data-track="events.recipes_error.retry" onClick={retryRecipes} className="font-semibold underline underline-offset-2">
                  {t("common.retry")}
                </button>
              </Notice>
            ) : null}
            {reading || recipesFailed ? null : <MenuRemarks view={view} />}
          </div>

          <div className="flex min-w-0 flex-col gap-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {view.courses.map(({ course, dishes }) => (
              <section key={course} aria-labelledby={`course-${course}`}>
                <h2 id={`course-${course}`} className="mb-3 text-xl font-bold text-text">
                  {courseName(course, t)}
                </h2>
                <ul className="flex flex-col gap-2.5">
                  {dishes.map((dish) => (
                    <li key={dish.id}>
                      <DishRow
                        dish={dish}
                        gone={isDishGone(dish, event, !reading && !recipesFailed)}
                        judged={!reading && !recipesFailed}
                        busy={busyDishes.has(dish.id)}
                        onSwap={() => void swap(dish)}
                        onRemove={() => remove(dish)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="flex flex-wrap gap-2.5 lg:col-start-2 lg:row-start-2 lg:flex-col lg:items-stretch">
            {short ? (
              <Button variant="secondary" trackId="events.find_more" onClick={() => void fill(false)}>
                <Sparkles aria-hidden className="h-[18px] w-[18px]" />
                {t("events.menu.more")}
              </Button>
            ) : null}
            {addButton()}
            {pickedByPinch ? (
              <Button variant="outline" trackId="events.suggest_again" onClick={() => void fill(true)}>
                <Shuffle aria-hidden className="h-[18px] w-[18px]" />
                {t("events.menu.again")}
              </Button>
            ) : null}
            {editLink()}
            <Button variant="ghost" trackId="events.delete" className="text-danger" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden className="h-[18px] w-[18px]" />
              {t("events.menu.delete")}
            </Button>
          </div>
        </div>
      )}

      <AddDishDialog
        open={adding}
        onOpenChange={setAdding}
        recipes={recipes}
        language={language}
        onAdd={(course, recipe) => {
          store?.add(id, course, recipe, language).catch(() => showToast(t("events.menu.addFailed"), "error"));
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("events.menu.deleteTitle", { name: event.name })}
        description={t("events.menu.deleteBody")}
        confirmLabel={t("common.delete")}
        trackId="events.delete_dialog"
        onConfirm={deleteEvent}
      />
    </>
  );
}

/** What is right with the menu for these guests, and what is worth a look. */
function MenuRemarks({ view }: { view: MenuView }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  return (
    <>
      {view.warnings.length > 0 ? (
        <section aria-labelledby="menu-check" className="rounded-tile bg-warning-soft p-5">
          <h2 id="menu-check" className="font-display text-lg font-bold text-text">
            {t("events.menu.check")}
          </h2>
          <ul className="mt-2.5 flex flex-col gap-2.5">
            {view.warnings.map((warning, index) => (
              <li key={index} className="flex items-start gap-2.5 text-[15px] leading-snug text-text">
                <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                {warningText(warning, t, language)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {view.notes.length > 0 ? (
        <Tile as="section" aria-labelledby="menu-why" className="p-5">
          <h2 id="menu-why" className="text-lg font-bold text-text">
            {t("events.menu.why")}
          </h2>
          <ul className="mt-2.5 flex flex-col gap-2.5">
            {view.notes.map((note, index) => (
              <li key={index} className="flex items-start gap-2.5 text-[15px] leading-snug text-text">
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                {noteText(note, t)}
              </li>
            ))}
          </ul>
        </Tile>
      ) : null}
    </>
  );
}

function DishRow({
  dish,
  gone,
  judged,
  busy,
  onSwap,
  onRemove,
}: {
  dish: MenuDish;
  gone: boolean;
  /** Its recipe and what it contains are known. */
  judged: boolean;
  busy: boolean;
  onSwap: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const photo = dish.candidate?.imageUrl;
  const href = dish.candidate ? (dish.candidate.source === "library" ? `/recipe/${dish.candidate.id}` : `/hub/${dish.candidate.id}`) : null;
  const warnings = judged ? dishWarnings(dish, t) : [];
  return (
    <Tile size="md" aria-busy={busy || undefined} className={cn("flex gap-3 p-2.5 transition-opacity md:gap-4 md:p-3", busy && "opacity-60")}>
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-element md:h-28 md:w-32">
        {photo && photo !== failedPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setFailedPhoto(photo)} className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full w-full place-items-center text-primary-text">
            <CookieMark size={32} />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
        <h3 className="line-clamp-2 text-base leading-snug font-bold text-text md:text-lg">
          {href ? (
            <Link href={href} data-track="events.dish.open" className="underline-offset-4 hover:underline">
              {dish.title}
            </Link>
          ) : (
            dish.title
          )}
        </h3>
        {gone ? <p className="text-sm text-muted">{t("events.menu.gone")}</p> : null}
        {dish.candidate ? <p className="text-sm text-muted">{dishFactsText(dish, t)}</p> : null}
        {judged && dish.diets.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {dish.diets.map((diet) => (
              <li key={diet} className="rounded-full bg-success-soft px-2.5 py-1 text-xs leading-none font-semibold text-success">
                {t(`recipe.variants.${diet}.label`)}
              </li>
            ))}
          </ul>
        ) : null}
        {warnings.map((warning) => (
          <p key={warning.text} className={cn("flex items-start gap-1.5 text-sm leading-snug font-semibold", warning.serious ? "text-danger" : "text-warning")}>
            {warning.serious ? <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> : <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
            {warning.text}
          </p>
        ))}
        <div className="mt-auto flex items-center gap-1 pt-1">
          <Button variant="secondary" size="sm" trackId="events.dish.swap" busy={busy} aria-label={t("events.menu.swapDish", { dish: dish.title })} onClick={onSwap} className="pointer-coarse:h-11">
            {busy ? null : <Shuffle aria-hidden className="h-4 w-4" />}
            {t("events.menu.swap")}
          </Button>
          <IconButton label={t("events.menu.remove", { dish: dish.title })} trackId="events.dish.remove" disabled={busy} icon={<Minus aria-hidden className="h-5 w-5" />} onClick={onRemove} />
        </div>
      </div>
    </Tile>
  );
}

/** While the recipes are looked for: the menu's outline, with as many dishes as were asked for. */
function Finding({ event }: { event: CookEvent }) {
  const { t } = useTranslation();
  return (
    <>
      <p role="status" className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold text-text">
        <Sparkles aria-hidden className="h-[18px] w-[18px] text-primary-text motion-safe:animate-pulse" />
        {t("events.menu.finding")}
      </p>
      <div className={LAYOUT}>
        <div aria-hidden className="flex flex-col gap-7">
          {EVENT_COURSES.filter((course) => event.courses[course] > 0).map((course) => (
            <div key={course}>
              <p className="mb-3 font-display text-xl font-bold text-text">{courseName(course, t)}</p>
              <div className="flex flex-col gap-2.5">
                {Array.from({ length: event.courses[course] }, (_, index) => (
                  <DishOutline key={index} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function DishOutline() {
  return (
    <div className="flex gap-4 rounded-3xl border border-border bg-surface p-2.5 md:p-3">
      <Skeleton className="h-24 w-24 shrink-0 md:h-28 md:w-32" />
      <div className="flex flex-1 flex-col gap-2.5 pt-1">
        <Skeleton className="h-5 w-3/5 rounded-lg" />
        <Skeleton className="h-3.5 w-1/3 rounded-lg" />
        <Skeleton className="mt-auto h-10 w-24 rounded-xl" />
      </div>
    </div>
  );
}

export function EventSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5 pb-1">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <Skeleton className="h-4 w-48 rounded-lg" />
      </div>
      <div className={LAYOUT}>
        <div className="flex flex-col gap-2.5">
          {[0, 1, 2, 3].map((index) => (
            <DishOutline key={index} />
          ))}
        </div>
      </div>
    </SkeletonGroup>
  );
}
