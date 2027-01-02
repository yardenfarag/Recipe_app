"use client";

import { CalendarDays, ChevronsLeftRight, ChevronsRightLeft, ShoppingCart, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { translatedIngredientNames } from "@shared/lib/cachedTranslation";
import { planningWeeks, plannableDays, toPlanDate, weekStartFor, defaultPlanWeek, isPlannableWeek } from "@shared/lib/mealPlan/week";
import { showToast } from "@shared/lib/toast";
import { PLAN_MEALS, type MealPlanEntry, type PlanMeal } from "@shared/types/mealPlan";

import { useLanguage } from "@/components/LanguageProvider";
import { PlanSkeleton } from "@/components/PageSkeletons";
import { MealCard, reasonText } from "@/components/plan/MealCard";
import { PlanMyWeekDialog } from "@/components/plan/PlanMyWeekDialog";
import { SendWeekDialog } from "@/components/plan/SendWeekDialog";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import { haveCount, slotKey } from "@/lib/plan/planModel";
import { usePlan } from "@/lib/plan/usePlan";

type View = "week" | "days";

/** The whole week fits from Tailwind's `xl` (80rem); narrower screens go day by day. */
const WIDE = "(min-width: 80rem)";
function subscribeWide(listener: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** The whole week's columns, in rem: a past day is folded up until it is opened (PIN-262). */
const COLUMN = { meal: 5.5, past: 4, day: 8, gap: 0.625 } as const;

/** A plan day ("2026-11-27") as a Date at local noon, for formatting. */
function asDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * The meal plan (PIN-77): this week or next, every day's meals, filled by "Plan my week" from the cook's recipes
 * and the Hub. A meal can be locked, swapped for another recipe, marked cooked or removed; "Send to list" puts what
 * the week still needs on the shopping list. Wide screens show the whole week at once, with past days folded up into
 * narrow columns that open with a click; narrower screens go day by day.
 */
export function PlanPage() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const today = toPlanDate(new Date());
  const weekStart = weekStartFor(language);
  const { thisWeek, nextWeek } = planningWeeks(today, weekStart);
  // `/plan?send=1` is "Add from this week's plan" on the empty shopping list. Read from the router: on the way here
  // from another page `window.location` is still that page's.
  const params = useSearchParams();
  const [toSend, setToSend] = useState(() => params.has("send"));
  const [which, setWhich] = useState<"this" | "next">(() =>
    // This week, also on the days the page would open on the next one.
    toSend || defaultPlanWeek(today, weekStart).start === thisWeek.start ? "this" : "next",
  );
  const week = which === "this" ? thisWeek : nextWeek;
  const plan = usePlan(week);
  const [view, setView] = useState<View>("week");
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
  const showWeek = wide && view === "week";
  /** Past days the cook opened in the whole week. */
  const [openedDays, setOpenedDays] = useState<ReadonlySet<string>>(new Set());
  const [fillOpen, setFillOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  /** Meals still being picked. */
  const [busySlots, setBusySlots] = useState<ReadonlySet<string>>(new Set());

  // Sent from the list: open "Send to list" once the week is in. A week with nothing left to cook has nothing to send,
  // and an empty one already offers to fill it.
  const ready = !plan.loading && !plan.failed;
  const hasMealsToCook = (plan.entries ?? []).some((entry) => entry.date >= today && !entry.leftoverOf && !entry.cookedAt);
  useEffect(() => {
    if (!ready || !toSend) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("send");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    // Opening what the address asked for is the point of this effect; it runs once.
    /* eslint-disable react-hooks/set-state-in-effect */
    setToSend(false);
    if (hasMealsToCook) setSendOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [ready, toSend, hasMealsToCook]);

  const weekdayFormat = useMemo(() => new Intl.DateTimeFormat(language, { weekday: "short" }), [language]);
  const dayFormat = useMemo(() => new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }), [language]);
  const longDayFormat = useMemo(() => new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long" }), [language]);
  const dayName = useCallback((day: string) => weekdayFormat.format(asDate(day)), [weekdayFormat]);
  const dayLabel = useCallback((day: string) => `${weekdayFormat.format(asDate(day))} ${asDate(day).getDate()}`, [weekdayFormat]);

  const entries = useMemo(() => plan.entries ?? [], [plan.entries]);
  const byKey = useMemo(() => new Map(entries.map((entry) => [slotKey(entry.date, entry.meal), entry])), [entries]);
  const isFolded = (day: string) => day < today && !openedDays.has(day);
  // A day never grows much wider than its photo looks good at, also when it is the only one left.
  const weekColumns = [`${COLUMN.meal}rem`, ...week.days.map((day) => (isFolded(day) ? `${COLUMN.past}rem` : "minmax(0, 20rem)"))].join(" ");
  const weekMinWidth = week.days.reduce<number>((width, day) => width + COLUMN.gap + (isFolded(day) ? COLUMN.past : COLUMN.day), COLUMN.meal);
  const editable = isPlannableWeek(week.start, today, weekStart);
  const openDays = editable ? plannableDays(week, today) : [];

  // The meals shown each day: the ones the cook plans, plus any meal that already has something in it.
  const shownMeals: PlanMeal[] = useMemo(() => {
    const wanted = new Set<PlanMeal>(plan.mealsOfDay());
    for (const entry of entries) wanted.add(entry.meal);
    return PLAN_MEALS.filter((meal) => wanted.has(meal));
    // The meals depend on the cook's choices; `plan.mealsOfDay` is a new function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, plan.prefs]);

  const following = useMemo(() => {
    const profile = plan.profile;
    if (!profile) return [];
    return [
      ...profile.diets.map((diet) => ({ label: t(`recipe.variants.${diet}.label`), allergy: false })),
      ...profile.allergies.map((key) => ({ label: t(`avoid.allergens.${key}`), allergy: true })),
      ...profile.otherAllergies.map((item) => ({ label: item, allergy: true })),
    ];
  }, [plan.profile, t]);

  /** Shows at once; put back with a message if saving fails (PIN-199). */
  function save(change: Promise<unknown>) {
    change.catch(() => showToast(t("plan.saveFailed"), "error"));
  }

  /** A new recipe for a meal: busy until it is on screen, which is at once unless it comes from the Hub. */
  function pick(key: string, run: (shown: () => void) => Promise<unknown>) {
    const shown = () => setBusySlots((busy) => new Set([...busy].filter((other) => other !== key)));
    setBusySlots((busy) => new Set(busy).add(key));
    save(run(shown).finally(shown));
  }

  function toggleDay(day: string) {
    setOpenedDays((opened) => (opened.has(day) ? new Set([...opened].filter((other) => other !== day)) : new Set(opened).add(day)));
  }

  function card(day: string, meal: PlanMeal, layout: "week" | "row" | "narrow") {
    const entry = byKey.get(slotKey(day, meal)) ?? null;
    const recipe = entry ? plan.recipeFor(entry) : null;
    const key = slotKey(day, meal);
    const readOnly = !editable || day < today;
    let have: string | null = null;
    if (recipe && entry && !entry.leftoverOf && plan.homeNames.length > 0) {
      const count = haveCount((recipe.ingredients ?? []).map((ing) => ing.name), plan.homeNames, translatedIngredientNames(recipe, language));
      // "You have 0 of 3" says nothing; only what is at home is worth a line.
      if (count.total > 0 && count.have > 0) have = count.have === count.total ? t("plan.haveAll") : t("plan.have", count);
    }
    const leftoverSource = entry?.leftoverOf ? entries.find((row) => row.id === entry.leftoverOf) : null;
    const note = leftoverSource
      ? t(meal === "snack_am" || meal === "snack_pm" ? "plan.reason.batch" : "plan.reason.leftovers", { day: dayName(leftoverSource.date) })
      : reasonText(plan.reasons[key], t, dayName);
    return (
      <MealCard
        key={key}
        meal={meal}
        entry={entry}
        recipe={recipe}
        note={note}
        have={have}
        layout={layout}
        tonight={day === today && meal === "dinner" && entry != null && !entry.leftoverOf}
        readOnly={readOnly}
        busy={busySlots.has(key)}
        onLock={() => entry && save(plan.change(entry, { locked: !entry.locked }))}
        onShuffle={() => entry && pick(key, (shown) => plan.shuffle(entry, shown))}
        onCooked={() => entry && save(plan.change(entry, { cookedAt: entry.cookedAt ? null : new Date().toISOString() }))}
        onRemove={() => entry && save(plan.remove(entry))}
        onFill={() =>
          pick(key, (shown) =>
            plan.fill(
              { days: [day], meals: [meal], mode: "fill", useHub: plan.prefs.useHub, leftovers: false, adjust: {} },
              { onlySlot: { date: day, meal }, onShown: shown },
            ),
          )
        }
      />
    );
  }

  // An empty week has one thing to do, and its button is in the middle of the page.
  const emptyWeek = ready && editable && entries.length === 0;

  const header = (
    <PageHeader
      title={which === "this" ? t("plan.title") : t("plan.nextWeekTitle")}
      tabTitle={t("plan.tabTitle")}
      subtitle={t("plan.range", { from: dayFormat.format(asDate(week.days[0])), to: dayFormat.format(asDate(week.days[6])) })}
      actions={
        emptyWeek ? undefined : <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <Button variant="outline" trackId="plan.open_fill" disabled={plan.loading || openDays.length === 0} onClick={() => setFillOpen(true)}>
              <Sparkles aria-hidden className="h-[18px] w-[18px]" />
              {t("plan.planMyWeek")}
            </Button>
          ) : null}
          <Button trackId="plan.open_send" disabled={!hasMealsToCook} onClick={() => setSendOpen(true)}>
            <ShoppingCart aria-hidden className="h-[18px] w-[18px] rtl:-scale-x-100" />
            {t("plan.sendToList")}
          </Button>
        </div>
      }
    />
  );

  if (plan.failed) {
    return (
      <>
        {header}
        <ErrorState title={t("plan.loadFailed")} trackId="plan.load_error" onRetry={() => void plan.reload()} />
      </>
    );
  }

  if (plan.loading) {
    return (
      <>
        {header}
        <PlanSkeleton view={showWeek ? "week" : "days"} columns={weekColumns} />
      </>
    );
  }

  return (
    <>
      {header}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl<"this" | "next">
          label={t("plan.weekLabel")}
          size="sm"
          value={which}
          onChange={setWhich}
          options={[
            { value: "this", label: t("plan.thisWeek"), trackId: "plan.week.this" },
            { value: "next", label: t("plan.nextWeek"), trackId: "plan.week.next" },
          ]}
        />
        {wide ? (
          <SegmentedControl<View>
            label={t("plan.viewLabel")}
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "week", label: t("plan.viewWeek"), trackId: "plan.view.week" },
              { value: "days", label: t("plan.viewDays"), trackId: "plan.view.days" },
            ]}
          />
        ) : null}
      </div>

      {emptyWeek ? (
        <EmptyState
          className="mb-6"
          icon={<CalendarDays aria-hidden className="h-7 w-7" />}
          title={t("plan.emptyTitle")}
          body={t("plan.emptyBody")}
          action={
            <Button trackId="plan.empty.plan" onClick={() => setFillOpen(true)}>
              <Sparkles aria-hidden className="h-[18px] w-[18px]" />
              {t("plan.planMyWeek")}
            </Button>
          }
        />
      ) : null}

      {/* Whole week: wide screens only. */}
      {showWeek ? (
        <div className="overflow-x-auto pb-2">
          {/* Every cell has its place, because a folded day's button lies over its whole column. */}
          <div className="grid gap-2.5" style={{ gridTemplateColumns: weekColumns, minWidth: `${weekMinWidth}rem` }}>
            {week.days.map((day, index) => (
              <DayHeading
                key={day}
                when={day < today ? "past" : day === today ? "today" : "ahead"}
                weekday={weekdayFormat.format(asDate(day))}
                date={asDate(day).getDate()}
                fullName={longDayFormat.format(asDate(day))}
                open={!isFolded(day)}
                onToggle={() => toggleDay(day)}
                column={index + 2}
                rows={shownMeals.length + 1}
              />
            ))}
            {shownMeals.map((meal, row) => (
              <Fragment key={meal}>
                <div className="flex items-center text-[15px] font-semibold text-text font-display" style={{ gridColumn: 1, gridRow: row + 2 }}>
                  {t(`plan.meals.${meal}`)}
                </div>
                {week.days.map((day, index) => (
                  <div key={day} className="min-w-0" style={{ gridColumn: index + 2, gridRow: row + 2 }}>
                    {card(day, meal, isFolded(day) ? "narrow" : "week")}
                  </div>
                ))}
              </Fragment>
            ))}
          </div>
        </div>
      ) : (
        /* Day by day: always on narrower screens, or when chosen. */
        <div className="flex flex-col gap-4">
          {week.days.filter((day) => day >= today || entries.some((entry) => entry.date === day)).map((day) => (
            <section key={day} aria-label={longDayFormat.format(asDate(day))} className={cn("flex flex-col gap-2", day < today && "opacity-80")}>
              <h2 className="flex items-baseline gap-2 text-lg font-bold">
                {longDayFormat.format(asDate(day))}
                {day === today ? <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-on-primary">{t("plan.today")}</span> : null}
              </h2>
              <div className="grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">{shownMeals.map((meal) => card(day, meal, "row"))}</div>
            </section>
          ))}
        </div>
      )}

      <PlanMyWeekDialog
        open={fillOpen}
        onOpenChange={setFillOpen}
        days={openDays}
        dayLabel={dayLabel}
        prefs={plan.prefs}
        following={following}
        libraryStatus={plan.libraryStatus}
        hasMeals={entries.some((entry) => openDays.includes(entry.date))}
        onSavePrefs={plan.savePrefs}
        onFill={plan.fill}
      />
      <SendWeekDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        entries={entries.filter((entry: MealPlanEntry) => entry.date >= today)}
        recipeFor={plan.recipeFor}
        dayLabel={dayLabel}
      />
    </>
  );
}

/**
 * The top of a day's column in the whole week. A past day's is a button that folds the day up or opens it; folded, it
 * lies over the whole narrow column, so a click anywhere on the day opens it and it is one stop for the keyboard.
 */
function DayHeading({
  when,
  weekday,
  date,
  fullName,
  open,
  onToggle,
  column,
  rows,
}: {
  when: "past" | "today" | "ahead";
  weekday: string;
  date: number;
  fullName: string;
  open: boolean;
  onToggle: () => void;
  column: number;
  /** How many rows the week has, this one included. */
  rows: number;
}) {
  const { t } = useTranslation();
  if (when === "past") {
    const Icon = open ? ChevronsRightLeft : ChevronsLeftRight;
    return (
      <button
        type="button"
        aria-expanded={open}
        aria-label={fullName}
        title={fullName}
        data-track={open ? "plan.day.close" : "plan.day.open"}
        onClick={onToggle}
        style={{ gridColumn: column, gridRow: open ? 1 : `1 / span ${rows}` }}
        className={cn("z-10 flex min-w-0 flex-col rounded-card text-muted transition-colors hover:text-text", open ? "hover:bg-element" : "hover:bg-text/10")}
      >
        <span className={cn("flex h-12 w-full min-w-0 shrink-0 items-center", open ? "justify-between px-3" : "flex-col justify-center px-1")}>
          <span className={cn("flex max-w-full min-w-0", open ? "items-baseline gap-1.5" : "flex-col items-center")}>
            <span className={cn("max-w-full truncate font-semibold", open ? "text-[13px]" : "text-[11px] leading-4")}>{weekday}</span>
            <span className="flex items-center gap-1">
              <span className="font-display text-lg leading-6 font-bold">{date}</span>
              {open ? null : <Icon aria-hidden className="h-3.5 w-3.5" />}
            </span>
          </span>
          {open ? <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" /> : null}
        </span>
      </button>
    );
  }
  return (
    <div
      style={{ gridColumn: column, gridRow: 1 }}
      className={cn("flex h-12 items-center justify-between rounded-2xl px-3", when === "today" ? "bg-primary text-on-primary" : "bg-element text-text")}
    >
      <span className="flex items-baseline gap-1.5">
        <span className="text-[13px] font-semibold">{weekday}</span>
        <span className="font-display text-lg font-bold">{date}</span>
      </span>
      {when === "today" ? <span className="text-[11px] font-semibold">{t("plan.today")}</span> : null}
    </div>
  );
}
