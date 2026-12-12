"use client";

import { ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { recipeCover } from "@shared/lib/recipeCover";
import { fetchCookToAskAbout, saveCookVerdict, type CookToAskAbout, type CookVerdict } from "@shared/lib/supabase/cookPhotos";
import type { Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { IconButton } from "@/components/ui/IconButton";
import { Tile } from "@/components/ui/Tile";

/** Coming back to the tab after this long counts as opening the app again. */
const ASK_AGAIN_MS = 60 * 60 * 1000;

/**
 * "How did it turn out?" (PIN-193): a small card at the top of the Library, the next time the cook opens the app
 * within three days of cooking. One tap answers it, or closes it, and it's gone. It asks about one dish a visit.
 */
export function CookVerdictCard({ recipes }: { recipes: Recipe[] }) {
  const { t } = useTranslation();
  const userId = useAuth().user?.id;
  const [cook, setCook] = useState<CookToAskAbout | null>(null);
  const askedAt = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let waiting = false;
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() - askedAt.current < ASK_AGAIN_MS) return;
      askedAt.current = Date.now();
      waiting = true;
      // Without an answer there is just no card this time.
      fetchCookToAskAbout()
        .then((found) => !cancelled && setCook(found))
        .catch(() => undefined)
        .finally(() => {
          waiting = false;
        });
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      cancelled = true;
      // Another section opened before the answer came: ask again when the Library is back.
      if (waiting) askedAt.current = 0;
      document.removeEventListener("visibilitychange", look);
    };
  }, [userId]);

  if (!cook) return null;
  // The loaded recipe has the title in the reader's language, and the latest photo.
  const loaded = recipes.find((item) => item.id === cook.recipe.id);
  const title = loaded?.display_title ?? cook.recipe.title;
  const cover = recipeCover(loaded ?? cook.recipe, { preferOwn: true }).url;

  function answer(verdict: CookVerdict) {
    if (!cook) return;
    setCook(null);
    // Not worth a message: at worst the card asks once more another day.
    saveCookVerdict(cook.id, verdict).catch(() => undefined);
  }

  return (
    <Tile as="section" aria-labelledby="cook-verdict-title" data-testid="cook-verdict" className="mt-5 flex items-center gap-3 p-3 md:mt-7 md:gap-4 md:p-4">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="h-14 w-14 shrink-0 rounded-2xl bg-element object-cover" />
      ) : null}
      <div className="min-w-0 flex-1">
        <h2 id="cook-verdict-title" className="text-base leading-snug font-bold text-text md:text-lg">
          {t("recipe.cookVerdict.title")}
        </h2>
        <p className="truncate text-sm text-muted">
          <bdi>{title}</bdi>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <IconButton variant="tile" label={t("recipe.cookVerdict.up")} trackId="library.cook_verdict.up" icon={<ThumbsUp aria-hidden className="h-5 w-5" />} onClick={() => answer("up")} />
        <IconButton variant="tile" label={t("recipe.cookVerdict.down")} trackId="library.cook_verdict.down" icon={<ThumbsDown aria-hidden className="h-5 w-5" />} onClick={() => answer("down")} />
        <IconButton label={t("common.dismiss")} trackId="library.cook_verdict.dismiss" icon={<X aria-hidden className="h-5 w-5" />} onClick={() => answer("skipped")} />
      </div>
    </Tile>
  );
}
