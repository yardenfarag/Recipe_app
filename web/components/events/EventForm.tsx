"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { applianceNameKey } from "@shared/lib/applianceDisplay";
import { courseName, defaultEventName, dishCount, EVENT_APPLIANCES, eventSizeText } from "@shared/lib/events/eventView";
import { cleanNeeds, MAX_EVENT_PEOPLE } from "@shared/lib/events/needs";
import { toPlanDate } from "@shared/lib/mealPlan/week";
import { showToast } from "@shared/lib/toast";
import { EVENT_COURSES, type EventDetails } from "@shared/types/event";

import { NeedsEditor } from "@/components/events/NeedsEditor";
import { useLanguage } from "@/components/LanguageProvider";
import { SettingsCard, ToggleChip } from "@/components/settings/controls";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { TextField } from "@/components/ui/TextField";
import { cn } from "@/lib/cn";

const MAX_NAME = 60;

/**
 * What the host tells Pinch about an event (PIN-223), for a new one and for changing one. It comes filled in, so most
 * people only touch the number of guests. Saving is the one action; the button says what it leads to.
 */
export function EventForm({
  start,
  submitLabel,
  trackId,
  pastDateAllowed = false,
  onSubmit,
}: {
  start: EventDetails;
  submitLabel: string;
  trackId: string;
  /** Changing an event that has already been keeps its date. */
  pastDateAllowed?: boolean;
  onSubmit: (details: EventDetails) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [details, setDetails] = useState(start);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const today = toPlanDate(new Date());
  const set = (patch: Partial<EventDetails>) => setDetails((current) => ({ ...current, ...patch }));

  const total = dishCount(details);
  const dateWrong = !/^\d{4}-\d{2}-\d{2}$/.test(details.date) || (!pastDateAllowed && details.date < today);
  const namePlaceholder = dateWrong ? "" : defaultEventName(details.date, language, t);

  async function submit() {
    setAsked(true);
    if (busy || dateWrong || total === 0) return;
    setBusy(true);
    try {
      await onSubmit({
        ...details,
        name: details.name.trim().slice(0, MAX_NAME) || namePlaceholder.slice(0, MAX_NAME),
        // "Some guests" can have become all of them.
        needs: cleanNeeds(details.needs, details.people),
      });
    } catch {
      showToast(t("events.setup.failed"), "error");
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // The allergies dialog has a small form of its own, whose submit React passes up to this one.
        if (event.target === event.currentTarget) void submit();
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <SettingsCard title={t("events.setup.event")}>
            <div className="flex flex-col gap-4">
              <TextField
                label={t("events.setup.name")}
                value={details.name}
                maxLength={MAX_NAME}
                placeholder={namePlaceholder}
                autoComplete="off"
                onChange={(event) => set({ name: event.target.value })}
              />
              <TextField
                label={t("events.setup.date")}
                type="date"
                value={details.date}
                min={pastDateAllowed ? undefined : today}
                error={dateWrong && asked ? t("events.setup.datePast") : undefined}
                onChange={(event) => set({ date: event.target.value })}
              />
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="event-people" className="font-semibold text-text">
                    {t("events.setup.people")}
                  </p>
                  <p className="text-sm text-muted">{t("events.setup.peopleHint", { max: MAX_EVENT_PEOPLE })}</p>
                </div>
                <Stepper
                  value={details.people}
                  onChange={(people) => set({ people })}
                  min={1}
                  max={MAX_EVENT_PEOPLE}
                  labelledBy="event-people"
                  decreaseLabel={t("events.setup.fewerPeople")}
                  increaseLabel={t("events.setup.morePeople")}
                  spokenValue={t("events.people", { count: details.people })}
                  trackId="events.people"
                />
              </div>
            </div>
          </SettingsCard>

          <SettingsCard title={t("events.setup.serve")}>
            <ul className="flex flex-col gap-2">
              {EVENT_COURSES.map((course) => {
                const name = courseName(course, t);
                return (
                  <li key={course} className="flex items-center justify-between gap-4">
                    <span id={`event-course-${course}`} className={cn("font-semibold", details.courses[course] === 0 ? "text-muted" : "text-text")}>
                      {name}
                    </span>
                    <Stepper
                      value={details.courses[course]}
                      onChange={(count) => set({ courses: { ...details.courses, [course]: count } })}
                      min={0}
                      max={6}
                      labelledBy={`event-course-${course}`}
                      decreaseLabel={t("events.setup.fewer", { course: name })}
                      increaseLabel={t("events.setup.more", { course: name })}
                      spokenValue={t("events.dishes", { count: details.courses[course] })}
                      trackId={`events.course.${course}`}
                    />
                  </li>
                );
              })}
            </ul>
            {total === 0 ? (
              <p role="alert" className="mt-3 text-sm font-medium text-danger">
                {t("events.setup.noDishes")}
              </p>
            ) : null}
          </SettingsCard>
        </div>

        <div className="flex flex-col gap-4">
          <SettingsCard title={t("events.needs.title")} hint={t("events.needs.hint")}>
            <NeedsEditor needs={details.needs} people={details.people} onChange={(needs) => set({ needs })} />
          </SettingsCard>

          <SettingsCard title={t("events.setup.kitchen")} hint={t("events.setup.kitchenHint")}>
            <div role="group" aria-label={t("events.setup.kitchen")} className="flex flex-wrap gap-2">
              {EVENT_APPLIANCES.map((key) => {
                const there = !details.missingAppliances.includes(key);
                return (
                  <ToggleChip
                    key={key}
                    pressed={there}
                    trackId={`events.appliance.${key}`}
                    onToggle={() => set({ missingAppliances: there ? [...details.missingAppliances, key] : details.missingAppliances.filter((one) => one !== key) })}
                  >
                    {t(applianceNameKey(key))}
                  </ToggleChip>
                );
              })}
            </div>
          </SettingsCard>
        </div>
      </div>

      {/* Stays in reach on a phone, above the bottom bar. */}
      <div className="sticky bottom-24 z-10 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-tile border border-border bg-surface p-3 ps-5 shadow-lift md:bottom-4">
        <p className="text-[15px] font-semibold text-text">
          {t("events.peopleAndDishes", { people: eventSizeText({ people: details.people, dishes: [] }, t), dishes: t("events.dishes", { count: total }) })}
        </p>
        <Button type="submit" size="lg" busy={busy} disabled={total === 0} trackId={trackId} className="max-sm:w-full">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
