"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { cleanShareName, SHARE_NAME_MAX } from "@shared/lib/shareName";
import type { ShareChoice } from "@shared/lib/shareVersion";
import { getShareVersion, type ShareVersionPreview } from "@shared/lib/supabase/recipeShare";
import { joinErrorSentences } from "@shared/lib/translateAppError";

import { useSuggestedDisplayName } from "@/components/household/SetupHousehold";
import { SharedVersionNote } from "@/components/recipe/SharedVersionNote";
import { SwitchRow } from "@/components/settings/controls";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import { Skeleton, SkeletonGroup } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { TextField } from "@/components/ui/TextField";

type Props = {
  open: boolean;
  recipeId: string;
  onClose: () => void;
  /** Makes the link with what the cook chose and hands it over. False: there is no link, so the dialog stays and says so. */
  onShare: (choice: ShareChoice) => Promise<boolean>;
  /** The server has nothing to show for this recipe: share it like any other. */
  onNothingToShow: () => void;
};

/**
 * The step before sharing your own version (PIN-238, ADR 042): it shows what the page will say, as the server worked it
 * out, and lets the cook leave out the list or add their first name. The name is off until they turn it on.
 */
export function ShareVersionDialog({ open, onClose, ...props }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        title={t("recipe.shareVersion.sheetTitle")}
        description={t("recipe.shareVersion.sheetIntro")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        {/* Mounted with the dialog, so every opening asks again and starts from what the link shows now. */}
        <Steps {...props} />
      </DialogContent>
    </Dialog>
  );
}

type Loaded = { status: "loading" } | { status: "failed" } | { status: "ready"; preview: ShareVersionPreview };

function Steps({ recipeId, onShare, onNothingToShow }: Omit<Props, "open" | "onClose">) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const nothingToShow = useRef(onNothingToShow);
  useEffect(() => {
    nothingToShow.current = onNothingToShow;
  });

  useEffect(() => {
    let cancelled = false;
    getShareVersion(recipeId)
      .catch(() => ({ status: "failed" as const }))
      .then((result) => {
        if (cancelled) return;
        if (result.status !== "ok") setLoaded({ status: "failed" });
        else if (result.version) setLoaded({ status: "ready", preview: result.version });
        else nothingToShow.current();
      });
    return () => {
      cancelled = true;
    };
  }, [recipeId, attempt]);

  if (loaded.status === "loading") {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
      </SkeletonGroup>
    );
  }
  if (loaded.status === "failed") {
    return (
      <ErrorState
        className="py-4"
        title={t("recipe.shareVersion.loadFailed")}
        body={t("common.tryAgain")}
        trackId="recipe.share_version.load_error"
        onRetry={() => {
          setLoaded({ status: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  return <Choices preview={loaded.preview} onShare={onShare} />;
}

function Choices({ preview, onShare }: { preview: ShareVersionPreview; onShare: Props["onShare"] }) {
  const { t } = useTranslation();
  const suggested = useSuggestedDisplayName();
  const { swaps, choice } = preview;
  const [showSwaps, setShowSwaps] = useState(choice?.swaps ?? true);
  const [named, setNamed] = useState(Boolean(choice?.name));
  const [name, setName] = useState(() => choice?.name ?? cleanShareName(suggested) ?? "");
  const [missingName, setMissingName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // Exactly what will be drawn: the name is cleaned here as the server cleans it.
  const shownName = named ? cleanShareName(name) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (named && !shownName) {
      setMissingName(true);
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    setFailed(false);
    const shared = await onShare({ swaps: showSwaps, name: shownName }).catch(() => false);
    setBusy(false);
    setFailed(!shared);
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-3">
      <SharedVersionNote heading="h3" version={{ swaps: showSwaps ? swaps : [], ...(shownName ? { name: shownName } : {}) }} />
      {swaps.length > 0 ? (
        <SwitchRow
          label={t("recipe.shareVersion.showChanges")}
          hint={t("recipe.shareVersion.showChangesHint")}
          checked={showSwaps}
          onChange={setShowSwaps}
          trackId="recipe.share_version.changes"
        />
      ) : (
        <p className="px-1 text-sm leading-relaxed text-muted">{t("recipe.shareVersion.cantList")}</p>
      )}
      <SwitchRow
        label={t("recipe.shareVersion.addName")}
        hint={t("recipe.shareVersion.addNameHint")}
        checked={named}
        onChange={(next) => {
          setNamed(next);
          setMissingName(false);
        }}
        trackId="recipe.share_version.name"
      />
      {named ? (
        <TextField
          ref={nameRef}
          label={t("recipe.shareVersion.nameLabel")}
          value={name}
          maxLength={SHARE_NAME_MAX}
          autoComplete="given-name"
          dir="auto"
          error={missingName ? t("recipe.shareVersion.nameNeeded") : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setMissingName(false);
          }}
        />
      ) : null}
      {failed ? <ErrorAlert>{joinErrorSentences(t("recipe.shareFailedTitle"), t("common.tryAgain"))}</ErrorAlert> : null}
      <Button type="submit" size="lg" busy={busy} trackId="recipe.share_version.send" className="mt-2 w-full">
        {t("recipe.share")}
      </Button>
    </form>
  );
}
