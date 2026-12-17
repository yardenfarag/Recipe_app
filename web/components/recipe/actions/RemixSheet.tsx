"use client";

import {
  Bone,
  Carrot,
  Cat,
  CheckCheck,
  ChevronRight,
  Dog,
  Dumbbell,
  Egg,
  Fish,
  Grape,
  Leaf,
  MilkOff,
  Salad,
  Sprout,
  UtensilsCrossed,
  WheatOff,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import { RECIPE_REMIX_LIMIT } from "@shared/lib/quotas";
import { PET_VARIANTS, petOfVariant, RECIPE_VARIANTS, type PetVariantKey, type RecipeVariantKey } from "@shared/lib/recipeVariants";
import { clearRemixJob, getRemixJob, remixJobHasTakes } from "@shared/lib/remixJobs";
import { remixStatusLines } from "@shared/lib/snapProgress";
import type { RemixTake, TransformedRecipePayload } from "@shared/lib/supabase/transformRecipe";

import { RemixTakeDetail } from "@/components/recipe/remix/RemixTakeDetail";
import { RemixTakes } from "@/components/recipe/remix/RemixTakes";
import { useRemixJob } from "@/components/recipe/remix/useRemixJob";
import type { RecipeDisplay } from "@/components/recipe/types";
import { ProgressWait } from "@/components/snap/SnapProgress";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetClose, SheetContent } from "@/components/ui/Sheet";
import {
  remixFailureMessage,
  remixFailureOf,
  remixKey,
  remixKind,
  remixNote,
  remixRequestOf,
  startRemix,
  takePayload,
  type PresetKind,
  type RemixRequest,
} from "@/lib/recipe/actions/remix";

type StyleKey = Exclude<RecipeVariantKey, "custom">;

const STYLE_ICONS: Record<StyleKey, LucideIcon> = {
  healthier: Leaf,
  vegan: Sprout,
  vegetarian: Carrot,
  gluten_free: WheatOff,
  dairy_free: MilkOff,
  low_carb: Salad,
  high_protein: Dumbbell,
  keto: Egg,
  mediterranean: Grape,
  paleo: Bone,
  pescatarian: Fish,
  halal: UtensilsCrossed,
  kosher: CheckCheck,
  dog_friendly: Dog,
  cat_friendly: Cat,
};

const STYLES = RECIPE_VARIANTS.map((variant) => variant.key).filter((key): key is Exclude<StyleKey, PetVariantKey> => key !== "custom");
const PET_STYLES = PET_VARIANTS.map((variant) => variant.key);

/** The most a custom request can say; the server cuts it there too. */
const MAX_INSTRUCTION = 400;

/** What Pinch says while a remix works, in order (shared/lib/snapProgress.ts). */
const REMIX_LINES = remixStatusLines();

/** How long the full ring shows when a remix finishes in front of the cook, before the takes come in. */
const FINISH_MS = 450;

type Props = {
  open: boolean;
  /** "Make it without these" or "Make it mine": run this request as soon as the sheet opens, and land on the result. */
  preset: string | null;
  /** Which of these the preset is. */
  presetKind?: PresetKind;
  /** The cook's note behind a preset of kind "note". */
  presetNote?: string;
  /** The reader's allergies, added to every remix so an adapted recipe never brings one in. */
  allergies: string | null;
  /** A line under the result, such as the reminder to check labels. */
  notice?: string;
  display: RecipeDisplay;
  /** Spoons or grams, for the amounts in a take. */
  system?: MeasurementSystem;
  onClose: () => void;
  /**
   * Saves the version; `kind` says whether it is a remix or an adaptation to the kitchen, and `note` which note it came
   * from. Throws when saving failed; the sheet stays open and says so.
   */
  onApply: (result: TransformedRecipePayload, variant: RecipeVariantKey, kind: RemixRequest["kind"], note?: string) => Promise<void>;
  onOutOfCredits: (needed?: number) => void;
};

/**
 * Remix (healthier, vegan… or in your own words), "Make it without these" and "Make it mine". A remix comes back as a few takes
 * (PIN-204); the cook opens one to see every change, can put it beside the original, and only "Use this one"
 * replaces the recipe. The request runs as this recipe's remix job (shared/lib/remixJobs.ts), so the cook can close
 * the sheet while it works and find the wait, or the takes, when they open it again. A side panel on wide screens,
 * a sheet from the bottom on phones.
 */
export function RemixSheet(props: Props) {
  const { open, onClose, display } = props;
  const [locked, setLocked] = useState(false);
  const close = () => {
    // A failure has been seen once it was on screen; the next opening starts from the styles.
    const key = remixKey(display);
    if (getRemixJob(key)?.status === "failed") clearRemixJob(key);
    onClose();
  };
  return (
    <Sheet open={open} onOpenChange={(next) => !next && !locked && close()}>
      {open ? <Body {...props} onClose={close} onLock={setLocked} /> : null}
    </Sheet>
  );
}

function Body({
  preset,
  presetKind = "fix",
  presetNote,
  allergies,
  notice,
  display,
  system = "original",
  onClose,
  onApply,
  onOutOfCredits,
  onLock,
}: Props & { onLock: (locked: boolean) => void }) {
  const { t } = useTranslation();
  const key = remixKey(display);
  const job = useRemixJob(key);
  const kind = job ? remixKind(key) : preset ? presetKind : "remix";
  const [instruction, setInstruction] = useState("");
  const [openTake, setOpenTake] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fieldId = useId();

  function resetView() {
    setOpenTake(null);
    setCompare(false);
    setSaveError(null);
  }

  function run(request: RemixRequest) {
    resetView();
    void startRemix(display, request, allergies);
  }

  // A preset ("Make it without these", "Make it mine") starts at once, once per opening, unless this recipe's remix is still working (there
  // is one at a time) or its answer is already waiting.
  const started = useRef(false);
  useEffect(() => {
    if (!preset || started.current) return;
    started.current = true;
    const current = getRemixJob(key);
    const waits = current?.status === "done" && remixKind(key) === presetKind && remixNote(key) === presetNote;
    if (current?.status === "running" || waits) return;
    void startRemix(display, { kind: presetKind, instruction: preset, note: presetNote }, allergies);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  // A remix whose first takes arrive in front of the cook fills the ring for a moment before they come in. Worked
  // out while rendering, so the takes never flash up before the full ring. The takes show as they are ready, while
  // more may still be on the way (PIN-206).
  const hasTakes = remixJobHasTakes(job);
  const moreComing = job?.status === "running";
  const [watched, setWatched] = useState<number | null>(null);
  const [finishShown, setFinishShown] = useState<number | null>(null);
  if (job?.status === "running" && !hasTakes && watched !== job.startedAt) setWatched(job.startedAt);
  const finishing = Boolean(job) && hasTakes && watched === job?.startedAt && finishShown !== job?.startedAt;
  const finishedAt = finishing && job ? job.startedAt : null;
  useEffect(() => {
    if (finishedAt === null) return;
    const timer = window.setTimeout(() => setFinishShown(finishedAt), FINISH_MS);
    return () => window.clearTimeout(timer);
  }, [finishedAt]);

  // Out of credits goes to the credits dialog, and the sheet back to the styles.
  const failure = job?.status === "failed" ? remixFailureOf(job.result) : null;
  useEffect(() => {
    if (failure?.reason !== "no_credits") return;
    clearRemixJob(key);
    onOutOfCredits(failure.needed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure?.reason]);

  // The takes build in once per answer, not again on the way back from one of them.
  const [revealedFor, setRevealedFor] = useState<number | null>(null);
  const waiting = (job?.status === "running" && !hasTakes) || finishing;
  const takes = !waiting && job && job.status !== "failed" ? job.takes : null;
  const reveal = Boolean(takes) && job?.startedAt !== revealedFor;
  useEffect(() => {
    if (!reveal || !job) return;
    const timer = window.setTimeout(() => setRevealedFor(job.startedAt), 1000);
    return () => window.clearTimeout(timer);
  }, [reveal, job]);

  function remixWithWords() {
    const words = instruction.trim();
    if (words) run({ kind: "remix", variant: "custom", instruction: words });
  }

  function onFieldKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter alone makes a new line; Ctrl/Cmd+Enter sends, as in most chat boxes.
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      remixWithWords();
    }
  }

  /** Back to the styles: the answer on screen is no longer wanted. */
  function pickAgain() {
    resetView();
    clearRemixJob(key);
  }

  async function use(take: RemixTake, variant: RecipeVariantKey) {
    setSaving(true);
    setSaveError(null);
    onLock(true);
    try {
      const from = remixNote(key);
      await (from ? onApply(takePayload(take), variant, kind, from) : onApply(takePayload(take), variant, kind));
      onLock(false);
      clearRemixJob(key);
      onClose();
    } catch {
      onLock(false);
      setSaving(false);
      setSaveError(t("web.recipeActions.saveFailed"));
    }
  }

  const title = kind === "fix" ? t("avoid.makeWithout") : kind === "mine" ? t("madeYours.makeMine") : kind === "note" ? t("madeYours.noteYes") : t("recipe.remixTitle");
  // One take with nothing to choose between (a preset, or a server before PIN-204) opens straight away. A remix's takes stay a list, even of one, since more may still come (PIN-206).
  const single = takes?.length === 1 && !moreComing && (kind !== "remix" || !takes[0].name);
  const take = takes ? (single ? takes[0] : takes.find((candidate) => candidate.id === openTake)) : undefined;
  const picking = !waiting && !takes;
  const forPet = job ? petOfVariant(job.request.variant) !== null : false;

  let footer: ReactNode = undefined;
  if (take && job && job.status !== "failed") {
    const variant = job.request.variant;
    footer = (
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" trackId="recipe.remix.pick_different" disabled={saving} onClick={pickAgain}>
          {t("recipe.remixPickDifferent")}
        </Button>
        <Button trackId="recipe.remix.apply" busy={saving} onClick={() => void use(take, variant)}>
          {t("recipe.remixUseThis")}
        </Button>
      </div>
    );
  } else if (takes) {
    footer = (
      <Button variant="ghost" className="w-full sm:ms-auto sm:w-auto" trackId="recipe.remix.pick_different" onClick={pickAgain}>
        {t("recipe.remixPickDifferent")}
      </Button>
    );
  }

  return (
    <SheetContent
      title={title}
      description={display.title}
      // Side by side needs the room: the panel widens on wide screens while comparing.
      className={take && compare ? "md:max-w-3xl lg:max-w-4xl" : undefined}
      footer={footer}
    >
      {waiting && job ? (
        <ProgressWait
          kind="remix"
          lines={REMIX_LINES}
          startedAt={job.startedAt}
          finished={finishing}
          className="min-h-[24rem] gap-6 border-0 bg-transparent px-0 py-4"
        >
          <div className="flex max-w-xs flex-col items-center gap-4">
            <p className="text-[15px] leading-relaxed text-muted">{t("recipe.remixLeaveHint")}</p>
            <SheetClose asChild>
              <Button variant="secondary" size="sm" trackId="recipe.remix.leave">
                {t("common.close")}
              </Button>
            </SheetClose>
          </div>
        </ProgressWait>
      ) : null}

      {take ? (
        <RemixTakeDetail
          key={take.id}
          take={take}
          display={display}
          system={system}
          notice={notice}
          petNote={forPet ? t("pets.remixNote") : undefined}
          compare={compare}
          onCompareChange={setCompare}
          onBack={single ? undefined : resetView}
        />
      ) : takes ? (
        <RemixTakes
          takes={takes}
          direction={display.direction}
          reveal={reveal}
          pending={moreComing}
          onOpen={(next) => setOpenTake(next.id)}
        />
      ) : null}

      {saveError ? (
        <p role="alert" className="mt-4 text-sm font-medium text-danger">
          {saveError}
        </p>
      ) : null}

      {picking ? (
        <div className="flex flex-col gap-6">
          <p className="text-[15px] leading-relaxed text-muted">{t("recipe.remixHint", { limit: RECIPE_REMIX_LIMIT })}</p>

          {failure && failure.reason !== "no_credits" && job ? (
            <div role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm">
              <p className="font-medium text-danger">{t(...remixFailureMessage(failure.reason))}</p>
              {failure.reason === "timeout" ? (
                <Button variant="link" className="mt-1.5 -ms-1" trackId="recipe.remix.try_again" onClick={() => run(remixRequestOf(job, kind, remixNote(key)))}>
                  {t("recipe.remixTryAgain")}
                </Button>
              ) : failure.reason !== "limit" ? (
                <Button variant="link" className="mt-1.5 -ms-1" trackId="recipe.remix.try_another" onClick={pickAgain}>
                  {t("recipe.remixTryAnother")}
                </Button>
              ) : null}
            </div>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              remixWithWords();
            }}
          >
            <label htmlFor={fieldId} className="text-sm font-semibold text-text">
              {t("recipe.remixCustomTitle")}
            </label>
            <textarea
              id={fieldId}
              value={instruction}
              maxLength={MAX_INSTRUCTION}
              rows={3}
              placeholder={t("recipe.remixCustomPlaceholder")}
              onChange={(event) => setInstruction(event.target.value)}
              onKeyDown={onFieldKeyDown}
              className="mt-1.5 block w-full resize-none rounded-2xl border border-border bg-surface px-4 py-3 text-base text-text placeholder:text-muted/80 hover:border-muted/60 focus:border-primary focus:ring-4 focus:ring-primary/15"
            />
            <Button type="submit" variant="secondary" className="mt-2.5" trackId="recipe.remix.custom" disabled={!instruction.trim()} fullWidth>
              {t("recipe.remixCustomAction")}
            </Button>
          </form>

          <StyleList title={t("web.recipeActions.pickStyle")} styles={STYLES} onPick={(style) => run({ kind: "remix", variant: style })} />
          {/* Not a diet: last, and under a heading of its own (PIN-241). */}
          <StyleList title={t("pets.remixTitle")} styles={PET_STYLES} onPick={(style) => run({ kind: "remix", variant: style })} />
        </div>
      ) : null}
    </SheetContent>
  );
}

/** Remixes that start with one click, under a heading. */
function StyleList({ title, styles, onPick }: { title: string; styles: readonly StyleKey[]; onPick: (style: StyleKey) => void }) {
  const { t } = useTranslation();
  return (
    <section aria-label={title}>
      <h3 className="mb-2.5 text-sm font-semibold text-text">{title}</h3>
      <ul className="flex flex-col gap-2">
        {styles.map((style) => {
          const Icon = STYLE_ICONS[style];
          return (
            <li key={style}>
              <button
                type="button"
                data-track={`recipe.remix.${style}`}
                onClick={() => onPick(style)}
                className="flex w-full items-center gap-3.5 rounded-2xl border border-border bg-surface px-3.5 py-3 text-start transition-colors hover:bg-element"
              >
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-text">{t(`recipe.variants.${style}.label`)}</span>
                  <span className="block text-sm text-muted">{t(`recipe.variants.${style}.description`)}</span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted rtl:rotate-180" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
