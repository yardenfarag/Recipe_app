"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { hasAllergies } from "@shared/lib/avoidList";
import { EMPTY_KITCHEN_PROFILE, kitchenProfileIsEmpty, type KitchenProfile } from "@shared/lib/kitchenProfile";
import { madeYours, madeYoursLine, offersMakeItMine, swapsSinceOriginal, type MadeYoursItem } from "@shared/lib/madeYours";
import { isPetTreat } from "@shared/lib/petTreats";

import { useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { MadeYoursSheet } from "@/components/recipe/MadeYoursSheet";
import { MadeYoursStrip } from "@/components/recipe/MadeYoursStrip";
import type { ReadingChoices, RecipeDisplay } from "@/components/recipe/types";
import { useHomeNames } from "@/lib/pantry/useHomeNames";

type Props = {
  display: RecipeDisplay;
  choices: ReadingChoices;
  /** Null for a guest, and while it loads. */
  profile: KitchenProfile | null;
  /** False when the profile couldn't be read: then nothing is said about, or offered from, the cook's answers. */
  known: boolean;
  /** Where the recipe opens for this cook (`startingServings`). */
  opensAt: number;
  /** A Snap saved it a moment ago. */
  justSaved: boolean;
};

const INVITE_KEY = "pinch:kitchenInviteDismissed";

function inviteDismissed(): boolean {
  try {
    return window.localStorage.getItem(INVITE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * The "Made yours" strip and its sheet for the recipe on screen. A saved recipe also knows what's at home, can be
 * adapted from here, and can be put back; one that isn't saved only shows how it is read (servings, amounts, habits).
 * A treat for a pet (PIN-243) has none: it isn't made to suit the cook.
 */
export function MadeYours(props: Props) {
  const actions = useRecipeActions();
  if (isPetTreat(props.display.recipe)) return null;
  const saved = actions != null && actions.display.recipe.id === props.display.recipe.id;
  return saved ? <SavedMadeYours {...props} /> : <Strip {...props} homeNames={NO_NAMES} homeKnown={false} />;
}

const NO_NAMES: string[] = [];

function SavedMadeYours(props: Props) {
  const { names, failed } = useHomeNames(true);
  return <Strip {...props} saved homeNames={names ?? NO_NAMES} homeKnown={names !== null || failed} />;
}

function Strip({
  display,
  choices,
  profile,
  known,
  opensAt,
  justSaved,
  saved = false,
  homeNames,
  homeKnown,
}: Props & { saved?: boolean; homeNames: string[]; homeKnown: boolean }) {
  const { t } = useTranslation();
  const context = useRecipeActions();
  const actions = saved ? context : null;
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(inviteDismissed);
  const { recipe } = display;
  const kitchen = profile ?? EMPTY_KITCHEN_PROFILE;
  // A remix keeps its own notice (RecipeNotices); this is for what was fitted to the cook's kitchen.
  const adapted = actions?.adaptation?.kind === "kitchen" ? actions.adaptation : null;
  // In a translation the names on screen are others than the kept original's.
  const swaps = adapted && !display.translated ? swapsSinceOriginal(recipe, kitchen) : [];

  const ownServings = Math.max(1, recipe.servings);
  const fitted = madeYours({
    ingredients: display.ingredients,
    ownServings,
    servings: choices.servings,
    adapted: adapted !== null,
    swaps,
    fromNote: Boolean(recipe.kitchen_original?.from_note),
    profile: kitchen,
    system: choices.system,
    homeNames,
  });
  // Someone Pinch knows nothing about (a guest) has nothing made theirs by it, but an adapted recipe keeps its way back.
  const items = profile || adapted ? steadyItems(fitted, choices, opensAt !== ownServings) : [];
  const line = items.length > 0 ? madeYoursLine(items, t) : "";

  const offered = Boolean(actions && known && profile && !actions.adaptation && !actions.fitting && offersMakeItMine({ profile, recipe, justSaved }));
  // Having a pet says nothing about how the cook eats, so it doesn't take the invitation away.
  const invited = Boolean(actions && known && homeKnown && profile && kitchenProfileIsEmpty({ ...profile, pets: undefined })) && !dismissed && !line && !offered && !actions?.fitting;
  const revert = adapted && actions?.canRevert ? { busy: actions.busy.revert, onRevert: actions.revert } : null;

  return (
    <>
      <MadeYoursStrip
        line={line}
        onOpen={() => setOpen(true)}
        swaps={justSaved || actions?.madeMine ? swaps : []}
        direction={display.direction}
        working={actions?.fitting === "working" && !adapted}
        labelsNote={adapted !== null && hasAllergies(kitchen)}
        revert={revert}
        offer={offered ? () => actions?.open({ kind: "mine" }) : null}
        invite={
          invited
            ? {
                onDismiss: () => {
                  setDismissed(true);
                  try {
                    window.localStorage.setItem(INVITE_KEY, "true");
                  } catch {
                    // Put away for this visit only.
                  }
                },
              }
            : null
        }
      />
      <MadeYoursSheet open={open} onOpenChange={setOpen} display={display} choices={choices} items={items} adapted={adapted} swaps={swaps} revert={revert} />
    </>
  );
}

/**
 * The strip stays, or stays away, while the servings stepper is used: coming and going would push the stepper from
 * under the pointer. So a count picked by hand doesn't bring it in by itself, and passing the recipe's own count on
 * the way ("for 4") doesn't take it out.
 */
function steadyItems(items: MadeYoursItem[], { servings, system }: ReadingChoices, opensScaled: boolean): MadeYoursItem[] {
  const onlyReading = items.every((item) => item.kind === "servings" || item.kind === "units");
  if (!onlyReading) return items;
  return opensScaled
    ? [
        { kind: "servings", count: servings },
        { kind: "units", system },
      ]
    : [];
}
