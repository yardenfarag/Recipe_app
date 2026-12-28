"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { relativeTime } from "@shared/lib/adminDashboard";
import { MESSAGE_LANGUAGES } from "@shared/lib/adminMessageForm";
import { errorText } from "@shared/lib/errorText";
import { agentStatus, bugFix, checkMessage, defaultMessage, failedImportCause, failedImportError, messageLanguages, sameProblem, type FailedImport, type PreparedRecipe } from "@shared/lib/failedImports";
import type { LocalizedContent } from "@shared/lib/inAppMessages";
import {
  fetchSendableRecipe,
  fetchSendableRecipes,
  retryFailedImport,
  sendFailedImport,
  takeProposal,
  type OwnRecipeDetail,
} from "@shared/lib/supabase/adminFailedImports";
import { showToast } from "@shared/lib/toast";

import { FailedLink } from "@/components/admin/imports/FailedImportsPage";
import { FormText } from "@/components/admin/messages/fields";
import { EmptyLine, ErrorLine, SearchBox, Skeleton, SubHeading, Thumb } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { useAdminData } from "@/lib/admin/useAdminData";

type Content = Record<string, LocalizedContent>;
export type SendApi = {
  list: typeof fetchSendableRecipes;
  read: typeof fetchSendableRecipe;
  send: typeof sendFailedImport;
  take: typeof takeProposal;
  retry: typeof retryFailedImport;
};
const DEFAULT_API: SendApi = {
  list: fetchSendableRecipes,
  read: fetchSendableRecipe,
  send: sendFailedImport,
  take: takeProposal,
  retry: retryFailedImport,
};

/** One failed import: pick the recipe, check the words, send both. */
export function SendRecipeSheet({
  row,
  onClose,
  onSent,
  onLookAgain,
  api = DEFAULT_API,
}: {
  row: FailedImport | null;
  onClose: () => void;
  onSent: () => void;
  /** The agent was asked to look again. */
  onLookAgain: () => void;
  api?: SendApi;
}) {
  return (
    <Sheet open={row != null} onOpenChange={(open) => !open && onClose()}>
      {row ? <SendRecipe key={row.id} row={row} onSent={onSent} onLookAgain={onLookAgain} api={api} /> : null}
    </Sheet>
  );
}

function SendRecipe({ row, onSent, onLookAgain, api }: { row: FailedImport; onSent: () => void; onLookAgain: () => void; api: SendApi }) {
  const [picked, setPicked] = useState<{ recipe: OwnRecipeDetail; content: Content } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toConfirm, setToConfirm] = useState<Content | null>(null);
  const [emailIfUnseen, setEmailIfUnseen] = useState(true);
  const [busy, setBusy] = useState<"take" | "retry" | null>(null);
  const pattern = sameProblem(row);
  const who = row.email ?? "this cook";

  function pick(recipe: OwnRecipeDetail) {
    setError(null);
    setPicked({ recipe, content: defaultMessage(row.language, recipe.title, recipe.titles) });
  }

  async function take() {
    setError(null);
    setBusy("take");
    try {
      pick(await api.read(await api.take(row.id)));
    } catch (err) {
      setError(failedImportError(err) ?? errorText(err, "Could not save the recipe to your Library."));
    } finally {
      setBusy(null);
    }
  }

  async function lookAgain() {
    setError(null);
    setBusy("retry");
    try {
      await api.retry(row.id);
    } catch (err) {
      setError(failedImportError(err) ?? errorText(err, "Could not ask for another look."));
      setBusy(null);
      return;
    }
    showToast("Pinch looks again within the hour.");
    onLookAgain();
  }

  function check() {
    if (!picked) return;
    const checked = checkMessage(picked.content);
    setError(checked.error);
    setToConfirm(checked.content);
  }

  async function send() {
    if (!picked || !toConfirm) return;
    setError(null);
    try {
      await api.send(row.id, picked.recipe.id, toConfirm, emailIfUnseen);
    } catch (err) {
      setError(failedImportError(err) ?? errorText(err, "Could not send it. Nothing was added or sent."));
      return;
    }
    showToast(`Added to ${who}'s Library. They'll see the message next time they open Pinch.`);
    onSent();
  }

  return (
    <SheetContent
      title="Send a recipe"
      description={row.email ?? undefined}
      className="sm:max-w-2xl"
      footerClassName="border-t border-border px-6 py-4"
      footer={
        <div dir="ltr" lang="en" className="flex flex-col gap-3">
          {error ? <ErrorLine>{error}</ErrorLine> : null}
          <Button trackId="admin.imports.send" disabled={!picked} onClick={check} className="self-end">
            Add recipe and send message
          </Button>
        </div>
      }
    >
      <div dir="ltr" lang="en" className="flex flex-col gap-7">
        <section>
          <SubHeading>What they tried</SubHeading>
          <FailedLink row={row} />
          <p className="mt-2 text-sm text-text">
            {failedImportCause(row.failure_code)}. {row.tries === 1 ? "Tried once" : `Tried ${row.tries} times`}, last {relativeTime(row.last_failed_at)}.
          </p>
          {pattern ? <p className="mt-1 text-sm font-semibold text-danger">{pattern}</p> : null}
        </section>
        <section>
          <SubHeading>The recipe</SubHeading>
          {picked ? (
            <PickedRecipe
              recipe={picked.recipe}
              onChange={() => {
                setPicked(null);
                setError(null);
              }}
            />
          ) : (
            <div className="flex flex-col gap-5">
              <AgentResult row={row} busy={busy} onTake={() => void take()} onLookAgain={() => void lookAgain()} />
              {row.proposal ? (
                <details>
                  <summary data-track="admin.imports.recipes.other" className="cursor-pointer rounded-sm text-sm font-semibold text-primary-text">
                    Send another recipe instead
                  </summary>
                  <div className="mt-3">
                    <RecipePicker api={api} onPick={pick} />
                  </div>
                </details>
              ) : (
                <RecipePicker api={api} onPick={pick} />
              )}
            </div>
          )}
        </section>
        {picked ? (
          <MessageFields
            language={row.language}
            content={picked.content}
            onChange={(content) => setPicked({ ...picked, content })}
            emailIfUnseen={emailIfUnseen}
            onEmailIfUnseen={setEmailIfUnseen}
          />
        ) : null}
      </div>
      <ConfirmDialog
        open={toConfirm != null}
        onOpenChange={(open) => !open && setToConfirm(null)}
        title="Add the recipe and send the message?"
        description={`“${picked?.recipe.title ?? ""}” goes to ${who}'s Library, and they get the message.${emailIfUnseen ? " If they haven't seen it in a day, the same words go to them by email." : ""} You can't undo this here.`}
        confirmLabel="Add and send"
        confirmVariant="primary"
        onConfirm={send}
        trackId="admin.imports.send"
      />
    </SheetContent>
  );
}

/** What the recovery agent has for this case (ADR 055): the recipe it prepared, or why there is none. */
function AgentResult({ row, busy, onTake, onLookAgain }: { row: FailedImport; busy: "take" | "retry" | null; onTake: () => void; onLookAgain: () => void }) {
  const fix = bugFix(row);
  const done = row.agent_state === "prepared" || row.agent_state === "needs_you";
  const lookAgain = done ? (
    <Button variant="outline" size="sm" trackId="admin.imports.agent.retry" busy={busy === "retry"} disabled={busy != null} onClick={onLookAgain}>
      Look again
    </Button>
  ) : null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm leading-relaxed text-text">{agentStatus(row).text}</p>
      {fix ? (
        <div className="rounded-2xl border border-border p-4 text-sm leading-relaxed text-text">
          <p>{fix.text}</p>
          {fix.note ? <p className="mt-2 text-muted">Its reason: {fix.note}</p> : null}
          {fix.link ? (
            <a
              href={fix.link}
              target="_blank"
              rel="noopener noreferrer"
              data-track="admin.imports.agent.fix"
              className="mt-2 inline-flex items-center gap-1.5 rounded-sm font-semibold text-primary-text hover:underline focus-visible:ring-2 focus-visible:ring-primary"
            >
              See the fix
              <span className="sr-only"> (opens in a new tab)</span>
              <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
            </a>
          ) : null}
        </div>
      ) : null}
      {row.proposal ? (
        <>
          {row.proposal_from ? (
            <div className="rounded-2xl border border-danger p-4 text-sm text-text">
              <p className="font-semibold">This comes from another page, not from the cook&apos;s link. Check that it is the same recipe.</p>
              <div className="mt-2">
                <FailedLink row={{ url: row.proposal_from, platform: "web" }} />
              </div>
              {row.proposal_reason ? <p dir="auto" className="mt-2 text-muted">Pinch&apos;s reason: {row.proposal_reason}</p> : null}
            </div>
          ) : null}
          <RecipeCard recipe={row.proposal} open />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" trackId="admin.imports.agent.take" busy={busy === "take"} disabled={busy != null} onClick={onTake}>
              Use this recipe
            </Button>
            {lookAgain}
          </div>
          <p className="text-xs text-muted">Using it saves it to your own Library first, so you can correct it there. Nothing is sent yet.</p>
        </>
      ) : (
        lookAgain && <div>{lookAgain}</div>
      )}
    </div>
  );
}

function RecipePicker({ api, onPick }: { api: SendApi; onPick: (recipe: OwnRecipeDetail) => void }) {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [readingId, setReadingId] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  useEffect(() => {
    const handle = setTimeout(() => setSearch(typed), 400);
    return () => clearTimeout(handle);
  }, [typed]);
  const load = useCallback(() => api.list(search), [api, search]);
  const { data, error, loading, reload } = useAdminData(search, load, "Could not load your recipes.");

  async function pick(id: string) {
    setReadError(null);
    setReadingId(id);
    try {
      onPick(await api.read(id));
    } catch (err) {
      setReadError(errorText(err, "Could not open that recipe."));
      setReadingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm leading-relaxed text-muted">
        Import the link, or screenshots of it, with your own account first. Then pick the recipe here. Remixed recipes, and ones changed for your
        kitchen, aren&apos;t listed.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox label="Search your recipes" value={typed} onChange={setTyped} />
        <Button variant="outline" size="sm" trackId="admin.imports.recipes.refresh" onClick={reload} busy={loading && data != null}>
          Refresh
        </Button>
      </div>
      {error || readError ? <ErrorLine>{readError ?? error}</ErrorLine> : null}
      {!data ? (
        loading ? <Skeleton className="h-48" /> : null
      ) : data.length === 0 ? (
        <EmptyLine>No recipes match.</EmptyLine>
      ) : (
        <ul className="flex flex-col gap-1">
          {data.map((recipe) => (
            <li key={recipe.id}>
              <Button
                variant="ghost"
                trackId="admin.imports.recipes.pick"
                disabled={readingId != null}
                busy={readingId === recipe.id}
                onClick={() => void pick(recipe.id)}
                className="h-auto w-full justify-start gap-3 px-2 py-2 text-start font-normal whitespace-normal"
              >
                <Thumb src={recipe.image_url} />
                <span className="min-w-0">
                  <span dir="auto" className="block truncate font-semibold text-text">{recipe.title}</span>
                  <span className="block text-xs text-muted">Saved {relativeTime(recipe.created_at)}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PickedRecipe({ recipe, onChange }: { recipe: OwnRecipeDetail; onChange: () => void }) {
  return (
    <RecipeCard
      recipe={recipe}
      action={
        <Button variant="outline" size="sm" trackId="admin.imports.recipes.change" onClick={onChange}>
          Change
        </Button>
      }
    />
  );
}

/** A recipe in short, with the whole of it a click away. */
function RecipeCard({ recipe, action, open }: { recipe: PreparedRecipe; action?: ReactNode; open?: boolean }) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <div className="flex items-center gap-3">
        <Thumb src={recipe.image_url} className="h-14 w-14" />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="font-semibold text-text">{recipe.title}</p>
          <p className="text-xs text-muted">
            {recipe.servings} servings · {recipe.ingredients.length} ingredients · {recipe.instructions.length} steps
          </p>
        </div>
        {action}
      </div>
      <details className="mt-3 text-sm" open={open}>
        <summary data-track="admin.imports.recipes.read" className="cursor-pointer rounded-sm font-semibold text-primary-text">
          Read the whole recipe
        </summary>
        <ul dir="auto" className="mt-3 list-disc ps-5 text-text">
          {recipe.ingredients.map((item, i) => (
            <li key={i}>{[item.quantity || null, item.unit, item.name].filter(Boolean).join(" ")}</li>
          ))}
        </ul>
        <ol dir="auto" className="mt-3 flex list-decimal flex-col gap-1.5 ps-5 text-text">
          {recipe.instructions.map((step, i) => (
            <li key={i}>{step.text}</li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function MessageFields({
  language,
  content,
  onChange,
  emailIfUnseen,
  onEmailIfUnseen,
}: {
  language: string | null;
  content: Content;
  onChange: (content: Content) => void;
  emailIfUnseen: boolean;
  onEmailIfUnseen: (value: boolean) => void;
}) {
  return (
    <section>
      <SubHeading>The message</SubHeading>
      <p className="mb-4 text-sm leading-relaxed text-muted">
        {language
          ? "Shown once, the next time they open Pinch. English is what they see if they change the app's language."
          : "Shown once, the next time they open Pinch. Their app is too old to say its language, so it is in English."}
      </p>
      <div className="flex flex-col gap-6">
        {messageLanguages(language).map((code) => {
          const info = MESSAGE_LANGUAGES.find((l) => l.code === code);
          const words = content[code];
          const set = (change: Partial<LocalizedContent>) => onChange({ ...content, [code]: { ...words, ...change } });
          const name = info?.label ?? code;
          return (
            <div key={code} role="group" aria-label={name} className="flex flex-col gap-3">
              <FormText label={`Title (${name})`} rtl={info?.rtl} value={words.title} onChange={(title) => set({ title })} />
              <FormText label={`Text (${name})`} rtl={info?.rtl} lines={3} value={words.body} onChange={(body) => set({ body })} />
              <FormText label={`Button (${name})`} rtl={info?.rtl} value={words.primaryLabel ?? ""} onChange={(primaryLabel) => set({ primaryLabel })} />
            </div>
          );
        })}
      </div>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-text select-none">
        <input
          type="checkbox"
          data-track="admin.imports.email.toggle"
          className="h-5 w-5 shrink-0"
          checked={emailIfUnseen}
          onChange={(e) => onEmailIfUnseen(e.target.checked)}
        />
        Email the same words if they haven&apos;t seen it in a day (unless they turned such emails off)
      </label>
    </section>
  );
}
