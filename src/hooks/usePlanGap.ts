import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { cachedPantry } from '@/hooks/usePantry';
import { toastSaveFailed } from '@/lib/failureText';
import { scheduleMealReminders } from '@/lib/mealPlanReminders';
import { planChanged } from '@shared/lib/mealPlan/planChanged';
import { findPlanGap, planGapSlot, type FoundPlanGap } from '@shared/lib/mealPlan/planGap';
import { weekStartFor } from '@shared/lib/mealPlan/week';
import { replacePlanMeal } from '@shared/lib/supabase/mealPlan';
import { showToast } from '@shared/lib/toast';
import type { Recipe } from '@shared/types/recipe';

/**
 * A new Snap fills a gap in the plan (PIN-195): when `enabled` (a recipe Snap just saved), finds the first empty
 * meal of this week it fits, and puts it there on `add`. `slot` names the meal for the button ("Thursday · Dinner");
 * null when there is nothing to offer, while looking, and once it was added.
 */
export function usePlanGap(recipe: Recipe | null | undefined, enabled: boolean) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { language } = useLanguagePreference();
  const userId = user?.id;
  const [now] = useState(() => new Date());
  const [gap, setGap] = useState<FoundPlanGap | null>(null);
  const recipeRef = useRef(recipe);
  recipeRef.current = recipe;
  const recipeId = recipe?.id;

  // Once per recipe: edits to it while the offer shows don't read the plan again.
  useEffect(() => {
    const current = recipeRef.current;
    if (!enabled || !userId || !current) return;
    let active = true;
    void findPlanGap(userId, current, weekStartFor(language), now).then((found) => {
      if (active) setGap(found);
    });
    return () => {
      active = false;
    };
  }, [enabled, userId, recipeId, language, now]);

  /** The offer goes at once, and comes back if the meal couldn't be saved. */
  const add = useCallback(() => {
    if (!userId || !recipeId || !gap) return;
    setGap(null);
    replacePlanMeal(userId, { date: gap.date, meal: gap.meal, recipeId, servings: gap.servings }, null).then(
      () => {
        planChanged();
        void scheduleMealReminders(userId, t, cachedPantry(userId) ?? [], language);
        showToast(t('plan.add.done'));
      },
      (err) => {
        setGap(gap);
        toastSaveFailed(err, t, t('plan.add.failed'));
      },
    );
  }, [gap, language, recipeId, t, userId]);

  return { slot: gap ? planGapSlot(gap, now, t, language) : null, add };
}
