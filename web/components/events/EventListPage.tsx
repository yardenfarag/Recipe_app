"use client";

import { ArrowLeft, Check, ListChecks } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { resolveCulinaryLanguage } from "@shared/lib/culinaryUnits";
import { dishesToList, listText, shoppingDishes } from "@shared/lib/events/eventView";
import { eventShopping, shoppingAmountText, type ShoppingLine } from "@shared/lib/events/shopping";
import { SHOPPING_AISLE_ORDER } from "@shared/lib/shoppingAisles";
import { fetchCardIngredients } from "@shared/lib/supabase/events";
import { showToast } from "@shared/lib/toast";
import type { Ingredient } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { EventMissing } from "@/components/events/EventSetupPages";
import { useLanguage } from "@/components/LanguageProvider";
import { ShoppingListSkeleton } from "@/components/PageSkeletons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tile, TileLabel } from "@/components/ui/Tile";
import { captureEventListMade } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { useEvent } from "@/lib/events/useEvents";
import { useHousehold } from "@/lib/household/HouseholdProvider";
import { addToShoppingList } from "@/lib/list/shoppingListSync";
import { useHomeNames } from "@/lib/pantry/useHomeNames";
import { useMeasurementSystem } from "@/lib/recipe/useMeasurementSystem";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";

/**
 * Everything to buy for an event (PIN-223): one line per ingredient, at the amounts the guests need, by aisle. What is
 * at home is set apart and unticked, with how much the menu takes, to check there is enough. Dishes already sent to
 * the shopping list are left out, so nothing lands on it twice. When more guests come later, only the difference shows.
 */
export function EventListPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { language } = useLanguage();
  const { system } = useMeasurementSystem();
  const { units } = useUnitSystem();
  const { household } = useHousehold();
  const { store, event, loading, failed, retry, view, cards, recipes, reading, recipesFailed, retryRecipes } = useEvent(id);
  const home = useHomeNames(true);

  // The Hub recipes' ingredients in the app language.
  const cardIds = view.dishes.flatMap((dish) => (dish.candidate?.source === "hub" ? [dish.candidate.id] : []));
  const cardKey = `${language}|${[...new Set(cardIds)].sort().join()}`;
  const [translated, setTranslated] = useState<{ key: string; rows: Record<string, Ingredient[]> } | null>(null);
  useEffect(() => {
    if (reading) return;
    let cancelled = false;
    const [inLanguage, ids] = cardKey.split("|");
    void fetchCardIngredients(ids ? ids.split(",") : [], inLanguage).then((rows) => !cancelled && setTranslated({ key: cardKey, rows }));
    return () => {
      cancelled = true;
    };
  }, [cardKey, reading]);

  const [showAll, setShowAll] = useState(false);
  const listed = useMemo(() => new Set(view.dishes.filter((dish) => dish.listedAt).map((dish) => dish.id)), [view.dishes]);
  const ready = !reading && translated?.key === cardKey && (home.names != null || home.failed);
  const { lines, missing, buying } = useMemo(() => {
    if (!ready) return { lines: [], missing: [], buying: [] };
    const all = shoppingDishes(view, { recipes, cards, cardIngredients: translated?.rows ?? {}, language });
    const wanted = dishesToList(view, all.dishes, showAll);
    return { buying: wanted, lines: eventShopping(wanted, { homeNames: home.names ?? [], system, units }), missing: all.missing };
  }, [cards, home.names, language, ready, recipes, showAll, system, translated, units, view]);

  /** Lines the host changed: ticked off what's not needed, or ticked something at home there isn't enough of. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const ticked = (line: ShoppingLine) => line.atHome === flipped.has(line.key);
  const toggle = (line: ShoppingLine) =>
    setFlipped((current) => {
      const next = new Set(current);
      if (!next.delete(line.key)) next.add(line.key);
      return next;
    });
  const chosen = lines.filter(ticked);
  const [asking, setAsking] = useState(false);

  const back = (
    <Link href={`/events/${id}`} data-track="events.list.back" className={buttonClasses({ variant: "ghost", size: "sm", className: "-ms-3 mb-2 w-fit" })}>
      <ArrowLeft aria-hidden className="h-[18px] w-[18px] rtl:rotate-180" />
      <bdi>{event?.name ?? t("events.title")}</bdi>
    </Link>
  );
  if (failed) {
    return (
      <>
        <PageHeader title={t("events.list.title")} />
        <ErrorState title={t("events.loadFailed")} trackId="events.load_error" onRetry={retry} />
      </>
    );
  }
  if (!loading && !event) return <EventMissing />;

  async function add() {
    if (!user || !store) return;
    const items = chosen.flatMap((line) => line.items);
    const going = new Set(buying.map((dish) => dish.id));
    const times = Object.fromEntries(view.dishes.flatMap((dish) => (going.has(dish.id) ? [[dish.id, dish.amount.times]] : [])));
    try {
      await addToShoppingList(user.id, items, "merge");
    } catch {
      showToast(t("events.list.failed"), "error");
      return;
    }
    showToast(t("events.list.done"));
    captureEventListMade({ items: items.length });
    setShowAll(false);
    setFlipped(new Set());
    // At worst the page offers these dishes again.
    store.markListed(id, times).catch(() => undefined);
  }

  const allListed = ready && !showAll && listed.size > 0 && buying.length === 0;
  const text = (line: ShoppingLine) => shoppingAmountText(line, resolveCulinaryLanguage(language, language));
  const toBuy = lines.filter((line) => !line.atHome);
  const atHome = lines.filter((line) => line.atHome);

  return (
    <>
      {back}
      <PageHeader
        title={t("events.list.title")}
        subtitle={event && !allListed ? t("events.list.hint", { people: t("events.people", { count: event.people }) }) : undefined}
      />
      {recipesFailed ? (
        <ErrorState title={t("events.list.loadFailed")} trackId="events.list.load_error" onRetry={retryRecipes} />
      ) : loading || !ready ? (
        <ShoppingListSkeleton />
      ) : view.dishes.length === 0 ? (
        <EmptyState
          icon={<ListChecks aria-hidden />}
          title={t("events.menu.emptyTitle")}
          body={t("events.menu.emptyBody")}
          action={
            <Link href={`/events/${id}`} data-track="events.list.to_menu" className={buttonClasses({})}>
              {t("common.back")}
            </Link>
          }
        />
      ) : allListed ? (
        <EmptyState
          icon={<Check aria-hidden />}
          title={t("events.list.onList")}
          action={
            <Link href="/list" data-track="events.list.open" className={buttonClasses({})}>
              {t("events.list.open")}
            </Link>
          }
          second={
            <Button variant="ghost" trackId="events.list.show_all" onClick={() => setShowAll(true)}>
              {t("events.list.showAll")}
            </Button>
          }
        />
      ) : (
        <>
          {!showAll && listed.size > 0 ? (
            <p className="mb-4 flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
              {t("events.list.onlyNew")}
              <Button variant="link" trackId="events.list.show_all" onClick={() => setShowAll(true)}>
                {t("events.list.showAll")}
              </Button>
            </p>
          ) : null}
          {missing.length > 0 ? <p className="mb-4 text-[15px] font-medium text-warning">{t("events.list.missing", { dishes: listText(missing, language) })}</p> : null}
          {/* Aisles side by side on a wide screen, each kept whole. */}
          <div className="gap-4 lg:columns-2 xl:columns-3">
            {SHOPPING_AISLE_ORDER.map((aisle) => {
              const rows = toBuy.filter((line) => line.aisle === aisle);
              return rows.length > 0 ? <Group key={aisle} title={t(`list.aisles.${aisle}`)} lines={rows} ticked={ticked} onToggle={toggle} amountText={text} /> : null;
            })}
            {atHome.length > 0 ? <Group title={t("events.list.home")} hint={t("events.list.homeHint")} lines={atHome} ticked={ticked} onToggle={toggle} amountText={text} /> : null}
          </div>
          <div className="sticky bottom-24 z-10 mt-2 flex justify-end md:bottom-4">
            <Button size="lg" trackId="events.list.add" disabled={chosen.length === 0} onClick={() => setAsking(true)} className="shadow-lift max-sm:w-full">
              {t("events.list.add", { count: chosen.length })}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("events.list.confirmTitle")}
        description={[
          (household?.members.length ?? 0) > 1 ? t("events.list.confirmShared") : t("events.list.confirmBody"),
          showAll && listed.size > 0 ? t("events.list.confirmAgain") : null,
        ]
          .filter(Boolean)
          .join(" ")}
        confirmLabel={t("events.list.add", { count: chosen.length })}
        confirmVariant="primary"
        trackId="events.list.add_dialog"
        onConfirm={add}
      />
    </>
  );
}

function Group({
  title,
  hint,
  lines,
  ticked,
  onToggle,
  amountText,
}: {
  title: string;
  hint?: string;
  lines: ShoppingLine[];
  ticked: (line: ShoppingLine) => boolean;
  onToggle: (line: ShoppingLine) => void;
  amountText: (line: ShoppingLine) => string;
}) {
  const headingId = useId();
  return (
    <Tile as="section" aria-labelledby={headingId} className="mb-4 break-inside-avoid p-2 sm:p-3">
      <TileLabel as="h2" id={headingId} className="px-3 pt-2 pb-1">
        {title}
      </TileLabel>
      {hint ? <p className="px-3 pb-1 text-sm text-muted">{hint}</p> : null}
      <ul>
        {lines.map((line) => {
          const on = ticked(line);
          const amount = amountText(line);
          return (
            <li key={line.key}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                data-track="events.list.item"
                onClick={() => onToggle(line)}
                className="flex min-h-12 w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-start transition-colors hover:bg-element active:bg-selected"
              >
                <span aria-hidden className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2", on ? "border-primary bg-primary text-on-primary" : "border-muted/60")}>
                  {on ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-base font-medium [overflow-wrap:anywhere]", on ? "text-text" : "text-muted")}>{line.name}</span>
                  <span className="block text-[13px] leading-snug text-muted">{line.dishes.join(", ")}</span>
                </span>
                {amount ? (
                  <span dir="auto" className="max-w-[45%] shrink-0 pt-0.5 text-end text-sm font-semibold text-text tabular-nums">
                    {amount}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}
