"use client";

import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import { swapReasonText, swapSpoken } from "@shared/lib/madeYours";
import { sampleRecipe, type SampleRow } from "@shared/lib/sampleRecipe";

import { ChoiceGroup } from "@/components/settings/controls";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";

export type FitChoice = "always" | "ask";

/** One recipe, changed in front of them with the answers they just gave: what they would get, before they choose. */
function SampleCard({ profile }: { profile: KitchenProfile }) {
  const { t } = useTranslation();
  const rows = sampleRecipe(profile);
  const name = (food: SampleRow["food"]) => t(`sampleRecipe.foods.${food}`);
  const changed = rows.filter((row) => row.because);

  return (
    <Tile as="section" aria-labelledby="onboarding-sample" data-testid="sample-recipe" className="p-5 sm:p-6">
      <h2 id="onboarding-sample" className="text-xl font-bold text-text">
        {t("sampleRecipe.title")}
      </h2>
      <ul data-swaps="playing" className="mt-3 divide-y divide-border">
        {rows.map((row) => {
          if (!row.because) {
            return (
              <li key={row.food} className="py-2.5 text-[15px] leading-snug text-text">
                {name(row.food)}
              </li>
            );
          }
          const from = name(row.food);
          const to = row.to ? name(row.to) : null;
          const at = 500 + changed.indexOf(row) * 450;
          return (
            <li key={row.food} style={{ "--swap-at": `${at}ms` } as CSSProperties} className="py-2.5 text-[15px] leading-snug">
              <span className="sr-only">{swapSpoken({ from, to, because: row.because }, t)}</span>
              <span aria-hidden className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <SampleName className="swap-from text-muted">{from}</SampleName>
                <span className="swap-to inline-flex items-center gap-2">
                  {to ? <ArrowRight className="h-4 w-4 shrink-0 text-primary-text rtl:rotate-180" /> : null}
                  {to ? <span className="font-semibold text-text">{to}</span> : <span className="text-muted">{t("madeYours.leftOut")}</span>}
                </span>
              </span>
              <span aria-hidden className="swap-why mt-0.5 block text-[13px] text-muted">
                {swapReasonText(row.because, t)}
              </span>
            </li>
          );
        })}
      </ul>
      {changed.length === 0 ? <p className="mt-3 text-sm leading-relaxed text-muted">{t("onboarding.fitNothing")}</p> : null}
    </Tile>
  );
}

/** The line across a name draws in reading direction, which is the app's here (`.swap-from` reads `dir`). */
function SampleName({ children, className }: { children: string; className: string }) {
  const { i18n } = useTranslation();
  return (
    <span dir={i18n.dir()} className={className}>
      {children}
    </span>
  );
}

/**
 * "Make every recipe yours?": the sample, and the choice. Nothing is picked for them, and Pinch says which it would
 * pick; going on without one means it asks on each recipe.
 */
export function FitChoices({ profile, value, onChange }: { profile: KitchenProfile; value: FitChoice | null; onChange: (next: FitChoice) => void }) {
  const { t } = useTranslation();
  const option = (choice: FitChoice, title: string, hint: string, recommended: boolean) => ({
    value: choice,
    label: recommended ? `${title}. ${t("onboarding.recommended")}. ${hint}` : `${title}. ${hint}`,
    content: (
      <>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-display text-lg leading-snug font-bold text-text">{title}</span>
            {recommended ? (
              <span className="rounded-full bg-primary px-2.5 py-1 text-xs leading-none font-bold text-on-primary">{t("onboarding.recommended")}</span>
            ) : null}
          </span>
          <span className="mt-1 block text-sm leading-relaxed font-normal text-pretty text-muted">{hint}</span>
        </span>
        <span
          aria-hidden
          className={cn("mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors", value === choice ? "border-primary" : "border-border")}
        >
          {value === choice ? <span className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
        </span>
      </>
    ),
  });

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SampleCard profile={profile} />
      <ChoiceGroup<FitChoice | "none">
        label={t("onboarding.fitTitle")}
        value={value ?? "none"}
        onChange={(next) => next !== "none" && onChange(next)}
        trackId="onboarding.fit"
        className="grid gap-3 sm:gap-4"
        optionClassName={cn(
          "flex w-full items-start gap-4 rounded-3xl border border-border bg-surface p-5 text-start transition-colors hover:bg-element",
          "data-[checked]:border-primary data-[checked]:bg-primary-soft data-[checked]:hover:bg-primary-soft",
        )}
        options={[
          option("always", t("onboarding.fitAlways"), t("onboarding.fitAlwaysHint"), true),
          option("ask", t("onboarding.fitAsk"), t("onboarding.fitAskHint"), false),
        ]}
      />
    </div>
  );
}
