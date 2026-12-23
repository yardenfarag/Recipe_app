"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  ACTION_LOG_FILTERS,
  actionBlocked,
  actionCost,
  actionDetails,
  actionDuration,
  actionLabel,
  actionResult,
  actionWho,
  type ActionLogFilter,
  type ActionLogPage,
  type ActionLogQuery,
  type ActionLogRow,
} from "@shared/lib/adminActionLog";
import { relativeTime } from "@shared/lib/adminDashboard";
import { formatWhen } from "@shared/lib/adminFormat";
import { errorText } from "@shared/lib/errorText";
import { fetchActionLog } from "@shared/lib/supabase/adminActionLog";

import { PersonSheet } from "@/components/admin/dashboard/PersonSheet";
import { Badge, Card, EmptyLine, ErrorLine, SearchBox, Segmented, Skeleton, TableWrap, numClass, tableClass, tdClass, thClass } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAdminData } from "@/lib/admin/useAdminData";
import { cn } from "@/lib/cn";

/**
 * Who did what and when: every extraction, remix, translation and other action the server ran, newest first
 * (`admin_action_log`, admins only). Screens and taps are on the Activity page.
 */
export function LogsPage({
  load = fetchActionLog,
  personSheet = (userId, onClose) => <PersonSheet userId={userId} onClose={onClose} />,
}: {
  load?: typeof fetchActionLog;
  /** The sheet a person opens in; tests swap in a stub. */
  personSheet?: (userId: string | null, onClose: () => void) => ReactNode;
}) {
  const [filter, setFilter] = useState<ActionLogFilter>("all");
  const [background, setBackground] = useState(false);
  const [includeAdmins, setIncludeAdmins] = useState(false);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState<string | null>(null);

  // Search runs after typing pauses, not on every keystroke.
  useEffect(() => {
    const handle = setTimeout(() => setSearch(typed), 400);
    return () => clearTimeout(handle);
  }, [typed]);

  // The other filters name their actions, so background steps belong to "Everything" only.
  const withBackground = background && filter === "all";
  const query = useMemo<ActionLogQuery>(
    () => ({ filter, background: withBackground, includeAdmins, search }),
    [filter, withBackground, includeAdmins, search],
  );
  const read = useCallback(() => load(query), [load, query]);
  const { data, error, loading, reload } = useAdminData(JSON.stringify(query), read, "Could not load the log.");

  return (
    <>
      <PageHeader
        title="Logs"
        tabTitle="Admin logs"
        subtitle="Who did what and when: extractions, remixes, translations and everything else the server runs. Screens and taps are in the Activity log."
        actions={
          <Button variant="outline" size="sm" trackId="admin.logs.refresh" onClick={reload} busy={loading && data != null}>
            Refresh
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label="Filter actions"
          options={ACTION_LOG_FILTERS.map((f) => ({ value: f.key, label: f.label }))}
          value={filter}
          onChange={setFilter}
          trackPrefix="admin.logs.filter"
        />
        <SearchBox label="Search email, user id or install id" value={typed} onChange={setTyped} />
        <Check label="Include admin accounts" trackId="admin.logs.include_admins.toggle" checked={includeAdmins} onChange={setIncludeAdmins} />
        {filter === "all" ? (
          <Check
            label="Show background steps"
            title="What the server does by itself after an action: food checks, Hub publishing, labels, emails."
            trackId="admin.logs.background.toggle"
            checked={background}
            onChange={setBackground}
          />
        ) : null}
      </div>
      {error ? (
        <div className="mb-5">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}
      {!data ? (
        loading ? (
          <Skeleton className="h-96" />
        ) : null
      ) : (
        <div className={cn(loading && "opacity-60")} aria-busy={loading || undefined}>
          <LogTable first={data} query={query} load={load} onOpenPerson={setPersonId} />
        </div>
      )}
      {personSheet(personId, () => setPersonId(null))}
    </>
  );
}

function Check({ label, title, trackId, checked, onChange }: { label: string; title?: string; trackId: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted select-none" title={title}>
      <input type="checkbox" data-track={trackId} className="h-5 w-5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function LogTable({
  first,
  query,
  load,
  onOpenPerson,
}: {
  first: ActionLogPage;
  query: ActionLogQuery;
  load: typeof fetchActionLog;
  onOpenPerson: (id: string) => void;
}) {
  // Older pages belong to the first page they followed: a new one (a filter, Refresh) starts the list over.
  const [older, setOlder] = useState<{ first: ActionLogPage; pages: ActionLogPage[] } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const pages = older?.first === first ? [first, ...older.pages] : [first];
  const rows = pages.flatMap((page) => page.rows);
  const last = pages[pages.length - 1];

  async function showOlder() {
    if (loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await load(query, last);
      setOlder({ first, pages: [...pages.slice(1), page] });
    } catch (err) {
      setMoreError(errorText(err, "Could not load older entries."));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Card>
      {rows.length === 0 ? (
        <EmptyLine>Nothing matches.</EmptyLine>
      ) : (
        <TableWrap>
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col" className={thClass}>When</th>
                <th scope="col" className={thClass}>Who</th>
                <th scope="col" className={thClass}>Action</th>
                <th scope="col" className={thClass}>Result</th>
                <th scope="col" className={thClass}>Details</th>
                <th scope="col" className={cn(thClass, numClass)}>Took</th>
                <th scope="col" className={cn(thClass, numClass)}>Cost</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <LogRow key={row.key} row={row} onOpenPerson={onOpenPerson} />
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      {moreError ? (
        <div className="mt-4">
          <ErrorLine>{moreError}</ErrorLine>
        </div>
      ) : null}
      {last.has_more ? (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" size="sm" trackId="admin.logs.older" onClick={() => void showOlder()} busy={loadingMore}>
            Show older
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function LogRow({ row, onOpenPerson }: { row: ActionLogRow; onOpenPerson: (id: string) => void }) {
  const result = actionResult(row);
  const who = actionWho(row);
  const blocked = actionBlocked(row);
  const { user_id: userId } = row;
  return (
    <tr className="hover:bg-element">
      <td className={cn(tdClass, "whitespace-nowrap")}>
        {formatWhen(row.at)}
        <div className="text-xs text-muted">{relativeTime(row.at)}</div>
      </td>
      <td className={cn(tdClass, "max-w-56")}>
        {userId ? (
          <button
            type="button"
            data-track="admin.logs.person.open"
            onClick={() => onOpenPerson(userId)}
            className="block max-w-full truncate rounded-sm text-start font-semibold text-primary-text hover:underline focus-visible:ring-2 focus-visible:ring-primary"
          >
            {who}
          </button>
        ) : (
          <span className="text-muted" title={row.guest_install_id ?? undefined}>{who}</span>
        )}
        {row.is_admin ? <Badge>admin</Badge> : null}
      </td>
      <td className={cn(tdClass, "whitespace-nowrap", row.background ? "text-muted" : "font-semibold")}>{actionLabel(row.action)}</td>
      <td className={tdClass}>
        <Badge tone={result.tone}>{result.text}</Badge>
      </td>
      <td className={cn(tdClass, "min-w-48")}>
        {actionDetails(row) || (row.message || blocked.length ? null : <span className="text-muted">—</span>)}
        {row.message ? <div className="text-xs break-words text-danger">{row.message}</div> : null}
        {blocked.map((line) => (
          <div key={line} dir="auto" className="text-xs break-words">
            {line}
          </div>
        ))}
      </td>
      <td className={cn(tdClass, numClass, "whitespace-nowrap text-muted")}>{actionDuration(row.duration_ms)}</td>
      <td className={cn(tdClass, numClass, "text-muted")}>{actionCost(row.cost_usd)}</td>
    </tr>
  );
}
