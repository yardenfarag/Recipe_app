"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import type { LibraryLayout } from "@/lib/library/useLibraryLayout";
import { usePhoneLayout } from "@/lib/usePhoneLayout";

/** Opens the Filter panel and says how many filters are on. Just the icon on a phone. */
export function FilterButton({ open, count, onOpenChange, trackId }: { open: boolean; count: number; onOpenChange: (open: boolean) => void; trackId: string }) {
  const { t } = useTranslation();
  const phone = usePhoneLayout();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup={phone ? "dialog" : undefined}
      data-track={trackId}
      onClick={() => onOpenChange(!open)}
      className={cn(
        "relative flex h-13 shrink-0 items-center justify-center gap-2.5 rounded-[18px] border font-semibold transition-colors max-md:w-13 md:h-14 md:px-5",
        count > 0 ? "border-text bg-text text-bg" : "border-border bg-surface text-text hover:bg-element active:bg-selected",
      )}
    >
      <SlidersHorizontal aria-hidden className="h-5 w-5" />
      <span className="max-md:sr-only">{t("library.filter")}</span>
      {count > 0 ? (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-on-primary tabular-nums max-md:absolute max-md:-end-1 max-md:-top-1 md:bg-bg md:text-text">
          <span className="sr-only">{t("a11y.filtersApplied")}: </span>
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** One on-or-off filter: a whole row to tap, with a check box at its end. */
export function FilterToggle({ label, on, onToggle, trackId }: { label: string; on: boolean; onToggle: () => void; trackId: string }) {
  return (
    <label className="flex min-h-13 cursor-pointer items-center gap-3 border-b border-border font-medium text-text">
      <span className="min-w-0 flex-1 py-2">{label}</span>
      <input type="checkbox" checked={on} onChange={onToggle} data-track={trackId} className="h-6 w-6 shrink-0 cursor-pointer accent-primary" />
    </label>
  );
}

/** One choice out of a few, as chips under a small heading. */
export function FilterChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  trackPrefix,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  trackPrefix: string;
}) {
  const id = useId();
  return (
    <div>
      <h3 id={id} className="mb-2 font-sans text-sm font-bold text-text">
        {label}
      </h3>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip key={option.value} selected={option.value === value} trackId={`${trackPrefix}.${option.value}`} onClick={() => onChange(option.value)}>
            {option.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** Photos or rows: one choice for the Library and the Hub, remembered in this browser. */
export function ShowAs({ layout, onChange, trackPrefix }: { layout: LibraryLayout; onChange: (layout: LibraryLayout) => void; trackPrefix: string }) {
  const { t } = useTranslation();
  return (
    <FilterChoice
      label={t("home.filter.showAs")}
      value={layout}
      onChange={onChange}
      trackPrefix={trackPrefix}
      options={[
        { value: "grid", label: t("home.filter.photos") },
        { value: "list", label: t("home.filter.rows") },
      ]}
    />
  );
}

/**
 * The Filter panel (PIN-226): everything that narrows, sorts or changes how the recipes look. On a wide screen it sits
 * beside the recipes, so each change shows at once; on a phone it opens from the bottom. Put it and the list in a
 * `<FilterLayout>`.
 */
export function FilterPanel({
  open,
  onOpenChange,
  onClear,
  canClear,
  count,
  trackPrefix,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClear: () => void;
  canClear: boolean;
  /** How many recipes fit now, for the button that closes the sheet on a phone. */
  count: number;
  trackPrefix: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const phone = usePhoneLayout();
  const clear = (
    <Button variant="secondary" fullWidth disabled={!canClear} trackId={`${trackPrefix}.clear`} onClick={onClear}>
      {t("home.filter.clearAll")}
    </Button>
  );
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          title={t("library.filter")}
          footer={
            <div className="flex gap-2.5">
              <Button variant="secondary" size="lg" disabled={!canClear} trackId={`${trackPrefix}.clear`} onClick={onClear}>
                {t("common.clear")}
              </Button>
              <Button size="lg" className="min-w-0 flex-1" trackId={`${trackPrefix}.show`} onClick={() => onOpenChange(false)}>
                {t("home.filter.show", { recipes: t("library.recipeCount", { count }) })}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-5">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <Tile as="aside" aria-label={t("library.filter")} className="flex w-[260px] shrink-0 flex-col gap-5 px-5 pt-4 pb-5">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-text">{t("library.filter")}</h2>
        <IconButton
          label={t("home.filter.close")}
          trackId={`${trackPrefix}.close`}
          tooltip={false}
          icon={<X aria-hidden className="h-5 w-5" />}
          className="-me-2.5"
          onClick={() => onOpenChange(false)}
        />
      </div>
      {children}
      {clear}
    </Tile>
  );
}
