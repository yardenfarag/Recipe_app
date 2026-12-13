"use client";

import { ChevronRight, PartyPopper, X } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { countdownText, eventSizeText, splitEvents } from "@shared/lib/events/eventView";
import { toPlanDate } from "@shared/lib/mealPlan/week";

import { IconButton } from "@/components/ui/IconButton";
import { tileClasses } from "@/components/ui/Tile";
import { useEvents } from "@/lib/events/useEvents";
import { EVENTS_CARD_HIDDEN_KEY, useLocalFlag } from "@/lib/household/localFlags";

/**
 * "Cooking for guests?" in the Library (PIN-223), under the chips. With an event coming up it counts down to it, and
 * shows even if the invitation was hidden before: then it's the way back to the menu.
 */
export function EventsCard() {
  const { t } = useTranslation();
  const { events, failed } = useEvents();
  const [hidden, hide] = useLocalFlag(EVENTS_CARD_HIDDEN_KEY);
  // Nothing until the answer is in, so the card doesn't change its words under a finger.
  if (events == null && !failed) return null;
  const today = toPlanDate(new Date());
  const next = splitEvents(events ?? [], today).upcoming[0];
  if (!next && hidden) return null;
  return (
    <section aria-labelledby="events-card-title" className={tileClasses({ className: "relative mt-4 flex min-h-18 items-center gap-3 rounded-[22px] p-3 pe-2 transition-colors hover:bg-element md:mt-5 md:max-w-xl" })}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-text">
        <PartyPopper aria-hidden className="h-[22px] w-[22px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="events-card-title" className="text-base leading-snug font-bold text-text">
          <Link
            href={next ? `/events/${next.id}` : events && events.length > 0 ? "/events" : "/events/new"}
            data-track={next ? "library.events.open_next" : "library.events.open"}
            className="outline-none after:absolute after:inset-0 after:rounded-[22px] after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-primary focus-visible:after:ring-inset"
          >
            {next ? countdownText(next, today, t) : t("events.card.title")}
          </Link>
        </h2>
        <p className="text-sm leading-snug text-muted">{next ? eventSizeText(next, t) : t("events.card.body")}</p>
      </div>
      {next ? (
        <ChevronRight aria-hidden className="me-2 h-5 w-5 shrink-0 text-muted rtl:rotate-180" />
      ) : (
        <IconButton label={t("events.card.hide")} trackId="library.events.hide" icon={<X aria-hidden className="h-5 w-5" />} onClick={hide} className="relative z-10" />
      )}
    </section>
  );
}
