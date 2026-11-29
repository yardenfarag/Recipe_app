"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { formatDate, plural, type UserDetail } from "@shared/lib/adminDashboard";
import { errorText } from "@shared/lib/errorText";
import { fetchAdminUserFlow } from "@shared/lib/supabase/adminDashboard";
import {
  buildUserFlow,
  flowExtras,
  flowHabits,
  type FlowSession,
  type FlowSessionRow,
  type FlowStep,
  type Tally,
  type UserFlowPage,
} from "@shared/lib/userFlow";

import { Card, EmptyLine, ErrorLine, Figure, Skeleton } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { useAdminData } from "@/lib/admin/useAdminData";

export type LoadUserFlow = (userId: string, before?: string | null) => Promise<UserFlowPage>;

/** The newest sessions, read when the person's sheet opens (it also dates "last active" from them). */
export function useFirstFlowPage(userId: string, load: LoadUserFlow = fetchAdminUserFlow) {
  const read = useCallback(() => load(userId), [load, userId]);
  return useAdminData(`flow:${userId}`, read, "Could not load this person’s flow.");
}

/**
 * What one person did in the app, session by session, in words (shared/lib/userFlow.ts): a summary of their habits,
 * then each visit as the screens they went through and what they did on each, settings they saved included.
 * `first` is the newest page (useFirstFlowPage); `load` reads the older ones.
 */
export function PersonFlow({
  userId,
  detail,
  first,
  load = fetchAdminUserFlow,
}: {
  userId: string;
  detail: UserDetail | null;
  first: { data: UserFlowPage | null; error: string | null };
  load?: LoadUserFlow;
}) {
  const [older, setOlder] = useState<{ rows: FlowSessionRow[]; hasMore: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const rows = useMemo(() => [...(first.data?.sessions ?? []), ...(older?.rows ?? [])], [first.data, older]);
  const hasMore = older ? older.hasMore : (first.data?.has_more ?? false);
  const extras = useMemo(() => (detail ? flowExtras(detail) : []), [detail]);
  const sessions = useMemo(() => buildUserFlow(rows, extras), [rows, extras]);
  const habits = useMemo(() => flowHabits(sessions), [sessions]);

  async function showOlder() {
    const oldest = rows[rows.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await load(userId, oldest.last_at);
      setOlder((current) => ({ rows: [...(current?.rows ?? []), ...page.sessions], hasMore: page.has_more }));
    } catch (err) {
      setMoreError(errorText(err, "Could not load older sessions."));
    } finally {
      setLoadingMore(false);
    }
  }

  if (first.error) return <ErrorLine>{first.error}</ErrorLine>;
  if (!first.data) return <Skeleton className="h-80" />;
  if (sessions.length === 0) {
    return (
      <Card title="Their flow">
        <EmptyLine>No app sessions recorded. Screens and taps are logged from Nov 14, 2026, on app 1.0.9 and the web.</EmptyLine>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Card
        title="Habits"
        subtitle={`From the ${plural(habits.sessions, "session")} below${hasMore ? " (older ones not counted until you load them)" : ""}. Times are in your timezone.`}
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Figure label="Sessions" value={String(habits.sessions)} sub={plural(habits.activeDays, "day")} />
          <Figure label="Typical session" value={`${habits.typicalMinutes} min`} />
          <Figure label="Usually" value={habits.timeOfDay[0]?.label ?? "—"} sub={tallyLine(habits.timeOfDay.slice(1))} />
          <Figure label="On" value={habits.devices[0]?.label ?? "—"} sub={tallyLine(habits.devices.slice(1))} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TallyList title="Goes to most" items={habits.places} />
          <TallyList title="Does most" items={habits.actions} empty="Only browsing so far." />
        </div>
        {habits.settings.length > 0 ? (
          <div className="mt-4">
            <h3 className="mb-1.5 text-xs font-bold text-muted">Settings they changed</h3>
            <ul className="flex flex-col gap-1 text-sm text-accent-text">
              {habits.settings.map((text, i) => (
                <li key={`${text}-${i}`}>{text}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      <Card title="Their flow" subtitle="Newest session first. Each one lists the screens they went to, and what they did there.">
        <ol className="flex flex-col gap-2.5">
          {sessions.map((session, i) => (
            <SessionItem key={session.id} session={session} open={i === 0} />
          ))}
        </ol>
        {moreError ? (
          <div className="mt-3">
            <ErrorLine>{moreError}</ErrorLine>
          </div>
        ) : null}
        {hasMore ? (
          <div className="mt-4">
            <Button variant="outline" size="sm" trackId="admin.person.flow.older" busy={loadingMore} onClick={() => void showOlder()}>
              Show older sessions
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function tallyLine(items: Tally[]): string | undefined {
  return items.length ? items.map((t) => `${t.label} ${t.count}`).join(" · ") : undefined;
}

function TallyList({ title, items, empty }: { title: string; items: Tally[]; empty?: string }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-xs font-bold text-muted">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-muted">{empty ?? "—"}</p> : null}
      <ul className="flex flex-col gap-1 text-sm">
        {items.map((item) => (
          <li key={item.label} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-text">{item.label}</span>
            <span className="text-xs text-muted tabular-nums">×{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
}

function SessionItem({ session, open }: { session: FlowSession; open: boolean }) {
  const facts = [
    session.device + (session.appVersion ? ` ${session.appVersion}` : ""),
    session.minutes < 1 ? "under a minute" : `${session.minutes} min`,
    session.signedInPartway ? "signed in during this visit" : null,
    session.settingsChanged ? plural(session.settingsChanged, "setting") + " changed" : null,
  ].filter(Boolean);

  return (
    <li>
      <details open={open} className="group rounded-tile border border-border">
        <summary
          data-track="admin.person.flow.session"
          className="flex cursor-pointer list-none items-start gap-3 rounded-tile px-4 py-3 hover:bg-element/60 [&::-webkit-details-marker]:hidden"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-text">{formatDate(session.startedAt, true)}</span>
            <span className="block text-xs text-muted">{facts.join(" · ")}</span>
            <span className="mt-1 block text-xs break-words text-text">{session.path.join(" → ")}</span>
          </span>
          <ChevronDown aria-hidden className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <ol className="flex flex-col gap-3 border-t border-border px-4 py-3">
          {session.stops.map((stop, i) => (
            <li key={`${stop.at}-${i}`}>
              <div className="flex items-baseline gap-2">
                <span className="w-16 shrink-0 text-xs text-muted tabular-nums">{time(stop.at)}</span>
                <span className="text-sm font-semibold text-text">{stop.place}</span>
              </div>
              {stop.steps.length > 0 ? (
                <ul className="ms-[4.5rem] mt-1 flex flex-col gap-0.5 border-s border-border ps-3">
                  {stop.steps.map((step, j) => (
                    <StepLine key={`${step.at}-${j}`} step={step} />
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

const TONE_TEXT: Record<NonNullable<FlowStep["tone"]> | "plain", string> = {
  plain: "text-text",
  setting: "font-semibold text-accent-text",
  milestone: "font-semibold text-primary-text",
  bad: "text-danger",
  muted: "text-muted",
};

function StepLine({ step }: { step: FlowStep }) {
  return (
    <li className="text-sm leading-snug">
      <span className={TONE_TEXT[step.tone ?? "plain"]}>{step.text}</span>
      {step.count && step.count > 1 ? <span className="ms-1.5 text-xs text-muted tabular-nums">×{step.count}</span> : null}
      {step.detail ? <span className="ms-1.5 text-xs text-muted">· {step.detail}</span> : null}
    </li>
  );
}
