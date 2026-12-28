"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useState } from "react";

import { relativeTime } from "@shared/lib/adminDashboard";
import { platformName } from "@shared/lib/adminDashboardView";
import { formatWhen } from "@shared/lib/adminFormat";
import { errorText } from "@shared/lib/errorText";
import { agentStatus, bugFix, failedImportCause, failedImportError, failedImportOutcome, openableLink, sameProblem, type FailedImport } from "@shared/lib/failedImports";
import { dismissFailedImport, fetchFailedImports } from "@shared/lib/supabase/adminFailedImports";
import { showToast } from "@shared/lib/toast";

import { SendRecipeSheet } from "@/components/admin/imports/SendRecipeSheet";
import { Badge, Card, EmptyLine, ErrorLine, Segmented, Skeleton, TableWrap, numClass, tableClass, tdClass, thClass } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAdminData } from "@/lib/admin/useAdminData";
import { cn } from "@/lib/cn";

/**
 * Links cooks couldn't import, one line per cook and link (PIN-251, ADR 054). An admin opens one, picks the recipe
 * from their own Library, checks the words, and sends both: nothing reaches a cook any other way.
 */
export function FailedImportsPage({
  load = fetchFailedImports,
  dismiss = dismissFailedImport,
}: {
  load?: typeof fetchFailedImports;
  dismiss?: typeof dismissFailedImport;
}) {
  const [open, setOpen] = useState(true);
  const [includeAdmins, setIncludeAdmins] = useState(false);
  const [sending, setSending] = useState<FailedImport | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const read = useCallback(async () => ({ open, rows: await load({ open, includeAdmins }) }), [load, open, includeAdmins]);
  const { data, error, loading, reload } = useAdminData(`${open}:${includeAdmins}`, read, "Could not load the failed imports.");
  // The other tab's rows never show under this tab's headings while it loads.
  const shown = data?.open === open ? data.rows : null;

  async function setAside(row: FailedImport, dismissed: boolean) {
    setActionError(null);
    setBusyId(row.id);
    try {
      await dismiss(row.id, dismissed);
      showToast(dismissed ? "Set aside. It's under Closed." : "Back under Waiting.");
      reload();
    } catch (err) {
      setActionError(failedImportError(err) ?? errorText(err, "Could not change this one."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Failed imports"
        tabTitle="Admin failed imports"
        subtitle="Links cooks couldn't import. Pinch tries to get the recipe within the hour. Nothing reaches a cook until you send it. Links are deleted 30 days after the last try."
        actions={
          <Button variant="outline" size="sm" trackId="admin.imports.refresh" onClick={reload} busy={loading && data != null}>
            Refresh
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label="Show"
          options={[
            { value: "open", label: "Waiting" },
            { value: "closed", label: "Closed" },
          ]}
          value={open ? "open" : "closed"}
          onChange={(value) => setOpen(value === "open")}
          trackPrefix="admin.imports.show"
        />
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted select-none">
          <input
            type="checkbox"
            data-track="admin.imports.include_admins.toggle"
            className="h-5 w-5"
            checked={includeAdmins}
            onChange={(e) => setIncludeAdmins(e.target.checked)}
          />
          Include admin accounts
        </label>
      </div>
      {error || actionError ? (
        <div className="mb-5">
          <ErrorLine>{actionError ?? error}</ErrorLine>
        </div>
      ) : null}
      {!shown ? (
        loading ? <Skeleton className="h-72" /> : null
      ) : (
        <div className={cn(loading && "opacity-60")} aria-busy={loading || undefined}>
          <Card>
            {shown.length === 0 ? (
              <EmptyLine>{open ? "Nobody is waiting for a recipe." : "Nothing closed yet."}</EmptyLine>
            ) : (
              <TableWrap>
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th scope="col" className={thClass}>Last try</th>
                      <th scope="col" className={thClass}>Cook</th>
                      <th scope="col" className={thClass}>Link</th>
                      <th scope="col" className={thClass}>What went wrong</th>
                      <th scope="col" className={cn(thClass, numClass)}>Tries</th>
                      <th scope="col" className={thClass}>{open ? <span className="sr-only">Actions</span> : "Result"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((row) => (
                      <Row
                        key={row.id}
                        row={row}
                        busy={busyId === row.id}
                        onSend={() => setSending(row)}
                        onDismiss={(dismissed) => void setAside(row, dismissed)}
                      />
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </Card>
        </div>
      )}
      <SendRecipeSheet
        row={sending}
        onClose={() => setSending(null)}
        onSent={() => {
          setSending(null);
          reload();
        }}
        onLookAgain={() => {
          setSending(null);
          reload();
        }}
      />
    </>
  );
}

function Row({ row, busy, onSend, onDismiss }: { row: FailedImport; busy: boolean; onSend: () => void; onDismiss: (dismissed: boolean) => void }) {
  const outcome = failedImportOutcome(row);
  const agent = agentStatus(row);
  const pattern = row.status === "open" ? sameProblem(row) : null;
  const who = row.email ?? "No email";
  return (
    <tr className="hover:bg-element">
      <td className={cn(tdClass, "whitespace-nowrap")}>
        {formatWhen(row.last_failed_at)}
        <div className="text-xs text-muted">{relativeTime(row.last_failed_at)}</div>
      </td>
      <td className={cn(tdClass, "max-w-48")}>
        <span className="block truncate font-semibold">{who}</span>
        {row.is_admin ? <Badge>admin</Badge> : null}
      </td>
      <td className={cn(tdClass, "max-w-64")}>
        <FailedLink row={row} />
      </td>
      <td className={cn(tdClass, "min-w-44")} title={row.error_message ?? undefined}>
        {failedImportCause(row.failure_code)}
        {pattern ? <span className="mt-1 block text-xs font-semibold text-danger">{pattern}</span> : null}
        {row.status === "open" ? (
          <span className="mt-1 block">
            <Badge tone={agent.tone}>{agent.label}</Badge>
            {bugFix(row)?.link ? <span className="mt-1 block text-xs text-muted">Fix ready to check</span> : null}
          </span>
        ) : null}
      </td>
      <td className={cn(tdClass, numClass)}>{row.tries}</td>
      <td className={cn(tdClass, "whitespace-nowrap")}>
        {row.status === "open" ? (
          <span className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" trackId="admin.imports.dismiss" busy={busy} onClick={() => onDismiss(true)} aria-label={`Set aside, ${who}`}>
              Set aside
            </Button>
            <Button variant="secondary" size="sm" trackId="admin.imports.open" disabled={busy} onClick={onSend} aria-label={`${row.agent_state === "prepared" ? "Check and send" : "Send a recipe"}, ${who}`}>
              {row.agent_state === "prepared" ? "Check and send" : "Send a recipe"}
            </Button>
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <span>
              <Badge tone={outcome.tone}>{outcome.text}</Badge>
              {row.recipe_title ? (
                <span dir="auto" className="mt-1 block max-w-56 truncate text-xs text-muted">
                  {row.recipe_title}
                </span>
              ) : null}
            </span>
            {row.status === "dismissed" ? (
              <Button variant="ghost" size="sm" trackId="admin.imports.reopen" busy={busy} onClick={() => onDismiss(false)} aria-label={`Bring back, ${who}`}>
                Bring back
              </Button>
            ) : null}
          </span>
        )}
      </td>
    </tr>
  );
}

/** The platform, over the link the cook tried. */
export function FailedLink({ row }: { row: Pick<FailedImport, "url" | "platform"> }) {
  const href = openableLink(row.url);
  const text = row.url.replace(/^https?:\/\/(www\.)?/, "");
  return (
    <>
      <span className="block text-xs text-muted">{platformName(row.platform)}</span>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-track="admin.imports.link"
          className="flex max-w-full items-center gap-1.5 rounded-sm font-semibold text-primary-text hover:underline focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="truncate">{text}</span>
          <span className="sr-only"> (opens in a new tab)</span>
          <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
        </a>
      ) : (
        <span className="block truncate">{text}</span>
      )}
    </>
  );
}
