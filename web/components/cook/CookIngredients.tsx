"use client";

import { Fragment, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { groupByHeading, repeatAmount } from "@shared/lib/ingredientParts";
import { recipeHasSource } from "@shared/lib/recipeOrigin";

import { AlsoIn, AvoidFlag } from "@/components/recipe/IngredientsPanel";
import type { AvoidMatches, ReadingChoices, RecipeDisplay } from "@/components/recipe/types";
import { cn } from "@/lib/cn";
import { amountDirection, ingredientRows } from "@/lib/recipe/ingredientRows";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";

/**
 * The ingredients inside cook mode (PIN-260): the rows of the page's card (IngredientsPanel), at the same servings and
 * units, in type to read from across the counter. Only to look at: no tick boxes and no Swap, so nothing in the recipe
 * changes under someone cooking from it.
 */
export function CookIngredients({ display, choices, avoid }: { display: RecipeDisplay; choices: ReadingChoices; avoid: AvoidMatches | null }) {
  const { t } = useTranslation();
  const groupId = useId();
  const { units } = useUnitSystem();
  const { recipe, ingredients, unitLanguage, direction } = display;
  const { rows, hasUnknownAmounts, hasGuessedAmounts } = useMemo(
    () => ingredientRows({ ingredients, recipeServings: recipe.servings, servings: choices.servings, system: choices.system, unitLanguage, avoid, units }),
    [ingredients, recipe.servings, choices.servings, choices.system, unitLanguage, avoid, units],
  );
  const groups = groupByHeading(rows, rows.map((row) => row.heading));

  return (
    <>
      <div dir={direction} lang={display.contentLanguage ?? undefined} className="grid grid-cols-[fit-content(9rem)_minmax(0,1fr)] gap-x-4">
        {groups.map((group, groupIndex) => (
          <Fragment key={groupIndex}>
            {group.heading ? (
              <h3 id={`${groupId}-${groupIndex}`} className={cn("col-span-full border-b border-border pb-2 text-xl font-bold text-text", groupIndex > 0 && "mt-7")}>
                <bdi>{group.heading}</bdi>
              </h3>
            ) : null}
            <ul aria-labelledby={group.heading ? `${groupId}-${groupIndex}` : undefined} className="col-span-full grid grid-cols-subgrid">
              {group.rows
                .filter(({ row }) => row.repeatOf === null)
                .map(({ row, index }) => (
                  <li key={row.key} className="col-span-full grid grid-cols-subgrid items-baseline border-b border-border py-3 text-xl leading-7 last:border-b-0">
                    <span className={cn("text-start [overflow-wrap:anywhere] tabular-nums", row.amount ? "font-bold text-primary-text" : "text-sm text-muted italic")}>
                      <bdi dir={amountDirection(row.amount, unitLanguage)}>{row.amount || t("recipe.amountUnknown")}</bdi>
                    </span>
                    <span className="min-w-0 text-start">
                      <bdi className="[overflow-wrap:anywhere] text-text">{row.name}</bdi>
                      {row.alsoIn.length > 0 ? <AlsoIn parts={row.alsoIn} /> : null}
                      {row.avoid ? <AvoidFlag kind={row.avoid} /> : null}
                    </span>
                    {/* The same ingredient again in a recipe without headings: "+ 1 tbsp" under the first amount. */}
                    {rows
                      .filter((repeat) => repeat.repeatOf === index && (repeat.amount || repeat.note))
                      .map((repeat) => (
                        <Fragment key={repeat.key}>
                          <span className="col-start-1 pt-1 text-start font-bold text-primary-text tabular-nums">
                            <bdi dir={amountDirection(repeat.amount, unitLanguage)}>{repeatAmount(repeat.amount, repeat.note)}</bdi>
                          </span>
                          <span className="min-w-0 pt-1 text-start text-base text-muted">
                            <bdi className="[overflow-wrap:anywhere]">{repeat.note}</bdi>
                          </span>
                        </Fragment>
                      ))}
                  </li>
                ))}
            </ul>
          </Fragment>
        ))}
      </div>
      {hasGuessedAmounts ? <p className="mt-4 text-sm text-muted">{t("recipe.amountsGuessedHint")}</p> : null}
      {hasUnknownAmounts && recipeHasSource(recipe) ? <p className="mt-4 text-sm text-muted">{t("recipe.amountsUnknownHint")}</p> : null}
    </>
  );
}
