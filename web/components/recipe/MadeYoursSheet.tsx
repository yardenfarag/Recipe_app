"use client";

import { Scale, SlidersHorizontal, Undo2, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import { madeYoursText, type MadeYoursItem, type Swap } from "@shared/lib/madeYours";

import { SwapMoment } from "@/components/recipe/SwapMoment";
import type { ReadingChoices, RecipeDisplay } from "@/components/recipe/types";
import { Button, buttonClasses } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Stepper } from "@/components/ui/Stepper";
import { servingsText } from "@/lib/recipe/servingsText";
import { clampServings, MIN_SERVINGS } from "@/lib/recipe/useServings";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 id={id} className="mb-3 text-base font-bold text-text">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Everything behind the "Made yours" line, each with its way to change it. */
export function MadeYoursSheet({
  open,
  onOpenChange,
  display,
  choices,
  items,
  adapted,
  swaps,
  revert,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  display: RecipeDisplay;
  choices: ReadingChoices;
  items: MadeYoursItem[];
  /** What the adaptation says it did. Null: not adapted, or it didn't say. */
  adapted: { summary: string | null } | null;
  swaps: Swap[];
  revert: { busy: boolean; onRevert: () => void } | null;
}) {
  const { t } = useTranslation();
  const own = Math.max(MIN_SERVINGS, display.recipe.servings);
  const { servings, system } = choices;
  const pantry = items.find((item) => item.kind === "pantry");
  const tweaks = items.filter((item) => item.kind === "tweak");
  const setServings = (next: number) => choices.onServingsChange(clampServings(next, own));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={t("madeYours.title")} description={t("madeYours.sheetIntro")}>
        <div className="flex flex-col gap-6">
          {adapted && (adapted.summary || swaps.length > 0 || revert) ? (
            <Section title={t("madeYours.changesTitle")}>
              <div className="flex flex-col items-start gap-3">
                {swaps.length > 0 ? <SwapMoment swaps={swaps} direction={display.direction} /> : null}
                {adapted.summary ? <p className="text-sm leading-relaxed text-pretty text-muted"><bdi dir="auto" className="block text-start">{adapted.summary}</bdi></p> : null}
                {revert ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-11"
                    trackId="recipe.made_yours.revert"
                    onClick={() => {
                      onOpenChange(false);
                      revert.onRevert();
                    }}
                  >
                    <Undo2 aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
                    {t("recipe.revertOriginal")}
                  </Button>
                ) : null}
              </div>
            </Section>
          ) : null}

          <Section title={t("recipe.servings")}>
            <Stepper
              value={servings}
              onChange={setServings}
              min={MIN_SERVINGS}
              max={clampServings(Infinity, own)}
              label={t("recipe.servings")}
              decreaseLabel={t("recipe.decreaseServings")}
              increaseLabel={t("recipe.increaseServings")}
              spokenValue={t("cookbook.servings", { count: servings })}
              trackId="recipe.made_yours.servings"
            >
              {servingsText(t, servings)}
            </Stepper>
            {servings !== own ? (
              <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                {t("madeYours.servingsOwn", { n: own })}
                <Button variant="link" className="pointer-coarse:min-h-11" trackId="recipe.made_yours.own_servings" onClick={() => setServings(own)}>
                  {t("madeYours.servingsReset", { n: own })}
                </Button>
              </p>
            ) : null}
          </Section>

          <Section title={t("madeYours.amountsTitle")}>
            <SegmentedControl<MeasurementSystem>
              label={t("madeYours.amountsTitle")}
              value={system}
              onChange={choices.onSystemChange}
              options={[
                {
                  value: "original",
                  label: t("measurement.spoons"),
                  title: t("a11y.measureInSpoons"),
                  icon: <UtensilsCrossed aria-hidden className="h-4 w-4" />,
                  trackId: "recipe.made_yours.measurement.original",
                },
                {
                  value: "metric",
                  label: t("measurement.grams"),
                  title: t("a11y.measureInGrams"),
                  icon: <Scale aria-hidden className="h-4 w-4" />,
                  trackId: "recipe.made_yours.measurement.metric",
                },
              ]}
            />
            {system === "metric" ? <p className="mt-2.5 text-sm leading-relaxed text-muted">{t("measurement.metricHint")}</p> : null}
          </Section>

          {pantry ? (
            <Section title={t("madeYours.homeTitle")}>
              <p className="text-[15px] text-text">{t("madeYours.homeHave", { have: pantry.have, total: pantry.total })}</p>
              {pantry.missing.length > 0 ? (
                <p className="mt-1 text-sm leading-relaxed text-muted">{t("madeYours.homeMissing", { items: pantry.missing.join(", ") })}</p>
              ) : null}
            </Section>
          ) : null}

          {tweaks.length > 0 ? (
            <Section title={t("madeYours.notesTitle")}>
              <ul className="flex flex-wrap gap-2">
                {tweaks.map((item) => (
                  <li key={item.tweak.food} className="rounded-full bg-element px-3 py-1.5 text-sm font-medium text-text">
                    {madeYoursText(item, t)}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <div className="border-t border-border pt-5">
            <Link href="/settings/recipe" data-track="recipe.made_yours.edit_kitchen" className={buttonClasses({ variant: "secondary" })}>
              <SlidersHorizontal aria-hidden className="h-4 w-4" />
              {t("madeYours.editKitchen")}
            </Link>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
