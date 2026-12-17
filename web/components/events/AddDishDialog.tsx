"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { courseName } from "@shared/lib/events/eventView";
import { isPetTreat } from "@shared/lib/petTreats";
import { recipeDisplayTitle } from "@shared/lib/recipeDisplayTitle";
import { filterAndSortRecipes } from "@shared/lib/recipeListQuery";
import { EVENT_COURSES } from "@shared/types/event";
import type { Recipe, RecipeCourse } from "@shared/types/recipe";

import { CookieMark } from "@/components/CookieMark";
import { SnapLink } from "@/components/shell/ComingSoon";
import { Chip } from "@/components/ui/Chip";
import { Dialog, DialogContent } from "@/components/ui/Dialog";

/** Put one of the host's own recipes on the menu: pick the course, then tap a recipe. Never a treat for a pet (PIN-243). */
export function AddDishDialog({
  open,
  onOpenChange,
  recipes,
  language,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipes: Recipe[];
  language: string;
  onAdd: (course: RecipeCourse, recipe: Recipe) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <Body
          recipes={recipes}
          language={language}
          onAdd={(course, recipe) => {
            onAdd(course, recipe);
            onOpenChange(false);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function Body({ recipes: library, language, onAdd }: { recipes: Recipe[]; language: string; onAdd: (course: RecipeCourse, recipe: Recipe) => void }) {
  const { t } = useTranslation();
  const [course, setCourse] = useState<RecipeCourse>("main");
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  const recipes = useMemo(() => library.filter((recipe) => !isPetTreat(recipe)), [library]);
  // Recipes labelled with the course come first; the others can still be served as it.
  const shown = useMemo(() => {
    const found = filterAndSortRecipes(recipes, { searchQuery: query, sort: "title_asc" });
    const fits = (recipe: Recipe) => recipe.courses?.includes(course) ?? false;
    return [...found.filter(fits), ...found.filter((recipe) => !fits(recipe))];
  }, [course, query, recipes]);

  return (
    <DialogContent title={t("events.menu.addOwn")} className="max-w-lg">
      <div className="flex flex-col gap-4">
        <div>
          <p id="add-dish-course" className="mb-2 text-sm font-semibold text-text">
            {t("events.menu.addCourse")}
          </p>
          <div role="radiogroup" aria-labelledby="add-dish-course" className="flex flex-wrap gap-2">
            {EVENT_COURSES.map((one) => (
              <Chip key={one} kind="radio" size="sm" selected={course === one} trackId={`events.add_recipe.course.${one}`} onClick={() => setCourse(one)}>
                {courseName(one, t)}
              </Chip>
            ))}
          </div>
        </div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t("events.menu.addSearch")}
            placeholder={t("events.menu.addSearch")}
            autoComplete="off"
            className="h-12 w-full rounded-btn border border-border bg-surface ps-11 pe-4 text-base text-text transition-[border-color,box-shadow] placeholder:text-muted/80 hover:border-muted/60 focus:border-primary focus:ring-4 focus:ring-primary/15"
          />
        </div>
        <ul className="-mx-2 flex max-h-[min(45dvh,22rem)] flex-col overflow-y-auto px-2">
          {shown.length === 0 ? (
            <li className="flex flex-col items-center gap-4 py-10 text-center text-sm text-muted">
              {recipes.length === 0 ? t("list.noRecipesYet") : t("events.menu.addNone")}
              {recipes.length === 0 ? <SnapLink trackId="events.add_recipe.snap" /> : null}
            </li>
          ) : (
            shown.map((recipe) => (
              <li key={recipe.id}>
                <button
                  type="button"
                  data-track="events.add_recipe.pick"
                  onClick={() => onAdd(course, recipe)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-2 text-start transition-colors hover:bg-element active:bg-selected"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-element text-primary-text">
                    {recipe.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={recipe.image_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    ) : (
                      <CookieMark size={22} />
                    )}
                  </span>
                  <span className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold text-text">{recipeDisplayTitle(recipe, language)}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </DialogContent>
  );
}
