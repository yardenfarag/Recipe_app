"use client";

import { ChevronRight, PartyPopper, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { eventDateText, eventSizeText, splitEvents } from "@shared/lib/events/eventView";
import { parsePlanDate, toPlanDate } from "@shared/lib/mealPlan/week";
import type { CookEvent } from "@shared/types/event";

import { useLanguage } from "@/components/LanguageProvider";
import { RowsSkeleton } from "@/components/PageSkeletons";
import { buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tile, tileClasses, TileLabel } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { useEvents } from "@/lib/events/useEvents";

/** "Cooking for guests" (PIN-223): the events coming up and the ones that have been. */
export function EventsPage() {
  const { t } = useTranslation();
  const { events, failed, retry } = useEvents();
  const { upcoming, past } = splitEvents(events ?? [], toPlanDate(new Date()));
  const plan = (
    <Link href="/events/new" data-track="events.plan" className={buttonClasses({})}>
      <Plus aria-hidden className="h-[18px] w-[18px]" />
      {t("events.plan")}
    </Link>
  );

  return (
    <>
      <PageHeader title={t("events.title")} subtitle={events?.length === 0 ? undefined : t("events.subtitle")} actions={events && events.length > 0 ? plan : undefined} />
      {failed ? (
        <ErrorState title={t("events.loadFailed")} trackId="events.load_error" onRetry={retry} />
      ) : events == null ? (
        <Tile className="max-w-2xl p-3">
          <RowsSkeleton rows={3} />
        </Tile>
      ) : events.length === 0 ? (
        <EmptyState icon={<PartyPopper aria-hidden />} title={t("events.empty.title")} body={t("events.empty.body")} action={plan} />
      ) : (
        <div className="flex max-w-2xl flex-col gap-7">
          <EventList label={t("events.upcoming")} events={upcoming} />
          <EventList label={t("events.past")} events={past} quiet />
        </div>
      )}
    </>
  );
}

function EventList({ label, events, quiet = false }: { label: string; events: CookEvent[]; quiet?: boolean }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const today = toPlanDate(new Date());
  if (events.length === 0) return null;
  return (
    <section>
      <TileLabel as="h2" className="mb-2.5 px-1">
        {label}
      </TileLabel>
      <ul className="flex flex-col gap-2.5">
        {events.map((event) => {
          const day = parsePlanDate(event.date);
          return (
            <li key={event.id}>
              <Link
                href={`/events/${event.id}`}
                data-track="events.open"
                className={tileClasses({ size: "md", className: "flex items-center gap-4 p-3 pe-4 transition-colors hover:bg-element active:bg-selected" })}
              >
                <span
                  aria-hidden
                  className={cn("grid h-16 w-16 shrink-0 content-center justify-items-center rounded-2xl", quiet ? "bg-element text-muted" : "bg-primary-soft text-primary-text")}
                >
                  <span className="font-display text-2xl leading-none font-bold">{day.getDate()}</span>
                  <span className="mt-1 text-xs leading-none font-semibold">{new Intl.DateTimeFormat(language, { month: "short" }).format(day)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-lg leading-snug font-bold text-text [overflow-wrap:anywhere]">
                    <bdi>{event.name}</bdi>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{eventDateText(event.date, language, today)}</span>
                  <span className="block text-sm text-muted">{eventSizeText(event, t)}</span>
                </span>
                <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted rtl:rotate-180" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
