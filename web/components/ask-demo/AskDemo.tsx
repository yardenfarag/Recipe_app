"use client";

/**
 * PIN-65 DEMO, only with NEXT_PUBLIC_ASK_DEMO=1: Ask Pinch from the Library bar, as PIN-211 picked. Typed text that isn't a
 * link offers "Ask Pinch for …" under the bar; the flow runs in a sheet (questions, a checklist wait with the real
 * sources, the recipe card) and the recipe opens in the real unsaved preview.
 *
 * The copy is English and Hebrew right here, not in the five locale files: none of it ships as written.
 */
import { Check, ChefHat, ExternalLink, Loader2, Sparkles, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorAlert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";
import { setSnapDraft } from "@/lib/snap/draft";

import { AskQuestions } from "./AskQuestions";
import { rememberAskSources } from "./askSources";
import { type AskSource, phaseStage, useAskDemo } from "./useAskDemo";

const ASK_MAX = 500;
/** The real pages shown under "Inspired by", and named on the recipe screen. */
const SHOWN_SOURCES = 4;

function askCopy(language: string) {
  return language.startsWith("he")
    ? {
        title: "בקשו מ-Pinch",
        askFor: (text: string) => `לבקש מ-Pinch: "${text}"`,
        stages: ["קוראים מה ביקשת", "מחפשים ברשת את הגרסאות האהובות", "כותבים לך מתכון מהמובילים", "מציירים את המנה"],
        inspiredBy: "בהשראת",
        ready: "המתכון מוכן",
        minutes: "דק׳",
        servings: "מנות",
        ingredients: "מצרכים",
        open: "פתיחת המתכון",
        surprise: "תפתיעו אותי",
        refused: "זה לא משהו ש-Pinch מכין. נסו לבקש מנה או משקה.",
        failed: "משהו השתבש. נסו שוב.",
        questionOf: (i: number, n: number) => `שאלה ${i} מתוך ${n}`,
        other: "אחר…",
        otherPlaceholder: "כתבו בעצמכם",
        continue: "המשך",
      }
    : {
        title: "Ask Pinch",
        askFor: (text: string) => `Ask Pinch for "${text}"`,
        stages: ["Reading your ask", "Searching the web for the best-loved versions", "Writing your recipe from the top ones", "Drawing the dish"],
        inspiredBy: "Inspired by",
        ready: "Your recipe is ready",
        minutes: "min",
        servings: "servings",
        ingredients: "ingredients",
        open: "Open the recipe",
        surprise: "Surprise me",
        refused: "That's not something Pinch makes. Try asking for a dish or a drink.",
        failed: "Something went wrong. Try again.",
        questionOf: (i: number, n: number) => `Question ${i} of ${n}`,
        other: "Other…",
        otherPlaceholder: "Type your own",
        continue: "Continue",
      };
}

/** Mounted under the Library's bar. Offers nothing for an empty bar, a link or a pasted recipe. */
export function AskDemo({ text }: { text: string }) {
  const { i18n } = useTranslation();
  const language = i18n.language || "en";
  const copy = askCopy(language);
  const router = useRouter();
  const demo = useAskDemo(language);
  const [open, setOpen] = useState(false);
  const ask = text.trim();
  const stage = phaseStage(demo.phase);
  const recipe = demo.recipe;
  const shown = demo.sources.filter((s) => s.recipe).slice(0, SHOWN_SOURCES);

  // A link goes to Snap and a pasted recipe to import, so neither is offered as an ask. The sheet stays mounted
  // either way, so editing the bar never cuts off a run.
  const offered = Boolean(ask) && !/^https?:\/\//i.test(ask) && ask.length <= ASK_MAX;

  const start = () => {
    setOpen(true);
    void demo.start(ask);
  };

  const openRecipe = async () => {
    if (!recipe) return;
    const draft = await setSnapDraft(recipe);
    // The preview's "Asked Pinch" label and "Written for you" notice name these.
    rememberAskSources(draft.id, shown.slice(0, 3).map((s) => s.host));
    // Next keeps the Library's state while the preview is open, so close the sheet or it greets the cook on return.
    setOpen(false);
    router.push("/recipe/preview");
  };

  return (
    <>
      {offered ? (
      <button
        type="button"
        onClick={start}
        className="mt-2 flex min-h-13 w-full items-center gap-3 rounded-tile border border-border bg-surface px-4 text-start transition-colors hover:bg-element"
      >
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
          <Sparkles className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-text">{copy.askFor(ask.slice(0, 80))}</span>
      </button>
      ) : null}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={copy.title} description={`“${ask.slice(0, 120)}”`}>
          {demo.phase === "refused" ? (
            <ErrorAlert>{copy.refused}</ErrorAlert>
          ) : demo.phase === "error" ? (
            <ErrorAlert>{copy.failed}</ErrorAlert>
          ) : demo.phase === "questions" ? (
            <AskQuestions questions={demo.questions} skipLabel={copy.surprise} copy={copy} onDone={(answers) => void demo.answer(answers)} />
          ) : demo.phase === "done" && recipe ? (
            <div className="flex flex-col gap-4">
              {recipe.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a storage URL, local in the demo
                <img src={recipe.image_url} alt="" className="aspect-[4/3] w-full rounded-tile object-cover" />
              ) : (
                <div className="grid aspect-[4/3] place-items-center rounded-tile bg-primary-soft text-primary-text">
                  <ChefHat aria-hidden className="h-14 w-14" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold tracking-wide text-muted">
                  {copy.ready}
                  {demo.seconds ? ` · ${demo.seconds} s` : ""}
                </p>
                <h3 className="font-display text-2xl font-bold text-text">{recipe.title}</h3>
                <p className="text-sm text-muted">
                  {[
                    recipe.estimated_time_minutes ? `${recipe.estimated_time_minutes} ${copy.minutes}` : null,
                    `${recipe.servings} ${copy.servings}`,
                    recipe.calories ? `${Math.round(recipe.calories / Math.max(1, recipe.servings))} kcal` : null,
                    `${recipe.ingredients.length} ${copy.ingredients}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Sources sources={shown} label={copy.inspiredBy} />
              <Button onClick={() => void openRecipe()}>
                <ChefHat aria-hidden className="h-4 w-4" />
                {copy.open}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <ol className="flex flex-col gap-3" aria-live="polite">
                {copy.stages.map((label, i) => (
                  <li key={label} className={cn("flex items-center gap-3 text-[15px]", i > stage ? "text-muted" : "text-text")}>
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-element">
                      {i < stage ? (
                        <Check aria-hidden className="h-4 w-4 text-success" />
                      ) : i === stage ? (
                        <Loader2 aria-hidden className="h-4 w-4 animate-spin text-primary-text" />
                      ) : null}
                    </span>
                    <span className={cn(i === stage && "font-semibold")}>{label}</span>
                  </li>
                ))}
              </ol>
              <Sources sources={shown} label={copy.inspiredBy} />
              {recipe ? <p className="font-display text-lg font-bold text-text">{recipe.title}</p> : null}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The real pages the recipe is written from, with their stars. */
function Sources({ sources, label }: { sources: AskSource[]; label: string }) {
  if (!sources.length) return null;
  return (
    <div className="rounded-tile bg-element p-3">
      <p className="mb-2 text-xs font-semibold text-muted">{label}</p>
      <ul className="flex flex-col gap-1.5">
        {sources.map((source) => (
          <li key={source.url} className="flex items-center justify-between gap-3 text-sm">
            <a href={source.url} target="_blank" rel="noreferrer" dir="ltr" className="flex min-w-0 items-center gap-1.5 text-text hover:underline">
              <span className="truncate">{source.host}</span>
              <ExternalLink aria-hidden className="h-3 w-3 shrink-0 text-muted" />
            </a>
            {source.rating ? (
              <span dir="ltr" className="flex shrink-0 items-center gap-1 text-muted tabular-nums">
                <Star aria-hidden className="h-3.5 w-3.5 fill-current text-accent-text" />
                {source.rating.value.toFixed(1)} · {source.rating.count.toLocaleString()}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
