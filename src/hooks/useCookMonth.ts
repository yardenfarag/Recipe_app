import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { cookMonthCard, withJustCooked, type Cook, type CookMonthCard, type Month } from '@shared/lib/cookMonth';
import { toPlanDate, weekStartFor } from '@shared/lib/mealPlan/week';
import { fetchCooks } from '@shared/lib/supabase/cookHistory';
import type { Recipe } from '@shared/types/recipe';

/** Coming back to the app after this long reads the record again. */
const READ_AGAIN_MS = 60 * 60 * 1000;

/** The last month whose recap this cook opened or closed on this phone, like "2026-11". */
const seenKey = (userId: string) => `pinch:cook-month-recap-seen:${userId}`;

/**
 * What the Library's month card says (PIN-194): last month's numbers early in a new one, until they were seen, else
 * this month's. Null until something was cooked, and when the record can't be read (offline).
 */
export function useCookMonth(
  userId: string | null,
  recipes: Recipe[],
  language: string,
): { card: CookMonthCard | null; seeRecap: (month: Month) => void } {
  const [read, setRead] = useState<{ userId: string; cooks: Cook[]; recapSeen: Month | null } | null>(null);
  const readAt = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    readAt.current = 0;
    const look = () => {
      if (Date.now() - readAt.current < READ_AGAIN_MS) return;
      // Without an answer there is just no card this time.
      Promise.all([fetchCooks(), AsyncStorage.getItem(seenKey(userId)).catch(() => null)])
        .then(([cooks, recapSeen]) => {
          if (!active) return;
          readAt.current = Date.now();
          setRead({ userId, cooks, recapSeen });
        })
        .catch(() => undefined);
    };
    look();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [userId]);

  const seeRecap = useCallback(
    (month: Month) => {
      if (!userId) return;
      setRead((current) => current && { ...current, recapSeen: month });
      // Best effort: at worst the recap is there again next time.
      AsyncStorage.setItem(seenKey(userId), month).catch(() => undefined);
    },
    [userId],
  );

  const mine = read && read.userId === userId ? read : null;
  const card =
    mine &&
    cookMonthCard(withJustCooked(mine.cooks, recipes), {
      today: toPlanDate(new Date()),
      weekStart: weekStartFor(language),
      recapSeen: mine.recapSeen,
    });
  return { card, seeRecap };
}
