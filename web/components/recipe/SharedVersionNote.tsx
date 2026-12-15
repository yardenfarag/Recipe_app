"use client";

import { useTranslation } from "react-i18next";

import { sharedSwapText, sharedVersionTitle, type SharedVersion } from "@shared/lib/shareVersion";

/**
 * Whose version a shared recipe is and what they changed, never why (PIN-238, ADR 042). The friend reads it on the
 * shared page, and the cook sees the same thing before sharing. The name and the foods are someone else's text: they
 * are only ever drawn as text.
 */
export function SharedVersionNote({ version, heading: Heading = "h2" }: { version: SharedVersion; heading?: "h2" | "h3" }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 rounded-2xl bg-element px-4 py-3.5 wrap-anywhere">
      <Heading className="text-lg font-bold text-text">{sharedVersionTitle(version, t)}</Heading>
      <p className="mt-1 text-sm leading-relaxed text-muted">{t(version.swaps.length > 0 ? "recipe.shareVersion.changed" : "recipe.shareVersion.unlisted")}</p>
      {version.swaps.length > 0 ? (
        <ul className="mt-1.5 list-disc ps-5 text-[15px] leading-relaxed text-text marker:text-muted">
          {version.swaps.map((swap) => (
            <li key={`${swap.from}>${swap.to ?? ""}`}>{sharedSwapText(swap, t)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
