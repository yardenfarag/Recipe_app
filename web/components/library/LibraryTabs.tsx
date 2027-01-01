"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";

import { roundedHubCount } from "@shared/lib/hubFilters";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { cn } from "@/lib/cn";
import { useHomeCounts } from "@/lib/library/useHomeCounts";

/**
 * The My Library / Hub switch (PIN-226): two large buttons, the one you are in filled with the theme colour. My Library
 * says how many recipes you have; the Hub how many there are to try, with photos of two of them. Real links, so each
 * keeps its address (/ and /hub) and old Hub links still work.
 */
export function LibraryTabs({ current, recipeCount }: { current: "library" | "hub"; recipeCount: number | null }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { recipes, hub } = useHomeCounts(useAuth().user?.id, recipeCount);
  const rounded = hub && hub.count > 0 ? roundedHubCount(hub.count) : null;
  const number = rounded ? new Intl.NumberFormat(language).format(rounded.number) : "";

  const button = (on: boolean) =>
    cn(
      "flex h-[72px] min-w-0 items-center gap-2 rounded-[22px] border ps-4 pe-3 transition-colors md:h-[76px]",
      on ? "border-primary bg-primary text-on-primary" : "border-selected bg-surface text-text hover:bg-element active:bg-selected",
    );
  const words = (title: string, line: string | null, on: boolean) => (
    <span className="min-w-0 flex-1">
      {/* On the smallest phones a long name takes two lines: Russian is drawn in the phone's own font, which can be wide. */}
      <span className="block truncate font-display text-lg leading-tight font-bold max-[359px]:text-base max-[359px]:whitespace-normal md:text-xl">{title}</span>
      {/* A space holds the line while the number is on its way, so the words don't jump. */}
      <span className={cn("mt-0.5 block truncate text-[13px] font-medium tabular-nums", !on && "text-muted")}>{line ?? "\u00a0"}</span>
    </span>
  );

  return (
    <nav aria-label={t("home.switchLabel")} className="grid grid-cols-2 gap-2.5">
      <Link href="/" data-track="library.tab.mine" aria-current={current === "library" ? "page" : undefined} className={button(current === "library")}>
        {words(t("plan.libraryTabs.mine"), recipes == null ? null : t("library.recipeCount", { count: recipes }), current === "library")}
      </Link>
      <Link href="/hub" data-track="library.tab.hub" aria-current={current === "hub" ? "page" : undefined} className={button(current === "hub")}>
        {words(t("tabs.hub"), rounded ? t(rounded.more ? "home.toTryMore" : "home.toTry", { number }) : null, current === "hub")}
        {hub && hub.photos.length > 0 ? (
          <span aria-hidden className="flex shrink-0 -space-x-3.5 max-[359px]:hidden">
            {hub.photos.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt="" className="h-[30px] w-[30px] rounded-full border-2 border-surface bg-element object-cover" />
            ))}
          </span>
        ) : null}
      </Link>
    </nav>
  );
}
