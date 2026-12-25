"use client";

import { type CollectionShareSteps, formatCount, num, plural, type ShareSteps } from "@shared/lib/adminDashboard";

import { Funnel } from "@/components/admin/charts";
import { Card, ErrorLine, Skeleton, SubHeading } from "@/components/admin/ui";

/** Where shared recipes lose people (PIN-219): from the tap on Share to a friend's new account. */
export function ShareStepsCard({ steps, error }: { steps: ShareSteps | null; error: string | null }) {
  return (
    <Card
      title="Shared recipes: how far they got"
      subtitle="Counted from Dec 15, 2026; saves go back further. Android doesn’t say whether a share was sent, so “sent” includes sheets that were closed."
    >
      {error ? <ErrorLine>{error}</ErrorLine> : null}
      {!steps && !error ? <Skeleton className="h-32" /> : null}
      {steps ? (
        <div className="grid gap-7 @3xl:grid-cols-2">
          <div>
            <SubHeading>Sending · {formatCount(num(steps.shared_photo))} of them a picture of what they cooked</SubHeading>
            <Funnel
              empty="No shares in this period."
              steps={[
                { label: "Tapped Share", count: num(steps.started) },
                { label: "Sent", count: num(steps.shared) },
              ]}
            />
          </div>
          <div>
            <SubHeading>
              Receiving, people · {plural(num(steps.opened), "visit")}, {plural(num(steps.saved), "recipe")} saved
            </SubHeading>
            <Funnel
              empty="No one opened a shared recipe in this period."
              steps={[
                { label: "Opened a link", count: num(steps.opened_people) },
                { label: "Tapped Save", count: num(steps.save_tapped_people) },
                { label: "Saved the recipe", count: num(steps.saved_people) },
                { label: "With a new account", count: num(steps.new_people) },
              ]}
            />
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/** The same for shared collections (PIN-220). */
export function CollectionStepsCard({ steps, error }: { steps: CollectionShareSteps | null; error: string | null }) {
  return (
    <Card title="Shared collections: how far they got" subtitle="Links to a whole collection. People who saved took one recipe or all of them.">
      {error ? <ErrorLine>{error}</ErrorLine> : null}
      {!steps && !error ? <Skeleton className="h-32" /> : null}
      {steps ? (
        <div>
          <SubHeading>
            {plural(num(steps.shared), "share")} sent, {plural(num(steps.opened), "visit")}, {plural(num(steps.recipes_added), "recipe")} saved
          </SubHeading>
          <Funnel
            empty="No one opened a shared collection in this period."
            steps={[
              { label: "Opened a link", count: num(steps.opened_people) },
              { label: "Tapped Save", count: num(steps.save_tapped_people) },
              { label: "Saved recipes", count: num(steps.saved_people) },
            ]}
          />
        </div>
      ) : null}
    </Card>
  );
}
