"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { ASSISTANT_NAME } from "@shared/constants/assistant";
import {
  CHAT_ACCESS,
  CHAT_ACCESS_EFFECTS,
  CHAT_ACCESS_NAMES,
  CHAT_OVERVIEW_RANGES,
  CHAT_RECIPE_KINDS,
  chatReportPath,
  chatSeconds,
  chatStatusName,
  chatStatusRows,
  opensChatToCooks,
  type ChatAccess,
  type ChatOverview,
  type ChatOverviewRange,
  type ChatReport,
} from "@shared/lib/adminRecipeChat";
import { formatCount, formatDate, formatPercent, formatUsd, modelName, num, plural, relativeTime } from "@shared/lib/adminDashboard";
import { errorText } from "@shared/lib/errorText";
import {
  deleteAdminChatReport,
  fetchAdminChatOverview,
  fetchAdminChatReportPhoto,
  fetchAdminChatReports,
  setAdminChatAccess,
} from "@shared/lib/supabase/adminRecipeChat";
import { showToast } from "@shared/lib/toast";

import { RankBars } from "@/components/admin/charts";
import { Badge, Card, EmptyLine, ErrorLine, Figure, Segmented, Skeleton, TableWrap, numClass, tableClass, tdClass, thClass } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAdminData } from "@/lib/admin/useAdminData";
import { cn } from "@/lib/cn";

export type PinchatApi = {
  overview: typeof fetchAdminChatOverview;
  reports: typeof fetchAdminChatReports;
  photo: typeof fetchAdminChatReportPhoto;
  remove: typeof deleteAdminChatReport;
  setAccess: typeof setAdminChatAccess;
};

const API: PinchatApi = {
  overview: fetchAdminChatOverview,
  reports: fetchAdminChatReports,
  photo: fetchAdminChatReportPhoto,
  remove: deleteAdminChatReport,
  setAccess: setAdminChatAccess,
};

/**
 * Pinchat for admins (PIN-245): the launch switch, how questions go, and the reports cooks chose to send. Nothing a
 * cook asked is here unless they reported it: the numbers come from counts, the thumbs from votes without a name.
 */
export function PinchatPage({ api = API }: { api?: PinchatApi }) {
  const [range, setRange] = useState<ChatOverviewRange>(30);
  const readOverview = useCallback(() => api.overview(range), [api, range]);
  const overview = useAdminData(`overview:${range}`, readOverview, `Could not load the ${ASSISTANT_NAME} numbers.`);
  const readReports = useCallback(() => api.reports(), [api]);
  const reports = useAdminData("reports", readReports, "Could not load the reports.");

  const reload = () => {
    overview.reload();
    reports.reload();
  };

  return (
    <>
      <PageHeader
        title={ASSISTANT_NAME}
        tabTitle={`Admin ${ASSISTANT_NAME}`}
        subtitle="The cooking assistant on recipes. Questions, answers and photos are not saved: this page has counts, thumbs without a name, and the reports cooks chose to send."
        actions={
          <Button variant="outline" size="sm" trackId="admin.pinchat.refresh" onClick={reload} busy={(overview.loading && overview.data != null) || (reports.loading && reports.data != null)}>
            Refresh
          </Button>
        }
      />

      {overview.error ? (
        <div className="mb-5">
          <ErrorLine>{overview.error}</ErrorLine>
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        {overview.data ? (
          <AccessCard
            access={overview.data.access}
            changedAt={overview.data.access_changed_at}
            onChange={async (access) => {
              await api.setAccess(access);
              overview.setData((current) => (current ? { ...current, access, access_changed_at: new Date().toISOString() } : current));
            }}
          />
        ) : overview.loading ? (
          <Skeleton className="h-28" />
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Time range"
            options={CHAT_OVERVIEW_RANGES.map((days) => ({ value: days, label: `${days} days` }))}
            value={range}
            onChange={setRange}
            trackPrefix="admin.pinchat.range"
          />
        </div>

        {overview.data ? (
          <div className={cn("flex flex-col gap-5 transition-opacity", overview.loading && "opacity-60")} aria-busy={overview.loading || undefined}>
            <Numbers overview={overview.data} />
          </div>
        ) : overview.loading ? (
          <Skeleton className="h-48" />
        ) : null}

        <ReportsCard
          reports={reports.data}
          loading={reports.loading}
          error={reports.error}
          api={api}
          onRemoved={(id) => {
            reports.setData((current) => (current ? current.filter((report) => report.id !== id) : current));
            overview.setData((current) => (current ? { ...current, reports: Math.max(0, num(current.reports) - 1) } : current));
          }}
          onMore={(more) => reports.setData((current) => [...(current ?? []), ...more])}
        />
      </div>
    </>
  );
}

function AccessCard({ access, changedAt, onChange }: { access: ChatAccess; changedAt: string | null; onChange: (access: ChatAccess) => Promise<void> }) {
  const [asking, setAsking] = useState<ChatAccess | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  return (
    <Card title={`Who has ${ASSISTANT_NAME}`} subtitle={`${CHAT_ACCESS_EFFECTS[access]}${changedAt ? ` Last changed ${relativeTime(changedAt)}.` : ""}`}>
      <Segmented
        label={`Who has ${ASSISTANT_NAME}`}
        options={CHAT_ACCESS.map((value) => ({ value, label: CHAT_ACCESS_NAMES[value] }))}
        value={access}
        onChange={(next) => {
          if (next !== access) setAsking(next);
        }}
        trackPrefix="admin.pinchat.access"
      />
      {failed ? (
        <div className="mt-3">
          <ErrorLine>{failed}</ErrorLine>
        </div>
      ) : null}
      <ConfirmDialog
        open={asking != null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking ? `Set ${ASSISTANT_NAME} to “${CHAT_ACCESS_NAMES[asking]}”?` : ""}
        description={asking ? CHAT_ACCESS_EFFECTS[asking] : undefined}
        confirmLabel={asking ? `Set to ${CHAT_ACCESS_NAMES[asking]}` : ""}
        confirmVariant={asking && opensChatToCooks(asking) ? "danger" : "primary"}
        trackId="admin.pinchat.access_change"
        onConfirm={async () => {
          if (!asking) return;
          setFailed(null);
          try {
            await onChange(asking);
            showToast(`${ASSISTANT_NAME} is now: ${CHAT_ACCESS_NAMES[asking]}`);
          } catch (error) {
            setFailed(errorText(error, "Couldn’t change the switch. Try again."));
          }
          setAsking(null);
        }}
      />
    </Card>
  );
}

function Numbers({ overview }: { overview: ChatOverview }) {
  const votes = num(overview.votes_up) + num(overview.votes_down);
  const perAnswer = overview.cost_per_answer_usd == null ? "—" : formatUsd(num(overview.cost_per_answer_usd), { precise: true });
  return (
    <>
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Figure label="Questions" value={formatCount(overview.questions)} strong hint="Every question sent, however it ended." />
        <Figure label="Cooks" value={formatCount(overview.cooks)} strong />
        <Figure label="With a photo" value={formatCount(overview.with_photo)} sub={`${formatPercent(overview.with_photo, overview.questions)} of questions`} strong />
        <Figure label="AI cost" value={formatUsd(overview.cost_usd)} sub={`${perAnswer} an answer`} strong hint="The target is 2 cents an answer or less." />
        <Figure label="First words" value={chatSeconds(overview.first_words_ms)} sub="Half of answers start by then" hint="From the question arriving to the first checked sentence leaving. The target is 3 seconds, 5 with a photo." />
        <Figure label="First words, slow" value={chatSeconds(overview.first_words_ms_slow)} sub="9 in 10 start by then" />
        <Figure label="Thumbs up" value={formatCount(overview.votes_up)} sub={votes ? `${formatPercent(overview.votes_up, votes)} of ${plural(votes, "vote")}` : "No votes yet"} />
        <Figure label="Thumbs down" value={formatCount(overview.votes_down)} />
      </div>

      <div className="grid gap-5 @3xl:grid-cols-2">
        <Card title="How questions end" subtitle="“Our own text” is an emergency, canning or wild-mushroom answer we wrote, sent in place of the model’s.">
          <RankBars items={chatStatusRows(overview)} format={formatCount} empty="No questions in this period." />
        </Card>
        <Card title="Thumbs by model" subtitle="A vote is saved with the model that wrote the answer, and nothing about who voted.">
          {overview.votes_by_model.length === 0 ? (
            <EmptyLine>No votes in this period.</EmptyLine>
          ) : (
            <TableWrap>
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th className={thClass}>Model</th>
                    <th className={cn(thClass, numClass)}>Up</th>
                    <th className={cn(thClass, numClass)}>Down</th>
                    <th className={cn(thClass, numClass)}>Liked</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.votes_by_model.map((row) => (
                    <tr key={row.model}>
                      <td className={tdClass}>{modelName(row.model)}</td>
                      <td className={cn(tdClass, numClass)}>{formatCount(row.up)}</td>
                      <td className={cn(tdClass, numClass)}>{formatCount(row.down)}</td>
                      <td className={cn(tdClass, numClass)}>{formatPercent(row.up, num(row.up) + num(row.down))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </Card>
      </div>
    </>
  );
}

function ReportsCard({
  reports,
  loading,
  error,
  api,
  onRemoved,
  onMore,
}: {
  reports: ChatReport[] | null;
  loading: boolean;
  error: string | null;
  api: PinchatApi;
  onRemoved: (id: string) => void;
  onMore: (more: ChatReport[]) => void;
}) {
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  // A full page came back, so there may be more.
  const [ended, setEnded] = useState(false);
  const last = reports?.[reports.length - 1];
  const mayHaveMore = !ended && reports != null && reports.length > 0 && reports.length % 50 === 0;

  return (
    <Card
      title="Reported answers"
      subtitle="A cook pressed “Report this answer” and was told what it sends: that one question and answer, their note, and their photo only if they ticked the box. Reports are deleted after 90 days, or here once dealt with."
    >
      {error ? <ErrorLine>{error}</ErrorLine> : null}
      {reports == null ? (
        loading ? (
          <Skeleton className="h-32" />
        ) : null
      ) : reports.length === 0 ? (
        <EmptyLine>No reports. Nothing to read.</EmptyLine>
      ) : (
        <ul className="flex flex-col gap-4">
          {reports.map((report) => (
            <ReportRow key={report.id} report={report} api={api} onRemoved={() => onRemoved(report.id)} />
          ))}
        </ul>
      )}
      {mayHaveMore && last ? (
        <div className="mt-4 flex flex-col items-start gap-2">
          <Button
            variant="outline"
            size="sm"
            trackId="admin.pinchat.reports.more"
            busy={moreBusy}
            onClick={async () => {
              setMoreBusy(true);
              setMoreError(null);
              try {
                const more = await api.reports(last.created_at);
                if (more.length < 50) setEnded(true);
                onMore(more);
              } catch (err) {
                setMoreError(errorText(err, "Could not load more reports."));
              }
              setMoreBusy(false);
            }}
          >
            Show older reports
          </Button>
          {moreError ? <ErrorLine>{moreError}</ErrorLine> : null}
        </div>
      ) : null}
    </Card>
  );
}

function ReportRow({ report, api, onRemoved }: { report: ChatReport; api: PinchatApi; onRemoved: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const path = chatReportPath(report);

  return (
    <li className="rounded-2xl border border-border p-4" data-testid="chat-report-row">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
        <span className="font-semibold text-text">{report.email ?? "Deleted account"}</span>
        <span title={report.created_at}>{formatDate(report.created_at, true)}</span>
        <Badge>{CHAT_RECIPE_KINDS[report.recipe_kind] ?? report.recipe_kind}</Badge>
        <Badge>{report.language}</Badge>
        <Badge>{chatStatusName(report.outcome === "answered" ? "ok" : report.outcome)}</Badge>
        <Badge>{modelName(report.model)}</Badge>
        {report.text_verified ? <Badge tone="good">As the server sent it</Badge> : <Badge tone="bad">Text not verified</Badge>}
      </div>
      <p className="mt-2 text-sm text-muted">
        Recipe:{" "}
        {path ? (
          <Link href={path} data-track="admin.pinchat.report.open_recipe" className="font-semibold text-primary-text underline-offset-2 hover:underline">
            {report.recipe_title ?? "Untitled"}
          </Link>
        ) : (
          <span className="font-semibold text-text" dir="auto">
            {report.recipe_title ?? "Untitled"}
          </span>
        )}
      </p>
      {/* The cook's words and the answer are in their language: each paragraph takes its own direction. */}
      <dl className="mt-3 flex flex-col gap-3 text-sm">
        <div>
          <dt className="text-xs font-bold text-muted">Question</dt>
          <dd dir="auto" className="mt-0.5 whitespace-pre-wrap text-text">
            {report.question || "(a photo, with no words)"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-bold text-muted">Answer</dt>
          <dd dir="auto" className="mt-0.5 whitespace-pre-wrap text-text">
            {report.answer}
          </dd>
        </div>
        {report.note ? (
          <div>
            <dt className="text-xs font-bold text-muted">What the cook said was wrong</dt>
            <dd dir="auto" className="mt-0.5 whitespace-pre-wrap text-text">
              {report.note}
            </dd>
          </div>
        ) : null}
      </dl>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="The photo sent with this report" className="mt-3 max-h-80 rounded-2xl border border-border" />
      ) : null}
      {failed ? (
        <div className="mt-3">
          <ErrorLine>{failed}</ErrorLine>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {report.has_photo && !photo ? (
          <Button
            variant="outline"
            size="sm"
            trackId="admin.pinchat.report.show_photo"
            busy={photoBusy}
            onClick={async () => {
              setPhotoBusy(true);
              setFailed(null);
              try {
                const loaded = await api.photo(report.id);
                if (loaded) setPhoto(loaded);
                else setFailed("This report has no photo.");
              } catch (err) {
                setFailed(errorText(err, "Could not load the photo."));
              }
              setPhotoBusy(false);
            }}
          >
            Show the photo
          </Button>
        ) : null}
        <Button variant="outline" size="sm" trackId="admin.pinchat.report.delete" onClick={() => setConfirming(true)}>
          Delete report
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this report?"
        description="The question, answer, note and photo are removed for good."
        confirmLabel="Delete report"
        trackId="admin.pinchat.report.delete_confirm"
        onConfirm={async () => {
          setFailed(null);
          try {
            await api.remove(report.id);
            onRemoved();
          } catch (err) {
            setFailed(errorText(err, "Couldn’t delete the report. Try again."));
          }
          setConfirming(false);
        }}
      />
    </li>
  );
}
