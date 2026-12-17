"use client";

import { ArrowLeft, Columns2, PawPrint } from "lucide-react";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import { displayIngredientAmount } from "@shared/lib/displayIngredientAmount";
import { ingredientHeadings } from "@shared/lib/ingredientParts";
import { diffIngredients, type IngredientChange } from "@shared/lib/remixDiff";
import type { RemixTake } from "@shared/lib/supabase/transformRecipe";
import type { Ingredient, Instruction } from "@shared/types/recipe";

import type { RecipeDisplay } from "@/components/recipe/types";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Tile, TileBadge, TileLabel } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";

type Side = "original" | "take";

/**
 * One take in full (PIN-204): what changed, then its ingredients, each marked New, Changed or Removed against the
 * recipe as it is now, and its steps. "Compare with the original" puts the recipe beside it: two columns on wide
 * screens (the sheet widens for them), and a switch between the two on phones.
 */
export function RemixTakeDetail({
  take,
  display,
  system,
  notice,
  petNote,
  compare,
  onCompareChange,
  onBack,
}: {
  take: RemixTake;
  display: RecipeDisplay;
  system: MeasurementSystem;
  /** A line under the summary, such as the reminder to check labels. */
  notice?: string;
  /** On a remix for a pet: a small treat, not a meal (PIN-241). */
  petNote?: string;
  compare: boolean;
  onCompareChange: (compare: boolean) => void;
  /** Back to the list of takes; left out when there is only one. */
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const [side, setSide] = useState<Side>("take");
  const changes = useMemo(() => diffIngredients(display.ingredients, take.recipe.ingredients), [display.ingredients, take.recipe.ingredients]);
  const name = take.name.trim();
  const summary = take.summary.trim() || take.recipe.summary;

  return (
    <div className="flex flex-col gap-5">
      {onBack ? (
        <Button variant="link" className="-ms-1 self-start" trackId="recipe.remix.back_to_takes" onClick={onBack}>
          <ArrowLeft aria-hidden className="h-4 w-4 rtl:rotate-180" />
          {t("recipe.remixBackToTakes")}
        </Button>
      ) : null}

      <div className="flex flex-col gap-3">
        {name ? (
          <h3 dir={display.direction} className="font-display text-2xl leading-tight font-bold text-text">
            {name}
          </h3>
        ) : null}
        <div className="rounded-2xl bg-primary-soft px-4 py-4">
          <TileLabel as="h4" className="text-primary-text">
            {t("recipe.remixWhatChanged")}
          </TileLabel>
          <p dir={display.direction} className="mt-1.5 text-[15px] leading-relaxed text-text">
            {summary}
          </p>
        </div>
        {notice ? <p className="text-xs leading-5 text-muted">{notice}</p> : null}
        {petNote ? (
          <p className="flex items-start gap-2 text-sm leading-relaxed text-text">
            <PawPrint aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
            {petNote}
          </p>
        ) : null}
      </div>

      <Button
        variant="outline"
        size="sm"
        // Lit while comparing, like a chip that is on.
        className="self-start aria-pressed:border-transparent aria-pressed:bg-primary-soft aria-pressed:text-primary-text"
        aria-pressed={compare}
        trackId="recipe.remix.compare"
        onClick={() => onCompareChange(!compare)}
      >
        <Columns2 aria-hidden className="h-4 w-4" />
        {t("recipe.remixCompareOriginal")}
      </Button>

      {compare ? (
        <div className="flex flex-col gap-4">
          <SegmentedControl
            className="md:hidden"
            fullWidth
            label={t("recipe.remixCompareOriginal")}
            value={side}
            onChange={setSide}
            options={[
              { value: "original", label: t("recipe.remixOriginal"), trackId: "recipe.remix.compare_original" },
              { value: "take", label: t("recipe.remixThisTake"), trackId: "recipe.remix.compare_take" },
            ]}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Column
              label={t("recipe.remixOriginal")}
              className={side === "original" ? undefined : "hidden md:flex"}
              display={display}
              ingredients={<OriginalIngredients ingredients={display.ingredients} display={display} system={system} />}
              steps={display.instructions}
            />
            <Column
              label={t("recipe.remixThisTake")}
              className={side === "take" ? undefined : "hidden md:flex"}
              display={display}
              ingredients={<TakeIngredients changes={changes} display={display} system={system} />}
              steps={take.recipe.instructions}
            />
          </div>
        </div>
      ) : (
        <Column display={display} ingredients={<TakeIngredients changes={changes} display={display} system={system} />} steps={take.recipe.instructions} />
      )}
    </div>
  );
}

/** One recipe's ingredients and steps, on a tile. `label` names the side when two are compared. */
function Column({
  label,
  display,
  ingredients,
  steps,
  className,
}: {
  label?: string;
  display: RecipeDisplay;
  ingredients: ReactNode;
  steps: Instruction[];
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Tile as="section" size="md" aria-label={label} className={cn("flex min-w-0 flex-col gap-5 p-4 sm:p-5", className)}>
      {label ? <TileLabel className="hidden md:block">{label}</TileLabel> : null}
      <div>
        <h4 className="font-display text-lg font-bold text-text">{t("recipe.ingredients")}</h4>
        <div className="mt-2">{ingredients}</div>
      </div>
      <div>
        <h4 className="font-display text-lg font-bold text-text">{t("recipe.instructions")}</h4>
        <ol dir={display.direction} lang={display.contentLanguage ?? undefined} className="mt-2 flex flex-col gap-3">
          {steps.map((step, index) => (
            <li key={`${index}-${step.step}`} className="flex gap-3 text-[15px] leading-relaxed text-text">
              <span aria-hidden className="w-5 shrink-0 font-display font-bold text-primary-text tabular-nums">
                {index + 1}
              </span>
              <span className="min-w-0">{step.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </Tile>
  );
}

function useAmount(display: RecipeDisplay, system: MeasurementSystem) {
  const { units } = useUnitSystem();
  return (ingredient: Ingredient) => displayIngredientAmount(ingredient, { system, language: display.unitLanguage, units });
}

function OriginalIngredients({ ingredients, display, system }: { ingredients: Ingredient[]; display: RecipeDisplay; system: MeasurementSystem }) {
  const amount = useAmount(display, system);
  const headings = ingredientHeadings(ingredients);
  return (
    <ul dir={display.direction} lang={display.contentLanguage ?? undefined} className="flex flex-col divide-y divide-border">
      {ingredients.map((ingredient, index) => (
        <Fragment key={`${index}-${ingredient.name}`}>
          <PartHeading text={headings[index]} />
          <li className="py-2 text-[15px] leading-snug text-text">
            <IngredientText amount={amount(ingredient)} name={ingredient.name} />
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

const BADGE: Record<Exclude<IngredientChange["kind"], "same">, { key: string; className?: string }> = {
  added: { key: "recipe.remixAdded", className: "bg-accent-soft text-accent-text" },
  changed: { key: "recipe.remixChanged" },
  removed: { key: "recipe.remixRemoved", className: "bg-element text-muted" },
};

/** The take's ingredients in its order, marked against the recipe now, then the ones it drops. */
function TakeIngredients({ changes, display, system }: { changes: IngredientChange[]; display: RecipeDisplay; system: MeasurementSystem }) {
  const { t } = useTranslation();
  const amount = useAmount(display, system);
  // The ones it drops come last, after every part, so they have no heading.
  const headings = ingredientHeadings(changes.filter((change) => change.kind !== "removed").map((change) => change.ingredient));
  return (
    <ul dir={display.direction} lang={display.contentLanguage ?? undefined} className="flex flex-col divide-y divide-border">
      {changes.map((change, index) => {
        const badge = change.kind === "same" ? null : BADGE[change.kind];
        const removed = change.kind === "removed";
        return (
          <Fragment key={`${index}-${change.kind}-${change.ingredient.name}`}>
          <PartHeading text={headings[index]} />
          <li
            data-change={change.kind}
            className="flex items-start justify-between gap-3 py-2 text-[15px] leading-snug"
          >
            <span className={cn("min-w-0", removed ? "text-muted line-through" : "text-text")}>
              {change.kind === "changed" && amount(change.before) ? <s className="me-1.5 text-muted">{amount(change.before)}</s> : null}
              <IngredientText amount={amount(change.ingredient)} name={change.ingredient.name} />
            </span>
            {badge ? (
              <TileBadge className={cn("shrink-0 px-2 py-1 text-[11px]", badge.className)}>{t(badge.key)}</TileBadge>
            ) : null}
          </li>
          </Fragment>
        );
      })}
    </ul>
  );
}

/** The heading of a part of the recipe ("For the sauce"), above its first ingredient. */
function PartHeading({ text }: { text: string | null | undefined }) {
  return text ? (
    <li className="pt-4 pb-2 text-sm font-bold text-text first:pt-1">
      <bdi>{text}</bdi>
    </li>
  ) : null;
}

function IngredientText({ amount, name }: { amount: string; name: string }) {
  return (
    <>
      {amount ? <span className="me-1.5 font-semibold">{amount}</span> : null}
      {name}
    </>
  );
}
