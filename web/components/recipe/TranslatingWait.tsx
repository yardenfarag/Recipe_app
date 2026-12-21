"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { translateStatusLines } from "@shared/lib/snapProgress";

import { ProgressWait } from "@/components/snap/SnapProgress";
import { iconButtonClasses } from "@/components/ui/IconButton";

/**
 * In place of a recipe written in another language while it is translated into the app's, so the reader doesn't see
 * it in its own language and then watch it change (ADR 012). The Snap wait, with the two languages under it.
 * `immersive` is the saved recipe's page, which on a phone has no app bars, so the way back to the Library is here.
 */
export function TranslatingWait({ from, to, immersive = false }: { from: string; to: string; immersive?: boolean }) {
  const { t } = useTranslation();
  const lines = useMemo(() => translateStatusLines(), []);
  const source = t(`languages.${from}`, { defaultValue: "" });
  const target = t(`languages.${to}`, { defaultValue: "" });
  return (
    <div className="flex flex-col gap-4">
      {immersive ? (
        <Link href="/" data-track="recipe.back" aria-label={t("cookbook.backToLibrary")} className={iconButtonClasses("tile", "md:hidden")}>
          <ArrowLeft aria-hidden className="h-5 w-5 rtl:rotate-180" />
        </Link>
      ) : null}
      <ProgressWait kind="translate" lines={lines} className="min-h-[min(70dvh,34rem)]">
        {source && target ? (
          <p className="flex max-w-full items-center gap-2.5 rounded-2xl bg-element px-4 py-2.5 text-sm font-medium text-muted">
            <span>{source}</span>
            <ArrowRight aria-hidden className="h-4 w-4 shrink-0 rtl:rotate-180" />
            <span className="text-text">{target}</span>
          </p>
        ) : null}
      </ProgressWait>
    </div>
  );
}
