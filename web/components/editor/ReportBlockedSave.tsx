"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { supportErrorKey } from "@shared/lib/serverErrors";
import { submitSupportTicket } from "@shared/lib/supabase/supportTickets";
import { showToast } from "@shared/lib/toast";

import { useLanguage } from "@/components/LanguageProvider";
import { Button } from "@/components/ui/Button";
import { webFeedbackContext } from "@/lib/settings/feedbackContext";

/** "Pinch got this wrong" under a blocked save: sends the blocked text to support. */
export function ReportBlockedSave({ report }: { report: string }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");

  async function send() {
    setStatus("sending");
    try {
      await submitSupportTicket({ category: "bug", message: report, context: webFeedbackContext(language) });
      setStatus("sent");
    } catch (error) {
      setStatus("idle");
      showToast(t(supportErrorKey(error) ?? "recipeEditor.blocked.reportFailed"), "error");
    }
  }

  if (status === "sent") return <p className="mt-2 font-semibold text-text">{t("recipeEditor.blocked.reported")}</p>;
  return (
    <div className="mt-3 flex flex-col items-start gap-1.5">
      <Button trackId="recipe_editor.report_block" variant="outline" size="sm" busy={status === "sending"} onClick={() => void send()}>
        {t("recipeEditor.blocked.report")}
      </Button>
      <p className="text-sm text-text">{t("recipeEditor.blocked.reportHint")}</p>
    </div>
  );
}
