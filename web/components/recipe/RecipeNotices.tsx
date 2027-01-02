"use client";

import { Check, CircleAlert, Eye, Info, Languages, PawPrint, RotateCw, Sparkles, TriangleAlert, Undo2, WandSparkles, Wrench } from "lucide-react";
import { useState, type HTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { AvoidHit } from "@shared/lib/avoidList";
import type { PetKey } from "@shared/lib/petFoods";
import { petWarningLineText, type PetWarning } from "@shared/lib/pets";
import { isPetTreat, needsXylitolCheck } from "@shared/lib/petTreats";
import { askSources } from "@shared/lib/askPinch";
import { recipeNotesIn } from "@shared/lib/recipeNotes";
import { recipeHasSource, recipeIsInvented } from "@shared/lib/recipeOrigin";
import { resolveRecipeSourceLanguage } from "@shared/lib/recipeSourceLanguage";
import { showToast } from "@shared/lib/toast";

import { useLanguage } from "@/components/LanguageProvider";
import { useRecipeActions, type RecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import type { AvoidMatches, RecipeDisplay } from "@/components/recipe/types";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

type Tone = "danger" | "warning" | "accent" | "primary" | "quiet";

/** "Show original language" and back, on a page that only shows a saved translation (a Hub card). */
export type LanguageToggle = {
  showingOriginal: boolean;
  setShowOriginal: (original: boolean) => void;
  /** The translation's language (the app's). */
  language: string;
};

const tones: Record<Tone, { box: string; title: string }> = {
  danger: { box: "bg-danger-soft", title: "text-danger" },
  warning: { box: "bg-warning-soft", title: "text-warning" },
  accent: { box: "bg-accent-soft", title: "text-accent-text" },
  primary: { box: "bg-primary-soft", title: "text-primary-text" },
  quiet: { box: "bg-element", title: "text-text" },
};

function Notice({
  tone,
  icon,
  title,
  children,
  action,
  testId,
  className,
}: {
  tone: Tone;
  icon: ReactNode;
  /** Left out when the notice is only a line or two of text. */
  title?: string;
  children?: ReactNode;
  /** A button that acts on what the notice says ("Make it without these", "Repair recipe"). */
  action?: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div data-testid={testId} className={cn("flex items-start gap-3 rounded-3xl px-5 py-4", tones[tone].box, className)}>
      <span aria-hidden className={cn("mt-0.5 shrink-0 [&>svg]:h-5 [&>svg]:w-5", tones[tone].title)}>
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        {title ? <p className={cn("font-semibold", tones[tone].title)}>{title}</p> : null}
        {children}
        {action ? <div className="mt-3 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** A small button inside a notice, in the notice's colour family. */
function NoticeButton({
  icon,
  children,
  onClick,
  busy,
  strong,
  haspopup,
  trackId,
}: {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
  busy?: boolean;
  /** The main action (an allergy fix); otherwise a quieter one. */
  strong?: boolean;
  haspopup?: boolean;
  /** Activity-log id (ADR 020). */
  trackId?: string;
}) {
  return (
    <Button size="sm" variant={strong ? "primary" : "outline"} trackId={trackId} busy={busy} onClick={onClick} aria-haspopup={haspopup ? "dialog" : undefined}>
      {busy ? null : <span aria-hidden className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      {children}
    </Button>
  );
}

/** "Peanuts: peanut butter, satay sauce". The ingredient names are the recipe's, so they keep their own direction. */
function HitList({ hits, label, direction }: { hits: AvoidHit[]; label: (hit: AvoidHit) => string; direction: "ltr" | "rtl" }) {
  return (
    <ul className="mt-1 space-y-0.5 text-text">
      {hits.map((hit) => (
        <li key={hit.item}>
          <span className="font-semibold">{label(hit)}: </span>
          <bdi dir={direction}>{hit.ingredients.join(", ")}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** A recipe's own words inside a sentence in the app's language, so neither turns the other around. */
const isolated = (names: string[]) => names.map((name) => `\u2068${name}\u2069`).join(", ");

/**
 * Food that is bad for the cook's dog or cat (PIN-241), only for a cook who asked. Quieter than an allergy: the dish is
 * fine for people. It never says a recipe is safe: with nothing found, PetNothingFound says only that.
 */
function PetNotice({ warning }: { warning: PetWarning }) {
  const { t } = useTranslation();
  return (
    <Notice tone="quiet" icon={<PawPrint />} testId="pet-warning">
      {warning.lines.map((line) => (
        <p key={line.pets.join()} className="font-semibold text-text">
          {petWarningLineText(line, t)}
        </p>
      ))}
      {warning.ingredients.length > 0 ? <p className="text-text">{t("pets.foundIn", { ingredients: isolated(warning.ingredients) })}</p> : null}
      {warning.checkLabels.length > 0 ? <p className="text-text">{t("pets.checkLabels", { ingredients: isolated(warning.checkLabels) })}</p> : null}
      <p className="mt-2 text-xs text-muted">{t("pets.canMiss")}</p>
    </Notice>
  );
}

/** So a cook who asked can tell "checked, nothing found" from "not checked", and what the list doesn't know. */
function PetNothingFound({ pets }: { pets: PetKey | "both" }) {
  const { t } = useTranslation();
  return (
    <Notice tone="quiet" icon={<PawPrint />} testId="pet-nothing-found">
      <p className="text-text">{t(`pets.nothingFound.${pets}`)}</p>
      <p className="mt-1 text-xs text-muted">{t("pets.notChecked")}</p>
    </Notice>
  );
}

/** "Make it without these", on the allergy warning, or on the foods they don't like when there is no allergy. */
function makeWithoutButton(actions: RecipeActions | null, t: (key: string) => string, strong: boolean): ReactNode {
  if (!actions?.canFix) return null;
  return (
    <NoticeButton icon={<WandSparkles />} strong={strong} haspopup trackId="recipe.avoid.make_without" onClick={() => actions.open({ kind: "fix" })}>
      {t("avoid.makeWithout")}
    </NoticeButton>
  );
}

/**
 * Ingredients from the cook's allergies, right under the title and before any button that starts cooking (PIN-259).
 * The cook's answers can arrive after the page is drawn: the region around the warning is always there, so a screen
 * reader says it when it comes in. Empty, it takes up no room (the margin cancels the details tile's gap).
 *
 * When their allergies couldn't be read (`onCheckAgain`), it says the recipe wasn't checked, so that never looks like
 * "nothing found" (PIN-266).
 */
export function AllergyWarning({
  display,
  avoid,
  onCheckAgain,
  ...region
}: { display: RecipeDisplay; avoid: AvoidMatches | null; onCheckAgain?: () => Promise<boolean> } & Omit<HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const { t } = useTranslation();
  const actions = useRecipeActions();
  const allergies = avoid?.allergies ?? [];
  return (
    <div {...region} aria-live="polite" className="empty:-mt-3.5 md:empty:-mt-[18px]">
      {allergies.length > 0 ? (
        <Notice
          testId="allergy-warning"
          tone="danger"
          icon={<CircleAlert />}
          title={t("avoid.bannerAllergyTitle")}
          action={makeWithoutButton(actions, t, true)}
          className="rounded-2xl px-4 py-3.5"
        >
          <HitList hits={allergies} direction={display.direction} label={(hit) => (hit.allergen ? t(`avoid.allergens.${hit.allergen}`) : hit.item)} />
          <p className="mt-2 text-xs text-muted">{t("avoid.checkLabels")}</p>
        </Notice>
      ) : onCheckAgain ? (
        <NotChecked onCheckAgain={onCheckAgain} />
      ) : null}
    </div>
  );
}

function NotChecked({ onCheckAgain }: { onCheckAgain: () => Promise<boolean> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function checkAgain() {
    setBusy(true);
    const read = await onCheckAgain();
    setBusy(false);
    if (!read) showToast(t("avoid.uncheckedTitle"), "error");
  }
  return (
    <Notice
      testId="allergy-unchecked"
      tone="warning"
      icon={<TriangleAlert />}
      title={t("avoid.uncheckedTitle")}
      action={
        <NoticeButton icon={<RotateCw />} busy={busy} trackId="recipe.avoid.check_again" onClick={() => void checkAgain()}>
          {t("common.tryAgainAction")}
        </NoticeButton>
      }
      className="rounded-2xl px-4 py-3.5"
    >
      <p className="text-text">{t("avoid.uncheckedBody")}</p>
    </Notice>
  );
}

/**
 * What the reader should know before cooking: ingredients they don't like (their allergies are under the title: AllergyWarning), something in the recipe that
 * looks wrong (PIN-231; "Got it" puts it away on a saved recipe), an import that missed details or was guessed, a remix, and a translation. On a saved recipe each one offers its fix: "Make it without
 * these", Repair, "Revert to original", "Show original language", and "Translate" when the recipe is in another
 * language than the app's (PIN-135). A saved recipe adapted to the cook's kitchen says so under its title instead
 * (MadeYoursStrip); one that isn't saved says it here.
 *
 * A treat for a pet (PIN-243) starts with how much of it to give, and to check the peanut butter for xylitol.
 */
export function RecipeNotices({
  display,
  avoid,
  pets = null,
  petsClear = null,
  languageToggle,
}: {
  display: RecipeDisplay;
  avoid: AvoidMatches | null;
  /** What in it is bad for the cook's pets; null for nothing, or no pets. */
  pets?: PetWarning | null;
  /** The pets nothing bad was found for, when the lists could tell. */
  petsClear?: PetKey | "both" | null;
  /**
   * A recipe without actions (a Hub card) that has a saved translation into the app language: "Show original
   * language" on it, and the way back to the translation once the original is showing.
   */
  languageToggle?: LanguageToggle | null;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const actions = useRecipeActions();
  const { recipe } = display;
  const checkNotes = recipeNotesIn(recipe, language);
  const dislikes = avoid?.dislikes ?? [];
  const invented = recipeIsInvented(recipe);
  // An Ask Pinch recipe names the sites it was written from (PIN-65); null when it is not one.
  const askedFrom = askSources(recipe);
  const partial = recipe.extraction_status === "partial";
  const adaptedSummary = recipe.kitchen_adapted_summary?.trim();

  const notices: ReactNode[] = [];

  if (isPetTreat(recipe)) {
    notices.push(
      <Notice key="treat" tone="quiet" icon={<PawPrint />} testId="treat-note">
        <p className="text-text">{t("petTreats.note")}</p>
      </Notice>,
    );
    if (needsXylitolCheck({ treat_for: recipe.treat_for, ingredients: display.ingredients })) {
      notices.push(<Notice key="peanut-butter" tone="warning" icon={<TriangleAlert />} title={t("petTreats.peanutButter")} />);
    }
  }

  if (dislikes.length > 0) {
    notices.push(
      <Notice
        key="dislikes"
        tone="warning"
        icon={<TriangleAlert />}
        title={t("avoid.bannerDislikeTitle")}
        action={avoid?.allergies.length ? null : makeWithoutButton(actions, t, false)}
      >
        <HitList hits={dislikes} direction={display.direction} label={(hit) => hit.item} />
      </Notice>,
    );
  }
  if (checkNotes.length > 0) {
    notices.push(
      <Notice
        key="check"
        testId="check-notes"
        tone="warning"
        icon={<Eye />}
        title={t("recipe.notesTitle")}
        action={
          actions ? (
            <NoticeButton icon={<Check />} trackId="recipe.check_notes.dismiss" onClick={actions.dismissNotes}>
              {t("recipe.notesDismiss")}
            </NoticeButton>
          ) : null
        }
      >
        <ul className="mt-1 space-y-1 text-text">
          {checkNotes.map((note) => (
            <li key={note} dir="auto" className="text-start">
              {note}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">{t("recipe.notesHint")}</p>
      </Notice>,
    );
  }
  if (askedFrom) {
    notices.push(
      <Notice key="asked" tone="accent" icon={<Sparkles />} title={t("recipe.askedChip")} testId="asked-note">
        {askedFrom.length > 0 ? (
          <>
            <p className="text-muted">{t("recipe.askedFrom")}</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {askedFrom.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" data-track="recipe.asked.source" className="font-semibold text-primary-text underline-offset-4 hover:underline">
                    {source.site}
                  </a>
                </li>
              ))}
            </ul>
            {/* Written by a model, maybe for an allergy typed in the ask that no banner knows of (PIN-246). */}
            <p className="mt-2 text-xs text-muted">{t("avoid.checkLabels")}</p>
          </>
        ) : (
          <p className="text-muted">{t("recipe.askedNoSources")}</p>
        )}
      </Notice>,
    );
  } else if (invented) {
    notices.push(
      <Notice key="invented" tone="accent" icon={<Sparkles />} title={t("recipe.inventedChip")}>
        <p className="text-muted">{partial ? t("recipe.inventedPartial") : t("recipe.inventedBanner")}</p>
      </Notice>,
    );
  } else if (partial && recipeHasSource(recipe)) {
    notices.push(
      <Notice
        key="partial"
        tone="warning"
        icon={<TriangleAlert />}
        title={t("recipe.partialExtraction")}
        action={
          actions?.canRepair ? (
            <NoticeButton icon={<Wrench />} haspopup trackId="recipe.repair" busy={actions.busy.repair} onClick={() => actions.open({ kind: "repair" })}>
              {t("recipe.repairAction")}
            </NoticeButton>
          ) : null
        }
      >
        {actions?.canRepair ? <p className="text-muted">{t("recipe.repairHint")}</p> : null}
      </Notice>,
    );
  }
  if (actions) {
    const adapted = adaptationNotice(actions, t);
    if (adapted) notices.push(adapted);
  } else if (adaptedSummary) {
    notices.push(
      <Notice key="adapted" tone="primary" icon={<Info />} title={t("recipe.kitchenAdapted")}>
        <p className="text-text">{adaptedSummary}</p>
      </Notice>,
    );
  }
  if (pets) notices.push(<PetNotice key="pets" warning={pets} />);
  else if (petsClear) notices.push(<PetNothingFound key="pets" pets={petsClear} />);
  if (display.translated && display.contentLanguage) {
    notices.push(
      <Notice
        key="translated"
        tone="primary"
        icon={<Languages />}
        title={t("recipe.showingLanguage", { language: t(`languages.${display.contentLanguage}`) })}
        action={
          actions || languageToggle ? (
            <NoticeButton
              icon={<Undo2 className="rtl:-scale-x-100" />}
              trackId="recipe.show_original_language"
              onClick={actions ? actions.showOriginalLanguage : () => languageToggle?.setShowOriginal(true)}
            >
              {t("recipe.showOriginal")}
            </NoticeButton>
          ) : null
        }
      />,
    );
  } else if (!actions && languageToggle?.showingOriginal) {
    const source = resolveRecipeSourceLanguage(recipe);
    notices.push(
      <Notice
        key="translate"
        tone="primary"
        icon={<Languages />}
        title={t("web.recipeActions.inOtherLanguage", { language: t(`languages.${source}`, { defaultValue: source }) })}
        action={
          <NoticeButton icon={<Languages />} trackId="recipe.show_translation" onClick={() => languageToggle.setShowOriginal(false)}>
            {t("web.recipeActions.translateTo", { language: t(`languages.${languageToggle.language}`) })}
          </NoticeButton>
        }
      />,
    );
  } else if (actions?.translateOffer && actions.busy.translate) {
    notices.push(
      <div key="translate" role="status">
        <Notice
          testId="translating"
          tone="primary"
          icon={<span className="block h-5 w-5 animate-spin rounded-full border-[2.5px] border-primary/25 border-t-primary" />}
          title={t("recipe.translating")}
        />
      </div>,
    );
  } else if (actions?.translateOffer) {
    const source = resolveRecipeSourceLanguage(recipe);
    const target = t(`languages.${actions.translateOffer}`);
    notices.push(
      <Notice
        key="translate"
        testId="translate-offer"
        tone="primary"
        icon={<Languages />}
        title={t("web.recipeActions.inOtherLanguage", { language: t(`languages.${source}`, { defaultValue: source }) })}
        action={
          <NoticeButton icon={<Languages />} trackId="recipe.translate_to_app_language" onClick={actions.translateToAppLanguage}>
            {t("web.recipeActions.translateTo", { language: target })}
          </NoticeButton>
        }
      />,
    );
  }

  if (notices.length === 0) return null;
  return <div className="grid gap-3">{notices}</div>;
}

/** A remix made on this visit, with what changed and the way back. */
function adaptationNotice(actions: RecipeActions, t: (key: string, values?: Record<string, unknown>) => string): ReactNode {
  const { adaptation } = actions;
  if (adaptation?.kind !== "remix") return null;
  return (
    <Notice
      key="adapted"
      testId="adaptation-notice"
      tone="primary"
      icon={<WandSparkles />}
      title={t("recipe.variantVersion", { variant: t(`recipe.variants.${adaptation.variant}.label`) })}
      action={
        actions.canRevert ? (
          <NoticeButton icon={<Undo2 className="rtl:-scale-x-100" />} trackId="recipe.remix.revert" busy={actions.busy.revert} onClick={actions.revert}>
            {t("recipe.revertOriginal")}
          </NoticeButton>
        ) : null
      }
    >
      {adaptation.summary ? <p className="text-text">{adaptation.summary}</p> : null}
    </Notice>
  );
}
