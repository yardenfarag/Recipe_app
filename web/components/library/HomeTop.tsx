"use client";

import type { ReactNode } from "react";

import { LibraryTabs } from "@/components/library/LibraryTabs";

/** The photo cards and the rows of the list. */
export const CARDS = "grid-cols-2 gap-3 md:gap-4 md:[grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]";
export const ROWS = "gap-2.5 md:gap-x-4 md:[grid-template-columns:repeat(auto-fill,minmax(min(100%,21rem),1fr))]";

/** The top of the home page, the same in the Library and the Hub: the switch, the search field and the Filter button. */
export function HomeTop({ current, recipeCount, children }: { current: "library" | "hub"; recipeCount: number | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:gap-4 xl:flex-row xl:items-center xl:gap-5">
      <div className="xl:w-[30rem] xl:shrink-0">
        <LibraryTabs current={current} recipeCount={recipeCount} />
      </div>
      <div className="flex min-w-0 flex-1 gap-2.5">{children}</div>
    </div>
  );
}
