"use client";

import type { User } from "@supabase/supabase-js";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { HeardAboutSource } from "@shared/lib/productEvents";
import { markAccountOnboarded } from "@shared/lib/supabase/onboarding";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { OnboardingFrame } from "@/components/onboarding/OnboardingFrame";
import { PantryIntroDialog } from "@/components/pantry/PantryIntroDialog";
import type { FitChoice } from "@/components/onboarding/FitStep";
import { AvoidStep, DietStep, FitStep, HeardStep } from "@/components/onboarding/OnboardingSteps";
import { LoadingState } from "@/components/ui/States";
import { captureHeardAbout, captureOnboardingCompleted } from "@/lib/analytics";
import { finishOnboardingOnDevice } from "@/lib/onboarding/device";
import { afterOnboardingPath, afterQuestionsPath, FIRST_RECIPES_PATH } from "@/lib/onboarding/paths";
import { nextStep, parseOnboardingStep, previousStep, stepPath, stepsFor, type OnboardingStep } from "@/lib/onboarding/steps";
import { useOnboardingStart } from "@/lib/onboarding/useOnboardingStart";
import { useKitchenSettings } from "@/lib/settings/useKitchenSettings";
import { getSupabase } from "@/lib/supabase";

/**
 * The first-run questions for a new account (PIN-140): diets and servings, then allergies and dislikes, then whether to
 * fit every recipe to those answers (skipped when there are none), then how they heard about Pinch. Answers save on the account as they're given, in the same places the mobile app and Settings use
 * (`profiles.kitchen`); finishing or skipping records it on the account (`user_metadata.onboarded_at`) so no other
 * device asks again, and goes on to `next` (the Library, where the first recipe starts).
 */
export function OnboardingFlow() {
  const { user } = useAuth();
  // The layout only shows this page signed in.
  if (!user) return <LoadingState className="min-h-dvh" />;
  return <Flow user={user} />;
}

function Flow({ user }: { user: User }) {
  const router = useRouter();
  const params = useSearchParams();
  const { language } = useLanguage();
  const next = afterOnboardingPath(params.get("next"));
  const step = parseOnboardingStep(params.get("step"));
  const start = useOnboardingStart(user, () => router.replace(next));
  const kitchen = useKitchenSettings();
  const steps = stepsFor(kitchen.profile, step);
  /** Kept here, so it is still picked when they come back to that question. */
  const [fit, setFit] = useState<FitChoice | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [pantryAsk, setPantryAsk] = useState(false);
  /** Steps this page pushed onto the browser's history, so Back can return through them. */
  const pushed = useRef(0);
  const shownStep = useRef<OnboardingStep | null>(null);

  // A new question: focus its heading, so a screen reader starts there and the keyboard goes on from it.
  useEffect(() => {
    if (start !== "asking") return;
    const first = shownStep.current === null;
    shownStep.current = step;
    if (first) return;
    const heading = document.querySelector<HTMLElement>("#main h1");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step, start]);

  function goTo(target: OnboardingStep) {
    pushed.current += 1;
    router.push(stepPath(target, next));
  }

  function goForward() {
    const target = nextStep(step, steps);
    if (target) goTo(target);
  }

  function goBack() {
    const target = previousStep(step, steps);
    if (!target) return;
    if (pushed.current > 0) {
      pushed.current -= 1;
      router.back();
    } else {
      router.replace(stepPath(target, next));
    }
  }

  function finish(source: HeardAboutSource | null = null) {
    if (finishing) return;
    setFinishing(true);
    if (source) captureHeardAbout({ source });
    captureOnboardingCompleted({ locale: language });
    finishOnboardingOnDevice();
    // This browser already knows; the account tells the other devices. A failure here only means the phone may ask.
    void markAccountOnboarded(getSupabase()).catch((error: unknown) =>
      console.warn("[onboarding] could not save on the account", error instanceof Error ? error.message : error),
    );
    // Headed for the Library: first offer to fill the pantry (PIN-181), then pick a first recipe from the Hub (it moves
    // on by itself if they have some). Someone who came to save a shared recipe goes straight back to it.
    const target = afterQuestionsPath(next);
    if (target === FIRST_RECIPES_PATH) setPantryAsk(true);
    else router.replace(target);
  }

  if (start === "checking") return <LoadingState className="min-h-dvh" />;

  return (
    <OnboardingFrame step={step} steps={steps} onGoTo={goTo} onSkip={step === "heard" || finishing ? undefined : () => finish()}>
      {step === "diet" ? <DietStep kitchen={kitchen} onNext={goForward} /> : null}
      {step === "avoid" ? <AvoidStep kitchen={kitchen} onBack={goBack} onNext={goForward} /> : null}
      {step === "fit" ? <FitStep kitchen={kitchen} choice={fit} onChoose={setFit} onBack={goBack} onNext={goForward} /> : null}
      {step === "heard" ? <HeardStep onBack={goBack} onAnswer={finish} busy={finishing} /> : null}
      <PantryIntroDialog
        open={pantryAsk}
        onNow={() => router.replace(`/pantry/scan?next=${encodeURIComponent(FIRST_RECIPES_PATH)}`)}
        onLater={() => router.replace(FIRST_RECIPES_PATH)}
      />
    </OnboardingFrame>
  );
}
