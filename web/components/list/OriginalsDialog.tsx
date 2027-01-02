"use client";

import { useTranslation } from "react-i18next";

import type { CulinaryUnitLanguage } from "@shared/lib/culinaryUnits";
import type { ShoppingLine } from "@shared/lib/shopping/lines";
import { originalRow, originsText } from "@shared/lib/shopping/lineText";
import type { RecipeNames } from "@shared/lib/shopping/recipeNames";
import type { Household } from "@shared/types/household";

import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Dialog";

/**
 * What a line on the shopping list is made of: each name as the recipe wrote it, how much, and from where. "Keep
 * separate" takes the line apart, and the list remembers it (ADR 057).
 */
export function OriginalsDialog({
  line,
  names,
  household,
  language,
  onClose,
  onKeepSeparate,
}: {
  line: ShoppingLine | null;
  names: RecipeNames;
  household: Household | null;
  language: CulinaryUnitLanguage;
  onClose: () => void;
  onKeepSeparate: (line: ShoppingLine) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={line !== null} onOpenChange={(open) => !open && onClose()}>
      {line ? (
        <DialogContent
          title={line.name}
          description={originsText(line, t) ?? t("list.seeOriginal")}
          footer={
            line.items.length > 1 ? (
              <Button
                variant="secondary"
                trackId="shopping_list.originals.keep_separate"
                onClick={() => {
                  onClose();
                  onKeepSeparate(line);
                }}
              >
                {t("list.keepSeparate")}
              </Button>
            ) : undefined
          }
        >
          <ul className="-mx-2 flex max-h-[min(50dvh,26rem)] flex-col divide-y divide-border overflow-y-auto px-2">
            {line.items.map((item) => {
              const row = originalRow(item, { names, household, language }, t);
              return (
                <li key={row.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <span className="min-w-0">
                    {/* The blocks keep the page's direction, so an English name in a Hebrew list still starts at the right. */}
                    <span className="block text-[15px] font-semibold [overflow-wrap:anywhere] text-text">
                      <bdi>{row.name}</bdi>
                    </span>
                    <span className="block text-sm [overflow-wrap:anywhere] text-muted">
                      <bdi>{row.from}</bdi>
                    </span>
                  </span>
                  {row.amount ? (
                    <span dir="auto" className="max-w-[40%] shrink-0 text-end text-sm text-muted tabular-nums">
                      {row.amount}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
