"use client";

import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { noteChangeText, type NoteUpdate } from "@shared/lib/noteUpdate";

import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";

type Props = {
  update: NoteUpdate | null;
  open: boolean;
  reading: Parameters<typeof noteChangeText>[1];
  /** Saves the new amounts. Throws when saving failed; the dialog stays open and says so. */
  onSave: () => Promise<void>;
  /** Opens the remix sheet, for a change that needs the steps rewritten. */
  onSeeVersion: (update: Extract<NoteUpdate, { kind: "remix" }>) => void;
  /** Anything but a yes. */
  onDecline: () => void;
  onClose: () => void;
};

/**
 * "Update your recipe?", right after a note such as "less garlic next time" (PIN-237). It shows the exact new amounts,
 * or says that the next step shows them, and nothing changes without a yes.
 */
export function NoteUpdateDialog({ update, open, reading, onSave, onSeeVersion, onDecline, onClose }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saidYes = useRef(false);
  if (!update) return null;

  function close() {
    if (!saidYes.current) onDecline();
    saidYes.current = false;
    setFailed(false);
    onClose();
  }

  async function accept() {
    if (!update) return;
    if (update.kind === "remix") {
      saidYes.current = true;
      onSeeVersion(update);
      close();
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await onSave();
      saidYes.current = true;
      close();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent
        title={t("madeYours.noteTitle")}
        description={update.kind === "amounts" ? t("madeYours.noteBody") : t("madeYours.noteRemixBody")}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="ghost" trackId="recipe.note_update.cancel" disabled={busy}>
                {t("madeYours.noteNo")}
              </Button>
            </DialogClose>
            <Button trackId="recipe.note_update.confirm" busy={busy} onClick={() => void accept()}>
              {update.kind === "amounts" ? t("madeYours.noteYes") : t("madeYours.noteSee")}
            </Button>
          </>
        }
      >
        {update.kind === "amounts" ? (
          <ul data-testid="note-changes" className="flex flex-col gap-1.5 rounded-2xl bg-primary-soft px-4 py-3 text-[15px] leading-relaxed font-semibold text-text">
            {update.changes.map((change, index) => (
              <li key={index}>{noteChangeText(change, reading, t)}</li>
            ))}
          </ul>
        ) : null}
        <p className={update.kind === "amounts" ? "mt-3 text-sm text-muted" : "text-sm text-muted"}>{t("madeYours.noteUndo")}</p>
        {failed ? (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {t("web.recipeActions.saveFailed")}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
