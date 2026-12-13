"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { formatCount, formatDate, formatUsd, relativeTime, type UserDetail } from "@shared/lib/adminDashboard";
import { buildUserTimeline, platformName, userDetailStats, type TimelineItem } from "@shared/lib/adminDashboardView";
import { FREE_MONTHLY_EXTRACT_LIMIT } from "@shared/lib/quotas";
import { fetchAdminUserDetail, fetchAdminUserFlow } from "@shared/lib/supabase/adminDashboard";

import { PersonFlow, useFirstFlowPage, type LoadUserFlow } from "@/components/admin/dashboard/PersonFlow";
import { Badge, Card, EmptyLine, ErrorLine, Figure, Skeleton, Thumb } from "@/components/admin/ui";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { useAdminData } from "@/lib/admin/useAdminData";
import { cn } from "@/lib/cn";

type View = "flow" | "recipes" | "everything";

const VIEWS = [
  { value: "flow", label: "Flow", trackId: "admin.person.view.flow", controls: "person-view" },
  { value: "recipes", label: "Recipes", trackId: "admin.person.view.recipes", controls: "person-view" },
  { value: "everything", label: "Everything", trackId: "admin.person.view.everything", controls: "person-view" },
] as const;

/**
 * One person in full: their figures, their flow through the app (`admin_user_flow`), their recipes and everything
 * they did (`admin_user_detail`), admins only. Opens from the People page and the dashboard; Escape or the close
 * button goes back to where it was opened from.
 */
export function PersonSheet({
  userId,
  onClose,
  load = fetchAdminUserDetail,
  loadFlow = fetchAdminUserFlow,
}: {
  userId: string | null;
  onClose: () => void;
  load?: (userId: string) => Promise<UserDetail>;
  loadFlow?: LoadUserFlow;
}) {
  return (
    <Sheet open={userId != null} onOpenChange={(open) => !open && onClose()}>
      {userId ? <PersonSheetBody key={userId} userId={userId} load={load} loadFlow={loadFlow} /> : null}
    </Sheet>
  );
}

function PersonSheetBody({ userId, load, loadFlow }: { userId: string; load: (userId: string) => Promise<UserDetail>; loadFlow: LoadUserFlow }) {
  const read = useCallback(() => load(userId), [load, userId]);
  const { data: detail, error, loading } = useAdminData(userId, read, "Could not load this person.");
  const timeline = useMemo(() => (detail ? buildUserTimeline(detail) : []), [detail]);
  const stats = useMemo(() => (detail ? userDetailStats(detail, timeline) : null), [detail, timeline]);
  const flow = useFirstFlowPage(userId, loadFlow);
  const [view, setView] = useState<View>("flow");
  // The latest of their records and their app sessions: someone who only browses still counts as active.
  const lastActive = [stats?.lastActive, flow.data?.sessions[0]?.last_at].filter((d): d is string => !!d).sort().at(-1) ?? null;

  return (
    <SheetContent
      title={detail?.profile.email ?? (error ? "Person" : "Loading…")}
      description={
        detail && stats
          ? `Joined ${formatDate(detail.profile.created_at, true)} (${relativeTime(detail.profile.created_at)}) · last active ${relativeTime(lastActive)}${detail.profile.is_admin ? " · admin" : ""}`
          : undefined
      }
      className="sm:max-w-2xl"
    >
      <div dir="ltr" lang="en" className="flex flex-col gap-5">
        {error ? <ErrorLine>{error}</ErrorLine> : null}
        {loading && !detail ? (
          <>
            <Skeleton className="h-24" />
            <Skeleton className="h-60" />
            <Skeleton className="h-80" />
          </>
        ) : null}
        {detail && stats ? (
          <>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Figure
                label="Recipes"
                value={formatCount(detail.recipes.length)}
                hint="Recipes in their Library now, however they got there: extracted, saved from the Hub or typed in."
              />
              <Figure
                label="Extractions"
                value={formatCount(stats.extractions)}
                hint="Extractions that gave them a recipe, all time. One that Pinch already had saved doesn't use a credit."
              />
              <Figure
                label="Failed"
                value={formatCount(stats.failures)}
                hint="Extractions that ended in an error, all time. A failed extraction doesn't cost them a credit."
              />
              <Figure
                label="Free credits used this month"
                value={`${formatCount(detail.profile.free_extracts_this_month)} of ${FREE_MONTHLY_EXTRACT_LIMIT}`}
                hint="Everyone gets these free each calendar month (UTC). They are used before any paid credits."
              />
              <Figure
                label="Paid credits spent"
                value={`${formatCount(stats.paidSpent)}${stats.paidSpentIsMinimum ? "+" : ""}`}
                hint={`Bought or gifted credits they have used, all time. These are only used once the month's free credits run out.${
                  stats.paidSpentIsMinimum ? " The + means their credit history is too long to count in full." : ""
                }`}
              />
              <Figure
                label="Paid credits left"
                value={formatCount(detail.profile.token_balance)}
                hint="Bought or gifted credits they can still use. Their free monthly credits are not included."
              />
              <Figure
                label="Credits bought"
                value={formatCount(stats.bought)}
                hint="Credits from packs they paid for, all time. Refunded packs and gifted credits are not included."
              />
              <Figure
                label="AI cost"
                value={formatUsd(stats.cost)}
                hint="What this person's use of every AI feature has cost Pinch, all time. Not only extractions."
              />
              <Figure
                label="Recipes cooked"
                value={formatCount(stats.cooked)}
                hint="Recipes in their Library that they have marked as cooked at least once."
              />
            </div>
            {detail.profile.is_admin ? (
              <div>
                <Badge>admin</Badge>
              </div>
            ) : null}

            <SegmentedControl label="Show" kind="tabs" options={VIEWS} value={view} onChange={setView} className="self-start" />

            <div id="person-view" role="tabpanel" aria-label={VIEWS.find((v) => v.value === view)?.label} className="flex flex-col gap-5">
              {view === "flow" ? <PersonFlow userId={userId} detail={detail} first={flow} load={loadFlow} /> : null}
              {view === "recipes" ? <RecipesCard recipes={detail.recipes} /> : null}
              {view === "everything" ? <EverythingCard timeline={timeline} /> : null}
            </div>
          </>
        ) : null}
      </div>
    </SheetContent>
  );
}

function RecipesCard({ recipes }: { recipes: UserDetail["recipes"] }) {
  return (
    <Card title={`Recipes (${recipes.length})`}>
      {recipes.length === 0 ? <EmptyLine>No saved recipes.</EmptyLine> : null}
      <ul className="flex flex-col gap-2">
        {recipes.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-sm">
            <Thumb src={r.image_url} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-text">{r.title || "Untitled recipe"}</span>
              <span className="block text-xs text-muted">
                {platformName(r.platform)} · {formatDate(r.created_at)}
                {r.minutes ? ` · ${r.minutes} min` : ""}
                {r.ingredients ? ` · ${r.ingredients} ingredients` : ""}
                {r.is_favorite ? " · ♥" : ""}
                {r.last_cooked_at ? " · cooked" : ""}
              </span>
            </span>
            {r.url ? (
              <a href={r.url} target="_blank" rel="noreferrer noopener" data-track="admin.dashboard.person.recipe_source" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text hover:underline">
                Source
                <ExternalLink aria-hidden className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function EverythingCard({ timeline }: { timeline: TimelineItem[] }) {
  return (
    <Card title="Everything they did" subtitle="Newest first. Grey rows are app events and background checks.">
      {timeline.length === 0 ? <EmptyLine>No activity recorded.</EmptyLine> : null}
      <ul className="flex flex-col">
        {timeline.map((item, i) => (
          <li key={`${item.when}-${i}`} className="grid grid-cols-[8.5rem_0.5rem_minmax(0,1fr)_auto] items-start gap-3 border-b border-border/60 py-2 text-sm last:border-b-0">
            <span className="text-xs whitespace-nowrap text-muted">{formatDate(item.when, true)}</span>
            <span
              aria-hidden
              className={cn("mt-1.5 h-2 w-2 rounded-full", item.tone === "bad" ? "bg-danger" : item.tone === "muted" ? "bg-border" : "bg-primary")}
            />
            <span className="min-w-0">
              <span className={item.tone === "muted" ? "text-muted" : item.tone === "bad" ? "text-danger" : "text-text"}>{item.text}</span>
              {item.detail ? <span className="block text-xs break-words text-muted">{item.detail}</span> : null}
            </span>
            <span className="text-xs text-muted tabular-nums">{item.cost ? formatUsd(item.cost, { precise: true }) : ""}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
