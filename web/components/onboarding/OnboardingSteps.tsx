"use client";

import { ArrowRight, Bot, Check, Clapperboard, Ellipsis, Search, Store, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { avoidListIsEmpty } from "@shared/lib/avoidList";
import { hasSomethingToFit, type KitchenDietKey, type KitchenProfile } from "@shared/lib/kitchenProfile";
import { HEARD_ABOUT_SOURCES, type HeardAboutSource } from "@shared/lib/productEvents";
import { RECIPE_VARIANTS } from "@shared/lib/recipeVariants";

import { FitChoices, SampleCard, type FitChoice } from "@/components/onboarding/FitStep";
import { StepFooter } from "@/components/onboarding/OnboardingFrame";
import { AvoidListEditor } from "@/components/settings/AvoidListEditor";
import { ChoiceGroup, choiceChipClass, SaveStatusLine, SubHeading } from "@/components/settings/controls";
import { PetChips } from "@/components/settings/PetChips";
import { MeasurementChoice, UnitsChoice } from "@/components/settings/RecipeSettings";
import { TweaksEditor } from "@/components/settings/TweaksEditor";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { MAX_DIETS } from "@/lib/onboarding/steps";
import type { SaveStatus } from "@/lib/settings/useKitchenSettings";

const DIET_KEYS = RECIPE_VARIANTS.map((variant) => variant.key).filter((key): key is KitchenDietKey => key !== "custom");

const HEARD_ICONS: Record<HeardAboutSource, LucideIcon> = {
  tiktok_instagram: Clapperboard,
  friend: Users,
  app_store: Store,
  google: Search,
  ai_assistant: Bot,
  other: Ellipsis,
};

/** The account's kitchen profile as the steps need it: what it holds, or why it isn't there. */
export type KitchenState = {
  profile: KitchenProfile | null;
  loadFailed: boolean;
  status: SaveStatus;
  save: (next: KitchenProfile) => void;
  retry: () => void;
};

function StepHeader({ title, subtitle }: { title: string; subtitle: string }) {
  const { t } = useTranslation();
  return <PageHeader title={title} subtitle={subtitle} tabTitle={t("web.onboarding.tabTitle")} />;
}

/** While the profile loads, or when it can't: answering waits, moving on doesn't (Settings has the same questions). */
function KitchenBody({ kitchen, children }: { kitchen: KitchenState; children: (profile: KitchenProfile) => ReactNode }) {
  const { t } = useTranslation();
  if (kitchen.profile) return <>{children(kitchen.profile)}</>;
  if (kitchen.loadFailed) {
    return (
      <Tile role="alert" className="p-5 sm:p-6">
        <p className="text-[15px] leading-relaxed text-muted">{t("web.onboarding.loadFailed")}</p>
        <Button variant="secondary" className="mt-4" trackId="onboarding.kitchen.retry" onClick={kitchen.retry}>
          {t("common.tryAgainAction")}
        </Button>
      </Tile>
    );
  }
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-2 gap-3 motion-safe:animate-pulse sm:gap-4 xl:grid-cols-3">
      <span className="sr-only">{t("a11y.loading")}</span>
      {Array.from({ length: 9 }, (_, index) => (
        <Tile key={index} size="md" aria-hidden className="h-16 sm:h-24" />
      ))}
    </div>
  );
}

/** A choice that is on or off, as a small tile with room for a line about it. */
function ChoiceCard({
  pressed,
  disabled,
  onToggle,
  trackId,
  title,
  body,
}: {
  pressed: boolean;
  disabled?: boolean;
  onToggle: () => void;
  trackId: string;
  title: string;
  body?: string;
}) {
  return (
    <Button
      variant="outline"
      aria-pressed={pressed}
      disabled={disabled}
      trackId={trackId}
      onClick={onToggle}
      className={cn(
        "h-auto min-h-14 w-full items-start justify-start gap-3 rounded-3xl px-4 py-3.5 text-start whitespace-normal disabled:opacity-45 sm:p-5",
        pressed && "border-primary bg-primary-soft hover:bg-primary-soft active:bg-primary-soft",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("block font-display text-base leading-snug font-bold", pressed ? "text-primary-text" : "text-text")}>{title}</span>
        {body ? <span className="mt-1 hidden text-sm leading-snug font-normal text-muted sm:block">{body}</span> : null}
      </span>
      <span
        aria-hidden
        className={cn(
          "mt-px grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-colors",
          pressed ? "border-primary bg-primary text-on-primary" : "border-border",
        )}
      >
        {pressed ? <Check className="h-3 w-3" strokeWidth={3.5} /> : null}
      </span>
    </Button>
  );
}

function NextButton({ label, trackId, onClick }: { label: string; trackId: string; onClick: () => void }) {
  return (
    // "No allergies or dislikes" is long in some languages: on a phone it wraps, beside Back.
    <Button size="lg" trackId={trackId} onClick={onClick} className="w-full min-w-0 max-sm:h-auto max-sm:min-h-14 max-sm:shrink max-sm:gap-2 max-sm:px-3 max-sm:py-2 max-sm:text-base max-sm:leading-tight max-sm:whitespace-normal sm:w-auto sm:min-w-44">
      {label}
      <ArrowRight aria-hidden className="h-4 w-4 shrink-0 rtl:rotate-180" />
    </Button>
  );
}

/** Diets: up to four, saved on the account as they're picked (Settings → Recipe preferences shows the same). */
export function DietStep({ kitchen, onNext }: { kitchen: KitchenState; onNext: () => void }) {
  const { t } = useTranslation();
  const diets = kitchen.profile?.diets ?? [];
  const full = diets.length >= MAX_DIETS;

  function toggle(profile: KitchenProfile, key: KitchenDietKey) {
    const next = profile.diets.includes(key)
      ? profile.diets.filter((diet) => diet !== key)
      : [...profile.diets, key].slice(0, MAX_DIETS);
    kitchen.save({ ...profile, diets: next });
  }

  return (
    <>
      <StepHeader title={t("onboarding.cookTitle")} subtitle={t("onboarding.cookSubtitle")} />
      <KitchenBody kitchen={kitchen}>
        {(profile) => (
          <>
            <div role="group" aria-label={t("onboarding.cookTitle")} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
              {DIET_KEYS.map((key) => {
                const pressed = profile.diets.includes(key);
                return (
                  <ChoiceCard
                    key={key}
                    pressed={pressed}
                    disabled={full && !pressed}
                    onToggle={() => toggle(profile, key)}
                    trackId={`onboarding.diet.${key}`}
                    title={t(`recipe.variants.${key}.label`)}
                    body={t(`recipe.variants.${key}.description`)}
                  />
                );
              })}
            </div>
            {full ? (
              <p role="status" className="mt-3 text-sm text-muted">
                {t("onboarding.dietLimit", { count: MAX_DIETS })}
              </p>
            ) : null}
            <ServingsChoice profile={profile} onChange={kitchen.save} />
          </>
        )}
      </KitchenBody>
      <MeasureChoices />
      <StepFooter step="diet" status={<SaveStatusLine status={kitchen.status} />}>
        <NextButton
          label={diets.length === 0 ? t("onboarding.cookEverything") : t("onboarding.continue")}
          trackId={diets.length === 0 ? "onboarding.diet.everything" : "onboarding.diet.next"}
          onClick={onNext}
        />
      </StepFooter>
    </>
  );
}

/** One tap for most tables; Settings goes further. */
const SERVINGS = [1, 2, 3, 4, 5, 6, 8];

/** How many they usually cook for: every recipe opens at it. "It varies" keeps each recipe's own count. */
function ServingsChoice({ profile, onChange }: { profile: KitchenProfile; onChange: (next: KitchenProfile) => void }) {
  const { t } = useTranslation();
  const usual = profile.defaultServings;
  const counts = usual == null || SERVINGS.includes(usual) ? SERVINGS : [...SERVINGS, usual].sort((a, b) => a - b);
  return (
    <Tile as="section" aria-labelledby="onboarding-servings" className="mt-6 p-5 sm:p-6">
      <h2 id="onboarding-servings" className="text-xl font-bold text-text">
        {t("onboarding.servingsTitle")}
      </h2>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-muted">{t("onboarding.servingsHint")}</p>
      <ChoiceGroup
        label={t("onboarding.servingsTitle")}
        value={usual == null ? "varies" : String(usual)}
        onChange={(next) => onChange({ ...profile, defaultServings: next === "varies" ? undefined : Number(next) })}
        trackId="onboarding.servings"
        className="flex flex-wrap gap-2"
        optionClassName={cn(choiceChipClass, "min-w-11 justify-center tabular-nums")}
        options={[...counts.map((count) => ({ value: String(count), label: String(count) })), { value: "varies", label: t("onboarding.servingsVaries") }]}
      />
    </Tile>
  );
}

/**
 * How recipes measure, under the diets: spoons or grams, and Metric or US (PIN-53). Both save on the account at once
 * and start from good defaults (the language's), so a cook can pass them by.
 */
function MeasureChoices() {
  const { t } = useTranslation();
  return (
    <Tile as="section" aria-labelledby="onboarding-measure" className="mt-6 p-5 sm:p-6">
      <h2 id="onboarding-measure" className="text-xl font-bold text-text">
        {t("onboarding.measureTitle")}
      </h2>
      <p className="mt-1 mb-5 text-sm leading-relaxed text-muted">{t("measurement.unitsHint")}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <SubHeading>{t("settings.measurements")}</SubHeading>
          <MeasurementChoice trackId="onboarding.measurement" />
        </div>
        <div>
          <SubHeading>{t("measurement.unitsTitle")}</SubHeading>
          <UnitsChoice trackId="onboarding.units" />
        </div>
      </div>
    </Tile>
  );
}

/**
 * Allergies and dislikes, and what they always change: the same editors as Settings, so the rules are the same. Last, one
 * row to say they have a dog or a cat (PIN-241), which changes no recipe.
 */
export function AvoidStep({ kitchen, onBack, onNext }: { kitchen: KitchenState; onBack: () => void; onNext: () => void }) {
  const { t } = useTranslation();
  const empty = !kitchen.profile || (avoidListIsEmpty(kitchen.profile) && !kitchen.profile.tweaks?.length && !kitchen.profile.pets?.length);

  return (
    <>
      <StepHeader title={t("avoid.stepTitle")} subtitle={t("avoid.stepSubtitle")} />
      <KitchenBody kitchen={kitchen}>
        {(profile) => (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <AvoidListEditor profile={profile} onChange={kitchen.save} trackPrefix="onboarding.avoid" />
            <TweaksEditor
              profile={profile}
              onChange={kitchen.save}
              title={t("avoid.tweaksTitle")}
              hint={t("avoid.tweaksHint")}
              trackPrefix="onboarding.avoid"
              className="xl:col-span-2"
            />
            <Tile as="section" aria-labelledby="onboarding-pets" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-5 sm:p-6 xl:col-span-2">
              <div className="min-w-0 flex-[1_1_16rem]">
                <h2 id="onboarding-pets" className="text-xl font-bold text-text">
                  {t("pets.onboardingTitle")}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-pretty text-muted">{t("pets.onboardingHint")}</p>
              </div>
              <PetChips profile={profile} onChange={kitchen.save} label={t("pets.onboardingTitle")} trackPrefix="onboarding.avoid" />
            </Tile>
          </div>
        )}
      </KitchenBody>
      <StepFooter step="avoid" onBack={onBack} status={<SaveStatusLine status={kitchen.status} />}>
        <NextButton
          label={empty ? t("avoid.nothing") : t("onboarding.continue")}
          trackId={empty ? "onboarding.avoid.nothing" : "onboarding.avoid.next"}
          onClick={onNext}
        />
      </StepFooter>
    </>
  );
}

/**
 * A sample recipe changed by the answers so far. With a diet or an avoid list it also asks whether to fit every new
 * recipe; without one there is no ingredient to ask about, so everyone else just sees it and goes on.
 */
export function FitStep({
  kitchen,
  choice,
  onChoose,
  onBack,
  onNext,
}: {
  kitchen: KitchenState;
  /** What they picked on this visit. Nothing is picked for them. */
  choice: FitChoice | null;
  onChoose: (next: FitChoice) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const asks = kitchen.profile !== null && hasSomethingToFit(kitchen.profile);
  return (
    <>
      <StepHeader
        title={t(asks ? "onboarding.fitTitle" : "onboarding.fitSampleTitle")}
        subtitle={t(asks ? "onboarding.fitSubtitle" : "onboarding.fitSampleSubtitle")}
      />
      <KitchenBody kitchen={kitchen}>
        {(profile) =>
          asks ? (
            <FitChoices
              profile={profile}
              value={profile.autoApplyOnExtract ? "always" : choice === "ask" ? "ask" : null}
              onChange={(next) => {
                onChoose(next);
                kitchen.save({ ...profile, autoApplyOnExtract: next === "always" });
              }}
            />
          ) : (
            <SampleCard profile={profile} className="max-w-xl" />
          )
        }
      </KitchenBody>
      <StepFooter step="fit" onBack={onBack} status={<SaveStatusLine status={kitchen.status} />}>
        <NextButton label={t("onboarding.continue")} trackId="onboarding.fit.next" onClick={onNext} />
      </StepFooter>
    </>
  );
}

/** "How did you hear about Pinch?": one press answers and finishes; Skip finishes without an answer. */
export function HeardStep({
  onBack,
  onAnswer,
  busy,
}: {
  onBack: () => void;
  onAnswer: (source: HeardAboutSource | null) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <StepHeader title={t("onboarding.heardTitle")} subtitle={t("onboarding.heardSubtitle")} />
      <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        {HEARD_ABOUT_SOURCES.map((source) => {
          const Icon = HEARD_ICONS[source];
          return (
            <li key={source}>
              <Button
                variant="outline"
                trackId={`onboarding.heard.${source}`}
                disabled={busy}
                onClick={() => onAnswer(source)}
                className="h-auto min-h-[72px] w-full justify-start gap-3.5 rounded-3xl px-4 py-4 text-start whitespace-normal"
              >
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1 font-display text-base leading-snug font-bold text-text">
                  {t(`onboarding.heardSources.${source}`)}
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
      <StepFooter step="heard" onBack={onBack}>
        <Button variant="ghost" size="lg" trackId="onboarding.heard.skip" disabled={busy} onClick={() => onAnswer(null)}>
          {t("onboarding.skip")}
        </Button>
      </StepFooter>
    </>
  );
}
