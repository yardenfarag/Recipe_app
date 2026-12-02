"use client";

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { clearRemixJob } from "@shared/lib/remixJobs";
import { showToast } from "@shared/lib/toast";

import { useRemixJob } from "@/components/recipe/remix/useRemixJob";
import { remixFailureMessage, remixFailureOf } from "@/lib/recipe/actions/remix";

/**
 * A remix keeps working when the cook closes its sheet (PIN-204). When it finishes while the sheet is closed, this
 * says so: "Your remix is ready" with "See it", which opens the sheet on the takes; the reason when it failed; or the
 * credits dialog when that was the reason.
 */
export function useRemixDoneNotice(
  key: string,
  sheetOpen: boolean,
  onOutOfCredits: (needed: number) => void,
  onOpen: () => void,
) {
  const { t } = useTranslation();
  const job = useRemixJob(key);
  const status = useRef(job?.status);
  const outOfCredits = useRef(onOutOfCredits);
  const open = useRef(onOpen);
  useEffect(() => {
    outOfCredits.current = onOutOfCredits;
    open.current = onOpen;
  });

  useEffect(() => {
    const before = status.current;
    status.current = job?.status;
    if (before !== "running" || !job || job.status === "running" || sheetOpen) return;
    if (job.status === "done") {
      showToast(t("recipe.remixReady"), "success", {
        action: { label: t("recipe.remixReadyAction"), onPress: () => open.current() },
      });
      return;
    }
    const { reason, needed } = remixFailureOf(job.result);
    if (reason === "no_credits") {
      clearRemixJob(key);
      outOfCredits.current(needed ?? 0);
    } else showToast(t(...remixFailureMessage(reason)), "error");
  }, [job, sheetOpen, key, t]);
}
