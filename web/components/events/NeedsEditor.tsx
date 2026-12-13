"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ALLERGEN_KEYS, MAX_AVOID_ITEM_CHARS } from "@shared/lib/avoidList";
import { needName, needReach, needTitle } from "@shared/lib/events/eventView";
import { cleanNeeds, EVENT_DIETS, MAX_EVENT_NEEDS, needId } from "@shared/lib/events/needs";
import type { EventNeed } from "@shared/types/event";

import { AddItemField, SubHeading, ToggleChip } from "@/components/settings/controls";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Stepper } from "@/components/ui/Stepper";

/**
 * The allergies and diets of an event (PIN-223). Each one is for everyone, which is a rule for every dish, or for some
 * of the guests, who then have something in every course.
 */
export function NeedsEditor({ needs, people, onChange }: { needs: EventNeed[]; people: number; onChange: (needs: EventNeed[]) => void }) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);

  const change = (need: EventNeed, guests: number | null) => onChange(needs.map((one) => (needId(one) === needId(need) ? { ...one, guests } : one)));
  const remove = (need: EventNeed) => onChange(needs.filter((one) => needId(one) !== needId(need)));

  return (
    <div className="flex flex-col gap-2.5">
      {needs.length > 0 ? (
        <ul className="flex flex-col gap-2.5">
          {needs.map((need) => {
            const title = needTitle(need, t);
            const most = people - 1;
            return (
              <li key={needId(need)} className="rounded-2xl bg-element p-3 ps-4">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text [overflow-wrap:anywhere]">{title}</p>
                    <p className="text-sm text-muted">{needReach(need, t)}</p>
                  </div>
                  <IconButton label={t("events.needs.remove", { need: title })} trackId="events.need.remove" icon={<X aria-hidden className="h-5 w-5" />} onClick={() => remove(need)} className="hover:bg-selected" />
                </div>
                {most >= 1 ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <SegmentedControl<"all" | "some">
                      label={t("events.needs.who", { need: title })}
                      size="sm"
                      value={need.guests == null ? "all" : "some"}
                      onChange={(who) => change(need, who === "all" ? null : 1)}
                      options={[
                        { value: "all", label: t("events.needs.all"), trackId: "events.need.everyone" },
                        { value: "some", label: t("events.needs.some"), trackId: "events.need.some" },
                      ]}
                      className="bg-surface/60"
                    />
                    {need.guests != null ? (
                      <Stepper
                        value={need.guests}
                        onChange={(guests) => change(need, guests)}
                        min={1}
                        max={most}
                        label={title}
                        decreaseLabel={t("events.needs.fewer", { need: title })}
                        increaseLabel={t("events.needs.more", { need: title })}
                        spokenValue={t("events.needs.guests", { count: need.guests })}
                        trackId="events.need.guests"
                        className="bg-surface/60"
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {needs.some((need) => need.guests != null) ? <p className="text-sm leading-relaxed text-muted">{t("events.needs.someHint")}</p> : null}
      <Button variant="outline" className="h-auto min-h-12 max-w-full self-start py-2 text-start whitespace-normal" trackId="events.need.add" disabled={needs.length >= MAX_EVENT_NEEDS} onClick={() => setAdding(true)}>
        <Plus aria-hidden className="h-[18px] w-[18px] shrink-0" />
        {t("events.needs.add")}
      </Button>
      <Dialog open={adding} onOpenChange={setAdding}>
        {adding ? <AddNeeds needs={needs} people={people} onChange={onChange} /> : null}
      </Dialog>
    </div>
  );
}

/** Tick allergies and diets, or type an allergy that isn't in the list. Each starts as everyone's, the careful choice. */
function AddNeeds({ needs, people, onChange }: { needs: EventNeed[]; people: number; onChange: (needs: EventNeed[]) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const has = (kind: EventNeed["kind"], key: string) => needs.some((need) => need.kind === kind && need.key === key);
  const full = needs.length >= MAX_EVENT_NEEDS;
  const toggle = (kind: "allergy" | "diet", key: string) =>
    onChange(has(kind, key) ? needs.filter((need) => !(need.kind === kind && need.key === key)) : cleanNeeds([...needs, { kind, key, guests: null }], people));

  return (
    <DialogContent
      title={t("events.needs.title")}
      description={t("events.setup.private")}
      className="max-w-lg"
      footer={
        <DialogClose asChild>
          <Button trackId="events.need.done">{t("events.needs.done")}</Button>
        </DialogClose>
      }
    >
      <div className="-mx-1 flex max-h-[min(60dvh,30rem)] flex-col gap-5 overflow-y-auto px-1 pb-1">
        <div>
          <SubHeading>{t("events.needs.allergies")}</SubHeading>
          <div role="group" aria-label={t("events.needs.allergies")} className="flex flex-wrap gap-2">
            {ALLERGEN_KEYS.map((key) => (
              <ToggleChip key={key} pressed={has("allergy", key)} disabled={full && !has("allergy", key)} onToggle={() => toggle("allergy", key)} trackId="events.need.allergy">
                {t(`avoid.allergens.${key}`)}
              </ToggleChip>
            ))}
          </div>
        </div>
        <div>
          <SubHeading>{t("events.needs.diets")}</SubHeading>
          <div role="group" aria-label={t("events.needs.diets")} className="flex flex-wrap gap-2">
            {EVENT_DIETS.map((key) => (
              <ToggleChip key={key} pressed={has("diet", key)} disabled={full && !has("diet", key)} onToggle={() => toggle("diet", key)} trackId="events.need.diet">
                {t(`recipe.variants.${key}.label`)}
              </ToggleChip>
            ))}
          </div>
        </div>
        <div>
          <SubHeading>{t("events.needs.other")}</SubHeading>
          <AddItemField
            label={t("events.needs.other")}
            value={draft}
            onChange={setDraft}
            maxLength={MAX_AVOID_ITEM_CHARS}
            addLabel={t("events.needs.otherAdd")}
            trackId="events.need.other_add"
            onAdd={() => {
              onChange(cleanNeeds([...needs, { kind: "other", key: draft, guests: null }], people));
              setDraft("");
            }}
          />
          <ul className="mt-2.5 flex flex-wrap gap-2 empty:hidden">
            {needs
              .filter((need) => need.kind === "other")
              .map((need) => (
                <li key={needId(need)}>
                  <ToggleChip pressed onToggle={() => onChange(needs.filter((one) => needId(one) !== needId(need)))} trackId="events.need.other_remove">
                    {needName(need, t)}
                  </ToggleChip>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </DialogContent>
  );
}
