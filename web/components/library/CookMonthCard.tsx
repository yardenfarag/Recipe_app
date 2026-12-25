"use client";

import { CalendarHeart, ChevronRight, CookingPot, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  bestWeekText,
  cookMonthCard,
  cookMonthText,
  monthDishes,
  monthName,
  withJustCooked,
  type Cook,
  type CookMonthCard as Card,
  type MonthDish,
} from "@shared/lib/cookMonth";
import { formatCookedDate } from "@shared/lib/formatCookedDate";
import { toPlanDate, weekStartFor } from "@shared/lib/mealPlan/week";
import { recipeCover } from "@shared/lib/recipeCover";
import { fetchCooks, fetchMonthCooks, type MonthRecipe } from "@shared/lib/supabase/cookHistory";
import type { Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { RowsSkeleton } from "@/components/PageSkeletons";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { ErrorState } from "@/components/ui/States";
import { FactTile, tileClasses } from "@/components/ui/Tile";
import { useRecapSeen } from "@/lib/library/useRecapSeen";

/** Coming back to the tab after this long reads the record again. */
const READ_AGAIN_MS = 60 * 60 * 1000;

/**
 * "This month: 8 meals cooked" in the Library (PIN-194), and early in a new month the last one's numbers instead, until
 * they are opened or closed. Nothing shows until something was cooked. Opens the month: its dishes and best week.
 */
export function CookMonthCard({ recipes }: { recipes: Recipe[] }) {
  const { t, i18n } = useTranslation();
  const userId = useAuth().user?.id;
  const [read, setRead] = useState<{ userId: string; cooks: Cook[] } | null>(null);
  const [recapSeen, setRecapSeen] = useRecapSeen(userId);
  const [open, setOpen] = useState(false);
  // What the sheet shows. Kept while it closes, and while the card behind it moves on from the recap.
  const [opened, setOpened] = useState<Card | null>(null);
  const readAt = useRef({ userId: "", at: 0 });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const look = () => {
      const last = readAt.current;
      if (document.visibilityState !== "visible" || (last.userId === userId && Date.now() - last.at < READ_AGAIN_MS)) return;
      // Without an answer there is just no card this time.
      fetchCooks()
        .then((cooks) => {
          if (cancelled) return;
          readAt.current = { userId, at: Date.now() };
          setRead({ userId, cooks });
        })
        .catch(() => undefined);
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", look);
    };
  }, [userId]);

  const cooks = read && read.userId === userId ? withJustCooked(read.cooks, recipes) : null;
  const card = cooks && cookMonthCard(cooks, { today: toPlanDate(new Date()), weekStart: weekStartFor(i18n.language), recapSeen });
  const text = card && cookMonthText(card, t, i18n.language);

  return (
    <>
      {card && text ? (
        <section
          aria-labelledby="cook-month-title"
          data-testid="cook-month"
          className={tileClasses({ className: "relative mt-4 flex min-h-18 items-center gap-3 rounded-[22px] p-3 pe-2 transition-colors hover:bg-element md:mt-5 md:max-w-xl" })}
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-text">
            <CalendarHeart aria-hidden className="h-[22px] w-[22px]" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="cook-month-title" className="text-base leading-snug font-bold text-text">
              <button
                type="button"
                data-track={card.kind === "recap" ? "library.cook_month.open_recap" : "library.cook_month.open"}
                onClick={() => {
                  setOpened(card);
                  setOpen(true);
                  if (card.kind === "recap") setRecapSeen(card.month);
                }}
                className="text-start outline-none after:absolute after:inset-0 after:rounded-[22px] after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-primary focus-visible:after:ring-inset"
              >
                {text.title}
              </button>
            </h2>
            <p className="text-sm leading-snug text-muted">{text.line}</p>
          </div>
          {card.kind === "recap" ? (
            <IconButton
              label={t("cookMonth.hide")}
              trackId="library.cook_month.dismiss_recap"
              icon={<X aria-hidden className="h-5 w-5" />}
              onClick={() => setRecapSeen(card.month)}
              className="relative z-10"
            />
          ) : (
            <ChevronRight aria-hidden className="me-2 h-5 w-5 shrink-0 text-muted rtl:rotate-180" />
          )}
        </section>
      ) : null}
      <Sheet open={open} onOpenChange={setOpen}>
        {opened ? (
          <SheetContent title={opened.kind === "now" ? t("cookMonth.sheetNow") : monthName(opened.month, i18n.language)} testId="cook-month-sheet">
            <MonthDetails card={opened} recipes={recipes} />
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}

function MonthDetails({ card, recipes }: { card: Card; recipes: Recipe[] }) {
  const { t, i18n } = useTranslation();
  const [dishes, setDishes] = useState<MonthDish<MonthRecipe>[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { month } = card;

  const load = useCallback(
    (isCurrent: () => boolean) => {
      fetchMonthCooks(month)
        .then((cooks) => isCurrent() && setDishes(monthDishes(cooks)))
        .catch(() => isCurrent() && setFailed(true));
    },
    [month],
  );
  useEffect(() => {
    let current = true;
    load(() => current);
    return () => {
      current = false;
    };
  }, [load]);

  const best = bestWeekText(card, t, i18n.language);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2">
        <FactTile className="flex-1" value={card.meals} label={t("cookMonth.mealsLabel")} />
        {card.firstTime > 0 ? <FactTile className="flex-1" value={card.firstTime} label={t("cookMonth.firstTimeLabel")} /> : null}
        {card.streak > 0 ? <FactTile className="flex-1" value={card.streak} label={t("cookMonth.streakLabel")} /> : null}
      </div>
      {best ? <p className="text-[15px] text-text">{best}</p> : null}
      {failed ? (
        <ErrorState
          title={t("cookMonth.loadFailed")}
          trackId="cook_month.load_error"
          onRetry={() => {
            setFailed(false);
            load(() => true);
          }}
        />
      ) : dishes == null ? (
        <RowsSkeleton rows={Math.min(card.meals, 5)} label={t("a11y.loading")} />
      ) : (
        <ul className="-mx-2 flex list-none flex-col gap-1">
          {dishes.map((dish) => (
            <li key={dish.recipe?.id ?? "deleted"}>
              <DishRow dish={dish} loaded={recipes.find((recipe) => recipe.id === dish.recipe?.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DishRow({ dish, loaded }: { dish: MonthDish<MonthRecipe>; loaded?: Recipe }) {
  const { t, i18n } = useTranslation();
  // The loaded recipe has the title in the reader's language.
  const recipe = loaded ?? dish.recipe;
  const photo = dish.photo ?? (recipe ? recipeCover(recipe, { preferOwn: true }).url : undefined);
  const date = formatCookedDate(dish.lastCookedAt, i18n.language);
  const row = (
    <>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-2xl bg-element object-cover" />
      ) : (
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-element text-muted">
          <CookingPot aria-hidden className="h-6 w-6" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15px] leading-snug font-semibold text-text">
          <bdi>{recipe ? (loaded?.display_title ?? recipe.title) : t("cookMonth.deleted")}</bdi>
        </span>
        <span className="block text-sm text-muted">{dish.times > 1 ? `${t("recipe.cookedTimes", { count: dish.times })} · ${date}` : date}</span>
      </span>
    </>
  );
  if (!recipe) return <div className="flex items-center gap-3 p-2">{row}</div>;
  return (
    <Link href={`/recipe/${recipe.id}`} data-track="cook_month.recipe" className="flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-element">
      {row}
    </Link>
  );
}
