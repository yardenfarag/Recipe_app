"use client";

import { SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { changesMenu, detailsOf, dishCount, newEventDetails } from "@shared/lib/events/eventView";
import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import { toPlanDate } from "@shared/lib/mealPlan/week";
import { fetchCloudKitchenProfile } from "@shared/lib/supabase/kitchen";
import type { EventDetails } from "@shared/types/event";

import { useAuth } from "@/components/AuthProvider";
import { EventForm } from "@/components/events/EventForm";
import { CardsSkeleton } from "@/components/PageSkeletons";
import { buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { captureEventCreated } from "@/lib/analytics";
import { useEvents } from "@/lib/events/useEvents";
import { useOwnedAppliances } from "@/lib/settings/ownedAppliances";

const FORM_SKELETON = "grid items-start gap-4 lg:grid-cols-2";

/** A new event, filled in from the host's own kitchen: they eat too. */
export function NewEventPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const userId = useAuth().user?.id;
  const { store } = useEvents();
  const { kitchen: appliances } = useOwnedAppliances();
  const [kitchen, setKitchen] = useState<KitchenProfile | null | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Without it the form starts with no allergies, which the host can see and add.
    fetchCloudKitchenProfile(userId).then(
      (profile) => !cancelled && setKitchen(profile),
      () => !cancelled && setKitchen(null),
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function create(details: EventDetails) {
    if (!store) return;
    const id = await store.create(details);
    captureEventCreated({ people: details.people, dishes: dishCount(details), needs: details.needs.length });
    router.replace(`/events/${id}?fill=1`);
  }

  return (
    <>
      <PageHeader title={t("events.plan")} subtitle={t("events.setup.private")} />
      {kitchen === undefined ? (
        <CardsSkeleton className={FORM_SKELETON} />
      ) : (
        <EventForm start={newEventDetails(toPlanDate(new Date()), kitchen, appliances)} submitLabel={t("events.setup.suggest")} trackId="events.suggest" onSubmit={create} />
      )}
    </>
  );
}

/** The same form for an event that is there. Back on the menu, dishes that no longer fit make way for others. */
export function EditEventPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { store, events, failed, retry } = useEvents();
  const event = events?.find((one) => one.id === id);

  async function save(details: EventDetails) {
    if (!store || !event) return;
    const refill = changesMenu(event, details);
    await store.update(id, details);
    router.replace(`/events/${id}${refill ? "?fill=1" : ""}`);
  }

  return (
    <>
      <PageHeader title={t("events.setup.edit")} subtitle={t("events.setup.private")} />
      {failed ? (
        <ErrorState title={t("events.loadFailed")} trackId="events.load_error" onRetry={retry} />
      ) : events == null ? (
        <CardsSkeleton className={FORM_SKELETON} />
      ) : !event ? (
        <EventMissing />
      ) : (
        <EventForm start={detailsOf(event)} submitLabel={t("events.setup.save")} trackId="events.save" pastDateAllowed onSubmit={save} />
      )}
    </>
  );
}

/** An event that was deleted, or somebody else's. */
export function EventMissing() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<SearchX aria-hidden />}
      title={t("events.notFound")}
      action={
        <Link href="/events" data-track="events.missing.all" className={buttonClasses({})}>
          {t("events.all")}
        </Link>
      }
    />
  );
}
