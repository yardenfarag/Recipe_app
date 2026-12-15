"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { resolveCulinaryLanguage } from "@shared/lib/culinaryUnits";
import { hasSomethingToFit, type KitchenProfile } from "@shared/lib/kitchenProfile";
import { madeYoursLine, madeYoursText, swapReasonText, swapSpoken } from "@shared/lib/madeYours";
import { fitSampleRecipe, type SampleLine, type SampleRow } from "@shared/lib/sampleRecipe";

import { ChoiceGroup } from "@/components/settings/controls";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { amountDirection } from "@/lib/recipe/ingredientRows";
import { useMeasurementSystem } from "@/lib/recipe/useMeasurementSystem";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";

/** The amounts change together, then the ingredients one by one. */
const AMOUNTS_MS = 500;
const FIRST_SWAP_MS = 1300;
const SWAP_EVERY_MS = 450;

const startsAt = (ms: number) => ({ "--swap-at": `${ms}ms` }) as CSSProperties;

export type FitChoice = "always" | "ask";

/**
 * One recipe, changed in front of them with the answers they just gave: the amounts for their table and in their
 * measures, and the ingredients that don't suit them.
 */
export function SampleCard({ profile, className }: { profile: KitchenProfile; className?: string }) {
  const { t, i18n } = useTranslation();
  const { system } = useMeasurementSystem();
  const { units } = useUnitSystem();
  const language = resolveCulinaryLanguage(i18n.resolvedLanguage ?? i18n.language);
  const name = (food: SampleRow["food"]) => t(`sampleRecipe.foods.${food}`);
  const { lines, posted, mine } = fitSampleRecipe(profile, { system, units, language, name });
  const swapped = lines.filter((line) => line.because);

  return (
    <Tile as="section" aria-labelledby="onboarding-sample" data-testid="sample-recipe" className={cn("p-5 sm:p-6", className)}>
      <h2 id="onboarding-sample" className="text-xl font-bold text-text">
        {t("sampleRecipe.title")}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {t("sampleRecipe.posted", { line: posted.map((item) => madeYoursText(item, t)).join("\u00A0· ") })}
      </p>
      {/* As the "Made yours" line looks under a recipe's title. */}
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-primary-soft px-4 py-2.5 text-text">
        <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-primary-text" />
        <p className="min-w-0 flex-1">
          <span className="block font-display text-sm leading-snug font-bold text-primary-text">{t("madeYours.title")}</span>{" "}
          <span className="block text-sm leading-snug text-pretty [overflow-wrap:anywhere]">{madeYoursLine(mine, t).replaceAll(" · ", "\u00A0· ")}</span>
        </p>
      </div>
      <ul data-swaps="playing" className="mt-2 divide-y divide-border">
        {lines.map((line) => {
          const from = name(line.food);
          const to = line.to ? name(line.to) : null;
          const at = line.because ? FIRST_SWAP_MS + swapped.indexOf(line) * SWAP_EVERY_MS : AMOUNTS_MS;
          return (
            <li key={line.food} style={startsAt(at)} className="flex min-h-14 items-center gap-3 py-2 text-[15px] leading-snug">
              <SampleAmount line={line} language={language} />
              {line.because ? (
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{swapSpoken({ from, to, because: line.because }, t)}</span>
                  <span aria-hidden className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <SampleName className="swap-from text-muted">{from}</SampleName>
                    <span className="swap-to inline-flex items-center gap-2">
                      {to ? <ArrowRight className="h-4 w-4 shrink-0 text-primary-text rtl:rotate-180" /> : null}
                      {to ? <span className="font-semibold text-text">{to}</span> : <span className="text-muted">{t("madeYours.leftOut")}</span>}
                    </span>
                  </span>
                  <span aria-hidden className="swap-why mt-0.5 block text-[13px] text-muted">
                    {swapReasonText(line.because, t)}
                  </span>
                </span>
              ) : line.amount !== line.posted ? (
                <span className="min-w-0 flex-1 text-text">
                  <span className="sr-only">{t("sampleRecipe.amountWas", { food: from, amount: line.amount, posted: line.posted })}</span>
                  <span aria-hidden>{from}</span>
                </span>
              ) : (
                <span className="min-w-0 flex-1 text-text">{from}</span>
              )}
            </li>
          );
        })}
      </ul>
      {swapped.length === 0 && hasSomethingToFit(profile) ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">{t("onboarding.fitNothing")}</p>
      ) : null}
    </Tile>
  );
}

/** The amount as posted, crossed out, over the cook's. Just the amount when it didn't change. */
function SampleAmount({ line, language }: { line: SampleLine; language: ReturnType<typeof resolveCulinaryLanguage> }) {
  const same = line.amount === line.posted;
  return (
    // A changed amount is said with its food (`sampleRecipe.amountWas`); beside a swap, the new amount is enough.
    <span className="flex w-24 shrink-0 flex-col items-start tabular-nums">
      {same ? null : (
        <span aria-hidden dir={fixedDirection(line.posted, language)} className="swap-from text-[13px] text-muted">
          {line.posted}
        </span>
      )}
      {line.amount ? (
        <span aria-hidden={(!same && !line.because) || undefined} className={cn("font-bold text-primary-text", !same && "swap-to")}>
          <bdi dir={amountDirection(line.amount, language)}>{line.amount}</bdi>
        </span>
      ) : null}
    </span>
  );
}

/** `.swap-from` draws its line by `dir`, so "auto" won't do: an amount with Hebrew or Arabic words reads right to left. */
function fixedDirection(amount: string, language: ReturnType<typeof resolveCulinaryLanguage>): "ltr" | "rtl" {
  const direction = amountDirection(amount, language);
  return direction === "auto" ? (/[\u0590-\u08FF]/.test(amount) ? "rtl" : "ltr") : direction;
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
 * "Make every recipe yours?": the sample, and the choice, for a cook with a diet or an avoid list. Nothing is picked
 * for them, and Pinch says which it would pick; going on without one means it asks on each recipe.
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
