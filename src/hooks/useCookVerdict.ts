import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchCookToAskAbout, saveCookVerdict, type CookToAskAbout, type CookVerdict } from '@shared/lib/supabase/cookPhotos';

/** Coming back to the app after this long counts as opening it again. */
const ASK_AGAIN_MS = 60 * 60 * 1000;

/**
 * The dish to ask "How did it turn out?" about (PIN-193): something cooked in the past three days that has no answer
 * yet. It looks when the Library first shows and when the app comes back after a while, and asks about one dish a
 * visit. Null when there is nothing to ask.
 */
export function useCookVerdict(userId: string | null): {
  cook: CookToAskAbout | null;
  answer: (verdict: CookVerdict) => void;
} {
  const [found, setFound] = useState<{ userId: string; cook: CookToAskAbout | null } | null>(null);
  const askedAt = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    askedAt.current = 0;
    const look = () => {
      if (Date.now() - askedAt.current < ASK_AGAIN_MS) return;
      askedAt.current = Date.now();
      // Without an answer there is just no card this time.
      fetchCookToAskAbout()
        .then((cook) => {
          if (active) setFound({ userId, cook });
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

  const cook = found && found.userId === userId ? found.cook : null;
  const cookId = cook?.id;
  const answer = useCallback(
    (verdict: CookVerdict) => {
      if (!cookId) return;
      setFound(null);
      // Not worth a message: at worst the card asks once more another day.
      saveCookVerdict(cookId, verdict).catch(() => undefined);
    },
    [cookId],
  );

  return { cook, answer };
}
