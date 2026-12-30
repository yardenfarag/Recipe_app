"use client";

import { useCallback, useState } from "react";

import {
  ASK_STATS_RANGES,
  askCuisines,
  askDishes,
  askEaters,
  askLanguages,
  askOutcomes,
  askQuestionsLine,
  askRefusals,
  askReuseSavings,
  askSeconds,
  askServings,
  type AskStats,
  type AskStatsRange,
} from "@shared/lib/adminAsk";
import { formatCount, formatPercent, formatUsd, num, plural } from "@shared/lib/adminDashboard";
import { fetchAdminAskStats } from "@shared/lib/supabase/adminAsk";

import { DayColumns, RankBars } from "@/components/admin/charts";
import { Card, EmptyLine, ErrorLine, Figure, Segmented, Skeleton } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAdminData } from "@/lib/admin/useAdminData";
import { cn } from "@/lib/cn";

/** What people ask Pinch for, how asks end and how often a kept recipe is given again (`admin_ask_stats`). */
export function AskStatsPage({ load = fetchAdminAskStats }: { load?: typeof fetchAdminAskStats }) {
  const [range, setRange] = useState<AskStatsRange>(30);
  // Off, like the other admin pages: Ask is open to every cook on the web (30 December 2026), and the team's own
  // test asks would be mixed into what cooks ask for.
  const [includeAdmins, setIncludeAdmins] = useState(false);
  const read = useCallback(() => load(range, includeAdmins), [load, range, includeAdmins]);
  const { data, error, loading, reload } = useAdminData(`${range}:${includeAdmins}`, read, "Could not load the Ask Pinch statistics.");

  return (
    <>
      <PageHeader
        title="Ask Pinch"
        tabTitle="Admin Ask Pinch"
        subtitle="What people ask for and how it goes. Only tags are saved, never what someone typed or is allergic to, and they are deleted after 90 days."
        actions={
          <Button variant="outline" size="sm" trackId="admin.ask.refresh" onClick={reload} busy={loading && data != null}>
            Refresh
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label="Time range"
          options={ASK_STATS_RANGES.map((days) => ({ value: days, label: `${days} days` }))}
          value={range}
          onChange={setRange}
          trackPrefix="admin.ask.range"
        />
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted select-none">
          <input
            type="checkbox"
            data-track="admin.ask.include_admins.toggle"
            className="h-5 w-5"
            checked={includeAdmins}
            onChange={(e) => setIncludeAdmins(e.target.checked)}
          />
          Include admin accounts
        </label>
      </div>
      {error ? (
        <div className="mb-5">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}
      {data ? (
        <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-60")} aria-busy={loading || undefined}>
          <Stats stats={data} />
        </div>
      ) : loading ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-48" />
        </div>
      ) : null}
    </>
  );
}

function Stats({ stats }: { stats: AskStats }) {
  const questions = askQuestionsLine(stats);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Figure label="Asks" value={formatCount(stats.asks)} strong hint="An ask and the answers to its questions count once." />
        <Figure label="Recipes" value={formatCount(stats.recipes)} strong />
        <Figure label="People" value={formatCount(stats.people)} strong />
        <Figure label="AI cost" value={formatUsd(stats.cost_usd)} strong hint="The AI models only. Each web search adds about half a cent." />
      </div>

      <Card title="Recipes per day">
        <DayColumns label="Recipes per day" days={stats.days.map((day) => ({ label: day.date.slice(5), count: num(day.recipes) }))} />
      </Card>

      <ReuseCard stats={stats} />

      <div className="grid gap-5 @3xl:grid-cols-2">
        <Card title="Most asked dishes" subtitle="Named in the cook’s language, so one dish can be listed twice.">
          <RankBars items={askDishes(stats)} format={formatCount} limit={15} empty="No dishes yet." />
          {num(stats.dishes_hidden) ? (
            <p className="mt-3 text-xs leading-5 text-muted">
              {plural(num(stats.dishes_hidden), "recipe")} without a name: the ask left something out, which can tell what someone is allergic to.
            </p>
          ) : null}
        </Card>
        <Card title="How asks end">
          <RankBars items={askOutcomes(stats)} format={formatCount} empty="No asks in this period." />
          {questions ? <p className="mt-3 text-xs leading-5 text-muted">{questions}</p> : null}
        </Card>
        <Card title="Cuisines" subtitle="Only when the ask makes it clear.">
          <RankBars items={askCuisines(stats)} format={formatCount} />
        </Card>
        <Card title="Servings">
          <RankBars items={askServings(stats)} format={formatCount} />
        </Card>
        <Card title="App languages">
          <RankBars items={askLanguages(stats)} format={formatCount} />
        </Card>
        <Card title="What the recipes are">
          <RankBars items={askEaters(stats)} format={formatCount} />
        </Card>
        <Card title="Why asks were refused">
          <RankBars items={askRefusals(stats)} format={formatCount} empty="None were refused." />
        </Card>
      </div>
    </>
  );
}

/** A plain ask ("shakshuka for 2") gets a recipe that was already written, when there is one (ADR 045). */
function ReuseCard({ stats }: { stats: AskStats }) {
  const savings = askReuseSavings(stats);
  return (
    <Card
      title="Recipes given again"
      subtitle="A plain ask, like “shakshuka for 2”, gets a recipe Pinch already wrote for someone else. Cooks with allergies, diets or dislikes always get their own."
    >
      {num(stats.recipes) === 0 ? (
        <EmptyLine>No recipes in this period.</EmptyLine>
      ) : (
        <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-5">
          <Figure label="Given again" value={formatCount(stats.reused)} sub={`${formatPercent(stats.reused, stats.recipes)} of recipes`} />
          <Figure
            label="Plain asks"
            value={formatCount(stats.plain)}
            sub="could get a kept one"
            hint="From cooks without kitchen settings. The first ask for each dish always gets a new recipe, which is then kept."
          />
          <Figure label="Kept now" value={formatCount(stats.kept)} sub="each for 90 days" />
          <Figure
            label="Usual wait"
            value={askSeconds(stats.written_ms)}
            sub={stats.reused_ms == null ? "for a new recipe" : `${askSeconds(stats.reused_ms)} when given again`}
          />
          <Figure
            label="Saved"
            value={savings == null ? "—" : formatUsd(savings)}
            sub={stats.written_cost_usd == null ? undefined : `a new one costs ${formatUsd(stats.written_cost_usd)}`}
          />
        </div>
      )}
    </Card>
  );
}
